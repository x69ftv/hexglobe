import { settingsStore } from '../game/settings';

/**
 * Procedural Web Audio synthesis. No audio files: every sound is built from oscillators,
 * filtered noise and envelopes. The context is created lazily on the first user gesture.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private bus!: GainNode;
  private reverbSend!: GainNode;
  private noise!: AudioBuffer;
  private muted = false;
  private volume = 0.85;

  /** Call from a user gesture (pointerdown) to satisfy autoplay policies. */
  unlock(): void {
    const ctx = this.ensure();
    if (ctx && ctx.state === 'suspended') void ctx.resume();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    this.applyGain();
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    this.applyGain();
  }

  private applyGain(): void {
    if (this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  /** Soft percussive pop. Pitch climbs a half-semitone per streak step (capped at an octave). */
  pop(streak: number, captured: boolean): void {
    if (!settingsStore.get().tapSfx) return;
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const semis = Math.min(Math.max(streak - 1, 0), 24) * 0.5;
    const base = (captured ? 440 : 330) * Math.pow(2, semis / 12);

    // Body: sine with a fast downward pitch sweep (the "pop").
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base * 2.1, t);
    osc.frequency.exponentialRampToValueAtTime(base, t + 0.04);
    const g = ctx.createGain();
    env(g.gain, t, 0.003, captured ? 0.42 : 0.26, 0.17);
    osc.connect(g).connect(this.bus);
    osc.start(t);
    osc.stop(t + 0.2);

    // Overtone: a short fifth gives it a glassy, toy-like timbre.
    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.setValueAtTime(base * 3, t);
    o2.frequency.exponentialRampToValueAtTime(base * 1.5, t + 0.05);
    const g2 = ctx.createGain();
    env(g2.gain, t, 0.002, 0.07, 0.09);
    o2.connect(g2).connect(this.bus);
    o2.start(t);
    o2.stop(t + 0.12);

    // Transient: band-passed noise click.
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2600 + semis * 60;
    bp.Q.value = 0.9;
    const g3 = ctx.createGain();
    env(g3.gain, t, 0.001, 0.16, 0.03);
    src.connect(bp).connect(g3).connect(this.bus);
    src.start(t, Math.random() * 0.5, 0.05);

    const send = ctx.createGain();
    send.gain.value = 0.12;
    g.connect(send).connect(this.reverbSend);
  }

  /** Warm harmonic chime for quest completion: staggered major-seventh arpeggio. */
  chime(): void {
    if (!settingsStore.get().questChime) return;
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime + 0.02;
    [523.25, 659.25, 783.99, 987.77, 1046.5].forEach((f, i) => this.bell(f, t + i * 0.075, 0.16, 1.8));
  }

  /** Brighter sparkle for claiming a reward. */
  reward(): void {
    if (!settingsStore.get().questChime) return;
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime + 0.01;
    [783.99, 1174.66, 1567.98].forEach((f, i) => this.bell(f, t + i * 0.05, 0.12, 1.2));
  }

  /** Tiny UI tick for toggles and menus. */
  tick(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(1800, t);
    o.frequency.exponentialRampToValueAtTime(1100, t + 0.03);
    const g = ctx.createGain();
    env(g.gain, t, 0.002, 0.06, 0.05);
    o.connect(g).connect(this.bus);
    o.start(t);
    o.stop(t + 0.07);
  }

  /** Low muffled sub-bass thump + noise burst for Bomb detonation. */
  boom(): void {
    if (!settingsStore.get().tapSfx) return;
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.36);
    const g = ctx.createGain();
    env(g.gain, t, 0.004, 0.65, 0.42);
    osc.connect(g).connect(this.bus);
    osc.start(t);
    osc.stop(t + 0.46);

    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, t);
    lp.frequency.exponentialRampToValueAtTime(140, t + 0.35);
    const g2 = ctx.createGain();
    env(g2.gain, t, 0.005, 0.35, 0.38);
    src.connect(lp).connect(g2).connect(this.bus);
    src.start(t, 0, 0.42);
  }

  /** Quick upward chime when activating Fill or Overcharge. */
  fillChime(): void {
    if (!settingsStore.get().tapSfx) return;
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.bell(f, t + i * 0.045, 0.13, 0.55));
  }

  /** Crystalline shimmer when deploying a Tile Shield. */
  shieldPulse(): void {
    if (!settingsStore.get().tapSfx) return;
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    [880, 1318.5, 1760].forEach((f, i) => this.bell(f, t + i * 0.03, 0.09, 0.8));
  }

  /** Short metallic ping when a click or Bomb is deflected by an enemy Shield. */
  deflect(): void {
    if (!settingsStore.get().tapSfx) return;
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(1480, t);
    o.frequency.exponentialRampToValueAtTime(920, t + 0.09);
    const g = ctx.createGain();
    env(g.gain, t, 0.002, 0.18, 0.12);
    o.connect(g).connect(this.bus);
    o.start(t);
    o.stop(t + 0.14);
  }

  /** Majestic brass-like rising fanfare when forming an empire or union. */
  formationFanfare(): void {
    if (!settingsStore.get().questChime) return;
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime + 0.02;
    [261.63, 329.63, 392.0, 523.25, 659.25, 783.99].forEach((f, i) => {
      this.bell(f, t + i * 0.08, 0.2, 2.2);
    });
  }

  /** Crisp alert ping when a new Solo or Server-Wide Mega Quiz spawns. */
  quizPing(): void {
    if (!settingsStore.get().questChime) return;
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime + 0.01;
    [880, 1174.66, 1760].forEach((f, i) => this.bell(f, t + i * 0.065, 0.14, 0.75));
  }

  /** Dramatic descending shatter crunch when an active empire collapses. */
  collapseShatter(): void {
    if (!settingsStore.get().questChime) return;
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const freqs = [660, 490, 340, 210, 120];
    freqs.forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = i < 2 ? 'sawtooth' : 'triangle';
      o.frequency.setValueAtTime(f, t + i * 0.06);
      o.frequency.exponentialRampToValueAtTime(f * 0.45, t + i * 0.06 + 0.28);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1800 - i * 260;
      const g = ctx.createGain();
      env(g.gain, t + i * 0.06, 0.003, 0.16, 0.34);
      o.connect(lp).connect(g).connect(this.bus);
      o.start(t + i * 0.06);
      o.stop(t + i * 0.06 + 0.4);
    });
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1400;
    const g2 = ctx.createGain();
    env(g2.gain, t, 0.005, 0.25, 0.32);
    src.connect(hp).connect(g2).connect(this.bus);
    src.start(t, 0, 0.36);
  }

  private bell(freq: number, t: number, peak: number, decay: number): void {
    const ctx = this.ctx!;
    const out = ctx.createGain();
    env(out.gain, t, 0.008, peak, decay);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 4200;
    // Harmonic partials with gentle inharmonicity for warmth.
    [
      [1, 1, 'sine'],
      [2.0, 0.35, 'sine'],
      [3.01, 0.12, 'triangle'],
    ].forEach(([ratio, amp, type]) => {
      const o = ctx.createOscillator();
      o.type = type as OscillatorType;
      o.frequency.value = freq * (ratio as number);
      o.detune.value = (Math.random() - 0.5) * 6;
      const g = ctx.createGain();
      g.gain.value = amp as number;
      o.connect(g).connect(lp);
      o.start(t);
      o.stop(t + decay + 0.1);
    });
    lp.connect(out);
    out.connect(this.bus);
    const send = ctx.createGain();
    send.gain.value = 0.55;
    out.connect(send).connect(this.reverbSend);
  }

  private ready(): AudioContext | null {
    if (this.muted) return null;
    const ctx = this.ensure();
    if (!ctx || ctx.state !== 'running') {
      if (ctx) void ctx.resume();
      return ctx && ctx.state === 'running' ? ctx : null;
    }
    return ctx;
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    const ctx = new Ctor({ latencyHint: 'interactive' });
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    comp.attack.value = 0.002;
    comp.release.value = 0.15;
    this.master.connect(comp).connect(ctx.destination);

    this.bus = ctx.createGain();
    this.bus.gain.value = 0.8;
    this.bus.connect(this.master);

    // Synthetic plate reverb: decaying stereo noise impulse.
    const convolver = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 2.2);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    convolver.buffer = ir;
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.35;
    this.reverbSend.connect(convolver).connect(this.master);

    this.noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.6), ctx.sampleRate);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    return ctx;
  }
}

function env(param: AudioParam, t: number, attack: number, peak: number, decay: number): void {
  param.cancelScheduledValues(t);
  param.setValueAtTime(0.0001, t);
  param.exponentialRampToValueAtTime(peak, t + attack);
  param.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

export const sound = new SoundEngine();
