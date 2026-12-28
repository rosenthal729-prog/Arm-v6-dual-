// Draws the small models from the shape pieces in models.js, and lets the finished ones move: gears, sails, wheels and lamp.
import * as THREE from "three";
import { DEG } from "./config.js";
import { MODULE } from "./models.js";

const MM = 0.001, V = (x, y, z) => new THREE.Vector3(x, y, z), paints = new Map();
const paint = (p) => { const key = `${p.c}${!!p.glow}`; if (!paints.has(key)) paints.set(key, new THREE.MeshStandardMaterial({ color: p.c, roughness: p.c === "#b9c0c7" ? 0.35 : 0.65, metalness: p.c === "#b9c0c7" ? 0.6 : 0.05, ...(p.glow ? { emissive: p.c, emissiveIntensity: 0.6 } : {}) })); return paints.get(key); };
const rod = (a, b, r) => { const d = b.clone().sub(a), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 10)); m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); return m; };
/** Straight-sided teeth. depth is negative for a ring gear, whose teeth point inward. */
function toothed(teeth, inward) {
  const r = (teeth * MODULE) / 2, up = MODULE * 0.9 * (inward ? -1 : 1), down = -MODULE * 1.1 * (inward ? -1 : 1), step = (Math.PI * 2) / teeth, pts = [];
  for (let i = 0; i < teeth; i++) for (const [a, h] of [[-0.36, down], [-0.14, up], [0.14, up], [0.36, down]]) { const t = (i + a) * step; pts.push([(r + h) * Math.cos(t), (r + h) * Math.sin(t)]); } return pts;
}
const trace = (S, pts) => { const s = new S(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return s; };
const circle = (S, r) => { const s = new S(); s.absarc(0, 0, r, 0, Math.PI * 2, false); return s; };
function geometry(p) {
  if (p.k === "box") return new THREE.BoxGeometry(p.w, p.y1 - p.y0, p.d).translate(0, (p.y0 + p.y1) / 2, 0);
  if (p.k === "cyl") return p.hole ? new THREE.LatheGeometry([[p.hole, p.y0], [p.r, p.y0], [p.r, p.y1], [p.hole, p.y1], [p.hole, p.y0]].map((v) => new THREE.Vector2(...v)), 48).toNonIndexed() : new THREE.CylinderGeometry(p.top ?? p.r, p.r, p.y1 - p.y0, 40).translate(0, (p.y0 + p.y1) / 2, 0);
  if (p.k === "gear") { const s = p.outer ? circle(THREE.Shape, p.outer) : trace(THREE.Shape, toothed(p.teeth)); if (p.outer) s.holes.push(trace(THREE.Path, toothed(p.teeth, true))); else if (p.hole) s.holes.push(circle(THREE.Path, p.hole)); return new THREE.ExtrudeGeometry(s, { depth: p.y1 - p.y0, bevelEnabled: false, curveSegments: 40 }).rotateZ(p.phase || 0).rotateX(-Math.PI / 2).translate(0, p.y0, 0); }
  if (p.k === "roof") return new THREE.ExtrudeGeometry(trace(THREE.Shape, [[-p.d / 2, p.y0], [p.d / 2, p.y0], [0, p.y1]]), { depth: p.w, bevelEnabled: false }).translate(0, 0, -p.w / 2).rotateY(Math.PI / 2);
  if (p.k === "wheel") { const g = new THREE.CylinderGeometry(p.r, p.r, p.long, 36); return p.along === "x" ? g.rotateZ(Math.PI / 2) : g.rotateX(Math.PI / 2); }
}
function piece(p) {
  const g = new THREE.Group(), add = (geo, c = p) => { const m = new THREE.Mesh(geo, paint(c)); g.add(m); return m; };
  if (p.k === "blade") for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2, arm = new THREE.Group(); arm.rotation.x = a; for (const [w, h, y, z, c] of [[1.2, p.long, p.long / 2, 0, "#a8713f"], [0.5, p.long - 5, p.long / 2 + 2.3, 2.6, p.c]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, c === p.c ? 4 : 1.4), paint({ c })); m.position.set(0, y, z); arm.add(m); } g.add(arm); }
  else { add(geometry(p)); if (p.k === "wheel" && p.hub) for (const z of [-1, 1]) { const m = add(new THREE.CylinderGeometry(p.r * 0.45, p.r * 0.45, 0.6, 20).rotateX(Math.PI / 2), { c: p.hub }); m.position.z = z * (p.long / 2 + 0.1); add(new THREE.BoxGeometry(p.r * 1.3, 1, 0.5), { c: p.hub }).position.z = z * (p.long / 2 + 0.1); } }
  g.position.set(p.x || 0, p.y || 0, p.z || 0); return g;
}
const SPIN = { mill: ["x", 1.6], wheel: ["z", 5], lamp: ["y", 2.2] };

