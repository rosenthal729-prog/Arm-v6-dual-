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
- The menu has five tabs: Tuning, Co-pilot, Manual, Motors and System. Press with a fingertip, or aim and pinch. Drag the bar on the table edge to change its height.

## On the page

Everything in the headset menu is also on the page, plus presets, section sliders, finish, pose data and the robot link. Keys: 1 to 4 pick an arm, O F P for open, fist and pinch, [ ] to twist, arrows and Page Up or Down to move, Space to talk, Escape for E-stop.

Talk controls this simulator only. It uses the browser's speech recognition where there is one, and typing works everywhere. The robot link needs a `wss://` address and firmware set up for 8 joints. It never homes the robot or clears a stop by itself.

## Commands

The page exposes the co-pilot as `window.armSim`:

```js
armSim.command({ id: "t1", cmd: "stack", count: 3 });
armSim.command({ cmd: "place", object: "cube-red", at: { x: 0, z: 0 } });  // metres from the bench centre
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

- **Motors:** eight MG90S servos per arm, one per tendon, under the table. Each winds its tendon on a spool, and the spools turn by the amount the pose needs. The motor with the furthest to turn sets the speed of the move.
- **Tendons:** four per section, routed from the spool to a guide pulley, up the stand and through the plate holes. Upper tendons also pass through the lower section. The arm hangs on them, with gravity and a force limit on every motor.
- **Rubber bands:** two on each finger, as in v6. A light one opens the finger at its base. A stiffer one across the pinch joint keeps the tip straight until the finger has swung in. Closing works against both.

`src/tension.js` and `src/motors.js` hold the numbers. Tendon position, servo size and servo strength come from the design files. The spools are 35.7 mm and 71.4 mm across, so that full travel fits in 160 degrees of servo turn. The shared motor rings, the masses (36 g claw, 36 g moving arm) and the stiffness of a held line (20 N/mm) are estimates or proposals. The sleeve's own stiffness, friction and gear play are not modelled. A grab that works here is a good sign, not proof.

`?debug` in the address exposes internals for tests.
