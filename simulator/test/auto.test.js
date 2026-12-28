import { test } from "node:test";
import assert from "node:assert/strict";
import { World } from "../src/world.js";
import { Autonomy, PLANS } from "../src/auto.js";
import { App } from "../src/app.js";
import { Copilot } from "../src/copilot.js";

const setup = () => { const w = new World(), auto = new Autonomy(w); auto.start(); return { w, auto, run(s, each) { for (let i = 0; i < s * 90; i++) { auto.update(1 / 90); w.step(1 / 90); each?.(i); } } }; };
test("all four arms finish job after job without a person, and never touch", () => {
  const { w, auto, run } = setup(), used = new Set(); let gap = 1;
  run(190, (i) => { if (i % 30) return; for (const a of w.arms) { if (a.holding) used.add(a.index); gap = Math.min(gap, w.clearance(a, a.pose).other); } });
  assert.ok(auto.stats.plans >= 4, `${auto.stats.plans} jobs`); assert.equal(auto.stats.skipped, 0); assert.ok(used.size >= 3, `${used.size} arms used`); assert.ok(gap > 0, `${gap}`);
});
test("a block moved by hand changes the plan instead of breaking it", () => {
  const { w, auto, run } = setup(); run(12);
  const o = w.objects.find((k) => k.kind === "cube" && k.heldBy === null && Math.hypot(k.pos.x, k.pos.z) > 0.1); o.pos.x *= 0.85; o.pos.z *= 0.85;
  run(70); assert.ok(auto.stats.plans >= 1); assert.equal(auto.stats.skipped, 0);
});
test("taking one arm leaves the others working, and stop releases everything", () => {
  const { w, auto, run } = setup(); run(5); auto.takeOver(2); const q = w.arms[2].goal.slice(), n = auto.stats.moved;
  run(60); assert.deepEqual(w.arms[2].goal, q); assert.ok(auto.stats.moved > n);
  auto.giveBack(); run(3); auto.stop({ open: true }); const at = w.arms.map((a) => a.goal.slice());
  run(2); w.arms.forEach((a, i) => { assert.deepEqual(a.goal, at[i]); assert.equal(a.holding, null); });
});
test("every job fits the six blocks", () => { for (const p of PLANS) assert.ok(p.spots.reduce((s, k) => s + k.n, 0) <= 6); });
test("controls: start, pause, take an arm, E-stop, and no robot streaming", () => {
  const w = new World(); let app; const cop = new Copilot(w, { activeArm: () => app.active, canUse: (i) => app.modes.chosen.has(i) });
  app = new App({ world: w, copilot: cop, sound: { play() {}, click() {}, update() {} } }); app.bridge = { stream: true };
  app.modes.set("autonomous"); assert.ok(app.auto.on && app.handsOff); assert.equal(app.bridge.stream, false);
  app.modes.hold(); assert.ok(app.modes.held); app.modes.hold(); assert.ok(!app.modes.held);
  app.setActive(1); assert.equal(app.auto.mine, 1); app.modes.set("autonomous"); assert.equal(app.auto.mine, null); assert.ok(app.auto.on);
  app.command({ cmd: "stop_all" }); assert.ok(!app.auto.on && app.modes.estop); app.modes.set("command"); assert.ok(!app.modes.estop);
});
