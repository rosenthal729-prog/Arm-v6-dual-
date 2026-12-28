import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { ARM, BENCH, DEG } from "./config.js";
import { sections } from "./kinematics.js";
import { clawAngles } from "./claw.js";
import { COLORS } from "./world.js";

export const FINISHES = {
  "Black and silver": { dark: 0x171a20, light: 0xd5dbe4, ball: 0x3a4048, tip: 0x35b8c9, tube: 0x30353d },
  "Mark III": { dark: 0x9e1218, light: 0xd4a238, ball: 0x2c3038, tip: 0xd4a238, tube: 0x5c0d12 },
};
const mats = {
  dark: new THREE.MeshStandardMaterial({ metalness: 0.45, roughness: 0.32 }),
  light: new THREE.MeshStandardMaterial({ metalness: 0.85, roughness: 0.3 }),
  ball: new THREE.MeshStandardMaterial({ metalness: 0.7, roughness: 0.35 }),
  tip: new THREE.MeshStandardMaterial({ metalness: 0.05, roughness: 0.6 }),
  tube: new THREE.MeshStandardMaterial({ metalness: 0, roughness: 0.75, side: THREE.DoubleSide }),
};
export function setFinish(name) { const f = FINISHES[name]; for (const k in f) mats[k].color.setHex(f[k]); }
setFinish("Black and silver");

const materialFor = (n) =>
  /tpu/.test(n) ? "tip" : /ball|shaft/.test(n) ? "ball"
  : /mid_term|sleeve|proximal|spool|pinion|dog_collar|pin$/.test(n) ? "light" : "dark";

/** Collapse everything under a node into one mesh per material. Stops at the named moving children. */
function flatten(root, stops = []) {
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert(), by = {};
  const walk = (o) => {
    if (o !== root && stops.includes(o.name)) return;
    if (o.isMesh) {
      const g = o.geometry.clone().applyMatrix4(inv.clone().multiply(o.matrixWorld));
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
    this.claw.add(rig.fixed.clone());
    this.wrist = new THREE.Group(); this.claw.add(this.wrist); this.wrist.add(rig.head.clone());
    this.fingers = rig.fingers.map((f) => {
      const frame = new THREE.Group(); frame.position.copy(f.frame.p); frame.quaternion.copy(f.frame.q);
      const prox = new THREE.Group(); prox.position.copy(f.prox.p); prox.add(f.proxMesh.clone());
      const dist = new THREE.Group(); dist.position.copy(f.dist.p); dist.add(f.distMesh.clone());
      this.wrist.add(frame); frame.add(prox); prox.add(dist); return { prox, dist, qp: f.prox.q, qd: f.dist.q };
    });
    this.tube = new Tube(); this.group.add(this.tube.mesh);
    this.group.traverse((o) => { if (o.isMesh) o.userData.arm = index; });
    this.axis = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.x = new THREE.Vector3(1, 0, 0); this.lastQ = null;
  }
  update(arm, showTube) {
    const key = arm.q.join();
    if (key !== this.lastQ) {
      const s = sections(arm.q);
      this.joints.forEach((n, j) => { const k = s[j < ARM.sections[0] ? 0 : 1]; n.quaternion.setFromAxisAngle(this.axis.set(-Math.sin(k.phi), 0, -Math.cos(k.phi)), k.theta); });
      const b = arm.base; this.tube.update(arm.pose.points.map((p) => [p[0] - b.x, p[1] - b.y, p[2] - b.z]));
      this.lastQ = key;
    }
    this.tube.mesh.visible = showTube; this.plates.forEach((p) => (p.visible = !showTube));
    this.wrist.rotation.y = arm.wrist * DEG;
    const a = clawAngles(arm.grip);
    for (const f of this.fingers) {
      f.prox.quaternion.copy(f.qp).multiply(this.q.setFromAxisAngle(this.x, a.proximal * DEG));
      f.dist.quaternion.copy(f.qd).multiply(this.q.setFromAxisAngle(this.x, a.distal * DEG));
    }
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
    fixed: flatten(base, ["claw_wrist_pivot"]), head: flatten(wrist, pivots),
    fingers: [1, 2, 3].map((i) => {
      const prox = get(`finger_${i}_proximal_pivot`), dist = get(`finger_${i}_distal_pivot`);
      return { frame: local(get(`finger_${i}_frame`)), prox: local(prox), dist: local(dist), proxMesh: flatten(prox, [`finger_${i}_distal_pivot`]), distMesh: flatten(dist) };
    }),
  };
  return rig;
}

export class BenchView {
  constructor(world, rig) {
    this.world = world; this.group = new THREE.Group(); this.showTube = true;
    const std = (c, r = 0.8, m = 0.1) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
    const top = new THREE.Mesh(new THREE.CylinderGeometry(BENCH.radius, BENCH.radius, 0.012, 64), std(0x2d333d)); top.position.y = -0.006;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(BENCH.radius, 0.0015, 8, 96), std(0x7e8794, 0.4, 0.7)); rim.rotation.x = Math.PI / 2;
    const mat = new THREE.Mesh(new THREE.CircleGeometry(0.03, 48), std(0x8f99a5, 0.95, 0)); mat.rotation.x = -Math.PI / 2; mat.position.y = 0.0003;
    const cross = new THREE.Mesh(new THREE.RingGeometry(0.0105, 0.0115, 4, 1, Math.PI / 4), std(0x35b8c9, 0.9, 0)); cross.rotation.x = -Math.PI / 2; cross.position.y = 0.0006;
    this.group.add(top, rim, mat, cross);
    this.rings = [];
    this.arms = world.arms.map((a) => {
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.025, BENCH.pedestal, 32), std(0x474f5b, 0.6, 0.3)); ped.position.set(a.base.x, BENCH.pedestal / 2, a.base.z); ped.userData.arm = a.index;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0285, 0.0012, 8, 48), new THREE.MeshBasicMaterial({ color: 0x35b8c9 })); ring.rotation.x = Math.PI / 2; ring.position.set(a.base.x, 0.0015, a.base.z);
      const v = new ArmView(rig, a.base, a.index); this.group.add(ped, ring, v.group); this.rings.push(ring); return v;
    });
    this.objects = new Map();
    this.sync();
  }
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
  update(active) {
    this.world.arms.forEach((a, i) => { this.arms[i].update(a, this.showTube); this.rings[i].visible = i === active; this.rings[i].material.color.setHex(a.blocked ? 0xe5762a : 0x35b8c9); });
    for (const o of this.world.objects) {
      const m = this.objects.get(o.id); m.position.set(o.pos.x, o.pos.y, o.pos.z);
      if (o.heldBy === null) { m.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), o.yaw * DEG); m.userData.rel = null; }
      else {
        const q = this.clawQuaternion(this.world.arms[o.heldBy]);
        m.userData.rel ??= q.clone().invert().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), o.yaw * DEG));
        m.quaternion.copy(q).multiply(m.userData.rel);
      }
    }
  }
}
