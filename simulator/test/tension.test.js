import { test } from "node:test";
import assert from "node:assert/strict";
import { World } from "../src/world.js";
import { ARM_BASES, BENCH } from "../src/config.js";
import { motorLayout } from "../src/motors.js";
import { BODY, closeRate, gravity, motorAngles, motorTurn, tendonPaths } from "../src/tension.js";
import { forward, tendons } from "../src/kinematics.js";
const run = (w, s, each) => { for (let i = 0; i < s * 90; i++) { w.step(1 / 90); each?.(i / 90); } };
const gap = (a) => 1000 * Math.hypot(...a.pose.tip.map((v, i) => v - a.drivePose.tip[i]));
const out = (tune) => { const w = new World(); w.solo = true; Object.assign(w.tune, tune); const a = w.arms[0]; a.goal = [60, 0, 30, 0]; return { w, a }; };

test("the motors set the pace and the arm follows them closely", () => {
  const time = (motor) => { const { w, a } = out({ motor }); let t = 0; while (motorTurn(a.goal.map((g, i) => g - a.drive[i])) > 0.1 && t < 60) { const was = motorAngles(a.drive); w.step(1 / 90); t += 1 / 90; motorAngles(a.drive).forEach((v, i) => assert.ok(Math.abs(v - was[i]) * 90 < motor * 1.12)); assert.ok(gap(a) < 8, `${gap(a)}`); } run(w, 1); assert.ok(gap(a) < 0.1, `${gap(a)}`); return t; };
  const slow = time(30), fast = time(90); assert.ok(slow > 2 * fast, `${slow} ${fast}`);
});
test("full bend stays inside 160 degrees of motor turn", () => {
  for (let g = 0; g < 2; g++) { const span = [1, -1].map((s) => motorAngles([146.1 * s, 0, 146.1 * s, 0].map((v) => v * (g ? Math.SQRT1_2 : 1)).map((v, i) => (g && i % 2 ? 146.1 * s * Math.SQRT1_2 : v)))[g ? 4 : 0]); assert.ok(Math.abs(span[0] - span[1] - 160) < 0.5, span.join()); }
});
test("motors and spools fit under the table without touching", () => {
  const all = [0, 1, 2, 3].flatMap((i) => motorLayout(i).map((m) => ({ ...m, x: m.centre[0] + ARM_BASES[i].x, z: m.centre[2] + ARM_BASES[i].z }))); assert.equal(all.length, 32);
  all.forEach((a, i) => { assert.ok(Math.hypot(a.x, a.z) + a.radius < BENCH.radius); all.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > a.radius + b.radius || a.group !== b.group, `${a.id} ${b.id}`)); });
  for (const m of all) assert.ok(Math.abs((m.leave[0] - m.centre[0]) * (m.pulley[0] - m.leave[0]) + (m.leave[2] - m.centre[2]) * (m.pulley[2] - m.leave[2])) < 1e-9);
});
test("tensions hold up the weight and stay between slack and stall", () => {
  const { w, a } = out(); run(w, 4); const need = gravity(a.q)[0]; let got = 0; a.tension.forEach((T, i) => { const al = [0, 90, 180, 270, 45, 135, 225, 315][i] * Math.PI / 180; got += T * Math.cos(al) * BODY.radius; });
  assert.ok(Math.abs(got + need[0]) < 1, `${got} ${need[0]}`); a.tension.forEach((T, i) => assert.ok(T > 0.05 && T < BODY.stall[i > 3 ? 1 : 0]));
});
test("the motors wind in more when a line would go slack", () => { const { w, a } = out({ preload: 0.5 }); run(w, 4); assert.equal(a.slack, false); assert.ok(gap(a) < 0.1); });
test("rubber bands set how fast the claw opens and slow it closing", () => {
  const time = (band, from, to) => { const w = new World(); w.tune.band = band; const a = w.arms[0]; w.objects = []; a.grip = from; a.gripGoal = to; let t = 0; while (Math.abs(a.grip - to) > 1e-3 && t < 9) { w.step(1 / 90); t += 1 / 90; } return t; };
  assert.ok(time(2, 1, 0) < time(0.5, 1, 0)); assert.ok(time(2, 0, 1) > time(0.5, 0, 1));
});
test("drawn tendons follow the arm and match the tendon travel", () => {
  const q = [50, 20, -30, 60], P = tendonPaths(q), S = tendonPaths([0, 0, 0, 0]), len = (p) => p.reduce((s, v, i) => s + (i ? Math.hypot(...v.map((x, k) => x - p[i - 1][k])) : 0), 0) * 1000;
  tendons(q).forEach((t, i) => assert.ok(Math.abs(len(S[i]) - len(P[i]) - t.mm) < 2.5, `${t.id} ${len(S[i]) - len(P[i])} ${t.mm}`)); assert.ok(forward(q));
});
test("the stiffer pinch band makes the last half of the close slower", () => assert.ok(closeRate(0.6, 1) < 0.85 * closeRate(0.4, 1)));
