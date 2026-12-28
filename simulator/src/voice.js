// Typed or spoken phrases that control the simulator. Nothing is sent to a bot.
const NUM = { one: 1, two: 2, three: 3, four: 4 }, n = (s) => NUM[s] || +s;
export function parsePhrase(text) {
  const s = String(text || "").toLowerCase().replace(/[_-]+/g, " ").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim(); let m;
  if (!s) return null;
  if (/\b(e stop|emergency stop|stop all|stop)\b/.test(s)) return { do: "stop" };
  if ((m = /\bstack (one|two|three|four|[1-4])\b/.exec(s))) return { do: "stack", count: n(m[1]) };
  if (/\bstack\b/.test(s)) return { do: "stack", count: 3 };
  if (/\b(4 arm|four arm|bench|all arms)\b/.test(s)) return { do: "layout", layout: "bench" };
  if (/\b(single arm|close up|one arm)\b/.test(s)) return { do: "layout", layout: "single" };
  if (/\b(open claw|open hand|open the claw|release)\b/.test(s)) return { do: "claw", value: 0 };
  if (/\b(close claw|close the claw|close hand|make a fist|fist|grip)\b/.test(s)) return { do: "claw", value: 1 };
  if (/\b(build|assemble)\b/.test(s)) return { do: "build" };
  if (/\breset (blocks|objects)\b/.test(s)) return { do: "reset" };
  if (/\b(reset arm|reset|home|straighten|straight)\b/.test(s)) return { do: "home" };
  if ((m = /\bbend (left|right|forwards?|back|backwards?)\b/.exec(s))) return { do: "nudge", x: { left: -1, right: 1 }[m[1]] || 0, z: m[1].startsWith("forward") ? -1 : m[1].startsWith("back") ? 1 : 0 };
  if ((m = /\b(command|assist|mirror|collaborate|autonomous)\b/.exec(s))) return { do: "mode", mode: m[1] };
  if (/\b(no arms?|zero arms|hands off|let go)\b/.test(s)) return { do: "none" };
  if ((m = /\barm (one|two|three|four|[1-4])\b/.exec(s))) return { do: "arm", arm: n(m[1]) - 1 };
  return null;
}
export class Listener {
  constructor(onText, onState) { const C = window.SpeechRecognition || window.webkitSpeechRecognition; this.supported = !!C; this.onText = onText; this.onState = onState; this.C = C; }
  start() {
    if (!this.C || this.r) return; const r = this.r = new this.C(); r.lang = "en-US"; r.interimResults = false; let text = "", error = "";
    r.onresult = (e) => { text = [...e.results].map((k) => k[0].transcript).join(" "); }; r.onerror = (e) => { error = e.error; };
    r.onend = () => { this.r = null; this.onState(false, error === "not-allowed" ? "The browser blocked the microphone" : ""); if (text) this.onText(text); };
    try { r.start(); this.onState(true, ""); } catch { this.r = null; this.onState(false, "The microphone did not start"); }
  }
  stop() { this.r?.stop(); }
}
