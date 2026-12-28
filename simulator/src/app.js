// Every action a control can trigger. The page, the keyboard, the headset menu and voice all use these.
import { Modes, presetPose, demoPose } from "./modes.js";
import { Recorder, download, toCsv, toJsonl } from "./telemetry.js";
import { Autonomy } from "./auto.js";
import { Build, Builder } from "./build.js";
import { settings, change, resetTuning } from "./settings.js";
import { poseCommand, tendons } from "./kinematics.js";
import { SECTION_MAX, TENDON } from "./config.js";
import { BODY, motorAngles } from "./tension.js";
import { clawAngles } from "./claw.js";
import { FINISHES } from "./finishes.js";
import { PARTS } from "./parts.js";
import { parsePhrase } from "./voice.js";

const stamp = () => new Date().toISOString().replace(/[:.]/g, "-");
export class App {
  constructor({ world, copilot, sound }) {
    Object.assign(this, { world, copilot, sound }); this.active = 0; this.free = false; this.message = ""; this.until = 0; this.gesture = null; this.demo = false; this.layout = "bench"; this.touched = 0; this.clock = 0;
    world.tune = settings; // motor speed, preload and band come straight from the sliders
    this.modes = new Modes(world, copilot, { activeArm: () => (this.free ? -1 : this.active), say: (t) => this.say(t) });
    const talk = { say: (t) => this.say(t), log: (r) => this.onAuto?.(r) }; this.stacker = new Autonomy(world, talk); this.builder = new Builder(world, talk); this.auto = this.stacker;
    this.modes.onMode = (m, was) => { if (m === "autonomous") { if (this.auto.on) return this.auto.giveBack(); this.setDemo(false); if (this.layout === "single") this.setLayout("bench"); if (this.bridge) this.bridge.stream = false; this.auto.start(); } else if (this.auto.on) { this.auto.stop(); for (const a of this.modes.arms()) this.copilot.goHome(a); } };
    this.modes.onStop = () => this.auto.stop({ open: true });
    this.recorder = new Recorder(() => this.sample()); this.bridge = null; this.heard = []; this.view = null; this.seen = 0; this.last = world.arms.map((a) => [...a.q, a.grip]);
  }
  get arm() { return this.world.arms[this.active]; }
  say(t) { this.message = t; this.until = performance.now() + 4000; }
  status() {
    if (performance.now() < this.until) return this.message;
    const a = this.arm, j = this.copilot.job;
    if (this.modes.estop) return "E-stop is on. Pick a co-pilot mode to clear it.";
    if (this.auto.on) return this.modes.held ? "Autonomous mode is paused" : this.auto.status();
    if (this.world.build && !a.holding && !a.blocked) return this.world.build.status();
    if (this.free) return j ? `Co-pilot: arm ${j.arm ? j.arm.index + 1 : "?"}, ${j.steps?.[0]?.name || "planning"}` : "You control no arm. Pick one to take it.";
    if (a.blocked) return `Arm ${this.active + 1} stopped by the ${a.blocked}`;
    if (j) return `Co-pilot: ${j.arm ? `arm ${j.arm.index + 1}, ${j.steps?.[0]?.name || "planning"}` : "planning"}`;
    return a.holding ? `Arm ${this.active + 1} is holding ${a.holding}` : `You control arm ${this.active + 1}`;
  }

