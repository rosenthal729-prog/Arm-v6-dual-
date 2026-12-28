// How the arm gives: eight tendons, a spring in line with each one, and gravity.
// The servos set tendon lengths (arm.drive). The arm itself (arm.q) hangs on the springs, so it lags, overshoots a little and sags.
// Units here: mm, newtons, N mm, radians. Masses are estimates from parts_bom.md; the springs are a proposal, not a chosen part.
import { ARM, CLAW, DEG, SECTION_MAX, TENDON } from "./config.js";
import { forward, limit, sections } from "./kinematics.js";

export const TUNE = Object.freeze({ preload: 2.5, spring: 2, band: 1, trim: true });
export const BODY = Object.freeze({
  armMass: 0.036, clawMass: 0.036, clawCentre: 0.02, // kg, kg, m above the top cap
  radius: (TENDON.kIn + TENDON.kOut) / 2,             // working lever arm of a tendon
  inertia: [0.81, 0.29], damping: 0.4,
  // MG90S at 6 V holds 216 N mm. Spool radius is the full 8-joint travel over 160 degrees of servo turn.
  stall: [0, 1].map((g) => 216 / (((TENDON.kIn + TENDON.kOut) * (g ? SECTION_MAX[0] + SECTION_MAX[1] : SECTION_MAX[0]) * DEG) / (160 * DEG))),
});
const LOAD = { cube: 0.0021, peg: 0.0099, ball: 0.0011 }; // kg: printed cube and ball, steel peg
const LINES = TENDON.list.map(([, a, g]) => ({ c: Math.cos(a * DEG) * BODY.radius, s: Math.sin(a * DEG) * BODY.radius, g }));
const G = 9.81, clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Height energy (N mm) of the arm with its claw, and of 1 kg held at the fingertips. */
function energy(q) {
  const f = forward(q), each = BODY.armMass / ARM.joints; let own = 0;
  for (let i = 0; i < ARM.joints; i++) own += (each * (f.points[i][1] + f.points[i + 1][1])) / 2;
  own += BODY.clawMass * (f.cap[1] + f.axis[1] * BODY.clawCentre);
  return [own * G * 1000, (f.tip[1] - f.axis[1] * CLAW.cupDepth * 0.5) * G * 1000];
}
/** Torque of gravity on [lower pitch, lower yaw, upper pitch, upper yaw]: [own weight, per held kg]. */
export function gravity(q) {
  const own = [], held = [], h = 0.5;
  for (let i = 0; i < 4; i++) {
    const a = q.slice(), b = q.slice(); a[i] += h; b[i] -= h; const ea = energy(a), eb = energy(b);
    own.push(-(ea[0] - eb[0]) / (2 * h * DEG)); held.push(-(ea[1] - eb[1]) / (2 * h * DEG));
  }
  return [own, held];
}
export function initTension(arm) {
  Object.assign(arm, { drive: arm.q.slice(), speed: 0, v: [0, 0, 0, 0], tension: LINES.map(() => TUNE.preload), trimmed: null, trim: true, weight: null, weightKey: "", slack: false });
}
/** Advance arm.q for one step. Returns the new pose vector without applying it. */
export function hang(arm, object, tune, dt) {
  const key = arm.drive.join(); if (key !== arm.weightKey) { arm.weight = gravity(arm.drive); arm.weightKey = key; }
  const load = object ? LOAD[object.kind] || 0 : 0, tau = arm.weight[0].map((v, i) => v + arm.weight[1][i] * load);
  // The controller knows the weight and pulls a little harder to hold it up. It takes a moment to notice a new load.
  const want = tune.trim && arm.trim ? tau : [0, 0, 0, 0]; arm.trimmed = arm.trimmed ? arm.trimmed.map((v, i) => v + (want[i] - v) * Math.min(1, dt * 8)) : want.slice();
  const k = tune.spring, a = 2 * k * BODY.radius ** 2, t = arm.trimmed;
  const lead = [0, 0, 0, 0]; for (const x of [0, 1]) { lead[x] = -(t[x] - t[x + 2]) / a; lead[x + 2] = -(2 * t[x + 2] - t[x]) / a; }
  const cmd = arm.drive.map((v, i) => v * DEG + lead[i]);
  const q = arm.q.map((v) => v * DEG), v = arm.v, n = 3, h = dt / n;
  let pre = tune.preload;
  if (tune.trim && arm.trim) { let low = Infinity; for (const l of LINES) low = Math.min(low, pre + k * along(l, lead)); pre += Math.max(0, 0.3 - low); } // never let a line go slack
  for (let s = 0; s < n; s++) {
    const sum = tau.slice(), off = cmd.map((c, i) => c - q[i]);
    LINES.forEach((l, i) => {
      const T = clamp(pre + k * along(l, off), 0, BODY.stall[l.g]); arm.tension[i] = T;
      sum[0] += T * l.c; sum[1] += T * l.s; if (l.g) { sum[2] += T * l.c; sum[3] += T * l.s; }
    });
    for (let i = 0; i < 4; i++) {
      const I = BODY.inertia[i >> 1], K = i < 2 ? 2 * a : a; v[i] = (v[i] + (sum[i] / I) * h) / (1 + 2 * BODY.damping * Math.sqrt(K / I) * h); q[i] += v[i] * h;
    }
  }
  arm.slack = arm.tension.some((T) => T < 0.05);
  return limit(q.map((x) => x / DEG));
}
const along = (l, d) => l.c * d[0] + l.s * d[1] + (l.g ? l.c * d[2] + l.s * d[3] : 0);

/** The rubber bands pull the fingers open: fast when stretched, slower near the end. Closing works against them. */
export const openRate = (grip, band) => 3.4 * band * (0.2 + grip);
export const closeRate = (grip, band) => 2.2 * Math.max(0.25, 1 - 0.35 * band * grip);

/** Tendon hole positions on the arm, in the arm base frame, in metres. Returns one path per tendon. */
export function tendonPaths(q, bottom) {
  const s = sections(q), R = 0.00994, frames = [];
  let M = [1, 0, 0, 0, 1, 0, 0, 0, 1], p = [0, ARM.baseToJoint1, 0];
  for (let j = 0; j < ARM.joints; j++) {
    const { theta, phi } = s[j < ARM.sections[0] ? 0 : 1], c = Math.cos(theta), n = Math.sin(theta), k = 1 - c, x = -Math.sin(phi), z = -Math.cos(phi);
    const L = [c + x * x * k, -z * n, x * z * k, z * n, c, -x * n, x * z * k, x * n, c + z * z * k], N = [];
    for (let r = 0; r < 3; r++) for (let i = 0; i < 3; i++) N.push(M[3 * r] * L[i] + M[3 * r + 1] * L[3 + i] + M[3 * r + 2] * L[6 + i]);
    M = N; frames.push([M, p]); p = [p[0] + M[1] * ARM.pitch, p[1] + M[4] * ARM.pitch, p[2] + M[7] * ARM.pitch];
  }
  return TENDON.list.map(([, a, g]) => {
    const x = R * Math.cos(a * DEG), z = -R * Math.sin(a * DEG), path = [[x, bottom, z], [x, 0.005, z]];
    for (let j = 0; j < (g ? ARM.joints : ARM.sections[0]); j++) { const [m, o] = frames[j]; for (const y of [0.00417, 0.0092]) path.push([0, 1, 2].map((r) => o[r] + m[3 * r] * x + m[3 * r + 1] * y + m[3 * r + 2] * z)); }
    return path;
  });
}
