// Small models the arms can assemble. Shapes are our own, in millimetres, at the size the arms would really handle.
// The ideas come from well-known printable kits, listed in LOOKS_LIKE. No downloaded files are used.
import { ARM_BASES } from "./config.js";
import { TOOLS } from "./tools.js";

const C = { stone: "#d8cfbd", sand: "#c9b48c", grey: "#8f98a3", white: "#e9edf0", red: "#c8443a", blue: "#3f74c4", green: "#4f9a63", gold: "#d9a531", teal: "#2f9a9a", violet: "#8a63b8", orange: "#dd7a35", dark: "#39424d", steel: "#b9c0c7", wood: "#a8713f" };
// Shape pieces. y runs up from the part's lowest point. c: colour. spin: turns once the model is finished.
const cyl = (r, y0, y1, o = {}) => ({ k: "cyl", r, y0, y1, ...o }), box = (w, d, y0, y1, o = {}) => ({ k: "box", w, d, y0, y1, ...o }), cone = (r, y0, y1, o = {}) => ({ k: "cyl", r, top: 0.4, y0, y1, ...o });
const gear = (teeth, y0, y1, o = {}) => ({ k: "gear", teeth, y0, y1, ...o }), roof = (w, d, y0, y1, o = {}) => ({ k: "roof", w, d, y0, y1, ...o }), wheel = (r, long, y, o = {}) => ({ k: "wheel", r, long, y, ...o }), blade = (o) => ({ k: "blade", ...o });
export const MODULE = 1.2; // millimetres of pitch diameter for each gear tooth

/** What a piece looks like to the contact test: cylinders and boxes. */
function solid(p) {
  const at = { x: (p.x || 0) / 1000, z: (p.z || 0) / 1000, y0: p.y0 / 1000, y1: p.y1 / 1000 }, m = (v) => v / 1000;
  if (p.k === "cyl") return [{ ...at, r: m(Math.max(p.r, p.top || 0)), ...(p.hole ? { hole: m(p.hole) } : {}) }];
  if (p.k === "box") return [{ ...at, w: m(p.w / 2), d: m(p.d / 2) }];
  if (p.k === "gear") { const r = (p.teeth * MODULE) / 2; return [p.outer ? { ...at, r: m(p.outer), hole: m(r + 0.3) } : { ...at, r: m(r - 0.4) }]; } // tooth contact itself is left out
  if (p.k === "roof") return [0, 1, 2].map((i) => ({ ...at, y0: m(p.y0 + ((p.y1 - p.y0) * i) / 3), y1: m(p.y0 + ((p.y1 - p.y0) * (i + 1)) / 3), w: m(p.w / 2), d: m((p.d / 2) * (1 - i / 3)) }));
  if (p.k === "wheel") return [{ ...at, y0: m(p.y - p.r), y1: m(p.y + p.r), w: m(p.along === "x" ? p.long / 2 : p.r), d: m(p.along === "x" ? p.r : p.long / 2) }];
  const e = p.long * Math.SQRT1_2; return [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([s, u]) => ({ x: at.x, z: m((s * e) / 2), y0: m(p.y + (u > 0 ? 2 : -e)), y1: m(p.y + (u > 0 ? e : -2)), w: m(0.8), d: m(e / 2) })); // four windmill blades
}
const size = (s) => Math.max(...s.map((k) => Math.hypot(k.x, k.z) + (k.w ? Math.hypot(k.w, k.d) : k.r)));

