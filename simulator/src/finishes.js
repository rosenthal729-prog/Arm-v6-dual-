// Colour schemes for the arms. metal and rough override the surface of the dark and light parts, glow lights up the fingertips.
const f = (dark, light, ball, tip, tube, extra = {}) => Object.freeze({ dark, light, ball, tip, tube, ...extra });
export const FINISHES = Object.freeze({
  "Black and silver": f(0x171a20, 0xd5dbe4, 0x3a4048, 0x35b8c9, 0x30353d),
  "Mark III": f(0x9e1218, 0xd4a238, 0x2c3038, 0xd4a238, 0x5c0d12),
  "Arctic white": f(0xe9edf1, 0xaab4bf, 0x5b6672, 0x2f8fe0, 0xcfd6dd, { metal: 0.05, rough: 0.45 }),
  "Midnight blue": f(0x14264f, 0xb9c6da, 0x0d1730, 0x4da3ff, 0x101c3a),
  "Stealth": f(0x0c0d0f, 0x24272c, 0x141619, 0x3a3f46, 0x121316, { metal: 0.1, rough: 0.85 }),
  "Polished chrome": f(0xc9d0d8, 0xf2f5f8, 0x8d97a3, 0x22262c, 0x59626d, { metal: 1, rough: 0.12 }),
  "Copper and teal": f(0x0f4b50, 0xc4713c, 0x7a4124, 0x4fe0cf, 0x0b3438),
  "Brass and walnut": f(0x4a2c1a, 0xc9a24a, 0x7d5f22, 0xe8d6a8, 0x35200f, { metal: 0.6, rough: 0.35 }),
  "Safety orange": f(0xe8641b, 0x2b2f35, 0x17191d, 0x17191d, 0x33373d, { metal: 0.05, rough: 0.5 }),
  "Workshop yellow": f(0xf0b51c, 0x33383f, 0x1d2025, 0x1d2025, 0x2a2e34, { metal: 0.05, rough: 0.5 }),
  "Forest green": f(0x1f4a30, 0xc8b98a, 0x2a2f2a, 0xe0c25a, 0x16321f),
  "Violet neon": f(0x1c1230, 0x7b4be0, 0x32205a, 0xff4fd0, 0x140d24, { glow: 0.9 }),
  "Lime neon": f(0x101410, 0x3b443b, 0x1b211b, 0x9dff3a, 0x141914, { glow: 0.9 }),
  "Rose gold": f(0xf1e4e1, 0xd9927f, 0xb06a5a, 0xd9927f, 0xd8c2bd, { metal: 0.35, rough: 0.35 }),
});
