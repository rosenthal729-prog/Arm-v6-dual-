// Bench simulation with no rendering code, so it runs in tests as well as in the headset.
// Grasping is a contact-geometry test: the object has to be between the fingers, and the fingers
// have to close onto it. It is not a full friction or rigid-body model.
import { ARM, ARM_BASES, BENCH, BLOCK, CLAW, DEG, REST, diagonal } from "./config.js";
import { forward, limit, solve } from "./kinematics.js";
import { TUNE, closeRate, hang, initTension, motorTurn, openRate } from "./tension.js";
import { clearRadius, contactGrip, fitsClaw, gripRadius } from "./claw.js";

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
const SLIP = 0.0025; // metres two claws may disagree before one slips
export const RATE = { bend: 160, wrist: 260 }; // deg/s

const START = [
  ["cube-red", "cube", 0.128, 0], ["cube-blue", "cube", -0.128, 0],
  ["cube-gold", "cube", 0, 0.128], ["cube-green", "cube", 0, -0.128],
  ["cube-cyan", "cube", 0.150, 0.034], ["cube-orange", "cube", -0.150, -0.034],
  ["peg-steel", "peg", 0.034, -0.150], ["ball-dark", "ball", -0.034, 0.150],
];
export const COLORS = {
  "cube-red": 0xd2352c, "cube-blue": 0x2f6fe0, "cube-gold": 0xe0a62e, "cube-green": 0x2fa565,
  "cube-cyan": 0x39bfd0, "cube-orange": 0xe5762a, "peg-steel": 0xb4bcc6, "ball-dark": 0x59616d,
};
const makeObject = ([id, kind, u, v]) => {
  const [x, z] = diagonal(u, v);
  const o = { id, kind, yaw: 0, vy: 0, heldBy: null, also: null };
  if (kind === "cube") Object.assign(o, { size: BLOCK, height: BLOCK });
  if (kind === "peg") Object.assign(o, { radius: 0.005, height: 0.016 });
  if (kind === "ball") Object.assign(o, { radius: 0.006, height: 0.012 });
  o.pos = { x, y: o.height / 2, z };
  return o;
};

export function closestSegments(p1, q1, p2, q2) {
  const s = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const d1 = s(q1, p1), d2 = s(q2, p2), r = s(p1, p2);
  const a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r), c = dot(d1, r), b = dot(d1, d2), den = a * e - b * b;
  let u = den > 1e-12 ? clamp((b * f - c * e) / den, 0, 1) : 0;
  let v = (b * u + f) / e;
  if (v < 0) { v = 0; u = clamp(-c / a, 0, 1); } else if (v > 1) { v = 1; u = clamp((b - c) / a, 0, 1); }
  return Math.hypot(...[0, 1, 2].map((i) => p1[i] + d1[i] * u - p2[i] - d2[i] * v));
}

/** Where a claw can hold an object. Wide parts have more than one handle: grips lists them as offsets from the object's origin. */
export const gripPoint = (o, k = 0, at = o.pos, yaw = o.yaw) => { const g = o.grips?.[k]; if (!g || (!g.x && !g.z)) return at; const c = Math.cos(yaw * DEG), s = Math.sin(yaw * DEG); return { x: at.x + g.x * c + g.z * s, y: at.y, z: at.z - g.x * s + g.z * c }; };
export const heldBy = (o, i) => o.heldBy === i || (o.also ?? null) === i;

export class World {
  constructor() {
    this.arms = ARM_BASES.map((base, i) => ({
      index: i, base, q: [0, 0, 0, 0], goal: [0, 0, 0, 0],
      wrist: 0, wristGoal: 0, grip: 0, gripGoal: 0, holding: null, blocked: null, pose: null,
    }));
    for (const a of this.arms) { // start curled and leaning outward, so the shared centre is clear
      const phi = Math.atan2(-a.base.z, a.base.x), c = Math.cos(phi), s = Math.sin(phi);
      a.q = [REST[0] * c, REST[0] * s, REST[1] * c, REST[1] * s]; a.goal = a.q.slice(); a.pose = a.drivePose = this.fk(a, a.q); initTension(a);
    }
    this.tune = { ...TUNE };
    this.events = [];
    this.time = 0;
    this.reset();
  }
  reset() {
    for (const a of this.arms) { a.holding = a.placed = a.push = null; a.force = 0; } this.build = null;
    this.objects = START.map(makeObject);
  }
  emit(type, data) { this.events.push({ t: this.time, type, ...data }); if (this.events.length > 200) this.events.shift(); }
  object(id) { return this.objects.find((o) => o.id === id); }

