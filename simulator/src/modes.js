// What the co-pilot arms do between jobs: which arms it may use, its mode, and wave / hold / ready / E-stop.
import { DEG } from "./config.js";

export const MODES = ["command", "assist", "mirror", "collaborate", "autonomous"];
const heading = (a) => Math.atan2(-a.base.z, a.base.x) / DEG;

export class Modes {
  constructor(world, copilot, { activeArm, say = () => {} }) {
    Object.assign(this, { world, copilot, activeArm, say });
    this.mode = "command"; this.chosen = new Set([0, 1, 2, 3]); this.estop = false; this.held = false; this.wave = null; this.idle = 0;
  }
  uses(i) { return i !== this.activeArm() && this.chosen.has(i); }
  arms() { return this.world.arms.filter((a) => this.uses(a.index)); }
  owner(i) { return i === this.activeArm() ? "You" : this.chosen.has(i) ? "Co-pilot" : "Idle"; }
  toggle(i) { if (i === this.activeArm()) return; this.chosen.has(i) ? this.choose([...this.chosen].filter((k) => k !== i)) : this.choose([...this.chosen, i]); }
  choose(list) {
    const next = new Set(list); for (const a of this.world.arms) if (this.chosen.has(a.index) && !next.has(a.index) && a.index !== this.activeArm()) { this.world.halt(a); a.resting = false; }
    this.chosen = next; if (this.copilot.job?.arm && !this.uses(this.copilot.job.arm.index)) this.copilot.stop("that arm was taken off the co-pilot");
  }
  count(n) { this.choose([...(this.activeArm() < 0 ? [] : [this.activeArm()]), ...this.world.arms.map((a) => a.index).filter((i) => i !== this.activeArm()).slice(0, n)]); }
  set(mode) {
    if (!MODES.includes(mode)) return false;
    if (this.activeArm() < 0 && ["mirror", "assist"].includes(mode)) { this.say(`${mode === "mirror" ? "Mirror" : "Assist"} follows your arm. Pick an arm first.`); return false; }
    const was = this.mode; if (mode === "autonomous") { this.copilot.stop("autonomous mode"); this.wave = this.passing = null; } this.onMode?.(mode, was); this.mode = mode; this.estop = this.held = false; this.idle = 0;
    if (mode === "command" && was !== "command") for (const a of this.arms()) if (a !== this.copilot.job?.arm) this.copilot.goHome(a);
    this.say(`Co-pilot mode: ${mode}`); return true;
  }
  hold() { if (this.mode === "autonomous") { this.held = !this.held; return this.say(this.held ? "Autonomous mode is paused" : "Autonomous mode is running again"); } this.copilot.stop("hold"); this.wave = null; this.held = true; this.say("Co-pilot arms are holding still"); }
  stop() { this.copilot.stop("E-stop"); this.onStop?.(); this.wave = null; this.estop = true; for (const a of this.arms()) a.gripGoal = 0; this.say("E-stop: co-pilot arms stopped and opened. Pick a mode to clear it."); }
  ready() { if (this.estop) return this.say("E-stop is on. Pick a mode to clear it."); this.onMode?.("command", this.mode); this.copilot.stop("sent home"); this.wave = null; this.held = false; this.mode = "command"; for (const a of this.arms()) { a.gripGoal = 0; this.copilot.goHome(a); } this.say("Co-pilot arms are going home"); }
  join() {
    if (this.estop) return this.say("E-stop is on. Pick a mode to clear it.");
    if (!this.arms().length) return this.say("Choose at least one co-pilot arm first");
    this.held = false; if (this.copilot.job) return this.say("The co-pilot is busy");
    this.wave = { list: this.arms(), t: 0 }; this.say("Co-pilot joined");
  }
  /** Set the held block down, then let a co-pilot arm take it to the centre mat. */
  pass() {
    if (this.estop) return this.say("E-stop is on. Pick a mode to clear it.");
    const from = this.world.arms.find((a) => a.holding); if (!from) return this.say("Pass needs a held block");
    if (this.copilot.job) return this.say("The co-pilot is busy");
    this.held = false; this.passing = { id: from.holding, from, t: 0 }; from.gripGoal = 0; this.say(`Passing ${from.holding}`);
  }
  update(dt) {
    if (this.estop || this.held) return;
    const w = this.world, c = this.copilot, me = w.arms[this.activeArm()];
    if (this.passing) {
      const p = this.passing, o = w.object(p.id); p.t += dt; p.from.gripGoal = 0;
      if (o.heldBy === null && o.vy === 0 && p.t > 0.8) { this.passing = null; c.command({ cmd: "pass", object: p.id }); } else if (p.t > 4) this.passing = null;
      return;
    }
    if (this.wave) return this.stepWave(dt);
    if (c.job || c.queue.length) { this.idle = 0; return; }
    this.idle += dt;
    if (this.mode === "mirror") for (const a of this.arms()) {
      a.resting = false; const d = (heading(a) - heading(me)) * DEG, cs = Math.cos(d), sn = Math.sin(d), q = me.q;
      a.goal = [q[0] * cs - q[1] * sn, q[0] * sn + q[1] * cs, q[2] * cs - q[3] * sn, q[2] * sn + q[3] * cs]; a.gripGoal = me.gripGoal; a.wristGoal = me.wrist;
    }
    if (this.mode === "assist") this.arms().forEach((a) => { // wait beside your claw, on the side each arm comes from
      a.resting = false; const t = me.pose.tip, dx = a.base.x - t[0], dz = a.base.z - t[2], l = Math.hypot(dx, dz) || 1;
      w.aim(a.index, { x: t[0] + (dx / l) * 0.055, y: Math.max(0.04, t[1] + 0.02), z: t[2] + (dz / l) * 0.055 }, { axis: [0, -1, 0], weight: 0.4 });
    });
    if (this.mode === "collaborate" && this.idle > (this.failed ? 4 : 0.8)) {
      this.idle = 0; const top = c.topAt({ x: 0, z: 0 });
      if (top > 0.012 * 3.5) return;
      const o = w.objects.filter((b) => b.kind === "cube" && b.heldBy === null && Math.hypot(b.pos.x, b.pos.z) > 0.02 && !w.objects.some((k) => k !== b && w.support(k).on === b)).find((b) => c.chooseArm(b, { x: 0, z: 0 }, top, new Set()));
      this.failed = !o; if (o) c.command({ cmd: "place", object: o.id });
    }
  }
  stepWave(dt) {
    const v = this.wave; v.t += dt; const a = v.list[0];
    if (!a || !this.uses(a.index)) { v.list.shift(); v.t = 0; if (!v.list.length) this.wave = null; return; }
    const phi = heading(a) * DEG, s = Math.sin(v.t * 9) * 25, c = Math.cos(phi), n = Math.sin(phi); a.resting = false;
    a.goal = [20 * c - s * n, 20 * n + s * c, 35 * c - s * n, 35 * n + s * c]; a.gripGoal = v.t % 0.5 < 0.25 ? 0 : 0.4;
    if (v.t > 1.8) { a.gripGoal = 0; this.copilot.goHome(a); v.list.shift(); v.t = 0; if (!v.list.length) this.wave = null; }
  }
}

/** Set poses for the arm you control. They lean outward, clear of the other arms. */
export function presetPose(name, arm) {
  const phi = heading(arm) * DEG, c = Math.cos(phi), n = Math.sin(phi), q = (lo, up) => [lo * c, lo * n, up * c, up * n];
  return { home: { q: [0, 0, 0, 0], grip: 0, wrist: 0 }, reach: { q: q(35, 85), grip: 0.2, wrist: 0 }, cbend: { q: q(65, 65), grip: 0, wrist: 0 }, scurve: { q: q(65, -80), grip: 0, wrist: 0 }, grip: { grip: 1 } }[name] || null;
}
export function demoPose(arm, t) {
  const phi = heading(arm) * DEG + Math.sin(t * 0.5 + arm.index) * 0.7, lo = 25 + 15 * Math.sin(t * 0.8 + arm.index * 1.6), up = 60 + 35 * Math.sin(t * 1.1 + arm.index * 1.6);
  return { q: [lo * Math.cos(phi), lo * Math.sin(phi), up * Math.cos(phi), up * Math.sin(phi)], grip: 0.5 + 0.5 * Math.sin(t * 1.7 + arm.index), wrist: 60 * Math.sin(t * 0.6 + arm.index) };
}

