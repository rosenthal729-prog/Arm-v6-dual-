import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries, toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { ARM, BENCH, DEG } from "./config.js";
import { sections } from "./kinematics.js";
import { clawAngles } from "./claw.js";
import { COLORS } from "./world.js";
import { SoftParts, cage } from "./soft.js";
import { Bay, deskShape } from "./bay.js";
import { BuildView } from "./buildview.js";
import { GameView } from "./gameview.js";
import { FINISHES } from "./finishes.js";

const mats = {
  dark: new THREE.MeshStandardMaterial({ metalness: 0.45, roughness: 0.32 }),
  light: new THREE.MeshStandardMaterial({ metalness: 0.85, roughness: 0.3 }),
  ball: new THREE.MeshStandardMaterial({ metalness: 0.7, roughness: 0.35 }),
  tip: new THREE.MeshStandardMaterial({ metalness: 0.05, roughness: 0.6 }),
  tube: new THREE.MeshStandardMaterial({ metalness: 0, roughness: 0.75, side: THREE.DoubleSide }),
};
const SURFACE = { dark: [0.45, 0.32], light: [0.85, 0.3] };
export function setFinish(name) {
  const f = FINISHES[name] || FINISHES["Black and silver"]; for (const k in mats) mats[k].color.setHex(f[k]);
  for (const k in SURFACE) { mats[k].metalness = f.metal ?? SURFACE[k][0]; mats[k].roughness = f.rough ?? SURFACE[k][1]; }
  mats.tip.emissive.setHex(f.tip); mats.tip.emissiveIntensity = f.glow || 0;
}

const xray = { clear: new THREE.MeshStandardMaterial({ color: 0x9fb4c8, transparent: true, opacity: 0.16, depthWrite: false }), collar: new THREE.MeshStandardMaterial({ color: 0xff9a3c, emissive: 0x7a3a00, roughness: 0.4 }) };
const materialFor = (n) =>
  /tpu/.test(n) ? "tip" : /ball|shaft/.test(n) ? "ball"
  : /mid_term|sleeve|proximal|spool|pinion|dog_collar|pin$/.test(n) ? "light" : "dark";

/** The light model file carries no normals. Creased ones make the parts read as solid. */
const shaded = (g) => (g.attributes.normal ? g.clone() : toCreasedNormals(g, 0.6));
/** Collapse everything under a node into one mesh per material. Stops at the named moving children. */
function flatten(root, stops = []) {
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert(), by = {};
  const walk = (o) => {
    if (o !== root && stops.includes(o.name)) return;
    if (o.isMesh) {
      const g = shaded(o.geometry).applyMatrix4(inv.clone().multiply(o.matrixWorld));
      for (const a of Object.keys(g.attributes)) if (a !== "position" && a !== "normal") g.deleteAttribute(a);
      let n = o; while (n && !n.name) n = n.parent;
      (by[materialFor(o.name.startsWith("claw") || o.name.startsWith("arm") ? o.name : o.parent.name)] ??= []).push(g);
    }
    o.children.forEach(walk);
  };
  walk(root);
  const out = new THREE.Group();
  for (const [m, list] of Object.entries(by)) out.add(new THREE.Mesh(mergeGeometries(list), mats[m]));
  return out;
}

