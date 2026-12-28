// What moves the arm: tendons, the motors and spools that wind them, and the rubber bands on the fingers.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { DEG, TENDON } from "./config.js";
import { BODY, motorAngles, tendonPaths } from "./tension.js";
import { SERVO, motorLayout } from "./motors.js";

const V = THREE.Vector3, SIDES = 5;
/** Many thin cords in one mesh. Each cord keeps its number of points; each has its own colour. */
export class Cords {
  constructor(counts, material, thick, wide = thick) {
    this.counts = counts; this.thick = thick; this.wide = wide; const n = counts.reduce((a, b) => a + b, 0) * SIDES, idx = []; let at = 0;
    for (const c of counts) { for (let i = 0; i < c - 1; i++) for (let s = 0; s < SIDES; s++) { const a = at + i * SIDES + s, b = at + i * SIDES + ((s + 1) % SIDES); idx.push(a, b, a + SIDES, b, b + SIDES, a + SIDES); } at += c * SIDES; }
    const g = new THREE.BufferGeometry(); for (const k of ["position", "normal", "color"]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, material); this.mesh.frustumCulled = false;
  }
  /** side(i): the direction the flat of cord i faces, for bands. */
  shape(paths, side) {
    const { position: P, normal: N } = this.mesh.geometry.attributes, t = new V(), u = new V(), w = new V(); let k = 0;
    paths.forEach((p, i) => p.forEach((c, j) => {
      t.subVectors(p[Math.min(p.length - 1, j + 1)], p[Math.max(0, j - 1)]).normalize(); const f = side?.[i] || (Math.abs(t.y) > 0.9 ? X : Y); u.crossVectors(t, f).normalize(); w.crossVectors(t, u);
      for (let s = 0; s < SIDES; s++, k++) { const a = (s / SIDES) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a); N.setXYZ(k, u.x * x + w.x * y, u.y * x + w.y * y, u.z * x + w.z * y); const r = this.wide, h = this.thick; P.setXYZ(k, c.x + u.x * x * r + w.x * y * h, c.y + u.y * x * r + w.y * y * h, c.z + u.z * x * r + w.z * y * h); }
    }));
    P.needsUpdate = N.needsUpdate = true;
  }
  tint(colors) { const C = this.mesh.geometry.attributes.color; let k = 0; this.counts.forEach((n, i) => { for (let j = 0; j < n * SIDES; j++) C.setXYZ(k++, colors[i].r, colors[i].g, colors[i].b); }); C.needsUpdate = true; }
}
const X = new V(1, 0, 0), Y = new V(0, 1, 0);

const cordMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), pinchMat = new THREE.MeshStandardMaterial({ color: 0xb4492f, roughness: 0.85 }), bandMat = new THREE.MeshStandardMaterial({ color: 0xc58a4a, roughness: 0.85 }), steel = new THREE.MeshStandardMaterial({ color: 0xc9d0d8, metalness: 0.9, roughness: 0.28 });
const line = new THREE.MeshStandardMaterial({ color: 0xe9edf2, roughness: 0.6 });
const EASY = new THREE.Color(0xe9edf2), HARD = new THREE.Color(0xff5a2c), LOOSE = new THREE.Color(0x4f8dff);
// One spool of radius 1 mm and height 1 m, so each motor can scale it. The holes and the clamp screw show it turning.
const spoolShape = (() => {
  const s = new THREE.Shape().absarc(0, 0, 0.001, 0, Math.PI * 2); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2, h = new THREE.Path(); h.absarc(0.0006 * Math.cos(a), 0.0006 * Math.sin(a), 0.00021, 0, Math.PI * 2, true); s.holes.push(h); }
  return new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 28 }).rotateX(-Math.PI / 2).translate(0, -0.5, 0);
})();
const clampShape = new THREE.BoxGeometry(0.00075, 1.5, 0.00022).translate(0.0004, 0.1, 0), wheel = new THREE.CylinderGeometry(SERVO.pulley, SERVO.pulley, 0.002, 20).rotateX(Math.PI / 2);
const caseShape = mergeGeometries([new THREE.BoxGeometry(SERVO.long, SERVO.tall * 0.8, SERVO.wide).translate(0, -SERVO.tall * 0.4, 0), new THREE.BoxGeometry(SERVO.long * 1.4, 0.0024, SERVO.wide).translate(0, -SERVO.tall * 0.26, 0), new THREE.CylinderGeometry(SERVO.wide / 2, SERVO.wide / 2, 0.004, 20).translate(0.0055, 0.002, 0)]);
const caseMat = new THREE.MeshStandardMaterial({ color: 0x2f62b8, roughness: 0.35, metalness: 0.05 }), spoolMat = [0xd7dde5, 0xe3b04b].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.25 })), red = new THREE.MeshStandardMaterial({ color: 0xd2352c, roughness: 0.5 });

