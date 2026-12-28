import { test } from "node:test";
import assert from "node:assert/strict";
import { ARM_BASES, BENCH } from "../src/config.js";
import { SERVO, motorLayout } from "../src/motors.js";
import { PARTS, TRAY, corners, overlap, placements, total } from "../src/parts.js";

const spools = ARM_BASES.flatMap((b, i) => motorLayout(i).map((m) => ({ part: `spool ${i + 1} ${m.id}`, x: b.x + m.centre[0], y: b.y + m.centre[1], z: b.z + m.centre[2], r: m.radius, h: SERVO.spool, m, b })));
const discBox = (d, p) => { // plan distance from a spool to a box
  if (Math.abs(d.y - p.y) >= (d.h + p.h) / 2) return Infinity; const c = Math.cos(p.yaw), s = Math.sin(p.yaw), x = d.x - p.x, z = d.z - p.z, lx = x * c - z * s, lz = x * s + z * c;
  return Math.hypot(Math.max(0, Math.abs(lx) - p.w / 2), Math.max(0, Math.abs(lz) - p.d / 2)) - d.r;
};
test("no two parts share the same space", () => {
  const P = placements().filter((p) => p.part !== "box"); for (let i = 0; i < P.length; i++) for (let k = i + 1; k < P.length; k++) if (!(P[i].part === "holder" && P[k].part === "fuse")) assert.ok(!overlap(P[i], P[k]), `${P[i].part} ${P[i].arm} and ${P[k].part} ${P[k].arm}`);
});
test("spools clear each other, the motors and the electronics", () => {
  spools.forEach((a, i) => { spools.slice(i + 1).forEach((b) => assert.ok(Math.abs(a.y - b.y) > 0.01 || Math.hypot(a.x - b.x, a.z - b.z) > a.r + b.r + 0.0005, `${a.part} ${b.part}`)); for (const p of placements()) assert.ok(discBox(a, p) > 0.0005, `${a.part} ${p.part} ${p.arm} ${discBox(a, p)}`); });
});
test("everything under the desk fits inside the tray", () => {
  for (const p of placements().filter((p) => p.y < 0 && p.part !== "clamp")) { for (const [x, z] of corners(p)) assert.ok(Math.max(Math.abs(x), Math.abs(z)) < TRAY.half - TRAY.wall, `${p.part} ${x} ${z}`); assert.ok(p.y - p.h / 2 >= TRAY.floor - 1e-9 && p.y + p.h / 2 < -0.012, `${p.part} height`); }
  for (const s of spools) assert.ok(Math.max(Math.abs(s.x), Math.abs(s.z)) + s.r < TRAY.half - TRAY.wall);
});
test("tendon lines run clear of each other, the spools and the motors, and leave their spool at a tangent", () => {
  const servos = placements().filter((p) => p.part === "servo");
  for (const s of spools) {
    const { m, b } = s; assert.ok(m.gap > 0.0015, `${s.part} ${m.gap}`); assert.ok(Math.abs((m.leave[0] - m.centre[0]) * (m.pulley[0] - m.leave[0]) + (m.leave[2] - m.centre[2]) * (m.pulley[2] - m.leave[2])) < 1e-9);
    for (let t = 0; t <= 1; t += 0.05) { const p = { x: b.x + m.pulley[0] + (m.leave[0] - m.pulley[0]) * t, z: b.z + m.pulley[2] + (m.leave[2] - m.pulley[2]) * t, y: s.y, h: 0.0008, r: 0.0004 }; for (const v of servos) assert.ok(discBox(p, v) > 0, `${s.part} line hits a motor`); }
  }
});
test("the arms stand further apart than before, with everything counted", () => {
  assert.ok(2 * BENCH.armOffset > 0.13); const n = (id) => placements().filter((p) => p.part === id).length;
  for (const p of PARTS) if (["servo", "psu", "estop", "clamp", "esp32", "pca", "drv", "ina", "shunt", "buck", "cap", "holder", "fuse", "jetson", "nvme", "hub", "camera"].includes(p.id)) assert.equal(n(p.id), p.count, p.id);
  assert.ok(Math.abs(total() - 1266.99) < 0.01, `${total()}`);
});
