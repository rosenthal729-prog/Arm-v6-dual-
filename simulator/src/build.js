// Build mode: a kit lies on the table in loose parts, such as a fifth arm or a small model. The arms, or you, bring each part
// to its place, and it locks by itself once it is close enough and turned the right way.
import { DIAGONAL, along, diagonal } from "./config.js";
import { Autonomy } from "./auto.js";
import { Copilot } from "./copilot.js";
import { wrap } from "./world.js";
import { EXTRA_KITS } from "./extras.js";
import { MODELS } from "./models.js";

export const AXIS = 0.027;                        // height of the lying arm's centre line
export const LOCK = Object.freeze({ near: 0.006, turn: 15, time: 0.18 }); // metres, degrees, seconds to pull in
const START_X = -0.073, PITCH = 0.0168, JOINT = 0.009074;
/** mass is in kg, estimated. centre: grip point along the arm from the part's own origin. rise: grip point above the centre line. foot: grip point above the table when set down. */
export const TYPES = Object.freeze({
  base: { name: "Base plate", centre: 0.00245, rise: 0.0225, foot: 0.0407, radius: 0.004, mass: 0.006 },
  ball: { name: "Joint ball", centre: 0, rise: 0.0175, foot: 0.0235, radius: 0.004, round: true, mass: 0.0013 },
  plate: { name: "Segment plate", centre: 0.0068, rise: 0.0175, foot: 0.0306, radius: 0.004, mass: 0.003 },
  mid: { name: "Middle plate", centre: 0.0068, rise: 0.0175, foot: 0.0306, radius: 0.004, mass: 0.004 },
  cap: { name: "Top plate", centre: 0.00665, rise: 0.0175, foot: 0.0306, radius: 0.004, mass: 0.004 },
  claw: { name: "Claw", centre: 0.012, rise: 0.025, foot: 0.0506, radius: 0.004, mass: 0.036 },
});
const SLIDE = Object.freeze(diagonal(1, 0)); // parts come in from the claw end
const joint = (n) => JOINT + (n - 1) * PITCH;
const chain = [["base", 0]]; // distance along the arm, from base to claw
for (let n = 1; n <= 8; n++) chain.push(["ball", joint(n)], [n === 4 ? "mid" : n === 8 ? "cap" : "plate", joint(n)]);
chain.push(["claw", joint(8) + JOINT]);
/** Where every part belongs. The base and the middle plate can go in first; each other part needs the one before it. */
export const SLOTS = Object.freeze(chain.map(([type, far], i) => { const t = TYPES[type], u = START_X + far + t.centre, [x, z] = diagonal(u, 0); return Object.freeze({ index: i, type, half: i < 8 ? 0 : 1, after: i === 0 || i === 8 ? null : i - 1, origin: START_X + far, u, yaw: DIAGONAL, slide: SLIDE, x, y: AXIS + t.rise, z }); }));

const NEAR = [0.012, 0.045], A = [0.012, 0.1], B = [0.012, 0.135], C = [0.036, 0.13], D = [0.06, 0.135], E = [0.03, 0.16], F = [0.052, 0.16];
const lay = (sx, sz, list) => list.map(([type, p, yaw = 0]) => { const u = sx * p[0], v = sz * p[1], [x, z] = diagonal(u, v); return { type, u, v, x, z, yaw: DIAGONAL + yaw }; });
/** Where the loose parts start, by quarter of the table. */
export const RACK = Object.freeze([
  ...lay(-1, -1, [["base", B, 20], ["plate", A, -15], ["ball", D], ["ball", C]]),
  ...lay(-1, 1, [["plate", A, 15], ["plate", B, -25], ["ball", D], ["ball", C]]),
  ...lay(1, -1, [["plate", A, -20], ["plate", B, 10], ["cap", D, -30], ["mid", C, 30], ["ball", NEAR], ["ball", E]]),
  ...lay(1, 1, [["plate", [0.008, 0.085], 25], ["claw", [0.022, 0.13], 0], ["ball", NEAR], ["ball", F]]),
]);

/** Everything the arms can put together. split: the job has two halves, one for each side of the table. ahead: how many parts may be fetched at once. */
const ARM = Object.freeze({ id: "arm", title: "a new arm", words: "arm", job: "Building a new arm", finished: "The arm is assembled", types: TYPES, slots: SLOTS, rack: RACK, lock: LOCK, ahead: 2, split: true, art: "arm", note: "Eighteen parts lock together into a fifth arm." });
export const KITS = Object.freeze(Object.fromEntries([ARM, ...MODELS, ...EXTRA_KITS].map((k) => [k.id, k])));

