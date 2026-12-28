import { test } from "node:test";
import assert from "node:assert/strict";
import { World } from "../src/world.js";
import { solveDown } from "../src/kinematics.js";
import { FitBuild, Fitter } from "../src/fit.js";
import { LOOKS_LIKE, MODELS } from "../src/models.js";
import { parsePhrase } from "../src/voice.js";

const build = (kit) => { const w = new World(), b = new FitBuild(w, kit), f = new Fitter(w); f.start(); let gap = 1; for (let i = 0; i < 200 * 90 && !b.done; i++) { f.update(1 / 90); w.step(1 / 90); if (i % 30 === 0) for (const a of w.arms) gap = Math.min(gap, w.clearance(a, a.pose).other); } return { b, f, gap }; };
for (const kit of MODELS) {
  test(`${kit.id}: every loose part has a place, and they start apart`, () => {
    const n = (l) => l.reduce((o, k) => ({ ...o, [k.type]: (o[k.type] || 0) + 1 }), {}), rack = n(kit.rack); for (const [t, c] of Object.entries(n(kit.slots))) assert.equal(rack[t], c); for (const a of kit.rack) for (const b of kit.rack) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.033); assert.ok(kit.note);
    assert.equal(parsePhrase(`build ${kit.title}`).kit, kit.id);
  });
}
test("links to printable models are secure", () => { for (const [id, url] of Object.entries(LOOKS_LIKE)) { assert.ok(MODELS.some((k) => k.id === id)); assert.match(url, /^https:/); } });
for (const id of ["windmill", "gearbox", "truck"]) test(`four arms put the ${id} together`, () => { const { b, f, gap } = build(MODELS.find((k) => k.id === id)); assert.ok(b.done, b.status()); assert.ok(gap > 0); assert.equal(f.stats.retries, 0); });
test("claws stop at what is already built", () => {
  const w = new World(), kit = MODELS.find((k) => k.id === "castle"), b = new FitBuild(w, kit), keep = w.objects.find((o) => o.type === "keep"), s = kit.slots.find((k) => k.type === "keep"); Object.assign(keep, { locked: s.index, yaw: s.yaw }); Object.assign(keep.pos, { x: s.x, y: s.y, z: s.z }); b.filled.set(s.index, keep.id);
  let hit = null; const a = w.arms[0]; for (let i = 0; i < 8 * 90; i++) { a.goal = solveDown(w.toBase(a, { x: 0, y: i < 360 ? 0.06 : 0.012, z: 0 })).q; w.step(1 / 90); hit ??= w.arms[0].blocked; } assert.equal(hit, "the keep"); assert.ok(a.pose.tip[1] > 0.02);
});
