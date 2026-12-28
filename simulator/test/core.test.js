import test from "node:test";
import assert from "node:assert/strict";
import { forward, solve, solveDown, tendons, tendonLimits, poseCommand, limit } from "../src/kinematics.js";
import { fingerRadius, contactGrip, fitsClaw } from "../src/claw.js";
import { World } from "../src/world.js";
import { Copilot } from "../src/copilot.js";
import { ARM, SECTION_MAX } from "../src/config.js";

const run = (w, c, seconds) => { for (let i = 0; i < seconds * 60; i++) { c.update(1 / 60); w.step(1 / 60); if (!c.job && !c.queue.length) break; } };

test("straight arm matches the 135.75 mm 8-joint stack", () => {
  const f = forward([0, 0, 0, 0]);
  assert.ok(Math.abs(f.cap[1] - 0.13575) < 2e-5); assert.equal(f.points.length, ARM.joints + 1);
});
test("bend direction 0 leans toward +X and 90 toward CAD +Y (-Z here)", () => {
  assert.ok(forward([40, 0, 0, 0]).tip[0] > 0.02); assert.ok(forward([0, 40, 0, 0]).tip[2] < -0.02);
});
test("IK reaches random reachable points", () => {
  let worst = 0, seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  for (let i = 0; i < 200; i++) {
    const q = limit([rnd() * 200, rnd() * 200, rnd() * 200, rnd() * 200]);
    worst = Math.max(worst, solve(forward(q).tip, q.map((v) => v + rnd() * 30), { iterations: 40 }).error);
  }
  assert.ok(worst < 0.0005, `worst ${worst * 1000} mm`);
});
test("4+4 points straight down over the 80 mm ring", () => {
  for (const y of [-0.066, -0.045, -0.025, -0.01]) { const s = solveDown([0.08, y, 0]); assert.ok(s.error < 5e-4 && s.tilt < 8, `${y}: ${s.tilt}`); }
});
test("tendon travel stays inside the 8-joint limits, and the sent pose reproduces it", () => {
  const L = tendonLimits(); assert.ok(Math.abs(L.lower[1] - 26.6) < 0.05 && Math.abs(L.upper[1] - 53.2) < 0.1);
  for (let a = 0; a < 360; a += 15) {
    const r = (a * Math.PI) / 180, q = [SECTION_MAX[0] * Math.cos(r), SECTION_MAX[0] * Math.sin(r), SECTION_MAX[1] * Math.cos(r), SECTION_MAX[1] * Math.sin(r)];
    tendons(q).forEach((t, i) => { const l = i < 4 ? L.lower : L.upper; assert.ok(t.mm >= l[0] - 1e-6 && t.mm <= l[1] + 1e-6); });
    const p = poseCommand(q, 1), back = [p.lower, p.upper].flatMap((s) => [s.bend * Math.cos((s.dir * Math.PI) / 180), s.bend * Math.sin((s.dir * Math.PI) / 180)]);
    back.forEach((v, i) => assert.ok(Math.abs(v - q[i]) < 0.05));
  }
});
test("claw opening matches the v6 manifest and rejects 30 mm blocks", () => {
  assert.ok(Math.abs(fingerRadius(0) * 2000 - 17.67) < 0.15); assert.ok(fingerRadius(1) < 0.0006);
  assert.ok(fingerRadius(contactGrip(0.006)) <= 0.00601);
  assert.ok(fitsClaw({ kind: "cube", size: 0.012 })); assert.ok(!fitsClaw({ kind: "cube", size: 0.015 })); assert.ok(!fitsClaw({ kind: "cube", size: 0.03 }));
});
test("closing the claw beside a block does not grab it", () => {
  const w = new World(), arm = w.arms[0], o = w.object("cube-red");
  const go = (dx) => { arm.goal = solveDown(w.toBase(arm, { x: o.pos.x + dx, y: 0.002, z: o.pos.z })).q; for (let i = 0; i < 240; i++) w.step(1 / 60); };
  go(0.008); arm.gripGoal = 1; for (let i = 0; i < 90; i++) w.step(1 / 60);
  assert.equal(arm.holding, null);
  arm.gripGoal = 0; for (let i = 0; i < 60; i++) w.step(1 / 60);
  go(0); arm.gripGoal = 1; for (let i = 0; i < 90; i++) w.step(1 / 60);
  assert.equal(arm.holding, "cube-red");
});
test("co-pilot builds a 3-block tower without the active arm and reports done once", () => {
  const w = new World(), log = [], c = new Copilot(w, { activeArm: () => 0, log: (r) => log.push(r) });
  assert.equal(c.command({ id: "a", cmd: "stack", count: 3 }).status, "queued");
  assert.equal(c.command({ id: "a", cmd: "stack", count: 3 }).status, "duplicate");
  run(w, c, 120);
  const done = log.filter((r) => r.status === "done"); assert.equal(done.length, 1, JSON.stringify(log));
  const ys = done[0].placed.map((id) => w.object(id).pos.y * 1000).map(Math.round); assert.deepEqual(ys, [6, 18, 30]);
  assert.ok(!w.events.some((e) => e.arm === 0));
});
test("bad commands fail with a reason instead of being accepted", () => {
  const c = new Copilot(new World());
  assert.equal(c.command({ cmd: "grab_everything" }).status, "failed");
  assert.equal(c.command({ cmd: "place", object: "nope" }).status, "failed");
  assert.equal(c.command({ cmd: "stack", count: 99 }).status, "failed");
});
test("stop_all ends the job and freezes the arms", () => {
  const w = new World(), log = [], c = new Copilot(w, { log: (r) => log.push(r) });
  c.command({ id: 1, cmd: "stack", count: 3 }); for (let i = 0; i < 100; i++) { c.update(1 / 60); w.step(1 / 60); }
  c.command({ id: 2, cmd: "stop_all" }); const q = JSON.stringify(w.arms.map((a) => a.drive)); for (let i = 0; i < 60; i++) { c.update(1 / 60); w.step(1 / 60); }
  assert.equal(JSON.stringify(w.arms.map((a) => a.drive)), q); assert.ok(log.some((r) => r.id === 1 && r.status === "failed"));
});