const RINGS = 40, SIDES = 14;
class Tube {
  constructor() {
    const g = new THREE.BufferGeometry(), n = (RINGS + 1) * (SIDES + 1), idx = [];
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    for (let r = 0; r < RINGS; r++) for (let s = 0; s < SIDES; s++) { const a = r * (SIDES + 1) + s, b = a + SIDES + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, mats.tube); this.mesh.frustumCulled = false;
  }
  update(points) { // points in the arm base frame, metres
    const v = [new THREE.Vector3(0, 0.0049, 0), ...points.map((p) => new THREE.Vector3(...p))];
    const curve = new THREE.CatmullRomCurve3(v, false, "centripetal"), P = this.mesh.geometry.attributes.position, N = this.mesh.geometry.attributes.normal;
    const t = new THREE.Vector3(), last = new THREE.Vector3(0, 1, 0), u = new THREE.Vector3(1, 0, 0), w = new THREE.Vector3(), c = new THREE.Vector3(), q = new THREE.Quaternion();
    let i = 0;
    for (let r = 0; r <= RINGS; r++) {
      curve.getPoint(r / RINGS, c); curve.getTangent(r / RINGS, t);
      u.applyQuaternion(q.setFromUnitVectors(last, t)); last.copy(t); w.crossVectors(t, u);
      for (let s = 0; s <= SIDES; s++, i++) {
        const a = (s / SIDES) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a);
        N.setXYZ(i, u.x * x + w.x * y, u.y * x + w.y * y, u.z * x + w.z * y);
        P.setXYZ(i, c.x + N.getX(i) * ARM.tubeRadius, c.y + N.getY(i) * ARM.tubeRadius, c.z + N.getZ(i) * ARM.tubeRadius);
      }
    }
    P.needsUpdate = N.needsUpdate = true;
  }
}

class ArmView {
  constructor(rig, base, index) {
    this.group = new THREE.Group(); this.group.position.set(base.x, base.y, base.z);
    this.group.add(rig.base.clone());
    this.joints = []; this.plates = [];
    let parent = this.group;
    for (let j = 0; j < ARM.joints; j++) {
      const n = new THREE.Group(); n.position.y = j ? ARM.pitch : ARM.baseToJoint1; parent.add(n);
      const parts = new THREE.Group(); parts.add(rig.ball.clone());
      if (j < ARM.joints - 1) parts.add((j === ARM.sections[0] - 1 ? rig.mid : rig.segment).clone());
      n.add(parts); this.plates.push(parts); this.joints.push(n); parent = n;
    }
    parent.add(rig.cap.clone());
    this.claw = new THREE.Group(); this.claw.position.y = ARM.joint8ToCap; parent.add(this.claw);
    this.fixed = rig.fixed.clone(); this.collar = rig.collar.clone(); this.claw.add(this.fixed, this.collar);
    this.wrist = new THREE.Group(); this.claw.add(this.wrist); this.head = rig.head.clone(); this.wrist.add(this.head);
    this.fingers = rig.fingers.map((f) => {
      const frame = new THREE.Group(); frame.position.copy(f.frame.p); frame.quaternion.copy(f.frame.q);
      const prox = new THREE.Group(); prox.position.copy(f.prox.p); prox.add(f.proxMesh.clone());
      const dist = new THREE.Group(); dist.position.copy(f.dist.p); dist.add(f.distMesh.clone());
      this.wrist.add(frame); frame.add(prox); prox.add(dist); return { frame, prox, dist, qp: f.prox.q, qd: f.dist.q };
    });
    this.soft = new SoftParts(index); this.group.add(this.soft.group); this.wrist.add(this.soft.claw);
    this.tube = new Tube(); this.group.add(this.tube.mesh);
    this.group.traverse((o) => { if (o.isMesh) o.userData.arm = index; });
    this.axis = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.x = new THREE.Vector3(1, 0, 0); this.lastQ = null;
  }
  setXray(on) {
    for (const g of [this.fixed, this.head]) g.children.forEach((m) => { m.userData.mat ??= m.material; m.material = on ? xray.clear : m.userData.mat; });
    this.collar.traverse((m) => { if (m.isMesh) { m.userData.mat ??= m.material; m.material = on ? xray.collar : m.userData.mat; } });
  }
  update(arm, showTube, cables, sleeve = 100) {
    this.collar.position.y += ((arm.grip > 0.02 || arm.gripGoal > 0.02 ? -0.0031 : 0) - this.collar.position.y) * 0.2; // slides to engage the clasp drive
    const key = arm.q.join();
    if (key !== this.lastQ) {
      const s = sections(arm.q);
      this.joints.forEach((n, j) => { const k = s[j < ARM.sections[0] ? 0 : 1]; n.quaternion.setFromAxisAngle(this.axis.set(-Math.sin(k.phi), 0, -Math.cos(k.phi)), k.theta); });
      const b = arm.base; this.tube.update(arm.pose.points.map((p) => [p[0] - b.x, p[1] - b.y, p[2] - b.z]));
      this.lastQ = key;
    }
    this.tube.mesh.visible = showTube; this.plates.forEach((p) => (p.visible = !showTube || cables || sleeve < 100)); this.soft.group.visible = this.soft.claw.visible = cables;
    this.wrist.rotation.y = arm.wrist * DEG;
    const a = clawAngles(arm.grip);
    for (const f of this.fingers) {
      f.prox.quaternion.copy(f.qp).multiply(this.q.setFromAxisAngle(this.x, a.proximal * DEG));
      f.dist.quaternion.copy(f.qd).multiply(this.q.setFromAxisAngle(this.x, a.distal * DEG));
    }
    if (cables) this.soft.update(arm, this.fingers);
  }
}

