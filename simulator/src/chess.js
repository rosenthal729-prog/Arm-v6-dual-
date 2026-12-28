// Chess rules. Squares are 0 (a1) to 63 (h8). Pieces are 1 to 6: pawn, knight, bishop, rook, queen, king. White is positive.
export const [P, N, B, R, Q, K] = [1, 2, 3, 4, 5, 6];
const BACK = [R, N, B, Q, K, B, N, R], LETTER = "  NBRQK", NAME = (s) => "abcdefgh"[s & 7] + ((s >> 3) + 1);
const STRAIGHT = [[0, 1], [1, 0], [0, -1], [-1, 0]], SLANT = [[1, 1], [1, -1], [-1, -1], [-1, 1]], LEAP = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]], ALL = [...STRAIGHT, ...SLANT], WAYS = { [N]: LEAP, [B]: SLANT, [R]: STRAIGHT, [Q]: ALL, [K]: ALL };
const step = (s, [f, r]) => { const x = (s & 7) + f, y = (s >> 3) + r; return x < 0 || x > 7 || y < 0 || y > 7 ? -1 : y * 8 + x; };
const REACH = Object.fromEntries(Object.entries(WAYS).map(([p, l]) => [p, Array.from({ length: 64 }, (_, s) => l.map((d) => { const out = []; let t = step(s, d); while (t >= 0) { out.push(t); if (+p === N || +p === K) break; t = step(t, d); } return out; }).filter((r) => r.length))]));

