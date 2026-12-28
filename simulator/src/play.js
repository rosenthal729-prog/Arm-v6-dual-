// Board games for the arms. The table holds the pieces and the rules; the player thinks, then works out which pieces are
// not where they belong and has the arms move them. Moving a piece by hand just changes that list.
import { Autonomy } from "./auto.js";
import { Contact } from "./contact.js";
import { Copilot } from "./copilot.js";
import { contactGrip } from "./claw.js";
import { solveDown } from "./kinematics.js";
import { think } from "./boards.js";

export const PIECE = Object.freeze({ foot: 0.024, peg: 0.003, body: 0.006, tall: 0.0165 }); // metres: grip point above the board, handle and body radius, and body height
const LEAN = 24, AT = 0.004, SNAP = 0.006, THINK = 3; // degrees, metres, metres, milliseconds a step
const TRAY = []; for (let u = 82; u <= 154; u += 18) for (let v = -154; v <= 154; v += 18) for (const [x, z] of [[u, v], [-u, v], [v, u], [v, -u]]) if (!TRAY.some((t) => Math.hypot(t[0] - x, t[1] - z) < 17.9)) TRAY.push([x, z]); // rows along the four edges of the board
const TEAM = { 1: [1, 0], "-1": [3, 2] }; // each side has two arms. The others only help where those two cannot reach.
const far = (p, q) => Math.hypot(p.x - q.x, p.z - q.z), known = new Map();
/** Which arms can pick and place at a spot. The arms never move, so each spot is worked out once. */
function reaches(world, contact, p, mine = null, any = false) {
  const off = Math.max(Math.abs(p.x), Math.abs(p.z)) > 0.075, near = Math.min(...world.arms.map((a) => (a.index === mine ? 1 : far(a.base, p)))); // beside the board only the nearest arm works, so it never leans over another arm. The next one steps in for an arm you hold.
  const key = `${Math.round(p.x * 1e4)} ${Math.round(p.z * 1e4)}`; if (!known.has(key)) known.set(key, world.arms.map((a) => { let t = 0; for (const y of [PIECE.foot - 0.004, PIECE.foot + 0.027]) { const s = solveDown(world.toBase(a, { x: p.x, y, z: p.z })); if (s.error > 0.0008 || s.tilt > LEAN - 0.3 || contact.fixed(a, world.fk(a, s.q)) > 0.0002) return null; t = Math.max(t, s.tilt); } return t; })); return known.get(key).map((v, i) => (i === mine || (!any && off && far(world.arms[i].base, p) > near + 0.012) ? null : v));
}

