import { test } from "node:test";
import assert from "node:assert/strict";
import { World } from "../src/world.js";
import { BODY, gravity, tendonPaths } from "../src/tension.js";
import { forward, tendons } from "../src/kinematics.js";
const run = (w, s, each) => { for (let i = 0; i < s * 90; i++) { w.step(1 / 90); each?.(i / 90); } };
const gap = (a) => 1000 * Math.hypot(...a.pose.tip.map((v, i) => v - a.drivePose.tip[i]));
const out = (tune) => { const w = new World(); w.solo = true; Object.assign(w.tune, tune); const a = w.arms[0]; a.goal = [60, 0, 30, 0]; return { w, a }; };

test("a fast move lags, overshoots a little and settles on target", () => {
  const { w, a } = out(); let lag = 0; run(w, 1.5, () => { lag = Math.max(lag, gap(a)); }); assert.ok(lag > 2 && lag < 25, `${lag}`); run(w, 1.5); assert.ok(gap(a) < 0.1, `${gap(a)}`);
});
test("without weight adjustment the arm sags, more with soft springs", () => {
  const sag = [1.5, 5].map((spring) => { const { w, a } = out({ trim: false, spring, preload: 4 }); run(w, 4); assert.ok(a.pose.tip[1] < a.drivePose.tip[1]); return gap(a); });
  assert.ok(sag[0] > 2 * sag[1] && sag[1] > 0.5, sag.join());
});
test("tensions hold up the weight and stay between slack and stall", () => {
  const { w, a } = out(); run(w, 4); const need = gravity(a.q)[0]; let got = 0; a.tension.forEach((T, i) => { const al = [0, 90, 180, 270, 45, 135, 225, 315][i] * Math.PI / 180; got += T * Math.cos(al) * BODY.radius; });
  assert.ok(Math.abs(got + need[0]) < 1, `${got} ${need[0]}`); a.tension.forEach((T, i) => assert.ok(T > 0.05 && T < BODY.stall[i > 3 ? 1 : 0]));
});
test("too little preload lets a tendon go slack", () => { const { w, a } = out({ trim: false, preload: 0.5 }); run(w, 4); assert.ok(a.slack); });
test("rubber bands set how fast the claw opens and slow it closing", () => {
  const time = (band, from, to) => { const w = new World(); w.tune.band = band; const a = w.arms[0]; w.objects = []; a.grip = from; a.gripGoal = to; let t = 0; while (Math.abs(a.grip - to) > 1e-3 && t < 9) { w.step(1 / 90); t += 1 / 90; } return t; };
  assert.ok(time(2, 1, 0) < time(0.5, 1, 0)); assert.ok(time(2, 0, 1) > time(0.5, 0, 1));
});
test("drawn tendons follow the arm and match the tendon travel", () => {
  const q = [50, 20, -30, 60], P = tendonPaths(q, 0), S = tendonPaths([0, 0, 0, 0], 0), len = (p) => p.reduce((s, v, i) => s + (i ? Math.hypot(...v.map((x, k) => x - p[i - 1][k])) : 0), 0) * 1000;
  tendons(q).forEach((t, i) => assert.ok(Math.abs(len(S[i]) - len(P[i]) - t.mm) < 2.5, `${t.id} ${len(S[i]) - len(P[i])} ${t.mm}`)); assert.ok(forward(q));
});
