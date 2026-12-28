# Arm v3 WebXR simulator

A standalone simulator of the four-arm bench: 8 joints per arm, v6 claw, 12 mm blocks. It is a static site. There is no server, account, webhook or secret.

## Run and deploy

```
npm install
npm test
npm run dev        # local
npm run build      # writes dist/
```

Upload `dist/` to any **HTTPS** static host. WebXR does not start over plain http, except on localhost. If the page is shown inside a frame, the frame needs `allow="xr-spatial-tracking"`. Paths are relative, so any subfolder works.

## In the headset

Open the site in the Quest browser and choose **Enter VR** or **Passthrough**.

- Move your hand to move the claw. The motion is relative to where your hand was when tracking began, divided by the bench size (3x by default).
- Bring your five fingertips together to close the claw, spread them to open it. **Set open** and **Set closed** save your own range.
- Turn your hand to rotate the claw. Point at another arm for half a second to take it.
- Controllers: hold the side button or use the sticks to move, side button and stick to twist, trigger for the claw, A for the next arm, X to talk.
- The menu has six tabs: Tuning, Co-pilot, Manual, Motors, Parts and System. Press with a fingertip, or aim and pinch. Drag the bar on the table edge to change its height.

## On the page

Everything in the headset menu is also on the page, plus presets, section sliders, finish, pose data and the robot link. Keys: 1 to 4 pick an arm, 0 lets go of every arm, O F P for open, fist and pinch, [ ] to twist, arrows and Page Up or Down to move, Space to talk, Escape for E-stop.

Talk controls this simulator only. It uses the browser's speech recognition where there is one, and typing works everywhere. The robot link needs a `wss://` address and firmware set up for 8 joints. It never homes the robot or clears a stop by itself.

## Controlling no arm

Under **Your arm**, choose **None** (or press 0, or say "hands off"). Your hands, controllers, sliders and mouse then move nothing, and the co-pilot can use all four arms. Pick or point at an arm to take it again. Mirror and Assist need an arm of yours to follow, so they are not available. Nothing is sent to a connected robot while you control no arm.

## Autonomous mode

**Autonomous** (co-pilot modes, or say "autonomous") runs all four arms without a person. Each arm stands at the middle of its own side of the table. They work through a loop of jobs: a tower of 4, twin towers, a ring of 6 and three pairs, clearing the table between jobs. `src/auto.js` plans from where the blocks are now, so moving a block by hand is fine. Only one arm works in the centre at a time. A failed grab is tried again, and a block that keeps failing is skipped.

Moving or picking an arm gives it to you while the other three carry on. Press **Autonomous** again to give it back, **Hold** to pause, or **E-stop** to stop all four. Sending motion to a robot is switched off when the mode starts.

## Build mode

**Build an arm** lays out a fifth arm in 18 parts: base plate, 8 joint balls, 6 segment plates, middle plate, top plate and claw. The four arms put it together on a cradle in the middle, in about 90 seconds. A part locks by itself when it is within 6 mm of its place, turned within 15 degrees, and the part before it is in. The base and the middle plate can each go in first, so two arms work at once.

Take any arm to help. In **Command** mode the arms wait and you can build it all yourself. A part that can go in next shows as a glowing outline. Press **Build an arm** again to bring the blocks back.

The orange pick-up tabs and the cradle are proposals. The claw cannot grip a 26 mm plate, so each plate and the claw get an 8 mm tab, which disappears once the part locks. Loose parts stay upright when set down. Screws, tendons and motors are left out. `src/build.js` holds the places, the lock distances and the order.

## Commands

The page exposes the co-pilot as `window.armSim`:

```js
armSim.command({ id: "t1", cmd: "stack", count: 3 });
armSim.command({ cmd: "place", object: "cube-red", at: { x: 0, z: 0 } });  // metres from the bench centre
armSim.command({ cmd: "set_mode", mode: "autonomous" });
armSim.say("build an arm");
armSim.command({ cmd: "stop_all" });
armSim.state(); armSim.results(); armSim.pose();
addEventListener("arm-result", (e) => console.log(e.detail));
```

A command ends as `done` or `failed` with a reason. `done` is only reported after the blocks are measured in place. The co-pilot never moves the arm the person is controlling.

`armSim.pose()` returns a `set_pose` message with both the lower and upper section, which is the whole arm for a 4+4 split.

## What is modelled

- 8 joints, 16.8 mm apart, in two sections of 4, limited to 36.53° per joint. The 4+4 split is a proposal, not yet confirmed.
- A block is held only when the claw pads close to its actual size, and it must fit the open claw. The largest cube with no clearance is 15.0 mm, so the blocks are 12 mm.
- Arms stop before touching the table or each other. Blocks need support, or they fall.

- **Motors:** eight MG90S servos per arm, one per tendon, stacked in three tiers under the table. Each winds its tendon on a spool, and the spools turn by the amount the pose needs. The motor with the furthest to turn sets the speed of the move.
- **Tendons:** four per section, routed from the spool to a guide pulley, up the stand and through the plate holes. Upper tendons also pass through the lower section. The arm hangs on them, with gravity and a force limit on every motor.
- **Rubber bands:** two on each finger, as in v6. A light one opens the finger at its base. A stiffer one across the pinch joint keeps the tip straight until the finger has swung in. Closing works against both.

`src/tension.js` and `src/motors.js` hold the numbers. Tendon position, servo size and servo strength come from the design files. The spools are 35.7 mm and 71.4 mm across, so that full travel fits in 160 degrees of servo turn. The stacked layout, the arm spacing (one per side, 102 mm from the centre), the masses (36 g claw, 36 g moving arm) and the stiffness of a held line (20 N/mm) are estimates or proposals. The sleeve's own stiffness, friction and gear play are not modelled. A grab that works here is a good sign, not proof.

**Parts and tray:** `src/parts.js` lists every bought part with its count, price, size and place, and `src/bay.js` draws them. The tray is 510 x 510 mm and holds the motors, four control boxes, four 6 V supplies, the Jetson and the USB hub. Tests check that no two parts overlap. `src/wiring.js` routes the wires: motor and claw wires run in channels on the tray floor and rise beside each motor stack, power is red and black, USB is blue. Tests check that no wire crosses a part, a spool or another wire of the same arm. Sizes marked `est` are estimates. The arms can pass through the camera mast, because it is not in the collision check.

`?debug` in the address exposes internals for tests.
