// The desk, the tray under it, and every bought part that is not already on an arm.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { ARM_BASES, BENCH } from "./config.js";
import { SPOTS, TIERS } from "./motors.js";
import { PARTS, TRAY, placements } from "./parts.js";
import { WIRE, wiring } from "./wiring.js";

const V = THREE.Vector3, q = 0.001;
const slab = (half, r, h, hole = 0) => {
  const s = new THREE.Shape(), a = half - r; s.moveTo(-a, -half).lineTo(a, -half).absarc(a, -a, r, -Math.PI / 2, 0).lineTo(half, a).absarc(a, a, r, 0, Math.PI / 2).lineTo(-a, half).absarc(-a, a, r, Math.PI / 2, Math.PI).lineTo(-half, -a).absarc(-a, -a, r, Math.PI, Math.PI * 1.5);
  if (hole) { const i = half - hole, b = i - (r - hole), k = r - hole, p = new THREE.Path(); p.moveTo(-b, -i).lineTo(b, -i).absarc(b, -b, k, -Math.PI / 2, 0).lineTo(i, b).absarc(b, b, k, 0, Math.PI / 2).lineTo(-b, i).absarc(-b, b, k, Math.PI / 2, Math.PI).lineTo(-i, -b).absarc(-b, -b, k, Math.PI, Math.PI * 1.5); s.holes.push(p); }
  return new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 8 }).rotateX(-Math.PI / 2);
};
export const deskShape = () => slab(BENCH.half, BENCH.corner, 0.012).translate(0, -0.012, 0);

const paint = (g, hex) => { g = g.index ? g.toNonIndexed() : g; const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute("color", new THREE.BufferAttribute(a, 3)); g.deleteAttribute("uv"); return g; };
const box = (w, h, d, x, y, z, c) => paint(new THREE.BoxGeometry(w * q, h * q, d * q).translate(x * q, y * q, z * q), c);
const rod = (r, h, x, y, z, c, r2 = r) => paint(new THREE.CylinderGeometry(r * q, r2 * q, h * q, 20).translate(x * q, y * q, z * q), c);
// Each part around its own centre, in millimetres.
const PCB = 0x14532f, BLUE = 0x1c3f7a, BLACK = 0x1a1c20, STEEL = 0xb9c1ca, GOLD = 0xd0a63c, RED = 0xd2352c;
const DRAW = {
  box: (p) => [box(78, 3, 114, 0, 0, 0, 0x5b6570), ...[[-38, 0, 2, 114], [38, 0, 2, 114], [0, -56, 78, 2], [0, 56, 78, 2]].map(([x, z, w, d]) => box(w, 14, d, x, 6, z, 0x5b6570))],
  esp32: () => [box(28, 1.6, 52, 0, -4, 0, BLACK), box(18, 3, 18, 0, -1.5, -15, STEEL), box(8, 3, 6, 0, -1.7, 24, STEEL), box(2.5, 8, 38, -12, 0.4, 0, BLACK), box(2.5, 8, 38, 12, 0.4, 0, BLACK)],
  pca: () => [box(25.4, 1.6, 62.5, 0, -6, 0, BLUE), ...[0, 1, 2, 3].map((i) => box(9, 9, 10, 6, -0.6, -22 + i * 13, [0xe3b04b, RED, BLACK, 0xe3b04b][i])), box(10, 9, 8, -6, -0.6, 0, 0x2f62b8), box(6, 1.5, 10, -5, -4.4, -18, BLACK)],
  drv: () => [box(18, 1.6, 26, 0, -1.5, 0, BLUE), box(5, 1.4, 7, 0, 0, 0, BLACK), box(2.5, 3, 24, 7, 0.8, 0, BLACK)],
  ina: () => [box(20.4, 1.6, 25.6, 0, -1.5, 0, BLUE), box(3, 1.4, 5, -4, 0, 4, BLACK), box(8, 4.4, 8, 5, 0.4, -7, 0x2f62b8)],
  shunt: () => [box(3.2, 1, 6.3, 0, 0, 0, STEEL)],
  psu: (p) => [box(52, 33, 118, 0, 0, 0, BLACK), box(20, 0.6, 50, 0, 16.6, 0, 0xc5ccd4), box(3, 2, 3, 18, 16.6, 50, 0x43d17a)],
  buck: () => [box(14, 1.6, 46, 0, -4, 0, PCB), box(10, 6, 10, 0, -0.4, -4, BLACK), rod(3.5, 8, 0, 0.8, 12, STEEL), box(13, 6, 12, 0, -0.4, -17, STEEL)],
  cap: () => [rod(8, 29, 0, 0, 0, 0x23324f), rod(7.4, 1, 0, 14.8, 0, STEEL)],
  holder: () => [paint(new THREE.CylinderGeometry(0.007, 0.007, 0.024, 16).rotateX(Math.PI / 2), BLACK)], fuse: () => [paint(new THREE.CylinderGeometry(0.0012, 0.0012, 0.02, 10).rotateX(Math.PI / 2), 0xdfe9f2)],
  jetson: () => [box(100, 1.8, 79, 0, -9, 0, BLACK), box(68, 14, 45, 8, 0, 0, 0x2b2f35), ...Array.from({ length: 9 }, (_, i) => box(66, 3, 1.4, 8, 8.4, -20 + i * 5, 0x8b939c)), rod(17, 1.2, 8, 10, 0, 0x101215), box(14, 13, 16, -43, -1.6, -28, STEEL), box(14, 15, 14, -43, -0.6, -8, STEEL), box(14, 15, 14, -43, -0.6, 9, STEEL), box(14, 8, 9, -43, -4, 27, BLACK), box(50, 8, 5, 10, -4, 35, BLACK)],
  nvme: () => [box(80, 1.6, 22, 0, 0, 0, PCB), box(30, 1.4, 18, 14, -1, 0, BLACK), box(16, 1.4, 18, -20, -1, 0, BLACK)],
  hub: () => [box(107, 24, 48, 0, 0, 0, 0x23262b), ...Array.from({ length: 7 }, (_, i) => box(6, 1, 14, -42 + i * 14, 12.4, 6, STEEL)), ...Array.from({ length: 7 }, (_, i) => box(5, 1.4, 5, -42 + i * 14, 12.4, -12, 0x35b8c9))],
  camera: () => [box(25, 24, 2, 0, 0, -3, PCB), box(9, 9, 5, 0, 0, 1, BLACK), paint(new THREE.CylinderGeometry(0.003, 0.0035, 0.003, 16).rotateX(Math.PI / 2).translate(0, 0, 0.0045), 0x35508a)],
};