export class SoftParts {
  constructor(index) {
    this.group = new THREE.Group(); this.cords = new Cords(TENDON.list.map(([, , g]) => (g ? 19 : 11)), cordMat, 0.0004);
    this.motors = motorLayout(index); this.up = new V(0, 1, 0); this.q = new THREE.Quaternion(); this.m = new THREE.Matrix4(); const many = (g, m, n) => { const k = new THREE.InstancedMesh(g, m, n); k.frustumCulled = false; k.userData.arm = index; this.group.add(k); return k; };
    this.spools = spoolMat.map((m) => many(spoolShape, m, 4)); this.marks = many(clampShape, red, 8); const cases = many(caseShape, caseMat, 8), wheels = many(wheel, steel, 8); this.group.add(this.cords.mesh);
    this.motors.forEach((k, i) => {
      const [x, y, z] = k.centre, a = -k.angle, s = 0.0055; // the servo shaft sits off centre in its case
      cases.setMatrixAt(i, this.m.compose(new V(x - s * Math.cos(k.angle), y - SERVO.spool / 2 - 0.004, z - s * Math.sin(k.angle)), this.q.setFromAxisAngle(this.up, a), new V(1, 1, 1)));
      const [px, py, pz] = k.pulley, dx = k.leave[0] - px, dz = k.leave[2] - pz, l = Math.hypot(dx, dz); wheels.setMatrixAt(i, this.m.compose(new V(px + (dx / l) * SERVO.pulley, py + SERVO.pulley, pz + (dz / l) * SERVO.pulley), this.q.setFromAxisAngle(this.up, -Math.atan2(dz, dx)), new V(1, 1, 1)));
    });
    this.bands = new Cords([4, 4, 4], bandMat, 0.0004, 0.001); this.pinch = new Cords([4, 4, 4], pinchMat, 0.0006, 0.0014); this.pulls = new Cords([8, 8, 8], line, 0.0003); this.claw = new THREE.Group(); this.claw.add(this.bands.mesh, this.pinch.mesh, this.pulls.mesh);
    for (const m of [this.cords.mesh, this.bands.mesh, this.pinch.mesh, this.pulls.mesh]) m.userData.arm = index;
    this.key = this.grip = null; this.colors = TENDON.list.map(() => new THREE.Color());
  }
  update(arm, fingers) {
    const key = arm.q.join() + arm.drive.join() + arm.tension.map((t) => t.toFixed(2)).join();
    if (key !== this.key) {
      this.key = key; const paths = tendonPaths(arm.q, this.motors).map((p) => p.map((c) => new V(...c)));
      arm.tension.forEach((T, i) => {
        const k = Math.min(1, T / BODY.stall[TENDON.list[i][2]]); if (T < 0.05) this.colors[i].copy(LOOSE); else this.colors[i].copy(EASY).lerp(HARD, Math.max(0, k * 1.25 - 0.25));
      });
      motorAngles(arm.drive).forEach((deg, i) => { // unwinding and winding spools
        const k = this.motors[i], r = k.radius * 1000; this.m.compose(new V(...k.centre), this.q.setFromAxisAngle(this.up, -k.angle + k.sign * deg * DEG), new V(r, SERVO.spool, r));
        this.spools[k.group].setMatrixAt(i % 4, this.m); this.marks.setMatrixAt(i, this.m);
      });
      for (const s of [...this.spools, this.marks]) s.instanceMatrix.needsUpdate = true; this.cords.shape(paths); this.cords.tint(this.colors);
    }
    if (this.grip !== arm.grip) { // the main band and the pinch band run up the back of each finger, the pull lines up the palm side
      this.grip = arm.grip; const back = [], over = [], palm = [], face = [];
      for (const f of fingers) {
        const a = f.prox.quaternion, b = f.dist.quaternion, inF = (p) => p.applyQuaternion(f.frame.quaternion).add(f.frame.position);
        const P = (y, z) => inF(new V(0, y, z).applyQuaternion(a).add(f.prox.position)), D = (y, z) => inF(new V(0, y, z).applyQuaternion(b).add(f.dist.position).applyQuaternion(a).add(f.prox.position)), F = (y, z) => inF(new V(0, y, z));
        back.push([F(0.0085, -0.0262), P(0.004, -0.0069), P(0.0115, -0.0071), P(0.0175, -0.0058)]); over.push([P(0.0165, -0.0062), P(0.0235, -0.0042), D(0.005, -0.0004), D(0.0105, 0.0076)]);
        palm.push([F(0.0094, 0), F(0.0225, 0), F(0.0255, -0.004), P(0.0045, 0.0028), P(0.0125, 0.0005), P(0.0195, 0.0024), D(0.002, 0.005), D(0.0055, 0.0066)]);
        face.push(new V(0, 0.35, -1).normalize().applyQuaternion(f.frame.quaternion));
      }
      this.bands.shape(back, face); this.pinch.shape(over, face); this.pulls.shape(palm);
    }
  }
}

/** An open stand, so the tendons inside can be seen. */
export function cage(height, material) {
  const parts = [new THREE.CylinderGeometry(0.025, 0.025, 0.007, 32).translate(0, 0.0035, 0), new THREE.CylinderGeometry(0.021, 0.021, 0.004, 32).translate(0, height - 0.002, 0)];
  for (let i = 0; i < 4; i++) { const a = (i + 0.5) * Math.PI / 2; parts.push(new THREE.CylinderGeometry(0.002, 0.002, height, 10).translate(0.0185 * Math.cos(a), height / 2, 0.0185 * Math.sin(a))); }
  return new THREE.Mesh(mergeGeometries(parts), material);
}
