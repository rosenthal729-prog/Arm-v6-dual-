// Where the eight MG90S servos of each arm sit, and how each tendon runs from its spool to the arm.
// They are stacked in three tiers under the arm, on the side away from the shared centre: two upper-section
// spools, two more below them, then the four small lower-section spools. The arms can then stand apart freely.
import { ARM_BASES, BENCH, DEG, TENDON } from "./config.js";
import { SPOOL } from "./tension.js";

export const SERVO = Object.freeze({ long: 0.0228, wide: 0.0122, tall: 0.0285, spool: 0.004, pulley: 0.0025, shaft: 0.0055 });
export const TIERS = Object.freeze([-0.018, -0.052, -0.086]); // spool height below the desk top
// Spool centres seen from the arm: metres outward, metres sideways.
const SMALL = 0.041, at = (d) => [SMALL * Math.cos(d * DEG), SMALL * Math.sin(d * DEG)];
export const SPOTS = [[[0.037, -0.0365], [0.037, 0.0365]], [[0.037, -0.0365], [0.037, 0.0365]], [at(-84), at(-28), at(28), at(84)]];

const segPoint = (a, b, p) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]); };
const cross = (a, b, c, d) => { const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b); };
const segGap = (a, b, c, d) => (cross(a, b, c, d) ? 0 : Math.min(segPoint(a, b, c), segPoint(a, b, d), segPoint(c, d, a), segPoint(c, d, b)));
const orders = (n) => (n.length < 2 ? [n] : n.flatMap((x, i) => orders([...n.slice(0, i), ...n.slice(i + 1)]).map((r) => [x, ...r])));

const cache = [];
/** Each motor in the arm base frame: spool centre, guide pulley, the point where the line leaves the spool, and its turning direction. */
export function motorLayout(index) {
  if (cache[index]) return cache[index];
  const b = ARM_BASES[index], out = Math.atan2(b.z, b.x), c = Math.cos(out), s = Math.sin(out), spin = ([u, v]) => [u * c - v * s, u * s + v * c];
  const holes = TENDON.list.map(([, a]) => [0.00994 * Math.cos(a * DEG), -0.00994 * Math.sin(a * DEG)]);
  const leave = (h, o, r, side) => { const dx = h[0] - o[0], dz = h[1] - o[1], t = Math.atan2(dz, dx) + side * Math.acos(r / Math.hypot(dx, dz)); return [o[0] + r * Math.cos(t), o[1] + r * Math.sin(t)]; };
  // Try every way to pair tendons with spools, and keep the one whose lines stay furthest from each other.
  const pick = (ids, spots, g) => {
    let best = { gap: -1 }; const r = SPOOL[g] / 1000;
    for (const order of orders(ids)) for (let m = 0; m < 16; m++) {
      const lines = order.map((id, k) => ({ id, tier: spots[k].tier, o: spots[k].o, h: holes[id], side: m & (1 << k) ? 1 : -1 })); lines.forEach((l) => (l.e = leave(l.h, l.o, r, l.side)));
      let gap = 1;
      for (const l of lines) {
        for (let i = 0; i < 8; i++) if (i !== l.id && (g ? ids.includes(i) ? lines.find((k) => k.id === i).tier >= l.tier : true : ids.includes(i))) gap = Math.min(gap, segPoint(l.h, l.e, holes[i])); // lines that still run down past this one
        for (const k of lines) if (k !== l && k.tier === l.tier) gap = Math.min(gap, segGap(l.h, l.e, k.h, k.e), segPoint(l.h, l.e, k.o) - r);
      }
      if (gap > best.gap) best = { gap, lines };
    }
    return best;
  };
  const spots = (tiers) => tiers.flatMap((tier) => SPOTS[tier].map((p) => ({ tier, o: spin(p) })));
  const low = pick([0, 1, 2, 3], spots([2]), 0), up = pick([4, 5, 6, 7], spots([0, 1]), 1), list = [];
  for (const [g, set] of [[0, low], [1, up]]) for (const l of set.lines) {
    const y = TIERS[l.tier] - BENCH.pedestal, w = [l.e[0] - l.o[0], l.e[1] - l.o[1]], away = [l.e[0] - l.h[0], l.e[1] - l.h[1]];
    list[l.id] = { id: TENDON.list[l.id][0], group: g, tier: l.tier, radius: SPOOL[g] / 1000, gap: set.gap, angle: Math.atan2(l.o[1], l.o[0]), sign: Math.sign(w[1] * away[0] - w[0] * away[1]) || 1, centre: [l.o[0], y, l.o[1]], leave: [l.e[0], y, l.e[1]], pulley: [l.h[0], y, l.h[1]] };
  }
  return (cache[index] = list);
}
