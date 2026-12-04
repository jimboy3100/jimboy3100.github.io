# B32 acceptance and B31 transform correction

This is a handoff branch, NOT a production renderer integration. Master was not changed. The previous archives B21–B31 were located in the user's Library, but raw-byte export is unauthorized in this project. A first recovery attempt produced access-error strings instead of source; that output was deleted. The B31 composition owner, declarations and partial handoff were recovered locally as normalized text. The user has been supplied a new ZIP containing the B32 TypeScript contract and actual browser tests, plus a partial B31 recovery. The original B21–B31 ZIPs remain required for integration. Desktop Commander is quota-blocked.

Published cell-model.ts blob 6c8afbb1661b30757a7d7f4940a7b03969a76a4e, lines 3910–4028: original current path clip, selected cached skin draw, finally current perimeter stroke with active glow, restore. Do not replace with a plain masked sprite or second simulation. Original source square uses cx-r-lineWidth, cy-r-lineWidth, 2*r+2*lineWidth.

## Actual independent Chromium 144.0.7559.96 software Canvas results

288 deterministic combinations: three radial perimeters, two scales, DPR1/2, two camera positions (including world coordinates 6217.125,-6819.875), three alpha values, glow on/off, source transparency on/off. TypeScript 5.8.3 strict, exactOptionalPropertyTypes, noImplicitReturns, noImplicitOverride, noFallthroughCasesInSwitch; 2172 assertions, 12 rejection checks, 0 failures.

- Synchronous replay using the original path and unchanged transform: 288/288 pixel exact.
- Reconstructed Path2D without redundant setTransform: 288/288 exact, including later current-path stroke.
- Reconstructed Path2D with equal-matrix setTransform: 0 discrepancies before tail, 48/288 after tail, max channel delta 35.
- Fresh original fill/stroke versus Path2D: 288/288 exact each. Separate resetTransform/save/restore round-trip before stroke: 120/288 different.
- Single combined bitmap mask: 288/288 different, max channel delta 10.
- Separately clipped bitmap effects: 288/288 different, max 35.
- Unclipped outline: 288/288 different, max 136.
- Conservative preflight 216 admitted, 72 rejected under illustrative padding/budget; this is not GPU coverage.

The first expanded run revealed 48 discrepancies. They were isolated to later current-path use after redundant transform reassignment. This is not a diagnosis of the reported gameplay Full Map movement/color bug. Real transform changes remain a separate validation requirement.

The exact-anchor B31 guard (apply-b31-transform-noop.cjs) is done: master compares the current transform before setTransform in `_lmPixiSuffixReplay` (LMexpress/engine/core/render/render-pixi-cells.ts, 1780f367f), so the script was retired on 2026-12-04 and stays in the Git history (55b0b48e4). Tested against recovered 676-line B31 owner: check pass, apply pass, repeated application rejected. No full-project compiler or Pixi GPU parity has been performed here.

B32 capture/replay requires proof of current B31 geometry, unclipped original slot, source stability/revision, original current path and same transform. It is not a native GPU implementation and does not skip upload. Future native composition must preserve picture and stroke operations, filter input extent, alpha, clip/edge coverage and transactional ownership. Existing Graphics/filter/texture owners only. Retain the original branch until actual Pixi parity and hardware measurement pass.

Upstream integration status: https://github.com/jimboy3100/jimboy3100.github.io/issues/74#issuecomment-7369067904
