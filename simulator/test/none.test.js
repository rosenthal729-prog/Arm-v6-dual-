import { test } from "node:test";
import assert from "node:assert/strict";
import { World } from "../src/world.js";
import { App } from "../src/app.js";
import { Copilot } from "../src/copilot.js";

const make = () => { const w = new World(); let app; const cop = new Copilot(w, { activeArm: () => (app.free ? -1 : app.active), canUse: (i) => app.modes.chosen.has(i) }); app = new App({ world: w, copilot: cop, sound: { click() {}, update() {} } }); return { w, app, cop, run: (s) => { for (let i = 0; i < s * 90; i++) app.step(1 / 90); } }; };
test("with no arm of yours, every direct control is ignored and nothing reaches a robot", () => {
  const { w, app, run } = make(); let sent = 0; app.bridge = { update: () => sent++, stream: true }; app.release(); run(3); const goal = JSON.stringify(w.arms.map((a) => [a.goal, a.gripGoal, a.wristGoal]));
  app.setSection(0, 50); app.setClaw(1); app.setWrist(90); app.setGesture("fist"); app.preset("reach"); app.nudge(1, 0, 0); app.driveTo({ x: 0, y: 0.05, z: 0 }); assert.equal(JSON.stringify(w.arms.map((a) => [a.goal, a.gripGoal, a.wristGoal])), goal);
  app.after(1 / 60); assert.equal(sent, 0); app.setActive(2); assert.ok(!app.free); app.setClaw(0.5); assert.equal(w.arms[2].gripGoal, 0.5); app.after(1 / 60); assert.equal(sent, 1);
});
test("the co-pilot can use all four arms, and stacks with them", () => {
  const { app, cop, run } = make(); app.release(); assert.equal(app.modes.arms().length, 4); app.modes.count(2); assert.equal(app.modes.arms().length, 2); app.modes.count(4); assert.equal(app.modes.arms().length, 4);
  app.command({ cmd: "stack", count: 3 }); run(75); assert.equal(cop.results.at(-1).status, "done"); app.modes.stop(); assert.ok(app.modes.estop);
});
test("modes that follow your arm say so, and autonomous mode gets your arm back", () => {
  const { app, run } = make(); app.modes.set("mirror"); app.release(); assert.equal(app.modes.mode, "command"); assert.equal(app.modes.set("assist"), false); run(1);
  app.setActive(1); app.modes.set("autonomous"); app.setActive(1); assert.equal(app.auto.mine, 1); app.phrase("hands off"); assert.ok(app.free); assert.equal(app.auto.mine, null); app.setClaw(1); assert.equal(app.auto.mine, null); assert.ok(app.auto.on);
});
