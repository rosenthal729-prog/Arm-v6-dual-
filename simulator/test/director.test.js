import { test } from "node:test";
import assert from "node:assert/strict";
import { Autonomy, PLANS } from "../src/auto.js";
import { ACTIVITIES, Director } from "../src/director.js";
import { parsePhrase } from "../src/voice.js";
import { World } from "../src/world.js";

let seed = 11; const random = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
const fake = () => { const app = { did: [], said: "", world: { build: null, arms: [] }, auto: { mine: null, stats: { plans: 0, moved: 0, retries: 0 } }, begin(a) { this.did.push(a.id); this.auto.stats = { plans: 0, moved: 0, retries: 0 }; this.world.build = a.kind === "blocks" ? null : { done: false, game: a.kind === "game", sides: {}, mine: () => false, moves: [], call(why) { this.over = why; this.done = true; } }; }, say(t) { this.said = t; }, status: () => "" }; return { app, d: new Director(app, random) }; };
test("random does everything once before it repeats", () => { const { app, d } = fake(); d.choose("random"); for (let i = 1; i < ACTIVITIES.length - 1; i++) d.next(); assert.equal(new Set(app.did).size, ACTIVITIES.length - 1); });
test("the arms vote, and do not pick the same thing twice in a row", () => { const { app, d } = fake(); d.choose("vote"); assert.match(app.said, /^Arms? [1-4].* wants? /); for (let i = 0; i < 30; i++) d.next(); for (let i = 1; i < app.did.length; i++) assert.notEqual(app.did[i], app.did[i - 1]); assert.ok(new Set(app.did).size > 5); });
test("your own pick stays: a build is left on the table, a game starts again", () => {
  const { app, d } = fake(); d.choose("build:castle"); app.world.build.done = true; for (let i = 0; i < 40; i++) d.step(1); assert.deepEqual(app.did, ["build:castle"]); d.choose("game:chess"); app.world.build.done = true; for (let i = 0; i < 16; i++) d.step(1); assert.deepEqual(app.did.slice(1), ["game:chess", "game:chess"]); assert.equal(d.choose("nonsense"), false);
});
test("after a finished job in random mode something else follows, but not while you hold a part", () => { const { app, d } = fake(); d.choose("random"); if (!app.world.build) d.next(); app.world.build.done = true; app.auto.mine = 0; app.world.arms = [{ holding: "x" }]; for (let i = 0; i < 30; i++) d.step(1); assert.ok(app.world.build.done); app.auto.mine = null; for (let i = 0; i < 16; i++) d.step(1); assert.ok(!app.world.build?.done); });
test("spoken requests", () => {
  assert.deepEqual(parsePhrase("play chess"), { do: "play", game: "chess" }); assert.deepEqual(parsePhrase("play checkers against me"), { do: "play", game: "checkers", you: 1 }); assert.deepEqual(parsePhrase("let's play tic-tac-toe as O"), { do: "play", game: "tictactoe", you: -1 }); assert.deepEqual(parsePhrase("e2 to e4"), { do: "move", from: "e2", to: "e4" });
  assert.deepEqual(parsePhrase("surprise me"), { do: "choose", what: "random" }); assert.deepEqual(parsePhrase("do whatever you like"), { do: "choose", what: "vote" }); assert.deepEqual(parsePhrase("something else"), { do: "next" }); assert.deepEqual(parsePhrase("build an arm"), { do: "build", kit: "arm" });
});
for (const [i, plan] of PLANS.entries()) if (i > 7 && plan.spots.length && plan !== PLANS[1]) test(`blocks: ${plan.name}`, () => { const w = new World(), a = new Autonomy(w); a.start(); a.begin(i); for (let k = 0; k < 150 * 90 && !a.stats.plans; k++) { a.update(1 / 90); w.step(1 / 90); } assert.equal(a.stats.plans, 1); assert.equal(a.stats.skipped, 0); assert.ok(a.stats.moved >= 5, `${a.stats.moved}`); });
test("mixing it up, a very long game is called so other things get a turn", () => { const { app, d } = fake(); d.choose("random"); d.go("game:chess"); for (let i = 0; i < 100; i++) { app.auto.stats.moved++; d.step(5); } assert.ok(!app.world.build.over); for (let i = 0; i < 25; i++) { app.auto.stats.moved++; d.step(5); } assert.notEqual(app.did.at(-1), "game:chess"); });
