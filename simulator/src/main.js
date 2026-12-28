import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { World } from "./world.js";
import { Copilot } from "./copilot.js";
import { BenchView, loadRig } from "./view.js";
import { XRControl } from "./xr.js";
import { App } from "./app.js";
import { Sound } from "./sound.js";
import { Listener } from "./voice.js";
import { Bridge } from "./bridge.js";
import { settings, change, RANGE } from "./settings.js";
import { SECTION_MAX, TENDON } from "./config.js";
import { poseCommand, sections, tendons } from "./kinematics.js";
import { FINISHES } from "./finishes.js";
import { MISSING, PARTS, total } from "./parts.js";
import { ACTIVITIES, ROAM } from "./director.js";
import { LOOKS_LIKE } from "./models.js";
import "./style.css";

const $ = (id) => document.getElementById(id), all = (s) => document.querySelectorAll(s);
const canvas = $("view");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.xr.enabled = true;
const scene = new THREE.Scene(), room = new THREE.Color(0x1b2027); scene.background = room;
const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.75;
const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(1, 2.5, 1.2); scene.add(sun);
const floor = new THREE.Mesh(new THREE.CircleGeometry(3, 48), new THREE.MeshStandardMaterial({ color: 0x232932, roughness: 0.95 })); floor.rotation.x = -Math.PI / 2; floor.visible = false; scene.add(floor);
const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 30);
const orbit = new OrbitControls(camera, canvas); orbit.minDistance = 0.12; orbit.maxDistance = 1.6; orbit.maxPolarAngle = 1.55; orbit.enableDamping = true;

const world = new World(), sound = new Sound();
let app, saved;
const copilot = new Copilot(world, {
  activeArm: () => (app.free ? -1 : app.active), canUse: (i) => app.modes.chosen.has(i),
  log(r) {
    const text = r.status === "done" ? (r.placed ? `Placed ${r.placed.length} block${r.placed.length === 1 ? "" : "s"}, worst offset ${r.errorMm} mm` : `${r.cmd} done`) : `${r.cmd} ${r.status}: ${r.reason}`;
    app.say(text); const li = document.createElement("li"); li.textContent = text; $("log").prepend(li); while ($("log").children.length > 6) $("log").lastChild.remove();
    dispatchEvent(new CustomEvent("arm-result", { detail: r }));
  },
});
app = new App({ world, copilot, sound });

function frameView(layout) { // the whole bench, or a close-up of your arm
  if (layout === "single") { const b = app.arm.base; orbit.target.set(b.x, 0.12, b.z); camera.position.set(b.x + 0.06, 0.24, b.z + 0.38); } else { orbit.target.set(0, 0.06, 0); camera.position.set(0.26, 0.4, 0.5); }
}
frameView("bench");
app.onLayout = (l) => { if (!renderer.xr.isPresenting) frameView(l); else if (saved) saved = null; };
app.onSessionStart = (mode) => { scene.background = mode === "immersive-ar" ? null : room; floor.visible = mode !== "immersive-ar"; saved = [camera.position.clone(), orbit.target.clone()]; orbit.enabled = false; handle.visible = false; app.setDemo(false); world.halt(app.arm); };
app.onSessionEnd = () => { scene.background = room; floor.visible = false; orbit.enabled = true; handle.visible = true; bench.group.position.set(0, 0, 0); bench.group.rotation.set(0, 0, 0); bench.group.scale.setScalar(1); camera.scale.setScalar(1); if (saved) { camera.position.copy(saved[0]); orbit.target.copy(saved[1]); } else frameView(app.layout); resize(); orbit.update(); };

// Voice and typed commands
const listener = new Listener((t) => app.phrase(t), (on, error) => { $("talk").setAttribute("aria-pressed", on); $("talk").textContent = on ? "Listening…" : "Hold to talk"; if (error) app.say(error); });
$("talk").hidden = !listener.supported; $("talk-help").textContent = listener.supported ? "Hold the button or the space bar and speak. Your browser turns speech into text." : "This browser can't listen, but you can type a command.";
const hold = (e) => { e.preventDefault(); listener.start(); }, let_go = () => listener.stop();
$("talk").onpointerdown = hold; $("talk").onpointerup = $("talk").onpointerleave = $("talk").onpointercancel = let_go;
$("phrase-form").onsubmit = (e) => { e.preventDefault(); const t = $("phrase").value.trim(); if (t) app.phrase(t); $("phrase").value = ""; };
app.onHeard = () => $("heard").replaceChildren(...app.heard.slice(-6).map(([who, text]) => { const li = document.createElement("li"), b = document.createElement("b"); b.textContent = `${who}: `; li.append(b, text); return li; }));

