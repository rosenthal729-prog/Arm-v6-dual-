// Reduces the v6 rig for headsets. Needs @gltf-transform/core, /functions, /extensions and meshoptimizer.
// Usage: node tools/simplify-model.mjs arm_v3_claw_rigged.glb public/models/arm_v3_v6_lite.glb
import { NodeIO } from "@gltf-transform/core"; import { ALL_EXTENSIONS } from "@gltf-transform/extensions"; import { weld, simplify, prune, dedup } from "@gltf-transform/functions"; import { MeshoptSimplifier } from "meshoptimizer";
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS); const d = await io.read(process.argv[2]);
const tris = () => d.getRoot().listNodes().filter(n=>n.getMesh()).map(n => [n.getName(), n.getMesh().listPrimitives().reduce((s, p) => s + (p.getIndices()?.getCount() ?? p.getAttribute("POSITION").getCount()) / 3, 0)]);
const a = tris(); await MeshoptSimplifier.ready;
await d.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.12, error: 0.004 }), dedup(), prune({ keepLeaves: true }));
const b = Object.fromEntries(tris()); console.log(a.map(([n, t]) => `${n} ${t}->${b[n]}`).join("\n")); console.log(a.reduce((s, x) => s + x[1], 0), Object.values(b).reduce((s, x) => s + x, 0));
await io.write(process.argv[3], d);
