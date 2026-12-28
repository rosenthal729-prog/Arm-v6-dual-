import { test } from "node:test";
import assert from "node:assert/strict";
import { World } from "../src/world.js";
import { Copilot } from "../src/copilot.js";
import { App } from "../src/app.js";
import { parsePhrase } from "../src/voice.js";
import { Recorder, toCsv, toJsonl } from "../src/telemetry.js";
import { clean } from "../src/settings.js";
import { messages } from "../src/bridge.js";
import { gripFromSpread } from "../src/hand.js";

const make = () => { const world = new World(); let app; const copilot = new Copilot(world, { activeArm: () => app.active, canUse: (i) => app.modes.chosen.has(i), log: () => {} }); app = new App({ world, copilot, sound: { click() {}, update() {} } }); return { world, copilot, app, run: (s, until = () => false) => { for (let i = 0; i < s * 90 && !until(); i++) app.step(1 / 90); } }; };
const moved = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const still = (a) => Math.hypot(...a.v) < 0.01 && Math.hypot(...a.q.map((v, i) => v - a.drive[i])) < 0.2;

test("mirror: every co-pilot arm copies yours, turned to its own side", () => {
  const { world, app, run } = make(); run(1); app.preset("home"); app.modes.set("mirror"); run(6);
  for (const a of world.arms) assert.ok(Math.hypot(...a.q) < 2, `arm ${a.index + 1}`);
});
test("assist: a co-pilot arm comes toward your claw without touching", () => {
  const { world, app, run } = make(); app.preset("cbend"); run(4); const before = world.arms.map((a) => a.q.slice()); app.modes.set("assist"); run(4);
  assert.ok(app.modes.arms().some((a) => moved(a.q, before[a.index]) > 20)); for (const a of world.arms) assert.ok(world.clearance(a, a.pose).other > 0);
});
test("collaborate: builds on its own and leaves your arm alone", () => {
  const { world, app, run } = make(), mine = app.arm.q.slice(); app.modes.set("collaborate");
  run(120, () => world.objects.filter((o) => o.kind === "cube" && o.heldBy === null && Math.hypot(o.pos.x, o.pos.z) < 0.003).length >= 2);
  assert.ok(world.objects.filter((o) => Math.hypot(o.pos.x, o.pos.z) < 0.003).length >= 2); assert.ok(moved(app.arm.q, mine) < 1e-6);
});
test("E-stop stops and opens the co-pilot arms, and blocks commands until a mode is picked", () => {
  const { copilot, app, run } = make(); app.command({ cmd: "stack", count: 3 }); run(6); app.modes.stop(); const q = app.modes.arms().map((a) => a.q.slice()); run(2); // the motors stop dead, the arm settles
  app.modes.arms().forEach((a, i) => assert.ok(moved(a.q, q[i]) < 8 && still(a))); assert.equal(copilot.job, null); assert.equal(app.command({ cmd: "stack" }).reason, "estop"); app.modes.set("command"); assert.equal(app.command({ cmd: "stack" }).status, "queued");
});
test("arms taken off the co-pilot are not used", () => {
  const { copilot, app, run } = make(); app.modes.count(0); app.command({ cmd: "stack", count: 1 }); run(1); assert.equal(copilot.results.at(-1).status, "failed");
  app.modes.count(3); assert.deepEqual(app.modes.arms().map((a) => a.index), [1, 2, 3]); app.modes.toggle(2); assert.deepEqual(app.modes.arms().map((a) => a.index), [1, 3]);
});
test("hold freezes, join waves, ready sends the arms home", () => {
  const { app, run } = make(), a = app.world.arms[1], rest = a.q.slice(); app.modes.join(); run(1); assert.ok(moved(a.q, rest) > 10); app.modes.hold(); const d = a.drive.slice(); run(1); assert.equal(moved(a.drive, d), 0); assert.ok(still(a));
  app.modes.ready(); run(8); assert.ok(moved(a.q, rest) < 5);
});
test("section sliders and presets stay inside the joint limits", () => {
  const { app, run } = make(); app.setSection(2, 146); app.setSection(3, 100); assert.ok(Math.hypot(app.arm.goal[2], app.arm.goal[3]) <= 146.13);
  for (const p of ["home", "reach", "cbend", "scurve", "grip"]) { app.preset(p); run(4); assert.equal(app.arm.blocked, null, p); }
});
test("demo moves the arms and stops when you take over", () => { const { app, run } = make(), q = app.world.arms[2].q.slice(); app.setDemo(true); run(2); assert.ok(moved(app.world.arms[2].q, q) > 5); app.nudge(0, 0, 0); assert.equal(app.demo, false); });
test("max clamp limits the claw", () => { const { app, run } = make(); app.setClaw(1); run(2); assert.ok(app.arm.grip <= 0.821); assert.equal(gripFromSpread(20, { open: 50, closed: 20, maxClamp: 60 }), 0.6); });
test("spoken phrases", () => { for (const [t, d] of [["Open claw", "claw"], ["please stack four", "stack"], ["stop", "stop"], ["bend left", "nudge"], ["single arm", "layout"], ["arm two", "arm"], ["mirror", "mode"], ["reset arm", "home"], ["reset blocks", "reset"]]) assert.equal(parsePhrase(t)?.do, d, t); assert.equal(parsePhrase("hello"), null); });
test("recording keeps 30 frames a second and the earlier CSV columns", () => {
  const { app } = make(); let now = 1e6; const r = new Recorder(() => app.sample()); r.toggle(now); for (let i = 0; i < 180; i++) { now += 1000 / 90; r.capture("frame", now); }
  assert.ok(Math.abs(r.frames.length - 60) <= 2, `${r.frames.length}`); const csv = toCsv(r.frames).trim().split("\n"); assert.equal(csv[0].split(",").length, 22); assert.equal(csv[1].split(",").length, 22); assert.equal(toJsonl(r.frames).trim().split("\n").length, r.frames.length); assert.equal(r.frames[0].arms.length, 4);
});
test("saved settings are checked", () => { const s = clean({ open: 32, closed: 45, maxClamp: 900, hand: "x", scale: "3" }); assert.equal(s.maxClamp, 100); assert.ok(s.open - s.closed >= 8); assert.equal(s.hand, "right"); assert.equal(s.scale, 3); });
test("robot messages carry both sections", () => { const { app } = make(), m = messages(app.arm); assert.equal(m[0].cmd, "set_pose"); assert.ok(m[0].lower && m[0].upper); });
test("a game: your own arm picks up a pawn, puts it down, and the bots answer", () => {
  const { world, app, run } = make(); app.sides = 1; app.choose("game:chess"); const b = world.build, pawn = b.on(15), to = b.game.cells[31]; run(3); app.setActive(0);
  const go = (x, y, z) => { for (let k = 0; k < 20; k++) { app.driveTo({ x, y, z }); run(0.2); } run(4, () => Math.hypot(...[x, y, z].map((v, i) => v - app.arm.pose.tip[i])) < 0.0008); }; app.preset("home"); run(3); go(0.08, 0.12, 0); go(pawn.pos.x, 0.055, pawn.pos.z); go(pawn.pos.x, 0.02, pawn.pos.z); app.setGrip(1); run(2, () => app.arm.holding); assert.equal(app.arm.holding, pawn.id);
  go(pawn.pos.x, 0.055, pawn.pos.z); go(to.x, 0.055, to.z); go(to.x, 0.0205, to.z); app.setGrip(0); run(2); assert.equal(b.moves[0], "h2-h4"); go(to.x, 0.06, to.z); app.preset("home"); run(60, () => b.moves.length === 2 && !b.astray().length); assert.equal(b.moves.length, 2); assert.ok(b.mine()); assert.equal(app.auto.mine, 0);
});
test("the menu: pick something, then something else, and back to blocks", () => {
  const { world, app, run } = make(); app.choose("build:castle"); assert.equal(world.build.kit.id, "castle"); run(5); app.choose("game:morris"); assert.equal(world.build.game.id, "morris"); run(5); app.setActive(2); assert.equal(world.build.sides[-1], "you"); app.release(); assert.equal(world.build.sides[-1], "arms"); app.choose("blocks"); assert.equal(world.build, null); run(20); assert.ok(app.auto.on); app.choose("random"); assert.ok(app.director.roaming); app.modes.set("command"); assert.ok(!app.auto.on);
});