const makeParts = (kit) => { const n = {}; return kit.rack.map((r) => { const t = kit.types[r.type]; n[r.type] = (n[r.type] || 0) + 1; return { id: `${r.type}-${n[r.type]}`, kind: "part", type: r.type, radius: t.radius, height: 0.01, foot: t.foot, mass: t.mass, yaw: r.yaw, vy: 0, heldBy: null, locked: null, also: null, pos: { x: r.x, y: t.foot, z: r.z } }; }); };

export class Build {
  constructor(world, kit = KITS.arm) { this.world = world; this.kit = kit; this.filled = new Map(); this.done = false; world.objects = makeParts(kit); for (const a of world.arms) { a.holding = null; a.placed = null; } world.build = this; }
  open(s) { return !this.filled.has(s.index) && (s.after === null || this.filled.has(s.after)); }
  /** Called by the world every step. */
  step(dt) {
    const { slots, types, lock } = this.kit;
    for (const o of this.world.objects) {
      if (o.locked === null) { const s = slots.find((k) => k.type === o.type && this.open(k) && Math.hypot(o.pos.x - k.x, o.pos.y - k.y, o.pos.z - k.z) < lock.near && (types[o.type].round || Math.abs(wrap(o.yaw - k.yaw)) < lock.turn)); if (s) this.lock(o, s); continue; }
      if (o.pull > 0) { const k = Math.min(1, dt / o.pull), s = slots[o.locked]; o.pull = Math.max(0, o.pull - dt); for (const c of "xyz") o.pos[c] += (s[c] - o.pos[c]) * k; o.yaw = s.yaw + wrap(o.yaw - s.yaw) * (1 - k); }
    }
  }
  lock(o, s) {
    o.locked = s.index; o.pull = this.kit.lock.time; o.vy = 0; this.filled.set(s.index, o.id); const arm = o.heldBy === null ? null : this.world.arms[o.heldBy];
    if (arm) { arm.holding = null; arm.placed = o.radius; o.heldBy = null; } // the cradle has it now, and the claw waits to be opened
    this.world.emit("lock", { arm: arm?.index ?? null, object: o.id }); this.done = this.filled.size === this.kit.slots.length;
  }
  status() { return this.done ? this.kit.finished : `Building: ${this.filled.size} of ${this.kit.slots.length} parts locked`; }
}

const APART = 0.06, UP = 0.018, BACK = 0.0075;
/** Co-pilot for one arm that fetches a part and slides it into its slot. */
class Hand extends Copilot {
  plan(job) {
    if (job.placed.length) { this.job = null; this.finish(job.cmd, true, { placed: job.placed, errorMm: job.errorMm }); return; }
    const w = this.world, { slots, types } = w.build.kit, arm = w.arms[this.lane], o = job.object = w.object(job.ids[0]), s = job.slot = slots[job.cmd.slot], t = types[o.type];
    if (!o || o.locked !== null || w.build.filled.has(s.index)) return this.fail(job, "someone else placed it");
    if (o.heldBy !== null) return this.fail(job, `${o.id} is held by another arm`);
    Object.assign(job, { arm, clock: 0, at: s, top: s.y - o.height / 2 });
    const low = 0.004, pick = (up = 0) => ({ x: o.pos.x, y: o.pos.y - low + up, z: o.pos.z }), put = (back, up = 0) => ({ x: s.x + s.slide[0] * back, y: s.y - low + up, z: s.z + s.slide[1] * back });
    // A part must face the way its place does. A ball has no front, so instead the gap between two fingers faces the part already there.
    const face = t.round ? () => wrap((90 + DIAGONAL - w.clawYaw(arm)) * 3) / 3 : () => wrap(s.yaw - o.yaw), placed = () => o.locked !== null;
    job.steps = [
      { name: "curl", curl: true }, { name: "turn", zone: () => o.pos, turn: () => o.pos },
      { name: "approach", at: () => pick(UP), grip: 0 }, { name: "descend", at: () => pick(), grip: 0, slow: true },
      { name: "close", at: () => pick(), grip: 1, until: () => arm.holding === o.id, limit: 2.5 },
      { name: "lift", at: () => ({ ...job.from, y: job.from.y + UP }), slow: true, hold: true },
      { name: "curl", curl: true, hold: true }, { name: "turn", zone: () => s, turn: () => s, hold: true },
      { name: "carry", at: () => put(BACK, UP), face, hold: true }, { name: "lower", at: () => put(BACK), face, slow: true, hold: true },
      { name: "slide", at: () => put(0), face, slow: true, hold: true, until: placed },
      { name: "open", at: () => put(0), until: () => arm.placed === null, open: true, limit: 2, wait: w.build.kit.lock.time },
      { name: "retreat", at: () => put(0, UP), slow: true }, { name: "check", check: true },
    ];
  }
}

