// The board games: rules, board, pieces, and what each move means for the arms.
// Every game has: cells (metres), start(), moves(g), apply(g, m), result(g), score(g) for the side to move, kindAt(g, cell), and label(g, m).
// A move lists what happens on the board: from, to, takes (cells emptied), rook (a second piece that moves), and becomes (swapped for another piece).
import * as chess from "./chess.js";

const grid = (n, pitch) => Array.from({ length: n * n }, (_, i) => Object.freeze({ x: (((i % n) - (n - 1) / 2) * pitch) / 1000, z: (((n - 1) / 2 - Math.floor(i / n)) * pitch) / 1000 }));
const file = (i) => "abcdefgh"[i % 8] + (Math.floor(i / 8) + 1), sideName = (a, b) => ({ 1: a, "-1": b });
const wood = { light: "#e8d5b0", dark: "#8a5a3a" };

const Chess = {
  id: "chess", title: "chess", words: "chess", board: { kind: "squares", n: 8, pitch: 16.5, ...wood }, cells: grid(8, 16.5), sides: sideName("White", "Black"), depth: 4, cap: 160, note: "Full rules, with castling, en passant and promotion.",
  start: () => chess.start(), moves: (g) => chess.moves(g).filter((m) => !m.promote || m.promote === chess.Q || m.promote === chess.N).map((m) => ({ ...m, takes: m.take >= 0 ? [m.take] : [], becomes: m.promote ? g.turn * m.promote : 0 })),
  apply: (g, m, track) => chess.apply(g, m, track), quick: (g) => chess.moves(g, true), result: (g, l) => chess.result(g, l), score: chess.score, order: chess.value, kindAt: (g, c) => g.b[c], label: chess.label, check: (g) => chess.inCheck(g),
  pieces: { 1: "pawn", 2: "knight", 3: "bishop", 4: "rook", 5: "queen", 6: "king" }, spare: [5, 2, -5, -2], colours: { 1: "#efe6d2", "-1": "#4a3328" },
};

// Checkers on the dark squares, American rules: men move forward, taking is required, and several can be taken in one turn.
const CK = { ways: (k, t) => (Math.abs(k) === 2 ? [-1, 1] : [t]).flatMap((r) => [-1, 1].map((f) => [f, r])), hop: (s, [f, r], n) => { const x = (s % 8) + f * n, y = Math.floor(s / 8) + r * n; return x < 0 || x > 7 || y < 0 || y > 7 ? -1 : y * 8 + x; } };
function jumps(b, s, k, t) {
  const out = []; for (const d of CK.ways(k, t)) { const over = CK.hop(s, d, 1), to = CK.hop(s, d, 2); if (to < 0 || b[over] * t >= 0 || b[to]) continue; const n = b.slice(); n[over] = 0; n[s] = 0; const crowned = Math.abs(k) === 1 && Math.floor(to / 8) === (t > 0 ? 7 : 0), more = crowned ? [] : (n[to] = k, jumps(n, to, k, t)); if (more.length) for (const m of more) out.push({ path: [to, ...m.path], takes: [over, ...m.takes] }); else out.push({ path: [to], takes: [over] }); } return out;
}
const Checkers = {
  id: "checkers", title: "checkers", words: "checkers|draughts", board: { kind: "squares", n: 8, pitch: 16.5, light: "#d9c7a2", dark: "#4c6b54" }, cells: grid(8, 16.5), sides: sideName("Red", "White"), depth: 7, cap: 140, note: "American rules: you have to take when you can.",
  start() { const b = new Int8Array(64); for (let s = 0; s < 64; s++) { const y = Math.floor(s / 8); if ((s + y) % 2 === 0) b[s] = y < 3 ? 1 : y > 4 ? -1 : 0; } return { b, turn: 1, half: 0 }; },
  moves(g) {
    const { b, turn: t } = g, take = [], go = []; const make = (from, to, takes, path) => ({ from, to, takes, path, becomes: Math.abs(b[from]) === 1 && Math.floor(to / 8) === (t > 0 ? 7 : 0) ? t * 2 : 0 });
    for (let s = 0; s < 64; s++) { if (b[s] * t <= 0) continue; const n = b.slice(); n[s] = 0; for (const j of jumps(n, s, b[s], t)) take.push(make(s, j.path.at(-1), j.takes, j.path)); if (!take.length) for (const d of CK.ways(b[s], t)) { const to = CK.hop(s, d, 1); if (to >= 0 && !b[to]) go.push(make(s, to, [], [to])); } } return take.length ? take : go;
  },
  apply(g, m) { const b = g.b.slice(), p = b[m.from]; b[m.from] = 0; for (const c of m.takes) b[c] = 0; b[m.to] = m.becomes || p; return { b, turn: -g.turn, half: m.takes.length || Math.abs(p) === 1 ? 0 : g.half + 1 }; },
  result: (g, l = Checkers.moves(g)) => (!l.length ? { winner: -g.turn, why: "no moves left" } : g.half >= 40 ? { winner: 0, why: "forty moves without progress" } : null),
  score(g) { let v = 0; for (let s = 0; s < 64; s++) { const p = g.b[s]; if (!p) continue; const d = Math.sign(p), y = Math.floor(s / 8), x = s % 8; v += d * (Math.abs(p) === 2 ? 170 + 4 * (3.5 - Math.abs(y - 3.5)) : 100 + 3 * (d > 0 ? y : 7 - y) + (y === (d > 0 ? 0 : 7) ? 8 : 0)) + d * (3 - Math.abs(x - 3.5)); } return v * g.turn; },
  kindAt: (g, c) => g.b[c], label: (g, m) => `${file(m.from)}${m.takes.length ? "x" : "-"}${file(m.to)}`, pieces: { 1: "man", 2: "crowned" }, spare: [2, 2, 2, -2, -2, -2], colours: { 1: "#c0392f", "-1": "#efe9dc" },
};

