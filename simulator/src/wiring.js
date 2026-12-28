// Where every wire in the tray runs. Wires lie flat in channels on the tray floor, turn square corners, and rise beside the part they feed.
// Plain geometry, so tests can check that no wire passes through a part or a spool.
import { ARM_BASES, BENCH } from "./config.js";
import { BOX, MAST, TRAY, placements } from "./parts.js";

const mm = 0.001, FLOOR = TRAY.floor / mm + 3, GAP = 1.6, ARM = (BENCH.reach / mm) * Math.SQRT1_2, DUCT = BOX / mm - 46, RISE = ARM + 90.5;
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

/** { wires: [{ kind, from, to, arm, points }], channels: [{ x, z, long, wide, turn }] } in bench metres. */
export function wiring() {
  const spots = placements(), wires = [], channels = [];
  ARM_BASES.forEach((b, arm) => {
    // Local frame of this arm's control box: a points outward through the box, t runs along the desk edge toward the arm's corner.
    const side = Math.atan2(b.z, b.x) - Math.PI / 4, c = Math.cos(side), s = Math.sin(side), out = ([a, t, y]) => [(a * c - t * s) * mm, y * mm, (a * s + t * c) * mm];
    const run = (kind, from, to, list) => wires.push({ kind, from, to, arm, points: round(list.map(out)) });
    const motors = spots.filter((p) => p.part === "servo" && p.arm === arm).map((p) => ({ a: (p.x * c + p.z * s) / mm, t: (-p.x * s + p.z * c) / mm, y: p.y / mm }));
    const high = (first) => motors.filter((m) => m.y > -90 && m.a > m.t === first).sort((p, q) => q.y - p.y), low = motors.filter((m) => m.y < -90), near = (a, t) => low.reduce((x, m) => (Math.hypot(m.a - a, m.t - t) < Math.hypot(x.a - a, x.t - t) ? m : x));
    const shift = BOX / mm - 212, end = ARM + 105 * Math.SQRT1_2 - 142.1; // how far the box and the supply sit from where these paths were first drawn
    const [h1, h2] = high(true), [v1, v2] = high(false);
    // Lanes are ordered so that a wire leaving the bundle never crosses another one.
    const lanes = [["low1", near(ARM + 27, ARM - 22)], ["low2", near(ARM - 22, ARM + 27)], ["v", v1], ["v", v2], ["claw", null], ["low2", near(ARM + 10, ARM + 34)], ["low1", near(ARM + 34, ARM + 10)], ["h", h1], ["h", h2]];
    lanes.forEach(([way, m], k) => {
      const d = (k - 4) * GAP, head = [[213 + shift, -20 + d, -104], [213 + shift, -20 + d, -101], [DUCT + d, -20 + d, -101], [DUCT + d, -20 + d, FLOOR]], turn = [DUCT + d, ARM + d, FLOOR];
      if (way === "claw") return run("claw", "pca", "arm", [...head, turn, [ARM, ARM, FLOOR], [ARM, ARM, -13]]);
      if (way === "h") return run("motor", "pca", "servo", [...head, turn, [RISE, ARM + d, FLOOR], [RISE, ARM + d, m.y - 5], [m.a + 17, ARM + d, m.y - 5], [m.a + 17, ARM, m.y - 5], [m.a + 10, ARM, m.y - 5]]);
      if (way === "v") return run("motor", "pca", "servo", [...head, turn, [ARM + d, ARM + d, FLOOR], [ARM + d, RISE, FLOOR], [ARM + d, RISE, m.y - 5], [ARM + d, m.t + 10, m.y - 5]]);
      if (way === "low1") return run("motor", "pca", "servo", [...head, turn, [m.a, ARM + d, FLOOR], [m.a, m.t, FLOOR], [m.a, m.t, m.y - 10]]);
      return run("motor", "pca", "servo", [...head, turn, [ARM + d, ARM + d, FLOOR], [ARM + d, m.t, FLOOR], [m.a, m.t, FLOOR], [m.a, m.t, m.y - 10]]);
    });
    // Power: supply, fuse, then the servo board. The return goes through the current sensor.
    run("plus", "psu", "holder", [[188 + end, 103.5 + end, -108], [191 + end, 100.5 + end, -108], [219 + shift, 100.5 + end, -108], [219 + shift, 60, -108], [219 + shift, 60, -118], [219 + shift, 53, -118]]);
    run("plus", "holder", "pca", [[219, 38, -119], [208, 38, -119], [208, 14, -119], [208, 14, -112], [215, 14, -112], [215, 9, -112]].map(([a, t, y]) => [a + shift, t, y]));
    run("minus", "psu", "ina", [[181 + end, 96.8 + end, -112], [184 + end, 93.8 + end, -112], [190 + shift, 93.8 + end, -112], [190 + shift, 62, -112], [190 + shift, 62, -119], [190 + shift, 55, -119]]);
    // USB comes in along the diagonal, then squares up to the long side of the hub.
    const usb = [[183 + shift, -2, -116], [174 + shift, -2, -116], [174 + shift, -2, -121], [DUCT - 14, -2, -121], [DUCT - 14, -2, FLOOR], [78, -2, FLOOR]].map(out), [x, , z] = usb.at(-1), sx = Math.sign(x), hub = (px, y, pz) => [px * mm, y * mm, pz * mm];
    wires.push({ kind: "usb", from: "esp32", to: "hub", arm, points: round([...usb, hub(sx * 32, FLOOR, z / mm), hub(sx * 32, FLOOR, Math.sign(z) * 34), hub(sx * 32, -113, Math.sign(z) * 34), hub(sx * 32, -113, Math.sign(z) * 23)]) });
    const duct = (a0, a1, t0, t1) => { const p = out([(a0 + a1) / 2, (t0 + t1) / 2, 0]), flat = a1 - a0 > t1 - t0; channels.push({ x: p[0], z: p[2], long: flat ? a1 - a0 : t1 - t0, wide: flat ? t1 - t0 : a1 - a0, turn: side + (flat ? 0 : Math.PI / 2) }); };
    duct(DUCT - 8.5, DUCT + 8.5, -30, ARM + 8.5); duct(ARM - 8.5, DUCT - 8.5, ARM - 8.5, ARM + 8.5); duct(ARM - 8.5, ARM + 8.5, ARM + 8.5, RISE + 3);
  });
  const plain = (kind, from, to, list) => wires.push({ kind, from, to, arm: null, points: round(list.map((p) => p.map((v) => v * mm))) });
  plain("usb", "jetson", "hub", [[-49, -42, 14], [-62, -42, 14], [-62, -109, 14], [-52, -109, 14]]);
  const m = MAST / mm; plain("camera", "camera", "jetson", [[-m, 318, -m], [-m, -17, -m], [-58, -17, -58], [-58, -36, -58], [-40, -36, -58], [-40, -36, -38]]);
  return { wires, channels };
}