export class Builder extends Autonomy {
  constructor(world, options) { super(world, options); this.lanes = world.arms.map((a) => new Hand(world, { lane: a.index, activeArm: () => -1, gate: this, log: (r) => this.result(a.index, r) })); this.spots = new Map(); }
  /** Two arms may work at once if they are well apart. Each half of the new arm has one worker at a time, and parts wait for the one before them. */
  take(arm, p) {
    const slot = p.type !== undefined && p.after !== undefined; if (slot && !this.world.build.open(p)) return false;
    for (const [i, q] of this.spots) if (i !== arm.index && (Math.hypot(p.x - q.x, p.z - q.z) < APART || (slot && q.half === p.half))) return false;
    this.spots.set(arm.index, { x: p.x, z: p.z, half: slot ? p.half : null }); return true;
  }
  free(arm) { this.spots?.delete(arm.index); }
  start() { super.start(); this.spots.clear(); }
  begin() { this.plan = { name: "Building" }; this.bad = new Map(); this.pause = 0.6; this.moved = 0; this.stuck = 0; this.say(this.world.build.kit.job); }
  sweep() { for (const i of this.spots.keys()) if (!this.lanes[i].job && !this.world.arms[i].resting) this.spots.delete(i); }
  assign(i) {
    const w = this.world, b = w.build, { slots, split, ahead } = b.kit, lane = this.lanes[i], arm = w.arms[i], claimed = new Set([...this.goal.values()].map((g) => g.spot)), taken = new Set([...this.goal.values()].map((g) => g.id)); let best = null;
    // Each arm works on its own side. It helps on the other side only when you have taken the arm that belongs there.
    const helpers = w.arms.filter((a) => a.index !== this.mine), mineIs = (p) => !helpers.some((a) => a !== arm && Math.hypot(p.x - a.base.x, p.z - a.base.z) < Math.hypot(p.x - arm.base.x, p.z - arm.base.z) - 0.02 && this.lanes[a.index].reachable(a, p, p.y - 0.0015));
    for (const half of split ? [0, 1] : [null]) {
      if (split && helpers.some((a) => (along(a.base) > 0) === (half === 1)) && (along(arm.base) > 0) !== (half === 1)) continue;
      const todo = slots.filter((s) => (!split || s.half === half) && !b.filled.has(s.index)).slice(0, ahead); // only a little ahead, so a waiting arm never holds the wrong part
      todo.forEach((s, k) => {
        const spare = w.objects.filter((o) => o.type === s.type && o.locked === null), near = spare.filter((o) => !split || (along(o.pos) > 0) === (half === 1)); // leave the other side its own parts
        if (claimed.has(s.index) || !lane.reachable(arm, s, s.y - 0.004) || !lane.reachable(arm, s, s.y + UP) || !lane.reachable(arm, { x: s.x + s.slide[0] * BACK, z: s.z + s.slide[1] * BACK }, s.y + UP)) return;
        for (const o of near.length ? near : spare) {
          if (o.heldBy !== null || taken.has(o.id) || !mineIs(o.pos)) continue;
          const p = lane.reachable(arm, o.pos, o.pos.y - 0.0015); if (!p || !lane.reachable(arm, o.pos, o.pos.y + UP)) continue;
          const score = k * 100 + (this.bad.get(`${i} ${o.id}`) || 0) * 60 + p.tilt + Math.hypot(o.pos.x - arm.base.x, o.pos.z - arm.base.z) * 100; if (!best || score < best.score) best = { id: o.id, spot: s.index, score };
        }
      });
    }
    if (!best) return false; this.goal.set(i, best); lane.job = { cmd: { id: `build-${this.turn}-${i}`, cmd: "build", slot: best.spot }, ids: [best.id], placed: [], tries: 0 }; return true;
  }
  result(i, r) { const g = this.goal.get(i); if (r.status === "retrying") { this.stats.retries++; return; } if (!g) return; this.goal.delete(i); if (r.status === "done") this.stats.moved++; else this.bad.set(`${i} ${g.id}`, (this.bad.get(`${i} ${g.id}`) || 0) + 1); }
  idle() { // nothing to hand out: finished, or a part is out of reach
    if (this.world.build.done) { if (!this.told) { this.told = true; this.stats.plans++; this.say(this.world.build.kit.finished); this.log({ cmd: "build", status: "done" }); } return; }
    this.told = false; if ((this.stuck += 0.15) > 4) { this.stuck = -8; const { slots, types } = this.world.build.kit, s = slots.find((k) => this.world.build.open(k)); this.say(`No free arm can reach the next ${types[s.type].name.toLowerCase()}. Move it closer, or start over.`); }
  }
  status() { return this.world.build.status(); }
}