  /** Forward kinematics in bench coordinates. */
  fk(arm, q) {
    const f = forward(q), b = arm.base, at = (p) => [p[0] + b.x, p[1] + b.y, p[2] + b.z];
    return { ...f, points: f.points.map(at), cap: at(f.cap), tip: at(f.tip) };
  }
  toBase(arm, p) { return [p.x - arm.base.x, p.y - arm.base.y, p.z - arm.base.z]; }

  /** Heading of the claw about the vertical, including the wrist, in degrees. */
  clawYaw(arm, pose = arm.pose, wrist = arm.wrist) {
    const c = Math.cos(wrist * DEG), s = Math.sin(wrist * DEG), R = pose.R;
    const x = R[0] * c - R[2] * s, z = R[6] * c - R[8] * s; // local +X after a rotation about the claw axis
    return Math.atan2(-z, x) / DEG;
  }

  /** Move an arm's tip toward a bench position. Used by hands, controllers and the mouse. */
  aim(index, p, { axis = null, weight = 0 } = {}) {
    const arm = this.arms[index];
    const t = { x: p.x, y: Math.max(0.0015, p.y), z: p.z };
    const r = solve(this.toBase(arm, t), arm.goal, { axis, weight, iterations: 10 });
    arm.goal = r.q;
    return r;
  }

  clearance(arm, pose) {
    let table = Infinity;
    pose.points.forEach((p, i) => { if (i > 1) table = Math.min(table, p[1] - ARM.tubeRadius); });
    let other = Infinity, who = -1;
    const mine = [...pose.points, pose.tip];
    for (const o of this.arms) {
      if (o === arm || this.solo) continue; // single-arm view: the others are put away
      const theirs = [...o.pose.points, o.pose.tip];
      for (let i = 0; i < mine.length - 1; i += 1)
        for (let k = 0; k < theirs.length - 1; k += 1) {
          const ri = i === mine.length - 2 ? 0.021 : ARM.tubeRadius, rk = k === theirs.length - 2 ? 0.021 : ARM.tubeRadius;
          const d = closestSegments(mine[i], mine[i + 1], theirs[k], theirs[k + 1]) - ri - rk;
          if (d < other) { other = d; who = o.index; }
        }
    }
    return { table, other, who };
  }