// Robot link
const bridge = app.bridge = new Bridge((t) => { $("ws-status").textContent = t; $("ws-connect").textContent = bridge?.open ? "Disconnect" : "Connect"; if (renderer.xr.isPresenting) app.say(t); }, (t) => { $("ws-reply").textContent = t; });
const toggleBridge = () => bridge.toggle($("ws-url").value);
$("ws-connect").onclick = toggleBridge; for (const c of ["ping", "home", "stop"]) $(`ws-${c}`).onclick = () => bridge.send({ cmd: c }); $("ws-stream").onchange = (e) => { bridge.stream = e.target.checked; bridge.last = {}; };

// Drag handle at the claw tip for mouse and touch
const handle = new THREE.Mesh(new THREE.SphereGeometry(0.007, 20, 14), new THREE.MeshBasicMaterial({ color: 0x35b8c9, transparent: true, opacity: 0.55, depthTest: false })); handle.renderOrder = 5; scene.add(handle);
const ray = new THREE.Raycaster(), plane = new THREE.Plane(), hit = new THREE.Vector3(); let drag = null;
const cast = (e) => { const r = canvas.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera); };
canvas.addEventListener("pointerdown", (e) => {
  if (renderer.xr.isPresenting || e.button) return; cast(e);
  const away = ray.ray.distanceToPoint(handle.position), touch = e.pointerType === "touch" ? 0.02 : 0.012;
  if (!app.free && away < touch) { camera.getWorldDirection(plane.normal); plane.setFromNormalAndCoplanarPoint(plane.normal, handle.position); ray.ray.intersectPlane(plane, hit); drag = handle.position.clone().sub(hit); orbit.enabled = false; canvas.setPointerCapture(e.pointerId); return; }
  const h = ray.intersectObject(bench.group, true).find((k) => k.object.parent.visible);
  if (h && h.object.userData.arm === undefined && world.build?.game) { const c = bench.build.pick?.(ray) ?? -1; if (c >= 0) drag = { pick: -1, cell: c, x: e.clientX, y: e.clientY }; return; }
  if (h?.object.userData.arm !== undefined && (app.free || h.object.userData.arm !== app.active)) drag = { pick: h.object.userData.arm, x: e.clientX, y: e.clientY };
}, true);
canvas.addEventListener("pointermove", (e) => { if (!drag || drag.pick !== undefined) return; cast(e); if (ray.ray.intersectPlane(plane, hit)) { const p = hit.add(drag); app.driveTo({ x: p.x, y: p.y, z: p.z }); } });
const drop = (e) => { if (drag?.pick !== undefined && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) { if (drag.cell !== undefined) app.pickSquare(drag.cell); else app.setActive(drag.pick); } drag = null; if (!renderer.xr.isPresenting) orbit.enabled = true; };
canvas.addEventListener("pointerup", drop); canvas.addEventListener("pointercancel", drop);
addEventListener("pointerdown", () => sound.unlock()); addEventListener("keydown", () => sound.unlock());

