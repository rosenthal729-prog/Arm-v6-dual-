import { test } from "node:test";
import assert from "node:assert/strict";
import * as chess from "../src/chess.js";
import { GAMES, think } from "../src/boards.js";

const count = (g, d) => { const l = chess.moves(g); return d === 1 ? l.length : l.reduce((n, m) => n + count(chess.apply(g, m, false), d - 1), 0); };
let seed = 7; const random = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
const decide = (game, g, o) => { const t = think(game, g, { random, ...o }); let r = t.next(); while (!r.done) r = t.next(); return r.value; };

test("chess move counts match the published ones", () => {
  assert.deepEqual([1, 2, 3].map((d) => count(chess.start(), d)), [20, 400, 8902]);
  const kiwi = chess.start("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -"); assert.deepEqual([1, 2, 3].map((d) => count(kiwi, d)), [48, 2039, 97862]); // castling, en passant, checks
  assert.deepEqual([1, 2, 3, 4].map((d) => count(chess.start("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -"), d)), [14, 191, 2812, 43238]);
  assert.deepEqual([1, 2, 3].map((d) => count(chess.start("r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq -"), d)), [6, 264, 9467]); // promotions
});
test("chess: the arms see a mate in one and know when it is over", () => {
  const g = chess.start("6k1/5ppp/8/8/8/8/5PPP/R5K1 w - -"), m = decide(GAMES.chess, g), n = chess.apply(g, m); assert.equal(chess.label(g, m), "Ra1-a8"); assert.deepEqual(chess.result(n), { winner: 1, why: "checkmate" });
  assert.equal(chess.result(chess.start("7k/5Q2/6K1/8/8/8/8/8 b - -")).why, "stalemate"); assert.equal(chess.result(chess.start("7k/8/6K1/8/8/8/8/6N1 b - -")).winner, 0);
});
test("checkers: taking is required, several in one turn, and men get crowned", () => {
  const G = GAMES.checkers, b = new Int8Array(64); b[0] = 1; b[9] = -1; b[27] = -1; b[63] = -1; const l = G.moves({ b, turn: 1, half: 0 }); assert.equal(l.length, 1); assert.deepEqual(l[0].takes, [9, 27]); assert.equal(l[0].to, 36);
  assert.equal(G.moves(G.start()).length, 7); const c = new Int8Array(64); c[48] = 1; c[2] = -1; const m = G.moves({ b: c, turn: 1, half: 0 })[0]; assert.equal(m.becomes, 2); assert.equal(G.apply({ b: c, turn: 1, half: 0 }, m).b[57], 2);
});
test("morris: 24 points, 16 lines, and a line takes a piece", () => {
  const G = GAMES.morris; assert.equal(G.cells.length, 24); assert.equal(G.lines.length, 16); const b = new Int8Array(24); b[0] = b[1] = 1; b[10] = -1; const l = G.moves({ b, turn: 1, hand: { 1: 7, "-1": 8 }, half: 0 }); assert.deepEqual(l.find((m) => m.to === 2).takes, [10]); assert.equal(l.find((m) => m.to === 3).takes.length, 0);
});
test("fox and geese: both endings are seen", () => { const G = GAMES.fox, b = new Int8Array(64); b[0] = 1; b[9] = -1; b[27] = b[29] = b[31] = -1; assert.equal(G.result({ b, turn: 1 }).winner, -1); const c = new Int8Array(64); c[52] = 1; for (const k of [9, 11, 13, 15]) c[k] = -1; assert.equal(G.result({ b: c, turn: -1 }).winner, 1); });
for (const id of ["checkers", "tictactoe", "morris", "fox"]) test(`${id}: whole games end properly`, () => {
  const G = GAMES[id]; for (let k = 0; k < 2; k++) { let g = G.start(), n = 0; while (!G.result(g) && n < 500) { const m = decide(G, g, { depth: 2 }); assert.ok(m && G.kindAt(g, m.to) === 0); g = G.apply(g, m); n++; } assert.ok(G.result(g), `${n} moves`); }
});
