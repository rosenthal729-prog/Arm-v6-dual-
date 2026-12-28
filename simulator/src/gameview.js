// Draws the board games: the board, the pieces with their pick-up handles, and lights on the squares that matter.
import * as THREE from "three";
import { DEG } from "./config.js";
import { PIECE } from "./play.js";

const MM = 0.001, tab = new THREE.MeshStandardMaterial({ color: 0xe5762a, roughness: 0.6 }), GOLD = "#d9a531";
const GLYPH = { pawn: "♟", knight: "♞", bishop: "♝", rook: "♜", queen: "♛", king: "♚", crowned: "♛" };
/** The board is a flat print, so nothing gets in the claws' way. */
function boardArt(game) {
  const b = game.board, half = (b.kind === "squares" ? (b.n * b.pitch) / 2 : b.kind === "lines" ? (b.n * b.pitch) / 2 : 3.6 * b.pitch) + 5, S = 1024, cv = document.createElement("canvas"); cv.width = cv.height = S; const g = cv.getContext("2d"), k = S / (2 * half), at = (v) => (v + half) * k;
  g.fillStyle = b.kind === "squares" ? "#3a2f27" : b.light; g.fillRect(0, 0, S, S); g.font = `600 ${3.4 * k}px system-ui`; g.textAlign = "center"; g.textBaseline = "middle";
  if (b.kind === "squares") { const h = (b.n * b.pitch) / 2; for (let y = 0; y < b.n; y++) for (let x = 0; x < b.n; x++) { g.fillStyle = (x + y) % 2 ? b.light : b.dark; g.fillRect(at(-h + x * b.pitch), at(h - (y + 1) * b.pitch), b.pitch * k + 1, b.pitch * k + 1); } g.fillStyle = "#d9cbb2"; for (let i = 0; i < b.n; i++) { const c = -h + (i + 0.5) * b.pitch; g.fillText("ABCDEFGH"[i], at(c), at(h + 2.6)); g.fillText(i + 1, at(-h - 2.6), at(-c)); } }
  g.strokeStyle = b.dark; g.lineWidth = 1.4 * k; g.lineCap = "round"; const line = (x, y, u, v) => { g.beginPath(); g.moveTo(at(x), at(y)); g.lineTo(at(u), at(v)); g.stroke(); };
  if (b.kind === "lines") for (const v of [-b.pitch / 2, b.pitch / 2]) { const e = 1.45 * b.pitch; line(v, -e, v, e); line(-e, v, e, v); }
  if (b.kind === "morris") { for (const l of game.lines) { const [p, , q] = l.map((c) => game.points[c]); line(p[0] * b.pitch, -p[1] * b.pitch, q[0] * b.pitch, -q[1] * b.pitch); } g.fillStyle = b.dark; for (const [x, y] of game.points) { g.beginPath(); g.arc(at(x * b.pitch), at(-y * b.pitch), 2 * k, 0, 7); g.fill(); } }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * half * MM, 2 * half * MM), new THREE.MeshStandardMaterial({ map: tex, color: 0xc8c8c8, roughness: 0.8 })); m.rotation.x = -Math.PI / 2; m.position.y = 0.0005; return m;
}
const caps = new Map();
/** The top of a handle shows what the piece is, because that is what you see from above. */
function capOf(face, side) {
  if (!GLYPH[face]) return null; const key = face + side; if (!caps.has(key)) { const c = document.createElement("canvas"); c.width = c.height = 96; const g = c.getContext("2d"); g.fillStyle = side > 0 ? "#fbf7ec" : "#1f1611"; g.fillRect(0, 0, 96, 96); g.fillStyle = side > 0 ? "#33241c" : "#f4ecd9"; g.font = "76px 'DejaVu Sans', 'Segoe UI Symbol', 'Apple Symbols', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(`${GLYPH[face]}\ufe0e`, 48, 52); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; caps.set(key, new THREE.MeshBasicMaterial({ map: t })); }
  const m = new THREE.Mesh(new THREE.CircleGeometry(PIECE.peg - 0.0001, 24), caps.get(key)); m.rotation.x = -Math.PI / 2; m.position.y = 0.0056; return m;
}
const TURNED = { // outlines, radius and height in millimetres, turned on a lathe
  pawn: [[6, 0], [6, 2], [3.4, 4], [2.4, 7.5], [3.6, 9], [3.6, 11], [1.5, 12.5]], bishop: [[6, 0], [6, 2.4], [3.6, 4.4], [2.6, 9], [4, 10], [3.8, 13], [1.5, 16.4]], rook: [[6, 0], [6, 2.6], [4, 4.4], [3.6, 10], [4.5, 11.4], [4.5, 13], [1.5, 13]],
  queen: [[6, 0], [6, 2.6], [3.6, 5], [2.8, 10], [4.5, 15], [3.4, 16], [1.5, 16.4]], king: [[6, 0], [6, 2.6], [3.8, 5], [3.2, 11], [4.5, 13.4], [4.2, 15], [1.5, 16.4]], man: [[6, 0], [6, 4], [5.2, 4.6], [1.5, 4.6]], crowned: [[6, 0], [6, 8], [5.2, 8.6], [1.5, 8.6]], stone: [[4.6, 0], [6, 1.4], [6, 3.4], [4.4, 5.2], [1.5, 5.8]],
  knight: [[6, 0], [6, 2.4], [4, 4.2], [1.5, 4.2]], fox: [[6, 0], [6, 1.6], [4.4, 5], [3.2, 9], [3.4, 11], [1.5, 13]], goose: [[4, 0], [5.8, 2], [5.6, 5], [3, 7.4], [1.5, 8]],
};
function pieceArt(game, o) {
  const g = new THREE.Group(), body = new THREE.Group(), color = game.colours[o.side], mat = new THREE.MeshStandardMaterial({ color, roughness: 0.5 }), add = (geo, x = 0, y = 0, z = 0, m = mat) => { const k = new THREE.Mesh(geo, m); k.position.set(x, y, z); body.add(k); return k; };
  body.scale.setScalar(MM); body.position.y = -PIECE.foot; g.add(body); const f = o.face, out = TURNED[f]; if (out) add(new THREE.LatheGeometry([[0.01, 0], ...out].map(([x, y]) => new THREE.Vector2(x, y)), 36));
  if (f === "rook") for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; add(new THREE.BoxGeometry(1.8, 2, 1.8), 3.5 * Math.cos(a), 14, 3.5 * Math.sin(a)); }
  if (f === "queen") for (let i = 0; i < 7; i++) { const a = (i * Math.PI * 2) / 7; add(new THREE.SphereGeometry(0.8, 10, 8), 4.2 * Math.cos(a), 15.6, 4.2 * Math.sin(a), new THREE.MeshStandardMaterial({ color: GOLD, metalness: 0.5, roughness: 0.4 })); }
  if (f === "king" || f === "crowned") { const y = f === "king" ? 14 : 6.4, r = f === "king" ? 4.5 : 6; const m = add(new THREE.TorusGeometry(r, 0.7, 8, 36), 0, y, 0, new THREE.MeshStandardMaterial({ color: GOLD, metalness: 0.5, roughness: 0.4 })); m.rotation.x = Math.PI / 2; }
  if (f === "knight") { const z = o.side > 0 ? -1 : 1, neck = add(new THREE.BoxGeometry(3.4, 10, 4.4), 0, 8.6, -z * 0.6); neck.rotation.x = z * 0.22; const head = add(new THREE.BoxGeometry(3.2, 3.6, 7), 0, 13, z * 1.6); head.rotation.x = z * 0.35; for (const x of [-1, 1]) add(new THREE.ConeGeometry(0.8, 2.4, 6), x, 15.6, -z * 1); }
  if (f === "cross") for (const a of [45, -45]) add(new THREE.BoxGeometry(12, 4, 2.6), 0, 2, 0).rotation.y = a * DEG;
  if (f === "nought") { const m = add(new THREE.TorusGeometry(4.6, 1.4, 10, 36), 0, 1.6, 0); m.rotation.x = Math.PI / 2; m.scale.z = 1.3; const bar = add(new THREE.BoxGeometry(9, 1.2, 1.6), 0, 2, 0); bar.position.y = 1.4; }
  if (f === "fox") { for (const x of [-2, 2]) add(new THREE.ConeGeometry(1.3, 3.4, 8), x, 12.6, 0); const n = add(new THREE.ConeGeometry(1.7, 4.4, 12), 0, 9.6, -4); n.rotation.x = -Math.PI / 2; }
  if (f === "goose") { const n = add(new THREE.CylinderGeometry(1, 1.3, 6, 12), 0, 8.6, 3.6); n.rotation.x = 0.2; add(new THREE.SphereGeometry(1.6, 14, 10), 0, 12, 4.2); const b = add(new THREE.ConeGeometry(0.8, 2.4, 8), 0, 11.8, 6.4, tab); b.rotation.x = Math.PI / 2; }
  const low = out ? out.at(-1)[1] : 3, h = PIECE.foot / MM - 5 - low; const grip = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).lerp(new THREE.Color(0x9aa3ad), 0.18), roughness: 0.6 }); add(new THREE.CylinderGeometry(1.5, 1.5, h, 12), 0, low + h / 2, 0, grip); // stem, then the handle
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(PIECE.peg, PIECE.peg, 0.011, 20), grip)); const cap = capOf(f, o.side); if (cap) g.add(cap); g.userData.face = f; return g;
}

