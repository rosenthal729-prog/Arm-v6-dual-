// Every bought part, where it sits, and what it costs. Sizes in millimetres.
// Quantities and prices follow the team's parts list (Dec 17 to 19, 2026, before shipping and tax). "est" marks a size nobody has confirmed.
import { ARM_BASES, BENCH } from "./config.js";
import { SERVO, motorLayout } from "./motors.js";

const amazon = (id) => `https://www.amazon.com/dp/${id}`, ada = (n) => `https://www.adafruit.com/product/${n}`;
// id, name, how many are modelled, packs to buy, price each, size, where it sits, link
const row = (id, name, count, buy, price, size, where, link, note = "") => Object.freeze({ id, name, count, buy, price, size, where, link, note });
export const PARTS = Object.freeze([
  row("servo", "MG90S tendon servos, 8-pack", 32, 4, 23.98, "22.8 x 12.2 x 28.5", "three tiers under each arm", amazon("B01JY3H4MA")),
  row("shift", "JX PS-1143HB shift servo", 4, 4, 4.9, "19.8 x 8.2 x 22", "in each claw", "https://begreatrchobbystore.com/products/jx-servo-ps-1143hb-37g-plastic-gear-analog-servo-362"),
  row("n20", "GA12-N20 6 V claw motor", 4, 4, 7.49, "12 x 10 x 26", "in each claw", amazon("B0BFQXFNTK")),
  row("clamp", "CAMVATE 1121 desk clamp", 4, 4, 8.2, "opens 3 to 42", "one on each side of the desk", amazon("B018RLY6B2"), "est"),
  row("ball", "12 mm Delrin balls, 100", 32, 1, 17.95, "12 across", "one in each joint", amazon("B08F7HHJ9M")),
  row("line", "0.8 mm UHMWPE tendon line, 100 ft", 44, 1, 9.95, "0.8 thick", "arms and claws", amazon("B0829KT3FV")),
  row("bearing", "6703 wrist bearing", 4, 4, 9.59, "17 x 23 x 4", "in each claw", "https://bearings.net/products/premium-6703-bearing-17x23x4mm-open"),
  row("screw", "M2.5 screw kit", 0, 1, 9.99, "M2.5 x 4 to 20", "bases, caps and trays, not drawn", amazon("B0CSFKSTMB")),
  row("pin", "2 x 10 mm dowel pins, 60", 24, 1, 5.99, "2 x 10", "finger hinges", amazon("B0F28XKTMW")),
  row("switch", "Lever microswitches, 5-pack", 8, 2, 5.85, "22 lever", "two in each claw, not drawn", amazon("B0BX3SDR6N"), "needs 2 packs"),
  row("esp32", "ESP32 30-pin board", 4, 4, 9.99, "52 x 28", "control box", amazon("B0DF56JRDW")),
  row("pca", "PCA9685 servo driver", 4, 4, 14.95, "62.5 x 25.4", "control box", ada(815)),
  row("drv", "DRV8833 motor driver", 4, 4, 5.95, "26 x 18", "control box", ada(3297)),
  row("ina", "INA219 current sensor", 4, 4, 9.95, "25.6 x 20.4", "control box", ada(904)),
  row("shunt", "R005 shunt resistors, 50", 4, 1, 11.1, "6.3 x 3.2", "on each INA219", amazon("B0CN69MFF4")),
  row("psu", "6 V 10 A power supply", 4, 4, 17.99, "118 x 52 x 33", "tray corners", amazon("B01GHN2S7Q"), "est"),
  row("buck", "6 V to 5 V converter", 4, 4, 6.99, "46 x 14 x 10", "control box", amazon("B01HM12N2C"), "est"),
  row("cap", "4700 µF capacitors, 5", 4, 1, 7.6, "16 x 30", "control box", amazon("B0CVMQLCRT"), "est"),
  row("signal", "22 AWG signal wire", 0, 1, 15.99, "22 AWG", "tray", amazon("B07G2JWYDW")),
  row("rail", "18 AWG power wire", 0, 1, 9.48, "18 AWG", "tray", amazon("B01AQOI36M")),
  row("estop", "22 mm latching E-stop with box", 4, 4, 9.99, "72 x 72 x 58", "desk corners", amazon("B0GY89KHG7"), "est"),
  row("holder", "5 x 20 mm fuse holders, 5", 4, 1, 8.26, "15 x 38", "control box", amazon("B0FNN5H8JY"), "est"),
  row("fuse", "8 A fuses, 100", 4, 1, 15.13, "5 x 20", "in the holders", amazon("B07TXJY4D2")),
  row("jetson", "Jetson Orin Nano Super kit", 1, 1, 399, "100 x 79 x 21", "tray centre, on top", amazon("B0BZJTQ5YP")),
  row("nvme", "1 TB NVMe drive", 1, 1, 163.99, "80 x 22", "under the Jetson", amazon("B0D7MLHCQ7")),
  row("hub", "Sabrent HB-BUP7 powered USB hub", 1, 1, 44.99, "107 x 48 x 24", "tray centre, below the Jetson", "https://sabrent.com/products/HB-BUP7"),
  row("camera", "Arducam IMX219 camera", 1, 1, 15.99, "25 x 24", "mast at the back", amazon("B082NVPC1N")),
]);
export const total = () => PARTS.reduce((s, p) => s + p.buy * p.price, 0);
export const MISSING = Object.freeze(["Rubber bands: 24, two sizes", "A power strip with 6 outlets, for 4 arm supplies, the Jetson and the hub", "Camera mast and a longer camera cable", "The printed parts: arms, claws, spools, motor plates, control boxes and tray"]);

