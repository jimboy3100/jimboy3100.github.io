/* Issue #95: developer-only, bounded frame trace. Paste the generated .js file into
 * the game page's console. Never loaded by the normal engine. No network I/O. */
(function (install) {
    'use strict';
    interface TraceApiHost {
        active(): boolean;
        stop(reason?: string): unknown;
        report(): unknown;
        status(): { running: boolean; triggered: boolean; frames: number };
    }
    interface TraceWindowLike {
        legendmod?: unknown;
        drawRender?: unknown;
        __lmMbTabTrace?: TraceApiHost;
    }
    const hostGlobal = globalThis as typeof globalThis & { window?: TraceWindowLike };
    const win = hostGlobal.window;
    if (win && win.legendmod) {
        if (win.__lmMbTabTrace && win.__lmMbTabTrace.active()) throw Error('A trace is already running');
        win.__lmMbTabTrace = install(win);
        console.log('Multibox trace armed. Return to the game and press Tab. Use __lmMbTabTrace.stop() to stop early; copy(JSON.stringify(__lmMbTabTrace.report())) after it stops.');
    } else if (typeof module === 'object' && module.exports) {
        module.exports = install;
    } else {
        throw Error('Open the Legend Mod game page first');
    }
})(function installMbTabTrace(rawW: object) {
    'use strict';
    type AnyFn = (this: unknown, ...args: unknown[]) => unknown;
    type CellRef = [number, number | null, number | null, number];

    interface TraceCell {
        id?: number;
        spectator?: number;
        _lmGen?: number;
        _lmRawId?: number;
        _lmRawX?: number;
        _lmRawY?: number;
        isPlayerCell?: boolean;
        isPlayerCellMulti?: boolean;
        removed?: boolean;
        invisible?: boolean;
        isFood?: boolean;
        isVirus?: boolean;
        isEjected?: boolean;
        _lmMbPosDup?: boolean;
        _lmMbAmb?: boolean;
        _lmMbTwin?: TraceCell | null;
        _lmOwnProxy?: TraceCell | null;
        _lmCanonId?: number;
        _lmSrvName?: string;
        targetNick?: string;
        skin?: string;
        _lmProfileSkin?: boolean;
        _lmFadeLook?: TraceCell | null;
        color?: string;
        _lmRawColor?: string;
        x?: number;
        y?: number;
        size?: number;
        targetX?: number;
        targetY?: number;
        targetSize?: number;
        startX?: number;
        startY?: number;
        startSize?: number;
        updateTime?: number;
        _lmVelocityAt?: number;
        _lmVX?: number;
        _lmVY?: number;
        alpha?: number;
        redrawed?: number;
        _webglRendered?: boolean;
        _webglCellIdx?: number;
        _lmJellyI?: number;
    }

    interface TraceSpect {
        number?: number;
        connectionGeneration?: number;
        player?: boolean;
        active?: boolean;
        mapOffsetFixed?: boolean;
        _lmOri?: string;
        _lmXfRev?: number;
        _lmWorldAt?: number;
        fixX?: number;
        fixY?: number;
        fix3x?: number;
        fix3y?: number;
        _lmKX?: number;
        _lmKY?: number;
    }

    interface TraceLegendMod {
        time?: number;
        vnr?: number;
        _connectSeq?: number;
        _lmLastWorldUpdate?: number;
        mapOffsetFixed?: boolean;
        playerCells?: TraceCell[];
        playerCellsMulti?: TraceCell[];
        cells?: TraceCell[];
        removedCells?: TraceCell[];
    }

    interface TraceJellyResult {
        requested?: boolean;
        layer?: number;
        alpha?: number;
        video?: boolean;
        canvasOnly?: boolean;
    }

    interface TraceRenderer {
        GLW?: { PIXI?: number; WEBGL?: number; BATCH?: number };
        _lmJellyU?: { draws?: number };
        renderFrame?: AnyFn;
        _lmCellPack?: AnyFn;
        _lmJellyPack?: AnyFn;
        _resolveWebGLJellySkin?: (cell: TraceCell, ...rest: unknown[]) => TraceJellyResult | null | undefined;
        drawLegendWorldDeformedCanvasCell?: AnyFn;
        _lmGlCount?: AnyFn;
        [k: string]: unknown;
    }

    interface TraceWindow {
        legendmod?: TraceLegendMod;
        drawRender?: TraceRenderer;
        lmMbFrameHide?: AnyFn;
        lmWorldSkinKey?: AnyFn;
        _lmMbPosAt?: (c: TraceCell, at: number, o: { x: number; y: number }) => { x: number; y: number };
        _lmMbBuildT?: number;
        _lmMbPktRev?: number;
        _lmMbFeed?: Record<number, unknown>;
        spects?: Array<TraceSpect | null | undefined>;
        lmMbPlayers?: { focusSeq?: number };
        multiboxPlayerEnabled?: number;
        performance?: { now(): number };
        setTimeout: (fn: () => void, ms: number) => unknown;
        clearTimeout: (id: unknown) => void;
        [k: string]: unknown;
    }

    interface TraceLimits {
        readonly pre: number;
        readonly post: number;
        readonly ms: number;
        readonly scan: number;
        readonly own: number;
        readonly cells: number;
        readonly keys: number;
        readonly eventsPerCell: number;
        readonly packs: number;
        readonly sources: number;
    }

    interface TraceGpuHit {
        kind: string;
        index: number;
        instance?: number[];
    }

    interface TraceKeyEvent {
        normal?: number;
        resolved?: number;
        jelly?: boolean;
        requested?: boolean;
        layer?: number | null;
        alpha?: number | null;
        video?: boolean;
        canvasOnly?: boolean;
    }

    interface TraceCanvasEvent {
        gpuBefore: boolean;
        removed: boolean;
        hidden: boolean;
        redrawedBefore: number | null;
        redrawedAfter?: number | null;
        nativeRemoved: boolean;
    }

    interface TraceCellRow {
        ref: CellRef | null;
        raw: number | null;
        rawPosition: [number | null, number | null];
        own: boolean;
        multi: boolean;
        removed: boolean;
        hidden: boolean;
        duplicate: boolean;
        ambiguous: boolean;
        twin: CellRef | null;
        proxy: CellRef | null;
        canonical: number | null;
        name: number;
        displayName: number;
        skin: number;
        profileSkin: boolean;
        lookSkin: number;
        lookName: number;
        lookColor: string | null;
        rawColor: string | null;
        color: string | null;
        position: [number | null, number | null, number | null];
        target: [number | null, number | null, number | null];
        start: [number | null, number | null, number | null];
        age: number | null;
        velocity: [number | null, number | null];
        velocityAge: number | null;
        matchPosition: [number | null, number | null] | null;
        fade: boolean;
        alpha: number | null;
        keys: TraceKeyEvent[];
        gpu: TraceGpuHit[];
        canvas: TraceCanvasEvent[];
    }

    interface TracePackEvent {
        kind: string;
        result: number | null;
        draws: number | null;
    }

    interface TraceTruncated {
        own: number;
        cells: number;
        scan: number;
        sources: number;
        events: number;
        packs: number;
    }

    interface TraceSourceRow {
        source: number | null;
        gen: number | null;
        player?: boolean;
        active?: boolean;
        border: boolean;
        orientation?: string | null;
        feeds?: boolean | null;
        revision?: number | null;
        worldAge: number | null;
        transform?: Array<number | null>;
    }

    interface TraceFrame {
        frame: number;
        focus: { seq: number | null; source: number };
        endFocus?: { seq: number | null; source: number };
        trigger?: boolean;
        sampled: boolean;
        elapsed?: number;
        renderError?: boolean;
        worldTime?: number;
        rotation?: number | null;
        matchTime?: number | null;
        packetRevision?: number | null;
        sources?: TraceSourceRow[];
        cells: TraceCellRow[];
        packs: TracePackEvent[];
        totalLive?: number;
        totalRemoved?: number;
        backend?: { code: number | null; kind: string };
        truncated: TraceTruncated;
    }

    interface TraceReport {
        version: number;
        reason: string;
        triggered: boolean;
        limits: TraceLimits;
        initial: { seq: number | null; source: number };
        hookSkips: number;
        restoreFailures: number;
        frames: TraceFrame[];
    }

    const w = rawW as TraceWindow;
    const LM = w.legendmod, R = w.drawRender;
    if (!LM || !R || typeof w.lmMbFrameHide !== 'function' || typeof R.renderFrame !== 'function') throw Error('Legend Mod is not ready');
    const limits: TraceLimits = Object.freeze({ pre: 30, post: 90, ms: 45000, scan: 12000, own: 48, cells: 96, keys: 256, eventsPerCell: 8, packs: 8, sources: 32 });
    const changes: Array<() => void> = [];
    const names = new Map<string, number>(), skins = new Map<string, number>();
    const before: TraceFrame[] = [], after: TraceFrame[] = [], objects = new WeakMap<TraceCell, number>();
    let nextObject = 0;
    const nowFn = (): number => (w.performance && typeof w.performance.now === 'function' ? w.performance.now() : Date.now());
    const started = nowFn();
    const num = (v: unknown): number | null => typeof v === 'number' && Number.isFinite(v) ? v : null;
    const ref = (c: TraceCell | null | undefined): CellRef | null => {
        if (!c || typeof c !== 'object') return null;
        let objId = objects.get(c);
        if (!objId) {
            objId = ++nextObject;
            objects.set(c, objId);
        }
        return [num(c.spectator) || 0, num(c.id), num(c._lmGen), objId];
    };
    const focus = (): { seq: number | null; source: number } => ({ seq: num(w.lmMbPlayers && w.lmMbPlayers.focusSeq), source: num(w.multiboxPlayerEnabled) || 0 });
    const initial = focus();
    let running = true, triggered = false;
    let current: { frame: TraceFrame; map: Map<TraceCell, TraceCellRow> } | null = null;
    let timer: unknown = null, result: TraceReport | null = null, frameNo = 0, pendingError = false, hookSkips = 0;

    function alias(map: Map<string, number>, value: unknown): number {
        if (typeof value !== 'string' || !value) return 0;
        const hit = map.get(value);
        if (hit !== undefined) return hit;
        if (map.size >= limits.keys || value.length > 2048) return -1;
        const id = map.size + 1;
        map.set(value, id);
        return id;
    }

    function patch(o: Record<string, unknown>, key: string, wrap: (old: AnyFn) => AnyFn, required: boolean): void {
        const old = o && o[key];
        if (typeof old !== 'function') {
            if (required) throw Error('Missing trace hook: ' + key);
            hookSkips++;
            return;
        }
        const own = Object.getOwnPropertyDescriptor(o, key);
        const wrapped = wrap(old as AnyFn);
        o[key] = wrapped;
        if (o[key] !== wrapped) throw Error('Cannot install trace hook: ' + key);
        changes.push(() => {
            if (o[key] !== wrapped) return;
            if (own) Object.defineProperty(o, key, own);
            else delete o[key];
        });
    }

    function stop(reason?: string): TraceReport | null {
        if (!running) return result;
        running = false;
        if (timer !== null) w.clearTimeout(timer);
        let restoreFailures = 0;
        for (let i = changes.length - 1; i >= 0; i--) {
            try { changes[i](); } catch (_) { restoreFailures++; }
        }
        changes.length = 0;
        names.clear();
        skins.clear();
        current = null;
        result = { version: 1, reason: reason || 'manual', triggered, limits, initial, hookSkips, restoreFailures, frames: before.concat(after) };
        return result;
    }

    function add<T>(list: T[], value: T, f: TraceFrame): void {
        if (list.length < limits.eventsPerCell) list.push(value);
        else f.truncated.events++;
    }

    function matchingPosition(c: TraceCell): [number | null, number | null] | null {
        const bt = w._lmMbBuildT;
        if (typeof w._lmMbPosAt !== 'function' || typeof bt !== 'number' || !Number.isFinite(bt)) return null;
        const p = w._lmMbPosAt(c, bt, { x: 0, y: 0 });
        return [num(p.x), num(p.y)];
    }

    function color(v: unknown): string | null {
        return typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : null;
    }

    function snapshot(c: TraceCell, now: number): TraceCellRow {
        const look = c._lmOwnProxy || c._lmFadeLook || c;
        const age = num(c.updateTime), velocityAt = num(c._lmVelocityAt);
        return {
            ref: ref(c), raw: num(c._lmRawId), rawPosition: [num(c._lmRawX), num(c._lmRawY)],
            own: !!c.isPlayerCell, multi: !!c.isPlayerCellMulti, removed: !!c.removed, hidden: !!c.invisible,
            duplicate: !!c._lmMbPosDup, ambiguous: !!c._lmMbAmb, twin: ref(c._lmMbTwin), proxy: ref(c._lmOwnProxy), canonical: num(c._lmCanonId),
            name: alias(names, c._lmSrvName), displayName: alias(names, c.targetNick), skin: alias(skins, c.skin), profileSkin: !!c._lmProfileSkin,
            lookSkin: alias(skins, look.skin), lookName: alias(names, look.targetNick), lookColor: color(look.color), rawColor: color(c._lmRawColor), color: color(c.color),
            position: [num(c.x), num(c.y), num(c.size)], target: [num(c.targetX), num(c.targetY), num(c.targetSize)],
            start: [num(c.startX), num(c.startY), num(c.startSize)], age: age === null ? null : now - age,
            velocity: [num(c._lmVX), num(c._lmVY)], velocityAge: velocityAt === null ? null : now - velocityAt,
            matchPosition: matchingPosition(c), fade: !!c._lmFadeLook, alpha: num(c.alpha), keys: [], gpu: [], canvas: []
        };
    }

    function capture(f: TraceFrame): void {
        if (f.sampled || !LM || !current) return;
        f.sampled = true;
        const activeLm = LM, activeCur = current;
        const now = typeof activeLm.time === 'number' && Number.isFinite(activeLm.time) ? activeLm.time : Date.now();
        const own: TraceCell[] = [], seen = new Set<TraceCell>();
        f.focus = focus();
        f.worldTime = now;
        f.rotation = num(activeLm.vnr);
        f.matchTime = num(w._lmMbBuildT);
        f.packetRevision = num(w._lmMbPktRev);
        f.sources = [{ source: 0, gen: num(activeLm._connectSeq), worldAge: typeof activeLm._lmLastWorldUpdate === 'number' && Number.isFinite(activeLm._lmLastWorldUpdate) ? now - activeLm._lmLastWorldUpdate : null, border: !!activeLm.mapOffsetFixed }];
        const sps = w.spects || [];
        for (let i = 0; i < Math.min(sps.length, limits.sources); i++) {
            const s = sps[i];
            if (!s) continue;
            const sNum = s.number;
            f.sources.push({
                source: num(sNum), gen: num(s.connectionGeneration), player: !!s.player, active: !!s.active, border: !!s.mapOffsetFixed,
                orientation: s._lmOri && ['WAITING_BORDER', 'PROVISIONAL', 'VERIFIED', 'CONFLICTED'].includes(s._lmOri) ? s._lmOri : null,
                feeds: w._lmMbFeed && typeof sNum === 'number' ? !!w._lmMbFeed[sNum] : null,
                revision: num(s._lmXfRev), worldAge: typeof s._lmWorldAt === 'number' && Number.isFinite(s._lmWorldAt) ? now - s._lmWorldAt : null,
                transform: [num(s.fixX), num(s.fixY), num(s.fix3x), num(s.fix3y), num(s._lmKX), num(s._lmKY)]
            });
        }
        f.truncated.sources = Math.max(0, sps.length - limits.sources);
        function ownList(list: TraceCell[] | undefined): void {
            if (!list) return;
            for (let i = 0; i < Math.min(list.length, limits.scan); i++) {
                const c = list[i];
                if (!c || c.removed || seen.has(c)) continue;
                seen.add(c);
                if (own.length < limits.own) own.push(c);
                else f.truncated.own++;
            }
            if (list.length > limits.scan) f.truncated.own += list.length - limits.scan;
        }
        ownList(activeLm.playerCells);
        ownList(activeLm.playerCellsMulti);
        seen.clear();
        function put(c: TraceCell): void {
            if (seen.has(c)) return;
            seen.add(c);
            if (f.cells.length >= limits.cells) { f.truncated.cells++; return; }
            const row = snapshot(c, now);
            f.cells.push(row);
            activeCur.map.set(c, row);
        }
        for (const c of own) put(c);
        function near(c: TraceCell): boolean {
            if (c.isFood || c.isVirus || c.isEjected) return false;
            for (const a of own) {
                if (c._lmMbTwin === a || c._lmOwnProxy === a || a._lmMbTwin === c) return true;
                const reach = Math.max(0, Number(a.size) || 0) + Math.max(0, Number(c.size) || 0) + 64;
                if (Number.isFinite(reach) && Math.hypot((c.x || 0) - (a.x || 0), (c.y || 0) - (a.y || 0)) <= reach) return true;
            }
            return false;
        }
        function scan(list: TraceCell[] | undefined): void {
            if (!list) return;
            for (let i = 0; i < Math.min(list.length, limits.scan); i++) {
                const c = list[i];
                if (c && near(c)) put(c);
            }
            if (list.length > limits.scan) f.truncated.scan += list.length - limits.scan;
        }
        scan(activeLm.cells);
        scan(activeLm.removedCells);
        f.totalLive = (activeLm.cells || []).length;
        f.totalRemoved = (activeLm.removedCells || []).length;
    }

    function observe(fn: () => void): void {
        if (!running || !current || pendingError) return;
        try { fn(); } catch (_) { pendingError = true; }
    }

    function finish(f: TraceFrame): void {
        if (!running) return;
        current = null;
        f.elapsed = Math.round((nowFn() - started) * 1000) / 1000;
        const latest = focus();
        f.endFocus = latest;
        if (!triggered && (latest.seq !== initial.seq || latest.source !== initial.source)) {
            triggered = true;
            f.trigger = true;
        }
        if (triggered) after.push(f);
        else {
            before.push(f);
            if (before.length > limits.pre) before.shift();
        }
        if (pendingError) stop('diagnostic-error');
        else if (after.length >= limits.post) stop('post-limit');
        else if (f.elapsed >= limits.ms) stop('timeout');
    }

    function packRecord(kind: string, that: TraceRenderer, cells: TraceCell[] | undefined, data: Float32Array | undefined, n: number): void {
        observe(() => {
            if (!current) return;
            const f = current.frame;
            if (f.packs.length >= limits.packs) { f.truncated.packs++; return; }
            f.packs.push({ kind, result: num(n), draws: kind === 'jelly' && n > 0 ? num(that._lmJellyU && that._lmJellyU.draws) : null });
            if (!(n > 0) || !cells) return;
            /* Current indexed packed rows only. A successful pack is not proof of GPU presentation. */
            const count = kind === 'circle' ? n : (that._lmJellyU && that._lmJellyU.draws);
            if (!(typeof count === 'number' && count > 0)) return;
            for (let i = 0; i < Math.min(cells.length, limits.scan); i++) {
                const c = cells[i], row = current.map.get(c);
                if (!row || !c._webglRendered || c.removed || c.invisible) continue;
                const index = kind === 'circle' ? c._webglCellIdx : c._lmJellyI;
                if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= count) continue;
                const hit: TraceGpuHit = { kind, index };
                if (kind === 'circle' && data && index * 10 + 9 < data.length) {
                    hit.instance = Array.from(data.subarray(index * 10, index * 10 + 10), (v) => (Number.isFinite(v) ? v : 0));
                }
                add(row.gpu, hit, f);
            }
            if (cells.length > limits.scan) f.truncated.scan += cells.length - limits.scan;
        });
    }

    try {
        patch(w, 'lmMbFrameHide', (old) => function (this: unknown, ...args: unknown[]) {
            const r = old.apply(this, args);
            observe(() => { if (current) capture(current.frame); });
            return r;
        }, true);
        patch(w, 'lmWorldSkinKey', (old) => function (this: unknown, ...args: unknown[]) {
            const cell = args[0] as TraceCell, key = args[1];
            const r = old.apply(this, args);
            observe(() => {
                if (!current) return;
                const row = current.map.get(cell);
                if (row) add(row.keys, { normal: alias(skins, key), resolved: alias(skins, r) }, current.frame);
            });
            return r;
        }, true);
        patch(R, '_lmCellPack', (old) => function (this: unknown, ...args: unknown[]) {
            const cells = args[0] as TraceCell[] | undefined, data = args[1] as Float32Array | undefined;
            const n = old.apply(this, args);
            packRecord('circle', this as TraceRenderer, cells, data, typeof n === 'number' ? n : -1);
            return n;
        }, true);
        patch(R, '_lmJellyPack', (old) => function (this: unknown, ...args: unknown[]) {
            const cells = args[0] as TraceCell[] | undefined;
            const n = old.apply(this, args);
            packRecord('jelly', this as TraceRenderer, cells, undefined, typeof n === 'number' ? n : -1);
            return n;
        }, true);
        patch(R, '_resolveWebGLJellySkin', (old) => function (this: unknown, ...args: unknown[]) {
            const cell = args[0] as TraceCell;
            const r = old.apply(this, args) as TraceJellyResult | null | undefined;
            observe(() => {
                if (!current) return;
                const row = current.map.get(cell);
                if (row && r) {
                    add(row.keys, {
                        jelly: true, requested: !!r.requested, layer: num(r.layer),
                        alpha: num(r.alpha), video: !!r.video, canvasOnly: !!r.canvasOnly
                    }, current.frame);
                }
            });
            return r;
        }, false);
        patch(R, 'drawLegendWorldDeformedCanvasCell', (old) => function (this: unknown, ...args: unknown[]) {
            const cell = args[0] as TraceCell, ctx = args[1] as { _lmRemovedBody?: unknown } | null | undefined;
            let row: TraceCellRow | null = null, call: TraceCanvasEvent | null = null;
            observe(() => {
                if (!current) return;
                row = current.map.get(cell) || null;
                if (row) {
                    call = {
                        gpuBefore: !!cell._webglRendered, removed: !!cell.removed, hidden: !!cell.invisible,
                        redrawedBefore: num(cell.redrawed), nativeRemoved: !!(ctx && typeof ctx._lmRemovedBody === 'function')
                    };
                }
            });
            const r = old.apply(this, args);
            observe(() => {
                if (current && row && call) {
                    call.redrawedAfter = num(cell.redrawed);
                    add(row.canvas, call, current.frame);
                }
            });
            return r;
        }, true);
        patch(R, '_lmGlCount', (old) => function (this: unknown, ...args: unknown[]) {
            const why = args[0];
            const r = old.apply(this, args);
            observe(() => {
                if (!current) return;
                const G = (this as TraceRenderer).GLW || {};
                current.frame.backend = {
                    code: num(why),
                    kind: G.PIXI !== undefined && why === G.PIXI ? 'pixi' : G.WEBGL !== undefined && why === G.WEBGL ? 'webgl' : 'canvas-or-fallback'
                };
            });
            return r;
        }, false);
        patch(R, 'renderFrame', (old) => function (this: unknown, ...args: unknown[]) {
            if (!running || current) return old.apply(this, args);
            if (w.legendmod !== LM || w.drawRender !== R) {
                stop('runtime-replaced');
                return old.apply(this, args);
            }
            let f: TraceFrame;
            try {
                f = {
                    frame: ++frameNo, focus: focus(), sampled: false, cells: [], packs: [],
                    truncated: { own: 0, cells: 0, scan: 0, sources: 0, events: 0, packs: 0 }
                };
                current = { frame: f, map: new Map() };
            } catch (_) {
                stop('diagnostic-error');
                return old.apply(this, args);
            }
            try {
                return old.apply(this, args);
            } catch (e) {
                f.renderError = true;
                throw e;
            } finally {
                try { finish(f); } catch (_) { stop('diagnostic-error'); }
            }
        }, true);
        timer = w.setTimeout(() => stop('timeout'), limits.ms);
    } catch (e) {
        stop('install-error');
        throw e;
    }
    return Object.freeze({
        active: () => running,
        stop: (reason?: string) => stop(reason || 'manual'),
        report: () => result,
        status: () => ({ running, triggered, frames: before.length + after.length })
    });
});