/** Loose parts go where one arm can both pick them and place them, clear of the middle, the stands and each other. */
function layOut(items, clear) {
  const done = [], load = [0, 0, 0, 0], out = new Map(), grid = []; for (let x = -196; x <= 196; x += 4) for (let z = -196; z <= 196; z += 4) grid.push([x / 1000, z / 1000]);
  for (const it of [...items].sort((a, b) => b.r - a.r)) {
    let best = null; for (const [x, z] of grid) {
      if (Math.hypot(x, z) < Math.max(0.078, clear + Math.max(it.r, 0.022) + 0.002) || Math.hypot(x + 0.208, z + 0.208) < it.r + 0.035) continue;
      if (ARM_BASES.some((b) => Math.hypot(x - b.x, z - b.z) < 0.026 + it.r) || done.some((d) => { const l = Math.hypot(x - d.x, z - d.z); return l < Math.max(0.034, it.r + d.r + 0.003); })) continue;
      ARM_BASES.forEach((b, i) => { const l = Math.hypot(x - b.x, z - b.z); if ((it.arm !== undefined && it.arm !== i) || l < 0.062 || l > 0.1 || ARM_BASES.some((o, k) => k !== i && Math.hypot(x - o.x, z - o.z) < l - 0.004)) return; const s = it.to.length ? Math.min(...it.to.map((t) => Math.hypot(t.x - b.x, t.z - b.z))) : 0.08; const far = s > 0.108 ? 40 : 0, score = load[i] * 6 + Math.abs(l - 0.082) * 200 + far + Math.hypot(x, z) * 30; if (!best || score < best.score) best = { x, z, i, score }; });
    }
    if (!best) throw new Error(`no room for ${it.type}`); load[best.i]++; done.push({ x: best.x, z: best.z, r: it.r }); out.set(it, best);
  }
  return items.map((it) => { const p = out.get(it); return Object.freeze({ type: it.type, x: p.x, z: p.z, yaw: it.yaw }); });
}

/**
 * Turns a short description into a kit.
 * parts: { type: { name, shape, stem: height where the handle joins, g: weight in grams } }
 * plan: [type, x, y of the lowest point, z, { yaw, way: [x, z] it slides in from, guide, need, group: may go in together with the one before }] in millimetres.
 */
function kit({ id, title, words, parts, plan, screws = [], note, spin = null }) {
  const types = {}, slots = [], steps = [], top = []; let tall = 0, wide = 0;
  for (const [type, p] of Object.entries(parts)) { const solids = p.shape.flatMap(solid); types[type] = { name: p.name, shape: p.shape, solids, radius: 0.004, mass: (p.g || 2) / 1000, handle: [(p.stem ?? 0) / 1000], stem: (p.stem ?? 0) / 1000, foot: 0.02, legs: (p.legs || 0) / 1000, over: (p.over || 0) / 1000 }; }
  // The handle stands high enough for the open claw to clear whatever is already built around it.
  for (const [type, x, y, z] of plan) { const t = types[type], r = size(t.solids); let h = y / 1000 + t.stem; for (const k of [...top, ...t.solids.map((s) => ({ x: (s.x + x / 1000), z: s.z + z / 1000, r: s.w ? Math.hypot(s.w, s.d) : s.r, y: y / 1000 + s.y1 }))]) if (Math.hypot(k.x - x / 1000, k.z - z / 1000) < 0.028 + k.r) h = Math.max(h, k.y); t.foot = Math.max(t.foot, t.stem + 0.0105, h - y / 1000 + 0.0065); for (const s of t.solids) top.push({ x: s.x + x / 1000, z: s.z + z / 1000, r: s.w ? Math.hypot(s.w, s.d) : s.r, y: y / 1000 + s.y1 }); wide = Math.max(wide, Math.hypot(x, z) / 1000 + r); }
  plan.forEach(([type, x, y, z, o = {}], i) => {
    const t = types[type], up = y / 1000, over = o.guide ?? Math.max(1, (tall - up) * 1000 + 1.5); slots.push(Object.freeze({ index: i, type, half: 0, yaw: o.yaw || 0, way: o.way || null, slide: [0, 0], guide: over / 1000, need: o.need ?? 0.15, proud: 0, x: x / 1000, y: up + t.foot, z: z / 1000 }));
    tall = Math.max(tall, up + Math.max(...t.solids.map((s) => s.y1))); steps.push({ kind: "place", slot: i, group: !!o.group });
  });
  const turned = screws.map(([slot, x, y, z]) => Object.freeze({ slot, type: "screw", x: x / 1000, z: z / 1000, y: y / 1000 - 0.0003 + TOOLS.driver.foot, foot: y / 1000 - 0.006, turns: 2, rise: 0.001 })); turned.forEach((s, i) => steps.push({ kind: "screw", screw: i, slot: s.slot, group: i > 0 }));
  const all = steps.map((s, i) => { let k = i; while (k > 0 && steps[k].group) k--; return Object.freeze({ ...s, index: i, after: k }); });
  const items = slots.map((s) => ({ type: s.type, r: size(types[s.type].solids), to: slots.filter((k) => k.type === s.type), yaw: 0 })); if (screws.length) { Object.assign(types, { driver: TOOLS.driver }); for (const arm of [0, 2]) items.push({ type: "driver", r: 0.007, to: [], yaw: 0, arm }); }
  for (const t of Object.values(types)) Object.freeze(t);
  return Object.freeze({ id, title, words, job: `Building ${title}`, finished: `${title[0].toUpperCase()}${title.slice(1)} is finished`, types: Object.freeze(types), slots: Object.freeze(slots), rack: Object.freeze(layOut(items, Math.min(wide, 0.045))), steps: Object.freeze(all), screws: Object.freeze(turned), lock: Object.freeze({ near: 0.002, turn: 10, time: 0.12 }), ahead: 4, split: false, note, spin, art: "model" });
}

