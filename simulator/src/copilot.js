// Local co-pilot. It runs in the page, so stacking needs no webhook and no server session.
// Every command ends in one "done" or "failed" event, and "done" is only sent after the
// block is checked to be where it should be.
import { BENCH, DEG, REST } from "./config.js";
import { solveDown } from "./kinematics.js";
import { fitsClaw } from "./claw.js";
import { wrap } from "./world.js";

const CARRY = 0.030;      // clear height above whatever is below
const TUCK = [-45, 145];   // section bends that tuck the claw close to its own base
const TURN = 100;         // deg/s while curled
const TIP_BELOW = 0.0040; // fingertips sit this far below the block centre
export const curled = (phiDeg, CURL = TUCK) => {
  const c = Math.cos(phiDeg * DEG), n = Math.sin(phiDeg * DEG);
  return [CURL[0] * c, CURL[0] * n, CURL[1] * c, CURL[1] * n];
};
/** Rest pose: claw tucked in, leaning away from the shared centre. */
export const restPose = (arm) => curled(Math.atan2(-arm.base.z, arm.base.x) / DEG, REST);
export const COMMANDS = ["stack", "place", "pass", "hold", "stop_all", "status"];

export class Copilot {
  constructor(world, { activeArm = () => 0, canUse = () => true, log = () => {}, lane = null, gate = null } = {}) {
    Object.assign(this, { world, activeArm, canUse, log, lane, gate }); // lane: runs one arm only. gate: shares the table with the other lanes.
    this.queue = []; this.job = null; this.seen = new Set(); this.results = []; this.nextId = 1; this.stopped = false;
  }
  finish(cmd, ok, detail) {
    const r = { id: cmd.id, cmd: cmd.cmd, status: ok ? "done" : "failed", ...detail };
    this.results.push(r); if (this.results.length > 100) this.results.shift();
    this.log(r); return r;
  }
  /** Returns at once with "queued" or "failed"; completion arrives later through log(). */
  command(input) {
    const c = { ...input };
    if (c.id === undefined || c.id === null) c.id = `local-${this.nextId++}`;
    if (this.seen.has(c.id)) return { id: c.id, status: "duplicate" };
    if (!COMMANDS.includes(c.cmd)) return this.finish(c, false, { reason: `unknown command ${c.cmd}` });
    this.seen.add(c.id);
    if (c.cmd === "status") return this.finish(c, true, { state: this.state() });
    if (c.cmd === "stop_all" || c.cmd === "hold") { this.stop(c.cmd); return this.finish(c, true, {}); }
    const w = this.world, at = { x: c.at?.x ?? 0, z: c.at?.z ?? 0 };
    if (![at.x, at.z].every(Number.isFinite)) return this.finish(c, false, { reason: "at needs numeric x and z" });
    let ids;
    if (c.cmd === "stack") {
      const n = Math.round(c.count ?? 3);
      if (!(n >= 1 && n <= 4)) return this.finish(c, false, { reason: "count must be 1 to 4" });
      ids = Array.isArray(c.objects) ? c.objects.slice(0, 4) : null;
      c.count = ids ? ids.length : n;
    } else ids = [c.object];
    if (ids) for (const id of ids) {
      const o = w.object(id);
      if (!o) return this.finish(c, false, { reason: `no object ${id}` });
      if (!fitsClaw(o)) return this.finish(c, false, { reason: `${id} is too big for the claw` });
    }
    this.queue.push({ cmd: c, ids, at, placed: [], tries: 0 });
    return { id: c.id, status: "queued" };
  }
  state() {
    return {
      activeArm: this.activeArm() + 1, busy: !!this.job, queued: this.queue.length,
      arms: this.world.arms.map((a) => ({ arm: a.index + 1, holding: a.holding, blocked: a.blocked })),
      objects: this.world.objects.map((o) => ({ id: o.id, x: +o.pos.x.toFixed(4), y: +o.pos.y.toFixed(4), z: +o.pos.z.toFixed(4), heldBy: o.heldBy === null ? null : o.heldBy + 1 })),
    };
  }
  stop(reason) {
    const jobs = [this.job, ...this.queue].filter(Boolean);
    this.job = null; this.queue = [];
    this.world.arms.forEach((a) => { a.resting = false; if (a.index !== this.activeArm()) this.world.halt(a); });
    this.world.arms.forEach((a) => { if (a.index !== this.activeArm() && !a.holding) a.gripGoal = 0; });
    for (const j of jobs) this.finish(j.cmd, false, { reason });
  }
  reachable(arm, p, y = 0.008) {
    const s = solveDown(this.world.toBase(arm, { x: p.x, y, z: p.z }));
    return s.error < 0.0008 && s.tilt < 20 ? s : null;
  }
  /** Bends that put the claw, pointing down, at a point. Null when it is out of reach. */
  reachableAt(arm, p) { const s = solveDown(this.world.toBase(arm, p)); return s.error < 0.004 ? s.q : null; }
  /** Pick the free arm that can reach both the block and the target with the least tilt. */
  chooseArm(o, at, topY, skip) {
    let best = null;
    for (const a of this.world.arms) {
      if (a.index === this.activeArm() || !this.canUse(a.index) || (a.holding && a.holding !== o.id) || skip.has(a.index)) continue;
      const p = this.reachable(a, o.pos, o.pos.y - TIP_BELOW), d = this.reachable(a, at, topY + 0.002), u = this.reachable(a, at, topY + CARRY);
      if (!p || !d || !u) continue;
      const score = Math.max(p.tilt, d.tilt, u.tilt);
      if (!best || score < best.score) best = { arm: a, score };
    }
    return best?.arm || null;
  }
  chooseObject(job) {
    if (job.ids) return this.world.object(job.ids[job.placed.length]);
    const busy = new Set(job.placed);
    const top = job.placed.length * 0.012;
    return this.world.objects.filter((o) => o.kind === "cube" && o.heldBy === null && !busy.has(o.id) && !job.bad?.has(o.id)
      && Math.hypot(o.pos.x - job.at.x, o.pos.z - job.at.z) > 0.02
      && !this.world.objects.some((b) => b !== o && this.world.support(b).on === o))
      .find((o) => this.chooseArm(o, job.at, top, new Set()));
  }
  topAt(at, ignore) {
    let y = 0;
    for (const o of this.world.objects)
      if (o.id !== ignore && o.heldBy === null && Math.max(Math.abs(o.pos.x - at.x), Math.abs(o.pos.z - at.z)) < 0.012) y = Math.max(y, o.pos.y + o.height / 2);
    return y;
  }

