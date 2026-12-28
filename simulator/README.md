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
- Controllers: hold the side button to move, trigger closes the claw, A or X takes the next arm.
- Press menu buttons with a fingertip, or aim and pinch.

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

It is a geometry model, not full physics: no friction coefficients, tendon stretch, servo lag or load. A grab that works here is a good sign, not proof.

`?debug` in the address exposes internals for tests. The robot connection, audio chat and telemetry CSV of the earlier app are not included.
