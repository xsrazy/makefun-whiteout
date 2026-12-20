// audio.js — procedural WebAudio: engine growl pitched by throttle, wind
// rush by airspeed, SAR beacon beeps, touchdown thump, crash, radio blips.
// Starts on first user interaction; M mutes.

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.beaconTimer = 0;
  }

  ensureStarted() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch follows throttle.
    this.engineOsc = ctx.createOscillator(); this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = ctx.createOscillator(); this.engineOsc2.type = 'square';
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass'; this.engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    this.engineOsc.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain).connect(this.master);
    this.engineOsc.start(); this.engineOsc2.start();

    // Wind: looped filtered noise, gain follows airspeed.
    const noiseLen = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < noiseLen; i++) { const white = Math.random() * 2 - 1; last = (last + 0.03 * white) / 1.03; data[i] = last * 3.2; }
    this.windSource = ctx.createBufferSource();
    this.windSource.buffer = buffer; this.windSource.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 700; this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    this.windSource.connect(this.windFilter).connect(this.windGain).connect(this.master);
    this.windSource.start();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.8;
  }

  update(throttle, speed, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = 38 + throttle * 74 + speed * 0.22;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(rpm * 0.5 + 2, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(300 + throttle * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(flying ? 0.05 + throttle * 0.11 : 0, t, 0.12);
    this.windGain.gain.setTargetAtTime(flying ? Math.min(0.24, speed / 320) : 0, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(480 + speed * 9, t, 0.2);
  }

  blip(freq = 880, dur = 0.09, gain = 0.12, type = 'sine') {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type; osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  radio() { this.blip(1240, 0.07, 0.08); setTimeout(() => this.blip(1560, 0.09, 0.08), 95); }
  stallWarning() { this.blip(196, 0.16, 0.1, 'triangle'); }
  touchdown(hard) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(hard ? 72 : 96, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.28);
    g.gain.setValueAtTime(hard ? 0.5 : 0.28, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    osc.connect(g).connect(this.master);
    osc.start(t); osc.stop(t + 0.36);
    if (hard) this.blip(240, 0.3, 0.14, 'sawtooth');
  }
  crash() {
    if (!this.ctx || this.muted) return;
    this.touchdown(true);
    this.blip(58, 0.9, 0.4, 'sawtooth');
    setTimeout(() => this.blip(90, 0.6, 0.25, 'square'), 130);
  }

  // Beacon beeps quicken as the clearing gets closer (dist in metres).
  beaconTick(dt, dist) {
    if (!this.ctx || this.muted) return;
    this.beaconTimer -= dt;
    const interval = Math.max(0.32, Math.min(2.4, dist / 1400));
    if (this.beaconTimer <= 0) {
      this.beaconTimer = interval;
      this.blip(980, 0.11, 0.1);
    }
  }
}
