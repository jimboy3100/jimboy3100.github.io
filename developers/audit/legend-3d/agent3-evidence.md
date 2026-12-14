# Agent 3 component evidence — #252

Source candidate: 8f43d592daf1823007272fa78ed29343a2768e6f. Production patch is NOT applied. Preview is a cropped, palette-quantized capture of actual shader-rendered pixels, not a game screenshot.

![EL food comparison](agent3-el-preview.png)

Native surfaceless EGL OpenGL ES 3.2, Mesa 25.0.7-2, llvmpipe LLVM 19.1.7 software renderer. Baseline/candidate actual GLSL ES 3.00 compiled and linked. Zero GL errors. Normalized FNV-1a fingerprints (VS/classic FS/3D FS/candidate FS): bd4877e0, 72643632, e520410e, aec06908. 13/13 isolated component assertions including classic shader equivalence, alpha, bounded geometry and 128 rotated containment cases.

## Synchronized component timing

960x540, 5000 pellets, 140000 instance bytes, one instanced draw per sample, 8 warmups and ABBA groups of 24, 48 observations per mode. CPU wall-clock clear + uniform update + draw + glFinish; not hardware GPU timers or full game frame times.

| Scene | Existing median / p95 / p99 ms | Candidate median / p95 / p99 ms |
| --- | --- | --- |
| Tiny | 3.112 / 3.656 / 4.362 | 2.975 / 4.038 / 4.599 |
| Mixed | 4.985 / 8.130 / 8.826 | 5.271 / 7.411 / 8.199 |
| EL mixed | 3.587 / 4.257 / 4.548 | 4.170 / 4.784 / 8.699 |

EL median +16.25%, p95 +12.38%; median exceeds the proposed 10% budget in this software workload. Do not treat this as integrated acceptance. Ordinary mixed median +5.7%, p95 -8.8%. Tiny median -4.4%, p95 +10.4%. Same food buffer/draw count. Synthetic 38 rim segments + 6 debris streaks: 264 vs 756 vertices, one terrain draw. Relief is within existing geometry envelope, not elevated physical terrain.

## Integration gates

Local git clone failed DNS; available compiler 5.8.3 differs from pinned 5.7.3. Per Agent 8 coordination, source-only candidate; no hand-edited generated runtime. Agent 8 must reconcile shared types/init, actual frame 3D gate, context generation and shader identity/ownership, canonical JS regeneration, focused integrated tests, hardware benchmark and real desktop/mobile/mode captures. EL shader performance needs optimization or evidence before acceptance. No master changes.