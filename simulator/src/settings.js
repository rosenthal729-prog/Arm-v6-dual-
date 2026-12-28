// Every value a person can tune. Saved in this browser only.
import { FINISHES } from "./finishes.js";
const KEY = "arm-v3-webxr-settings";
export const DEFAULTS = Object.freeze({
  open: 50, closed: 20, sensitivity: 1, maxClamp: 82, motionScale: 1, damping: 0.5,
  scale: 3, height: 0.8, hand: "right", tilt: false, follow: true, motor: 60, preload: 1.5, band: 1, cables: true, sleeve: 20, finish: "Black and silver", volume: 0.5, muted: false, readAloud: false,
});
export const RANGE = Object.freeze({
  open: [30, 110, 1], closed: [5, 45, 1], sensitivity: [0.25, 2.5, 0.05], maxClamp: [30, 100, 1], motionScale: [0.25, 1.5, 0.05], damping: [0, 1, 0.05],
  motor: [10, 150, 5], preload: [0.5, 4, 0.1], band: [0.3, 2, 0.05],
  sleeve: [0, 100, 5], height: [0.45, 1.2, 0.01], volume: [0, 1, 0.05],
});
const safe = (f) => { try { return f(); } catch { return null; } };
export function clean(raw) {
  const out = { ...DEFAULTS };
  for (const k in DEFAULTS) if (typeof raw?.[k] === typeof DEFAULTS[k] && (typeof raw[k] !== "number" || Number.isFinite(raw[k]))) out[k] = raw[k];
  for (const k in RANGE) out[k] = Math.min(RANGE[k][1], Math.max(RANGE[k][0], out[k]));
  if (![1, 2, 3, 4].includes(out.scale)) out.scale = 3;
  if (!FINISHES[out.finish]) out.finish = DEFAULTS.finish;
  if (out.hand !== "left") out.hand = "right";
  if (out.open - out.closed < 8) out.closed = Math.max(5, out.open - 8);
  return out;
}
export const settings = clean(safe(() => JSON.parse(localStorage.getItem(KEY) || "{}")));
export function change(patch) { Object.assign(settings, clean({ ...settings, ...patch })); safe(() => localStorage.setItem(KEY, JSON.stringify(settings))); }
const TUNED = ["open", "closed", "sensitivity", "maxClamp", "motionScale", "damping", "motor", "preload", "band"];
export function resetTuning() { change(Object.fromEntries(TUNED.map((k) => [k, DEFAULTS[k]]))); }
