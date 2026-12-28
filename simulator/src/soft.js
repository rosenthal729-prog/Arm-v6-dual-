// The parts that bend: tendons, in-line springs, and the rubber bands on the fingers.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { DEG, TENDON } from "./config.js";
import { BODY, tendonPaths } from "./tension.js";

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

const cordMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), bandMat = new THREE.MeshStandardMaterial({ color: 0xc58a4a, roughness: 0.85 }), steel = new THREE.MeshStandardMaterial({ color: 0xc9d0d8, metalness: 0.9, roughness: 0.28 });
const line = new THREE.MeshStandardMaterial({ color: 0xe9edf2, roughness: 0.6 });
const EASY = new THREE.Color(0xe9edf2), HARD = new THREE.Color(0xff5a2c), LOOSE = new THREE.Color(0x4f8dff);
const coil = (() => { // one unit tall, so its height can follow the pull
  const turns = 9, R = 0.0023, pts = []; for (let i = 0; i <= turns * 12; i++) { const a = (i / 12) * Math.PI * 2; pts.push(new V(R * Math.cos(a), (i / (turns * 12)) * 0.02, R * Math.sin(a))); }
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * 12, 0.00042, 5); g.scale(1, 50, 1); return g;
})();

const FOOT = -0.060, REST = 0.016; // springs stand in the pedestal
export class SoftParts {
  constructor(index) {
    this.group = new THREE.Group(); this.cords = new Cords(TENDON.list.map(([, , g]) => (g ? 18 : 10)), cordMat, 0.0004);
    this.springs = new THREE.InstancedMesh(coil, steel, 8); this.springs.frustumCulled = false; this.group.add(this.cords.mesh, this.springs);
    this.bands = new Cords([7, 7, 7], bandMat, 0.0004, 0.001); this.pulls = new Cords([8, 8, 8], line, 0.0003); this.claw = new THREE.Group(); this.claw.add(this.bands.mesh, this.pulls.mesh);
    for (const m of [this.cords.mesh, this.springs, this.bands.mesh, this.pulls.mesh]) m.userData.arm = index;
    this.spot = TENDON.list.map(([, a]) => [0.00994 * Math.cos(a * DEG), -0.00994 * Math.sin(a * DEG)]); this.m = new THREE.Matrix4(); this.key = this.grip = null; this.colors = TENDON.list.map(() => new THREE.Color());
  }
  update(arm, spring, fingers) {
    const key = arm.q.join() + arm.tension.map((t) => t.toFixed(2)).join();
    if (key !== this.key) {
      this.key = key; const paths = tendonPaths(arm.q, 0).map((p) => p.map((c) => new V(...c)));
      arm.tension.forEach((T, i) => {
        const h = Math.min(0.045, REST + T / spring / 1000), [x, z] = this.spot[i]; this.springs.setMatrixAt(i, this.m.makeScale(1, h, 1).setPosition(x, FOOT, z)); paths[i][0].y = FOOT + h;
        const k = Math.min(1, T / BODY.stall[TENDON.list[i][2]]); if (T < 0.05) this.colors[i].copy(LOOSE); else this.colors[i].copy(EASY).lerp(HARD, Math.max(0, k * 1.25 - 0.25));
      });
      this.springs.instanceMatrix.needsUpdate = true; this.cords.shape(paths); this.cords.tint(this.colors);
    }
    if (this.grip !== arm.grip) { // bands run up the back of each finger, the pull lines up the palm side
      this.grip = arm.grip; const back = [], palm = [], face = [];
      for (const f of fingers) {
        const a = f.prox.quaternion, b = f.dist.quaternion, inF = (p) => p.applyQuaternion(f.frame.quaternion).add(f.frame.position);
        const P = (y, z) => inF(new V(0, y, z).applyQuaternion(a).add(f.prox.position)), D = (y, z) => inF(new V(0, y, z).applyQuaternion(b).add(f.dist.position).applyQuaternion(a).add(f.prox.position)), F = (y, z) => inF(new V(0, y, z));
        back.push([F(0.0085, -0.0262), P(0.004, -0.0069), P(0.0115, -0.0071), P(0.018, -0.0057), P(0.0235, -0.004), D(0.005, -0.0002), D(0.0105, 0.0078)]);
        palm.push([F(0.0094, 0), F(0.0225, 0), F(0.0255, -0.004), P(0.0045, 0.0028), P(0.0125, 0.0005), P(0.0195, 0.0024), D(0.002, 0.005), D(0.0055, 0.0066)]);
        face.push(new V(0, 0.35, -1).normalize().applyQuaternion(f.frame.quaternion));
      }
      this.bands.shape(back, face); this.pulls.shape(palm);
    }
  }
}

/** An open stand, so the springs inside can be seen. */
export function cage(height, material) {
  const parts = [new THREE.CylinderGeometry(0.025, 0.025, 0.007, 32).translate(0, 0.0035, 0), new THREE.CylinderGeometry(0.021, 0.021, 0.004, 32).translate(0, height - 0.002, 0)];
  for (let i = 0; i < 4; i++) { const a = (i + 0.5) * Math.PI / 2; parts.push(new THREE.CylinderGeometry(0.002, 0.002, height, 10).translate(0.0185 * Math.cos(a), height / 2, 0.0185 * Math.sin(a))); }
  return new THREE.Mesh(mergeGeometries(parts), material);
}