const LINES3 = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const Tic = {
  id: "tictactoe", title: "tic-tac-toe", words: "tic ?tac ?toe|noughts", board: { kind: "lines", n: 3, pitch: 28, light: "#dfe5ea", dark: "#39424d" }, cells: grid(3, 28), sides: sideName("X", "O"), depth: 2, cap: 9, blunder: 0.25, note: "Quick games, with a small mistake now and then so they don't always draw.",
  start: () => ({ b: new Int8Array(9), turn: 1 }), moves: (g) => [...g.b.keys()].filter((c) => !g.b[c]).map((c) => ({ from: -1, to: c, takes: [], puts: g.turn })), apply(g, m) { const b = g.b.slice(); b[m.to] = g.turn; return { b, turn: -g.turn }; },
  result(g) { for (const l of LINES3) { const s = g.b[l[0]] + g.b[l[1]] + g.b[l[2]]; if (Math.abs(s) === 3) return { winner: Math.sign(s), why: "three in a row", line: l }; } return g.b.every(Boolean) ? { winner: 0, why: "the board is full" } : null; },
  score: (g) => LINES3.reduce((v, l) => { const s = l.map((c) => g.b[c] * g.turn), me = s.filter((k) => k > 0).length, you = s.filter((k) => k < 0).length; return v + (you ? 0 : me * me) - (me ? 0 : you * you); }, 0) + g.b[4] * g.turn * 3,
  kindAt: (g, c) => g.b[c], label: (g, m) => ["bottom left", "bottom middle", "bottom right", "middle left", "centre", "middle right", "top left", "top middle", "top right"][m.to], pieces: { 1: { 1: "cross", "-1": "nought" } }, stock: { 1: 5, "-1": 5 }, spare: [], colours: { 1: "#3f74c4", "-1": "#dd7a35" },
};

