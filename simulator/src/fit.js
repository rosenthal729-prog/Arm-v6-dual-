// A build with real fits: parts slide into place against friction, bearings have to be pressed home, and screws have to be turned.
import { Autonomy } from "./auto.js";
import { Copilot } from "./copilot.js";
import { Build } from "./build.js";
import { Contact } from "./contact.js";
import { HANDOVER, PUSH } from "./tools.js";
import { gripPoint, wrap } from "./world.js";

const GIVE = 0.0026; // metres the arm gives way for each newton at the claw, from the tendon stiffness in tension.js
export class FitBuild extends Build {
  constructor(world, kit) {
    super(world, kit); this.finished = new Set(); this.proud = kit.slots.map((s) => s.proud); this.turned = kit.screws.map(() => 0);
    for (const o of world.objects) { const t = kit.types[o.type]; Object.assign(o, { also: null, mate: null, tool: !!t.tool, grips: t.grips || null, home: { x: o.pos.x, z: o.pos.z } }); }
    this.contact = new Contact(world, kit);
  }
  /** A step can start once everything before its group is finished. */
  ready(step) { if (this.finished.has(step.index)) return false; for (let i = 0; i < step.after; i++) if (!this.finished.has(i)) return false; return true; }
  open(s) { const step = this.kit.steps.find((k) => k.kind === "place" && k.slot === s.index); return this.ready(step); }
  finish(step) { this.finished.add(step.index); this.done = this.finished.size === this.kit.steps.length; }
  step() {
    for (const o of this.world.objects) if (o.locked !== null) { const s = this.kit.slots[o.locked]; o.pos.x = s.x; o.pos.z = s.z; o.pos.y = s.y + this.proud[s.index]; o.yaw = s.yaw; }
  }
  /** What a held part or tool can go into from here: a: way in, base: grip point when fully home, guide: length of the fit. */
  *mates(o) {
    const { slots, steps, screws, types } = this.kit;
    for (const step of steps) {
      if (!this.ready(step)) continue; const s = slots[step.slot];
      if (step.kind === "place" && s.type === o.type) yield { step, a: s.way ? [s.way[0], 0, s.way[1]] : [0, 1, 0], base: s, yaw: s.yaw, guide: s.guide + s.proud, end: s.proud, need: s.need };
      if (step.kind === "press" && o.type === "press") { const top = this.contact.shapes[s.type].bare.top; yield { step, a: [0, 1, 0], base: { x: s.x, z: s.z, y: s.y - types[s.type].foot + top + types.press.foot }, yaw: null, guide: s.proud + 0.003, need: step.need }; }
      if (step.kind === "screw" && o.type === "driver") { const k = screws[step.screw]; yield { step, a: [0, 1, 0], base: k, yaw: null, guide: k.rise + 0.003, need: Infinity }; }
    }
  }
  /** Keeps a held object on the way into its place. d is where the claw wants it. Returns where it really is, and sets the push on the arm. */
  guide(arm, o, d, dt) {
    const { near, turn } = this.kit.lock, free = () => { o.mate = null; arm.push = null; arm.force = 0; return d; }, from = (m) => [d.x - m.base.x, d.y - m.base.y, d.z - m.base.z], deep = (m, v) => v[0] * m.a[0] + v[1] * m.a[1] + v[2] * m.a[2];
    let m = o.mate; if (m && !o.tool && !this.ready(m.step)) { free(); m = null; } // a tool stays in the hole until it is lifted out
    if (!m) {
      for (const k of this.mates(o)) { const v = from(k), s = deep(k, v), side = Math.hypot(v[0] - k.a[0] * s, v[1] - k.a[1] * s, v[2] - k.a[2] * s); if (s > k.guide || s < k.guide - 0.004 || side > near || (k.yaw !== null && Math.abs(wrap(d.yaw - k.yaw)) > turn)) continue; m = o.mate = { ...k, at: k.guide, last: d.yaw }; this.world.emit("mate", { arm: arm.index, object: o.id }); break; }
      if (!m) return free();
    }
    const s = deep(m, from(m)); if (s > m.guide + 0.001) return free();
    const placing = m.step.kind === "place", floor = placing ? m.at : m.step.kind === "press" ? this.proud[m.step.slot] : this.kit.screws[m.step.screw].rise * (1 - this.turned[m.step.screw]);
    const over = floor - s, most = o.tool ? PUSH.tool : PUSH.grip, F = (arm.force = Math.min(most, Math.max(0, (arm.force || 0) + (over / GIVE) * 0.2))); const b = (o.also ?? null) !== null ? this.world.arms[o.also] : null; arm.push = m.a.map((v) => (v * F) / (b ? 2 : 1)); if (b) b.push = arm.push; let at = Math.max(floor, s);
    const sink = F > m.need ? 0.03 * dt * Math.min(1, (F - m.need) / 0.15) : 0; // it slides once the push beats the friction
    if (placing) { m.at = Math.max(m.end, over > 0 || sink ? m.at - sink : s); at = m.at; if (m.at <= m.end + 5e-5) return this.seat(o, m, arm); }
    else if (m.step.kind === "press") { this.proud[m.step.slot] = Math.max(0, floor - sink); if (this.proud[m.step.slot] < 5e-5 && !this.finished.has(m.step.index)) { this.proud[m.step.slot] = 0; this.finish(m.step); this.world.emit("press", { arm: arm.index, object: o.id }); } }
    else { const by = wrap(d.yaw - m.last); m.last = d.yaw; if (by < 0 && F > 0.05) this.turn(m.step, -by, arm); } // clockwise from above tightens, the ratchet slips the other way
    return { x: m.base.x + m.a[0] * at, y: m.base.y + m.a[1] * at, z: m.base.z + m.a[2] * at, yaw: m.yaw ?? d.yaw };
  }
  turn(step, degrees, arm) {
    const { screws } = this.kit, k = screws[step.screw], was = this.turned[step.screw]; if (was >= 1) return; this.turned[step.screw] = Math.min(1, was + degrees / (360 * k.turns));
    const mine = screws.map((q, i) => [q, i]).filter(([q]) => q.slot === k.slot); this.proud[k.slot] = this.kit.slots[k.slot].proud * (1 - mine.reduce((n, [, i]) => n + this.turned[i], 0) / mine.length); // the screws pull the part down together
    if (this.turned[step.screw] >= 1) { this.finish(step); this.world.emit("tight", { arm: arm.index, object: `screw-${step.screw + 1}` }); }
  }
  /** The part is home, or as far as it goes without a tool. Its handle comes off and the claws are told to let go. */
  seat(o, m, arm) {
    const s = m.base; o.locked = s.index; o.vy = 0; o.mate = null; this.filled.set(s.index, o.id); for (const a of this.world.arms) if (a.holding === o.id) { a.holding = null; a.placed = o.radius; a.push = null; a.force = 0; } o.heldBy = o.also = null;
    this.finish(m.step); this.world.emit("lock", { arm: arm.index, object: o.id }); return { x: s.x, y: s.y + this.proud[s.index], z: s.z, yaw: s.yaw };
  }
  status() {
    if (this.done) return this.kit.finished; const tight = this.turned.filter((v) => v >= 1).length, all = this.kit.screws.length;
    return `Building ${this.kit.title}: ${this.filled.size} of ${this.kit.slots.length} parts in${all ? `, ${tight} of ${all} screws tight` : ""}`;
  }
}

