// Unit check of the video skins scheduler (lmVideoSkinRegistry in ogario.v4.js): one play()
// in flight per URL with backoff, URL keys that cannot collide, eviction that leaves nothing
// behind and stops the tick, and one volume owner per shared video element; a creation that fails
// registers nothing and backs off, a play() that never settles is given up, a media error waits for
// a reload, an association not drawn for 3 s fades out, and the native frame clock.
// Usage: node developers/tests/videoskins.js
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
const { readSource: _lmReadSource } = sourcePaths;

const src = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
const start = src.indexOf('function lmVideoSkinRegistry(');
const end = src.indexOf('\n}\n', start);
if (start < 0 || end < 0) throw new Error('lmVideoSkinRegistry not found in ogario.v4.js');
const code = src.slice(start, end + 3);

let failed = 0;
function check(name: string, ok: boolean): void {
    console.log((ok ? 'ok   ' : 'FAIL ') + name);
    if (!ok) failed++;
}
const flush = () => new Promise<void>((r) => setImmediate(r));

interface FakeVideo {
    url: string; paused: boolean; ended: boolean; readyState: number; volume: number; currentTime: number; plays: number; freed: boolean;
    loads: number; error?: unknown;
    next: { res: () => void; rej: (e: Error) => void } | null;
    currentSrc?: string; seeking?: boolean;
    addEventListener?: (k: string, fn: () => void) => void;
    removeEventListener?: (k: string, fn: () => void) => void;
    requestVideoFrameCallback?: (cb: () => void) => number;
    cancelVideoFrameCallback?: (id: number) => void;
    play(): Promise<void>; pause(): void; removeAttribute(): void; load(): void;
}
function fakeVideo(url: string): FakeVideo {
    const v: FakeVideo = {
        url, paused: true, ended: false, readyState: 0, volume: 0, currentTime: 0, plays: 0, freed: false, loads: 0,
        next: null,
        play() {
            v.plays++;
            return new Promise<void>((res, rej) => { v.next = { res: () => { v.paused = false; res(); }, rej }; });
        },
        pause() { v.paused = true; },
        removeAttribute() { v.freed = true; },
        load() { v.loads++; }
    };
    return v;
}

interface VideoState {
    nicks: Map<string, number>; ext: Map<string, number>; pending: boolean; fails: number; retryAt: number; errors: number;
}
interface VideoReg {
    draw(url: string, nick: string, slot?: number): FakeVideo | null;
    isPlaying(v: FakeVideo): boolean;
    kick(): void;
    backoff(n: number): number;
    state(url: string): VideoState | undefined;
    running(): boolean;
    tick(): void;
    size(): number;
    frameClock(url: string, v: FakeVideo): { serial: number; id: number | null; presented: boolean } | null;
}

function setup(o?: {
    top5?: Array<{ nick: string; mass: number }>;
    cells?: Array<{ nick: string; targetNick?: string; isPlayerCell?: boolean; _lmOwner?: unknown }>;
    own?: { nick: string; skinURL: string; slot?: number; unit?: unknown; others?: string[]; otherUrls?: string[] };
    settings?: { music2?: boolean; proportional?: boolean; level?: number };
}) {
    const opt = o || {};
    const t = {
        now: 1000, videos: [] as FakeVideo[], freed: [] as string[], cellsCalls: 0, timers: 0, cleared: 0, ready: {} as Record<string, () => void>,
        creates: 0, createHook: null as null | 'throw' | 'null' | 'reenter', timerThrows: false, inner: undefined as FakeVideo | null | undefined,
        freedWith: [] as Array<{ v: FakeVideo | null; ready: unknown }>,
        top5: opt.top5 || [],
        cells: opt.cells || [],
        own: opt.own || { nick: 'me', skinURL: '' },
        settings: Object.assign({ music2: true, proportional: false, level: 1 }, opt.settings),
        reg: null as unknown as VideoReg
    };
    const ctx = vm.createContext({ Map, Set, Math, String });
    vm.runInContext(code, ctx);
    t.reg = (vm.runInContext('lmVideoSkinRegistry', ctx) as (opts: unknown) => VideoReg)({
        now: () => t.now,
        createVideo: (url: string, onReady: () => void) => {
            t.creates++;
            t.ready[url] = onReady;
            if (t.createHook === 'throw') throw new Error('createVideo failed');
            if (t.createHook === 'null') return null;
            if (t.createHook === 'reenter') { t.createHook = null; t.inner = t.reg.draw(url, 'again'); }
            const v = fakeVideo(url); t.videos.push(v); return v;
        },
        onFree: (url: string, v: FakeVideo | null, ready: unknown) => { t.freed.push(url); t.freedWith.push({ v, ready }); },
        startTimer: () => { if (t.timerThrows) throw new Error('no timer'); t.timers++; return t.timers; },
        clearTimer: () => { t.cleared++; },
        top5: () => t.top5,
        cells: () => { t.cellsCalls++; return t.cells.map((c) => ('targetNick' in c ? c : Object.assign({ targetNick: c.nick }, c))); },
        own: () => t.own,
        settings: () => t.settings,
        mixVol: (v: number) => v
    });
    return t;
}
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;

