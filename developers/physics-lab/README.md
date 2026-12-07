# Legend Physics Lab (experimental developer tool)

Use the original replay recorder. No automated game inputs, new sockets, background telemetry, or changes to Practice physics are introduced. The research hooks are absent during normal play unless a developer explicitly activates the capture module. Public official-server experiments must use permitted normal play and should not interfere with other players.

## Analyze existing .lm files

Requires Node 22+ and this repository checkout. The tools are TypeScript: edit `measure-replay.ts`, `test.ts` and `capture.ts`, never their generated `.js` (`node developers/tools/build-node-typescript.js --write` builds the two Node tools, `node developers/tools/build-typescript.js --write` the browser capture, a classic script of `developers/typescript.sources.json`):

```sh
node developers/physics-lab/measure-replay.js game.lm > report.json
node developers/physics-lab/measure-replay.js game.lm --events observations.jsonl > report.json
node developers/physics-lab/measure-replay.js old-game.lm --assume-agario > report.json
```

Only use the explicit assumption flag for a historical replay independently known to be from official Agar.io. The tool rejects recognized private protocols and clipped replays. Output contains no nicknames, skins, login or chat fields, only raw IDs/coordinates/radii and numeric events. Keep recordings and observations local; they may still contain information about other players. The JSONL output is opt-in and refuses to overwrite an existing file. It stops at 256 MiB and reports truncation explicitly while the summary continues to cover the full replay.

The existing production .lm reader, LZ4 decoder and world layout walker are used in an isolated Node VM. No replay rendering is involved. Each complete packet is validated before its observations are committed; a malformed packet invalidates continuity until an ownership reset. A removal record alone is not a proven death. Own-count changes are possible split/merge/virus/death events, not causal classifications. The report extracts straight, stable-radius, single-owned-cell movement windows away from obstacles and known boundaries. The power-law fit is a hypothesis, not verified maximum movement speed. Timing provenance is explicit: old replays without real timestamps and the exact synthetic 40 ms pattern are geometry-only. Other historical client timestamps are unverified.

## Enhanced experiment capture

Use a locally served checkout of the research branch in a secure browser context. Join the desired official server in Legend Mod with its ordinary replay recording active, preferably before spawning. In the developer console, load the capture once through the feature loader (a same-origin classic script that defines `window.LMPhysicsLab`; the normal client never loads it):

```js
await window._lmLoader.load('physicsLab', '/developers/physics-lab/capture.js');
const physics = window.LMPhysicsLab.capture;
physics.start();
```

Play a controlled experiment normally. Inspect progress with `physics.status()`. After finishing the gameplay experiment, but before switching servers or closing the page, use:

```js
await physics.download();
```

Also export the original **full** .lm replay using Replay Studio. Do not export a trimmed clip. The trace is an optional sidecar file, not a second recording. It is matched to the exact replay prefix by SHA-256 over length-prefixed raw packets; a full replay that continued recording after the trace stopped is supported. It includes monotonic callback timestamps, successful queued main-connection movement targets, split and eject inputs only. It never keeps auth, spawn/nick, chat, or key bytes. It stops on generation/recording changes and does not instrument secondary or spectator sockets. Call `physics.discard()` to release a trace without saving.

```sh
node developers/physics-lab/measure-replay.js game.lm --trace legend-physics-....json --events observations.jsonl > report.json
node developers/physics-lab/test.js
```

## Next scientific work

1. Collect many independent full official-server sessions, with each mode/region identified.
2. Start with steady movement in unobstructed areas across masses; use fixed far-away aim, wait out split boosts, record enough repeats to estimate uncertainty.
3. Label controlled splits, ejection, merges, consumption and viruses using the raw observations and recorded inputs. Never infer server tick or one-way latency from client receive timestamps alone.
4. Fit competing models and validate against held-out sessions, not only individual observations from the same life. Estimate confidence intervals by resampling sessions, account for coordinate/radius quantization and timing uncertainty, and report unidentifiable parameters.
5. Update Practice only after independently measured profiles beat the current physics on held-out replays. Keep current defaults, replay compatibility, rendering and live mechanics unchanged until verified.

The initial tool does not fit split/merge/virus/consumption/decay laws; it exports raw observations for those experiments and a first exploratory movement fit. No new physics constants have been asserted. Browser capture, full pinned TypeScript build, actual .lm samples, and live validation are release gates.

## Verification

`node developers/physics-lab/test.js` runs on a repository checkout in a few seconds: raw packet walking and decoding with the production reader, LZ4 codec and world walker (every truncation of a world packet is rejected), timing provenance, median and power-law fitting, movement-window screening, trace validation and the capture controller with a fake window and Node's WebCrypto (exact length-prefixed digest input, budget and generation detaches). Browser integration and live server calibration are not covered by it.