const move = { ArrowLeft: [-1, 0, 0], ArrowRight: [1, 0, 0], ArrowUp: [0, 0, -1], ArrowDown: [0, 0, 1], PageUp: [0, 1, 0], PageDown: [0, -1, 0] };
addEventListener("keydown", (e) => {
  if (e.target.closest?.("input, select, textarea") || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase();
  if (e.code === "Space") { if (e.target.closest?.("button, summary")) return; e.preventDefault(); if (!e.repeat) listener.start(); }
  else if (k === "0") app.release();
  else if (k >= "1" && k <= "4") app.setActive(+k - 1);
  else if (k === "o") app.setGesture("open"); else if (k === "f") app.setGesture("fist"); else if (k === "p") app.setGesture("pinch");
  else if (k === "[" || k === "]") app.setWrist(Math.max(-180, Math.min(180, app.arm.wristGoal + (k === "]" ? 8 : -8))));
  else if (k === "escape") app.command({ cmd: "stop_all" });
  else if (move[e.key]) { e.preventDefault(); app.nudge(...move[e.key], e.shiftKey ? 0.001 : 0.004); }
});
addEventListener("keyup", (e) => { if (e.code === "Space") listener.stop(); });

// Page controls
const click = (id, f) => ($(id).onclick = f);
all("[data-arm]").forEach((b) => (b.onclick = () => (b.dataset.arm === "none" ? app.release() : app.setActive(+b.dataset.arm)))); all("[data-own]").forEach((b) => (b.onclick = () => app.modes.toggle(+b.dataset.own)));
all("[data-count]").forEach((b) => (b.onclick = () => app.modes.count(+b.dataset.count))); all("[data-mode]").forEach((b) => (b.onclick = () => app.modes.set(b.dataset.mode)));
all("[data-gesture]").forEach((b) => (b.onclick = () => app.setGesture(b.dataset.gesture))); all("[data-preset]").forEach((b) => (b.onclick = () => app.preset(b.dataset.preset))); all("[data-layout]").forEach((b) => (b.onclick = () => app.setLayout(b.dataset.layout)));
click("stack3", () => app.command({ cmd: "stack", count: 3 })); click("stack4", () => app.command({ cmd: "stack", count: 4 })); click("join", () => app.modes.join()); click("ready", () => app.modes.ready()); click("hold", () => app.modes.hold()); click("pass", () => app.handOff()); click("share", () => app.carryTogether()); click("stop", () => app.modes.stop()); click("reset", () => app.reset());
click("record", () => app.toggleRecord()); click("jsonl", () => app.export("jsonl")); click("csv", () => app.export("csv")); click("cal-open", () => xr.calibrate("open")); click("cal-closed", () => xr.calibrate("closed")); click("tune-reset", () => app.resetTuning()); click("floor", () => xr.resetFloor?.() ?? xr.drive.drop()); click("recal", () => xr.recalibrate());
click("mute", () => change({ muted: !settings.muted })); click("copy", () => navigator.clipboard?.writeText(app.json()).then(() => app.say("Copied")).catch(() => app.say("Copy was blocked")));
$("demo").onchange = (e) => app.setDemo(e.target.checked); $("xray").onchange = (e) => app.setXray(e.target.checked); $("tube").onchange = (e) => (bench.showTube = e.target.checked); $("cables").onchange = (e) => change({ cables: e.target.checked }); $("tilt").onchange = (e) => change({ tilt: e.target.checked }); $("read").onchange = (e) => change({ readAloud: e.target.checked }); $("finish").append(...Object.keys(FINISHES).map((n) => new Option(n))); $("finish").onchange = (e) => change({ finish: e.target.value });

// Parts list
const money = (v) => `$${v.toFixed(2)}`, el = (tag, text, props = {}) => Object.assign(document.createElement(tag), { textContent: text, ...props });
$("part-rows").append(...PARTS.map((p) => {
  const li = el("li", ""), b = el("button", "", { onclick: () => app.showPart(p.id) }), top = el("span", ""), a = el("a", "Shop page", { href: p.link, target: "_blank", rel: "noopener" }); b.dataset.part = p.id;
  const unit = /^[\d. x]+$/.test(p.size) ? " mm" : "", note = p.note === "est" ? ", size is an estimate" : p.note ? `, ${p.note}` : "";
  top.append(el("b", p.name), el("b", money(p.buy * p.price))); b.append(top, el("small", `Buy ${p.buy} at ${money(p.price)}. ${p.count ? `${p.count} in the design, ${p.where}` : `For the ${p.where}`}.`), el("small", `${p.size}${unit}${note}`)); li.append(b, a); return li;
}));
$("parts-total").textContent = `${PARTS.length} parts, ${money(total())} for four arms and the computer.`; $("parts-missing").append(...MISSING.map((t) => el("li", t)));
const menu = $("activity"), group = (label, list) => { const g = document.createElement("optgroup"); g.label = label; g.append(...list.map(([v, t]) => new Option(t, v))); return g; }, kinds = (k) => ACTIVITIES.filter((a) => a.kind === k).map((a) => [a.id, a.title]);
menu.append(group("Mix it up", Object.entries(ROAM)), group("Blocks", kinds("blocks")), group("Build", kinds("build")), group("Play", kinds("game"))); menu.onchange = () => { app.choose(menu.value); if (menu.value.startsWith("game:")) { orbit.target.set(0, 0, 0.01); camera.position.set(0.2, 0.44, 0.26); } menu.blur(); }; click("next", () => app.director.next());
all("[data-side]").forEach((b) => (b.onclick = () => app.setSides(b.dataset.side === "arms" ? "arms" : +b.dataset.side)));
click("under", () => { app.setLayout("bench"); change({ cables: true }); orbit.maxPolarAngle = 2.6; orbit.target.set(0, -0.06, 0); camera.position.set(0.42, -0.02, 0.62); });

const slider = (id, label, range, get, set, show) => {
  const l = document.createElement("label"), s = document.createElement("span"), v = document.createElement("b"), i = document.createElement("input"); l.className = "slider"; s.textContent = label; s.append(v); i.type = "range"; i.id = id; [i.min, i.max, i.step] = range; i.oninput = () => { set(+i.value); v.textContent = show(+i.value); }; l.append(s, i);
  return { el: l, sync() { const x = get(); if (document.activeElement !== i || !i.matches(":active")) i.value = x; const t = show(x); if (v.textContent !== t) v.textContent = t; } };
};
const pct = (v) => `${Math.round(v)}%`, deg = (v) => `${Math.round(v)}°`, mm = (v) => `${v} mm`, x2 = (v) => v.toFixed(2);
const tune = (k, label, show, after) => slider(`t-${k}`, label, RANGE[k], () => settings[k], (v) => { change({ [k]: v }); after?.(); }, show);
const groups = {
  "tune-sliders": [tune("motionScale", "Movement", (v) => `${x2(v)}x`), tune("sensitivity", "Claw sensitivity", (v) => `${x2(v)}x`), tune("damping", "Smoothing", x2), tune("maxClamp", "Max clamp", pct), tune("closed", "Closed distance", mm), tune("open", "Open distance", mm), tune("height", "Table height in headset", (v) => `${x2(v)} m`, () => xr.setHeight())],
  "motor-sliders": [tune("motor", "Motor speed", (v) => `${v}°/s`), tune("preload", "Tendon preload", (v) => `${v.toFixed(1)} N`), tune("band", "Finger band strength", (v) => `${x2(v)}x`)],
  "section-sliders": [...["Lower pitch", "Lower yaw", "Upper pitch", "Upper yaw"].map((t, i) => slider(`s${i}`, t, [-SECTION_MAX[0], SECTION_MAX[0], 0.1], () => app.arm.q[i], (v) => app.setSection(i, v), deg)), slider("wrist", "Bearing rotation", [-180, 180, 1], () => app.arm.wrist, (v) => app.setWrist(v), deg), slider("grip", "Claw", [0, 100, 1], () => app.arm.gripGoal * 100, (v) => app.setClaw(v / 100), pct)],
  "sleeve-slider": [tune("sleeve", "Sleeve opacity", pct)],
  "sound-sliders": [slider("volume", "Volume", [0, 100, 5], () => settings.volume * 100, (v) => change({ volume: v / 100 }), pct)],
};
for (const id in groups) $(id).append(...groups[id].map((s) => s.el));

// Same command set for the page, the console and any bot that can run script in the page.
window.armSim = { command: (c) => app.command(c), say: (t) => app.phrase(t), state: () => ({ ...copilot.state(), mode: app.modes.mode, estop: app.modes.estop, copilotArms: app.modes.arms().map((a) => a.index + 1) }), pose: (i = app.active) => poseCommand(world.arms[i].q, null), results: () => copilot.results.slice() };

const press = (sel, key, on) => all(sel).forEach((b) => b.setAttribute("aria-pressed", on(b.dataset[key]))), set = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };
/** One or two lines on what the arms are doing and what you can do about it. */
function note() {
  const b = world.build, { on, mine } = app.auto, D = app.director, roam = D.choice === "random" ? " Then something else, picked at random." : D.choice === "vote" ? " When it is done, the arms vote on what comes next." : "";
  if (!on) return b?.game ? "Press Autonomous to carry on with the game." : b ? "Bring a part to its glowing place and it locks by itself. Press Autonomous to let the arms carry on." : "Pick what the arms do, or press Autonomous. All four arms then work without you.";
  if (b?.game) return Object.values(b.sides).includes("you") ? `${b.game.note} Click a piece and then a square, and the arms move it. Or take an arm and move it yourself.` : `${b.game.note} Each side has two arms. Choose a side to play against them.${roam}`;
  if (mine !== null) return `You have arm ${mine + 1}. Press Autonomous to give it back.`;
  return `${b ? `${b.kit.note || `The arms are putting ${b.kit.title} together.`} Move or pick an arm to help.` : "The arms go from one block pattern to the next."}${roam}`;
}
function hud() {
  const a = app.arm, m = app.modes; set("status", app.status());
  press("[data-arm]", "arm", (v) => (v === "none" ? app.free : !app.free && +v === app.active)); press("[data-own]", "own", (v) => m.uses(+v)); press("[data-count]", "count", (v) => m.arms().length === +v); press("[data-mode]", "mode", (v) => v === m.mode && !m.estop); press("[data-gesture]", "gesture", (v) => v === app.gesture); press("[data-layout]", "layout", (v) => v === app.layout);
  all("[data-own]").forEach((b) => { b.disabled = !app.free && +b.dataset.own === app.active; b.lastElementChild.textContent = m.owner(+b.dataset.own); }); $("hold").setAttribute("aria-pressed", m.held); document.querySelector('[data-count="4"]').disabled = !app.free;
  for (const id in groups) groups[id].forEach((s) => s.sync());
  if (document.activeElement !== $("finish")) $("finish").value = settings.finish; $("demo").checked = app.demo; $("xray").checked = !!bench.xray; $("tube").checked = bench.showTube; $("tilt").checked = settings.tilt; $("cables").checked = settings.cables; $("read").checked = settings.readAloud;
  set("mute", settings.muted ? "Sound off" : "Sound on"); set("record", app.recorder.on ? "Pause" : "Record"); set("rec-status", app.recorder.status);
  const s = sections(a.q); set("pose", `Lower ${deg(s[0].bend)} toward ${deg(s[0].dir)}, upper ${deg(s[1].bend)} toward ${deg(s[1].dir)}`);
  if ($("motors").open) { const l = app.load(); set("load", `Hardest pull: ${l.id}, ${l.pull.toFixed(1)} N. The busiest motor is at ${Math.round(l.share * 100)}% of its limit.`); set("turns", l.turns.map((v, i) => `${TENDON.list[i][0]} ${Math.round(v)}°`).join(", ")); }
  const bd = world.build, game = bd?.game; if (document.activeElement !== menu) menu.value = app.director.choice; $("sides").hidden = !game; if (game) all("[data-side]").forEach((b) => { const s = b.dataset.side; if (s !== "arms") set(b.id, `You: ${game.sides[s].replace("the ", "")}`); b.setAttribute("aria-pressed", s === "arms" ? !Object.values(bd.sides).includes("you") : bd.sides[s] === "you"); });
  set("pass", bd ? "Hand off" : "Pass block"); $("share").disabled = !bd?.contact || !!game; $("pass").disabled = !!game; set("reset", bd ? "Start over" : "Reset blocks");
  press("[data-part]", "part", (v) => v === app.part);
  set("auto-note", note()); const link = LOOKS_LIKE[bd?.kit.id], look = $("looks"); look.hidden = !link; if (link) look.firstElementChild.href = link;
  if ($("data").open) { $("tendons").innerHTML = tendons(a.q).map((t) => `<div><dt>${t.id}</dt><dd>${t.mm.toFixed(1)}</dd></div>`).join(""); set("json", app.json()); }
}
function resize() { if (renderer.xr.isPresenting) return; const r = canvas.parentElement.getBoundingClientRect(); renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height; camera.fov = camera.aspect < 1 ? 52 : 38; camera.updateProjectionMatrix(); }
new ResizeObserver(resize).observe(canvas.parentElement);

