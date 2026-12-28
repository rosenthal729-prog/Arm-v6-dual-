import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { World } from "./world.js";
import { Copilot } from "./copilot.js";
import { BenchView, loadRig, setFinish } from "./view.js";
import { XRControl } from "./xr.js";
import { poseCommand, sections, tendons } from "./kinematics.js";
import "./style.css";

const $ = (id) => document.getElementById(id);
const canvas = $("view");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.xr.enabled = true;
const scene = new THREE.Scene(), room = new THREE.Color(0x1b2027); scene.background = room;
const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.75;
const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(1, 2.5, 1.2); scene.add(sun);
const floor = new THREE.Mesh(new THREE.CircleGeometry(3, 48), new THREE.MeshStandardMaterial({ color: 0x232932, roughness: 0.95 })); floor.rotation.x = -Math.PI / 2; floor.visible = false; scene.add(floor);
const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 30); camera.position.set(0.04, 0.36, 0.56);
const orbit = new OrbitControls(camera, canvas); orbit.target.set(0, 0.06, 0); orbit.minDistance = 0.15; orbit.maxDistance = 1.6; orbit.maxPolarAngle = 1.55; orbit.enableDamping = true;

const world = new World();
const app = {
  active: 0, message: "", until: 0,
  setActive(i) { if (i < 0 || i > 3) return; world.arms[app.active].goal = world.arms[app.active].q.slice(); app.active = i; world.arms[i].goal = world.arms[i].q.slice(); app.say(`Arm ${i + 1} is yours`); },
  say(t) { app.message = t; app.until = performance.now() + 4000; },
  command(c) { const r = copilot.command(c); if (r.status === "failed" && r.reason) app.say(r.reason); return r; },
  reset() { copilot.stop("reset"); world.reset(); app.say("Blocks reset"); },
  driveTo(p) { world.aim(app.active, p, { axis: [0, -1, 0], weight: 1 }); },
  status() {
    if (performance.now() < app.until) return app.message;
    const a = world.arms[app.active], j = copilot.job;
    if (a.blocked) return `Arm ${app.active + 1} stopped by the ${a.blocked}`;
    if (j) return `Co-pilot: ${j.arm ? `arm ${j.arm.index + 1}, ${j.steps?.[0]?.name || "planning"}` : "planning"}`;
    return a.holding ? `Arm ${app.active + 1} is holding ${a.holding}` : `You control arm ${app.active + 1}`;
  },
  onSessionStart(mode) { scene.background = mode === "immersive-ar" ? null : room; floor.visible = mode !== "immersive-ar"; app.view = [camera.position.clone(), orbit.target.clone()]; orbit.enabled = false; handle.visible = false; world.arms.forEach((a) => (a.goal = a.q.slice())); },
  onSessionEnd() { scene.background = room; floor.visible = false; orbit.enabled = true; handle.visible = true; bench.group.position.set(0, 0, 0); bench.group.rotation.set(0, 0, 0); bench.group.scale.setScalar(1); camera.position.copy(app.view[0]); orbit.target.copy(app.view[1]); camera.scale.setScalar(1); resize(); orbit.update(); },
};
const copilot = new Copilot(world, {
  activeArm: () => app.active,
  log(r) {
    const text = r.status === "done" ? (r.placed ? `Placed ${r.placed.length} block${r.placed.length === 1 ? "" : "s"}, worst offset ${r.errorMm} mm` : `${r.cmd} done`) : `${r.cmd} ${r.status}: ${r.reason}`;
    app.say(text); const li = document.createElement("li"); li.textContent = text; $("log").prepend(li); while ($("log").children.length > 6) $("log").lastChild.remove();
    dispatchEvent(new CustomEvent("arm-result", { detail: r }));
  },
});

// Drag handle at the claw tip for mouse and touch.
const handle = new THREE.Mesh(new THREE.SphereGeometry(0.007, 20, 14), new THREE.MeshBasicMaterial({ color: 0x35b8c9, transparent: true, opacity: 0.55, depthTest: false })); handle.renderOrder = 5; scene.add(handle);
const ray = new THREE.Raycaster(), plane = new THREE.Plane(), hit = new THREE.Vector3(); let drag = null;
const cast = (e) => { const r = canvas.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera); };
canvas.addEventListener("pointerdown", (e) => {
  if (renderer.xr.isPresenting || e.button) return; cast(e);
  const away = ray.ray.distanceToPoint(handle.position), touch = e.pointerType === "touch" ? 0.02 : 0.012;
  if (away < touch) { camera.getWorldDirection(plane.normal); plane.setFromNormalAndCoplanarPoint(plane.normal, handle.position); ray.ray.intersectPlane(plane, hit); drag = handle.position.clone().sub(hit); orbit.enabled = false; canvas.setPointerCapture(e.pointerId); return; }
  const h = ray.intersectObject(bench.group, true)[0]; if (h?.object.userData.arm !== undefined && h.object.userData.arm !== app.active) drag = { pick: h.object.userData.arm, x: e.clientX, y: e.clientY };
}, true);
canvas.addEventListener("pointermove", (e) => { if (!drag || drag.pick !== undefined) return; cast(e); if (ray.ray.intersectPlane(plane, hit)) { const p = hit.add(drag); app.driveTo({ x: p.x, y: p.y, z: p.z }); } });
const drop = (e) => { if (drag?.pick !== undefined && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) app.setActive(drag.pick); drag = null; if (!renderer.xr.isPresenting) orbit.enabled = true; };
canvas.addEventListener("pointerup", drop); canvas.addEventListener("pointercancel", drop);
const nudge = { ArrowLeft: [-1, 0, 0], ArrowRight: [1, 0, 0], ArrowUp: [0, 0, -1], ArrowDown: [0, 0, 1], PageUp: [0, 1, 0], PageDown: [0, -1, 0] };
addEventListener("keydown", (e) => {
  if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; const arm = world.arms[app.active];
  if (e.key >= "1" && e.key <= "4") app.setActive(+e.key - 1);
  else if (e.key === " ") { if (e.target.tagName === "BUTTON") return; e.preventDefault(); arm.gripGoal = arm.gripGoal > 0.5 ? 0 : 1; }
  else if (e.key === "Escape") app.command({ cmd: "stop_all" });
  else if (nudge[e.key]) { e.preventDefault(); const s = e.shiftKey ? 0.001 : 0.004, t = arm.pose.tip, n = nudge[e.key]; app.driveTo({ x: t[0] + n[0] * s, y: t[1] + n[1] * s, z: t[2] + n[2] * s }); }
});