// Soma cube: seven pieces, one of the ways to fill 3 x 3 x 3 that lets every piece go in from above. Found by trying all of them.
const SOMA = [["L", C.red, "000 010 100 200"], ["Z", C.orange, "020 110 120 210"], ["B", C.gold, "111 211 220 221"], ["V", C.green, "011 021 121"], ["A", C.teal, "001 002 012 101"], ["P", C.blue, "102 201 202 212"], ["T", C.violet, "022 112 122 222"]];
const soma = () => {
  const U = 11, parts = {}, plan = []; for (const [n, c, list] of SOMA) {
    const cells = list.split(" ").map((s) => [...s].map(Number)), low = Math.min(...cells.map((k) => k[2])), high = cells.filter((a) => !cells.some((b) => b[0] === a[0] && b[1] === a[1] && b[2] > a[2])), mx = cells.reduce((s, k) => s + k[0], 0) / cells.length, my = cells.reduce((s, k) => s + k[1], 0) / cells.length, g = high.sort((a, b) => Math.hypot(a[0] - mx, a[1] - my) - Math.hypot(b[0] - mx, b[1] - my))[0];
    parts[n] = { name: `Soma piece ${n}`, stem: (g[2] - low + 1) * U - 0.3, g: 3, shape: cells.map(([x, y, z]) => box(U - 0.5, U - 0.5, (z - low) * U, (z - low + 1) * U - 0.3, { x: (x - g[0]) * U, z: (y - g[1]) * U, c, edge: true })) }; plan.push([n, (g[0] - 1) * U, low * U, (g[1] - 1) * U]);
  } return kit({ id: "soma", title: "the Soma cube", words: "soma|puzzle|cube puzzle", parts, plan, note: "Seven puzzle pieces make one 33 mm cube." });
};