const WIDE = contactGrip(0.0056); // how far a claw opens between pieces
export class GameTable {
  constructor(world, game, sides = {}) {
    Object.assign(this, { world, game }); this.sides = { 1: "arms", "-1": "arms", ...sides }; this.kit = { id: game.id, title: game.title, types: { piece: { name: "Piece", foot: PIECE.foot, radius: PIECE.peg, solids: [{ r: PIECE.body, y0: 0, y1: 0.004 }, { r: 0.0045, y0: 0.004, y1: PIECE.tall }] } } }; this.contact = new Contact(world, this.kit); this.wide = WIDE;
    this.tray = TRAY.map(([x, z]) => ({ x: x / 1000, z: z / 1000 })).filter((p) => reaches(world, this.contact, p).some((v) => v !== null) && Math.hypot(p.x, p.z) < 0.175); for (const t of this.tray) t.shared = this.world.arms.filter((a) => reaches(world, this.contact, t, null, true)[a.index] !== null).length > 1; this.reset();
  }
  reset() {
    const G = this.game; this.g = G.start(); this.moves = []; this.over = null; this.place = new Map(); this.picked = null; const list = [], n = {};
    const add = (kind, spot) => { const side = Math.sign(kind), id = `${side > 0 ? "a" : "b"}-${this.name(kind)}-${(n[kind] = (n[kind] || 0) + 1)}`; this.place.set(id, spot); list.push({ id, kind: "part", type: "piece", face: this.name(kind), piece: kind, side, radius: PIECE.peg, height: 2 * PIECE.foot, foot: PIECE.foot, open: WIDE, mass: 0.002, yaw: 0, vy: 0, heldBy: null, locked: null, also: null, pos: { x: spot.x, y: PIECE.foot, z: spot.z } }); };
    G.cells.forEach((c, i) => { const k = G.kindAt(this.g, i); if (k) add(k, c); }); const loose = [...G.spare]; for (const s of [1, -1]) for (let i = 0; i < (G.stock?.[s] || 0); i++) loose.push(s);
    for (const k of loose) add(k, this.freeTray(k > 0 ? this.world.arms[TEAM[1][0]].base : this.world.arms[TEAM[-1][0]].base));
    this.world.objects = list; for (const a of this.world.arms) { a.holding = null; a.placed = null; } this.world.build = this;
  }
  name(kind) { const p = this.game.pieces[Math.abs(kind)]; return typeof p === "string" ? p : p[Math.sign(kind)]; }
  /** A free spot beside the board, if possible one that a second arm can reach too, for when you hold the first. */
  freeTray(near) { const used = [...this.place.values()]; return this.tray.filter((t) => !used.includes(t) && !this.world.objects.some((o) => o.type === "piece" && far(o.pos, t) < 0.014 && !used.includes(t) && this.place.get(o.id) !== t && this.world.build === this)).sort((a, b) => far(a, near) - far(b, near) + (b.shared - a.shared) * 0.1)[0]; }
  /** The piece that belongs on a square. */
  on(c) { const p = this.game.cells[c]; for (const [id, q] of this.place) if (q === p) return this.world.object(id); return null; }
  cellOf(p, near = 0.007) { let best = -1, d = near; this.game.cells.forEach((c, i) => { const l = far(c, p); if (l < d) { d = l; best = i; } }); return best; }
  /** Carried pieces go where the claw takes them. */
  guide(arm, o, d) { return d; }
  /** Every square has a shallow dimple that centres a piece set down near its middle. */
  step(dt) { for (const o of this.world.objects) { if (o.heldBy !== null || o.pos.y > PIECE.foot + 0.001) continue; const p = this.place.get(o.id), c = p && far(p, o.pos) < SNAP ? p : this.game.cells[this.cellOf(o.pos, SNAP)]; if (c) { const k = Math.min(1, dt * 12); o.pos.x += (c.x - o.pos.x) * k; o.pos.z += (c.z - o.pos.z) * k; } } }
  legal() { return (this._for === this.g ? this._legal : ((this._for = this.g), (this._legal = this.over ? [] : this.game.moves(this.g)))); }
  /** Decide a move. The rules move on at once, and every piece gets its new place; the arms then follow. */
  play(m) {
    const G = this.game, side = this.g.turn, who = G.sides[side], text = G.label(this.g, m), cell = (c) => G.cells[c]; let mover = m.puts ? this.world.objects.filter((o) => o.side === side && this.tray.includes(this.place.get(o.id)) && !this.used?.has(o.id)).sort((a, b) => far(a.pos, cell(m.to)) - far(b.pos, cell(m.to)))[0] : this.on(m.from);
    if (m.puts && this.hand) { mover = this.hand; this.hand = null; }
    for (const c of m.takes) { const o = this.on(c); this.place.delete(o.id); this.place.set(o.id, this.freeTray(o.pos)); (this.used ??= new Set()).add(o.id); }
    if (m.rook) { const r = this.on(m.rook[0]); this.place.set(r.id, cell(m.rook[1])); }
    if (m.becomes) { const spare = this.world.objects.find((o) => o.piece === m.becomes && this.tray.includes(this.place.get(o.id))); if (spare) { this.place.delete(mover.id); this.place.set(mover.id, this.freeTray(mover.pos)); this.place.set(spare.id, cell(m.to)); } else { mover.piece = m.becomes; mover.face = this.name(m.becomes); this.place.set(mover.id, cell(m.to)); } } // no spare left: the piece itself changes
    else this.place.set(mover.id, cell(m.to));
    this.g = G.apply(this.g, m); this.moves.push(text); this.last = { from: m.from, to: m.to }; this.picked = null; this.over = G.result(this.g); if (!this.over && this.moves.length >= G.cap) this.call("the move limit, counted by pieces");
    return `${who[0].toUpperCase()}${who.slice(1)}: ${text}`;
  }
  /** End a long game now. Whoever stands better wins. */
  call(why) { const s = this.game.score(this.g) * this.g.turn; this.over = { winner: Math.abs(s) < 60 ? 0 : Math.sign(s), why }; }
  /** Pieces that are not where they belong, unless someone holds them. */
  astray() { return this.world.objects.filter((o) => far(o.pos, this.place.get(o.id)) > AT || o.heldBy !== null); }
  get done() { return !!this.over && !this.astray().length; }
  mine() { return !this.over && this.sides[this.g.turn] === "you"; }
  /** Your move, made by putting a piece somewhere with an arm. Returns the move, or null while it isn't one yet. */
  spot() {
    if (!this.mine()) return null; const away = this.astray(); if (away.some((o) => o.heldBy !== null || o.vy)) return null; const own = away.filter((o) => o.side === this.g.turn); if (!own.length || own.length > 2) return null;
    for (const o of own) { const to = this.cellOf(o.pos), from = this.cellOf(this.place.get(o.id), 1e-4), stock = this.tray.includes(this.place.get(o.id)) && !this.used?.has(o.id); if (to < 0) continue; const fits = this.legal().filter((m) => m.to === to && (m.puts ? stock : m.from === from)); if (!fits.length) continue; const m = fits.length === 1 ? fits[0] : fits.find((k) => k.takes.length && k.takes.every((c) => away.includes(this.on(c)))) || (fits.every((k) => k.takes[0] === fits[0].takes[0]) ? fits[0] : null); if (!m) { this.hint = "You can take a piece. Lift one off the board."; continue; } if (m.puts) this.hand = o; return m; }
    return null;
  }
  /** Your move, made by picking squares: a piece, then where it goes, then which piece to take if there is a choice. Returns a move once it is clear. */
  pick(c) {
    if (!this.mine() || c < 0) return null; const l = this.legal(), p = this.picked;
    if (p?.to !== undefined) { const m = l.find((k) => k.from === p.from && k.to === p.to && k.takes.includes(c)); if (m) return m; }
    const go = l.filter((m) => m.to === c && (m.from < 0 || (p && m.from === p.from))); if (go.length === 1 || (go.length && go.every((m) => m.takes[0] === go[0].takes[0]))) return go[0]; if (go.length) { this.picked = { from: go[0].from, to: c }; this.hint = "Now pick the piece to take."; return null; }
    this.picked = l.some((m) => m.from === c) ? { from: c } : null; return null;
  }
  /** Squares to light up: the last move, the picked piece and where it can go. */
  lights() { const p = this.picked, l = p ? this.legal().filter((m) => m.from === p.from && (p.to === undefined || m.to === p.to)) : []; return { last: this.last ? [this.last.from, this.last.to].filter((c) => c >= 0) : [], pick: p ? [p.from].filter((c) => c >= 0) : [], go: p?.to !== undefined ? l.flatMap((m) => m.takes) : l.map((m) => m.to) }; }
  status() {
    const G = this.game, cap = (t) => t[0].toUpperCase() + t.slice(1); if (this.over) return this.over.winner ? `${cap(G.sides[this.over.winner])} won: ${this.over.why}` : `Draw: ${this.over.why}`;
    const turn = cap(G.sides[this.g.turn]), last = this.moves.at(-1); return this.mine() ? this.hint || `Your move. You play ${G.sides[this.g.turn]}.${last ? ` Last move: ${last}` : ""}` : `${cap(G.title)}: ${turn} to move${last ? `, last move ${last}` : ""}`;
  }
}

