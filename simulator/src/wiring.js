// Where every wire in the tray runs. Wires lie flat in channels on the tray floor, turn square corners, and rise beside the part they feed.
// Plain geometry, so tests can check that no wire passes through a part or a spool.
import { ARM_BASES } from "./config.js";
import { TRAY, placements } from "./parts.js";

const mm = 0.001, FLOOR = TRAY.floor / mm + 3, GAP = 1.6, DUCT = 166, ARM = 67.9, RISE = 157;
export const WIRE = Object.freeze({ radius: 0.0007, motor: 0xd98032, claw: 0x8a5cc2, plus: 0xc22f28, minus: 0x15171a, usb: 0x4b8fe0, camera: 0xf1f4f7 });

/** Round the corners of a path. Points in metres. */
export function round(points, r = 0.004) {
  const out = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]], to = (p) => { const d = p.map((v, k) => v - b[k]), l = Math.hypot(...d) || 1, s = Math.min(r, l / 2) / l; return b.map((v, k) => v + d[k] * s); }, p = to(a), q = to(c);
    for (const t of [0, 0.3, 0.7, 1]) out.push(b.map((v, k) => (1 - t) ** 2 * p[k] + 2 * t * (1 - t) * v + t * t * q[k]));
  }
  out.push(points.at(-1)); return out;
}

/** { wires: [{ kind, from, to, arm, points }], channels: [{ x, z, w, d }] } in bench metres. */
export function wiring() {
  const spots = placements(), wires = [], channels = [];
  ARM_BASES.forEach((b, arm) => {
    // Local frame of this arm's control box: a points outward through the box, t runs along the desk edge toward the arm's corner.
    const side = Math.atan2(b.z, b.x) - Math.PI / 4, c = Math.cos(side), s = Math.sin(side), out = ([a, t, y]) => [(a * c - t * s) * mm, y * mm, (a * s + t * c) * mm];
    const run = (kind, from, to, list) => wires.push({ kind, from, to, arm, points: round(list.map(out)) });
    const motors = spots.filter((p) => p.part === "servo" && p.arm === arm).map((p) => ({ a: (p.x * c + p.z * s) / mm, t: (-p.x * s + p.z * c) / mm, y: p.y / mm }));
    const high = (first) => motors.filter((m) => m.y > -90 && m.a > m.t === first).sort((p, q) => q.y - p.y), low = motors.filter((m) => m.y < -90), near = (a, t) => low.reduce((x, m) => (Math.hypot(m.a - a, m.t - t) < Math.hypot(x.a - a, x.t - t) ? m : x));
    const [h1, h2] = high(true), [v1, v2] = high(false);
    // Lanes are ordered so that a wire leaving the bundle never crosses another one.
    const lanes = [["low1", near(95, 46)], ["low2", near(46, 95)], ["v", v1], ["v", v2], ["claw", null], ["low2", near(78, 102)], ["low1", near(102, 78)], ["h", h1], ["h", h2]];
    lanes.forEach(([way, m], k) => {
      const d = (k - 4) * GAP, head = [[213, -20 + d, -104], [213, -20 + d, -101], [DUCT + d, -20 + d, -101], [DUCT + d, -20 + d, FLOOR]], turn = [DUCT + d, ARM + d, FLOOR];
      if (way === "claw") return run("claw", "pca", "arm", [...head, turn, [ARM, ARM, FLOOR], [ARM, ARM, -13]]);
      if (way === "h") return run("motor", "pca", "servo", [...head, turn, [RISE, ARM + d, FLOOR], [RISE, ARM + d, m.y - 5], [m.a + 17, ARM + d, m.y - 5], [m.a + 17, ARM, m.y - 5], [m.a + 10, ARM, m.y - 5]]);
      if (way === "v") return run("motor", "pca", "servo", [...head, turn, [ARM + d, ARM + d, FLOOR], [ARM + d, RISE, FLOOR], [ARM + d, RISE, m.y - 5], [ARM + d, m.t + 10, m.y - 5]]);
      if (way === "low1") return run("motor", "pca", "servo", [...head, turn, [m.a, ARM + d, FLOOR], [m.a, m.t, FLOOR], [m.a, m.t, m.y - 10]]);
      return run("motor", "pca", "servo", [...head, turn, [ARM + d, ARM + d, FLOOR], [ARM + d, m.t, FLOOR], [m.a, m.t, FLOOR], [m.a, m.t, m.y - 10]]);
    });
    // Power: supply, fuse, then the servo board. The return goes through the current sensor.
    run("plus", "psu", "holder", [[188, 103.5, -108], [191, 100.5, -108], [219, 100.5, -108], [219, 60, -108], [219, 60, -118], [219, 53, -118]]);
    run("plus", "holder", "pca", [[219, 38, -119], [208, 38, -119], [208, 14, -119], [208, 14, -112], [215, 14, -112], [215, 9, -112]]);
    run("minus", "psu", "ina", [[181, 96.8, -112], [184, 93.8, -112], [190, 93.8, -112], [190, 62, -112], [190, 62, -119], [190, 55, -119]]);
    const hubEdge = Math.abs(c) > 0.5 ? 52 : 23, spread = Math.abs(c) > 0.5 ? 6 : 14;
    run("usb", "esp32", "hub", [[183, -2, -116], [174, -2, -116], [174, -2, -121], [150, -2, -121], [150, -2, FLOOR], [hubEdge + 12, -2, FLOOR], [hubEdge + 12, spread, FLOOR], [hubEdge + 12, spread, -113], [hubEdge, spread, -113]]);
    const duct = (a0, a1, t0, t1) => { const p = out([(a0 + a1) / 2, (t0 + t1) / 2, 0]), swap = Math.abs(c) < 0.5, w = (a1 - a0) * mm, d = (t1 - t0) * mm; channels.push({ x: p[0], z: p[2], w: swap ? d : w, d: swap ? w : d, long: swap ? w > d ? "z" : "x" : w > d ? "x" : "z" }); };
    duct(DUCT - 8.5, DUCT + 8.5, -30, ARM + 8.5); duct(ARM - 8.5, DUCT - 8.5, ARM - 8.5, ARM + 8.5); duct(ARM - 8.5, ARM + 8.5, ARM + 8.5, RISE + 3);
  });
  const plain = (kind, from, to, list) => wires.push({ kind, from, to, arm: null, points: round(list.map((p) => p.map((v) => v * mm))) });
  plain("usb", "jetson", "hub", [[-49, -42, 14], [-62, -42, 14], [-62, -109, 14], [-52, -109, 14]]);
  plain("camera", "camera", "jetson", [[0, -13, -243], [0, -17, -243], [0, -17, -46], [0, -36, -46], [0, -36, -38]]);
  return { wires, channels };
}