  step(dt) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    for (const arm of this.arms) this.stepArm(arm, dt);
    for (const o of this.objects) if (o.heldBy === null) this.stepObject(o, dt);
    this.build?.step(dt);
  }

  /** Stop where the arm is now. */
  halt(arm) { arm.goal = arm.drive.slice(); arm.speed = 0; arm.wristGoal = arm.wrist; }

  stepArm(arm, dt) {
    // The motors wind the tendons. The one with the furthest to turn sets the pace, with a limited speed and acceleration.
    const d = arm.goal.map((g, i) => g - arm.drive[i]), bend = Math.max(Math.hypot(d[0], d[1]), Math.hypot(d[2], d[3])), far = motorTurn(d), top = this.tune.motor, accel = top * 6;
    arm.speed = Math.min(top, arm.speed + accel * dt, Math.sqrt(2 * accel * far) + 0.3);
    const k = Math.min(1, (arm.speed * dt) / (far || 1), (RATE.bend * dt) / (bend || 1));
    if (k * Math.hypot(...d) > 1e-6) {
      const next = limit(arm.drive.map((v, i) => v + d[i] * k)), pose = this.fk(arm, next);
      const now = this.clearance(arm, arm.drivePose), then = this.clearance(arm, pose);
      // Stop at a collision, but always allow motion that moves away from it.
      const hitsArm = then.other < 0.002 && then.other < now.other;
      const hitsTable = (then.table < 0 && then.table < now.table) || (pose.tip[1] < 0.0008 && pose.tip[1] < arm.drivePose.tip[1]);
      arm.blocked = hitsArm ? `arm ${then.who + 1}` : hitsTable ? "table" : null;
      const touch = this.build?.contact && !arm.blocked ? this.build.contact.moving(arm, pose) : null; if (touch) arm.blocked = touch;
      if (!arm.blocked) { arm.drive = next; arm.drivePose = pose; } else arm.speed = 0;
    } else { arm.blocked = null; arm.speed = 0; }
    // The arm follows on its tendons.
    const q = hang(arm, arm.holding && this.object(arm.holding), this.tune, dt);
    if (Math.hypot(...q.map((v, i) => v - arm.q[i])) > 1e-7) {
      const pose = this.fk(arm, q), low = pose.tip[1] < 0.0005 && pose.tip[1] < arm.pose.tip[1];
      if (low || (this.clearance(arm, pose).other < 0 && this.clearance(arm, arm.pose).other > this.clearance(arm, pose).other)) arm.v.fill(0); // resting on something
      else { arm.q = q; arm.pose = pose; }
    }
    arm.wrist += clamp(arm.wristGoal - arm.wrist, -RATE.wrist * dt, RATE.wrist * dt);
    this.stepGrip(arm, dt);
    if (arm.holding) this.carry(arm, dt); else { arm.push = null; arm.force = 0; }
  }

  /** Object position relative to the claw: height above the tips along the claw axis, and side offset. */
  inClaw(arm, o) {
    const { tip, axis } = arm.pose, k = this.nearGrip(arm, o), g = gripPoint(o, k), v = [g.x - tip[0], g.y - tip[1], g.z - tip[2]];
    const up = -(v[0] * axis[0] + v[1] * axis[1] + v[2] * axis[2]);
    return { up, k, side: Math.hypot(v[0] + axis[0] * up, v[1] + axis[1] * up, v[2] + axis[2] * up) };
  }
  /** The free handle closest to this claw. */
  nearGrip(arm, o) {
    if (!o.grips) return 0; const t = arm.pose.tip, taken = o.heldBy !== null && o.heldBy !== arm.index ? this.arms[o.heldBy].hold?.k : -1; let best = 0, d = Infinity;
    o.grips.forEach((_, k) => { const g = gripPoint(o, k), l = Math.hypot(g.x - t[0], g.z - t[2]); if (k !== taken && l < d) { d = l; best = k; } }); return best;
  }
  yawError(arm, o) { // fingers repeat every 120 degrees and cube faces every 90, so every 30 lines up
    if (o.kind !== "cube") return 0;
    const e = (((this.clawYaw(arm) - o.yaw) % 30) + 30) % 30;
    return Math.min(e, 30 - e);
  }
  graspCheck(arm, o) {
    const { up, side } = this.inClaw(arm, o);
    const tilt = Math.acos(clamp(-arm.pose.axis[1], -1, 1)) / DEG;
    if (!fitsClaw(o)) return "too big for the claw";
    if (up < 0.001 || up > CLAW.cupDepth) return "not between the fingers";
    if (side > CLAW.openRadius - clearRadius(o) + 0.0009) return "off centre";
    if (tilt > 25) return "claw tilted too far";
    return null;
  }

  stepGrip(arm, dt) {
    let goal = arm.gripGoal;
    const opening = goal < arm.grip;
    if (arm.placed) { const hold = contactGrip(arm.placed); if (goal < hold - 0.06) arm.placed = null; else goal = hold; } // a part just locked: stay closed until told to open
    if (arm.holding) {
      const o = this.object(arm.holding), hold = contactGrip(gripRadius(o));
      if (goal < hold - 0.06) this.release(arm);
      else goal = hold;
    } else if (!opening && !arm.placed) {
      for (const o of this.objects) {
        if ((o.heldBy !== null && (!o.grips || (o.also ?? null) !== null)) || (o.locked ?? null) !== null || this.graspCheck(arm, o)) continue;
        const touch = contactGrip(gripRadius(o));
        if (goal < touch) continue;
        goal = touch;
        if (arm.grip >= touch - 1e-3) { this.grab(arm, o); break; }
      }
    }
    arm.grip += clamp(goal - arm.grip, -openRate(arm.grip, this.tune.band) * dt, closeRate(arm.grip, this.tune.band) * dt);
  }
  grab(arm, o) {
    const { up, k } = this.inClaw(arm, o);
    if (o.heldBy === null) o.heldBy = arm.index; else o.also = arm.index; // the second arm on a shared part
    o.vy = 0; arm.holding = o.id;
    arm.hold = { up, k, yaw: wrap(o.yaw - this.clawYaw(arm)) }; // closing fingers centre the object
    this.emit("grab", { arm: arm.index, object: o.id });
  }
  release(arm) {
    const o = this.object(arm.holding);
    if (o && o.also === arm.index) o.also = null;
    else if (o && (o.also ?? null) !== null) { const b = this.arms[o.also]; o.heldBy = o.also; o.also = null; b.hold.yaw = wrap(o.yaw - this.clawYaw(b)); } // handed over
    else if (o) { o.heldBy = null; o.vy = 0; }
    this.emit("release", { arm: arm.index, object: arm.holding });
    arm.holding = null; arm.push = null; arm.force = 0;
  }
  /** The grip a held object would have if this arm stood in this pose. */
  heldAt(arm, o, pose) {
    const { tip, axis } = pose, p = { x: tip[0] - axis[0] * arm.hold.up, y: tip[1] - axis[1] * arm.hold.up, z: tip[2] - axis[2] * arm.hold.up }; if ((o.also ?? null) !== null || o.heldBy !== arm.index) return null; // shared: moved by both
    const yaw = wrap(this.clawYaw(arm, pose) + arm.hold.yaw), g = o.grips?.[arm.hold.k]; if (g && (g.x || g.z)) { const q = gripPoint(o, arm.hold.k, { x: 0, y: 0, z: 0 }, yaw); p.x -= q.x; p.z -= q.z; } return { ...p, yaw };
  }
  /** A part held by two arms follows both claws. If they pull apart or lift unevenly, the second one slips off. */
  share(o) {
    const [a, b] = [this.arms[o.heldBy], this.arms[o.also]], end = (m) => { const { tip, axis } = m.pose; return [0, 1, 2].map((i) => tip[i] - axis[i] * m.hold.up); }, p = end(a), q = end(b), g = o.grips[a.hold.k], h = o.grips[b.hold.k];
    const long = Math.hypot(h.x - g.x, h.z - g.z), now = Math.hypot(q[0] - p[0], q[2] - p[2]); o.strain = Math.max(Math.abs(now - long), Math.abs(q[1] - p[1]) / 2);
    if (o.strain > SLIP) { this.emit("slip", { arm: b.index, object: o.id }); b.gripGoal = 0; this.release(b); return null; }
    const yaw = wrap((Math.atan2(-(q[2] - p[2]), q[0] - p[0]) - Math.atan2(-(h.z - g.z), h.x - g.x)) / DEG), mid = gripPoint({ grips: [{ x: (g.x + h.x) / 2, z: (g.z + h.z) / 2 }] }, 0, { x: 0, y: 0, z: 0 }, yaw);
    return { x: (p[0] + q[0]) / 2 - mid.x, y: (p[1] + q[1]) / 2, z: (p[2] + q[2]) / 2 - mid.z, yaw };
  }
  carry(arm, dt = 1 / 90) {
    const o = this.object(arm.holding), { tip, axis } = arm.pose;
    if (!o) { arm.holding = null; return; }
    if (this.build?.contact) {
      if (o.also === arm.index) return; // moved by the first arm
      const d = ((o.also ?? null) !== null && this.share(o)) || this.heldAt(arm, o, arm.pose), low = this.build.guide(arm, o, d, dt); o.pos = { x: low.x, y: Math.max(o.foot, low.y), z: low.z }; o.yaw = low.yaw; return;
    }
    o.pos = { x: tip[0] - axis[0] * arm.hold.up, y: Math.max(o.foot ?? o.height / 2, tip[1] - axis[1] * arm.hold.up), z: tip[2] - axis[2] * arm.hold.up };
    o.yaw = wrap(this.clawYaw(arm) + arm.hold.yaw);
  }

  /** Highest surface under an object, and the object that provides it. */
  support(o) {
    let y = 0, on = null;
    const half = (b) => (b.kind === "cube" ? b.size / 2 : b.radius);
    for (const b of this.objects) {
      if (b === o || b.heldBy !== null) continue;
      const top = b.pos.y + b.height / 2;
      if (top > o.pos.y - o.height / 2 + 0.0025 || top <= y) continue;
      const dx = Math.abs(b.pos.x - o.pos.x), dz = Math.abs(b.pos.z - o.pos.z), reach = half(b) + half(o);
      if (dx < reach && dz < reach) { y = top; on = b; }
    }
    return { y, on };
  }
  stepObject(o, dt) {
    if ((o.locked ?? null) !== null) return;
    if (o.mate) return; // part way into its place: friction holds it
    const { y, on } = o.kind === "part" ? { y: this.build?.contact?.restUnder(o) ?? 0, on: null } : this.support(o);
    if (on) { // centre of mass has to be over the block below, and round tops hold nothing
      const dx = o.pos.x - on.pos.x, dz = o.pos.z - on.pos.z, edge = on.kind === "cube" ? on.size / 2 : on.kind === "peg" ? on.radius : 0;
      if (Math.max(Math.abs(dx), Math.abs(dz)) > edge - 0.0005 && o.pos.y - o.height / 2 < y + 0.0006) {
        const l = Math.hypot(dx, dz) || 1;
        o.pos.x += (dx / l || 1) * 0.06 * dt; o.pos.z += (dz / l) * 0.06 * dt;
        return;
      }
    }
    const rest = y + (o.foot ?? o.height / 2);
    if (o.pos.y > rest + 1e-6) {
      o.vy -= 9.81 * dt;
      o.pos.y = Math.max(rest, o.pos.y + o.vy * dt);
      if (o.pos.y === rest) o.vy = 0;
    } else { o.vy = 0; if (o.pos.y > rest - 0.003) o.pos.y = rest; }
  }
}
export { wrap };