export const modelArt = {
  load: (ready) => ready(),
  part(type, kit) {
    const g = new THREE.Group(), t = kit.types[type], inner = new THREE.Group(); inner.scale.setScalar(MM); inner.position.y = -t.foot; g.add(inner); g.userData.spin = [];
    if (type === "driver") { const r = (a, b, y0, y1) => inner.add(piece({ k: "cyl", r: a, top: b, y0, y1, c: "#b9c0c7" })); r(0.5, 0.5, 0, 3); r(1.1, 1.1, 3, 22); r(7, 7, 22, 24); return g; }
    for (const p of t.shape) { const m = piece(p); inner.add(m); if (SPIN[p.spin]) g.userData.spin.push([m, ...SPIN[p.spin]]); } return g;
  },
  /** The handle comes off once the part locks. Rings carry it on three legs, so their middle stays open. */
  handle(type, kit, material) {
    const g = new THREE.Group(), { foot, stem, legs, over, tool } = kit.types[type], y = (v) => v - foot; g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.011, 20)));
    if (tool) g.add(rod(V(0, 0, 0), V(0, y(0.024), 0), 0.0025));
    else if (legs) { const top = Math.max(...kit.types[type].solids.map((s) => s.y1)), h = -0.0065; g.add(rod(V(0, 0, 0), V(0, h, 0), 0.0015)); for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.3, x = legs * Math.cos(a), z = legs * Math.sin(a); g.add(rod(V(0, h, 0), V(x, h, z), 0.0009), rod(V(x, h + 0.0009, z), V(x, y(top), z), 0.0009)); } }
    else g.add(rod(V(0, 0, 0), V(0, y(over || stem), 0), 0.0015));
    for (const m of g.children) m.material = material; return g;
  },
  /** Screws travel with the part they hold down, and sink as they are turned. */
  extras(view, o, g) {
    view.screws ??= []; (view.build.kit.screws || []).forEach((k, i) => { const s = view.build.kit.slots[k.slot]; if (s.type !== o.type) return; const m = new THREE.Group(); m.scale.setScalar(MM); m.add(piece({ k: "cyl", r: 0.9, y0: 0, y1: 4.8, c: "#b9c0c7" }), piece({ k: "cyl", r: 2.1, y0: 4.8, y1: 6, c: "#b9c0c7" }), piece({ k: "box", w: 3.4, d: 0.6, y0: 5.9, y1: 6.05, c: "#39424d" })); m.position.set(k.x - s.x, 0, k.z - s.z); g.add(m); view.screws.push({ m, i, k, s, o }); });
  },
  furniture(group, kit, material) {
    for (const r of kit.rack) if (r.type === "driver") { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.006, 0.012, 24, 1, true), material); m.position.set(r.x, 0.006, r.z); group.add(m); }
    const first = kit.slots[0], up = first.y - kit.types[first.type].foot; if (up > 0.001) for (const x of [-0.006, 0.006]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.004, up, 0.014), material); m.position.set(first.x + x, up / 2, first.z); group.add(m); } // a stand holds the first part up
  },
  after(view, dt) {
    const b = view.build; for (const { m, i, k, s, o } of view.screws || []) { m.position.y = k.foot - s.y + k.rise * (1 - b.turned[i]) - (o.locked === null ? s.proud : b.proud[s.index]); m.rotation.y = -b.turned[i] * k.turns * Math.PI * 2; }
    if (!b.done) return; view.angle = (view.angle || 0) + dt; const t = view.angle;
    for (const g of view.meshes.values()) for (const [m, axis, speed] of g.userData.art?.userData.spin || []) m.rotation[axis] = t * speed;
    if (b.kit.spin !== "gears") return; const sun = t * 1.5, carrier = (sun * 9) / 48, planet = carrier - ((sun - carrier) * 9) / 15; // the ring stands still, so the carrier turns 5.3 times slower than the sun
    for (const o of b.world.objects) { const art = view.meshes.get(o.id).userData.art; if (!art) continue; if (o.type === "sun") art.rotation.y = sun; if (o.type === "carrier") art.rotation.y = carrier; if (o.type !== "planet") continue; art.rotation.y = planet; const c = Math.cos(carrier), s = Math.sin(carrier), x = o.pos.x * c + o.pos.z * s - o.pos.x, z = -o.pos.x * s + o.pos.z * c - o.pos.z, C = Math.cos(-o.yaw * DEG), S = Math.sin(-o.yaw * DEG); art.position.set(x * C + z * S, 0, -x * S + z * C); }
  },
};
