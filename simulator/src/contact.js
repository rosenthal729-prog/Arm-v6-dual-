// Real contact for a build kit: claws, arms and carried parts stop when they touch something, and loose parts land on what is below them.
// Every part is a few simple solids. Moving things are tested by points on their surface, so thin gaps under about half a millimetre are not seen.
import { ARM, DEG } from "./config.js";
import { MAST } from "./parts.js";
import { contactGrip } from "./claw.js";
import { heldBy } from "./world.js";

const TOL = 0.0004, DIRS = Array.from({ length: 12 }, (_, i) => [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)]);
// Outer radius of the claw, measured from the model at heights above the fingertips: open, and closed on an 8 mm handle.
const CLAW = [[0.0005, 0.0126, 0.007], [0.005, 0.0136, 0.011], [0.0095, 0.0176, 0.0155], [0.014, 0.0216, 0.02], [0.02, 0.025, 0.025], [0.027, 0.0265, 0.0265], [0.044, 0.0266, 0.0266]];
const HOLD = contactGrip(0.004);

/** How deep a point is inside a solid, in metres. Negative means outside. */
function inside(s, x, y, z) {
  let d = Math.min(y - s.y0, s.y1 - y); if (d < -TOL) return d; x -= s.x || 0; z -= s.z || 0;
  if (s.w) d = Math.min(d, s.w - Math.abs(x), s.d - Math.abs(z)); else d = Math.min(d, s.r - Math.hypot(x, z));
  return s.hole ? Math.min(d, Math.hypot(x, z) - s.hole) : d;
}
/** Points on the surface of a list of solids. */
function skin(solids) {
  const out = []; for (const s of solids) for (const y of s.y1 - s.y0 > 0.012 ? [s.y0, (s.y0 + s.y1) / 2, s.y1] : [s.y0, s.y1]) {
    const x = s.x || 0, z = s.z || 0; if (s.w) for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]]) out.push([x + a * s.w, y, z + b * s.d]); else if (s.r < 0.002) out.push([x, y, z]); else for (const [c, n] of DIRS) out.push([x + c * s.r, y, z + n * s.r]);
  } return out;
}
const reach = (solids) => Math.max(...solids.map((s) => Math.hypot(s.x || 0, s.z || 0) + (s.w ? Math.hypot(s.w, s.d) : s.r)));