  /** Arms with nothing to do curl up, turn outward and wait there. */
  rest(arm, dt) {
    const out = Math.atan2(-arm.base.z, arm.base.x) / DEG;
    const bent = Math.hypot(arm.q[2], arm.q[3]), phi = bent < 5 ? out : Math.atan2(arm.q[3], arm.q[2]) / DEG;
    const curl = curled(phi), away = Math.hypot(...curl.map((g, i) => g - arm.q[i]));
    const left = wrap(out - phi);
    arm.goal = away > 12 ? curl : curled(phi + Math.sign(left) * Math.min(Math.abs(left), Math.max(4, TURN * dt * 3)));
    arm.wristGoal = arm.wrist > 180 || arm.wrist < -180 ? wrap(arm.wrist) : arm.wristGoal;
    if (away < 3 && Math.abs(left) < 1) { arm.resting = false; arm.goal = curled(out, REST); }
  }

  update(dt) {
    for (const a of this.world.arms) if (a.resting && (this.lane === null || a.index === this.lane)) { if (a.index === this.activeArm() || a === this.job?.arm) a.resting = false; else this.rest(a, dt); }
    if (!this.job) { this.job = this.queue.shift() || null; if (!this.job) return; }
    const job = this.job, active = this.activeArm();
    if (job.arm && job.arm.index === active) { // the person took this arm: let go of the task, keep the pose
      job.arm = null; job.steps = null;
    }
    if (!job.steps && this.lane === null && this.world.arms.some((a) => a.resting) && (job.waited = (job.waited || 0) + dt) < 8) return; // one arm over the centre at a time
    if (!job.steps) { job.waited = 0; this.plan(job); }
    else this.run(job, dt);
  }
  fail(job, reason) { this.job = null; if (job.arm) this.goHome(job.arm); this.finish(job.cmd, false, { reason, placed: job.placed }); }
  goHome(arm) { arm.resting = true; if (!arm.holding) arm.gripGoal = 0; }