/** One arm's co-pilot. The player has already chosen it for the move. */
class Mover extends Copilot { chooseArm() { return this.world.arms[this.lane]; } }

export class Player extends Autonomy {
  constructor(world, options = {}) { super(world, options); this.random = options.random; this.lanes = world.arms.map((a) => new Mover(world, { lane: a.index, activeArm: () => -1, gate: this, log: (r) => this.result(a.index, r) })); }
  zone() { return "board"; } // one arm over the board at a time
  start() { super.start(); this.thought = null; this.told = false; this.wait = 0; }
  begin() { this.plan = { name: "Game" }; this.bad = new Map(); this.pause = 0.6; this.moved = 0; this.say(this.world.build.status()); }
  can(i, p) { return reaches(this.world, this.world.build.contact, p, this.mine)[i]; }
  /** The area is free again as soon as the arm has folded up beside its own stand. */
  sweep() { for (const [z, i] of this.zones) { const a = this.world.arms[i]; if (!this.lanes[i].job && (!a.resting || Math.hypot(a.pose.tip[0] - a.base.x, a.pose.tip[2] - a.base.z) < 0.03)) this.zones.delete(z); } }
  /** The next hop for a piece: straight there if one arm can, otherwise through a free spot that two arms share. */
  route(o, to, side) {
    const b = this.world.build, busy = (p) => this.world.objects.some((k) => k !== o && far(k.pos, p) < 0.0135) || [...b.place].some(([id, q]) => id !== o.id && q === p), team = TEAM[side], cost = (i, p, q) => { const s = this.can(i, p), t = this.can(i, q); return s === null || t === null || this.world.arms[i].holding || this.world.arms[i].resting === "taken" ? Infinity : Math.max(s, t) + (team.includes(i) ? 0 : 8) + (this.bad.get(`${i} ${o.id}`) || 0) * 40; };
    const best = (p, q) => [0, 1, 2, 3].map((i) => [cost(i, p, q), i]).sort((a, c) => a[0] - c[0])[0], direct = best(o.pos, to); if (direct[0] < Infinity) return { arm: direct[1], to };
    let win = null; for (const v of [...b.tray, ...b.game.cells]) { if (busy(v)) continue; const x = best(o.pos, v), y = best(v, to); if (x[0] + y[0] < (win?.c ?? Infinity)) win = { c: x[0] + y[0], arm: x[1], to: v }; } return win;
  }
  /** One step of tidying: send an arm to a piece that is out of place. */
  assign() {
    const b = this.world.build, away = b.astray(); if (!away.length) return false; if (this.goal.size) return true; this.lost = null;
    for (const o of away) { if (o.heldBy !== null) continue; const to = b.place.get(o.id); if (this.world.objects.some((k) => k !== o && far(k.pos, to) < 0.0135)) continue; const r = this.route(o, to, o.side); if (!r) { this.lost = o; continue; }
      this.goal.set(r.arm, { id: o.id }); this.lanes[r.arm].command({ cmd: "place", object: o.id, at: { x: r.to.x, z: r.to.z } }); return true; }
    const o = away.find((k) => k.heldBy === null); if (o && !this.lost) { const t = b.freeTray(o.pos), r = t && this.route(o, t, o.side); if (r) { this.goal.set(r.arm, { id: o.id }); this.lanes[r.arm].command({ cmd: "place", object: o.id, at: { x: r.to.x, z: r.to.z } }); return true; } } // two pieces in each other's way: one steps aside
    return !this.lost && away.some((k) => k.heldBy !== null);
  }
  result(i, r) { const t = this.goal.get(i); if (r.status === "retrying") { this.stats.retries++; return; } if (!t) return; this.goal.delete(i); if (r.status === "done") this.stats.moved++; else { this.bad.set(`${i} ${t.id}`, (this.bad.get(`${i} ${t.id}`) || 0) + 1); this.log({ cmd: "move", status: "failed", reason: r.reason }); } }
  play(m) { const b = this.world.build; b.hint = null; this.thought = null; this.bad.clear(); this.say(b.play(m)); this.pause = 0; }
  update(dt) {
    if (!this.on) return; const w = this.world, b = w.build; this.turn++; this.sweep();
    this.lanes.forEach((l, i) => { if (i !== this.mine && (this.turn + i) % 2 === 0 && !this.unhook(l, w.arms[i], dt * 2)) l.update(dt * 2); });
    if (b.mine()) { const m = !this.goal.size && b.spot(); if (m) return this.play(m); if (!b.moves.length || this.settled) { this.settled = !b.moves.length || this.settled; return; } }
    if ((this.pause -= dt) <= 0) {
      this.pause = 0.1; const busy = this.assign(); if (busy) { this.settled = false; this.idleFor = 0; return void this.ponder(true); }
      if (this.lost) { if ((this.idleFor = (this.idleFor || 0) + 0.1) > 2) { this.idleFor = -6; this.say(this.mine === null ? `No arm can reach the ${this.lost.face}` : `Only your arm can reach the ${this.lost.face}. Move it to its square, or give the arm back.`); } return; }
      this.settled = true; if (b.over) { if (!this.told) { this.told = true; this.stats.plans++; this.say(b.status()); this.log({ cmd: b.game.title, status: "done" }); } return; }
    }
    if (this.settled) this.ponder(false);
  }
  /** Think a little each step, so the picture never stutters. The next move is already being worked out while the arms are busy. */
  ponder(early) {
    const b = this.world.build; if (b.over || b.sides[b.g.turn] === "you") return; if (this.thought?.g !== b.g) this.thought = { g: b.g, run: think(b.game, b.g, { random: this.random }), move: null };
    const t = this.thought, end = performance.now() + THINK; while (!t.move && performance.now() < end) { const r = t.run.next(); if (r.done) t.move = r.value; } if (t.move && !early) this.play(t.move);
  }
  idle() {}
  status() { return this.world.build.status(); }
}
