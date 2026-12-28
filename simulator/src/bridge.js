// Optional link to a real arm. It only opens when the person presses Connect, and it never homes the arm or clears a stop by itself.
import { sections } from "./kinematics.js";
const r1 = (v) => Math.round(v * 10) / 10;
export class Bridge {
  constructor(onState, onMessage) { this.onState = onState; this.onMessage = onMessage; this.stream = false; this.last = {}; this.t = 0; this.id = 1; }
  get open() { return this.ws?.readyState === 1; }
  toggle(url) {
    if (this.ws && this.ws.readyState < 2) { this.ws.close(); return; }
    if (!/^wss?:\/\//i.test(url.trim())) { this.onState("Type the robot's address first. On this site it must start with wss://"); return; }
    let ws; try { ws = new WebSocket(url.trim()); } catch { this.onState("That address could not be opened. On this site it must start with wss://"); return; }
    this.ws = ws; this.last = {}; this.onState("Connecting…");
    ws.onopen = () => this.onState("Connected. Nothing was homed or cleared."); ws.onmessage = (e) => this.onMessage(String(e.data).slice(0, 600));
    ws.onclose = () => { this.onState("Disconnected"); }; ws.onerror = () => this.onState("Connection error");
  }
  send(m) { if (!this.open) { this.onState("Connect first"); return false; } this.ws.send(JSON.stringify({ id: this.id++, ...m })); return true; }
  /** Sends only what changed, at most ten times a second, and a ping each second for the robot's watchdog. */
  update(arm, dt) {
    if (!this.stream || !this.open) return; this.t += dt; if (this.t < 0.1) return; this.beat = (this.beat || 0) + this.t; this.t = 0;
    for (const m of messages(arm)) { const k = JSON.stringify(m); if (this.last[m.cmd] !== k) { this.last[m.cmd] = k; this.send(m); } }
    if (this.beat > 1) { this.beat = 0; this.send({ cmd: "ping" }); }
  }
}
/** Sends where the servos aim, not where the springs let the simulated arm hang. */
export function messages(arm) {
  const [lo, up] = sections(arm.drive), mode = arm.grip > 0.02 || arm.gripGoal > 0.02 ? "clasp" : "rotate", s = (v) => ({ bend: r1(v.bend), dir: r1(v.dir) });
  return [{ cmd: "set_pose", lower: s(lo), upper: s(up) }, { cmd: "set_mode", mode }, mode === "rotate" ? { cmd: "rotate", deg: r1(arm.wrist), relative: false } : { cmd: "clasp", pct: Math.round(arm.grip * 100) }];
}
