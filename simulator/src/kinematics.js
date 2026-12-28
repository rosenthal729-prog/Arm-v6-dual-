import { ARM, SECTION_MAX, TENDON, CLAW, DEG } from "./config.js";

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const TIP = ARM.joint8ToCap + CLAW.tipFromCap;

/** q = [pitch1, yaw1, pitch2, yaw2] in degrees of section bend. Scales each section into its limit. */
export function limit(q) {
  const out = q.slice();
  for (let s = 0; s < 2; s++) {
    const b = Math.hypot(out[2 * s], out[2 * s + 1]);
    if (b > SECTION_MAX[s]) {
      out[2 * s] *= SECTION_MAX[s] / b;
      out[2 * s + 1] *= SECTION_MAX[s] / b;
    }
  }
  return out;
}

export function sections(q) {
  return ARM.sections.map((n, s) => {
    const bend = Math.hypot(q[2 * s], q[2 * s + 1]);
    const phi = Math.atan2(q[2 * s + 1], q[2 * s]);
    return { bend, phi, theta: (bend / n) * DEG, dir: (((phi / DEG) % 360) + 360) % 360 };
  });
}

/** Forward kinematics in the arm base frame (y up). Returns joint points, tip and tip axes. */
export function forward(q, tipLength = TIP) {
  const sec = sections(q);
  let px = 0, py = ARM.baseToJoint1, pz = 0;
  // columns of the current rotation: X, Y, Z
  let R = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const points = [[px, py, pz]];
  let j = 0;
  for (let s = 0; s < 2; s++) {
    const { theta, phi } = sec[s];
    const c = Math.cos(theta), n = Math.sin(theta), k = 1 - c;
    const ax = -Math.sin(phi), az = -Math.cos(phi);
    const L = [ // rotation about (ax, 0, az)
      c + ax * ax * k, -az * n, ax * az * k,
      az * n, c, -ax * n,
      ax * az * k, ax * n, c + az * az * k,
    ];
    for (let i = 0; i < ARM.sections[s]; i++, j++) {
      const M = new Array(9);
      for (let r = 0; r < 3; r++)
        for (let q2 = 0; q2 < 3; q2++)
          M[3 * r + q2] = R[3 * r] * L[q2] + R[3 * r + 1] * L[3 + q2] + R[3 * r + 2] * L[6 + q2];
      R = M;
      const len = j === ARM.joints - 1 ? ARM.joint8ToCap : ARM.pitch;
      px += R[1] * len; py += R[4] * len; pz += R[7] * len;
      points.push([px, py, pz]);
    }
  }
  const rest = tipLength - ARM.joint8ToCap;
  const axis = [R[1], R[4], R[7]];
  return {
    points,
    cap: [px, py, pz],
    axis,
    side: [R[0], R[3], R[6]],
    tip: [px + axis[0] * rest, py + axis[1] * rest, pz + axis[2] * rest],
    R,
  };
}

const residual = (q, t, axis, w) => {
  const f = forward(q);
  const r = [(f.tip[0] - t[0]) * 1000, (f.tip[1] - t[1]) * 1000, (f.tip[2] - t[2]) * 1000];
  if (axis && w) for (let i = 0; i < 3; i++) r.push((f.axis[i] - axis[i]) * w);
  return r;
};
const norm2 = (r) => r.reduce((s, v) => s + v * v, 0);

function solveLinear(A, b) {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    for (let r = i + 1; r < n; r++) {
      const m = A[r][i] / A[i][i];
      for (let c = i; c < n; c++) A[r][c] -= m * A[i][c];
      b[r] -= m * b[i];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let c = i + 1; c < n; c++) b[i] -= A[i][c] * b[c];
    b[i] /= A[i][i];
  }
  return b;
}

/** Damped least squares to a tip position (base frame), with an optional soft tip direction. */
export function solve(target, seed, { axis = null, weight = 0, iterations = 14 } = {}) {
  let q = limit(seed);
  let r = residual(q, target, axis, weight);
  let cost = norm2(r), mu = 0.02;
  const h = 0.05;
  for (let it = 0; it < iterations && cost > 1e-4; it++) {
    const J = [];
    for (let c = 0; c < 4; c++) {
      const p = q.slice(); p[c] += h;
      J.push(residual(p, target, axis, weight).map((v, i) => (v - r[i]) / h));
    }
    const A = J.map((a, i) => J.map((b, k) => a.reduce((s, v, m) => s + v * b[m], 0) + (i === k ? mu : 0)));
    const d = solveLinear(A, J.map((a) => -a.reduce((s, v, m) => s + v * r[m], 0)));
    const step = Math.min(1, 25 / (Math.hypot(...d) || 1));
    const next = limit(q.map((v, i) => v + d[i] * step));
    const nr = residual(next, target, axis, weight), nc = norm2(nr);
    if (nc < cost) { q = next; r = nr; cost = nc; mu = Math.max(1e-4, mu * 0.4); }
    else { mu *= 6; if (mu > 1e4) break; }
  }
  const f = forward(q);
  return { q, error: Math.hypot(f.tip[0] - target[0], f.tip[1] - target[1], f.tip[2] - target[2]), axis: f.axis };
}

/** Pose with the claw pointing down at a target: used by the co-pilot. */
export function solveDown(target, seed = null) {
  const phi = Math.atan2(-target[2], target[0]);
  const s = seed || [90 * Math.cos(phi), 90 * Math.sin(phi), 85 * Math.cos(phi), 85 * Math.sin(phi)];
  const first = solve(target, s, { axis: [0, -1, 0], weight: 4, iterations: 24 });
  const best = solve(target, first.q, { iterations: 14 });
  return { ...best, tilt: Math.acos(clamp(-best.axis[1], -1, 1)) / DEG };
}

const pull = (alpha, bend, dir) => {
  const c = Math.cos((alpha - dir) * DEG);
  return (c >= 0 ? TENDON.kIn : TENDON.kOut) * bend * DEG * c;
};
/** Tendon travel in mm from straight. Upper tendons also pass through the lower section. */
export function tendons(q) {
  const [lo, up] = sections(q);
  return TENDON.list.map(([id, a, g]) => ({
    id, mm: pull(a, lo.bend, lo.dir) + (g ? pull(a, up.bend, up.dir) : 0),
  }));
}
export function tendonLimits() {
  const [a, b] = SECTION_MAX.map((d) => d * DEG);
  return {
    lower: [-TENDON.kOut * a, TENDON.kIn * a],
    upper: [-TENDON.kOut * (a + b), TENDON.kIn * (a + b)],
  };
}
/** The complete pose in the command format arm_esp32.ino accepts. */
export function poseCommand(q, id) {
  const r = (v) => Math.round(v * 100) / 100;
  const [lo, up] = sections(q);
  return { id, cmd: "set_pose", lower: { bend: r(lo.bend), dir: r(lo.dir) }, upper: { bend: r(up.bend), dir: r(up.dir) } };
}