// Planetary gearbox with the tooth counts of a well-known teaching model: sun 9, planets 15, ring 39.
const SUN = 9, PLANET = 15, RING = 39, ORBIT = ((SUN + PLANET) * MODULE) / 2, R2D = 180 / Math.PI;
const meshed = (th) => th + Math.PI - (Math.PI - th * SUN) / PLANET; // turn of a planet at angle th so that its teeth meet the sun's
const gears = () => kit({
  id: "gearbox", title: "the planetary gearbox", words: "planetary|gear ?box|gears", spin: "gears", note: "Turn the sun gear and the carrier turns 5.3 times slower.",
  parts: {
    plate: { name: "Gearbox base", stem: 3, g: 9, shape: [cyl(30, 0, 3, { c: C.dark }), cyl(4, 3, 4, { c: C.steel })] },
    ring: { name: "Ring gear", stem: 0, legs: 25.5, g: 8, shape: [gear(RING, 0, 9, { outer: 28.5, c: C.blue, phase: (meshed(0) * PLANET - Math.PI) / RING })] },
    carrier: { name: "Planet carrier", stem: 2, g: 5, shape: [cyl(19.5, 0, 2, { c: C.steel, spin: "carrier" }), ...[0, 1, 2].map((i) => cyl(2.2, 2, 8, { c: C.steel, spin: "carrier", x: ORBIT * Math.cos((i * 2 * Math.PI) / 3), z: -ORBIT * Math.sin((i * 2 * Math.PI) / 3) }))] },
    planet: { name: "Planet gear", stem: 6, g: 2, shape: [gear(PLANET, 0, 6, { hole: 2.4, c: C.gold, spin: "planet" })] },
    sun: { name: "Sun gear", stem: 8, g: 2, shape: [gear(SUN, 0, 6, { c: C.red, spin: "sun" }), cyl(2.5, 6, 8, { c: C.red, spin: "sun" })] },
    cover: { name: "Gearbox cover", stem: 2, legs: 24, g: 4, shape: [cyl(28.5, 0, 2, { hole: 20.5, c: C.dark })] },
  },
  plan: [["plate", 0, 0, 0], ["ring", 0, 3, 0], ["carrier", 0, 4, 0], ...[0, 1, 2].map((i) => { const th = (i * 2 * Math.PI) / 3; return ["planet", ORBIT * Math.cos(th), 6.2, -ORBIT * Math.sin(th), { yaw: (((meshed(th) * R2D + 12) % 24) + 24) % 24 - 12, group: i > 0 }]; }), ["sun", 0, 6.2, 0], ["cover", 0, 12.6, 0]],
  screws: [0, 1, 2, 3].map((i) => { const a = ((i + 0.5) * Math.PI) / 2; return [7, 24.5 * Math.cos(a), 14.8, 24.5 * Math.sin(a)]; }),
});

const windmill = () => kit({
  id: "windmill", title: "the windmill", words: "wind ?mill", spin: "mill", note: "The sails slide onto the front and turn when it is done.",
  parts: {
    ground: { name: "Windmill base", stem: 4, g: 8, shape: [cyl(24, 0, 4, { c: C.green })] }, low: { name: "Lower tower", stem: 9, g: 5, shape: [cyl(13, 0, 9, { top: 11.7, c: C.stone }), box(5, 1.2, 0, 7, { z: 12.6, c: C.wood })] },
    mid: { name: "Middle tower", stem: 9, g: 4, shape: [cyl(11.7, 0, 9, { top: 10.4, c: C.stone })] }, high: { name: "Upper tower", stem: 9, g: 4, shape: [cyl(10.4, 0, 9, { top: 9.4, c: C.stone })] },
    cap: { name: "Windmill cap", stem: 10, g: 4, shape: [cyl(9.8, 0, 5, { c: C.red }), cyl(9.8, 5, 10, { top: 3, c: C.red })] },
    sails: { name: "Windmill sails", stem: 0, over: 16.5, g: 3, shape: [blade({ long: 21, y: 16, y0: 0, y1: 32, x: -3, c: C.white, spin: "mill" }), wheel(2.6, 8, 16, { x: -4, along: "x", y0: 13.4, y1: 18.6, c: C.wood, spin: "mill" })] },
  },
  plan: [["ground", 0, 0, 0], ["low", 0, 4, 0], ["mid", 0, 13, 0], ["high", 0, 22, 0], ["cap", 0, 31, 0], ["sails", 16, 19, 0, { way: [1, 0], guide: 3, need: 0.4 }]],
});

