import * as THREE from "three";
import { DEG } from "./config.js";
import { RelativeDrive, gripFromSpread, isPointing, spreadMm } from "./hand.js";

const PANEL = { w: 0.36, h: 0.27, px: 768, py: 576 };
const KEY = "arm-v3-webxr-settings";
export const settings = { open: 50, closed: 20, scale: 3, height: 0.8, hand: "right", ...JSON.parse(safe(() => localStorage.getItem(KEY)) || "{}") };
function safe(f) { try { return f(); } catch { return null; } }
export const saveSettings = () => safe(() => localStorage.setItem(KEY, JSON.stringify(settings)));

/** A floating menu drawn on a canvas. Buttons are pressed with a ray and pinch, a trigger, or a fingertip. */
class Panel {
  constructor(actions) {
    this.canvas = document.createElement("canvas"); this.canvas.width = PANEL.px; this.canvas.height = PANEL.py;
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(PANEL.w, PANEL.h), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true }));
    this.buttons = actions; this.hover = null; this.status = ""; this.last = ""; this.pressed = 0;
    const cols = 4, m = 20, gw = (PANEL.px - m * (cols + 1)) / cols, gh = 104, top = 120;
    let c = 0, r = 0;
    for (const b of actions) { const span = b.span || 1; if (c + span > cols) { c = 0; r++; } b.rect = [m + c * (gw + m), top + r * (gh + 14), gw * span + m * (span - 1), gh]; c += span; }
  }
  draw(force) {
    const key = JSON.stringify([this.status, this.hover?.id, this.buttons.map((b) => [b.label(), b.on?.()])]); if (key === this.last && !force) return; this.last = key;
    const g = this.canvas.getContext("2d"); g.clearRect(0, 0, PANEL.px, PANEL.py);
    g.fillStyle = "rgba(22,26,32,0.94)"; g.beginPath(); g.roundRect(0, 0, PANEL.px, PANEL.py, 34); g.fill();
    g.fillStyle = "#eef1f4"; g.font = "600 38px system-ui"; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText("Arm v3", 28, 44);
    g.fillStyle = "#aab4c0"; g.font = "28px system-ui"; g.fillText(this.status, 28, 88, PANEL.px - 56);
    g.textAlign = "center";
    for (const b of this.buttons) {
      const [x, y, w, h] = b.rect, on = b.on?.(), hot = this.hover === b;
      g.fillStyle = b.danger ? (hot ? "#e4483d" : "#b5302a") : on ? "#1f8f9f" : hot ? "#4a5563" : "#323a45";
      g.beginPath(); g.roundRect(x, y, w, h, 18); g.fill(); g.fillStyle = "#fff"; g.font = "600 30px system-ui"; g.fillText(b.label(), x + w / 2, y + h / 2, w - 14);
    }
    this.tex.needsUpdate = true;
  }
  at(uv) { const x = uv.x * PANEL.px, y = (1 - uv.y) * PANEL.py; return this.buttons.find((b) => x >= b.rect[0] && x <= b.rect[0] + b.rect[2] && y >= b.rect[1] && y <= b.rect[1] + b.rect[3]) || null; }
  press(b) { const t = performance.now(); if (!b || t - this.pressed < 350) return false; this.pressed = t; b.run(); this.draw(true); return true; }
}

