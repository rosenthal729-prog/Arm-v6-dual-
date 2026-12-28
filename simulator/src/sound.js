// Servo whir that follows joint speed, plus small clicks for grabs. Starts after the first tap, as browsers require.
import { settings } from "./settings.js";
export class Sound {
  unlock() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {}); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const x = this.ctx = new C(); this.out = x.createGain(); this.out.gain.value = 0; this.out.connect(x.destination);
    const voice = (type, freq, q) => { const o = x.createOscillator(), f = x.createBiquadFilter(), g = x.createGain(); o.type = type; o.frequency.value = freq; f.type = "bandpass"; f.frequency.value = freq * 3; f.Q.value = q; g.gain.value = 0; o.connect(f); f.connect(g); g.connect(this.out); o.start(); return { o, f, g }; };
    this.arm = voice("sawtooth", 110, 4); this.claw = voice("triangle", 320, 2);
  }
  update(joint, claw) { // degrees per second, claw fraction per second
    if (!this.ctx) return; const t = this.ctx.currentTime, a = Math.min(1, joint / 90), c = Math.min(1, claw / 2);
    this.out.gain.setTargetAtTime(settings.muted ? 0 : settings.volume, t, 0.03);
    this.arm.o.frequency.setTargetAtTime(100 + a * 130, t, 0.05); this.arm.f.frequency.setTargetAtTime(380 + a * 420, t, 0.05); this.arm.g.gain.setTargetAtTime(a > 0.02 ? 0.05 + a * 0.12 : 0, t, 0.05);
    this.claw.o.frequency.setTargetAtTime(300 + c * 160, t, 0.04); this.claw.g.gain.setTargetAtTime(c > 0.02 ? 0.05 + c * 0.06 : 0, t, 0.04);
  }
  click(freq = 760, gain = 0.14) {
    if (!this.ctx || settings.muted) return; const x = this.ctx, o = x.createOscillator(), g = x.createGain(); o.frequency.value = freq; g.gain.value = gain; g.gain.exponentialRampToValueAtTime(1e-4, x.currentTime + 0.09); o.connect(g); g.connect(this.out); o.start(); o.stop(x.currentTime + 0.1);
  }
}