export async function loadRig(url) {
  const { scene } = await new GLTFLoader().loadAsync(url), get = (n) => scene.getObjectByName(n);
  const local = (o) => ({ p: o.position.clone(), q: o.quaternion.clone() });
  const one = (n) => { const o = get(n), g = new THREE.Group(); const m = o.clone(); g.add(m); return flatten(g); };
  const pivots = [1, 2, 3].map((i) => `finger_${i}_frame`);
  const base = get("claw_base"), wrist = get("claw_wrist_pivot");
  const rig = {
    base: one("arm_base_plate"), ball: one("arm_ball_1"), segment: one("arm_segment_plate_1"), mid: one("arm_mid_termination_plate"), cap: one("arm_top_cap_plate"),
    fixed: flatten(base, ["claw_wrist_pivot", "claw_dog_collar_pivot"]), collar: one("claw_sliding_dog_collar"), head: flatten(wrist, pivots),
    fingers: [1, 2, 3].map((i) => {
      const prox = get(`finger_${i}_proximal_pivot`), dist = get(`finger_${i}_distal_pivot`);
      return { frame: local(get(`finger_${i}_frame`)), prox: local(prox), dist: local(dist), proxMesh: flatten(prox, [`finger_${i}_distal_pivot`]), distMesh: flatten(dist) };
    }),
  };
  return rig;
}