document.querySelectorAll("[data-arm]").forEach((b) => (b.onclick = () => app.setActive(+b.dataset.arm)));
$("stack3").onclick = () => app.command({ cmd: "stack", count: 3 }); $("stack4").onclick = () => app.command({ cmd: "stack", count: 4 });
$("stop").onclick = () => app.command({ cmd: "stop_all" }); $("reset").onclick = () => app.reset();
$("grip").oninput = (e) => (world.arms[app.active].gripGoal = e.target.value / 100); $("wrist").oninput = (e) => (world.arms[app.active].wristGoal = +e.target.value);
$("tube").onchange = (e) => (bench.showTube = e.target.checked); $("finish").onchange = (e) => setFinish(e.target.value);
$("save").hidden = window.top !== window; // framed previews cannot start downloads
$("save").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify({ saved: new Date().toISOString(), state: copilot.state(), results: copilot.results, events: world.events }, null, 1)], { type: "application/json" })); a.download = "arm-v3-log.json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };

// Same command set for the page, the console and any bot that can run script in the page.
window.armSim = { command: (c) => app.command(c), state: () => copilot.state(), pose: (i = app.active) => poseCommand(world.arms[i].q, null), results: () => copilot.results.slice() };

let shown = "";
function hud() {
  const a = world.arms[app.active]; $("status").textContent = app.status();
  if (document.activeElement !== $("grip")) $("grip").value = Math.round(a.gripGoal * 100); if (document.activeElement !== $("wrist")) $("wrist").value = Math.round(a.wrist);
  document.querySelectorAll("[data-arm]").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.arm === app.active));
  const s = sections(a.q), text = `Lower ${s[0].bend.toFixed(0)}° toward ${s[0].dir.toFixed(0)}°, upper ${s[1].bend.toFixed(0)}° toward ${s[1].dir.toFixed(0)}°`;
  if (text !== shown) { shown = text; $("pose").textContent = text; $("tendons").innerHTML = tendons(a.q).map((t) => `<div><dt>${t.id}</dt><dd>${t.mm.toFixed(1)}</dd></div>`).join(""); }
}
function resize() { if (renderer.xr.isPresenting) return; const r = canvas.parentElement.getBoundingClientRect(); renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height; camera.fov = camera.aspect < 1 ? 52 : 38; camera.updateProjectionMatrix(); }
new ResizeObserver(resize).observe(canvas.parentElement);

let bench, xr;
try {
  const rig = await loadRig(`${import.meta.env.BASE_URL}models/arm_v3_v6_lite.glb`);
  bench = new BenchView(world, rig); scene.add(bench.group); xr = new XRControl({ renderer, scene, camera, bench, world, app });
  $("loading").remove(); resize();
  let last = performance.now(), acc = 0, slow = 0;
  renderer.setAnimationLoop((t) => {
    const now = t || performance.now(), dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
    xr.frame(dt); acc = Math.min(acc + dt, 0.1);
    while (acc >= 1 / 90) { copilot.update(1 / 90); world.step(1 / 90); acc -= 1 / 90; } // fixed step: same motion at any frame rate
    bench.update(app.active); const tip = world.arms[app.active].pose.tip; handle.position.set(tip[0], tip[1], tip[2]);
    if ((slow += dt) > 0.12 && !renderer.xr.isPresenting) { slow = 0; hud(); }
    if (!renderer.xr.isPresenting) orbit.update(); renderer.render(scene, camera);
  });
  if (new URLSearchParams(location.search).has("debug")) window.__test = { world, copilot, app, renderer, xr, bench, camera };
} catch (e) { $("loading").textContent = `The arm model did not load. Reload the page to try again. (${e.message})`; throw e; }

async function offer(id, mode) {
  const b = $(id), ok = await navigator.xr?.isSessionSupported?.(mode).catch(() => false); b.hidden = !ok;
  b.onclick = () => xr.start(mode).catch((e) => app.say(`Could not start: ${e.message}`)); return ok;
}
const any = (await Promise.all([offer("vr", "immersive-vr"), offer("ar", "immersive-ar")])).some(Boolean); $("no-xr").hidden = any;