export class Bay {
  constructor(world) {
    this.world = world; this.group = new THREE.Group(); this.inside = new THREE.Group(); this.on = null; this.spots = placements(); const inner = [], outer = [], m = new THREE.Matrix4(), e = new THREE.Euler();
    for (const p of this.spots) { if (!DRAW[p.part]) continue; m.makeRotationFromEuler(e.set(p.pitch || 0, p.yaw, 0, "YXZ")).setPosition(p.x, p.y, p.z); const under = p.y < 0; for (const g of DRAW[p.part](p)) (under ? inner : outer).push(g.applyMatrix4(m)); }
    outer.push(rod(3, 330, 0, 165, -246, 0x8b939c), rod(16, 5, 0, 2.5, -238, 0x3a4048)); // camera mast
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.15 }), flat = (l) => new THREE.Mesh(mergeGeometries(l), mat);
    // Plates that carry the motors, one per tier and arm.
    const plate = new THREE.MeshStandardMaterial({ color: 0xaeb9c5, transparent: true, opacity: 0.3, depthWrite: false, roughness: 0.6 }), sheets = [];
    for (const b of ARM_BASES) { const a = -Math.atan2(b.z, b.x); TIERS.forEach((y, t) => { const u = SPOTS[t].map((s) => s[0]), lo = t === 2 ? -0.018 : 0.016, hi = t === 2 ? 0.062 : Math.max(...u) + 0.036; sheets.push(new THREE.BoxGeometry(hi - lo, 0.002, 0.146).translate((hi + lo) / 2, y - 0.0134, 0).rotateY(a).translate(b.x, 0, b.z)); for (const v of [-0.07, 0.07]) sheets.push(new THREE.BoxGeometry(0.004, 0.034, 0.004).translate(hi - 0.004, y - 0.0134 + (t ? 0.017 : 0), v).rotateY(a).translate(b.x, 0, b.z)); }); }
    const deep = -0.012 - TRAY.floor, wall = new THREE.MeshStandardMaterial({ color: 0x3a434e, roughness: 0.8, side: THREE.DoubleSide }); this.wall = wall;
    const floor = new THREE.Mesh(slab(TRAY.half, BENCH.corner, TRAY.wall).translate(0, TRAY.floor - TRAY.wall, 0), wall.clone()); this.sides = new THREE.Mesh(slab(TRAY.half, BENCH.corner, deep, TRAY.wall).translate(0, TRAY.floor, 0), wall);
    this.inside.add(flat(inner), new THREE.Mesh(mergeGeometries(sheets), plate), this.wires()); this.group.add(this.inside, floor, this.sides, flat(outer));
    this.glow = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.45, depthTest: false }), 48); this.glow.frustumCulled = false; this.glow.renderOrder = 6; this.glow.count = 0; this.group.add(this.glow);
    this.m = m; this.r = new THREE.Quaternion(); this.e = e; this.p = new V(); this.s = new V();
  }
  /** Wires in one mesh, coloured by job, and the channels that hold them. */
  wires() {
    const { wires, channels } = wiring(), SIDES = 6, up = new V(0, 1, 0), t = new V(), last = new V(), u = new V(), w = new V(), turn = new THREE.Quaternion(), tubes = wires.map((k) => {
      const n = k.points.length, P = new Float32Array(n * SIDES * 3), N = new Float32Array(n * SIDES * 3), C = new Float32Array(n * SIDES * 3), idx = [], c = new THREE.Color(WIRE[k.kind]), p = k.points.map((v) => new V(...v));
      for (let i = 0; i < n; i++) {
        t.subVectors(p[Math.min(n - 1, i + 1)], p[Math.max(0, i - 1)]).normalize(); if (i) u.applyQuaternion(turn.setFromUnitVectors(last, t)); else u.crossVectors(t, Math.abs(t.y) > 0.9 ? new V(1, 0, 0) : up).normalize(); last.copy(t); w.crossVectors(t, u); // carry the frame along, so corners do not pinch
        for (let s = 0; s < SIDES; s++) { const a = (s / SIDES) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), at = (i * SIDES + s) * 3; ["x", "y", "z"].forEach((d, m) => { N[at + m] = u[d] * x + w[d] * y; P[at + m] = p[i][d] + N[at + m] * WIRE.radius; }); C.set([c.r, c.g, c.b], at); if (i < n - 1) { const b = i * SIDES + s, e = i * SIDES + ((s + 1) % SIDES); idx.push(b, b + SIDES, e, e, b + SIDES, e + SIDES); } }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); g.setAttribute("color", new THREE.BufferAttribute(C, 3)); g.setIndex(idx); return g;
    });
    const rails = channels.flatMap((c) => { const along = c.long === "x", len = (along ? c.w : c.d) / q, wide = (along ? c.d : c.w) / q, y = TRAY.floor / q, at = (l, a, h, d, up2, hex) => (along ? box(l, h, a, c.x / q, y + up2, c.z / q + d, hex) : box(a, h, l, c.x / q + d, y + up2, c.z / q, hex));
      return [at(len, wide, 1.4, 0, 0.7, 0x20252c), at(len, 0.8, 5, wide / 2, 2.5, 0x394350), at(len, 0.8, 5, -wide / 2, 2.5, 0x394350)]; });
    const group = new THREE.Group(); group.add(new THREE.Mesh(mergeGeometries(tubes), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, side: THREE.DoubleSide })), new THREE.Mesh(mergeGeometries(rails), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }))); return group;
  }
  setOpen(on) { this.inside.visible = on; Object.assign(this.wall, { transparent: on, opacity: on ? 0.16 : 1, depthWrite: !on, needsUpdate: true }); }
  /** Make one kind of part glow, or none. */
  show(id) { this.on = PARTS.some((p) => p.id === id) && id !== this.on ? id : null; return this.on; }
  update(time) {
    const id = this.on; let n = 0; if (!id) { this.glow.count = 0; return; }
    const put = (x, y, z, w, h, d, r) => { if (n < 48) this.glow.setMatrixAt(n++, this.m.compose(this.p.set(x, y, z), r || this.r.identity(), this.s.set(w, h, d))); }, pad = 0.004;
    for (const p of this.spots) if (p.part === id) put(p.x, p.y, p.z, p.w + pad, p.h + pad, p.d + pad, this.r.setFromEuler(this.e.set(p.pitch || 0, p.yaw, 0, "YXZ")));
    if (!n) for (const a of this.world.arms) {
      const P = a.pose, along = (d) => P.cap.map((v, i) => v + P.axis[i] * d);
      if (id === "ball") P.points.slice(0, 8).forEach((v) => put(...v, 0.014, 0.014, 0.014)); else if (id === "line") P.points.slice(0, 8).forEach((v) => put(...v, 0.024, 0.016, 0.024)); else if (["shift", "n20", "bearing", "switch", "pin"].includes(id)) put(...along(id === "pin" ? 0.03 : 0.012), 0.032, 0.03, 0.032); else if (id === "screw") put(a.base.x, a.base.y, a.base.z, 0.04, 0.012, 0.04); else if (id === "signal" || id === "rail") put(a.base.x * 1.7, TRAY.floor + 0.05, a.base.z * 1.7, 0.12, 0.08, 0.12);
    }
    this.glow.count = n; this.glow.instanceMatrix.needsUpdate = true; this.glow.material.opacity = 0.35 + 0.2 * Math.sin(time * 5);
  }
}
