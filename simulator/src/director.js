// What the arms do in autonomous mode: something you pick, one thing after another at random, or whatever the arms vote for.
import { KITS } from "./build.js";
import { GAMES } from "./boards.js";

const cap = (s) => s[0].toUpperCase() + s.slice(1), REST = 8, STALL = 150, BLOCK_JOBS = 4, LONG = 600; // seconds, seconds, building jobs before moving on, and seconds for one game when mixing it up
export const ACTIVITIES = Object.freeze([
  { id: "blocks", kind: "blocks", title: "Block patterns", short: "Blocks", name: "to stack blocks" },
  ...Object.values(KITS).map((k) => ({ id: `build:${k.id}`, kind: "build", title: cap(k.title.replace(/^(the|a) /, "")), short: cap(k.title.replace(/^(the|a) /, "").replace(/^(toy|planetary|Greek) /, "")), name: k.title })),
  ...Object.values(GAMES).map((g) => ({ id: `game:${g.id}`, kind: "game", title: cap(g.title), short: cap(g.title), name: g.title })),
].map(Object.freeze));
export const ROAM = Object.freeze({ random: "Surprise me", vote: "Let the arms choose" });
export const activity = (id) => ACTIVITIES.find((a) => a.id === id);

export class Director {
  constructor(app, random = Math.random) {
    Object.assign(this, { app, random }); this.choice = "blocks"; this.now = "blocks"; this.bag = []; this.wait = 0; this.still = 0; this.mark = "";
    // Each arm starts with its own likes, from 0 to 1. A job that goes smoothly is liked a little more, a fiddly one a little less, and anything done recently gets boring.
    this.likes = [0, 1, 2, 3].map(() => Object.fromEntries(ACTIVITIES.map((a) => [a.id, random()]))); this.bored = {};
  }
  get roaming() { return this.choice in ROAM; }
  /** Pick an activity, "random" or "vote". Starts straight away. */
  choose(choice) { if (!(choice in ROAM) && !activity(choice)) return false; this.choice = choice; this.bag = []; if (this.roaming) this.next(); else this.go(choice); return true; }
  go(id, why = "") { this.now = id; this.wait = this.still = this.played = 0; for (const k in this.bored) this.bored[k] *= 0.7; this.bored[id] = 1.5; this.app.begin(activity(id)); this.app.say(why || this.app.status()); }
  /** On to something else. */
  next() {
    if (this.choice === "vote") { const v = this.vote(); return this.go(v.id, v.text); }
    if (this.choice !== "random") { const i = ACTIVITIES.findIndex((a) => a.id === this.now); this.choice = ACTIVITIES[(i + 1) % ACTIVITIES.length].id; return this.go(this.choice); }
    if (!this.bag.length) { this.bag = ACTIVITIES.map((a) => a.id).filter((id) => id !== this.now); for (let i = this.bag.length - 1; i > 0; i--) { const k = Math.floor(this.random() * (i + 1)); [this.bag[i], this.bag[k]] = [this.bag[k], this.bag[i]]; } } // everything once before anything twice
    const id = this.bag.pop(); this.go(id, `Next up: ${activity(id).title}`);
  }
  /** Every arm names its favourite. The most votes win, and a tie goes to the one liked most overall. */
  vote() {
    const like = (i, id) => this.likes[i][id] - (this.bored[id] || 0) + this.random() * 0.25, votes = {}, sum = {}; this.likes.forEach((_, i) => { let best = null; for (const a of ACTIVITIES) { const v = like(i, a.id); sum[a.id] = (sum[a.id] || 0) + v; if (!best || v > best.v) best = { v, id: a.id }; } (votes[best.id] ??= []).push(i + 1); });
    const id = Object.keys(votes).sort((a, b) => votes[b].length - votes[a].length || sum[b] - sum[a])[0], who = votes[id]; return { id, votes, text: `${who.length > 1 ? `Arms ${who.slice(0, -1).join(", ")} and ${who.at(-1)} want` : `Arm ${who[0]} wants`} ${activity(id).name}` };
  }
  learn() { const s = this.app.auto.stats, smooth = s.moved ? s.retries / s.moved : 0; for (const l of this.likes) l[this.now] = Math.min(1, Math.max(0, l[this.now] + (smooth < 0.05 ? 0.06 : -0.1))); }
  finished() { const b = this.app.world.build; return b ? b.done : this.app.auto.stats.plans >= BLOCK_JOBS; }
  /** Called while autonomous mode runs. */
  step(dt) {
    const { world, auto } = this.app, b = world.build; if (auto.mine !== null && world.arms[auto.mine].holding) return;
    if (this.roaming && b?.game && !b.over && !b.mine() && !Object.values(b.sides).includes("you") && (this.played += dt) > LONG) b.call("time is up, counted by pieces");
    if (this.finished()) {
      if (!this.wait && this.roaming) this.learn(); this.wait += dt; if (this.wait < REST + (b?.game ? 6 : 0)) return; // time to look at the result
      if (this.roaming) this.next(); else if (b?.game) this.go(this.now); else if (!b) this.wait = 0; return; // a finished build stays on the table, a game starts again, and blocks just carry on
    }
    this.wait = 0; const mark = `${auto.stats.moved} ${b?.filled?.size ?? 0} ${b?.finished?.size ?? 0} ${b?.moves?.length ?? 0}`; if (mark !== this.mark || b?.mine?.()) { this.mark = mark; this.still = 0; } else if ((this.still += dt) > STALL && this.roaming) { this.app.say("That one is stuck, so on to the next"); this.next(); }
  }
}
