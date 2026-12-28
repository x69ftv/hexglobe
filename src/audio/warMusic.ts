import { createStore } from '../lib/store';

export interface MusicPrefs {
  enabled: boolean;
  volume: number; // 0..1
}

export const musicStore = createStore<MusicPrefs>(
  { enabled: true, volume: 0.42 },
  { persistKey: 'hexglobe.music.v1', persistDelayMs: 0 },
);

// D minor frequencies (Hz)
const DRONE_ROOTS = [
  73.42, // D2
  58.27, // Bb1
  65.41, // C2
  55.00, // A1
];

// Slow heroic horn motif (D minor Aeolian / Dorian tension)
const HORN_PHRASES: Array<Array<{ f: number; beat: number; dur: number }>> = [
  [
    { f: 146.83, beat: 0, dur: 2.8 },  // D3
    { f: 220.00, beat: 3, dur: 2.2 },  // A3
    { f: 174.61, beat: 5.5, dur: 2.2 }, // F3
    { f: 164.81, beat: 8, dur: 3.5 },  // E3
  ],
  [
    { f: 146.83, beat: 0, dur: 2.4 },  // D3
    { f: 174.61, beat: 2.5, dur: 2.0 }, // F3
    { f: 233.08, beat: 5, dur: 2.5 },  // Bb3
    { f: 220.00, beat: 8, dur: 3.6 },  // A3
  ],
  [
    { f: 220.00, beat: 0, dur: 2.2 },  // A3
    { f: 261.63, beat: 2.5, dur: 2.4 }, // C4
    { f: 293.66, beat: 5.5, dur: 2.8 }, // D4
    { f: 220.00, beat: 8.5, dur: 3.2 }, // A3
  ],
];

/**
 * Procedural War Instrumental Background Music Engine (Web Audio API).
 * Zero external audio files required; supports optional `.mp3` tracks via `setCustomTrack(url)`.
 *
 * Layers:
 * - Deep taiko / war-drum rhythm (membranous pitched sine drop + filtered rim accents)
 * - Low orchestral cello / brass drone pad in D minor with slow LFO breath
 * - Slow heroic French-horn motifs through a synthetic plate reverb bus
 * - Dynamic `swell()` when forming an empire or conquering provinces
 */
class WarMusicEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private reverbSend: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private droneOscs: OscillatorNode[] = [];
  private droneGain: GainNode | null = null;
  private schedulerId: ReturnType<typeof setInterval> | null = null;
  private started = false;
  private nextBarAt = 0;
  private barIndex = 0;
  private swellLevel = 0;
  private swellUntil = 0;
  private customAudio: HTMLAudioElement | null = null;
  private customUrl: string | null = null;

  constructor() {
    musicStore.subscribe(() => {
      this.applyPrefs(musicStore.get());
    });
  }

  /**
   * Call synchronously inside a `pointerdown` / `touchend` / `click` handler
   * to satisfy iOS Safari, Android Chrome, and desktop autoplay policies.
   */
  unlock(): void {
    if (this.customUrl && this.customAudio) {
      if (musicStore.get().enabled) {
        void this.customAudio.play().catch(() => {});
      }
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

  /** Optional hook if a user later adds an `.mp3` track inside `public/music/`. */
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

  /** Temporarily swells horns, filter cutoff, and war-drum intensity for dramatic moments. */
  swell(intensity = 0.8, durationMs = 8500): void {
    this.swellLevel = Math.max(this.swellLevel, Math.min(1.0, intensity));
    this.swellUntil = Math.max(this.swellUntil, performance.now() + durationMs);
    if (this.ctx && this.filter) {
      const t = this.ctx.currentTime;
      this.filter.frequency.cancelScheduledValues(t);
      this.filter.frequency.setTargetAtTime(680 + intensity * 620, t, 0.4);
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
    const target = prefs.enabled ? prefs.volume * 0.55 : 0;
    this.master.gain.setTargetAtTime(target, t, 0.18);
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
    filter.frequency.value = 640;
    filter.Q.value = 0.7;

    filter.connect(comp).connect(master).connect(ctx.destination);

    // Synthetic orchestral hall reverb
    const convolver = ctx.createConvolver();
    const irLen = Math.floor(ctx.sampleRate * 2.8);
    const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < irLen; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 2.7);
      }
    }
    convolver.buffer = ir;
    const reverbSend = ctx.createGain();
    reverbSend.gain.value = 0.42;
    reverbSend.connect(convolver).connect(master);

    // Noise buffer for taiko rim / brush transients
    const noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.4), ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    this.master = master;
    this.filter = filter;
    this.reverbSend = reverbSend;
    this.noiseBuf = noiseBuf;
    return ctx;
  }

  private startLoop(): void {
    if (this.started || !this.ctx || !this.filter) return;
    this.started = true;
    this.startDrone();
    this.nextBarAt = this.ctx.currentTime + 0.08;
    this.scheduleNext();
    this.schedulerId = setInterval(() => this.scheduleNext(), 600);
  }

  private stopLoop(): void {
    this.started = false;
    if (this.schedulerId) {
      clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
    for (const o of this.droneOscs) {
      try { o.stop(); o.disconnect(); } catch { /* ignore */ }
    }
    this.droneOscs = [];
    this.droneGain = null;
  }

  private startDrone(): void {
    const ctx = this.ctx;
    if (!ctx || !this.filter) return;
    const dg = ctx.createGain();
    dg.gain.setValueAtTime(0.001, ctx.currentTime);
    dg.gain.linearRampToValueAtTime(0.28, ctx.currentTime + 2.2);
    dg.connect(this.filter);
    if (this.reverbSend) dg.connect(this.reverbSend);

    // Warm detuned cello/brass pair in D2 + fifth (A2)
    const freqs = [
      { f: 73.42, type: 'sawtooth' as OscillatorType, g: 0.34, det: -4 },
      { f: 73.42, type: 'triangle' as OscillatorType, g: 0.45, det: 3 },
      { f: 110.00, type: 'sawtooth' as OscillatorType, g: 0.16, det: 5 },
    ];
    for (const spec of freqs) {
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

    const beatSec = 0.72; // ~83 BPM grand-strategy pulse
    const barLen = 12 * beatSec; // 12-beat epic cycle (~8.64s per phrase)

    while (this.nextBarAt < ctx.currentTime + 2.2) {
      const t = this.nextBarAt;
      const bar = this.barIndex++;
      const nowMs = performance.now();
      const swell = nowMs < this.swellUntil ? this.swellLevel : 0;
      if (nowMs >= this.swellUntil && this.swellLevel > 0) {
        this.swellLevel = 0;
        if (this.filter) this.filter.frequency.setTargetAtTime(640, t, 1.5);
      }

      // Shift cello drone root across D2 -> Bb1 -> C2 -> A1 progression
      const root = DRONE_ROOTS[bar % DRONE_ROOTS.length];
      if (this.droneOscs[0]) this.droneOscs[0].frequency.setTargetAtTime(root, t, 0.9);
      if (this.droneOscs[1]) this.droneOscs[1].frequency.setTargetAtTime(root, t, 0.9);
      if (this.droneOscs[2]) this.droneOscs[2].frequency.setTargetAtTime(root * 1.5, t, 0.9);
      if (this.droneGain) {
        this.droneGain.gain.setTargetAtTime(0.24 + swell * 0.14, t, 0.6);
      }

      // Deep Taiko war-drum cadence
      const hits = [0, 3, 4.5, 6, 9, 10.5];
      hits.forEach((b, idx) => {
        const strong = idx === 0 || idx === 3;
        this.playTaiko(t + b * beatSec, strong ? 0.44 + swell * 0.18 : 0.24 + swell * 0.12, strong ? 76 : 92);
      });
      if (swell > 0.35) {
        // Extra heroic war-drum rolls during conquest/formation swell
        this.playTaiko(t + 11.0 * beatSec, 0.26, 86);
        this.playTaiko(t + 11.5 * beatSec, 0.34, 72);
      }

      // Slow heroic horn motif
      const phrase = HORN_PHRASES[bar % HORN_PHRASES.length];
      for (const note of phrase) {
        this.playHorn(t + note.beat * beatSec, note.f, note.dur * beatSec, 0.12 + swell * 0.14);
      }

      this.nextBarAt += barLen;
    }
  }

  private playTaiko(t: number, peak: number, startHz: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.filter) return;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz * 1.5, t);
    osc.frequency.exponentialRampToValueAtTime(startHz * 0.56, t + 0.24);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    osc.connect(g).connect(this.filter);
    osc.start(t);
    osc.stop(t + 0.6);

    if (this.noiseBuf) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 320;
      bp.Q.value = 1.2;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.exponentialRampToValueAtTime(peak * 0.28, t + 0.006);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      src.connect(bp).connect(ng).connect(this.filter);
      src.start(t, 0, 0.16);
    }
  }

  private playHorn(t: number, freq: number, dur: number, peak: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.filter) return;

    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(peak, t + Math.min(0.45, dur * 0.28));
    out.gain.setValueAtTime(peak * 0.85, t + Math.max(0.5, dur * 0.72));
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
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
    lp.connect(out).connect(this.filter);
    if (this.reverbSend) out.connect(this.reverbSend);

    o1.start(t);
    o2.start(t);
    o1.stop(t + dur + 0.08);
    o2.stop(t + dur + 0.08);
  }
}

export const warMusic = new WarMusicEngine();
