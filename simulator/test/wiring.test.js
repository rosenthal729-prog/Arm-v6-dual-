import { test } from "node:test";
import assert from "node:assert/strict";
import { ARM_BASES } from "../src/config.js";
import { SERVO, motorLayout } from "../src/motors.js";
import { TRAY, placements } from "../src/parts.js";
import { WIRE, wiring } from "../src/wiring.js";

const { wires } = wiring(), parts = placements().filter((p) => p.part !== "box");
const dense = (w) => w.points.slice(1).flatMap((b, i) => { const a = w.points[i], n = Math.max(1, Math.ceil(Math.hypot(...a.map((v, k) => v - b[k])) / 0.0015)); return Array.from({ length: n }, (_, j) => a.map((v, k) => v + ((b[k] - v) * j) / n)); });
const inside = ([x, y, z], p) => { const c = Math.cos(p.yaw), s = Math.sin(p.yaw), X = x - p.x, Z = z - p.z; return Math.abs(X * c - Z * s) < p.w / 2 && Math.abs(X * s + Z * c) < p.d / 2 && Math.abs(y - p.y) < p.h / 2; };

test("every motor, board and computer has its wires", () => {
  const n = (k) => wires.filter((w) => w.kind === k).length; assert.deepEqual([n("motor"), n("claw"), n("plus"), n("minus"), n("usb"), n("camera")], [32, 4, 8, 4, 5, 1]);
  for (const w of wires) for (const [id, p] of [[w.from, w.points[0]], [w.to, w.points.at(-1)]]) { if (id === "arm" || (id === "camera")) continue; const d = Math.min(...parts.filter((k) => k.part === id && (w.arm === null || k.arm === undefined || k.arm === w.arm)).map((k) => { const c = Math.cos(k.yaw), s = Math.sin(k.yaw), X = p[0] - k.x, Z = p[2] - k.z; return Math.hypot(Math.max(0, Math.abs(X * c - Z * s) - k.w / 2), Math.max(0, Math.abs(p[1] - k.y) - k.h / 2), Math.max(0, Math.abs(X * s + Z * c) - k.d / 2)); })); assert.ok(d < 0.004, `${w.kind} ${w.arm} at ${id}: ${(d * 1000).toFixed(1)} mm`); }
});
test("no wire runs through a part it does not feed, a spool, or the tray", () => {
  const spools = ARM_BASES.flatMap((b, i) => motorLayout(i).map((m) => ({ x: b.x + m.centre[0], y: b.y + m.centre[1], z: b.z + m.centre[2], r: m.radius })));
  for (const w of wires) for (const p of dense(w)) {
    for (const k of parts) if (![w.from, w.to].includes(k.part) && !(k.part === "shunt" || k.part === "fuse")) assert.ok(!inside(p, k), `${w.kind} ${w.arm} to ${w.to} in ${k.part} ${k.arm} at ${p.map((v) => (v * 1000).toFixed())}`);
    for (const s of spools) assert.ok(Math.abs(p[1] - s.y) > SERVO.spool / 2 + WIRE.radius || Math.hypot(p[0] - s.x, p[2] - s.z) > s.r + WIRE.radius, `${w.kind} ${w.arm} in a spool at ${p.map((v) => (v * 1000).toFixed())}`);
    assert.ok(p[1] - WIRE.radius > TRAY.floor && Math.max(Math.abs(p[0]), Math.abs(p[2])) < TRAY.half - TRAY.wall);
  }
});
test("wires do not run through each other", () => {
  const D = wires.map(dense); for (let i = 0; i < D.length; i++) for (let k = i + 1; k < D.length; k++) { if (wires[i].arm !== wires[k].arm) continue; for (const a of D[i]) for (const b of D[k]) assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 2 * WIRE.radius - 0.0002, `${wires[i].kind} to ${wires[i].to} and ${wires[k].kind} to ${wires[k].to}, arm ${wires[i].arm}, at ${a.map((v) => (v * 1000).toFixed())}`); }
});