export class GameView {
  constructor(table) {
    this.build = table; this.group = new THREE.Group(); this.meshes = new Map(); this.group.add((this.board = boardArt(table.game))); this.pads = [];
    this.pad = (i) => (this.pads[i] ??= (() => { const m = new THREE.Mesh(new THREE.RingGeometry(0.0062, 0.0074, 32), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9 })); m.rotation.x = -Math.PI / 2; m.position.y = 0.0009; this.group.add(m); return m; })());
  }
  update(turnOf) {
    const b = this.build; for (const o of b.world.objects) { let g = this.meshes.get(o.id); if (!g || g.userData.face !== o.face) { g?.removeFromParent(); g = pieceArt(b.game, o); this.meshes.set(o.id, g); this.group.add(g); } g.position.set(o.pos.x, o.pos.y, o.pos.z); turnOf(o, g); }
    const l = b.lights(); let n = 0; for (const [list, color] of [[l.last, 0x35b8c9], [l.pick, 0xe5a62e], [l.go, 0x4fd28a], [b.over?.line || [], 0x4fd28a]]) for (const c of list) { const m = this.pad(n++), p = b.game.cells[c]; m.visible = true; m.position.x = p.x; m.position.z = p.z; m.material.color.setHex(color); } for (; n < this.pads.length; n++) this.pads[n].visible = false;
  }
  /** The square a ray points at: through the piece it hits first, or on the board itself. */
  pick(ray) {
    const b = this.build, hit = ray.intersectObjects([this.board, ...this.meshes.values()], true)[0]; if (!hit) return -1; let g = hit.object; while (g.parent && g.parent !== this.group) g = g.parent;
    for (const [id, m] of this.meshes) if (m === g) { const o = b.world.object(id); return b.cellOf(o.pos); } return b.cellOf(this.group.worldToLocal(hit.point.clone()), b.game.board.pitch * 0.0006);
  }
  dispose() { this.group.removeFromParent(); }
}
