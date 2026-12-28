import { test } from "node:test";
import assert from "node:assert/strict";
import { World } from "../src/world.js";
import { GAMES } from "../src/boards.js";
import * as chess from "../src/chess.js";
import { GameTable, PIECE, Player } from "../src/play.js";

let seed = 3; const random = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
const setup = (id, sides) => { const w = new World(), b = new GameTable(w, GAMES[id], sides), said = [], p = new Player(w, { random, say: (t) => said.push(t) }); p.start(); return { w, b, p, said, run(s, until = () => false) { for (let i = 0; i < s * 90 && !until(); i++) { p.update(1 / 90); w.step(1 / 90); } } }; };
const at = (s) => "abcdefgh".indexOf(s[0]) + (+s[1] - 1) * 8, near = (o, p) => Math.hypot(o.pos.x - p.x, o.pos.z - p.z) < 0.004;
/** Swap in a position, with a piece on the table for every piece in it. */
const deal = (b, fen) => { const g = chess.start(fen), real = b.game; b.game = { ...real, start: () => g }; b.reset(); b.game = real; };

test("every square is within reach, and beside the board there is room for every piece", () => {
  for (const id of Object.keys(GAMES)) { const { b, p, w } = setup(id); for (const c of b.game.cells) assert.ok([0, 1, 2, 3].some((i) => p.can(i, c) !== null), `${id} ${c.x} ${c.z}`); assert.ok(b.tray.length >= w.objects.length); }
});
test("two pairs of arms play a whole game of tic-tac-toe", () => { const { b, p, run } = setup("tictactoe"); run(200, () => p.told); assert.ok(b.done, b.status()); assert.equal(p.stats.skipped, 0); for (let c = 0; c < 9; c++) assert.equal(b.on(c)?.side ?? 0, b.g.b[c]); });
test("a taken chess piece goes to the side before the other one lands", () => {
  const { w, b, p, run } = setup("chess", { 1: "you", "-1": "you" }); deal(b, "4k3/8/8/3p4/4P3/8/8/4K3 w - -"); const pawn = b.on(at("d5")), mine = b.on(at("e4")); p.play(b.legal().find((m) => m.from === at("e4") && m.to === at("d5")));
  run(60, () => !b.astray().length); assert.ok(near(mine, b.game.cells[at("d5")])); assert.ok(b.tray.some((t) => near(pawn, t))); assert.equal(w.objects.filter((o) => o.pos.y > PIECE.foot + 0.001).length, 0);
});
test("castling moves two pieces, and a pawn at the far end is swapped for a queen", () => {
  const { b, p, run } = setup("chess", { 1: "you", "-1": "you" }); deal(b, "4k3/P7/8/8/8/8/8/4K2R w K -"); const rook = b.on(at("h1")); p.play(b.legal().find((m) => m.rook)); run(60, () => !b.astray().length); assert.ok(near(rook, b.game.cells[at("f1")]));
  const s = setup("chess", { 1: "you", "-1": "you" }); deal(s.b, "4k3/P7/8/8/8/8/8/4K3 w - -"); s.p.play(s.b.legal().find((m) => m.promote === chess.Q)); s.run(60, () => !s.b.astray().length); assert.equal(s.b.on(at("a8")).face, "queen"); assert.ok(near(s.b.on(at("a8")), s.b.game.cells[at("a8")]));
});
test("your move: put a piece down with an arm, and the bots answer", () => {
  const { b, p, run } = setup("chess", { 1: "you" }); run(3); assert.equal(b.moves.length, 0); const o = b.on(at("e2")); Object.assign(o.pos, { x: b.game.cells[at("e4")].x + 0.002, z: b.game.cells[at("e4")].z }); run(1); assert.equal(b.moves[0], "e2-e4"); run(40, () => b.moves.length === 2 && !b.astray().length); assert.equal(b.moves.length, 2); assert.ok(b.mine());
  const n = b.on(at("b1")); Object.assign(n.pos, b.game.cells[at("b5")]); n.pos.y = PIECE.foot; run(2); assert.equal(b.moves.length, 2, "a move that is not allowed does not count"); p.stop();
});
test("your move by picking squares, with a choice of what to take", () => {
  const { b, p } = setup("morris", { 1: "you", "-1": "you" }); b.g = { b: Int8Array.from({ length: 24 }, () => 0), turn: 1, hand: { 1: 7, "-1": 7 }, half: 0 }; const own = b.world.objects.filter((o) => o.side === 1), foe = b.world.objects.filter((o) => o.side === -1); for (const [o, c, s] of [[own[0], 0, 1], [own[1], 1, 1], [foe[0], 10, -1], [foe[1], 19, -1]]) { b.g.b[c] = s; b.place.set(o.id, b.game.cells[c]); }
  assert.equal(b.pick(2), null); assert.match(b.hint, /take/); const m = b.pick(19); assert.deepEqual(m.takes, [19]); p.play(m); assert.equal(b.g.b[19], 0); assert.equal(b.pick(3).to, 3);
});
test("with one arm in your hands, the other three carry on", () => { const { b, p, run } = setup("tictactoe"); p.takeOver(1); run(200, () => p.told); assert.ok(b.done, b.status()); });
