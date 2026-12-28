// Tools the arms pick up by the handle, and how hard they can push. Metres, kilograms and newtons. The forces are estimates.
export const TOOLS = Object.freeze({
  driver: { name: "Screwdriver", tool: true, foot: 0.03, radius: 0.004, mass: 0.006, solids: [{ r: 0.0011, y0: 0, y1: 0.022 }, { r: 0.007, y0: 0.022, y1: 0.024 }] },
  press: { name: "Press tool", tool: true, foot: 0.03, radius: 0.004, mass: 0.008, solids: [{ r: 0.0052, y0: 0, y1: 0.016, hole: 0.0039 }, { r: 0.007, y0: 0.022, y1: 0.024 }] },
});
/** What a claw can push with by grip alone before the handle slips, and with a tool that has a collar. */
export const PUSH = Object.freeze({ grip: 0.8, tool: 3 });
/** Table spots where one arm sets a part down for the next. */
export const HANDOVER = Object.freeze([[70, 70], [-70, -70], [-70, 70], [70, -70]].map(([x, z]) => Object.freeze({ x: x / 1000, z: z / 1000 })));