export class Contact {
  constructor(world, kit) {
    this.world = world; this.shapes = {};
    for (const [type, t] of Object.entries(kit.types)) {
      const bare = t.solids, posts = (t.grips || [{ x: 0, z: 0 }]).flatMap((g) => [{ ...g, r: t.radius, y0: t.foot - 0.0055, y1: t.foot + 0.0055 }, { ...g, r: 0.0015, y0: t.tool ? t.foot - 0.006 : t.handle?.[0] ?? 0.004, y1: t.foot }]), full = [...bare, ...posts];
      this.shapes[type] = { bare: { solids: bare, points: skin(bare), r: reach(bare), top: Math.max(...bare.map((s) => s.y1)) }, full: { solids: full, points: skin(full), r: reach(full), top: Math.max(...full.map((s) => s.y1)) } };
    }
    const post = (x, z, r, h, name) => ({ name, x, z, yaw: 0, y: 0, shape: { solids: [{ r, y0: 0, y1: h }], points: [], r, top: h } });
    this.stands = world.arms.map((a) => post(a.base.x, a.base.z, 0.024, a.base.y, `the stand of arm ${a.index + 1}`)); this.mast = post(-MAST, -MAST, 0.004, 0.33, "the camera mast"); this.names = Object.fromEntries(Object.entries(kit.types).map(([k, t]) => [k, `the ${t.name.toLowerCase()}`]));
  }
  shape(o) { return this.shapes[o.type][o.locked === null ? "full" : "bare"]; }
  /** Everything solid that this arm could run into, apart from the arms themselves. */
  things(arm, own) {
    const list = [this.mast, ...this.stands.filter((_, i) => own || i !== arm.index)]; if (this.world.solo) return list;
    for (const o of this.world.objects) if (!heldBy(o, arm.index)) list.push({ name: this.names[o.type], x: o.pos.x, z: o.pos.z, y: o.pos.y - o.foot, yaw: o.yaw, shape: this.shape(o) }); return list;
  }
  points(list, at, things, worst) {
    for (const t of things) {
      const dx = at.x - t.x, dz = at.z - t.z; if (Math.hypot(dx, dz) > at.r + t.shape.r || at.low > t.y + t.shape.top || at.high < t.y) continue; const c = Math.cos(t.yaw * DEG), s = Math.sin(t.yaw * DEG);
      for (const [x, y, z] of list) { const px = x - t.x, pz = z - t.z, lx = px * c - pz * s, lz = px * s + pz * c; for (const k of t.shape.solids) { const d = inside(k, lx, y - t.y, lz); if (d > worst.depth) { worst.depth = d; worst.who = t.name; } } }
    } return worst;
  }
  /** How deep the claw would be in a stand or the camera mast in a pose. */
  fixed(arm, pose) { const all = this.things; this.things = () => [this.mast, ...this.stands.filter((_, i) => i !== arm.index)]; const d = this.test(arm, pose).depth; this.things = all; return d; }
  /** The deepest contact of this arm's claw and load in a pose. */
  test(arm, pose) {
    const worst = { depth: 0, who: null }, { tip, axis } = pose, k = Math.min(1, arm.grip / HOLD), o = arm.holding && this.world.object(arm.holding), around = this.things(arm, false), pts = [];
    for (const [h, open, shut] of CLAW) { const r = open + (shut - open) * k, x = tip[0] - axis[0] * h, y = tip[1] - axis[1] * h, z = tip[2] - axis[2] * h; for (const [c, n] of DIRS) pts.push([x + r * c, y, z + r * n]); }
    this.points(pts, { x: tip[0], z: tip[2], r: 0.04, low: Math.min(tip[1], pose.cap[1]), high: Math.max(tip[1], pose.cap[1]) }, around, worst);
    if (!o || o.mate) return worst; const at = this.world.heldAt(arm, o, pose); return at ? this.load(o, at, arm, worst) : worst;
  }
  /** The deepest contact of a carried part at a place and heading. */
  load(o, at, arm, worst = { depth: 0, who: null }) {
    const shape = this.shape(o), c = Math.cos(at.yaw * DEG), s = Math.sin(at.yaw * DEG), y0 = at.y - o.foot, list = shape.points.map(([x, y, z]) => [at.x + x * c + z * s, y0 + y, at.z - x * s + z * c]);
    this.points(list, { x: at.x, z: at.z, r: shape.r, low: y0, high: y0 + shape.top }, this.things(arm, true), worst);
    for (const b of this.world.arms) { if (b === arm || b.index === o.also || b.index === o.heldBy || this.world.solo) continue; const P = [...b.pose.points, b.pose.tip]; for (let i = 0; i < P.length - 1; i++) { // the load against the other arms
      const a = P[i], e = P[i + 1], far = Math.hypot((a[0] + e[0]) / 2 - at.x, (a[2] + e[2]) / 2 - at.z); if (far > shape.r + 0.05) continue; const v = [e[0] - a[0], e[1] - a[1], e[2] - a[2]], l = v[0] ** 2 + v[1] ** 2 + v[2] ** 2, r = i === P.length - 2 ? 0.021 : ARM.tubeRadius;
      for (const p of list) { const u = Math.min(1, Math.max(0, ((p[0] - a[0]) * v[0] + (p[1] - a[1]) * v[1] + (p[2] - a[2]) * v[2]) / l)), d = r - Math.hypot(p[0] - a[0] - v[0] * u, p[1] - a[1] - v[1] * u, p[2] - a[2] - v[2] * u); if (d > worst.depth) { worst.depth = d; worst.who = `arm ${b.index + 1}`; } } } }
    return worst;
  }
  /** Name of what stops this move, or null. A move that backs out of a contact is always allowed. */
  moving(arm, pose) { const then = this.test(arm, pose); if (then.depth < TOL) return null; const now = this.test(arm, arm.drivePose); return then.depth > now.depth + 1e-7 ? then.who : null; }
  /** Height of the surface below a loose part. */
  restUnder(o) {
    const low = o.pos.y - o.foot; if (low < 1e-6) return 0; const shape = this.shape(o), c = Math.cos(o.yaw * DEG), s = Math.sin(o.yaw * DEG); let y = 0;
    for (const b of this.world.objects) { if (b === o || b.heldBy !== null) continue; const B = this.shape(b), base = b.pos.y - b.foot; if (Math.hypot(b.pos.x - o.pos.x, b.pos.z - o.pos.z) > B.r + shape.r) continue; const C = Math.cos(b.yaw * DEG), S = Math.sin(b.yaw * DEG);
      for (const [x, py, z] of shape.points) { const wx = o.pos.x + x * c + z * s - b.pos.x, wz = o.pos.z - x * s + z * c - b.pos.z, lx = wx * C - wz * S, lz = wx * S + wz * C; for (const k of B.solids) { const top = base + k.y1 - py; if (top > y && top <= low + 0.0015 && inside(k, lx, k.y1 - 1e-6, lz) >= 0) y = top; } } }
    return y;
  }
}