  plan(job) {
    const total = job.cmd.cmd === "stack" ? job.cmd.count : 1;
    if (job.placed.length >= total) { this.job = null; this.finish(job.cmd, true, { placed: job.placed, errorMm: job.errorMm }); return; }
    const o = this.chooseObject(job);
    if (!o) return this.fail(job, "no free block within reach of a free arm");
    if (o.heldBy !== null && o.heldBy === this.activeArm()) return this.fail(job, `${o.id} is held by the active arm`);
    const top = this.topAt(job.at, o.id), arm = this.chooseArm(o, job.at, top, new Set());
    if (!arm) return this.fail(job, `no free arm can reach ${o.id} and the target`);
    job.arm = arm; job.object = o; job.top = top; job.clock = 0;
    const pick = () => ({ x: o.pos.x, y: o.pos.y - TIP_BELOW, z: o.pos.z });
    const wide = o.open ?? 0; // beside other pieces the claw only opens as far as it needs
    const drop = { x: job.at.x, y: top + o.height / 2 - TIP_BELOW + 0.0006, z: job.at.z };
    job.steps = [
      { name: "curl", curl: true },
      { name: "turn", zone: () => o.pos, turn: () => o.pos },
      { name: "approach", at: () => ({ ...pick(), y: pick().y + CARRY }), grip: wide, align: true },
      { name: "descend", at: pick, grip: wide, align: true, slow: true },
      { name: "close", at: pick, grip: 1, until: () => arm.holding === o.id, limit: 2 },
      { name: "lift", at: () => ({ x: job.from.x, y: Math.max(job.from.y, drop.y) + CARRY, z: job.from.z }), slow: true, hold: true },
      { name: "curl", curl: true, hold: true },
      { name: "turn", zone: () => { drop.y = this.topAt(job.at, o.id) + o.height / 2 - TIP_BELOW + 0.0006; job.top = drop.y - o.height / 2 + TIP_BELOW - 0.0006; return job.at; }, turn: () => job.at, hold: true },
      { name: "carry", at: () => ({ ...drop, y: drop.y + CARRY }), square: true, hold: true },
      { name: "lower", at: () => drop, square: true, slow: true, hold: true },
      { name: "settle", at: () => drop, square: true, wait: 0.25, hold: true },
      { name: "open", at: () => drop, grip: wide, until: () => arm.grip < wide + 0.02, limit: 2 },
      { name: "retreat", at: () => ({ ...drop, y: drop.y + CARRY }), slow: true },
      { name: "check", check: true },
    ];
  }