  /** A direct control (slider, preset) wins until the tracked hand moves again. */
  manual() { if (this.free) { this.say("You control no arm. Pick one first."); return false; } this.takeOver(); this.touched++; this.setDemo(false); return true; }
  /** Let go of every arm. The co-pilot can then use all four. */
  release() {
    if (this.free) return; const a = this.arm; this.setDemo(false); this.world.halt(a); this.free = true; this.gesture = null; this.touched++; this.modes.chosen.add(a.index);
    if (this.auto.on) this.auto.giveBack(); else { if (["mirror", "assist"].includes(this.modes.mode)) this.modes.set("command"); if (!this.modes.estop && !this.modes.held && this.layout !== "single") this.copilot.goHome(a); }
    this.recorder.capture("arm_switch"); this.say("You control no arm. The co-pilot has all four.");
  }
  /** In autonomous mode, the first direct control gives you the selected arm. */
  takeOver(i = this.active) { if (this.auto.on && (this.auto.mine === null || i !== this.active)) this.auto.takeOver(i); }
  get handsOff() { return this.free || (this.auto.on && this.auto.mine === null); }
  setActive(i) {
    if (!(i >= 0 && i < 4)) return; if (this.auto.on) { const old = this.auto.mine; if (old !== null && old !== i) this.auto.giveBack(); this.auto.takeOver(i); } const old = this.arm; this.world.halt(old);
    this.free = false; this.active = i; const a = this.arm; a.resting = false; this.world.halt(a); this.gesture = null; this.touched++;
    if (this.layout === "single") this.setLayout("single"); this.recorder.capture("arm_switch"); this.say(`Arm ${i + 1} is yours`);
  }
  driveTo(p, axis = [0, -1, 0]) { if (this.free) return; this.takeOver(); this.setDemo(false); this.world.aim(this.active, p, { axis, weight: 1 }); }
  nudge(x, y, z, step = 0.004) { if (this.free) return void this.manual(); const t = this.arm.drivePose.tip; this.touched++; this.driveTo({ x: t[0] + x * step, y: t[1] + y * step, z: t[2] + z * step }); }
  setGrip(v) { this.arm.gripGoal = Math.min(settings.maxClamp / 100, Math.max(0, v)); }
  setClaw(v) { if (!this.manual()) return; this.gesture = null; this.setGrip(v); }
  setWrist(v) { if (this.manual()) this.arm.wristGoal = v; }
  setSection(i, v) {
    if (!this.manual()) return; const q = this.arm.goal.slice(), s = i >> 1, o = 2 * s + (1 - (i % 2)); q[i] = v; // the slider you hold wins, its partner gives way at the limit
    const room = Math.sqrt(Math.max(0, SECTION_MAX[s] ** 2 - v * v)); q[o] = Math.max(-room, Math.min(room, q[o])); this.arm.goal = q;
  }
  setGesture(g) {
    if (!this.manual()) return; this.gesture = this.gesture === g ? null : g;
    if (this.gesture === "open") this.setGrip(0); if (this.gesture === "fist") this.setGrip(1);
    this.say(this.gesture === "pinch" ? "Pinch and twist: the claw keeps its grip while it turns" : this.gesture ? `Claw ${g === "open" ? "open" : "closed"}` : "Gesture off");
  }
  preset(name) { const p = presetPose(name, this.arm); if (!p || !this.manual()) return; this.gesture = null; if (p.q) this.arm.goal = p.q; if (p.grip !== undefined) this.setGrip(p.grip); if (p.wrist !== undefined) this.arm.wristGoal = p.wrist; }
  nextFinish() { const l = Object.keys(FINISHES); change({ finish: l[(l.indexOf(settings.finish) + 1) % l.length] }); this.say(`Finish: ${settings.finish}`); }
  /** Light up one kind of part. Pass the same part again to turn it off. */
  showPart(id) { const p = PARTS.find((k) => k.id === id); if (!p || !this.view) return; const on = this.view.bay.show(id); if (on) change({ cables: true }); this.say(on ? `${p.name}: ${p.where}` : "Highlight off"); }
  get part() { return this.view?.bay.on || null; }
  /** Lay out a disassembled arm. The arms start on it at once, or wait for you with auto set to false. */
  startBuild(auto = true) {
    if (this.auto.on) this.auto.stop(); else this.copilot.stop("build mode"); this.setDemo(false); if (this.layout === "single") this.setLayout("bench");
    for (const a of this.world.arms) a.gripGoal = 0; new Build(this.world); this.auto = this.builder;
    if (auto) this.modes.set("autonomous"); this.say(auto ? "Building a new arm" : "Parts are laid out");
  }
  /** Put the parts away and bring the blocks back. */
  leaveBuild() { if (!this.world.build) return; const on = this.auto.on; if (on) this.auto.stop(); this.world.reset(); this.auto = this.stacker; if (on) { this.modes.mode = "command"; for (const a of this.modes.arms()) this.copilot.goHome(a); } this.say("Blocks are back"); }
  toggleBuild() { if (this.world.build) this.leaveBuild(); else this.startBuild(); }
  setDemo(on) { if (this.demo === on) return; if (on && this.auto.on) this.modes.set("command"); this.demo = on; if (on) { this.copilot.stop("demo"); this.clock = 0; } else for (const a of this.world.arms) { this.world.halt(a); if (!a.holding) a.gripGoal = 0; if (a !== this.arm || this.free) this.copilot.goHome(a); } }
  setLayout(l) {
    this.layout = l; this.world.solo = l === "single"; if (l === "single") { this.copilot.stop("single-arm view"); for (const a of this.world.arms) a.resting = false; }
    this.view?.setSolo(l === "single" ? this.active : null); this.onLayout?.(l);
  }
  setXray(on) { this.view?.setXray(on); }
  reset() { if (this.world.build) return this.startBuild(this.auto.on); const auto = this.auto.on; if (auto) this.auto.stop(); this.copilot.stop("reset"); this.modes.passing = null; this.world.reset(); if (auto) this.auto.start(); this.say("Blocks reset"); }
  command(c) {
    if (c?.cmd === "stop_all") { this.modes.stop(); return { id: c.id, status: "done" }; }
    if (c?.cmd === "hold") { this.modes.hold(); return { id: c.id, status: "done" }; }
    if (c?.cmd === "set_mode") return { id: c.id, status: this.modes.set(c.mode) ? "done" : "failed" };
    if (c?.cmd === "wave") { this.modes.join(); return { id: c.id, status: "queued" }; }
    if (c?.cmd === "set_copilot_arms") { if (Array.isArray(c.armIds)) this.modes.choose(c.armIds.map((n) => n - 1).filter((n) => n >= 0 && n < 4)); else if (c.count >= 0) this.modes.count(Math.min(4, c.count)); return { id: c.id, status: "done", armIds: this.modes.arms().map((a) => a.index + 1) }; }
    if (c?.cmd === "set_settings") { change(c.settings || {}); return { id: c.id, status: "done", settings: { ...settings } }; }
    if (this.modes.estop && c?.cmd !== "status") { this.say("E-stop is on. Pick a co-pilot mode to clear it."); return { id: c?.id, status: "failed", reason: "estop" }; }
    if (this.layout === "single" && ["stack", "place", "pass"].includes(c?.cmd)) this.setLayout("bench");
    if (["stack", "place", "pass"].includes(c?.cmd)) this.leaveBuild();
    if (this.auto.on && c?.cmd !== "status") this.modes.set("command");
    this.setDemo(false); this.modes.held = false; this.modes.wave = null; const r = this.copilot.command(c || {}); if (r.status === "failed" && r.reason) this.say(r.reason); return r;
  }
  phrase(text) {
    const p = parsePhrase(text); let reply;
    if (!p) reply = "I don't know that one. Try: open claw, stack three, bend left, arm two, mirror, stop.";
    else if (p.do === "stop") { this.command({ cmd: "stop_all" }); reply = "Stopped"; }
    else if (p.do === "stack") { const r = this.command({ cmd: "stack", count: p.count }); reply = r.status === "queued" ? `Stacking ${p.count}` : `Can't stack: ${r.reason === "estop" ? "E-stop is on" : r.reason}`; }
    else if (p.do === "layout") { this.setLayout(p.layout); reply = p.layout === "single" ? "One arm" : "Four arms"; }
    else if (p.do === "claw") { this.setClaw(p.value); reply = p.value ? "Claw closing" : "Claw opening"; }
    else if (p.do === "reset") { this.reset(); reply = "Blocks reset"; }
    else if (p.do === "build") { this.startBuild(); reply = "Building a new arm"; }
    else if (p.do === "home") { this.preset("home"); reply = "Straightening"; }
    else if (p.do === "nudge") { this.nudge(p.x, 0, p.z, 0.02); reply = "Moving"; }
    else if (p.do === "mode") { this.modes.set(p.mode); reply = `Mode ${p.mode}`; }
    else if (p.do === "none") { this.release(); reply = "You control no arm"; }
    else { this.setActive(p.arm); reply = `Arm ${p.arm + 1} is yours`; }
    this.heard.push(["You", text], ["Simulator", reply]); this.heard = this.heard.slice(-12); this.say(reply); this.onHeard?.();
    if (settings.readAloud && window.speechSynthesis) speechSynthesis.speak(new SpeechSynthesisUtterance(reply));
    return reply;
  }
  sample() {
    const a = this.arm, g = clawAngles(a.grip), s = this.copilot.state(), h = this.hand || {};
    return { handedness: h.side || settings.hand, joints: h.joints || null, gripSpreadMm: h.spread ?? null, activeArmId: this.free ? null : this.active + 1, gripNormalized: a.grip, clawProximalDeg: g.proximal, clawDistalDeg: g.distal, motionScale: settings.motionScale, heldObjectId: a.holding, stage: this.modes.estop ? "estop" : this.modes.mode, motorDeg: motorAngles(a.drive).map((t) => +t.toFixed(1)), tendonTensionN: a.tension.map((t) => +t.toFixed(2)), arms: this.world.arms.map((b) => ({ ...poseCommand(b.q, b.index + 1), arm: b.index + 1, tip: b.pose.tip, wrist: b.wrist, grip: b.grip, holding: b.holding })), objects: s.objects };
  }
  toggleRecord() { const on = this.recorder.toggle(); this.say(on ? "Recording" : this.recorder.status); }
  export(kind) { const f = this.recorder.frames; if (!f.length) return this.say("Nothing recorded yet"); download(`arm-v3-telemetry-${stamp()}.${kind}`, kind === "csv" ? toCsv(f) : toJsonl(f), kind === "csv" ? "text/csv" : "application/x-ndjson"); this.say(`Saved ${f.length} frames`); }
  resetTuning() { resetTuning(); this.say("Tuning reset"); }
  json() { const t = Object.fromEntries(tendons(this.arm.q).map((k) => [k.id, Math.round(k.mm * 10) / 10])); return JSON.stringify({ ...poseCommand(this.arm.q, 1), tendons_mm: t, motor_deg: motorAngles(this.arm.drive).map((v) => Math.round(v)), tension_n: this.arm.tension.map((v) => +v.toFixed(1)) }, null, 1); }