// Nine men's morris: 24 points on three squares. Three in a line lets you take one piece.
const PTS = [[-3, -3], [0, -3], [3, -3], [-2, -2], [0, -2], [2, -2], [-1, -1], [0, -1], [1, -1], [-3, 0], [-2, 0], [-1, 0], [1, 0], [2, 0], [3, 0], [-1, 1], [0, 1], [1, 1], [-2, 2], [0, 2], [2, 2], [-3, 3], [0, 3], [3, 3]];
const at = (x, y) => PTS.findIndex((p) => p[0] === x && p[1] === y), MILLS = []; for (const s of [3, 2, 1]) for (const v of [-s, s]) { MILLS.push([at(-s, v), at(0, v), at(s, v)], [at(v, -s), at(v, 0), at(v, s)]); } for (const v of [-1, 1]) { MILLS.push([at(v, 0), at(2 * v, 0), at(3 * v, 0)], [at(0, v), at(0, 2 * v), at(0, 3 * v)]); }
const NEXT = PTS.map((_, i) => [...new Set(MILLS.flatMap((l) => { const k = l.map((c) => [c, PTS[c][0] + PTS[c][1] * 10]).sort((a, b) => a[1] - b[1]).map((c) => c[0]), n = k.indexOf(i); return n < 0 ? [] : [k[n - 1], k[n + 1]].filter((c) => c !== undefined); }))]), mill = (b, c, t) => MILLS.some((l) => l.includes(c) && l.every((k) => b[k] === t));
const Morris = {
  id: "morris", title: "nine men's morris", words: "morris|mill game", board: { kind: "morris", pitch: 17, light: "#d8c49a", dark: "#5a3f2a" }, points: PTS, lines: MILLS, cells: PTS.map(([x, y]) => Object.freeze({ x: (x * 17) / 1000, z: (-y * 17) / 1000 })), sides: sideName("White", "Black"), depth: 4, cap: 140, note: "Place nine pieces each, then slide them. Three in a line takes one.",
  start: () => ({ b: new Int8Array(24), turn: 1, hand: { 1: 9, "-1": 9 }, half: 0 }),
  moves(g) {
    const { b, turn: t } = g, out = [], add = (from, to) => { const n = b.slice(); if (from >= 0) n[from] = 0; n[to] = t; if (!mill(n, to, t)) return out.push({ from, to, takes: [], puts: from < 0 ? t : 0 }); const foes = [...n.keys()].filter((c) => n[c] === -t), open = foes.filter((c) => !mill(n, c, -t)); for (const c of open.length ? open : foes) out.push({ from, to, takes: [c], puts: from < 0 ? t : 0 }); };
    if (g.hand[t]) { for (let c = 0; c < 24; c++) if (!b[c]) add(-1, c); return out; } const mine = [...b.keys()].filter((c) => b[c] === t), fly = mine.length === 3; for (const s of mine) for (const to of fly ? b.keys() : NEXT[s]) if (!b[to]) add(s, to); return out;
  },
  apply(g, m) { const b = g.b.slice(), t = g.turn; if (m.from >= 0) b[m.from] = 0; b[m.to] = t; for (const c of m.takes) b[c] = 0; return { b, turn: -t, hand: m.from < 0 ? { ...g.hand, [t]: g.hand[t] - 1 } : g.hand, half: m.takes.length || m.from < 0 ? 0 : g.half + 1 }; },
  result(g, l = Morris.moves(g)) { const n = g.b.filter((p) => p === g.turn).length + g.hand[g.turn]; return n < 3 ? { winner: -g.turn, why: "only two pieces left" } : !l.length ? { winner: -g.turn, why: "no moves left" } : g.half >= 40 ? { winner: 0, why: "forty moves without progress" } : null; },
  score(g) { const t = g.turn, own = (s) => g.b.filter((p) => p === s).length + g.hand[s], pairs = (s) => MILLS.reduce((v, l) => { const k = l.map((c) => g.b[c]); return v + (k.filter((p) => p === s).length === 2 && k.includes(0) ? 1 : k.every((p) => p === s) ? 2 : 0); }, 0), free = (s) => g.b.reduce((v, p, c) => v + (p === s ? NEXT[c].filter((k) => !g.b[k]).length : 0), 0); return 100 * (own(t) - own(-t)) + 14 * (pairs(t) - pairs(-t)) + 3 * (free(t) - free(-t)); },
  kindAt: (g, c) => g.b[c], label: (g, m) => { const p = (c) => "abcdefg"[PTS[c][0] + 3] + (PTS[c][1] + 4); return `${m.from < 0 ? "" : `${p(m.from)}-`}${p(m.to)}${m.takes.length ? `x${p(m.takes[0])}` : ""}`; }, pieces: { 1: "stone" }, stock: { 1: 9, "-1": 9 }, spare: [], colours: { 1: "#efe6d2", "-1": "#3a2c24" },
};