export function start(fen) {
  const b = new Int8Array(64); if (!fen) { for (let f = 0; f < 8; f++) { b[f] = BACK[f]; b[8 + f] = P; b[48 + f] = -P; b[56 + f] = -BACK[f]; } return { b, turn: 1, castle: 15, ep: -1, half: 0, seen: {} }; }
  const [rows, side, rights, ep] = fen.split(" "); rows.split("/").forEach((row, i) => { let f = 0; for (const c of row) { if (+c) f += +c; else { const p = "pnbrqk".indexOf(c.toLowerCase()) + 1; b[(7 - i) * 8 + f++] = c === c.toLowerCase() ? -p : p; } } });
  return { b, turn: side === "w" ? 1 : -1, castle: [..."KQkq"].reduce((n, c, i) => n | (rights.includes(c) ? 1 << i : 0), 0), ep: ep === "-" ? -1 : "abcdefgh".indexOf(ep[0]) + (+ep[1] - 1) * 8, half: 0, seen: {} };
}
/** Is square s attacked by the given side? */
export function attacked(b, s, by) {
  for (const l of REACH[N][s]) if (b[l[0]] === by * N) return true; for (const l of REACH[K][s]) if (b[l[0]] === by * K) return true;
  for (const f of [-1, 1]) { const t = step(s, [f, -by]); if (t >= 0 && b[t] === by * P) return true; }
  for (const [ways, a] of [[REACH[R][s], R], [REACH[B][s], B]]) for (const l of ways) for (const t of l) { const p = b[t] * by; if (!b[t]) continue; if (p === a || p === Q) return true; break; }
  return false;
}
export const inCheck = (g, side = g.turn) => attacked(g.b, g.b.indexOf(side * K), -side);
function rough(g, takes) {
  const { b, turn: t } = g, out = [], add = (from, to, more) => out.push({ from, to, take: b[to] ? to : -1, ...more });
  for (let s = 0; s < 64; s++) {
    const p = b[s] * t; if (p <= 0) continue;
    if (p === P) {
      const go = (to, more) => { if (to >> 3 === (t > 0 ? 7 : 0)) for (const k of takes ? [Q] : [Q, N, R, B]) add(s, to, { ...more, promote: k }); else add(s, to, more); }, one = s + 8 * t;
      if (!b[one]) { if (!takes || one >> 3 === (t > 0 ? 7 : 0)) go(one); if (!takes && s >> 3 === (t > 0 ? 1 : 6) && !b[one + 8 * t]) add(s, one + 8 * t, { two: true }); }
      for (const f of [-1, 1]) { const to = step(s, [f, t]); if (to < 0) continue; if (b[to] * t < 0) go(to); else if (to === g.ep) out.push({ from: s, to, take: to - 8 * t }); } continue;
    }
    for (const l of REACH[p][s]) for (const to of l) { const q = b[to] * t; if (q > 0) break; if (q < 0 || !takes) add(s, to); if (q < 0) break; }
    if (p === K && !takes && s === (t > 0 ? 4 : 60) && !attacked(b, s, -t)) { const c = t > 0 ? g.castle & 3 : g.castle >> 2;
      if (c & 1 && !b[s + 1] && !b[s + 2] && b[s + 3] === t * R && !attacked(b, s + 1, -t)) out.push({ from: s, to: s + 2, take: -1, rook: [s + 3, s + 1] }); if (c & 2 && !b[s - 1] && !b[s - 2] && !b[s - 3] && b[s - 4] === t * R && !attacked(b, s - 1, -t)) out.push({ from: s, to: s - 2, take: -1, rook: [s - 4, s - 1] }); }
  } return out;
}
const KEEP = (s) => (s === 0 ? 13 : s === 7 ? 14 : s === 4 ? 12 : s === 56 ? 7 : s === 63 ? 11 : s === 60 ? 3 : 15), key = (g) => `${g.b.join("")}${g.turn}${g.castle}${g.ep}`;
export function apply(g, m, track = true) {
  const b = g.b.slice(), t = g.turn, p = b[m.from]; if (m.take >= 0) b[m.take] = 0; b[m.to] = m.promote ? t * m.promote : p; b[m.from] = 0; if (m.rook) { b[m.rook[1]] = b[m.rook[0]]; b[m.rook[0]] = 0; }
  const n = { b, turn: -t, castle: g.castle & KEEP(m.from) & KEEP(m.to), ep: m.two ? m.from + 8 * t : -1, half: Math.abs(p) === P || m.take >= 0 ? 0 : g.half + 1, seen: g.seen }; if (track) { const k = key(n); n.seen = { ...(n.half ? g.seen : {}), [k]: ((n.half && g.seen[k]) || 0) + 1 }; } return n;
}
export const moves = (g, takes = false) => rough(g, takes).filter((m) => { const n = apply(g, m, false); return !attacked(n.b, n.b.indexOf(g.turn * K), -g.turn); });
/** null while the game goes on, otherwise { winner: 1, -1 or 0, why }. */
export function result(g, list = moves(g)) {
  if (!list.length) return inCheck(g) ? { winner: -g.turn, why: "checkmate" } : { winner: 0, why: "stalemate" }; if (g.half >= 100) return { winner: 0, why: "fifty moves without progress" }; if (Object.values(g.seen).some((n) => n >= 3)) return { winner: 0, why: "the same position three times" };
  const left = [...g.b].map(Math.abs).filter((p) => p && p !== K); return !left.length || (left.length === 1 && (left[0] === N || left[0] === B)) ? { winner: 0, why: "too few pieces to win" } : null;
}
const WORTH = [0, 100, 320, 330, 500, 900, 0], mid = Array.from({ length: 64 }, (_, s) => 6 - Math.abs((s & 7) - 3.5) - Math.abs((s >> 3) - 3.5));
/** How good it looks for the side to move, in hundredths of a pawn. */
export function score(g) {
  let v = 0, heavy = 0; for (let s = 0; s < 64; s++) { const p = Math.abs(g.b[s]); if (p > 1 && p < 6) heavy += WORTH[p]; }
  for (let s = 0; s < 64; s++) { const q = g.b[s]; if (!q) continue; const p = Math.abs(q), d = Math.sign(q), r = d > 0 ? s >> 3 : 7 - (s >> 3); let k = WORTH[p]; if (p === P) k += heavy < 2600 ? 9 * r : ((s & 7) > 1 && (s & 7) < 6 ? 6 : -4) * r + (r === 3 || r === 4 ? 5 * mid[s] : 0); else if (p === N) k += 9 * mid[s]; else if (p === B) k += 4 * mid[s] + (r ? 8 : 0); else if (p === R) k += r === 6 ? 15 : 0; else if (p === Q) k += mid[s]; else k += heavy > 2600 ? (r === 0 ? 20 - 5 * mid[s] : -30 * r) : 8 * mid[s]; v += d * k; }
  return v * g.turn;
}
export const label = (g, m) => { const p = Math.abs(g.b[m.from]); if (m.rook) return m.to > m.from ? "O-O" : "O-O-O"; return `${p === P ? "" : LETTER[p]}${NAME(m.from)}${m.take >= 0 ? "x" : "-"}${NAME(m.to)}${m.promote ? `=${LETTER[m.promote]}` : ""}`; };
export const square = NAME, value = (g, m) => (m.take >= 0 ? 10 * WORTH[Math.abs(g.b[m.take])] - WORTH[Math.abs(g.b[m.from])] : 0) + (m.promote ? 5000 : 0);