// The way in for a part carried by two arms, found with a search that keeps the pair 4 mm or more apart: the part's centre in metres and its heading.
const ROUND = [[-0.03, 0.03, 90], [-0.01, 0.02, 90], [-0.01, 0.02, 80], [0, 0.01, 80], [0, 0.01, 60], [0, 0, 60], [0, 0, 0]];
const APART = 0.055, UP = 0.018, LOW = 0.004, SWING = 170; // metres between two working claws, lift, fingertips below the handle's middle, and how far the claw turns each way
/** Co-pilot for one arm. Jobs: place a part, set one down for another arm, take one over, fetch or put back a tool, press, turn a screw, or share a part with a second arm. */
class FitHand extends Copilot {
  plan(job) {
    if (job.placed.length) { this.job = null; this.finish(job.cmd, true, { placed: job.placed }); return; }
    const w = this.world, b = w.build, arm = w.arms[this.lane], o = (job.object = w.object(job.ids[0])), step = job.step, { kind } = job.cmd, mine = arm.holding === o.id;
    if (o.locked !== null || (step && b.finished.has(step.index))) return this.fail(job, "already done");
    if (o.heldBy !== null && !mine && !["share", "assist"].includes(kind)) return this.fail(job, `${o.id} is held by another arm`); if (arm.holding && !mine) return this.fail(job, "this arm is holding something else");
    Object.assign(job, { arm, clock: 0, from: null, top: 0 });
    const k = job.k ?? 0, hand = () => { const g = gripPoint(o, k); return { x: g.x, y: g.y - LOW, z: g.z }; }, up = (p, h) => ({ ...p, y: p.y + h }), s = step && b.kit.slots[step.slot];
    const [x0, y0, z0] = arm.pose.tip, pick = mine ? [...(y0 < 0.06 ? [{ name: "lift", at: () => ({ x: x0, y: y0 + UP + 0.004, z: z0 }), slow: true, hold: true }] : []), { name: "curl", curl: true, hold: true }] : [
      { name: "curl", curl: true }, { name: "turn", zone: () => ({ ...hand(), team: kind === "share" || kind === "assist" }), turn: hand }, { name: "approach", at: () => up(hand(), UP), grip: 0 }, { name: "descend", at: hand, grip: 0, slow: true },
      { name: "close", at: hand, grip: 1, until: () => arm.holding === o.id, limit: 2.5 }];
    if (kind === "share" || kind === "assist") { job.steps = [...pick, { name: "together" }]; return; }
    const lift = [{ name: "lift", at: () => up(job.from ?? hand(), UP + (o.tool ? 0.004 : 0)), slow: true, hold: true }, { name: "curl", curl: true, hold: true }]; if (!mine) pick.push(...lift);
    if (kind === "fetch" || kind === "take") { job.steps = [...pick, { name: "check", check: () => mine || arm.holding === o.id }]; return; }
    const face = () => wrap((job.yaw ?? 0) - o.yaw), end = { name: "check", check: () => (step ? b.finished.has(step.index) : o.heldBy === null) }, open = { name: "open", until: () => arm.placed === null && !arm.holding, open: true, limit: 2, wait: 0.12 };
    if (kind === "down") { // a wide part held by its end cannot be folded in, so it goes straight down
      const [x, , z] = arm.pose.tip, at = (h) => ({ x, y: b.contact.restUnder(o) + o.foot - LOW + h, z }); job.steps = [{ name: "lower", at: () => at(0.0003), slow: true, hold: true }, { ...open, at: () => at(0), grip: 0 }, { name: "retreat", at: () => at(UP), slow: true }, end]; return;
    }
    if (kind === "stow" || kind === "relay") {
      const p = { x: job.to.x, y: o.foot - LOW, z: job.to.z }; job.yaw = o.yaw;
      job.steps = [...pick, { name: "turn", zone: () => p, turn: () => p, hold: true }, { name: "carry", at: () => up(p, UP), hold: true }, { name: "lower", at: () => up(p, 0.0003), slow: true, hold: true }, { ...open, at: () => p, grip: 0 }, { name: "retreat", at: () => up(p, UP), slow: true }, end]; return;
    }
    if (kind === "place") {
      const a = s.way ? [s.way[0], 0, s.way[1]] : [0, 1, 0], far = s.guide + s.proud + 0.003, hop = s.way ? 0.028 : 0; job.yaw = s.yaw;
      const put = (d, h = 0) => { const g = gripPoint(o, arm.hold?.k ?? k, { x: s.x + a[0] * d, y: s.y - LOW + a[1] * d + h, z: s.z + a[2] * d }, s.yaw); return { x: g.x, y: g.y, z: g.z }; };
      job.steps = [...pick, { name: "turn", zone: () => ({ x: s.x, z: s.z, step }), turn: () => put(0), hold: true }, { name: "carry", at: () => put(far, hop + (s.way ? 0 : 0.004)), face, hold: true }, { name: "lower", at: () => put(far), face, slow: true, hold: true, loose: true },
        { name: "push", at: () => put(-0.003), face, slow: true, hold: true, until: () => o.locked !== null, limit: 14 }, { ...open, at: () => put(s.proud) }, { name: "retreat", at: () => put(s.proud, UP), slow: true }, end]; return;
    }
    // Work with a tool that is already in the claw.
    const t = kind === "screw" ? b.kit.screws[step.screw] : { x: s.x, z: s.z, y: s.y - b.kit.types[s.type].foot + b.contact.shapes[s.type].bare.top + o.foot }, high = kind === "screw" ? t.rise + 0.006 : 0.008, at = (h) => ({ x: t.x, y: t.y - LOW + h, z: t.z });
    job.stroke = 1; const twist = () => { const sign = this.wristSign(), end = -sign * SWING * job.stroke; if (Math.abs(arm.wrist - end) < 3) job.stroke *= -1; arm.wristGoal = -sign * SWING * job.stroke; }, wind = () => { arm.wristGoal = this.wristSign() * SWING; };
    job.steps = [{ name: "curl", curl: true, hold: true }, { name: "turn", zone: () => ({ ...at(0), step }), turn: () => at(0), hold: true }, { name: "carry", at: () => at(high), hold: true, also: kind === "screw" && wind },
      kind === "screw" ? { name: "screw", at: () => at(t.rise * (1 - b.turned[step.screw]) - 0.002), slow: true, hold: true, until: () => b.finished.has(step.index), also: twist, limit: 25 } : { name: "press", at: () => at(-0.006), slow: true, hold: true, until: () => b.finished.has(step.index), limit: 14 },
      { name: "lift", at: () => at(high + 0.004), slow: true, hold: true }, end];
  }
  /** After a failure the claw first goes straight up, because folding up from between the parts would push them around. */
  goHome(arm) { super.goHome(arm); const [x, y, z] = arm.pose.tip; if (y < 0.075) arm.rise = { x, y: y + 0.028, z, time: 1.5 }; }
  update(dt) {
    const arm = this.world.arms[this.lane], r = arm.rise; if (!r) return super.update(dt); const q = this.reachableAt(arm, r); r.time -= dt; if (q) arm.goal = q;
    if (!q || r.time < 0 || arm.pose.tip[1] > r.y - 0.002) arm.rise = null;
  }
  run(job, dt) {
    const s = job.steps[0], w = this.world, { arm } = job; if (s.name === "together") return; // the pair is steered as one, below
    if (s.check) { if (!s.check()) return this.retry(job, `${job.cmd.kind} did not hold`); job.placed.push(job.object.id); job.steps = null; job.arm = null; this.goHome(arm); return; }
    if (s.also) s.also(); super.run(job, dt);
  }
  retry(job, reason) { const { arm } = job, tool = arm.holding && this.world.object(arm.holding)?.tool, grip = arm.gripGoal; super.retry(job, reason); if (tool) arm.gripGoal = Math.max(grip, 1); } // a tool stays in the claw
}

