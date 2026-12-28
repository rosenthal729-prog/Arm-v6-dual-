// Stacks towers from random layouts and prints success, error and time. Usage: node tools/bench.mjs [runs]
import { World } from "../src/world.js"; import { Copilot } from "../src/copilot.js";
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
const N = +process.argv[2] || 20, why = {}; let ok = 0, t = 0, err = 0, retries = 0, minGap = 1;
for (let k = 0; k < N; k++) {
  const w = new World(); for (const o of w.objects) { o.pos.x += rnd() * 0.012; o.pos.z += rnd() * 0.012; o.yaw = rnd() * 90; }
  const c = new Copilot(w, { activeArm: () => k % 4, log: (r) => { if (r.status === "retrying") { retries++; why["retry " + r.reason] = (why["retry " + r.reason] || 0) + 1; } if (r.status === "failed") why[r.reason] = (why[r.reason] || 0) + 1; if (r.status === "done") { ok++; err = Math.max(err, r.errorMm); } } });
  c.command({ cmd: "stack", count: 3 + (k % 2) });
  let i = 0; for (; i < 60 * 240 && (c.job || c.queue.length); i++) { c.update(1 / 60); w.step(1 / 60); if (i % 30 === 0) for (const a of w.arms) minGap = Math.min(minGap, w.clearance(a, a.pose).other); }
  t += i / 60;
}
console.log({ runs: N, ok, avgSeconds: +(t / N).toFixed(1), worstErrorMm: err, retries, smallestArmGapMm: +(minGap * 1000).toFixed(1), why });
