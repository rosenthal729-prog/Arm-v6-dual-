// Motion recording, with the same field names and CSV columns as the earlier app.
export const HZ = 30, LIMIT = 18000; // ten minutes
const TIPS = ["thumb-tip", "index-finger-tip", "middle-finger-tip", "ring-finger-tip", "pinky-finger-tip"];
const poseOf = (j) => (j ? { position: { x: j.x, y: j.y, z: j.z }, quaternion: { qx: j.qx ?? 0, qy: j.qy ?? 0, qz: j.qz ?? 0, qw: j.qw ?? 1 } } : null);
export function frame(d) {
  const j = d.joints;
  return {
    timestampMs: d.timestampMs, sessionId: d.sessionId, handedness: d.handedness, activeArmId: d.activeArmId, wristPose: poseOf(j?.wrist),
    fingertips: Object.fromEntries(TIPS.map((n) => [n, poseOf(j?.[n])])), joints: j || {}, gripSpreadMm: d.gripSpreadMm ?? null, gripNormalized: d.gripNormalized,
    clawProximalDeg: d.clawProximalDeg, clawDistalDeg: d.clawDistalDeg, motionScale: d.motionScale, handVirtualFloorY: null, event: d.event, heldObjectId: d.heldObjectId,
    arms: d.arms, objects: d.objects, taskMeta: { stage: d.stage, step: d.event, success: d.event === "grab" || d.event === "release" },
  };
}
const COLUMNS = ["timestampMs", "sessionId", "handedness", "activeArmId", "event", "heldObjectId", "gripSpreadMm", "gripNormalized", "clawProximalDeg", "clawDistalDeg", "motionScale", "handVirtualFloorY", "wrist_x", "wrist_y", "wrist_z", "wrist_qx", "wrist_qy", "wrist_qz", "wrist_qw", "index_x", "index_y", "index_z"];
const cell = (v) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const toJsonl = (list) => list.map((f) => JSON.stringify(f) + "\n").join("");
export function toCsv(list) {
  return [COLUMNS.join(","), ...list.map((f) => {
    const w = f.wristPose, i = f.fingertips["index-finger-tip"]?.position, all = { ...f };
    for (const k of ["x", "y", "z"]) { all[`wrist_${k}`] = w?.position[k]; all[`index_${k}`] = i?.[k]; }
    for (const k of ["qx", "qy", "qz", "qw"]) all[`wrist_${k}`] = w?.quaternion[k];
    return COLUMNS.map((c) => cell(all[c])).join(",");
  })].join("\n") + "\n";
}
export class Recorder {
  constructor(read) { this.read = read; this.on = false; this.frames = []; this.next = 0; this.session = ""; }
  toggle(now = Date.now()) { this.on = !this.on; if (this.on) { this.frames = []; this.session = `local-${now.toString(36)}`; this.start = now; this.next = now; } return this.on; }
  capture(event = "frame", now = Date.now()) {
    if (!this.on || (event === "frame" && now < this.next)) return;
    if (this.frames.length >= LIMIT) { this.on = false; return; }
    if (event === "frame") this.next = Math.max(this.next + 1000 / HZ, now - 1000 / HZ);
    this.frames.push(frame({ ...this.read(), event, timestampMs: now, sessionId: this.session }));
  }
  get status() { const n = this.frames.length, s = n ? (this.frames[n - 1].timestampMs - this.start) / 1000 : 0; return `${this.on ? "Recording" : "Paused"}, ${n} frames, ${s.toFixed(1)} s`; }
}
export function download(name, text, type) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