  /** How the tendons and motors are doing: the hardest pull, how near its motor is to stalling, and how far each spool has turned. */
  load() { const a = this.arm, t = a.tension, i = t.indexOf(Math.max(...t)), turns = motorAngles(a.drive); return { id: TENDON.list[i][0], pull: t[i], share: Math.max(...t.map((v, k) => v / BODY.stall[TENDON.list[k][2]])), turn: turns[i], turns, slack: a.slack }; }

  /** One fixed simulation step. */
  step(dt) {
    this.clock += dt;
    if (this.demo) for (const a of this.world.arms) { if (this.layout === "single" && a !== this.arm) continue; a.resting = false; const p = demoPose(a, this.clock); a.goal = p.q; a.gripGoal = a.holding ? a.gripGoal : p.grip; a.wristGoal = p.wrist; }
    else if (this.auto.on) { if (!this.modes.held) this.auto.update(dt); else for (const a of this.world.arms) if (a.index !== this.auto.mine) this.world.halt(a); }
    else if (this.layout !== "single") { this.modes.update(dt); this.copilot.update(dt); }
    this.world.step(dt);
    const max = settings.maxClamp / 100; if (!this.free && this.arm.gripGoal > max) this.arm.gripGoal = max;
  }
  /** Once per drawn frame. */
  after(dt) {
    let joint = 0, claw = 0;
    this.world.arms.forEach((a, i) => { const l = this.last[i], v = Math.hypot(...a.q.map((q, k) => q - l[k])); if (dt > 0) { joint = Math.max(joint, v / dt); claw = Math.max(claw, Math.abs(a.grip - l[4]) / dt); } this.last[i] = [...a.q, a.grip]; });
    this.sound.update(joint, claw);
    const ev = this.world.events; if (this.world.time < this.seen) this.seen = 0;
    for (const e of ev) if (e.t > this.seen) { this.sound.click(e.type === "lock" ? 1180 : e.type === "grab" ? 760 : 420); if (e.arm === this.active) this.recorder.capture(e.type); }
    this.seen = this.world.time; this.recorder.capture(); if (!this.free) this.bridge?.update(this.arm, dt);
  }
}