export const TRAY = Object.freeze({ half: BENCH.half, floor: -0.131, wall: 0.003 });
const q = 0.001;
/**
 * Every box in the tray and on the desk, in bench metres: { part, x, y, z, w, h, d, yaw }.
 * w runs along the box's own x axis before the yaw about the vertical. y is the centre.
 */
export function placements() {
  const out = [], put = (part, x, y, z, w, h, d, yaw = 0, extra = {}) => out.push({ part, x, y, z, w: w * q, h: h * q, d: d * q, yaw, ...extra });
  ARM_BASES.forEach((b, i) => {
    const heading = Math.atan2(b.z, b.x), c = Math.cos(heading), s = Math.sin(heading), R = Math.hypot(b.x, b.z);
    for (const m of motorLayout(i)) put("servo", b.x + m.centre[0] - SERVO.shaft * Math.cos(m.angle), b.y + m.centre[1] - SERVO.spool / 2 - 0.004 - SERVO.tall * 0.4, b.z + m.centre[2] - SERVO.shaft * Math.sin(m.angle), 22.8, 22.8, 12.2, -m.angle, { arm: i });
    // Power supply in the corner, behind the motor stack.
    const r = R + 0.105; put("psu", r * c, TRAY.floor + 0.0195, r * s, 52, 33, 118, -heading, { arm: i });
    // E-stop on the desk corner.
    const k = BENCH.half - 0.042; put("estop", k * Math.sign(b.x), 0.018, k * Math.sign(b.z), 72, 36, 72, 0, { arm: i });
    // Control box on the side after this arm. Local axes: a = away from the centre, t = along the edge.
    const side = heading - Math.PI / 4, ca = Math.cos(side), sa = Math.sin(side), base = 0.212, floor = TRAY.floor + 0.006;
    const board = (part, a, t, up, w, h, d) => put(part, (base + a * q) * ca - t * q * sa, floor + (up + h / 2) * q, (base + a * q) * sa + t * q * ca, d, h, w, -side, { arm: i });
    board("box", 0, 0, -3, 114, 3, 78);
    board("esp32", -22, -27, 4, 52, 12, 28); board("drv", -22, 15, 4, 26, 5, 18); board("ina", -22, 43, 4, 25.6, 5, 20.4); board("shunt", -22, 43, 9, 6.3, 1, 3.2);
    board("pca", 7, -20, 4, 62.5, 14, 25.4); board("cap", 7, 24, 0, 16, 30, 16); board("holder", 7, 46, 0, 15, 15, 24);
    board("buck", 29, -20, 2, 46, 10, 14); board("fuse", 7, 46, 15, 5, 2, 20);
    const cl = BENCH.half + 0.008, off = 0.105; put("clamp", cl * ca - off * sa, -0.012, cl * sa + off * ca, 14, 62, 30, -side, { arm: i });
  });
  put("jetson", 0, -0.040, 0, 100, 21, 79); put("nvme", 0, -0.0535, 0, 80, 3, 22); put("hub", 0, TRAY.floor + 0.018, 0, 107, 24, 48);
  put("camera", 0, 0.330, -0.240, 25, 24, 9, 0, { pitch: 0.95 });
  return out;
}
/** The four corners of a placed box, on the plan. */
export const corners = (p) => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => { const x = (a * p.w) / 2, z = (b * p.d) / 2, c = Math.cos(p.yaw), s = Math.sin(p.yaw); return [p.x + x * c + z * s, p.z - x * s + z * c]; });
export function overlap(a, b) { // separating axes on the plan, after the heights
  if (Math.abs(a.y - b.y) >= (a.h + b.h) / 2 - 1e-6) return false;
  const A = corners(a), B = corners(b);
  for (const P of [A, B]) for (let i = 0; i < 2; i++) { const n = [P[i][1] - P[i + 1][1], P[i + 1][0] - P[i][0]], pr = (S) => S.map((v) => v[0] * n[0] + v[1] * n[1]), a1 = pr(A), b1 = pr(B); if (Math.max(...a1) <= Math.min(...b1) + 1e-9 || Math.max(...b1) <= Math.min(...a1) + 1e-9) return false; }
  return true;
}