const truck = () => kit({
  id: "truck", title: "the toy truck", words: "truck|lorry", spin: "truck", note: "The wheels push on from the sides.",
  parts: {
    chassis: { name: "Truck chassis", stem: 6, g: 7, shape: [box(56, 18, 0, 6, { c: C.dark })] }, wheel: { name: "Wheel", stem: 14, g: 2, shape: [wheel(7, 6, 7, { y0: 0, y1: 14, c: "#22272d", hub: C.steel, spin: "wheel" })] },
    cab: { name: "Truck cab", stem: 16, g: 6, shape: [box(16, 20, 0, 9, { c: C.red }), box(12, 18.4, 9, 16, { x: 2, c: C.red }), box(0.8, 15, 9.8, 14.6, { x: -4.1, c: "#9fd0e6" })] },
    bed: { name: "Truck bed", stem: 1.5, g: 5, shape: [box(34, 22, 0, 1.5, { c: C.blue }), box(34, 1.2, 1.5, 6, { z: 10.4, c: C.blue }), box(34, 1.2, 1.5, 6, { z: -10.4, c: C.blue }), box(1.2, 19.6, 1.5, 6, { x: 16.4, c: C.blue })] },
    crate: { name: "Crate", stem: 9, g: 2, shape: [box(9, 9, 0, 9, { c: C.wood, edge: true })] },
  },
  plan: [["chassis", 0, 5, 0], ["wheel", -18, 0, 13, { way: [0, 1], guide: 3, need: 0.4 }], ["wheel", -18, 0, -13, { way: [0, -1], guide: 3, need: 0.4, group: true }], ["wheel", 18, 0, 13, { way: [0, 1], guide: 3, need: 0.4, group: true }], ["wheel", 18, 0, -13, { way: [0, -1], guide: 3, need: 0.4, group: true }],
    ["cab", -19, 11, 0], ["bed", 10.5, 11, 0], ["crate", 1, 12.5, 0], ["crate", 11.5, 12.5, 0], ["crate", 1, 21.5, 0]],
});

const temple = () => kit({
  id: "temple", title: "the Greek temple", words: "temple|parthenon", note: "Eight columns carry the roof.",
  parts: {
    steps: { name: "Temple steps", stem: 5, g: 14, shape: [box(66, 42, 0, 2.5, { c: C.stone }), box(61, 37, 2.5, 5, { c: C.stone })] },
    column: { name: "Column", stem: 20, g: 2, shape: [cyl(4.2, 0, 1.6, { c: C.white }), cyl(3.1, 1.6, 18.2, { top: 2.7, c: C.white }), box(8, 8, 18.2, 20, { c: C.white })] },
    beam: { name: "Beam", stem: 4, g: 9, shape: [box(61, 35, 0, 4, { c: C.stone })] }, roof: { name: "Temple roof", stem: 9, g: 9, shape: [roof(64, 38, 0, 9, { c: C.orange })] },
  },
  plan: [["steps", 0, 0, 0], ...[-25.5, -8.5, 8.5, 25.5].flatMap((x) => [-13, 13].map((z) => ["column", x, 5, z, { group: !(x === -25.5 && z === -13), guide: 1.5 }])), ["beam", 0, 25, 0], ["roof", 0, 29, 0]],
});

