// Fully autonomous mode: all four arms plan, share the table and recover from mistakes until someone stops them.
// One small co-pilot runs each arm. A block's target is worked out from what is on the table now, never from memory,
// so moving a block by hand just changes the plan.
import { across, along, diagonal } from "./config.js";
import { Copilot } from "./copilot.js";
import { limit } from "./kinematics.js";

// Laid out along the diagonals, where the gaps between the arms are.
const HOMES = [[0.128, 0], [-0.128, 0], [0, 0.128], [0, -0.128], [0.15, 0.034], [-0.15, -0.034]].map((p) => diagonal(...p));
const spot = (u, v, n) => { const [x, z] = diagonal(u, v); return { x, z, n }; };
const ring = (n, r, each, turn = 0) => Array.from({ length: n }, (_, i) => { const a = ((i + turn) / n) * Math.PI * 2; return spot(r * Math.cos(a), r * Math.sin(a), each); });
const spread = { name: "Clear the table", spots: HOMES.map(([x, z]) => ({ x, z, n: 1 })) };
export const PLANS = Object.freeze([
  { name: "Tower of 4", spots: [{ x: 0, z: 0, n: 4 }] }, spread,
  { name: "Twin towers", spots: [spot(0.027, 0, 3), spot(-0.027, 0, 3)] }, spread,
  { name: "Ring of 6", spots: ring(6, 0.036, 1) }, spread,
  { name: "Three pairs", spots: ring(3, 0.03, 2, 0.75) }, spread,
  { name: "Staircase", spots: [spot(-0.03, 0, 1), spot(0, 0, 2), spot(0.03, 0, 3)] }, spread,
  { name: "Triangle", spots: [...ring(3, 0.036, 1), ...ring(3, 0.018, 1, 0.5)] }, spread,
  { name: "Low wall", spots: [spot(0, -0.03, 2), spot(0, 0, 2), spot(0, 0.03, 2)] }, spread,
  { name: "Four corners and a tower", spots: [...ring(4, 0.04, 1, 0.5), { x: 0, z: 0, n: 2 }] }, spread,
  { name: "Zigzag", spots: [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((k, i) => spot(k * 0.017, i % 2 ? 0.012 : -0.012, 1)) }, spread,
]);
const NEAR = 0.004;
const DIRS = [-1, 0, 1].flatMap((a) => [-1, 0, 1].flatMap((b) => [-1, 0, 1].flatMap((c) => [-1, 0, 1].map((d) => [a, b, c, d])))).filter((d) => d.some(Boolean)).map((d) => d.map((v) => v / Math.hypot(...d)));

export class Autonomy {
  constructor(world, { say = () => {}, log = () => {} } = {}) {
    Object.assign(this, { world, say, log }); this.on = false; this.mine = null; this.stats = { moved: 0, plans: 0, retries: 0, skipped: 0 }; this.turn = 0;
    this.zones = new Map(); // area of the table -> arm using it
    this.lanes = world.arms.map((a) => new Copilot(world, { lane: a.index, activeArm: () => -1, canUse: (i) => i === a.index, gate: this, log: (r) => this.result(a.index, r) }));
  }
  /** Areas only one arm may work in at a time: the centre, and the four sides between arms. */
  zone(p) { return Math.hypot(p.x, p.z) < 0.07 ? "centre" : Math.abs(along(p)) > Math.abs(across(p)) ? (along(p) > 0 ? "back right" : "front left") : across(p) > 0 ? "front right" : "back left"; }
  take(arm, p) { const z = this.zone(p), who = this.zones.get(z); if (who !== undefined && who !== arm.index) return false; this.free(arm, z); this.zones.set(z, arm.index); return true; }
  free(arm, keep) { for (const [z, i] of this.zones) if (i === arm.index && z !== keep) this.zones.delete(z); }

  start() {
    for (const a of this.world.arms) { this.world.halt(a); a.gripGoal = 0; a.resting = false; } this.zones.clear(); this.lanes.forEach((l) => { l.job = null; l.queue = []; l.stuck = l.escape = 0; });
    this.on = true; this.mine = null; this.stats = { moved: 0, plans: 0, retries: 0, skipped: 0 }; this.goal = new Map(); this.begin(0);
    for (const l of this.lanes) l.goHome(l.world.arms[l.lane]);
  }
  begin(i) { this.index = i % PLANS.length; this.plan = PLANS[this.index]; this.bad = new Map(); this.pause = 0.6; this.moved = 0; this.say(`Autonomous: ${this.plan.name}`); }
  stop({ open = false } = {}) {
    if (!this.on) return; this.on = false; this.goal.clear(); this.zones.clear();
    for (const l of this.lanes) { l.job = null; l.queue = []; } for (const a of this.world.arms) { if (a.index === this.mine && !open) continue; this.world.halt(a); a.resting = false; if (open || !a.holding) a.gripGoal = 0; }
    this.mine = null;
  }
  /** A person takes one arm. The other three carry on. */
  takeOver(i) { if (this.mine === i) return; this.mine = i; this.drop(i); this.world.halt(this.world.arms[i]); this.world.arms[i].resting = false; this.say(`You have arm ${i + 1}. The others carry on.`); }
  giveBack() { if (this.mine === null) return; const l = this.lanes[this.mine]; const a = this.world.arms[this.mine]; a.gripGoal = 0; this.mine = null; l.goHome(a); this.say("All four arms are autonomous"); }
  drop(i) { const l = this.lanes[i]; l.job = null; l.queue = []; this.goal.delete(i); this.free(this.world.arms[i]); }

  result(i, r) {
    const t = this.goal.get(i);
    if (r.status === "retrying") { this.stats.retries++; return; } if (!t) return; this.goal.delete(i);
    if (r.status === "done") { this.stats.moved++; this.moved++; } else { const k = t.id; this.bad.set(k, (this.bad.get(k) || 0) + 1); if (this.bad.get(k) === 3) { this.stats.skipped++; this.log({ cmd: t.id, status: "failed", reason: r.reason }); } }
  }
  spotOf(o) { return this.plan.spots.findIndex((s) => Math.max(Math.abs(o.pos.x - s.x), Math.abs(o.pos.z - s.z)) < NEAR); }
  /** What each arm should do next, given the table as it is now. */
  assign(i) {
    const w = this.world, lane = this.lanes[i], arm = w.arms[i], cubes = w.objects.filter((o) => o.kind === "cube"), room = this.plan.spots.map((s) => s.n); let best = null;
    const settled = new Set(); for (const o of cubes) { const s = this.spotOf(o); if (s >= 0 && o.heldBy === null && room[s] > 0) { room[s]--; settled.add(o.id); } }
    const taken = new Set(); for (const t of this.goal.values()) { taken.add(t.id); room[t.spot]--; }
    for (const o of cubes) {
      if (o.heldBy !== null || settled.has(o.id) || taken.has(o.id) || (this.bad.get(o.id) || 0) >= 3 || cubes.some((b) => b !== o && w.support(b).on === o)) continue;
      const p = lane.reachable(arm, o.pos, o.pos.y - 0.004); if (!p) continue;
      this.plan.spots.forEach((s, k) => {
        if (room[k] <= 0 || (s.n === 1 && cubes.some((b) => b !== o && b.heldBy === null && Math.max(Math.abs(b.pos.x - s.x), Math.abs(b.pos.z - s.z)) < 0.016))) return; // someone else's block is in the way
        const top = (s.n - room[k]) * 0.012, d = lane.reachable(arm, s, top + 0.002); if (!d || !lane.reachable(arm, s, top + 0.03)) return;
        const aside = Math.abs(Math.atan2(s.z - arm.base.z, s.x - arm.base.x) - Math.atan2(-arm.base.z, -arm.base.x)) * 40; // reaching across a neighbour is a last resort
        const score = Math.max(p.tilt, d.tilt) + (this.zone(s) === "centre" ? aside : 0) + (this.zones.has(this.zone(o.pos)) ? 8 : 0); if (!best || score < best.score) best = { id: o.id, spot: k, score };
      });
    }
    if (!best) return false; const s = this.plan.spots[best.spot]; this.goal.set(i, best); lane.command({ cmd: "place", object: best.id, at: { x: s.x, z: s.z } }); return true;
  }
  update(dt) {
    if (!this.on) return; const w = this.world; this.turn++;
    this.sweep();
    this.lanes.forEach((l, i) => { if (i !== this.mine && (this.turn + i) % 2 === 0 && !this.unhook(l, w.arms[i], dt * 2)) l.update(dt * 2); }); // half the arms each step keeps headsets smooth
    if ((this.pause -= dt) > 0) return; this.pause = 0.15;
    let busy = this.goal.size; for (let i = 0; i < 4; i++) if (i !== this.mine && !this.goal.has(i) && !this.lanes[i].job && (!w.arms[i].holding || this.mayHold) && this.assign(i)) busy++;
    if (busy) { this.stuck = 0; return; }
    if (w.arms.some((a) => a.resting)) return;
    this.idle();
  }
  /** Two arms can hook each other while folding up. One that makes no headway backs off, always in the direction that opens the gap most. */
  unhook(l, arm, dt) {
    if (l.escape > 0) {
      l.escape -= dt; if (l.job) l.job.clock = 0; const w = this.world, gap = (d, k) => w.clearance(arm, w.fk(arm, limit(arm.drive.map((v, i) => v + d[i] * k)))).other; let best = null;
      if ((l.look = (l.look || 0) - dt) <= 0) { l.look = 0.12; for (const d of DIRS) { const g = gap(d, 3); if (!best || g > best.g) best = { g, d }; } arm.goal = limit(arm.drive.map((v, i) => v + best.d[i] * 15)); if (best.g > 0.03) l.escape = 0; }
      if (l.escape <= 0) l.from = null; return true;
    }
    const folding = arm.resting || ["curl", "turn"].includes(l.job?.steps?.[0]?.name), far = Math.hypot(...arm.goal.map((g, i) => g - arm.q[i])) > 5;
    if (!folding || !far || !l.from || Math.hypot(...l.from.map((v, i) => v - arm.q[i])) > 4) { l.from = arm.q.slice(); l.stuck = 0; return false; }
    if ((l.stuck += dt) > 1 + 0.6 * l.lane) { l.stuck = 0; l.look = 0; l.escape = 3; } return false;
  }
  /** Release areas whose arm has gone home. */
  sweep() { for (const [z, i] of this.zones) if (!this.lanes[i].job && !this.world.arms[i].resting) this.zones.delete(z); }
  /** Every arm is free and there is nothing left to do here: next job. */
  idle() {
    const done = this.moved > 0; if (done) { this.stats.plans++; this.log({ cmd: this.plan.name, status: "done" }); } this.begin(this.index + 1); this.pause = done ? 2 : 0.3;
  }
  status() { const n = this.goal.size, s = this.stats; return `Autonomous: ${this.plan?.name || ""}, ${n} arm${n === 1 ? "" : "s"} moving, ${s.moved} block${s.moved === 1 ? "" : "s"} moved`; }
}
