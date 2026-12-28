// Pure hand logic, so it can be tested without a headset.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const TIPS = ["thumb-tip", "index-finger-tip", "middle-finger-tip", "ring-finger-tip", "pinky-finger-tip"];

/** Mean distance of the five fingertips from their centre, in mm. */
export function spreadMm(j) {
  const p = TIPS.map((n) => j[n]); if (p.some((v) => !v)) return null;
  const c = { x: 0, y: 0, z: 0 }; for (const v of p) { c.x += v.x / 5; c.y += v.y / 5; c.z += v.z / 5; }
  return (p.reduce((s, v) => s + dist(v, c), 0) / 5) * 1000;
}
export const gripFromSpread = (mm, { open, closed, sensitivity = 1, maxClamp = 100 }) => clamp(((open - mm) / Math.max(5, open - closed)) * sensitivity, 0, maxClamp / 100);
/** Index finger out, the others curled toward the wrist. */
export function isPointing(j) {
  const w = j.wrist; if (!w || TIPS.some((n) => !j[n])) return false;
  const i = dist(j["index-finger-tip"], w), others = ["middle-finger-tip", "ring-finger-tip", "pinky-finger-tip"].map((n) => dist(j[n], w));
  return i > 0.13 && others.every((d) => d < i * 0.72);
}
/** Turns hand motion into claw motion from wherever the hand was when tracking began. */
export class RelativeDrive {
  constructor() { this.anchor = null; }
  drop() { this.anchor = null; }
  /** hand and tip in bench metres; yaw in degrees. */
  update(hand, yaw, tip, wrist, key, dt, gain = 1, rate = 18) {
    if (!this.anchor || this.anchor.key !== key) { this.anchor = { key, hand: { ...hand }, yaw, tip: { ...tip }, wrist }; this.out = { ...tip }; this.w = wrist; }
    const a = this.anchor, k = 1 - Math.exp(-dt * rate);
    const to = { x: a.tip.x + (hand.x - a.hand.x) * gain, y: a.tip.y + (hand.y - a.hand.y) * gain, z: a.tip.z + (hand.z - a.hand.z) * gain };
    for (const c of ["x", "y", "z"]) this.out[c] += (to[c] - this.out[c]) * k;
    const d = ((((yaw - a.yaw + 180) % 360) + 360) % 360) - 180;
    this.w += (a.wrist - d - this.w) * k; // seen from above the claw hangs upside down, so the sign flips
    return { ...this.out, wrist: this.w };
  }
}
