/* Types of developers/tests/lib/bench-scene.ts (the dense-world benchmark in the page): the parts of
 * WebGPU and of the PixiJS state its adapter identity and its fallback and bridge counters read. Only
 * types: bench-scene.ts is a script of developers/tsconfig.check.json, so they are global there as before. */
/* the parts of WebGPU the benchmark touches (the DOM lib of the type check has no WebGPU types) */
type GpuFn = (...args: unknown[]) => unknown;
interface GpuAdapterInfoView { vendor?: string; architecture?: string; device?: string; description?: string; isFallbackAdapter?: boolean }
interface GpuAdapterView { info?: GpuAdapterInfoView; isFallbackAdapter?: boolean }
interface GpuQueueView { onSubmittedWorkDone?(): Promise<unknown> }
interface GpuDeviceView { queue?: GpuQueueView }
interface AdapterIdentity { vendor: string; architecture: string; device: string; description: string; fallback: boolean; source: string }
/* #74 PX-05: the parts of the PixiJS state (render-pixi-*.js) the fallback and bridge counters read */
interface PixiSlotView { cw: number; ch: number; canvas?: unknown; src?: unknown; used?: boolean; lastF?: number; paintF?: number; nativeBodyF?: number }
interface PixiCounterState {
    slots?: (PixiSlotView | null)[] | null; slotBytes?: number; frameN?: number; canvas?: { width: number; height: number };
    linkFail?: string | null | false; bridge?: { canvas: { width: number; height: number } } | null;
    ink?: number; inkN?: number; inkOff?: number; fxMiss?: number; fxMissBy?: Record<string, number> | null;
}
/* one frame's ordered slots as _lmPixiSlotsSync is about to sync them */
interface PixiSlotFrame { reserved: number; pool: number; backingPx: number; fullScreen: number; uploads: number; uploadPx: number }
/* the slot and bridge frames summed over the measured interval */
interface PixiCounterAcc {
    slotFrames: number; slots: number; slotsMax: number; slotPool: number; slotBackingPx: number; slotBytes: number;
    fullScreen: number; slotUploads: number; slotUploadPx: number; slotUploadFrames: number; bridgeFrames: number; bridgePx: number;
}
/* the cumulative counters of the PixiJS state at the start of the interval */
interface PixiCounterSnap { P: PixiCounterState; ink: number; inkOff: number; fxMiss: number; by: Record<string, number> | null }
/* the counters of a scene over the measured interval (totals; frames: PixiJS presents tried) */
interface BenchPixiCounters extends PixiCounterAcc {
    frames: number; ink: number; inkOff: number; fxMiss: number; fxMissBy: Record<string, number> | null;
}
interface PixiStateView {
    gl?: WebGL2RenderingContext | null;
    frames?: number;
    backend?: string;
    canvas?: HTMLCanvasElement;
    renderer?: { canvas?: HTMLCanvasElement; name?: string; gpu?: { adapter?: GpuAdapterView | null; device?: GpuDeviceView | null } | null };
    extras?: { has(c: unknown): boolean };
}