export class XRControl {
  constructor({ renderer, scene, camera, bench, world, app }) {
    Object.assign(this, { renderer, scene, camera, bench, world, app });
    this.drive = new RelativeDrive(); this.ray = new THREE.Raycaster(); this.point = null; this.pokeArmed = [true, true];
    this.panel = new Panel([
      ...[0, 1, 2, 3].map((i) => ({ id: `a${i}`, label: () => `Arm ${i + 1}`, on: () => app.active === i, run: () => app.setActive(i) })),
      { id: "s3", span: 2, label: () => "Stack 3 blocks", run: () => app.command({ cmd: "stack", count: 3 }) },
      { id: "reset", label: () => "Reset", run: () => app.reset() },
      { id: "stop", label: () => "Stop all", danger: true, run: () => app.command({ cmd: "stop_all" }) },
      { id: "cal-open", label: () => "Set open", run: () => this.calibrate("open") },
      { id: "cal-closed", label: () => "Set closed", run: () => this.calibrate("closed") },
      { id: "size", label: () => `Size ${settings.scale}x`, run: () => { settings.scale = settings.scale >= 4 ? 1 : settings.scale + 1; saveSettings(); this.place(); } },
      { id: "hand", label: () => (settings.hand === "right" ? "Right hand" : "Left hand"), run: () => { settings.hand = settings.hand === "right" ? "left" : "right"; saveSettings(); this.drive.drop(); } },
      { id: "height", span: 2, label: () => "Set table height", run: () => this.recalibrate() },
      { id: "tube", label: () => "Arm tube", on: () => bench.showTube, run: () => { bench.showTube = !bench.showTube; } },
      { id: "exit", label: () => "Exit VR", run: () => renderer.xr.getSession()?.end() },
    ]);
    this.panel.mesh.visible = false; scene.add(this.panel.mesh);
    const beam = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]);
    this.inputs = [0, 1].map((i) => {
      const ctrl = renderer.xr.getController(i), hand = renderer.xr.getHand(i), grip = renderer.xr.getControllerGrip(i);
      const line = new THREE.Line(beam, new THREE.LineBasicMaterial({ color: 0x35b8c9 })); line.visible = false; ctrl.add(line);
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.07, 4, 12), new THREE.MeshStandardMaterial({ color: 0x9aa5b1, roughness: 0.6 })); body.rotation.x = Math.PI / 2; body.visible = false; grip.add(body);
      const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: 0xc9d1da, roughness: 0.7 }), 25); dots.visible = false; dots.frustumCulled = false; scene.add(dots);
      scene.add(ctrl, hand, grip);
      const input = { i, ctrl, hand, grip, line, body, dots, source: null, hot: null };
      ctrl.addEventListener("connected", (e) => { input.source = e.data; });
      ctrl.addEventListener("disconnected", () => { input.source = null; this.drive.drop(); });
      ctrl.addEventListener("selectstart", () => { if (input.hot) this.panel.press(input.hot); });
      return input;
    });
    this.tmp = { v: new THREE.Vector3(), q: new THREE.Quaternion(), m: new THREE.Matrix4(), e: new THREE.Euler() };
  }

  async start(mode) {
    const session = await navigator.xr.requestSession(mode, { requiredFeatures: ["local-floor"], optionalFeatures: ["hand-tracking"] });
    this.renderer.xr.setReferenceSpaceType("local-floor");
    this.mode = mode; this.placed = false; this.drive.drop(); this.buttonsDown = {};
    session.addEventListener("end", () => { this.panel.mesh.visible = false; this.inputs.forEach((n) => { n.dots.visible = n.body.visible = n.line.visible = false; n.source = null; n.hot = null; }); this.app.onSessionEnd(); });
    session.addEventListener("visibilitychange", () => this.drive.drop());
    await this.renderer.xr.setSession(session);
    this.renderer.xr.setFoveation(1);
    this.app.onSessionStart(mode);
  }
  /** Put the bench in front of the person at the saved height, and the menu beside it, facing them. */
  place() {
    const head = this.head(), f = new THREE.Vector3(0, 0, -1).applyQuaternion(head.q).setY(0); if (f.lengthSq() < 1e-6) f.set(0, 0, -1); f.normalize();
    const s = settings.scale, away = 0.24 * s * 0.55 + 0.32;
    this.bench.group.scale.setScalar(s);
    this.bench.group.position.set(head.p.x + f.x * away, settings.height, head.p.z + f.z * away);
    this.bench.group.rotation.y = Math.atan2(-f.x, -f.z);
    const side = new THREE.Vector3(-f.z, 0, f.x).multiplyScalar(settings.hand === "right" ? -1 : 1); // on the free-hand side
    this.panel.mesh.position.set(head.p.x + f.x * 0.42 + side.x * 0.5, Math.max(0.7, head.p.y - 0.22), head.p.z + f.z * 0.42 + side.z * 0.5);
    this.panel.mesh.visible = true; this.drive.drop();
  }
  head() { const c = this.renderer.xr.getCamera(); return { p: new THREE.Vector3().setFromMatrixPosition(c.matrixWorld), q: new THREE.Quaternion().setFromRotationMatrix(c.matrixWorld) }; }
  recalibrate() { settings.height = Math.min(1.2, Math.max(0.45, this.head().p.y - 0.55)); saveSettings(); this.place(); }
  calibrate(which) {
    if (this.spread == null) { this.app.say("Show your hand to calibrate"); return; }
    settings[which] = Math.round(this.spread); if (settings.open - settings.closed < 8) settings[which === "open" ? "closed" : "open"] = which === "open" ? settings.open - 8 : settings.closed + 8;
    saveSettings(); this.app.say(`${which === "open" ? "Open" : "Closed"} hand set`);
  }
  joints(input) {
    const j = input.hand.joints; if (!j || !input.source?.hand) return null;
    const out = {}; let n = 0;
    for (const k in j) if (j[k].visible) { out[k] = j[k].position; n++; }
    return n >= 20 ? out : null;
  }

  frame(dt) {
    if (!this.renderer.xr.isPresenting) return;
    const head = this.head();
    if (!this.placed) { if (head.p.y < 0.2) return; this.placed = true; this.place(); }
    // The menu stays where it is unless the person walks or turns well away from it, then it follows.
    const pm = this.panel.mesh, to = pm.position.clone().sub(head.p), look = new THREE.Vector3(0, 0, -1).applyQuaternion(head.q);
    if (to.length() > 1.1 || look.angleTo(to) > 1.9) {
      const f = look.setY(0).normalize(), side = new THREE.Vector3(-f.z, 0, f.x).multiplyScalar(settings.hand === "right" ? -1 : 1);
      pm.position.lerp(new THREE.Vector3(head.p.x + f.x * 0.42 + side.x * 0.5, Math.max(0.7, head.p.y - 0.22), head.p.z + f.z * 0.42 + side.z * 0.5), 1 - Math.exp(-dt * 5));
    }
    pm.lookAt(head.p); pm.updateMatrixWorld();

    this.panel.hover = null; let driving = false;
    for (const n of this.inputs) {
      const j = this.joints(n), isHand = !!n.source?.hand, tracked = isHand ? !!j : !!n.source && n.ctrl.visible;
      n.body.visible = tracked && !isHand; n.dots.visible = !!j;
      if (j) { let i = 0; for (const k in j) { if (i >= 25) break; const r = n.hand.joints[k].jointRadius || 0.008; n.dots.setMatrixAt(i++, this.tmp.m.makeScale(r, r, r).setPosition(j[k])); } n.dots.count = i; n.dots.instanceMatrix.needsUpdate = true; }
      n.hot = tracked ? this.aimPanel(n, j) : null; if (n.hot) this.panel.hover = n.hot;
      n.line.visible = !!n.hot;
      if (tracked && n.source.handedness === settings.hand) driving = this.driveArm(n, j, dt) || driving;
    }
    if (!driving) this.drive.drop();
    this.panel.status = this.app.status(); this.panel.draw();
  }

  aimPanel(n, j) {
    const { v, q } = this.tmp;
    if (j?.["index-finger-tip"]) { // fingertip press
      const p = this.panel.mesh.worldToLocal(v.copy(j["index-finger-tip"])), inside = Math.abs(p.x) < PANEL.w / 2 && Math.abs(p.y) < PANEL.h / 2;
      if (inside && p.z < 0.05 && p.z > -0.04) {
        const b = this.panel.at({ x: p.x / PANEL.w + 0.5, y: p.y / PANEL.h + 0.5 });
        if (p.z < 0.006 && this.pokeArmed[n.i]) { this.pokeArmed[n.i] = false; this.panel.press(b); }
        if (p.z > 0.018) this.pokeArmed[n.i] = true;
        n.poking = true; return b;
      }
      this.pokeArmed[n.i] = true;
    }
    n.poking = false;
    n.ctrl.getWorldPosition(v); n.ctrl.getWorldQuaternion(q);
    this.ray.set(v, new THREE.Vector3(0, 0, -1).applyQuaternion(q)); this.ray.far = 2;
    const hit = this.ray.intersectObject(this.panel.mesh)[0]; return hit ? this.panel.at(hit.uv) : null;
  }

  driveArm(n, j, dt) {
    const arm = this.world.arms[this.app.active], hold = n.hot || n.poking;
    if (j) this.spread = spreadMm(j);
    if (j && isPointing(j)) { this.pointAtArm(j, dt); return false; }
    this.point = null;
    if (hold) return false;
    const { v, q, e } = this.tmp; let p, pad = null;
    if (j) { p = v.copy(j.wrist); q.copy(n.hand.joints.wrist.quaternion); }
    else {
      pad = n.source.gamepad; const b = pad?.buttons || [];
      if (b[4]?.pressed && !this.buttonsDown.next) this.app.setActive((this.app.active + 1) % 4); this.buttonsDown.next = !!b[4]?.pressed;
      arm.gripGoal = b[0]?.value || 0;
      if (!b[1]?.pressed) return false; // hold the side button to move the claw
      p = v.setFromMatrixPosition(n.grip.matrixWorld); q.setFromRotationMatrix(n.grip.matrixWorld);
    }
    const yaw = e.setFromQuaternion(q, "YXZ").y / DEG, local = this.bench.group.worldToLocal(p.clone()), tip = arm.pose.tip;
    const o = this.drive.update(local, yaw, { x: tip[0], y: tip[1], z: tip[2] }, arm.wrist, `${n.i}:${this.app.active}:${settings.scale}`, dt);
    this.app.driveTo(o); arm.wristGoal = o.wrist;
    if (j) arm.gripGoal = gripFromSpread(this.spread, settings);
    return true;
  }
  pointAtArm(j, dt) {
    const a = j["index-finger-phalanx-proximal"], b = j["index-finger-tip"]; if (!a) return;
    const o = this.bench.group.worldToLocal(b.clone()), d = o.clone().sub(this.bench.group.worldToLocal(a.clone())).normalize();
    let best = -1, near = 0.05;
    this.world.arms.forEach((arm) => { // distance from the pointing ray to the middle of each arm
      const c = new THREE.Vector3(arm.base.x, arm.base.y + 0.06, arm.base.z).sub(o), t = c.dot(d); if (t < 0) return;
      const m = c.sub(d.clone().multiplyScalar(t)).length(); if (m < near) { near = m; best = arm.index; }
    });
    if (best < 0 || best === this.app.active) { this.point = null; return; }
    if (this.point?.arm !== best) this.point = { arm: best, t: 0 };
    if ((this.point.t += dt) > 0.5) { this.app.setActive(best); this.point = null; }
  }
}
