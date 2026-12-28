// Eight MG90S servos per arm, each with a spool that winds one tendon, on two rings under the table.
// The hardware design uses an under-desk base with the servos upright and each line running flat to a guide pulley, then straight up.
// The spools for 8 joints are too big for four separate 160 mm housings at this arm spacing, so the shared rings are a proposal.
import { ARM_BASES, BENCH, DEG, TENDON } from "./config.js";
import { SPOOL } from "./tension.js";

const RING = [0.135, 0.19], LEVEL = [-0.0225, -0.0165]; // lower-section spools inside and deeper, upper-section spools outside
export const SERVO = Object.freeze({ long: 0.0228, wide: 0.0122, tall: 0.0285, spool: 0.004, pulley: 0.0025 });

/** Where each motor stands, in the arm base frame: spool centre, guide pulley, and the point where the line leaves the spool. */
export function motorLayout(index) {
  const b = ARM_BASES[index], out = Math.atan2(b.z, b.x), spots = [-33.75, -11.25, 11.25, 33.75];
  return TENDON.list.map(([id, a, g], i) => {
    const hole = { x: 0.00994 * Math.cos(a * DEG), z: -0.00994 * Math.sin(a * DEG) };
    const side = Math.atan2(hole.z + b.z, hole.x + b.x); // pulleys that sit further round go to motors further round, so lines do not cross
    return { id, g, i, hole, turn: Math.atan2(Math.sin(side - out), Math.cos(side - out)) };
  }).map((m, _, all) => {
    const order = all.filter((k) => k.g === m.g).sort((p, q) => p.turn - q.turn || p.i - q.i).indexOf(m), at = out + spots[order] * DEG;
    const r = SPOOL[m.g] / 1000, y = LEVEL[m.g] - BENCH.pedestal, c = { x: RING[m.g] * Math.cos(at) - b.x, z: RING[m.g] * Math.sin(at) - b.z };
    const dx = m.hole.x - c.x, dz = m.hole.z - c.z, d = Math.hypot(dx, dz), t = Math.atan2(dz, dx) + Math.acos(r / d); // tangent from the pulley to the groove
    return { id: m.id, group: m.g, radius: r, angle: at, centre: [c.x, y, c.z], leave: [c.x + r * Math.cos(t), y, c.z + r * Math.sin(t)], pulley: [m.hole.x, y, m.hole.z] };
  });
}
