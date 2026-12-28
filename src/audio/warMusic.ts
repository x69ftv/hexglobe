import { createStore } from '../lib/store';

export interface MusicTrack {
  id: string;
  title: string;
  mood: string;
  bpm: number;
  scale: number[]; // Frequencies in Hz (bass octave 2/3)
  droneRoots: number[];
  drumHits: number[]; // Out of 12 beats
  hornTone: OscillatorType;
  plucked?: boolean;
  filterBase: number;
}

export const MUSIC_TRACKS: MusicTrack[] = [
  {
    id: 'iron-conquest',
    title: 'Iron Conquest',
    mood: 'Taiko drums & D-minor brass',
    bpm: 83,
    scale: [146.83, 164.81, 174.61, 196.0, 220.0, 233.08, 261.63, 293.66],
    droneRoots: [73.42, 58.27, 65.41, 55.0],
    drumHits: [0, 3, 4.5, 6, 9, 10.5],
    hornTone: 'sawtooth',
    filterBase: 640,
  },
  {
    id: 'zagros-sands',
    title: 'Zagros & Sands',
    mood: 'Hijaz oud & frame drums',
    bpm: 92,
    // D Hijaz / Phrygian Dominant: D, Eb, F#, G, A, Bb, C, D
    scale: [146.83, 155.56, 185.0, 196.0, 220.0, 233.08, 261.63, 293.66],
    droneRoots: [73.42, 77.78, 73.42, 55.0],
    drumHits: [0, 1.5, 3, 4.5, 6, 8, 9.5, 11],
    hornTone: 'triangle',
    plucked: true,
    filterBase: 920,
  },
  {
    id: 'northern-march',
    title: 'Northern March',
    mood: 'Steppe horn & deep cello',
    bpm: 72,
    // C natural minor
    scale: [130.81, 146.83, 155.56, 174.61, 196.0, 207.65, 233.08, 261.63],
    droneRoots: [65.41, 51.91, 58.27, 49.0],
    drumHits: [0, 6, 9],
    hornTone: 'sawtooth',
    filterBase: 520,
  },
  {
    id: 'imperial-overture',
    title: 'Imperial Overture',
    mood: 'Orchestral fanfare & timpani',
    bpm: 88,
    // F Dorian / stately brass
    scale: [174.61, 196.0, 207.65, 233.08, 261.63, 293.66, 311.13, 349.23],
    droneRoots: [87.31, 65.41, 77.78, 65.41],
    drumHits: [0, 2, 4, 6, 8, 10, 11],
    hornTone: 'sawtooth',
    filterBase: 760,
  },
  {
    id: 'midnight-siege',
    title: 'Midnight Siege',
    mood: 'Stealth pulse & sub-bass',
    bpm: 78,
    // E Phrygian tension
    scale: [164.81, 174.61, 196.0, 220.0, 246.94, 261.63, 293.66, 329.63],
    droneRoots: [82.41, 87.31, 73.42, 61.74],
    drumHits: [0, 3, 6, 7.5, 9, 10.5],
    hornTone: 'triangle',
    plucked: true,
    filterBase: 480,
  },
  {
    id: 'dawn-of-empires',
    title: 'Dawn of Empires',
    mood: 'Ambient strategy theme',
    bpm: 64,
    // A minor / open fifths
    scale: [220.0, 246.94, 261.63, 293.66, 329.63, 392.0, 440.0],
    droneRoots: [55.0, 65.41, 73.42, 55.0],
    drumHits: [0, 6],
    hornTone: 'sine',
    filterBase: 780,
  },
];

export interface MusicPrefs {
  enabled: boolean;
  volume: number; // 0..1
  trackIndex: number;
  autoPlaylist: boolean;
}

export const musicStore = createStore<MusicPrefs>(
  { enabled: true, volume: 0.42, trackIndex: 0, autoPlaylist: true },
  { persistKey: 'hexglobe.music.v2', persistDelayMs: 0 },
);

const BARS_PER_TRACK_AUTO = 4;

/**
 * 6-Track Procedural War Instrumental Music Engine (Web Audio API).
 * Zero external audio files required; supports optional `.mp3` tracks via `setCustomTrack(url)`.
 */
class WarMusicEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private trackBus: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private droneOscs: OscillatorNode[] = [];
  private droneGain: GainNode | null = null;
  private schedulerId: ReturnType<typeof setInterval> | null = null;
  private started = false;
  private nextBarAt = 0;
  private barIndex = 0;
  private trackBarCount = 0;
  private swellLevel = 0;
  private swellUntil = 0;
  private customAudio: HTMLAudioElement | null = null;
  private customUrl: string | null = null;

  constructor() {
    musicStore.subscribe(() => {
      this.applyPrefs(musicStore.get());
    });
  }

  getCurrentTrack(): MusicTrack {
    const idx = ((musicStore.get().trackIndex % MUSIC_TRACKS.length) + MUSIC_TRACKS.length) % MUSIC_TRACKS.length;
    return MUSIC_TRACKS[idx];
  }

  selectTrack(index: number): void {
    const idx = ((index % MUSIC_TRACKS.length) + MUSIC_TRACKS.length) % MUSIC_TRACKS.length;
    this.trackBarCount = 0;
    musicStore.set({ trackIndex: idx });
    const track = MUSIC_TRACKS[idx];
    if (this.ctx && this.filter) {
      const t = this.ctx.currentTime;
      this.filter.frequency.cancelScheduledValues(t);
      this.filter.frequency.setTargetAtTime(track.filterBase, t, 0.12);
      if (this.started && musicStore.get().enabled) {
        // Immediately cut the previous track's audio bus & drone and launch the new track
        this.resetTrackBus();
        this.stopDrone();
        this.startDrone();
        this.nextBarAt = t + 0.04;
        this.scheduleNext();
      }
    }
    this.unlock();
  }

  nextTrack(): void {
    this.selectTrack(musicStore.get().trackIndex + 1);
  }

  prevTrack(): void {
    this.selectTrack(musicStore.get().trackIndex - 1);
  }

  toggleAutoPlaylist(): void {
    musicStore.set({ autoPlaylist: !musicStore.get().autoPlaylist });
  }

  unlock(): void {
    if (this.customUrl && this.customAudio) {
      if (musicStore.get().enabled) void this.customAudio.play().catch(() => {});
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().then(() => {
        if (!this.started && musicStore.get().enabled) this.startLoop();
      });
    } else if (!this.started && musicStore.get().enabled) {
      this.startLoop();
    }
    this.applyPrefs(musicStore.get());
  }

  setCustomTrack(url: string | null): void {
    this.customUrl = url;
    if (this.customAudio) {
      this.customAudio.pause();
      this.customAudio = null;
    }
    if (!url) {
      if (musicStore.get().enabled && this.ctx?.state === 'running') this.startLoop();
      return;
    }
    this.stopLoop();
    const audio = new Audio(url);
    audio.loop = true;
    audio.volume = musicStore.get().enabled ? musicStore.get().volume : 0;
    this.customAudio = audio;
    if (musicStore.get().enabled) void audio.play().catch(() => {});
  }

  toggle(): boolean {
    const next = !musicStore.get().enabled;
    this.setEnabled(next);
    return next;
  }

  setEnabled(enabled: boolean): void {
    musicStore.set({ enabled });
    if (enabled) this.unlock();
  }

  setVolume(volume: number): void {
    const v = Math.max(0, Math.min(1, volume));
    musicStore.set({ volume: v });
    if (v > 0 && !musicStore.get().enabled) musicStore.set({ enabled: true });
  }

  swell(intensity = 0.8, durationMs = 8500): void {
    this.swellLevel = Math.max(this.swellLevel, Math.min(1.0, intensity));
    this.swellUntil = Math.max(this.swellUntil, performance.now() + durationMs);
    if (this.ctx && this.filter) {
      const t = this.ctx.currentTime;
      const base = this.getCurrentTrack().filterBase;
      this.filter.frequency.cancelScheduledValues(t);
      this.filter.frequency.setTargetAtTime(base + intensity * 620, t, 0.4);
    }
  }

  private applyPrefs(prefs: MusicPrefs): void {
    if (this.customAudio) {
      this.customAudio.volume = prefs.enabled ? prefs.volume : 0;
      if (prefs.enabled) void this.customAudio.play().catch(() => {});
      else this.customAudio.pause();
      return;
    }
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(prefs.enabled ? prefs.volume * 0.55 : 0, t, 0.18);
    if (prefs.enabled && !this.started && this.ctx.state === 'running') {
      this.startLoop();
    } else if (!prefs.enabled && this.started) {
      this.stopLoop();
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;

    const ctx = new Ctor({ latencyHint: 'playback' });
    this.ctx = ctx;

    const master = ctx.createGain();
    const prefs = musicStore.get();
    master.gain.value = prefs.enabled ? prefs.volume * 0.55 : 0;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3.5;
    comp.attack.value = 0.01;
    comp.release.value = 0.25;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = this.getCurrentTrack().filterBase;
    filter.Q.value = 0.7;

    filter.connect(comp).connect(master).connect(ctx.destination);

    const convolver = ctx.createConvolver();
    const irLen = Math.floor(ctx.sampleRate * 2.6);
    const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < irLen; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 2.7);
    }
    convolver.buffer = ir;
    const reverbSend = ctx.createGain();
    reverbSend.gain.value = 0.42;
    reverbSend.connect(convolver).connect(master);

    const noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.4), ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    this.master = master;
    this.filter = filter;
    this.reverbSend = reverbSend;
    this.noiseBuf = noiseBuf;
    return ctx;
  }

  private resetTrackBus(): void {
    const ctx = this.ctx;
    if (!ctx || !this.filter) return;
    const old = this.trackBus;
    if (old) {
      try {
        old.gain.cancelScheduledValues(ctx.currentTime);
        old.gain.setValueAtTime(old.gain.value, ctx.currentTime);
        old.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.03);
        setTimeout(() => { try { old.disconnect(); } catch { /* ignore */ } }, 60);
      } catch { /* ignore */ }
    }
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(1, ctx.currentTime);
    bus.connect(this.filter);
    this.trackBus = bus;
  }

  private stopDrone(): void {
    for (const o of this.droneOscs) {
      try { o.stop(); o.disconnect(); } catch { /* ignore */ }
    }
    this.droneOscs = [];
    this.droneGain = null;
  }

  private startLoop(): void {
    if (this.started || !this.ctx || !this.filter) return;
    this.started = true;
    this.resetTrackBus();
    this.startDrone();
    this.nextBarAt = this.ctx.currentTime + 0.05;
    this.scheduleNext();
    this.schedulerId = setInterval(() => this.scheduleNext(), 600);
  }

  private stopLoop(): void {
    this.started = false;
    if (this.schedulerId) {
      clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
    this.stopDrone();
    if (this.trackBus) {
      try { this.trackBus.disconnect(); } catch { /* ignore */ }
      this.trackBus = null;
    }
  }

  private startDrone(): void {
    const ctx = this.ctx;
    if (!ctx || !this.trackBus) return;
    const dg = ctx.createGain();
    dg.gain.setValueAtTime(0.001, ctx.currentTime);
    dg.gain.linearRampToValueAtTime(0.26, ctx.currentTime + 0.9);
    dg.connect(this.trackBus);
    if (this.reverbSend) dg.connect(this.reverbSend);

    const root = this.getCurrentTrack().droneRoots[0];
    const specs: Array<{ f: number; type: OscillatorType; g: number; det: number }> = [
      { f: root, type: 'sawtooth', g: 0.34, det: -4 },
      { f: root, type: 'triangle', g: 0.45, det: 3 },
      { f: root * 1.5, type: 'sawtooth', g: 0.16, det: 5 },
    ];
    for (const spec of specs) {
      const osc = ctx.createOscillator();
      osc.type = spec.type;
      osc.frequency.value = spec.f;
      osc.detune.value = spec.det;
      const g = ctx.createGain();
      g.gain.value = spec.g;
      osc.connect(g).connect(dg);
      osc.start();
      this.droneOscs.push(osc);
    }
    this.droneGain = dg;
  }

  private scheduleNext(): void {
    const ctx = this.ctx;
    if (!ctx || !this.started || !musicStore.get().enabled) return;

    while (this.nextBarAt < ctx.currentTime + 2.2) {
      const prefs = musicStore.get();
      if (prefs.autoPlaylist && this.trackBarCount >= BARS_PER_TRACK_AUTO) {
        this.trackBarCount = 0;
        const nextIdx = (prefs.trackIndex + 1) % MUSIC_TRACKS.length;
        musicStore.set({ trackIndex: nextIdx });
      }
      const track = this.getCurrentTrack();
      const beatSec = 60 / track.bpm;
      const barLen = 12 * beatSec;
      const t = this.nextBarAt;
      const bar = this.barIndex++;
      this.trackBarCount++;

      const nowMs = performance.now();
      const swell = nowMs < this.swellUntil ? this.swellLevel : 0;
      if (nowMs >= this.swellUntil && this.swellLevel > 0) {
        this.swellLevel = 0;
        if (this.filter) this.filter.frequency.setTargetAtTime(track.filterBase, t, 1.4);
      }

      const root = track.droneRoots[bar % track.droneRoots.length];
      if (this.droneOscs[0]) this.droneOscs[0].frequency.setTargetAtTime(root, t, 0.85);
      if (this.droneOscs[1]) this.droneOscs[1].frequency.setTargetAtTime(root, t, 0.85);
      if (this.droneOscs[2]) this.droneOscs[2].frequency.setTargetAtTime(root * 1.5, t, 0.85);
      if (this.droneGain) this.droneGain.gain.setTargetAtTime(0.22 + swell * 0.14, t, 0.6);

      // Drums
      track.drumHits.forEach((b, idx) => {
        const strong = idx === 0 || b === 6;
        this.playDrum(t + b * beatSec, strong ? 0.42 + swell * 0.18 : 0.22 + swell * 0.12, track.plucked ? (strong ? 105 : 155) : (strong ? 76 : 92));
      });
      if (swell > 0.35) {
        this.playDrum(t + 11.0 * beatSec, 0.26, 86);
        this.playDrum(t + 11.5 * beatSec, 0.34, 72);
      }

      // Melody phrases generated deterministically from track scale
      const sc = track.scale;
      if (track.plucked) {
        const pat = [0, 1, 2, 4, 2, 1, 3, 2, 0];
        pat.forEach((deg, idx) => {
          const f = sc[(deg + (bar % 2)) % sc.length];
          this.playPluck(t + idx * (12 / pat.length) * beatSec, f, 0.14 + swell * 0.08);
        });
      } else {
        const patterns = [
          [{ d: 0, b: 0, dur: 2.8 }, { d: 4, b: 3, dur: 2.2 }, { d: 2, b: 5.5, dur: 2.2 }, { d: 1, b: 8, dur: 3.5 }],
          [{ d: 0, b: 0, dur: 2.4 }, { d: 2, b: 2.5, dur: 2.0 }, { d: 5, b: 5, dur: 2.5 }, { d: 4, b: 8, dur: 3.6 }],
          [{ d: 4, b: 0, dur: 2.2 }, { d: 6, b: 2.5, dur: 2.4 }, { d: sc.length - 1, b: 5.5, dur: 2.8 }, { d: 4, b: 8.5, dur: 3.2 }],
        ];
        const phrase = patterns[bar % patterns.length];
        for (const n of phrase) {
          this.playHorn(t + n.b * beatSec, sc[n.d % sc.length], n.dur * beatSec, 0.12 + swell * 0.14, track.hornTone);
        }
      }

      this.nextBarAt += barLen;
    }
  }

  private playDrum(t: number, peak: number, startHz: number): void {
    const ctx = this.ctx;
    const dest = this.trackBus;
    if (!ctx || !dest) return;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz * 1.5, t);
    osc.frequency.exponentialRampToValueAtTime(startHz * 0.56, t + 0.24);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.52);
    osc.connect(g).connect(dest);
    osc.start(t);
    osc.stop(t + 0.56);

    if (this.noiseBuf) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 340;
      bp.Q.value = 1.2;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.exponentialRampToValueAtTime(peak * 0.26, t + 0.006);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
      src.connect(bp).connect(ng).connect(dest);
      src.start(t, 0, 0.15);
    }
  }

  private playPluck(t: number, freq: number, peak: number): void {
    const ctx = this.ctx;
    const dest = this.trackBus;
    if (!ctx || !dest) return;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    const o2 = ctx.createOscillator();
    o2.type = 'sawtooth';
    o2.frequency.value = freq * 2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.72);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2200, t);
    lp.frequency.exponentialRampToValueAtTime(420, t + 0.55);
    const g2 = ctx.createGain();
    g2.gain.value = 0.22;
    o.connect(lp);
    o2.connect(g2).connect(lp);
    lp.connect(g).connect(dest);
    if (this.reverbSend) g.connect(this.reverbSend);
    o.start(t);
    o2.start(t);
    o.stop(t + 0.78);
    o2.stop(t + 0.78);
  }

  private playHorn(t: number, freq: number, dur: number, peak: number, tone: OscillatorType): void {
    const ctx = this.ctx;
    const dest = this.trackBus;
    if (!ctx || !dest) return;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(peak, t + Math.min(0.45, dur * 0.28));
    out.gain.setValueAtTime(peak * 0.85, t + Math.max(0.5, dur * 0.72));
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const o1 = ctx.createOscillator();
    o1.type = tone;
    o1.frequency.value = freq;
    o1.detune.value = -3;

    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.value = freq;
    o2.detune.value = 4;

    const g1 = ctx.createGain();
    g1.gain.value = 0.55;
    const g2 = ctx.createGain();
    g2.gain.value = 0.5;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, t);
    lp.frequency.linearRampToValueAtTime(1180, t + dur * 0.38);
    lp.frequency.linearRampToValueAtTime(480, t + dur);

    o1.connect(g1).connect(lp);
    o2.connect(g2).connect(lp);
    lp.connect(out).connect(dest);
    if (this.reverbSend) out.connect(this.reverbSend);

    o1.start(t);
    o2.start(t);
    o1.stop(t + dur + 0.08);
    o2.stop(t + dur + 0.08);
  }
}

export const warMusic = new WarMusicEngine();