/** Shares out the steps of a fitted build between the arms. */
export class Fitter extends Autonomy {
  constructor(world, options) { super(world, options); this.mayHold = true; this.spots = new Map(); this.team = null; this.lanes = world.arms.map((a) => new FitHand(world, { lane: a.index, activeArm: () => -1, gate: this, log: (r) => this.result(a.index, r) })); }
  start() { super.start(); this.spots.clear(); this.team = this.helper = this.passing = this.letGo = null; }
  stop(o) { super.stop(o); this.team = this.helper = this.passing = this.letGo = null; this.spots.clear(); }
  begin() { this.plan = { name: "Building" }; this.bad = new Map(); this.pause = 0.6; this.stuck = 0; this.told = false; this.say(this.world.build.kit.job); }
  /** Two arms may work at once if their claws are well apart, and an arm goes to a place only when it is that step's turn. */
  take(arm, p) {
    if (p.step && !this.world.build.ready(p.step)) return false; if (this.team && !p.team) return false;
    if (p.team && this.team && this.team.members[1].arm === arm && !this.team.members[0].arm.holding) return false; // one after the other, so they do not cross
    if (!p.team) for (const [i, q] of this.spots) if (i !== arm.index && Math.hypot(p.x - q.x, p.z - q.z) < APART) return false; this.spots.set(arm.index, { x: p.x, z: p.z }); return true;
  }
  free(arm) { this.spots?.delete(arm.index); }
  sweep() { for (const i of this.spots.keys()) if (!this.lanes[i].job && !this.world.arms[i].resting) this.spots.delete(i); }
  drop(i) { super.drop(i); if (this.team?.members.some((m) => m.arm.index === i)) this.endTeam(false); }
  give(i, kind, id, more = {}) { this.goal.set(i, { id, kind, step: more.step }); const l = this.lanes[i]; l.job = { cmd: { id: `${kind}-${this.turn}-${i}`, cmd: "build", kind }, ids: [id], placed: [], tries: 0, ...more }; return true; }
  can(i, p) { const l = this.lanes[i], a = this.world.arms[i]; return !!l.reachable(a, p, p.y - LOW) && !!l.reachable(a, p, p.y + UP - LOW); }
  assign(i) {
    const w = this.world, b = w.build, { steps, slots, screws, ahead } = b.kit, arm = w.arms[i], held = arm.holding && w.object(arm.holding), left = steps.filter((s) => !b.finished.has(s.index)), claimed = new Set([...this.goal.values()].map((g) => g.step?.index)), taken = new Set([...this.goal.values()].map((g) => g.id)); if (this.team) return false;
    const wall = left.find((s) => s.team && this.pair(s)), open = left.filter((s) => (!wall || s.index < wall.index) && !claimed.has(s.index)), before = (s) => left.filter((k) => k.index < s.after).length, soon = (s) => before(s) <= 2 && left.every((k) => k.index >= s.after || claimed.has(k.index)), // everything ahead of it is already being done
      kindOf = (o) => (o.type === "driver" ? "screw" : "press");
    const spot = (s) => (s.kind === "screw" ? { ...screws[s.screw] } : { ...slots[s.slot] });
    if (held?.tool) {
      const next = open.filter((s) => s.kind === kindOf(held) && before(s) === 0 && this.can(i, { ...spot(s), y: 0.045 })).sort((p, q) => Math.hypot(spot(p).x - arm.base.x, spot(p).z - arm.base.z) - Math.hypot(spot(q).x - arm.base.x, spot(q).z - arm.base.z))[0];
      if (next) return this.give(i, next.kind, held.id, { step: next }); if (open.some((s) => s.kind === kindOf(held) && soon(s))) return false; // needed again in a moment
      return this.give(i, "stow", held.id, { to: held.home });
    }
    const places = open.filter((s) => s.kind === "place").slice(0, ahead), at = (s, o) => { const g = gripPoint(o, arm.hold?.k ?? 0, { x: slots[s.slot].x, y: slots[s.slot].y, z: slots[s.slot].z }, slots[s.slot].yaw); return g; };
    if (held && held.grips && arm.hold.k) return this.give(i, "down", held.id);
    if (held) { const s = places.find((k) => slots[k.slot].type === held.type && this.can(i, at(k, held))); if (s) return this.give(i, "place", held.id, { step: s }); return this.give(i, "stow", held.id, { to: held.home }); }
    if (wall && left[0] === wall) return false; // both arms are about to share the next part
    const helpers = w.arms.filter((a) => a.index !== this.mine), dist = (a, p) => Math.hypot(p.x - a.base.x, p.z - a.base.z); let best = null;
    // Pressing and turning come first: everything else waits for them.
    for (const s of open) { if (s.kind === "place" || !soon(s) || !this.can(i, { ...spot(s), y: 0.045 })) continue; if ([...this.goal.values()].filter((g) => g.kind === "fetch" || g.step?.kind === s.kind).length >= (s.kind === "screw" && b.kit.pair && screws[s.screw].slot === 15 ? 2 : 1)) break; if (w.objects.some((o) => o.tool && kindOf(o) === s.kind && o.heldBy !== null) && s.kind === "press") break;
      const o = w.objects.find((k) => k.tool && kindOf(k) === s.kind && k.heldBy === null && !taken.has(k.id) && this.can(i, k.pos)); if (o) return this.give(i, "fetch", o.id); }
    // Never fetch a later part when nobody else is free to bring an earlier one.
    const spare = w.arms.filter((a) => a !== arm && a.index !== this.mine && !a.holding && !this.lanes[a.index].job), parts = (s) => w.objects.filter((o) => o.type === slots[s.slot].type && o.locked === null && o.heldBy === null && !taken.has(o.id)), open2 = [];
    for (const s of places) { open2.push(s); if (!spare.some((a) => parts(s).some((o) => this.can(a.index, o.pos)))) break; }
    open2.forEach((s, k) => {
      const p = slots[s.slot]; for (const o of w.objects) {
        if (o.type !== p.type || o.locked !== null || o.heldBy !== null || taken.has(o.id) || !this.can(i, o.pos)) continue; const direct = this.can(i, p), other = helpers.some((a) => a !== arm && this.can(a.index, o.pos) && this.can(a.index, p));
        if (!direct && other) continue; if (direct && helpers.some((a) => a !== arm && dist(a, o.pos) < dist(arm, o.pos) - 0.02 && this.can(a.index, o.pos) && this.can(a.index, p) && !(this.bad.get(`${a.index} ${o.id}`) > 1))) continue;
        const near = Math.hypot(o.pos.x - p.x, o.pos.z - p.z), score = k * 100 + (direct ? 0 : 150) + (this.bad.get(`${i} ${o.id}`) || 0) * 60 + near * 100; if (best && score >= best.score) continue;
        const to = direct ? null : HANDOVER.find((h) => { const q = { ...h, y: o.foot }; return this.can(i, q) && helpers.some((a) => this.can(a.index, q) && this.can(a.index, p)) && !w.objects.some((b2) => b2 !== o && b2.locked === null && Math.hypot(b2.pos.x - h.x, b2.pos.z - h.z) < 0.03); }); if (direct || to) best = { score, o, s, to };
      }
    });
    if (!best) return false; return best.to ? this.give(i, "relay", best.o.id, { to: best.to }) : this.give(i, "place", best.o.id, { step: best.s });
  }
  /** The two arms and handles for a shared step, or null when one arm has to do it alone. */
  pair(step) {
    const w = this.world, o = w.objects.find((k) => k.type === w.build.kit.slots[step.slot].type && k.locked === null); if (!o || (this.bad.get(`team ${step.index}`) || 0) >= 2) return null;
    const m = step.team.map(([i, k]) => ({ arm: w.arms[i], k })), out = Math.abs(along45(o.pos)), side = Math.abs(o.pos.x + o.pos.z); if (Math.abs(wrap(o.yaw - 90)) > 10 || side > 0.012 || out < 0.03 || (o.heldBy !== null && !m.some((q) => q.arm.index === o.heldBy))) return null;
    return m.every((q) => q.arm.index !== this.mine && this.can(q.arm.index, gripPoint(o, q.k))) ? { o, members: m } : null;
  }
  startTeam() {
    if (this.team) return; const b = this.world.build, step = b.kit.steps.find((s) => s.team && b.ready(s)); if (!step) return; const p = this.pair(step); if (!p || this.lanes.some((l, i) => l.job && i !== this.mine) || p.members.some((m) => m.arm.holding)) return;
    this.team = { ...p, step, phase: "grip", clock: 0, i: 0 }; for (const m of p.members) this.give(m.arm.index, "share", p.o.id, { step, k: m.k });
  }
  endTeam(ok, reason) {
    const t = this.team; if (!t) return; this.team = null; if (!ok) this.bad.set(`team ${t.step?.index}`, (this.bad.get(`team ${t.step?.index}`) || 0) + 1);
    for (const m of t.members) { const l = this.lanes[m.arm.index]; if (m.arm.index === this.mine) continue; m.arm.gripGoal = 0; if (l.job) { l.job = null; l.goHome(m.arm); } this.goal.delete(m.arm.index); } if (ok) this.stats.moved++; else { this.stats.retries++; this.log({ cmd: "carry together", status: "retrying", reason }); }
  }
  /** Moves a shared part. Both claws get their own target on the part, and the part only goes on once both have caught up. */
  runTeam(dt) {
    const t = this.team, w = this.world, b = w.build, { o, members: m } = t; t.clock += dt;
    if (t.phase === "grip") { if (m.some((q) => !this.lanes[q.arm.index].job)) return this.endTeam(false, "one arm could not take its handle"); if (!m.every((q) => q.arm.holding === o.id && this.lanes[q.arm.index].job?.steps?.[0]?.name === "together")) return;
      const s = b.kit.slots[t.step.slot], h = o.pos.y + (t.step.slot ? 0.024 : 0.006), side = -Math.sign(o.pos.x); t.at = { ...o.pos, yaw: o.yaw };
      t.path = [{ ...o.pos, y: h, yaw: o.yaw }, ...ROUND.map(([x, z, yaw]) => ({ x: x * side, z: z * side, y: h, yaw })), { x: s.x, z: s.z, y: Math.max(h, s.y + s.guide + s.proud + 0.003), yaw: s.yaw }, { x: s.x, z: s.z, y: s.y - 0.003, yaw: s.yaw }]; t.phase = "carry"; t.clock = 0; }
    const s = b.kit.slots[t.step.slot];
    if (t.phase === "carry") {
      if (o.locked !== null) { t.phase = "open"; t.clock = 0; } else if (m.some((q) => q.arm.holding !== o.id)) return this.endTeam(false, "it slipped"); else if (t.clock > 12) return this.endTeam(false, `stuck${t.who ? ` on ${t.who}` : ""}`);
      else {
        const g = t.path[Math.min(t.i, t.path.length - 1)], last = t.i >= t.path.length - 1, d = Math.hypot(g.x - t.at.x, g.y - t.at.y, g.z - t.at.z), a = wrap(g.yaw - t.at.yaw), k = Math.min(1, ((last ? 0.02 : 0.05) * dt) / (d || 1e-9), (35 * dt) / (Math.abs(a) || 1e-9)), next = { x: t.at.x + (g.x - t.at.x) * k, y: t.at.y + (g.y - t.at.y) * k, z: t.at.z + (g.z - t.at.z) * k, yaw: t.at.yaw + a * k };
        const lag = Math.max(...m.map((q) => { const p = this.point(o, q, t.at), e = q.arm.pose.tip; return Math.hypot(e[0] - p.x, last ? 0 : e[1] - p.y, e[2] - p.z); })), hit = o.mate ? { depth: 0 } : b.contact.load(o, next, m[0].arm);
        if (lag < 0.0013 && hit.depth < 0.0006) { t.at = next; t.who = null; if (!last && d < 1e-4 && Math.abs(a) < 0.05) { t.i++; t.clock = 0; } } else t.who = hit.who;
        if ((t.still = lag < 0.0013 && hit.depth < 0.0006 ? 0 : (t.still || 0) + dt) > 4) return this.endTeam(false, `stuck${t.who ? ` on ${t.who}` : ""}`);
        for (const q of m) this.steer(q, this.point(o, q, t.at)); return;
      }
    }
    for (const q of m) { const p = this.point(o, q, { x: s.x, y: s.y + s.proud + (t.phase === "up" ? Math.min(UP, t.clock * 0.05) : 0), z: s.z, yaw: s.yaw }); this.steer(q, p); if (t.phase === "open" && t.clock > 0.12) q.arm.gripGoal = Math.max(0, q.arm.grip - 0.1); if (t.phase === "up") q.arm.gripGoal = 0; }
    if (t.phase === "open" && m.every((q) => q.arm.placed === null)) { t.phase = "up"; t.clock = 0; } if (t.phase === "up" && t.clock > 0.6) this.endTeam(true);
  }
  point(o, q, at) { const g = gripPoint(o, q.k, at, at.yaw); return { x: g.x, y: g.y - LOW, z: g.z }; }
  steer(q, p) { const s = this.lanes[q.arm.index].reachableAt(q.arm, p); if (s) q.arm.goal = s; q.arm.wristGoal = q.arm.wrist; }

