// Draws build mode: the loose parts, what they lock into, and see-through hints for the parts that can go in next.
// This file holds the new arm. The small models are drawn by modelview.js.
import * as THREE from "three";
import { DEG, DIAGONAL } from "./config.js";
import { AXIS, RACK, SLOTS, TYPES } from "./build.js";
import { extraArt } from "./extras.js";
import { modelArt } from "./modelview.js";

const std = (color, roughness = 0.7, metalness = 0.1) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const mats = { print: std(0x59636f), tab: std(0xe5762a, 0.6), hint: new THREE.MeshStandardMaterial({ color: 0x35b8c9, emissive: 0x0c5560, transparent: true, opacity: 0.28, depthWrite: false }), lock: new THREE.MeshBasicMaterial({ color: 0x4fd28a, transparent: true, opacity: 0 }) };
const LIFT = { base: 0.0182, ball: 0.006, plate: 0.0131, mid: 0.0131, cap: 0.0131, claw: 0.0256 }; // lowest point below the centre line

/** The new arm: parts lie along the table's diagonal in a cradle. */
class ArmArt {
  constructor(rig) {
    const claw = new THREE.Group(); claw.add(rig.fixed.clone(), rig.collar.clone(), rig.head.clone());
    for (const f of rig.fingers) { const frame = new THREE.Group(), prox = new THREE.Group(), dist = new THREE.Group(); frame.position.copy(f.frame.p); frame.quaternion.copy(f.frame.q); prox.position.copy(f.prox.p); prox.quaternion.copy(f.prox.q); dist.position.copy(f.dist.p); dist.quaternion.copy(f.dist.q); prox.add(f.proxMesh.clone(), dist); dist.add(f.distMesh.clone()); frame.add(prox); claw.add(frame); }
    this.shapes = { base: rig.base, ball: rig.ball, plate: rig.segment, mid: rig.mid, cap: rig.cap, claw };
  }
  load(ready) { ready(); }
  handle(type, kit, material) {
    const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.011, 20), material)); if (!kit.types[type].round) return g;
    const h = TYPES.ball.rise - 0.0055, stem = new THREE.Mesh(new THREE.CylinderGeometry(0.0016, 0.0016, h, 12), material); stem.position.y = -0.0055 - h / 2; g.add(stem); return g; // a joint ball has no plate to carry its handle
  }
  /** A part whose origin is its grip point, lying along +x. */
  part(type) {
    const t = TYPES[type], g = new THREE.Group(), lie = new THREE.Group(), turn = this.shapes[type].clone(); turn.rotation.y = -Math.PI / 2; // the claw's servo hangs below
    lie.rotation.z = -Math.PI / 2; lie.position.set(-t.centre, -t.rise, 0); lie.add(turn); g.add(lie); return g;
  }
  furniture(group) {
    const stage = new THREE.Group(); stage.rotation.y = DIAGONAL * DEG; group.add(stage); // everything below is drawn along the arm
    const box = (x, y, z, w, h, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats.print); m.position.set(x, y + h / 2, z); stage.add(m); };
    const a = SLOTS[0].origin - 0.004, b = SLOTS.at(-1).origin + 0.052; for (const z of [-0.009, 0.009]) box((a + b) / 2, 0, z, b - a, 0.003, 0.004);
    for (const s of SLOTS) { const h = AXIS - LIFT[s.type]; if (s.type === "claw") { box(s.origin + 0.004, 0, 0, 0.004, AXIS - 0.021, 0.02); continue; } box(s.u, 0, 0, s.type === "ball" ? 0.003 : 0.004, h, s.type === "ball" ? 0.003 : 0.022); }
    for (const r of RACK) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r.type === "ball" ? 0.0075 : 0.011, 0.012, 0.0016, 28), mats.print); m.position.set(r.x, 0.0004, r.z); group.add(m); }
  }
}

export class BuildView {
  constructor(build, rig) {
    const kind = build.kit.art; this.build = build; this.group = new THREE.Group(); this.meshes = new Map(); this.hints = []; this.time = build.world.time; this.count = build.filled.size; this.glow = 0;
    const ring = kind === "arm" ? new THREE.TorusGeometry(0.017, 0.0012, 8, 40).rotateY(Math.PI / 2) : new THREE.TorusGeometry(0.02, 0.001, 8, 60).rotateX(Math.PI / 2);
    this.flash = new THREE.Mesh(ring, mats.lock); if (kind === "arm") this.flash.rotation.y = DIAGONAL * DEG; this.group.add(this.flash);
    if (kind === "arm") this.draw(new ArmArt(rig)); else if (kind === "model") this.draw(modelArt); else extraArt[kind]().then((art) => this.draw(art), () => { this.failed = true; });
  }
  draw(art) {
    const build = this.build, kit = build.kit; this.art = art;
    for (const o of build.world.objects) { const g = new THREE.Group(), tab = art.handle(o.type, kit, mats.tab); if (tab) { g.add(tab); g.userData.tab = tab; } this.group.add(g); this.meshes.set(o.id, g); }
    art.load(() => {
      for (const o of build.world.objects) { const g = this.meshes.get(o.id); g.add((g.userData.art = art.part(o.type, kit))); art.extras?.(this, o, g); }
      this.hints = kit.slots.map((s) => { const g = art.part(s.type, kit); g.position.set(s.x, s.y, s.z); g.rotation.y = s.yaw * DEG; g.traverse((m) => { if (m.isMesh) { m.castShadow = false; m.material = mats.hint; } }); this.group.add(g); return g; });
    }, () => { this.failed = true; });
    art.furniture(this.group, kit, mats.print);
  }
  update(turnOf) {
    if (!this.art) return; const b = this.build; for (const o of b.world.objects) { const g = this.meshes.get(o.id); g.position.set(o.pos.x, o.pos.y, o.pos.z); turnOf(o, g); if (g.userData.tab) g.userData.tab.visible = o.locked === null; }
    this.hints.forEach((g, i) => { g.visible = b.open(b.kit.slots[i]); }); mats.hint.opacity = 0.22 + 0.1 * Math.sin(b.world.time * 4);
    if (b.filled.size !== this.count) { this.count = b.filled.size; const s = b.kit.slots[[...b.filled.keys()].at(-1)]; if (s) this.flash.position.set(s.x, b.kit.id === "arm" ? AXIS : 0.02, s.z); this.glow = 1; }
    this.glow = Math.max(0, this.glow - 0.02); mats.lock.opacity = this.glow; this.flash.visible = this.glow > 0; this.flash.scale.setScalar(1.6 - 0.6 * this.glow);
    this.art.after?.(this, b.world.time - this.time); this.time = b.world.time;
  }
  dispose() { this.group.removeFromParent(); }
}
