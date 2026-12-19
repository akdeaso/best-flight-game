// Synthesized WebAudio: engine hum tied to throttle, wind, gate stamp,
// stall warning, touchdown. No assets, created on first user gesture.
export class Sound {
  constructor() { this.ctx = null; this.muted = false; }
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = 0.5; this.master.connect(c.destination);
    // Engine: two detuned saws through a lowpass, pitch follows throttle.
    this.engineGain = c.createGain(); this.engineGain.gain.value = 0;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    this.oscA = c.createOscillator(); this.oscA.type = 'sawtooth'; this.oscA.frequency.value = 62;
    this.oscB = c.createOscillator(); this.oscB.type = 'square'; this.oscB.frequency.value = 31;
    this.oscA.connect(lp); this.oscB.connect(lp); lp.connect(this.engineGain); this.engineGain.connect(this.master);
    this.oscA.start(); this.oscB.start();
    // Wind: filtered noise, gain follows airspeed.
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.windSrc = c.createBufferSource(); this.windSrc.buffer = buf; this.windSrc.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.6;
    this.windGain = c.createGain(); this.windGain.gain.value = 0;
    this.windSrc.connect(bp); bp.connect(this.windGain); this.windGain.connect(this.master);
    this.windSrc.start();
  }
  update(throttle, speed, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, m = this.muted ? 0 : 1;
    const rpm = flying ? 0.25 + throttle * 0.75 : 0;
    this.oscA.frequency.setTargetAtTime(48 + rpm * 96, t, 0.1);
    this.oscB.frequency.setTargetAtTime(24 + rpm * 48, t, 0.1);
    this.engineGain.gain.setTargetAtTime(m * (flying ? 0.05 + throttle * 0.11 : 0), t, 0.15);
    this.windGain.gain.setTargetAtTime(m * Math.min(0.14, speed / 900), t, 0.2);
  }
  blip(freq, dur = 0.14, type = 'sine', gain = 0.16, slide = 0) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), c.currentTime + dur);
    g.gain.setValueAtTime(gain, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    o.connect(g); g.connect(this.master); o.start(); o.stop(c.currentTime + dur + 0.02);
  }
  stamp() { this.blip(880, 0.12, 'triangle', 0.18); setTimeout(() => this.blip(1318, 0.18, 'triangle', 0.16), 90); }
  warn() { this.blip(196, 0.22, 'square', 0.07); }
  thud() { this.blip(72, 0.4, 'sine', 0.3, -40); }
  fanfare() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.blip(f, 0.3, 'triangle', 0.16), i * 140)); }
}