// Fox and geese on the dark squares: four geese walk forward and try to trap the fox, who tries to slip past them.
const Fox = {
  id: "fox", title: "fox and geese", words: "fox|geese", board: { kind: "squares", n: 8, pitch: 16.5, light: "#e5e0cd", dark: "#5f7f8f" }, cells: grid(8, 16.5), sides: sideName("the fox", "the geese"), depth: 7, cap: 60, blunder: 0.06, note: "Four geese try to trap one fox.",
  start() { const b = new Int8Array(64); b[2] = 1; for (const f of [1, 3, 5, 7]) b[56 + f] = -1; return { b, turn: 1 }; },
  moves(g) { const out = []; for (let s = 0; s < 64; s++) if (g.b[s] === g.turn) for (const r of g.turn > 0 ? [1, -1] : [-1]) for (const f of [-1, 1]) { const to = CK.hop(s, [f, r], 1); if (to >= 0 && !g.b[to]) out.push({ from: s, to, takes: [] }); } return out; },
  apply(g, m) { const b = g.b.slice(); b[m.to] = b[m.from]; b[m.from] = 0; return { b, turn: -g.turn }; },
  result(g, l = Fox.moves(g)) { const fox = Math.floor(g.b.indexOf(1) / 8), geese = [...g.b.keys()].filter((c) => g.b[c] < 0).map((c) => Math.floor(c / 8)); if (fox === 7 || geese.every((r) => r <= fox)) return { winner: 1, why: "the fox got past" }; return l.length ? null : g.turn > 0 ? { winner: -1, why: "the fox is trapped" } : { winner: 1, why: "the geese cannot move" }; },
  score(g) { const s = g.b.indexOf(1), far = new Int8Array(64).fill(-1); far[s] = 0; let q = [s], best = 30; while (q.length) { const n = []; for (const c of q) { if (c >= 56) { best = Math.min(best, far[c]); } for (const r of [1, -1]) for (const f of [-1, 1]) { const to = CK.hop(c, [f, r], 1); if (to >= 0 && !g.b[to] && far[to] < 0) { far[to] = far[c] + 1; n.push(to); } } } q = n; } const rows = [...g.b.keys()].filter((c) => g.b[c] < 0).map((c) => Math.floor(c / 8)); return g.turn * (100 - best * 10 + far.filter((v) => v >= 0).length + 3 * (Math.max(...rows) - Math.min(...rows))); },
  kindAt: (g, c) => g.b[c], label: (g, m) => `${file(m.from)}-${file(m.to)}`, pieces: { 1: { 1: "fox", "-1": "goose" } }, spare: [], colours: { 1: "#d9702c", "-1": "#eef0ee" },
};

export const GAMES = Object.freeze(Object.fromEntries([Chess, Checkers, Tic, Morris, Fox].map((g) => [g.id, Object.freeze(g)])));

/** Looks ahead a few moves. It is a generator, so the page can spread one think over many frames. Returns the chosen move. */
export function* think(game, g, { depth = game.depth, random = Math.random } = {}) {
  let n = 0; const WIN = 1e6, sort = (g, l) => (game.order ? l.sort((a, b) => game.order(g, b) - game.order(g, a)) : l.sort((a, b) => b.takes.length - a.takes.length));
  const calm = function* (g, a, b, left) { const s = game.score(g); if (!game.quick || left <= 0 || s >= b) return Math.max(a, Math.min(b, s)); a = Math.max(a, s); for (const m of sort(g, game.quick(g))) { if (++n % 60 === 0) yield; const v = -(yield* calm(game.apply(g, m, false), -b, -a, left - 1)); if (v >= b) return b; if (v > a) a = v; } return a; };
  const look = function* (g, d, a, b) {
    if (++n % 30 === 0) yield; if (d <= 0 && game.quick) return yield* calm(g, a, b, 4); const l = game.moves(g), r = game.result(g, l); if (r) return r.winner === 0 ? 0 : r.winner === g.turn ? WIN + d : -WIN - d; if (d <= 0) return game.score(g);
    for (const m of sort(g, l)) { const v = -(yield* look(game.apply(g, m, false), d - 1, -b, -a)); if (v >= b) return v; if (v > a) a = v; } return a;
  };
  const list = game.moves(g); if (game.blunder && random() < game.blunder) return list[Math.floor(random() * list.length)]; const slack = game.id === "chess" ? 9 : 6; let best = -Infinity, scored = [];
  for (const m of sort(g, list)) { const v = -(yield* look(game.apply(g, m, false), depth - 1, -Infinity, Number.isFinite(best) ? -(best - slack - 1) : Infinity)); scored.push([v, m]); best = Math.max(best, v); }
  scored = scored.filter(([v]) => v >= best - (Math.abs(best) > WIN / 2 ? 0 : slack)); return scored[Math.floor(random() * scored.length)][1]; // similar moves are picked at random, so no two games are the same
}
