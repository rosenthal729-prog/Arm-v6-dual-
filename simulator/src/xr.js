import * as THREE from "three";
import { BENCH, DEG } from "./config.js";
import { RelativeDrive, gripFromSpread, isPointing, spreadMm } from "./hand.js";
import { settings, change, DEFAULTS } from "./settings.js";
import { Panel, SIZE } from "./panel.js";

const V3 = THREE.Vector3, dead = (v) => (Math.abs(v || 0) < 0.16 ? 0 : v);
export class XRControl {
  constructor({ renderer, scene, bench, world, app, listener, toggleBridge }) {
    Object.assign(this, { renderer, scene, bench, world, app, listener });
    this.drive = new RelativeDrive(); this.ray = new THREE.Raycaster(); this.point = null; this.pokeArmed = [true, true]; this.touched = 0; this.down = {};
    this.panel = new Panel(app, {
      calibrate: (w) => this.calibrate(w), recalibrate: () => this.recalibrate(), setHeight: () => this.setHeight(), defaultHeight: () => { change({ height: DEFAULTS.height }); this.setHeight(); },
      resetFloor: () => this.drive.drop(), nextSize: () => { change({ scale: settings.scale >= 4 ? 1 : settings.scale + 1 }); this.place(); }, swapHand: () => { change({ hand: settings.hand === "right" ? "left" : "right" }); this.drive.drop(); },
      canTalk: () => listener.supported, listening: () => !!listener.r, talk: () => (listener.r ? listener.stop() : listener.start()), bridge: toggleBridge, exit: () => renderer.xr.getSession()?.end(),
    });
    scene.add(this.panel.mesh);
    // Pinch or trigger on this bar at the front of the table and move up or down to set its height.
    this.bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.006, 0.07, 4, 12), new THREE.MeshStandardMaterial({ color: 0x8f99a5, roughness: 0.4 })); this.bar.rotation.z = Math.PI / 2; this.bar.position.set(0, 0.004, BENCH.half + 0.02); this.bar.visible = false; bench.group.add(this.bar);
    const beam = new THREE.BufferGeometry().setFromPoints([new V3(), new V3(0, 0, -1)]);
    this.inputs = [0, 1].map((i) => {
      const ctrl = renderer.xr.getController(i), hand = renderer.xr.getHand(i), grip = renderer.xr.getControllerGrip(i);
      const line = new THREE.Line(beam, new THREE.LineBasicMaterial({ color: 0x35b8c9 })); line.visible = false; ctrl.add(line);
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.07, 4, 12), new THREE.MeshStandardMaterial({ color: 0x9aa5b1, roughness: 0.6 })); body.rotation.x = Math.PI / 2; body.visible = false; grip.add(body);
      const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: 0xc9d1da, roughness: 0.7 }), 25); dots.visible = false; dots.frustumCulled = false; scene.add(dots);
      scene.add(ctrl, hand, grip);
      const n = { i, ctrl, hand, grip, line, body, dots, source: null, hot: null, uv: null };
      ctrl.addEventListener("connected", (e) => { n.source = e.data; }); ctrl.addEventListener("disconnected", () => { n.source = null; this.release(n); this.drive.drop(); });
      ctrl.addEventListener("selectstart", () => this.select(n)); ctrl.addEventListener("selectend", () => this.release(n));
      return n;
    });
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new V3();
  }
  select(n) {
    this.app.sound.unlock(); n.held = true;
    if (n.hot) { if (n.hot.slider) n.slide = n.hot; else this.panel.press(n.hot); return; }
    if (n.onPanel) return;
    const at = this.pinchPoint(n), bar = this.bar.getWorldPosition(new V3());
    if (at.distanceTo(bar) < 0.075) { n.table = { y: at.y, h: settings.height }; return; }
    if (n.source && !n.source.hand) { // a controller ray on another arm takes that arm
      this.aimRay(n); const hit = this.ray.intersectObject(this.bench.group, true).find((h) => h.object.visible); const a = hit?.object.userData.arm;
      if (a !== undefined && (this.app.free || a !== this.app.active)) { n.eaten = true; this.app.setActive(a); return; }
      if (a === undefined && this.world.build?.mine?.() && !this.app.arm.holding) { const c = this.bench.build.pick(this.ray); if (c >= 0) { n.eaten = true; this.app.pickSquare(c); return; } } // your move in a game
    }
    if (n.source?.hand && n.source.handedness !== settings.hand && this.listener.supported) { n.talk = true; this.listener.start(); }
  }
  release(n) { n.held = n.eaten = false; n.slide = null; if (n.table) { n.table = null; this.drive.drop(); } if (n.talk) { n.talk = false; this.listener.stop(); } }
  pinchPoint(n) { const j = this.joints(n); return j?.["index-finger-tip"] ? j["index-finger-tip"].clone() : n.grip.visible ? n.grip.getWorldPosition(new V3()) : n.ctrl.getWorldPosition(new V3()); }

  async start(mode) {
    const session = await navigator.xr.requestSession(mode, { requiredFeatures: ["local-floor"], optionalFeatures: ["hand-tracking"] });
    this.renderer.xr.setReferenceSpaceType("local-floor");
    this.placed = false; this.drive.drop(); this.down = {}; this.app.sound.unlock();
    session.addEventListener("end", () => { this.panel.mesh.visible = this.bar.visible = false; this.app.hand = null; this.inputs.forEach((n) => { this.release(n); n.dots.visible = n.body.visible = n.line.visible = false; n.source = null; n.hot = null; }); this.app.onSessionEnd(); });
    session.addEventListener("visibilitychange", () => this.drive.drop());
    await this.renderer.xr.setSession(session); this.renderer.xr.setFoveation(1); this.app.onSessionStart(mode);
  }
  head() { const c = this.renderer.xr.getCamera(); return { p: new V3().setFromMatrixPosition(c.matrixWorld), q: new THREE.Quaternion().setFromRotationMatrix(c.matrixWorld) }; }
  forward(q) { const f = new V3(0, 0, -1).applyQuaternion(q).setY(0); if (f.lengthSq() < 1e-6) f.set(0, 0, -1); return f.normalize(); }
  menuSpot(p, f) { const s = settings.hand === "right" ? -1 : 1; return new V3(p.x + f.x * 0.42 - f.z * s * 0.5, Math.max(0.7, p.y - 0.2), p.z + f.z * 0.42 + f.x * s * 0.5); } // on the free-hand side
  /** Put the bench in front of the person at the saved height, and the menu beside it. */
  place() {
    const { p, q } = this.head(), f = this.forward(q), s = settings.scale, away = BENCH.radius * s * 0.55 + 0.32, g = this.bench.group;
    g.scale.setScalar(s); g.position.set(p.x + f.x * away, settings.height, p.z + f.z * away); g.rotation.y = Math.atan2(-f.x, -f.z);
    this.panel.mesh.position.copy(this.menuSpot(p, f)); this.panel.mesh.visible = this.bar.visible = true; this.drive.drop();
  }
  setHeight() { if (this.renderer.xr.isPresenting) { this.bench.group.position.y = settings.height; this.drive.drop(); } }
  recalibrate() { if (this.renderer.xr.isPresenting) change({ height: this.head().p.y - 0.55 }); else change({ height: DEFAULTS.height }); if (this.placed && this.renderer.xr.isPresenting) this.place(); }
  calibrate(which) {
    if (this.spread == null || !this.renderer.xr.isPresenting) { this.app.say("Show your hand in the headset to do this"); return; }
    const v = Math.round(this.spread); change(which === "open" ? { open: v, closed: Math.min(settings.closed, v - 8) } : { closed: v, open: Math.max(settings.open, v + 8) });
    this.app.recorder.capture(`calibrate_${which}`); this.app.say(`${which === "open" ? "Open" : "Closed"} hand set to ${settings[which]} mm`);
  }
  joints(n) { const j = n.hand.joints; if (!j || !n.source?.hand) return null; const out = {}; let c = 0; for (const k in j) if (j[k].visible) { out[k] = j[k].position; c++; } return c >= 20 ? out : null; }

  frame(dt) {
    if (!this.renderer.xr.isPresenting) return;
    const { p, q } = this.head();
    if (!this.placed) { if (p.y < 0.2) return; this.placed = true; this.place(); }
    const pm = this.panel.mesh, to = pm.position.clone().sub(p);
    if (settings.follow && (to.length() > 1.1 || new V3(0, 0, -1).applyQuaternion(q).angleTo(to) > 1.9)) pm.position.lerp(this.menuSpot(p, this.forward(q)), 1 - Math.exp(-dt * 5));
    pm.lookAt(p); pm.updateMatrixWorld();

    this.panel.hover = null; let driving = false; const dragging = this.inputs.some((n) => n.table);
    for (const n of this.inputs) {
      const j = this.joints(n), isHand = !!n.source?.hand, tracked = isHand ? !!j : !!n.source && n.ctrl.visible;
      n.body.visible = tracked && !isHand; n.dots.visible = !!j;
      if (j) { let i = 0; for (const k in j) { if (i >= 25) break; const r = n.hand.joints[k].jointRadius || 0.008; n.dots.setMatrixAt(i++, this.m.makeScale(r, r, r).setPosition(j[k])); } n.dots.count = i; n.dots.instanceMatrix.needsUpdate = true; }
      n.hot = null; n.uv = null; n.onPanel = false; if (tracked) this.aimPanel(n, j); if (n.hot) this.panel.hover = n.hot;
      if (n.slide && n.uv) this.panel.slide(n.slide, n.uv);
      n.line.visible = n.onPanel && !n.poking;
      if (n.table) { change({ height: n.table.h + this.pinchPoint(n).y - n.table.y }); this.bench.group.position.y = settings.height; }
      if (!tracked || !n.source) continue;
      const lead = n.source.handedness === settings.hand; if (n.source.gamepad && !isHand) this.sticks(n, lead, dt);
      if (lead && !dragging) driving = this.driveArm(n, j, dt) || driving;
    }
    if (!driving) this.drive.drop();
    this.bar.material.color.setHex(dragging ? 0x35b8c9 : 0x8f99a5); this.panel.status = this.app.status(); this.panel.draw();
  }

  aimRay(n) { this.ray.set(n.ctrl.getWorldPosition(new V3()), new V3(0, 0, -1).applyQuaternion(n.ctrl.getWorldQuaternion(this.q))); this.ray.far = 3; }
  aimPanel(n, j) {
    const p = j?.["index-finger-tip"] && this.panel.mesh.worldToLocal(this.v.copy(j["index-finger-tip"])); n.poking = false;
    if (p && Math.abs(p.x) < SIZE.w / 2 && Math.abs(p.y) < SIZE.h / 2 && p.z < 0.05 && p.z > -0.04) { // fingertip
      const uv = { x: p.x / SIZE.w + 0.5, y: p.y / SIZE.h + 0.5 };
      if (this.panel.covers(uv)) {
        n.poking = n.onPanel = true; n.uv = uv; n.hot = this.panel.at(uv);
        if (p.z < 0.006) { if (n.hot?.slider && (this.pokeArmed[n.i] || n.poke === n.hot)) { n.poke = n.hot; this.panel.slide(n.hot, uv); } else if (this.pokeArmed[n.i]) this.panel.press(n.hot); this.pokeArmed[n.i] = false; }
        if (p.z > 0.018) { this.pokeArmed[n.i] = true; n.poke = null; }
        return;
      }
    }
    this.pokeArmed[n.i] = true; n.poke = null; this.aimRay(n); const hit = this.ray.intersectObject(this.panel.mesh)[0];
    if (hit && this.panel.covers(hit.uv)) { n.onPanel = true; n.uv = hit.uv; n.hot = this.panel.at(hit.uv); }
  }
  sticks(n, lead, dt) {
    const pad = n.source.gamepad, b = pad.buttons, side = n.source.handedness, once = (k, v, f) => { if (v && !this.down[k]) f(); this.down[k] = v; };
    const x = dead(pad.axes[pad.axes.length >= 4 ? 2 : 0]), y = dead(pad.axes[pad.axes.length >= 4 ? 3 : 1]), squeeze = b[1]?.pressed, a = this.app, arm = a.arm;
    if (side === "left" && this.listener.supported) { once("talk", !!b[4]?.pressed, () => { n.ptt = true; this.listener.start(); }); if (n.ptt && !b[4]?.pressed) { n.ptt = false; this.listener.stop(); } }
    else once(`next-${side}`, !!b[4]?.pressed, () => a.setActive((a.active + 1) % 4));
    if ((!x && !y) || a.free) return; a.setDemo(false);
    if (lead && squeeze) { const d = -x * 120 * dt; arm.wristGoal += d; if (this.drive.anchor) this.drive.anchor.wrist += d; return; }
    const r = this.bench.group.rotation.y, v = 0.06 * dt, t = this.cursor && this.cursorArm === a.active && this.cursorTime > a.clock - 0.2 ? this.cursor : { x: arm.drivePose.tip[0], y: arm.drivePose.tip[1], z: arm.drivePose.tip[2] };
    if (lead) { t.x += (x * Math.cos(r) - y * Math.sin(r)) * v; t.z += (x * Math.sin(r) + y * Math.cos(r)) * v; } else t.y = Math.max(0.0015, t.y - y * v);
    this.cursor = t; this.cursorArm = a.active; this.cursorTime = a.clock; a.driveTo(t); this.drive.drop();
  }

  driveArm(n, j, dt) {
    const a = this.app, arm = a.arm; if (j) { this.spread = spreadMm(j); a.hand = { side: n.source.handedness, spread: this.spread, joints: Object.fromEntries(Object.entries(j).map(([k, p]) => { const q = n.hand.joints[k].quaternion; return [k, { x: p.x, y: p.y, z: p.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w }]; })) }; }
    if (j && isPointing(j)) { this.pointAtArm(j, dt); return false; }
    this.point = null; if (n.onPanel || n.poking || a.handsOff) return false; // point at an arm to take it from autonomous mode
    let p; const q = this.q, first = !this.drive.anchor;
    if (j) { p = j.wrist.clone(); q.copy(n.hand.joints.wrist.quaternion); }
    else {
      const b = n.source.gamepad?.buttons || [], grip = n.eaten ? 0 : b[0]?.value || 0;
      if (grip > 0.02 || this.wasGrip) { a.setGrip(grip); if (grip > 0.02) a.gesture = null; } this.wasGrip = grip > 0.02;
      if (!b[1]?.pressed) return false; // hold the side button to move the claw with the controller
      p = new V3().setFromMatrixPosition(n.grip.matrixWorld); q.setFromRotationMatrix(n.grip.matrixWorld);
    }
    // After a preset, slider or demo, wait for the hand to move before it takes over again.
    if (a.touched !== this.touched) { this.touched = a.touched; this.wait = p.clone(); this.waitSpread = this.spread; }
    if (a.demo && !this.wait) this.wait = p.clone();
    if (this.wait) { if (p.distanceTo(this.wait) < 0.05 && !(j && a.gesture === null && Math.abs(this.spread - this.waitSpread) > 14)) return false; this.wait = null; a.setDemo(false); }
    const yaw = this.e.setFromQuaternion(q, "YXZ").y / DEG, local = this.bench.group.worldToLocal(p.clone()), tip = arm.drivePose.tip;
    const o = this.drive.update(local, yaw, { x: tip[0], y: tip[1], z: tip[2] }, arm.wrist, `${n.i}:${a.active}:${settings.scale}:${settings.motionScale}:${settings.tilt}`, dt, settings.motionScale, 40 * Math.exp(-settings.damping * 2));
    if (first || !this.q0) this.q0 = q.clone();
    let axis = [0, -1, 0];
    if (settings.tilt) { const g = this.bench.group.quaternion, d = q.clone().multiply(this.q0.clone().invert()), v = new V3(0, -1, 0).applyQuaternion(g.clone().invert().multiply(d).multiply(g)); if (v.y > -0.3) { v.y = 0; v.normalize().multiplyScalar(0.954); v.y = -0.3; } axis = [v.x, v.y, v.z]; }
    a.driveTo(o, axis); arm.wristGoal = o.wrist;
    if (j) {
      if ((a.gesture === "open" || a.gesture === "fist") && Math.abs(this.spread - (this.waitSpread ?? this.spread)) > 14) a.gesture = null; // your own fingers take back the claw
      if (!a.gesture) a.setGrip(gripFromSpread(this.spread, settings));
    }
    return true;
  }
  pointAtArm(j, dt) {
    const a = j["index-finger-phalanx-proximal"], b = j["index-finger-tip"]; if (!a) return;
    const o = this.bench.group.worldToLocal(b.clone()), d = o.clone().sub(this.bench.group.worldToLocal(a.clone())).normalize(); let best = -1, near = 0.05;
    this.world.arms.forEach((arm) => { const c = new V3(arm.base.x, arm.base.y + 0.06, arm.base.z).sub(o), t = c.dot(d); if (t < 0) return; const m = c.sub(d.clone().multiplyScalar(t)).length(); if (m < near) { near = m; best = arm.index; } });
    if (best < 0 || (best === this.app.active && !this.app.handsOff)) { this.point = null; return; }
    if (this.point?.arm !== best) this.point = { arm: best, t: 0 };
    if ((this.point.t += dt) > 0.5) { this.app.setActive(best); this.point = null; }
  }
}