  /** A second arm takes another handle of what your arm holds, and then follows it. With give, your claw then lets go. */
  assist(i, give = false) {
    const w = this.world, a = w.arms[i], o = a.holding && w.object(a.holding); if (!o) return "Hold a part first."; if (o.tool || !o.grips) return give ? this.pass(i) : `The ${w.build.kit.types[o.type].name.toLowerCase()} has one handle. The case and the lid can be carried by two arms.`; if ((o.also ?? null) !== null) return "Two arms already hold it.";
    let best = null; for (const b of w.arms) if (b !== a && !b.holding && !this.lanes[b.index].job) for (const k of [1, 2, 0]) { if (k === a.hold.k || (k === 0 || a.hold.k === 0)) continue; const g = gripPoint(o, k); if (!this.can(b.index, g)) continue; const d = Math.hypot(g.x - b.base.x, g.z - b.base.z); if (!best || d < best.d) best = { b, k, d }; }
    if (!best) return a.hold.k === 0 ? "Take one of the two outer handles, so there is room for a second claw." : "No free arm can reach the other handle from here."; this.helper = { i: best.b.index, with: i, id: o.id, k: best.k, give, yaw: null }; this.give(best.b.index, "assist", o.id, { k: best.k }); return give ? `Arm ${best.b.index + 1} is taking it from you` : `Arm ${best.b.index + 1} is coming to help carry it`;
  }
  /** Hand over something with one handle: it goes down where both arms reach, and the other arm picks it up. */
  pass(i) {
    const w = this.world, o = w.object(w.arms[i].holding), free = (h) => !w.objects.some((b) => b !== o && b.locked === null && Math.hypot(b.pos.x - h.x, b.pos.z - h.z) < 0.03); let best = null;
    for (const h of HANDOVER) { const q = { ...h, y: o.foot }; if (!free(h) || !this.can(i, q)) continue; const b = w.arms.find((c) => c.index !== i && !c.holding && !this.lanes[c.index].job && this.can(c.index, q)); if (b) { best = { h, b }; break; } }
    if (!best) return "No free spot that two arms can reach. Clear a corner of the table first."; this.give(i, "relay", o.id, { to: best.h, pass: true }); this.passing = { id: o.id, to: best.b.index, from: i }; return `Arm ${i + 1} sets it down for arm ${best.b.index + 1}`;
  }
  runHelper() {
    const h = this.helper; if (!h) return; const w = this.world, o = w.object(h.id), b = w.arms[h.i], a = w.arms[h.with], l = this.lanes[h.i], end = () => { this.helper = null; if (l.job) { l.job = null; this.goal.delete(h.i); } if (!b.holding) l.goHome(b); };
    if (!o || o.locked !== null || !l.job) { if (b.placed) b.gripGoal = 0; else if (o && b.holding !== h.id && a.holding === h.id) this.say(`Arm ${h.i + 1} can't get past your arm. Lift the part and bring it toward the centre, then ask again.`); return end(); }
    if (b.holding !== h.id) { if (a.holding !== h.id || l.job.steps?.[0]?.name === "together") end(); return; }
    if (a.holding !== h.id) { this.say(`Arm ${h.i + 1} has it now`); return end(); } if (h.give) { a.gripGoal = 0; this.letGo = { i: h.with, time: 1.2 }; return; }
    const { tip, axis } = a.pose, yaw = wrap(w.clawYaw(a) + (h.yaw ??= wrap(o.yaw - w.clawYaw(a)))), at = { x: tip[0] - axis[0] * a.hold.up, y: tip[1] - axis[1] * a.hold.up, z: tip[2] - axis[2] * a.hold.up }, g = gripPoint(o, a.hold.k, { x: 0, y: 0, z: 0 }, yaw); this.steer({ arm: b }, this.point(o, { k: h.k }, { x: at.x - g.x, y: at.y, z: at.z - g.z, yaw }));
  }
  update(dt) {
    if (!this.on) return; super.update(dt); const n = this.letGo; if (n) { this.world.arms[n.i].gripGoal = 0; if ((n.time -= dt) < 0) this.letGo = null; } // long enough for your hand to open too
    if (this.team) this.runTeam(dt); else this.startTeam(); this.runHelper();
    const p = this.passing; if (p) { const l = this.lanes[p.from]; if (l.job?.pass) { if (p.from === this.mine) l.update(dt); } else if (p.from === this.mine && (this.world.arms[p.from].resting || this.world.arms[p.from].rise)) l.update(dt); // out of the way first, then it is yours again
      else { this.passing = null; this.free(this.world.arms[p.from]); const o = this.world.object(p.id); if (o.heldBy === null && o.locked === null && !this.lanes[p.to].job) this.give(p.to, "take", p.id); } }
  }
  result(i, r) { const g = this.goal.get(i); if (r.status === "retrying") { this.stats.retries++; return; } if (!g) return; this.goal.delete(i); const k = `${i} ${g.id}`; if (r.status === "done") this.stats.moved++; else this.bad.set(k, (this.bad.get(k) || 0) + 1); }
  idle() {
    const b = this.world.build; if (b.done) { if (!this.told) { this.told = true; this.stats.plans++; this.say(b.kit.finished); this.log({ cmd: "build", status: "done" }); } return; }
    if ((this.stuck += 0.15) > 6) { this.stuck = -8; const s = b.kit.steps.find((k) => b.ready(k)), n = b.kit.types[b.kit.slots[s.slot].type].name.toLowerCase(); this.bad.clear(); this.say(s.kind === "place" ? `No free arm can reach the next ${n}. Move it closer, or start over.` : `No free arm has the tool for the ${n}.`); }
  }
  status() { return this.world.build.status(); }
}
const along45 = (p) => (p.x - p.z) * Math.SQRT1_2;
