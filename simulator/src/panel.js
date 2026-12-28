// The floating headset menu: a chip that opens into seven tabs, drawn on a canvas.
import * as THREE from "three";
import { settings, change, RANGE } from "./settings.js";
import { SECTION_MAX, TENDON } from "./config.js";
import { PARTS, total } from "./parts.js";
import { MODES } from "./modes.js";
import { ACTIVITIES } from "./director.js";

export const SIZE = { w: 0.34, h: 0.46, px: 740, py: 1001 };
const M = 24, GAP = 10, ROW = 66, HEAD = 92, cap = (s) => s[0].toUpperCase() + s.slice(1);
export class Panel {
  constructor(app, extra) {
    this.app = app; this.x = extra; this.tab = "tuning"; this.open = true; this.hover = null; this.last = ""; this.pressed = 0; this.page = 0;
    this.canvas = document.createElement("canvas"); this.canvas.width = SIZE.px; this.canvas.height = SIZE.py;
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(SIZE.w, SIZE.h), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true })); this.mesh.visible = false;
    this.build();
  }
  rows() {
    const a = this.app, m = a.modes, x = this.x, b = (id, label, run, on, danger) => ({ id, label, run, on, danger }), s = (id, label, get, set, range, show) => ({ id, label, slider: true, get, set, range, show });
    const tune = (k, label, show) => s(k, label, () => settings[k], (v) => { change({ [k]: v }); if (k === "height") x.setHeight(); }, RANGE[k], show);
    const sec = (i, label) => s(`s${i}`, label, () => a.arm.q[i], (v) => a.setSection(i, v), [-SECTION_MAX[0], SECTION_MAX[0], 1], (v) => `${Math.round(v)}°`);
    const info = (label) => ({ id: "info", label, info: true, run() {} });
    const arms = (id, label, run, on) => [0, 1, 2, 3].map((i) => b(`${id}${i}`, label(i), () => run(i), () => on(i)));
    const PER = 8, pages = Math.ceil(PARTS.length / PER), part = (i) => PARTS[this.page * PER + i];
    return {
      parts: [
        ...Array.from({ length: PER }, (_, i) => [b(`part${i}`, () => { const p = part(i); return p ? `${p.count ? `${p.count} x ` : ""}${p.name}` : ""; }, () => part(i) && a.showPart(part(i).id), () => !!part(i) && a.part === part(i).id)]),
        [b("prev", "Back", () => { this.page = (this.page + pages - 1) % pages; }), info(() => `${this.page + 1} of ${pages}, $${total().toFixed(0)}`), b("next", "More", () => { this.page = (this.page + 1) % pages; })],
      ],
      play: [
        [b("random", "Surprise me", () => a.choose("random"), () => a.director.choice === "random"), b("vote", "Arms choose", () => a.choose("vote"), () => a.director.choice === "vote")],
        ...ACTIVITIES.reduce((out, t, i) => { if (i % 3 === 0) out.push([]); out.at(-1).push(b(t.id, t.short, () => a.choose(t.id), () => a.auto.on && a.director.now === t.id)); return out; }, []),
        ["arms", 1, -1].map((s) => b(`side${s}`, () => (s === "arms" ? "Arms play" : `You: ${(a.world.build?.game?.sides[s] || (s > 0 ? "first" : "second")).replace("the ", "")}`), () => a.setSides(s), () => { const g = a.world.build?.game && a.world.build.sides; return s === "arms" ? (g ? !Object.values(g).includes("you") : a.sides === "arms") : g ? g[s] === "you" : a.sides === s; })),
        [b("auto", () => (!a.auto.on ? "Start" : m.held ? "Carry on" : "Pause"), () => (a.auto.on ? m.hold() : m.set("autonomous")), () => a.auto.on && !m.held), b("next", "Next", () => a.director.next())],
      ],
      tuning: [
        [tune("motionScale", "Movement", (v) => `${v.toFixed(2)}x`)], [tune("sensitivity", "Claw sensitivity", (v) => `${v.toFixed(2)}x`)], [tune("damping", "Smoothing", (v) => v.toFixed(2))], [tune("maxClamp", "Max clamp", (v) => `${v}%`)],
        [tune("closed", "Closed distance", (v) => `${v} mm`)], [tune("open", "Open distance", (v) => `${v} mm`)], [tune("height", "Table height", (v) => `${v.toFixed(2)} m`)],
        [b("cal-open", "Set open", () => x.calibrate("open")), b("cal-closed", "Set closed", () => x.calibrate("closed")), b("tune-reset", "Reset", () => a.resetTuning())],
        [b("recal", "Set height", () => x.recalibrate()), b("height-reset", "Default height", () => x.defaultHeight()), b("floor", "Reset floor", () => x.resetFloor())],
        [b("size", () => `Size ${settings.scale}x`, () => x.nextSize()), b("hand", () => `${cap(settings.hand)} hand`, () => x.swapHand()), b("tilt", "Hand tilt", () => { change({ tilt: !settings.tilt }); x.resetFloor(); }, () => settings.tilt)],
      ],
      copilot: [
        arms("own", (i) => () => `${i + 1} ${m.owner(i)}`, (i) => m.toggle(i), (i) => m.uses(i)),
        [0, 1, 2, 3, 4].map((n) => b(`count${n}`, `${n} arm${n === 1 ? "" : "s"}`, () => m.count(n), () => m.arms().length === n)),
        [b("stack3", "Stack 3", () => a.command({ cmd: "stack", count: 3 })), b("stack4", "Stack 4", () => a.command({ cmd: "stack", count: 4 }))],
        ...[MODES.slice(0, 2), MODES.slice(2, 4), MODES.slice(4)].map((r) => [...r.map((k) => b(k, cap(k), () => m.set(k), () => m.mode === k && !m.estop)), ]),
        [b("join", "Join (wave)", () => m.join()), b("ready", "Home / ready", () => m.ready())], [b("hold", "Hold", () => m.hold(), () => m.held), b("pass", () => (a.world.build ? "Hand off" : "Pass block"), () => a.handOff()), b("share", "Carry together", () => a.carryTogether())],
        [b("estop", "E-stop / release", () => m.stop(), null, true)],
      ],
      manual: [
        [b("arm-none", "None", () => a.release(), () => a.free), ...arms("arm", (i) => `Arm ${i + 1}`, (i) => a.setActive(i), (i) => !a.free && a.active === i)],
        ["open", "fist", "pinch"].map((g) => b(g, g === "pinch" ? "Pinch + twist" : cap(g), () => a.setGesture(g), () => a.gesture === g)),
        [["home", "Home"], ["reach", "Reach"], ["cbend", "C-bend"], ["scurve", "S-curve"], ["grip", "Grip"]].map(([k, l]) => b(`p-${k}`, l, () => a.preset(k))),
        [b("demo", "Demo", () => a.setDemo(!a.demo), () => a.demo), b("xray", "X-ray", () => a.setXray(!a.view?.xray), () => a.view?.xray), b("tube", "Sleeve", () => { a.view.showTube = !a.view.showTube; }, () => a.view?.showTube), b("single", "One arm", () => a.setLayout(a.layout === "single" ? "bench" : "single"), () => a.layout === "single")],
        [sec(0, "Lower pitch")], [sec(1, "Lower yaw")], [sec(2, "Upper pitch")], [sec(3, "Upper yaw")],
        [s("wrist", "Bearing rotation", () => a.arm.wrist, (v) => a.setWrist(v), [-180, 180, 1], (v) => `${Math.round(v)}°`)], [s("claw", "Claw", () => a.arm.gripGoal * 100, (v) => a.setClaw(v / 100), [0, 100, 1], (v) => `${Math.round(v)}%`)],
      ],
      motors: [
        [b("cables", "Show motors and tendons", () => change({ cables: !settings.cables }), () => settings.cables)],
        [tune("sleeve", "Sleeve opacity", (v) => `${v}%`)], [tune("motor", "Motor speed", (v) => `${v}°/s`)], [tune("preload", "Tendon preload", (v) => `${v.toFixed(1)} N`)], [tune("band", "Finger band strength", (v) => `${v.toFixed(2)}x`)],
        [info(() => `Hardest pull: ${a.load().id}, ${a.load().pull.toFixed(1)} N`)], [info(() => `Busiest motor: ${Math.round(a.load().share * 100)}% of its limit`)],
        [info("How far each spool has turned:")], ...[0, 4].map((k) => [0, 1, 2, 3].map((n) => info(() => `${TENDON.list[k + n][0]}: ${Math.round(a.load().turns[k + n])}°`))),
      ],
      system: [
        [b("rec", () => (a.recorder.on ? "Pause recording" : "Record motion"), () => a.toggleRecord(), () => a.recorder.on)], [b("jsonl", "Save JSONL", () => a.export("jsonl")), b("csv", "Save CSV", () => a.export("csv"))],
        [b("reset", () => (a.world.build ? "Start over" : "Reset blocks"), () => a.reset()), b("follow", "Menu follows", () => change({ follow: !settings.follow }), () => settings.follow)],
        [b("mute", () => (settings.muted ? "Sound off" : "Sound on"), () => change({ muted: !settings.muted }), () => !settings.muted), b("finish", () => settings.finish, () => a.nextFinish())], [s("volume", "Volume", () => settings.volume * 100, (v) => change({ volume: v / 100 }), [0, 100, 5], (v) => `${Math.round(v)}%`)],
        [b("talk", () => (x.canTalk() ? (x.listening() ? "Listening…" : "Talk") : "Talk is not available here"), () => x.talk(), () => x.listening())],
        [b("bridge", () => (a.bridge?.open ? "Disconnect robot" : "Connect robot"), () => x.bridge(), () => a.bridge?.open)], [b("robot-stop", "Stop robot", () => a.bridge?.send({ cmd: "stop" }), null, true)],
        [b("exit", "Leave headset view", () => x.exit())],
      ],
    };
  }
  build() {
    const W = SIZE.px - 2 * M, place = (list, y, h = ROW) => { const w = (W - GAP * (list.length - 1)) / list.length; list.forEach((c, i) => (c.rect = [M + i * (w + GAP), y, w, h])); return list; };
    this.tabs = {}; const rows = this.rows();
    this.chip = { id: "chip", label: () => (this.open ? "Close" : "Menu"), run: () => { this.open = !this.open; }, rect: [SIZE.px - M - 130, 16, 130, 60] };
    const tabs = place(["play", "tuning", "copilot", "manual", "motors", "parts", "system"].map((t) => ({ id: `tab-${t}`, label: t === "copilot" ? "Co-pilot" : cap(t), run: () => { this.tab = t; }, on: () => this.tab === t })), HEAD + 6, 58);
    for (const t in rows) { let y = HEAD + 80; this.tabs[t] = [this.chip, ...tabs, ...rows[t].flatMap((r) => { const p = place(r, y); y += ROW + GAP + (r[0].slider ? 6 : 2); return p; })]; }
  }
  get controls() { return this.open ? this.tabs[this.tab] : [this.chip]; }
  find(id) { return this.controls.find((c) => c.id === id); }
  point(uv) { return { x: uv.x * SIZE.px, y: (1 - uv.y) * SIZE.py }; }
  at(uv) { const { x, y } = this.point(uv); return this.controls.find((b) => !b.info && x >= b.rect[0] && x <= b.rect[0] + b.rect[2] && y >= b.rect[1] && y <= b.rect[1] + b.rect[3]) || null; }
  covers(uv) { return this.open || this.point(uv).y < HEAD; }
  press(b) { const t = performance.now(); if (!b || b.slider || t - this.pressed < 250) return false; this.pressed = t; b.run(); this.app.sound.click(920, 0.06); this.draw(true); return true; }
  slide(b, uv) { const [x, , w] = b.rect, [lo, hi, st] = b.range, k = Math.min(1, Math.max(0, (this.point(uv).x - x - 14) / (w - 28))); b.set(+(Math.round((lo + k * (hi - lo)) / st) * st).toFixed(2)); }
  draw(force) {
    const text = (c) => (typeof c.label === "function" ? c.label() : c.label), list = this.controls;
    const key = JSON.stringify([this.open, this.tab, this.status, this.hover?.id, list.map((c) => (c.slider ? c.show(c.get()) : [text(c), !!c.on?.()]))]); if (key === this.last && !force) return; this.last = key;
    const g = this.canvas.getContext("2d"), box = (x, y, w, h, r, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
    g.clearRect(0, 0, SIZE.px, SIZE.py); box(0, 0, SIZE.px, this.open ? SIZE.py : HEAD, 28, "rgba(22,26,32,0.95)");
    g.textBaseline = "middle"; g.textAlign = "left"; g.fillStyle = "#eef1f4"; g.font = "600 27px system-ui"; g.fillText(this.status || "", M + 4, 47, SIZE.px - 2 * M - 160);
    for (const c of list) {
      const [x, y, w, h] = c.rect, hot = this.hover === c;
      if (c.slider) {
        const v = c.get(), k = Math.min(1, Math.max(0, (v - c.range[0]) / (c.range[1] - c.range[0]))), px = x + 14 + k * (w - 28);
        if (hot) box(x, y, w, h, 14, "#2a313b"); g.fillStyle = "#c5cdd7"; g.font = "26px system-ui"; g.textAlign = "left"; g.fillText(c.label, x + 14, y + 20); g.textAlign = "right"; g.fillStyle = "#eef1f4"; g.fillText(c.show(v), x + w - 14, y + 20);
        box(x + 14, y + 45, w - 28, 10, 5, "#3b4450"); box(x + 14, y + 45, Math.max(10, px - x - 14), 10, 5, "#1f8f9f"); g.fillStyle = "#fff"; g.beginPath(); g.arc(px, y + 50, 13, 0, 7); g.fill();
      } else if (c.info) { g.fillStyle = "#c5cdd7"; g.textAlign = "left"; g.font = "26px system-ui"; g.fillText(text(c), x + 14, y + h / 2, w - 28); }
      else { box(x, y, w, h, 14, c.danger ? (hot ? "#e4483d" : "#b5302a") : c.on?.() ? "#1f7f8d" : hot ? "#4a5563" : "#323a45"); g.fillStyle = "#fff"; g.textAlign = "center"; g.font = "600 26px system-ui"; g.fillText(text(c), x + w / 2, y + h / 2 + 1, w - 12); }
    }
    this.tex.needsUpdate = true;
  }
}