let bench, xr;
try {
  const rig = await loadRig(`${import.meta.env.BASE_URL}models/arm_v3_v6_lite.glb`);
  bench = new BenchView(world, rig); scene.add(bench.group); app.view = bench; xr = new XRControl({ renderer, scene, bench, world, app, listener, toggleBridge });
  $("loading").remove(); resize();
  let last = performance.now(), acc = 0, slow = 0;
  renderer.setAnimationLoop((t) => {
    const now = t || performance.now(), dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
    xr.frame(dt); acc = Math.min(acc + dt, 0.1);
    while (acc >= 1 / 90) { app.step(1 / 90); acc -= 1 / 90; } // fixed step: same motion at any frame rate
    app.after(dt); bench.update(app.free ? -1 : app.active); if (!renderer.xr.isPresenting) handle.visible = !app.free; const tip = app.arm.pose.tip; handle.position.set(tip[0], tip[1], tip[2]);
    if ((slow += dt) > 0.12 && !renderer.xr.isPresenting) { slow = 0; hud(); }
    if (!renderer.xr.isPresenting) orbit.update(); renderer.render(scene, camera);
  });
  if (new URLSearchParams(location.search).has("debug")) window.__test = { orbit, world, copilot, app, renderer, xr, bench, camera, settings };
} catch (e) { if ($("loading")) $("loading").textContent = `The arm model did not load. Reload the page to try again. (${e.message})`; throw e; }

async function offer(id, mode) {
  const b = $(id), ok = await navigator.xr?.isSessionSupported?.(mode).catch(() => false); b.hidden = !ok;
  b.onclick = () => xr.start(mode).catch((e) => app.say(`Could not start: ${e.message}`)); return ok;
}
const any = (await Promise.all([offer("vr", "immersive-vr"), offer("ar", "immersive-ar")])).some(Boolean); $("no-xr").hidden = any;
