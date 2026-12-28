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
- The menu has seven tabs: Play, Tuning, Co-pilot, Manual, Motors, Parts and System. Press with a fingertip, or aim and pinch. Drag the bar on the table edge to change its height.

## On the page

Everything in the headset menu is also on the page, plus presets, section sliders, finish, pose data and the robot link. Keys: 1 to 4 pick an arm, 0 lets go of every arm, O F P for open, fist and pinch, [ ] to twist, arrows and Page Up or Down to move, Space to talk, Escape for E-stop.

Talk controls this simulator only. It uses the browser's speech recognition where there is one, and typing works everywhere. The robot link needs a `wss://` address and firmware set up for 8 joints. It never homes the robot or clears a stop by itself.

## Controlling no arm

Under **Your arm**, choose **None** (or press 0, or say "hands off"). Your hands, controllers, sliders and mouse then move nothing, and the co-pilot can use all four arms. Pick or point at an arm to take it again. Mirror and Assist need an arm of yours to follow, so they are not available. Nothing is sent to a connected robot while you control no arm.

## Autonomous mode

Pick **What they do** on the page, open the **Play** tab in the headset, or just say it:

- **One thing you choose:** block patterns, any build, or any game.
- **Surprise me:** something at random. Everything comes up once before anything repeats.
- **Let the arms choose:** each arm names its favourite and the most votes win. This is a simple rule, not a mind: every arm starts with its own random likes, jobs that go smoothly are liked more, and anything done recently gets boring.

**Next** skips to something else. A finished build is left on the table if you picked it yourself, a game starts again, and in the two mixed modes the arms move on after a few seconds. `src/director.js` holds all of this.

Moving or picking an arm gives it to you while the other three carry on. Press **Autonomous** again to give it back, **Hold** to pause, or **E-stop** to stop all four. Sending motion to a robot is switched off when the mode starts.

**Block patterns** are a tower of 4, twin towers, a ring, three pairs, a staircase, a triangle, a low wall, four corners and a tower, and a zigzag, with the table cleared in between. `src/auto.js` plans from where the blocks are now, so moving a block by hand is fine. A failed grab is tried again, and a block that keeps failing is skipped.

## Games

Chess, checkers, tic-tac-toe, nine men's morris, and fox and geese. Each side has two arms, and the others help only where those two cannot reach. A move takes about 12 seconds, so a full chess game lasts 25 minutes or more.

**Play against the arms:** choose a side. Click a piece and then a square and the arms move it, point a controller at the squares, say "e2 to e4", or take an arm and put the piece there yourself. Taking an arm during a game also gives you that arm's side. If your arm is the only one that reaches a square, the arms ask you to make that move.

- `src/chess.js` has the full rules, checked against the published move counts, and `src/boards.js` the other games and the search. The arms look 4 moves ahead in chess. They play a sensible casual game, not a strong one. Very long games are called on material, and in the two mixed modes a game between the arms ends that way after 10 minutes, so there is time for other things.
- `src/play.js` moves the pieces. It compares where every piece is with where it should be, so a knocked piece is put back.
- Squares are 16.5 mm, the size at which the claws clear both the stands and the pieces next door. Every piece has the same 6 mm handle, and its symbol is on top. Handles, and dimples that centre a piece on its square, are our additions.
- Pieces stay upright when carried, and fallen pieces are not simulated.

## Build mode

**New arm** lays out a fifth arm in 18 parts: base plate, 8 joint balls, 6 segment plates, middle plate, top plate and claw. The four arms put it together on a cradle in the middle, in about 90 seconds. A part locks by itself when it is within 6 mm of its place, turned within 15 degrees, and the part before it is in. The base and the middle plate can each go in first, so two arms work at once.

Take any arm to help. In **Command** mode the arms wait and you can build it all yourself. A part that can go in next shows as a glowing outline. Choose **Block patterns** to bring the blocks back.

The orange pick-up tabs and the cradle are proposals. The claw cannot grip a 26 mm plate, so each plate and the claw get an 8 mm tab, which disappears once the part locks. Loose parts stay upright when set down. Screws, tendons and motors are left out. `src/build.js` holds the places, the lock distances and the order.

**Small models** go together the same way, but with contact: claws, parts and stands stop each other, parts slide in against friction, and dropped parts land on what is below.

| Model | Parts | Time | Printable one by another designer |
|---|---|---|---|
| Soma cube | 7 | 63 s | [Printables](https://www.printables.com/model/337367-soma-cube-3d-puzzle) |
| Planetary gearbox, with 4 screws | 8 | 116 s | [Printables](https://www.printables.com/model/1458243-educational-model-of-planetary-gear) |
| Windmill | 6 | 52 s | [Printables](https://www.printables.com/model/984474-modern-windmill) |
| Toy truck | 10 | 91 s | [Printables](https://printables.com/model/388497-toy-truck) |
| Greek temple | 11 | 88 s | [Printables](https://www.printables.com/model/476803-percy-jackson-and-the-olympians-classic-greek-temp) |
| Lighthouse | 7 | 60 s | [CGTrader, paid](https://www.cgtrader.com/3d-print-models/games-toys/toy/lighthouse-kit-easy-3d-print-glueless) |
| Castle | 15 | 98 s | |

The links only show that such kits exist. The shapes here are our own, simplified and sized for the claws, with an orange handle on every loose part. Gear teeth are drawn but do not touch in the contact test. All forces and weights are estimates. `src/models.js` describes a model in a few lines, `src/fit.js` runs the fits, screws and teamwork, `src/contact.js` tests contact, and `src/modelview.js` draws it.

## Commands

The page exposes the co-pilot as `window.armSim`:

```js
armSim.command({ id: "t1", cmd: "stack", count: 3 });
armSim.command({ cmd: "place", object: "cube-red", at: { x: 0, z: 0 } });  // metres from the bench centre
armSim.command({ cmd: "set_mode", mode: "autonomous" });
armSim.command({ cmd: "autonomous", choose: "build:castle" });            // or "blocks", "random", "vote"
armSim.command({ cmd: "autonomous", choose: "game:chess", you: "white" }); // leave out you, and the arms play each other
armSim.command({ cmd: "move", from: "e2", to: "e4" });
armSim.say("play checkers");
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
