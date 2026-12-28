import { CLAW } from "./config.js";
const PAD = 0.00025; // pad thickness that makes the open span match the measured 17.67 mm
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Two-stage v6 pinch: the proximal links swing in, then the distal links fold. grip is 0..1. */
export function clawAngles(grip) {
  const g = clamp(grip, 0, 1);
  const a = Math.min(1, g / 0.5), b = Math.max(0, (g - 0.5) / 0.5);
  return {
    proximal: CLAW.proximal[0] + a * (CLAW.proximal[1] - CLAW.proximal[0]),
    distal: CLAW.distal[0] + b * (CLAW.distal[1] - CLAW.distal[0]),
  };
}
/** Fingertip distance from the claw axis (m). */
export function fingerRadius(grip) {
  const { proximal, distal } = clawAngles(grip);
  const p = (proximal * Math.PI) / 180, d = (distal * Math.PI) / 180;
  const y = 0.018 * Math.cos(d) - 0.0134 * Math.sin(d) + 0.022;
  const z = 0.018 * Math.sin(d) + 0.0134 * Math.cos(d) - 0.0008;
  return Math.max(0, Math.abs(-0.0184 + y * Math.sin(p) + z * Math.cos(p)) - PAD);
}
/** The grip value at which the fingers touch an object of this radius. */
export function contactGrip(radius) {
  if (radius >= fingerRadius(0)) return 0;
  let lo = 0, hi = 1;
  for (let i = 0; i < 20; i++) {
    const m = (lo + hi) / 2;
    if (fingerRadius(m) > radius) lo = m; else hi = m;
  }
  return hi;
}
/** Radius the fingers meet on an object. */
export const gripRadius = (o) => (o.kind === "cube" ? o.size * 0.5 : o.radius);
/** Radius that has to clear the open fingers. A cube needs its flats lined up with the fingers. */
export const clearRadius = (o) => (o.kind === "cube" ? (o.size / CLAW.maxCube) * CLAW.openRadius : o.radius);
export const fitsClaw = (o) => clearRadius(o) < CLAW.openRadius - 0.0004;
