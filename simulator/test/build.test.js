import { test } from "node:test";
import assert from "node:assert/strict";
import { World } from "../src/world.js";
import { App } from "../src/app.js";
import { Copilot, restPose } from "../src/copilot.js";
import { DIAGONAL, diagonal } from "../src/config.js";
import { Build, Builder, LOCK, RACK, SLOTS } from "../src/build.js";

const setup = (change) => { const w = new World(); new Build(w); change?.(w); const auto = new Builder(w); auto.start(); return { w, auto, run(s, each) { for (let i = 0; i < s * 90 && !auto.told; i++) { auto.update(1 / 90); w.step(1 / 90); each?.(i); } } }; };
const place = (o, s, dx = 0, yaw = 0) => { const [x, z] = diagonal(s.u + dx, 0); o.pos = { x, y: s.y, z }; o.yaw = DIAGONAL + yaw; };

test("there is a loose part for every place, and nothing starts overlapping", () => {
  const count = (l) => l.reduce((n, k) => ({ ...n, [k.type]: (n[k.type] || 0) + 1 }), {}); assert.deepEqual(Object.entries(count(RACK)).sort(), Object.entries(count(SLOTS)).sort()); assert.equal(SLOTS.length, 18);
  RACK.forEach((a, i) => RACK.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.019, `${a.type} ${b.type}`)));
});
test("the arms assemble the whole arm by themselves and never touch", () => {
  const { w, auto, run } = setup(); let gap = 1; run(170, (i) => { if (i % 30 === 0) for (const a of w.arms) gap = Math.min(gap, w.clearance(a, a.pose).other); });
  assert.ok(w.build.done, w.build.status()); assert.ok(gap > 0); assert.equal(auto.stats.moved, 18);
  for (const o of w.objects) { const s = SLOTS[o.locked]; assert.equal(o.type, s.type); assert.ok(Math.hypot(o.pos.x - s.x, o.pos.y - s.y, o.pos.z - s.z) < 1e-6); }
});
test("parts that were moved and turned are still found", () => { const { w, run } = setup((k) => k.objects.forEach((o, i) => { o.pos.x += 0.003 * Math.sin(i * 7); o.pos.z += 0.003 * Math.cos(i * 5); if (o.type !== "claw") o.yaw = DIAGONAL + 40 * Math.sin(i * 3); })); run(200); assert.ok(w.build.done, w.build.status()); });
test("a part locks only when it is close, turned right, and next in line", () => {
  const w = new World(), b = new Build(w), base = w.object("base-1"), ball = w.object("ball-1"), step = () => b.step(1 / 90);
  place(ball, SLOTS[1]); step(); assert.equal(ball.locked, null, "the base has to come first");
  place(base, SLOTS[0], LOCK.near + 0.001); step(); assert.equal(base.locked, null, "too far"); place(base, SLOTS[0], 0.004, 30); step(); assert.equal(base.locked, null, "turned too far");
  place(base, SLOTS[0], 0.004, 10); step(); assert.equal(base.locked, 0); for (let i = 0; i < 30; i++) step(); assert.ok(Math.abs(base.pos.x - SLOTS[0].x) < 1e-9 && Math.abs(base.yaw - DIAGONAL) < 1e-9);
  assert.equal(ball.locked, 1);
});
test("a part in your own claw locks and leaves the claw", () => {
  const w = new World(), b = new Build(w), arm = w.arms[2], base = w.object("base-1"); arm.grip = 0.6; arm.gripGoal = 1; w.grab(arm, base); place(base, SLOTS[0]); b.step(1 / 90);
  assert.equal(arm.holding, null); w.stepGrip(arm, 1 / 90); assert.equal(arm.holding, null); assert.ok(arm.placed); arm.gripGoal = 0; w.stepGrip(arm, 1 / 90); assert.equal(arm.placed, null);
});
test("take an arm and the others carry on, give it back and the arm gets finished", () => {
  const { w, auto, run } = setup(); run(4); auto.takeOver(0); w.arms[0].gripGoal = 0; w.arms[0].goal = restPose(w.arms[0]); const n = w.build.filled.size; run(60); assert.ok(w.build.filled.size > n + 3, w.build.status()); auto.giveBack(); run(170); assert.ok(w.build.done, w.build.status());
});
test("build controls: start, E-stop, resume, start over, and back to blocks", () => {
  const w = new World(); let app; const cop = new Copilot(w, { activeArm: () => app.active, canUse: (i) => app.modes.chosen.has(i) }); app = new App({ world: w, copilot: cop, sound: { click() {}, update() {} } });
  app.toggleBuild(); assert.ok(w.build && app.auto === app.builder && app.auto.on); for (let i = 0; i < 900; i++) app.step(1 / 90); const n = w.build.filled.size; assert.ok(n >= 1);
  app.modes.stop(); assert.ok(!app.auto.on); app.modes.set("autonomous"); assert.ok(app.auto.on); assert.equal(w.build.filled.size, n);
  app.modes.set("command"); app.reset(); assert.equal(w.build.filled.size, 0); assert.ok(!app.auto.on); app.toggleBuild(); assert.equal(w.build, null); assert.ok(w.object("cube-red"));
  app.phrase("build an arm"); assert.ok(w.build); app.command({ cmd: "stack", count: 3 }); assert.equal(w.build, null); assert.ok(cop.queue.length === 1);
});