export class BenchView {
  constructor(world, rig) {
    this.world = world; this.rig = rig; this.group = new THREE.Group(); this.showTube = true;
    const std = (c, r = 0.8, m = 0.1) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
    const top = new THREE.Mesh(deskShape(), std(0x2d333d)); this.top = top.material;
    const edge = BENCH.half - BENCH.corner, loop = []; for (let i = 0; i < 4; i++) for (let k = 0; k <= 8; k++) { const a = (i + k / 8) * Math.PI / 2, f = (i + 0.5) * Math.PI / 2; loop.push(new THREE.Vector3(edge * Math.sign(Math.cos(f)) + BENCH.corner * Math.cos(a), 0, edge * Math.sign(Math.sin(f)) + BENCH.corner * Math.sin(a))); }
    const rim = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(loop, true, "catmullrom", 0), 200, 0.0015, 6, true), std(0x7e8794, 0.4, 0.7)); this.bay = new Bay(world);
    const mat = this.mat = new THREE.Mesh(new THREE.CircleGeometry(0.03, 48), std(0x8f99a5, 0.95, 0)); mat.rotation.x = -Math.PI / 2; mat.position.y = 0.0003;
    const cross = new THREE.Mesh(new THREE.RingGeometry(0.0105, 0.0115, 4, 1, Math.PI / 4), std(0x35b8c9, 0.9, 0)); cross.rotation.x = -Math.PI / 2; cross.position.y = 0.0006;
    this.cross = cross; this.group.add(top, rim, mat, cross, this.bay.group);
    this.rings = []; this.stands = []; this.solo = null;
    this.arms = world.arms.map((a) => {
      const ped = new THREE.Group(), body = std(0x474f5b, 0.6, 0.3), solid = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.025, BENCH.pedestal, 32).translate(0, BENCH.pedestal / 2, 0), body), open = cage(BENCH.pedestal, body);
      ped.position.set(a.base.x, 0, a.base.z); ped.add(solid, open); solid.userData.arm = open.userData.arm = a.index;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0285, 0.0012, 8, 48), new THREE.MeshBasicMaterial({ color: 0x35b8c9 })); ring.rotation.x = Math.PI / 2; ring.position.set(a.base.x, 0.0015, a.base.z);
      const v = new ArmView(rig, a.base, a.index); this.group.add(ped, ring, v.group); this.rings.push(ring); this.stands.push(ped); return v;
    });
    this.objects = new Map();
    this.sync();
  }
  setXray(on) { this.xray = on; this.arms.forEach((a) => a.setXray(on)); }
  /** Tendons, motors and bands. The table top turns see-through so they show. */
  setCables(on) { this.cables = on; this.bay.setOpen(on); Object.assign(this.top, { transparent: on, opacity: on ? 0.55 : 1, depthWrite: !on, needsUpdate: true }); for (const s of this.stands) { s.children[0].visible = !on; s.children[1].visible = on; } }
  /** How solid the sleeve looks, 0 to 100. At 0 it is not drawn. */
  setSleeve(v) { this.sleeve = v; const clear = v < 100; Object.assign(mats.tube, { opacity: v / 100, transparent: clear, depthWrite: !clear, needsUpdate: true }); }
  /** Show only one arm, or all four with null. */
  setSolo(index) { this.solo = index; this.arms.forEach((a, i) => { a.group.visible = this.stands[i].visible = index === null || i === index; }); }
  sync() {
    for (const o of this.world.objects) if (!this.objects.has(o.id)) {
      const g = o.kind === "cube" ? new THREE.BoxGeometry(o.size, o.size, o.size) : o.kind === "peg" ? new THREE.CylinderGeometry(o.radius, o.radius, o.height, 24) : new THREE.SphereGeometry(o.radius, 24, 16);
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: COLORS[o.id], roughness: 0.5, metalness: o.kind === "cube" ? 0.05 : 0.5 }));
      this.group.add(m); this.objects.set(o.id, m);
    }
  }
  clawQuaternion(arm) {
    const R = arm.pose.R, m = new THREE.Matrix4().set(R[0], R[1], R[2], 0, R[3], R[4], R[5], 0, R[6], R[7], R[8], 0, 0, 0, 0, 1);
    return new THREE.Quaternion().setFromRotationMatrix(m).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), arm.wrist * DEG));
  }
  /** Swap between the blocks and the parts of the new arm. */
  setBuild(build) {
    this.build?.dispose(); this.build = build && (build.game ? new GameView(build) : new BuildView(build, this.rig)); if (this.build) this.group.add(this.build.group);
    for (const m of [...this.objects.values(), this.mat, this.cross]) m.visible = !build;
  }
  update(active) {
    if ((this.build?.build ?? null) !== (this.world.build ?? null)) this.setBuild(this.world.build);
    this.bay.update(this.world.time);
    if (this.cables !== !!(this.world.tune.cables ?? true)) this.setCables(!!(this.world.tune.cables ?? true));
    if (this.finish !== this.world.tune.finish) setFinish(this.finish = this.world.tune.finish);
    const sleeve = this.world.tune.sleeve ?? 20; if (this.sleeve !== sleeve) this.setSleeve(sleeve);
    this.world.arms.forEach((a, i) => { this.arms[i].update(a, this.showTube && sleeve > 0, this.cables, sleeve); this.rings[i].visible = i === active; this.rings[i].material.color.setHex(a.blocked ? 0xe5762a : 0x35b8c9); });
    if (this.build) return this.build.update((o, m) => this.turn(o, m));
    for (const o of this.world.objects) { const m = this.objects.get(o.id); m.position.set(o.pos.x, o.pos.y, o.pos.z); this.turn(o, m); }
  }
  /** Turn a drawn object with the claw that holds it, or keep it upright. Fitted parts always stay upright, as in the contact test. */
  turn(o, m) {
      if (o.heldBy === null || this.world.build?.contact) { m.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), o.yaw * DEG); m.userData.rel = null; }
      else {
        const q = this.clawQuaternion(this.world.arms[o.heldBy]);
        m.userData.rel ??= q.clone().invert().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), o.yaw * DEG));
        m.quaternion.copy(q).multiply(m.userData.rel);
      }
  }
}