const lighthouse = () => kit({
  id: "lighthouse", title: "the lighthouse", words: "light ?house", spin: "lamp", note: "The lamp turns when it is done.",
  parts: {
    rock: { name: "Rock", stem: 7, g: 10, shape: [cyl(25, 0, 4, { top: 22, c: C.grey }), cyl(19, 4, 7, { top: 16, c: C.grey })] },
    one: { name: "Tower ring 1", stem: 8, g: 5, shape: [cyl(12, 0, 8, { top: 11.2, c: C.white })] }, two: { name: "Tower ring 2", stem: 8, g: 4, shape: [cyl(11.2, 0, 8, { top: 10.4, c: C.red })] }, three: { name: "Tower ring 3", stem: 8, g: 4, shape: [cyl(10.4, 0, 8, { top: 9.6, c: C.white })] },
    gallery: { name: "Gallery", stem: 2, g: 3, shape: [cyl(12.5, 0, 2, { c: C.dark })] }, lamp: { name: "Lamp room", stem: 8, g: 2, shape: [cyl(6, 0, 8, { c: "#ffe9a3", glow: true }), box(13, 1.6, 2.4, 5.6, { c: "#ffd24a", glow: true, spin: "lamp" })] }, dome: { name: "Dome", stem: 6, g: 2, shape: [cyl(8, 0, 2, { c: C.red }), cyl(7.4, 2, 6, { top: 2, c: C.red })] },
  },
  plan: [["rock", 0, 0, 0], ["one", 0, 7, 0], ["two", 0, 15, 0], ["three", 0, 23, 0], ["gallery", 0, 31, 0], ["lamp", 0, 33, 0], ["dome", 0, 41, 0]],
});

const castle = () => kit({
  id: "castle", title: "the castle", words: "castle|fort", note: "Four walls, four towers and a keep.",
  parts: {
    ground: { name: "Castle ground", stem: 3, g: 16, shape: [box(62, 62, 0, 3, { c: C.green })] }, wall: { name: "Castle wall", stem: 14, g: 4, shape: [box(28, 5, 0, 11, { c: C.sand }), ...[-11, -5.5, 0, 5.5, 11].map((x) => box(3, 5, 11, 14, { x, c: C.sand }))] },
    tower: { name: "Corner tower", stem: 20, g: 5, shape: [cyl(6.8, 0, 20, { c: C.sand })] }, spire: { name: "Tower roof", stem: 8, g: 1, shape: [cone(8, 0, 8, { c: C.blue })] }, keep: { name: "Keep", stem: 24, g: 7, shape: [box(17, 17, 0, 24, { c: C.stone }), box(5, 0.6, 0, 8, { z: 8.6, c: C.wood })] }, top: { name: "Keep roof", stem: 9, g: 2, shape: [cone(11.5, 0, 9, { c: C.red })] },
  },
  plan: [["ground", 0, 0, 0], ["wall", 0, 3, 22], ["wall", 0, 3, -22, { group: true }], ["wall", 22, 3, 0, { yaw: 90, group: true }], ["wall", -22, 3, 0, { yaw: 90, group: true }], ...[[-22, -22], [22, -22], [22, 22], [-22, 22]].map(([x, z], i) => ["tower", x, 3, z, { group: i > 0 }]), ["keep", 0, 3, 0], ...[[-22, -22], [22, -22], [22, 22], [-22, 22]].map(([x, z], i) => ["spire", x, 23, z, { group: i > 0 }]), ["top", 0, 27, 0]],
});

export const MODELS = Object.freeze([soma, gears, windmill, truck, temple, lighthouse, castle].map((f) => f()));
/** Printable kits of the same things, for anyone who wants to print one. They are other people's designs at other sizes. */
export const LOOKS_LIKE = Object.freeze({
  soma: "https://www.printables.com/model/337367-soma-cube-3d-puzzle", gearbox: "https://www.printables.com/model/1458243-educational-model-of-planetary-gear", windmill: "https://www.printables.com/model/984474-modern-windmill",
  truck: "https://printables.com/model/388497-toy-truck", temple: "https://www.printables.com/model/476803-percy-jackson-and-the-olympians-classic-greek-temp", lighthouse: "https://www.cgtrader.com/3d-print-models/games-toys/toy/lighthouse-kit-easy-3d-print-glueless",
});
