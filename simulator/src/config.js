// One place for every dimension. Units: metres and degrees unless named otherwise.
export const DEG = Math.PI / 180;

export const ARM = Object.freeze({
  sections: [4, 4],          // 8 joints, two tendon groups (lower, upper): fits 8 servos
  joints: 8,
  pitch: 0.0168,             // joint spacing used by the live simulator and the long sleeve
  baseToJoint1: 0.009074,
  joint8ToCap: 0.009074,
  jointMaxDeg: 36.53,        // per-joint tilt limit from kinematics_results.json
  tubeRadius: 0.013925,      // fitted tube, 27.85 mm OD
});
export const SECTION_MAX = ARM.sections.map((n) => n * ARM.jointMaxDeg);

// Tendon travel per radian of section bend, from arm_esp32.ino (K_IN / K_OUT).
export const TENDON = Object.freeze({
  kIn: 10.4297,
  kOut: 9.1103,
  list: [
    ["L0", 0, 0], ["L90", 90, 0], ["L180", 180, 0], ["L270", 270, 0],
    ["U45", 45, 1], ["U135", 135, 1], ["U225", 225, 1], ["U315", 315, 1],
  ],
});

// v6 straight pinch claw, measured from the rigged model.
export const CLAW = Object.freeze({
  tipFromCap: 0.0545,        // top cap to fingertip plane, claw open
  openRadius: 0.00883,
  closedRadius: 0.00033,
  cupDepth: 0.016,           // how far above the tips an object can sit and still be held
  maxCube: 0.0150,           // largest cube that clears the open fingers, with no margin
  proximal: [-4.65, 2.5],
  distal: [0, 15.05],
});

export const BENCH = Object.freeze({
  pedestal: 0.088,           // raises the arm base so 4+4 sections can point straight down
  reach: 0.102,              // one arm per side, this far from the shared centre: the most that still lets every arm place the top of a tower of 4
  radius: 0.24,              // working area
  half: 0.255, corner: 0.045, // square desk top, and the tray under it
});
export const ARM_BASES = [
  [BENCH.reach, 0], // right
  [0, BENCH.reach], // front
  [-BENCH.reach, 0], // left
  [0, -BENCH.reach], // back
].map(([x, z]) => Object.freeze({ x, y: BENCH.pedestal, z }));

/** The gaps between arms lie on the table's diagonals. This turns a layout drawn along the edges onto them: [x, z] in, [x, z] out. */
export const diagonal = (x, z) => [(x + z) * Math.SQRT1_2, (z - x) * Math.SQRT1_2];
/** How far a point lies along the first diagonal, and across it. */
export const along = (p) => (p.x - p.z) * Math.SQRT1_2, across = (p) => (p.x + p.z) * Math.SQRT1_2;
export const DIAGONAL = 45; // heading of the first diagonal, degrees

export const REST = Object.freeze([-15, 140]); // waiting pose: elbow over the arm's own base, so the centre stays clear
export const BLOCK = 0.012;  // 12 mm cube: about 1.5 mm clearance per side in the open claw