(async function () {
    /* 1. play(): never before the media can play, once while in flight, not again once playing */
    {
        const t = setup();
        for (let i = 0; i < 50; i++) { t.reg.draw('u.mp4', 'p'); t.now += 16; }
        const v = t.videos[0];
        check('one element per URL for 50 frames', t.videos.length === 1);
        check('no play() before readyState 3', v.plays === 0);
        v.readyState = 3;
        for (let i = 0; i < 50; i++) { t.reg.draw('u.mp4', 'p'); t.now += 16; }
        check('readyState 3 (not only 4) starts playback, one play() in flight for 50 frames', v.plays === 1);
        v.next!.res(); await flush();
        for (let i = 0; i < 50; i++) { t.reg.draw('u.mp4', 'p'); t.now += 16; }
        check('no play() per frame once playing (currentTime still 0)', v.plays === 1);
        check('isPlaying: !paused and readyState >= 3 even at currentTime 0', t.reg.isPlaying(v) === true);
        v.readyState = 2;
        check('isPlaying false while buffering', t.reg.isPlaying(v) === false);
        v.readyState = 3;
        v.pause();
        t.reg.draw('u.mp4', 'p');
        check('a paused video resumes on the next draw', v.plays === 2);
    }
    /* 2. a refused play() waits with backoff */
    {
        const t = setup();
        t.reg.draw('u.mp4', 'p');
        const v = t.videos[0];
        v.readyState = 4;
        t.reg.draw('u.mp4', 'p');
        v.next!.rej(new Error('NotAllowedError')); await flush();
        for (let i = 0; i < 10; i++) { t.now += 16; t.reg.draw('u.mp4', 'p'); }
        check('no retry within the 250 ms backoff', v.plays === 1);
        t.now += 100; t.reg.draw('u.mp4', 'p');
        check('one retry after the backoff', v.plays === 2);
        v.next!.rej(new Error('NotAllowedError')); await flush();
        t.now += 300; t.reg.draw('u.mp4', 'p');
        check('second backoff is longer (500 ms)', v.plays === 2);
        t.reg.kick(); t.reg.draw('u.mp4', 'p');
        check('a click/key/touch allows an immediate retry', v.plays === 3);
        v.next!.rej(new Error('AbortError')); await flush();
        t.reg.draw('u.mp4', 'p');
        check('still backing off after the gesture retry failed', v.plays === 3);
        t.ready['u.mp4'](); t.reg.draw('u.mp4', 'p');
        check('canplay allows an immediate retry', v.plays === 4);
        check('backoff is capped at 8 s', t.reg.backoff(1) === 250 && t.reg.backoff(30) === 8000);
    }
    /* 3. keys */
    {
        const t = setup();
        t.reg.draw('a|b', 'c');
        t.reg.draw('a', 'b|c');
        check('URL "a|b" + nick "c" and URL "a" + nick "b|c" are separate', t.videos.length === 2 &&
            t.reg.state('a|b')!.nicks.has('c') && !t.reg.state('a|b')!.nicks.has('b|c') &&
            t.reg.state('a')!.nicks.has('b|c') && !t.reg.state('a')!.nicks.has('c'));
    }
    /* 4. eviction */
    {
        const t = setup({ top5: [{ nick: 'p', mass: 5000 }] });
        t.reg.draw('u.mp4', 'p');
        t.reg.draw('w.mp4', 'q');
        const v = t.videos[0];
        v.paused = false; v.readyState = 4;
        check('one tick timer for all videos', t.timers === 1 && t.reg.running());
        t.now += 3500; t.reg.draw('w.mp4', 'q'); t.reg.tick();
        check('a video not drawn for 3 s is paused', (v.paused as boolean) === true);
        t.now += 58000; t.reg.draw('w.mp4', 'q'); t.reg.tick();
        check('a video not drawn for 60 s is freed with its state', v.freed && t.freed.indexOf('u.mp4') >= 0 &&
            t.reg.state('u.mp4') === undefined && t.reg.size() === 1);
        check('nick still in the top 5 does not keep a timer alive for a freed video', t.timers === 1 && t.cleared === 0);
        t.now += 61000; t.reg.tick();
        check('the tick stops when nothing is left', t.reg.size() === 0 && t.cleared === 1 && !t.reg.running());
        t.reg.draw('u.mp4', 'p');
        check('drawing again recreates the element and restarts the tick', t.videos.length === 3 && t.timers === 2 && t.reg.running());
    }
    /* 5. one volume owner */
    {
        const t = setup({ top5: [{ nick: 'p', mass: 30000 }, { nick: 'q', mass: 30000 }], cells: [{ nick: 'p' }] });
        t.reg.draw('u.mp4', 'p');
        t.reg.draw('u.mp4', 'q');
        const v = t.videos[0];
        for (let i = 0; i < 6; i++) t.reg.tick();
        check('visible top-5 nick keeps full volume although another nick of the URL is out of view', near(v.volume, 1));
        t.top5 = [{ nick: 'q', mass: 30000 }];
        t.cells = [{ nick: 'q' }];
        t.reg.tick();
        check('a nick that left the top 5 does not mute the current one', near(v.volume, 1));
        check('the nick that left the top 5 is dropped', !t.reg.state('u.mp4')!.nicks.has('p'));
        t.cells = [];
        t.reg.tick();
        check('alone and out of view: fades like before (1 -> 0.88)', near(v.volume, 0.88));
        for (let i = 0; i < 60; i++) t.reg.tick();
        check('fades to 0', v.volume === 0);
        t.top5 = [];
        t.reg.tick();
        check('nobody left in the top 5: silent', v.volume === 0 && t.reg.state('u.mp4')!.nicks.size === 0);
    }
    /* 6. own nick */
    {
        const t = setup({ own: { nick: 'me', skinURL: 'u.mp4' }, top5: [{ nick: 'q', mass: 500 }], settings: { level: 0.6 } });
        t.reg.draw('u.mp4', 'me');
        t.reg.draw('u.mp4', 'q');
        for (let i = 0; i < 5; i++) t.reg.tick();
        check('own video skin at the sound level', near(t.videos[0].volume, 0.6));
        t.own.skinURL = 'other.mp4';
        t.reg.tick();
        check('own nick with another skin: silent (q is out of view and fades)', t.videos[0].volume < 0.6);
    }
    /* 7. mass-proportional sound, sound of others off */
    {
        const t = setup({ top5: [{ nick: 'p', mass: 240 }], cells: [{ nick: 'p' }], settings: { proportional: true } });
        t.reg.draw('u.mp4', 'p');
        t.reg.tick();
        check('mass 240 -> level * sqrt(100) * 0.01 = 0.1', near(t.videos[0].volume, 0.1));
        t.settings.music2 = false;
        t.reg.tick();
        check('"sound from other\'s video skins" off: silent', t.videos[0].volume === 0);
    }
    /* 8. visible nicks collected once per tick */
    {
        const t = setup({ top5: [{ nick: 'a', mass: 1 }, { nick: 'b', mass: 1 }, { nick: 'c', mass: 1 }], cells: [{ nick: 'x' }, { nick: 'y' }] });
        t.reg.draw('1.mp4', 'a'); t.reg.draw('2.mp4', 'b'); t.reg.draw('3.mp4', 'c');
        t.reg.tick();
        check('one cells scan per tick for 3 URLs', t.cellsCalls === 1);
        for (let i = 0; i < 100; i++) t.reg.draw('1.mp4', 'a');
        check('no cells scan in the draw path', t.cellsCalls === 1);
        const t2 = setup({ own: { nick: 'me', skinURL: 'u.mp4' } });
        t2.reg.draw('u.mp4', 'me'); t2.reg.tick();
        check('no cells scan when only the own skin plays', t2.cellsCalls === 0);
    }
    /* 9. own cells do not count as "in view" */
    {
        const t = setup({ top5: [{ nick: 'p', mass: 1 }], cells: [{ nick: 'p', isPlayerCell: true }] });
        t.reg.draw('u.mp4', 'p');
        t.videos[0].volume = 0.5;
        t.reg.tick();
        check('player cells are not counted as visible others', near(t.videos[0].volume, 0.38));
    }
    /* 10. MB-R05 multibox */
    {
        interface OwnRes { nick: string; skinURL: string; slot?: number; unit?: unknown; others: string[]; otherUrls: string[] }
        const okAt = src.indexOf('function lmVideoSkinOwn(');
        const okSrc = src.slice(okAt, src.indexOf('\n}\n', okAt) + 3);
        const w: { multiboxPlayerEnabled: number | null; spects: Array<{ number: number; slotId: number; player: boolean; nick: string }> } = { multiboxPlayerEnabled: null, spects: [] };
        const octx = vm.createContext({
            window: w, ogarcopythelb: { nick: 'me', skinURL: 'p1.mp4' },
            profiles: [{ nick: 'me', skinURL: 'p1.mp4' }, { nick: 'two', skinURL: 'p2.mp4' }, { nick: 'three', skinURL: 'p3.mp4' }],
            getActiveSpect: (n: number) => w.spects.find((s) => s.number === n && s.player !== false) || null,
            lmMbProfileIdx: (sp: { slotId: number }) => sp.slotId - 1
        }) as { profiles: unknown[] };
        let own: (() => OwnRes) | null = null;
        try { vm.runInContext(okSrc, octx); own = vm.runInContext('lmVideoSkinOwn', octx) as () => OwnRes; } catch { }
        check('lmVideoSkinOwn exists', typeof own === 'function');
        if (typeof own === 'function') {
            const u2 = { number: 1, slotId: 2, player: true, nick: 'two' }, u3 = { number: 2, slotId: 3, player: true, nick: 'three' };
            w.spects.push(u2, u3, { number: 16, slotId: 0, player: false, nick: 'tile' });
            let o = own();
            check('P1 controlled: P1 owns, the units are muted', o.nick === 'me' && o.skinURL === 'p1.mp4' && !o.unit &&
                o.others.join() === 'two,three');
            w.multiboxPlayerEnabled = 2;
            o = own();
            check('P3 controlled: its sent nick and its profile skin own, P1 and P2 muted', o.nick === 'three' && o.skinURL === 'p3.mp4' &&
                o.unit === u3 && o.others.indexOf('me') >= 0 && o.others.indexOf('two') >= 0 && o.others.indexOf('three') < 0 && o.others.indexOf('tile') < 0);
            w.multiboxPlayerEnabled = 7;
            o = own();
            check('a controlled unit that is gone: P1 owns', o.nick === 'me' && o.skinURL === 'p1.mp4' && !o.unit);
            w.multiboxPlayerEnabled = 2;
            octx.profiles.length = 2;
            o = own();
            check('a controlled unit without a profile owns it, no skin; P1 muted', o.nick === 'three' && o.skinURL === '' &&
                o.unit === u3 && o.slot === 3 && o.others.indexOf('me') >= 0);
        }
        const U3 = { id: 'u3' }, U2 = { id: 'u2' };
        const t = setup({
            own: { nick: 'three', skinURL: 'p3.mp4', unit: U3, others: ['me', 'two'] },
            top5: [{ nick: 'me', mass: 30000 }, { nick: 'two', mass: 30000 }, { nick: 'three', mass: 30000 }],
            cells: [{ nick: 'me', isPlayerCell: true }, { nick: 'two', isPlayerCell: true, _lmOwner: U2 }], settings: { level: 0.6 }
        });
        t.reg.draw('p1.mp4', 'me'); t.reg.draw('p2.mp4', 'two'); t.reg.draw('p3.mp4', 'three');
        t.videos[0].volume = 0.6; t.videos[1].volume = 0.6;
        t.reg.tick();
        check('controlled unit\'s video at the sound level', near(t.videos[2].volume, 0.6));
        check('P1 and an unfocused unit: muted at once (no double sound while fading)', t.videos[0].volume === 0 && t.videos[1].volume === 0);
        const t2 = setup({
            own: { nick: 'x', skinURL: '', unit: U3, others: [] }, top5: [{ nick: 'three', mass: 30000 }, { nick: 'two', mass: 30000 }],
            cells: [{ nick: 'three', isPlayerCell: true, _lmOwner: U3 }, { nick: 'two', isPlayerCell: true, _lmOwner: U2 }]
        });
        t2.reg.draw('a.mp4', 'three'); t2.reg.draw('b.mp4', 'two');
        t2.videos[1].volume = 0.5;
        t2.reg.tick();
        check('the controlled unit\'s cells are in view', near(t2.videos[0].volume, 1));
        check('another unit\'s cells are not', near(t2.videos[1].volume, 0.38));
    }
    /* 11. MB-R05 (handoff 7.1 / 7.2) */
    {
        interface OwnRes { nick: string; skinURL: string; slot: number; unit?: unknown; others: string[]; otherUrls: string[] }
        check('cell-model.js passes the cell\'s player slot to checkVideos',
            /checkVideos\(node2, this\.targetNick, [^)]*lmMultiboxRingPlayer\(this\)/.test(src));
        const okAt = src.indexOf('function lmVideoSkinOwn(');
        const okSrc = src.slice(okAt, src.indexOf('\n}\n', okAt) + 3);
        const app: {
            selectedProfile: number; mbSlots: number[]; customSkinsMap: Record<string, string>;
            customSkinKey(nick: string, color: string, skin: string): string | null;
            checkSkinURL(u: string): string; _lmSkinCacheKey(u: string): string;
        } = {
            selectedProfile: 0, mbSlots: [0, 1], customSkinsMap: {},
            customSkinKey(nick, _color, skin) { return skin && /^https?:/.test(skin) ? skin : (this.customSkinsMap[nick] || null); },
            checkSkinURL: (u) => u.trim(), _lmSkinCacheKey: (u) => u
        };
        const lm: { playerCells: Array<{ targetNick: string; skin: string | null; _lmProfileSkin: boolean }> } = { playerCells: [] };
        const w: { multiboxPlayerEnabled: number | null; spects: Array<{ number: number; slotId: number; player: boolean; nick: string; _lmRemoved?: boolean; getOwnPlayerCells?: () => unknown[] }>; legendmod: typeof lm; application: typeof app } = {
            multiboxPlayerEnabled: null, spects: [], legendmod: lm, application: app
        };
        const octx = vm.createContext({
            window: w, ogarcopythelb: { nick: 'me', skinURL: 'https://s/old.mp4' },
            profiles: [{ nick: 'me', skinURL: 'https://s/new.mp4' }, { nick: 'me', skinURL: 'https://s/p2.mp4' }],
            getActiveSpect: (n: number) => w.spects.find((s) => s.number === n && s.player !== false) || null,
            lmMbProfileIdx: (p: { slotId: number }) => (p === (lm as unknown) ? app.mbSlots[0] : app.mbSlots[p.slotId - 1]),
            lmMbUnitValid: (sp: { _lmRemoved?: boolean }) => !sp._lmRemoved && w.spects.indexOf(sp as (typeof w.spects)[number]) >= 0
        });
        let own: (() => OwnRes) | null = null;
        try { vm.runInContext(okSrc, octx); own = vm.runInContext('lmVideoSkinOwn', octx) as () => OwnRes; } catch { }
        if (typeof own === 'function') {
            lm.playerCells.push({ targetNick: 'me', skin: 'https://s/new.mp4', _lmProfileSkin: true });
            app.customSkinsMap.me = 'https://s/old.mp4';
            let o = own();
            check('P1 new profile skin mid-life: the drawn skin owns, not the spawn skin', o.skinURL === 'https://s/new.mp4' && o.slot === 1);
            lm.playerCells[0] = { targetNick: 'me', skin: null, _lmProfileSkin: false };
            delete app.customSkinsMap.me;
            o = own();
            check('P1 skinless profile: the old spawn skin is not preferred', o.skinURL === '');
            app.customSkinsMap.me = 'https://s/dance.mp4';
            check('P1 skin by nick (special skin): what the cell draws', own().skinURL === 'https://s/dance.mp4');
            lm.playerCells.length = 0;
            check('P1 without live cells: its profile skin', own().skinURL === 'https://s/new.mp4');
            const u2 = { number: 1, slotId: 2, player: true, nick: 'me', getOwnPlayerCells: () => [{ targetNick: 'me', skin: 'https://s/p2.mp4', _lmProfileSkin: true }] };
            const u3 = { number: 2, slotId: 3, player: true, nick: 'gone', _lmRemoved: true };
            w.spects.push(u2, u3);
            w.multiboxPlayerEnabled = 1;
            o = own();
            check('P2 controlled (same nick as P1): its skin, slot 2; P1\'s skin among the muted', o.unit === u2 && o.slot === 2 &&
                o.skinURL === 'https://s/p2.mp4' && o.otherUrls.indexOf('https://s/new.mp4') >= 0 && o.otherUrls.indexOf('https://s/p2.mp4') < 0);
            check('a removed unit is none of ours', o.others.indexOf('gone') < 0);
            w.multiboxPlayerEnabled = 2;
            o = own();
            check('focus on a removed unit: P1 owns', o.slot === 1 && !o.unit && o.skinURL === 'https://s/new.mp4');
        } else check('lmVideoSkinOwn loads', false);

        const L = 0.6;
        {
            const t = setup({ own: { nick: 'me', skinURL: 'old.mp4', slot: 1, others: [], otherUrls: [] }, settings: { level: L } });
            t.reg.draw('old.mp4', 'me', 1); t.reg.tick();
            check('P1\'s drawn skin at the sound level', near(t.videos[0].volume, L));
            t.own.skinURL = 'new.mp4';
            t.now += 16; t.reg.draw('new.mp4', 'me', 1); t.reg.tick();
            check('after a mid-life swap the old one is muted, the new one audible', t.videos[0].volume === 0 && near(t.videos[1].volume, L));
        }
        {
            const t = setup({
                own: { nick: 'dup', skinURL: 'b.mp4', slot: 3, others: ['dup'], otherUrls: ['a.mp4'] },
                top5: [{ nick: 'dup', mass: 30000 }], settings: { level: L }
            });
            t.reg.draw('a.mp4', 'dup', 2); t.reg.draw('b.mp4', 'dup', 3);
            t.videos[0].volume = 0.5;
            t.reg.tick();
            check('same nick, two of our players: only the controlled one sounds', t.videos[0].volume === 0 && near(t.videos[1].volume, L));
            t.own.slot = 2; t.own.skinURL = 'a.mp4'; t.own.otherUrls = ['b.mp4'];
            t.now += 16; t.reg.draw('a.mp4', 'dup', 2); t.reg.draw('b.mp4', 'dup', 3); t.reg.tick();
            check('focus switch: the next tick swaps the sound', near(t.videos[0].volume, L) && t.videos[1].volume === 0);
            t.now += 3100; t.reg.tick();
            check('the controlled player\'s skin not drawn for 3 s: silent', t.videos[0].volume === 0);
        }
        {
            const t = setup({ own: { nick: 'two', skinURL: 's.mp4', slot: 2, others: ['me'], otherUrls: ['s.mp4'] }, settings: { level: L } });
            t.reg.draw('s.mp4', 'me', 1); t.reg.draw('s.mp4', 'two', 2); t.reg.tick();
            check('P1 and P2 on one URL: one element at the sound level', t.videos.length === 1 && near(t.videos[0].volume, L));
        }
        {
            const t = setup({
                own: { nick: 'me', skinURL: 'mine.mp4', slot: 1, others: [], otherUrls: [] },
                top5: [{ nick: 'me', mass: 30000 }], cells: [{ nick: 'me' }], settings: { level: L }
            });
            t.reg.draw('theirs.mp4', 'me', 0); t.reg.tick();
            check('a non-owned player with our nick: the other-player rule (top 5, in view)', near(t.videos[0].volume, L));
            t.settings.music2 = false; t.reg.tick();
            check('... and silent with other players\' sound off', t.videos[0].volume === 0);
        }
        {
            const t = setup({
                own: { nick: 'two', skinURL: 'p2.mp4', slot: 2, others: ['me'], otherUrls: ['p1.mp4'] },
                top5: [{ nick: 'me', mass: 30000 }, { nick: 'x', mass: 30000 }], cells: [{ nick: 'me' }, { nick: 'x' }], settings: { level: L }
            });
            t.reg.draw('p1.mp4', 'me', 1); t.reg.tick();
            check('an inactive own draw alone makes no sound', t.videos[0].volume === 0);
            t.reg.draw('p1.mp4', 'x', 0); t.reg.draw('p1.mp4', 'me', 0); t.reg.tick();
            check('a URL of an inactive player of ours stays muted when another cell draws it', t.videos[0].volume === 0);
        }
        {
            const t = setup({ own: { nick: 'two', skinURL: 'old2.mp4', slot: 2, others: [], otherUrls: [] }, settings: { level: L } });
            t.reg.draw('old2.mp4', 'two', 2); t.reg.tick();
            t.own.skinURL = 'new2.mp4';
            t.now += 100; t.reg.tick();
            check('a reopened slot does not inherit the old unit\'s video sound', t.videos[0].volume === 0);
        }
        {
            const t = setup({ own: { nick: 'me', skinURL: 'u.mp4', slot: 1, others: [], otherUrls: [] } });
            t.reg.draw('u.mp4', 'me'); t.reg.tick();
            check('the old two-argument API keeps the nick rule', near(t.videos[0].volume, 1) && t.reg.state('u.mp4')!.nicks.has('me'));
        }
    }
    /* 12. VID-1 */
    {
        const t = setup({ top5: [{ nick: 'p', mass: 30000 }], cells: [{ nick: '', targetNick: 'p' }] });
        t.reg.draw('u.mp4', 'p', 0);
        for (let i = 0; i < 4; i++) t.reg.tick();
        check('Hide names on: a top-5 player in view keeps the sound of their video skin', near(t.videos[0].volume, 1));
        t.cells = [{ nick: 'p', targetNick: '' }];
        t.reg.tick();
        check('a stale laid-out nick of a cell that lost its name does not count as in view', near(t.videos[0].volume, 0.88));
    }
    /* 13. CM-1 */
    {
        const vs = src.indexOf('if (vidElement && (vidElement.videoWidth > 0 || vidElement.width > 0)) {');
        const veMatch = vs > 0 ? /\}\s*catch \(eVidDraw\)/.exec(src.slice(vs)) : null;
        const ve = veMatch ? vs + veMatch.index : -1;
        check('cell-model.js video skin draw found', vs > 0 && ve > vs);
        const drawVid = (on: boolean, vw: number, vh: number): string => {
            const calls: number[][] = [];
            const dctx = vm.createContext({
                defaultmapsettings: { videoDestorted: on }, vidElement: { videoWidth: vw, videoHeight: vh, width: 0 },
                style: { clip() {}, drawImage: (...a: number[]) => calls.push(a.slice(1)) }, y: 50, cell: { x: 100, y: 200 }
            });
            vm.runInContext('(function () {' + src.slice(vs, ve) + '}).call(cell)', dctx);
            return calls.length === 1 ? calls[0].map((n) => Math.round(n * 100) / 100).join() : 'calls ' + calls.length;
        };
        check('on, 16:9: drawn 2y x 16/9 wide and 2y high, centred (cropped left and right)', drawVid(true, 1920, 1080) === '11.11,150,177.78,100');
        check('on, 9:16: 2y wide and 2y x 16/9 high, centred (cropped top and bottom)', drawVid(true, 1080, 1920) === '50,111.11,100,177.78');
        check('on, square video: the square', drawVid(true, 500, 500) === '50,150,100,100');
        check('off: stretched to the square (unchanged)', drawVid(false, 1920, 1080) === '50,150,100,100');
    }
    /* 14. PX-17 */
    {
        const t = setup();
        t.reg.draw('clk.mp4', 'p');
        const v = t.videos[0];
        const ev: Record<string, Array<() => void>> = {};
        let nextCid = 10;
        const canceled: number[] = [], pendingCbs: Record<number, () => void> = {};
        v.currentSrc = 'clk.mp4';
        v.seeking = false;
        v.addEventListener = (k, fn) => { (ev[k] = ev[k] || []).push(fn); };
        v.removeEventListener = (k, fn) => { if (ev[k]) ev[k] = ev[k].filter((x) => x !== fn); };
        v.requestVideoFrameCallback = (cb) => { const cid = ++nextCid; pendingCbs[cid] = cb; return cid; };
        v.cancelVideoFrameCallback = (cid) => { canceled.push(cid); delete pendingCbs[cid]; };
        const c1 = t.reg.frameClock('clk.mp4', v);
        const c2 = t.reg.frameClock('clk.mp4', v);
        const s0 = c1 && c1.serial;
        const firstId = c1 && c1.id;
        pendingCbs[firstId!]();
        const delivered = !!(c1 && c1.presented === true && c1.serial === s0! + 1 && c1.id !== firstId);
        ev.seeking[0]();
        const seekCleared = !!(c1 && c1.presented === false && canceled.includes(c1.id === null ? nextCid : -1));
        if (pendingCbs[firstId!]) pendingCbs[firstId!]();
        t.now += 70000;
        t.reg.tick();
        check('PX-17: frameClock deduplicates watches, advances serial on frame, resets on seek, and cleans up on idle free',
            c1 === c2 && delivered && seekCleared && !ev.seeking.length && !t.reg.frameClock('clk.mp4', v));
    }
    /* 15. PX-VIDEO-RESOURCE-BOUNDS: transactional creation and its failure memo */
    {
        const t = setup();
        t.createHook = 'throw';
        check('a createVideo that throws: no element, no state, no tick', t.reg.draw('u.mp4', 'p') === null && t.reg.size() === 0 && !t.reg.running());
        for (let i = 0; i < 100; i++) { t.now += 2; t.reg.draw('u.mp4', 'p'); }
        check('100 draws during the 250 ms backoff create nothing', t.creates === 1);
        t.createHook = 'null'; t.now += 50; t.reg.draw('u.mp4', 'p');
        check('a createVideo that returns null: no state, the next backoff is 500 ms', t.creates === 2 && t.reg.size() === 0 && !t.reg.running());
        t.createHook = null; t.now += 499; t.reg.draw('u.mp4', 'p');
        check('... no try before it', t.creates === 2);
        t.now += 1;
        const v = t.reg.draw('u.mp4', 'p');
        check('the retry after the backoff registers the element and starts the tick', !!v && t.creates === 3 && t.reg.size() === 1 && t.reg.running());
        t.reg.state('u.mp4')!.retryAt = 99; t.ready['u.mp4']();
        check('the canplay of the registered element still allows a retry', t.reg.state('u.mp4')!.retryAt === 0);
        t.createHook = 'throw'; t.now += 61000; t.reg.tick(); t.reg.draw('u.mp4', 'p');
        check('a failure after a success starts again at 250 ms', t.creates === 4);
        t.createHook = null; t.now += 250; t.reg.draw('u.mp4', 'p');
        check('... and the retry after 250 ms succeeds', t.creates === 5 && t.reg.size() === 1);

        const t2 = setup();
        t2.timerThrows = true;
        check('a tick that cannot start: draw returns null, nothing registered', t2.reg.draw('u.mp4', 'p') === null && t2.reg.size() === 0);
        const made = t2.videos[0];
        check('... the made element is released and given to onFree with its canplay handler',
            !!made && made.freed && t2.freedWith.length === 1 && t2.freedWith[0]!.v === made && t2.freedWith[0]!.ready === t2.ready['u.mp4']);
        t2.ready['u.mp4']();
        check('... its late canplay changes nothing', t2.reg.size() === 0);

        const t3 = setup();
        t3.createHook = 'reenter';
        const outer = t3.reg.draw('r.mp4', 'p');
        check('a draw from inside createVideo makes no second element', outer !== null && t3.inner === null && t3.videos.length === 1 && t3.reg.size() === 1);

        const t4 = setup();
        t4.createHook = 'throw';
        for (let i = 0; i <= 200; i++) t4.reg.draw('f' + i + '.mp4', 'p');
        t4.createHook = null;
        check('the failure memo keeps at most 200 URLs (the oldest is forgotten)',
            t4.reg.draw('f0.mp4', 'p') !== null && t4.reg.draw('f1.mp4', 'p') === null && t4.reg.draw('f200.mp4', 'p') === null);

        const at = src.indexOf('onFree: function (url, v, onReady) {');
        const aEnd = at >= 0 ? src.indexOf('\n    },', at) : -1;
        check('the adapter onFree found', at >= 0 && aEnd > at);
        if (at >= 0 && aEnd > at) {
            const own = { removed: 0, removeEventListener() { own.removed++; } }, other = { removeEventListener() { } };
            const w = { videoSkinPlayer: { 'u.mp4': own } as Record<string, unknown> };
            const fn = vm.runInContext('({' + src.slice(at, aEnd) + '\n    }}).onFree', vm.createContext({ window: w })) as (u: string, v: unknown, r: unknown) => void;
            fn('u.mp4', other, () => { });
            check('adapter onFree of another element keeps the published one', w.videoSkinPlayer['u.mp4'] === own);
            fn('u.mp4', own, () => { });
            check('adapter onFree of the published element unpublishes it and removes its canplay handler',
                !('u.mp4' in w.videoSkinPlayer) && own.removed === 1);
        }
    }
    /* 16. PX-VIDEO-RESOURCE-BOUNDS: a play() that never settles */
    {
        const t = setup();
        const v = t.reg.draw('u.mp4', 'p')!;
        v.readyState = 3; t.reg.draw('u.mp4', 'p');
        const first = v.next!;
        t.now += 7999; t.reg.tick(); t.reg.draw('u.mp4', 'p');
        check('a play() in flight for 8 s is not called again', v.plays === 1 && t.reg.state('u.mp4')!.pending);
        t.now += 1; t.reg.tick();
        check('after 8 s the attempt is given up and backs off', !t.reg.state('u.mp4')!.pending && t.reg.state('u.mp4')!.fails === 1);
        t.reg.draw('u.mp4', 'p');
        check('no retry within the backoff', v.plays === 1);
        t.now += 250; t.reg.draw('u.mp4', 'p');
        check('one retry after the backoff', v.plays === 2);
        first.res(); await flush();
        check('the late resolution of the given-up attempt is ignored', t.reg.state('u.mp4')!.pending && t.reg.state('u.mp4')!.fails === 1);
        v.paused = true;
        const second = v.next!;
        t.now += 8000; t.reg.tick();
        second.rej(new Error('AbortError')); await flush();
        check('the late rejection of a given-up attempt is ignored', t.reg.state('u.mp4')!.fails === 2 && !t.reg.state('u.mp4')!.pending);
        let storms = 0;
        for (let i = 0; i < 200; i++) { t.now += 100; t.reg.draw('u.mp4', 'p'); if (i % 5 === 0) t.reg.tick(); storms = v.plays; }
        check('never settling: at most one play() per deadline + backoff (no retry storm)', storms - 2 <= 3);
        const t2 = setup();
        const w = t2.reg.draw('w.mp4', 'p')!;
        w.readyState = 3; t2.reg.draw('w.mp4', 'p');
        const pend = w.next!;
        t2.now += 61000; t2.reg.tick();
        pend.rej(new Error('AbortError')); await flush();
        check('a settlement after the state was freed changes nothing', t2.reg.size() === 0 && w.freed);
    }
    /* 17. PX-VIDEO-RESOURCE-BOUNDS: a media error is not an autoplay refusal */
    {
        const t = setup();
        const v = t.reg.draw('u.mp4', 'p')!;
        v.readyState = 3; v.error = { code: 2 };
        t.reg.draw('u.mp4', 'p');
        check('no play() on an element with a media error', v.plays === 0);
        t.reg.tick();
        check('the media error is counted apart from play() refusals', t.reg.state('u.mp4')!.errors === 1 && t.reg.state('u.mp4')!.fails === 0);
        t.reg.kick(); t.reg.draw('u.mp4', 'p'); t.reg.tick();
        check('a click does not retry an element with a media error', v.plays === 0 && v.loads === 0);
        t.now += 250; t.reg.draw('u.mp4', 'p'); t.reg.tick();
        check('after the backoff the element is reloaded once', v.loads === 1);
        t.reg.tick();
        check('... and not again while the new error waits its longer backoff', v.loads === 1 && t.reg.state('u.mp4')!.errors === 2);
        t.now += 500; t.reg.tick();
        v.error = null; v.readyState = 3;
        t.reg.draw('u.mp4', 'p');
        check('after the reload clears the error, play() runs', v.loads === 2 && v.plays === 1);
        v.next!.res(); await flush();
        check('a play() that resolves clears the error count', t.reg.state('u.mp4')!.errors === 0);
        v.pause(); t.reg.draw('u.mp4', 'p');
        const pend = v.next!;
        v.error = { code: 3 }; t.reg.tick();
        pend.rej(new Error('NotSupportedError')); await flush();
        check('a media error ends the play() attempt; its late rejection is no autoplay failure',
            !t.reg.state('u.mp4')!.pending && t.reg.state('u.mp4')!.fails === 0 && t.reg.state('u.mp4')!.errors === 1);
        const loads = v.loads;
        t.now += 4000; t.reg.tick();
        check('an element not drawn for 3 s is not reloaded', v.loads === loads);
        const t2 = setup();
        const w = t2.reg.draw('e.mp4', 'p')!;
        w.readyState = 3; t2.reg.draw('e.mp4', 'p');
        const wp = w.next!;
        w.error = { code: 4 }; wp.rej(new Error('NotSupportedError')); await flush();
        check('a play() rejected by a source failure before the tick is no autoplay failure either',
            !t2.reg.state('e.mp4')!.pending && t2.reg.state('e.mp4')!.fails === 0 && t2.reg.state('e.mp4')!.retryAt === 0);
        t2.reg.tick();
        check('... the tick then counts it as a media error', t2.reg.state('e.mp4')!.errors === 1 && w.plays === 1);
    }
    /* 18. PX-VIDEO-RESOURCE-BOUNDS: an association not drawn for 3 s */
    {
        const t = setup({ top5: [{ nick: 'Alpha', mass: 30000 }], cells: [{ nick: 'Alpha' }, { nick: 'Beta' }] });
        const old = t.reg.draw('old.mp4', 'Alpha', 0)!;
        t.reg.tick();
        check('Alpha\'s video at full volume', near(old.volume, 1));
        let neu: FakeVideo | null = null;
        const run = (ms: number) => { for (let e = 0; e < ms; e += 100) { t.now += 100; neu = t.reg.draw('new.mp4', 'Alpha', 0); t.reg.draw('old.mp4', 'Beta', 0); if (e % 500 === 400) t.reg.tick(); } };
        run(2500);
        check('within the 3 s grace the old association keeps its say', near(old.volume, 1) && t.reg.state('old.mp4')!.ext.has('Alpha'));
        run(1000);
        check('after 3 s the old association only fades (Alpha now draws another URL)', old.volume < 1 && old.volume > 0.5 && near(neu!.volume, 1));
        run(10000);
        check('... to silence, and is then dropped', old.volume === 0 && !t.reg.state('old.mp4')!.ext.has('Alpha') && near(neu!.volume, 1));

        const t2 = setup({ top5: [{ nick: 'dup', mass: 30000 }], cells: [{ nick: 'dup' }] });
        for (let i = 0; i < 50; i++) { t2.now += 100; t2.reg.draw('a.mp4', 'dup', 0); t2.reg.draw('b.mp4', 'dup', 0); if (i % 5 === 4) t2.reg.tick(); }
        check('two players with one nick, each drawing their own video: both keep their sound', near(t2.videos[0]!.volume, 1) && near(t2.videos[1]!.volume, 1));

        const t3 = setup({ top5: [{ nick: 'p', mass: 30000 }], cells: [{ nick: 'p' }] });
        const v3 = t3.reg.draw('u.mp4', 'p', 0)!;
        t3.reg.tick();
        t3.cells = [];
        for (let i = 0; i < 7; i++) { t3.now += 500; t3.reg.tick(); }
        check('out of view: the fade goes on past the 3 s grace (no cut to silence)', near(v3.volume, 0.16));

        const t4 = setup({ own: { nick: 'me', skinURL: 'u.mp4' }, top5: [{ nick: 'q', mass: 1 }] });
        const v4 = t4.reg.draw('u.mp4', 'me')!;
        t4.reg.tick();
        for (let i = 0; i < 40; i++) { t4.now += 500; t4.reg.draw('u.mp4', 'q'); t4.reg.tick(); }
        check('the own nick (old two-argument API) not drawn for 3 s fades and is dropped', v4.volume === 0 && !t4.reg.state('u.mp4')!.nicks.has('me'));
    }
    /* 19. V0 native frame clock: one callback per registry video, lazy */
    {
        const t = setup(), url = 'native.mp4';
        const v = t.reg.draw(url, 'same', 1)!;
        const pending = new Map<number, () => void>(), listeners = new Map<string, () => void>();
        let id = 0, requests = 0, cancelled = 0, reject = false;
        v.currentSrc = url;
        v.seeking = false;
        const rvfc = (fn: () => void): number => { if (reject) throw new Error('not supported'); requests++; pending.set(++id, fn); return id; };
        const cvfc = (i: number): void => { cancelled++; pending.delete(i); };
        const add = (k: string, fn: () => void): void => { listeners.set(k, fn); };
        const remove = (k: string, fn: () => void): void => { if (listeners.get(k) === fn) listeners.delete(k); };
        v.requestVideoFrameCallback = rvfc; v.cancelVideoFrameCallback = cvfc;
        v.addEventListener = add; v.removeEventListener = remove;
        const first = (): () => void => pending.values().next().value as () => void;
        const fire = (): void => { const k = pending.keys().next().value as number; const fn = pending.get(k)!; pending.delete(k); fn(); };
        check('native clock: legacy draws register no callback', requests === 0);
        const c = t.reg.frameClock(url, v)!;
        check('native clock: the first native request registers one callback', !!c && pending.size === 1 && requests === 1);
        for (let i = 0; i < 100; i++) { t.reg.draw(url, 'same', 2); t.reg.frameClock(url, v); }
        check('native clock: repeated requests and own slots share the callback', requests === 1 && t.videos.length === 1);
        fire();
        check('native clock: a decoded frame advances the serial and resubscribes once', c.presented && c.serial === 1 && pending.size === 1);
        const old = first();
        v.seeking = true; listeners.get('seeking')!(); old();
        check('native clock: a seek invalidates and its late callback is ignored', !c.presented && pending.size === 0 && cancelled === 1 && c.serial === 2);
        v.seeking = false; listeners.get('seeked')!(); listeners.get('loadeddata')!();
        check('native clock: resuming after a seek registers one callback', pending.size === 1);
        fire();
        check('native clock: a new frame after the seek', c.presented && c.serial === 3);
        const stale = first();
        v.currentSrc = 'replacement.mp4'; listeners.get('emptied')!();
        check('native clock: emptied cancels even after currentSrc changed', !c.presented && pending.size === 0 && c.serial === 4);
        const newer = t.reg.frameClock(url, v)!;
        stale();
        check('native clock: the replacement source owns a new clock', !!newer && newer !== c && pending.size === 1 && newer.serial === 0);
        check('native clock: a foreign element is rejected', t.reg.frameClock(url, fakeVideo(url)) === null);
        const late = first();
        t.now += 61000; t.reg.tick(); late();
        check('native clock: eviction removes the callback and every listener', pending.size === 0 && listeners.size === 0 && t.reg.size() === 0 && v.freed);
        const vv = t.reg.draw(url, 'same', 3)!;
        check('native clock: without the callback API it returns null', t.reg.frameClock(url, vv) === null);
        vv.requestVideoFrameCallback = rvfc; vv.cancelVideoFrameCallback = cvfc;
        vv.addEventListener = add; vv.removeEventListener = remove; reject = true;
        check('native clock: a throwing callback registration returns null', t.reg.frameClock(url, vv) === null);
    }
    console.log(failed ? failed + ' FAILED' : 'all video skins checks passed');
    process.exit(failed ? 1 : 0);
})();