  run(job, dt) {
    const w = this.world, { arm, object: o } = job, s = job.steps[0];
    job.clock += dt;
    if (s.zone && this.gate && !s.granted) {
      if (!this.gate.take(arm, s.zone())) { // someone is working there: turn away, let go of our own area, and wait
        const out = Math.atan2(-arm.base.z, arm.base.x) / DEG, left = wrap(out - job.phi); job.phi += Math.sign(left) * Math.min(Math.abs(left), TURN * dt); arm.goal = curled(job.phi, Math.abs(left) < 1 ? REST : TUCK); job.clock = 0;
        if (Math.abs(left) < 1 && Math.hypot(...arm.goal.map((g, i) => g - arm.q[i])) < 4) this.gate.free(arm); return;
      }
      s.granted = true; job.clock = 0;
    }
    if (s.hold && s.name !== "open" && (o.locked ?? null) !== null) { while (job.steps[0].name !== "open") job.steps.shift(); job.clock = 0; return; } // it locked early
    if (s.hold && arm.holding !== o.id) return this.retry(job, `dropped ${o.id}`);
    if (s.check) {
      const e = Math.hypot(o.pos.x - job.at.x, o.pos.z - job.at.z) * 1000, dy = Math.abs(o.pos.y - (job.top + o.height / 2)) * 1000;
      if (e > 3 || dy > 1) return this.retry(job, `${o.id} did not stay in place`);
      job.placed.push(o.id); job.errorMm = Math.round(Math.max(job.errorMm || 0, e) * 100) / 100;
      job.steps = null; job.tries = 0; job.arm = null; this.goHome(arm); return;
    }
    if (s.curl || s.turn) {
      // Reversing direction with the arm extended would sweep across the bench. Curl first, then turn.
      let phi = Math.atan2(arm.q[3], arm.q[2]) / DEG;
      if (Math.hypot(arm.q[2], arm.q[3]) < 5) phi = Math.atan2(-(o.pos.z - arm.base.z), o.pos.x - arm.base.x) / DEG;
      if (s.curl) job.phi = phi;
      let left = 0;
      if (s.turn) {
        const p = s.turn(), to = Math.atan2(-(p.z - arm.base.z), p.x - arm.base.x) / DEG;
        left = wrap(to - job.phi); job.phi += Math.sign(left) * Math.min(Math.abs(left), TURN * dt);
      }
      arm.goal = curled(job.phi); job.cursor = null;
      if (Math.abs(left) < 0.5 && Math.hypot(...arm.goal.map((g, i) => g - arm.q[i])) < 1.5) { job.steps.shift(); job.clock = 0; }
      else if (job.clock > 6) this.retry(job, arm.blocked ? `${s.name}: blocked by ${arm.blocked}` : `${s.name} timed out`);
      return;
    }
    const goal = s.at();
    job.cursor ??= { x: arm.pose.tip[0], y: arm.pose.tip[1], z: arm.pose.tip[2] };
    if (s.name === "close" && !job.from) job.from = goal;
    const c = job.cursor, speed = (s.slow ? 0.05 : 0.14) * dt;
    if (s.name === "approach" || s.name === "carry") job.cursor = { ...goal };
    else {
      const d = Math.hypot(goal.x - c.x, goal.y - c.y, goal.z - c.z), k = Math.min(1, speed / (d || 1));
      job.cursor = { x: c.x + (goal.x - c.x) * k, y: c.y + (goal.y - c.y) * k, z: c.z + (goal.z - c.z) * k };
    }
    const sol = solveDown(w.toBase(arm, job.cursor));
    if (sol.error < 0.004) arm.goal = sol.q;
    if (s.grip !== undefined) arm.gripGoal = s.grip;
    if (s.open && job.clock > s.wait) arm.gripGoal = Math.max(0, arm.grip - 0.1); // just enough to let go
    // wrist: line the fingers up with the cube, or square the held cube to the bench
    const yaw = w.clawYaw(arm);
    if (s.align && o.kind === "cube") { const e = wrap((o.yaw - yaw) * 12) / 12; arm.wristGoal = arm.wrist + this.wristSign(arm) * e; }
    if (s.face) arm.wristGoal = arm.wrist + this.wristSign(arm) * s.face();
    if (s.square) { const e = wrap(-o.yaw * 4) / 4; arm.wristGoal = arm.wrist + this.wristSign(arm) * e; }

    const t = arm.pose.tip, near = Math.hypot(t[0] - goal.x, t[1] - goal.y, t[2] - goal.z);
    if (s.loose) return void (near < 0.0012 && squared0(s) ? (job.steps.shift(), job.clock = 0) : job.clock > 9 && this.retry(job, arm.blocked ? `${s.name}: blocked by ${arm.blocked}` : `${s.name} timed out`));
    const aligned = !s.align || w.yawError(arm, o) < 2, squared = s.face ? Math.abs(s.face()) < 2 : !s.square || Math.abs(wrap(o.yaw * 4) / 4) < 2;
    let done = near < (s.name === "approach" || s.name === "retreat" || s.name === "lift" || s.name === "carry" ? 0.002 : 0.0006) && aligned && squared;
    if (s.until) done = s.until();
    if (s.wait) done = done && job.clock > s.wait;
    if (done) {
      if (s.name === "open") job.from = null;
      job.steps.shift(); job.clock = 0;
    } else if (job.clock > (s.limit || 9)) {
      this.retry(job, arm.blocked ? `${s.name}: blocked by ${arm.blocked}` : `${s.name} timed out${s.name === "close" ? `: ${w.graspCheck(arm, o) || "no contact"}` : ""}`);
    }
  }
  wristSign() { return this._sign ??= (() => { const a = this.world.arms[0]; const s = solveDown([0.05, -0.03, 0.05]); const p = this.world.fk(a, s.q); return Math.sign(wrap(this.world.clawYaw(a, p, 5) - this.world.clawYaw(a, p, 0))); })(); }
  retry(job, reason) {
    const { arm } = job; arm.gripGoal = 0; job.cursor = null; job.from = null; job.steps = null; job.arm = null; this.goHome(arm);
    if (++job.tries > 2) return this.fail(job, reason);
    this.log({ id: job.cmd.id, cmd: job.cmd.cmd, status: "retrying", reason });
  }
}
const squared0 = (s) => !s.face || Math.abs(s.face()) < 3;
export { BENCH };
