import test from "node:test"; import assert from "node:assert/strict";
import { RelativeDrive, spreadMm, gripFromSpread, isPointing } from "../src/hand.js";
const hand = (s, curl = 0.16) => ({ wrist: { x: 0, y: 0, z: 0 }, "thumb-tip": { x: -s, y: 0, z: -0.1 }, "index-finger-tip": { x: 0, y: s, z: -0.16 }, "middle-finger-tip": { x: s, y: 0, z: -curl }, "ring-finger-tip": { x: 0, y: -s, z: -curl }, "pinky-finger-tip": { x: s, y: -s, z: -curl } });
test("the claw does not jump when a hand appears", () => {
  const d = new RelativeDrive(), tip = { x: 0.1, y: 0.05, z: 0 };
  const o = d.update({ x: 5, y: 1, z: -3 }, 40, tip, 10, "a", 1 / 72); assert.deepEqual([o.x, o.y, o.z, o.wrist], [0.1, 0.05, 0, 10]);
});
test("switching arm re-anchors on the new arm", () => {
  const d = new RelativeDrive(); d.update({ x: 0, y: 0, z: 0 }, 0, { x: 0, y: 0, z: 0 }, 0, "0", 1 / 72);
  const o = d.update({ x: 1, y: 1, z: 1 }, 0, { x: 0.2, y: 0.1, z: 0 }, 0, "1", 1 / 72); assert.equal(o.x, 0.2);
});
test("grip follows fingertip spread and pointing needs curled fingers", () => {
  const cal = { open: 50, closed: 20 }; assert.ok(gripFromSpread(spreadMm(hand(0.01)), cal) > gripFromSpread(spreadMm(hand(0.06)), cal));
  assert.equal(isPointing(hand(0.01, 0.07)), true); assert.equal(isPointing(hand(0.03)), false); assert.equal(spreadMm({}), null);
});
