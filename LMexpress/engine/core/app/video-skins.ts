// @ts-check
/* video-skins.js — Video skins: lmVideoSkinRegistry, lmVideoSkinOwn, the shared <video> elements and their tick,
 * checkVideos / checkVideos3 / pauseVideos and the sound volume helpers (_lmVol01, lmSoundVolume,
 * _lmVideoVol). Moved unchanged from agar-config/agar-actions.js (#80 G9).
 */

/* Video skins (.mp4 .webm .ogv as a custom skin): one <video> element per URL, shared by every
 * nick that uses that URL. The renderer calls checkVideos(url, nick) for each video cell it draws;
 * everything else runs on one 500 ms tick that exists only while a video element does:
 *  - sound: one volume per element, decided once per tick from all the nicks sharing it (each
 *    URL + nick had its own timer and they fought over element.volume; a nick that left the
 *    top 5 muted the video of the one still playing it), reached over a 300 ms ramp on animation
 *    frames (a Multibox switch cross-fades the left and the new player's videos; it cut one and
 *    started the other at full volume),
 *  - the video of a closed unit fades out, then is paused and freed once its cells are no longer
 *    drawn (its sound stopped at once, or its leftover cells let it fade as another player's for
 *    seconds, and it was freed a minute later); another player or unit still
 *    showing it keeps it, only the closed unit's share of the sound goes,
 *  - a video not drawn for 3 s is paused (the next draw resumes it) and after 60 s it is freed
 *    together with all its state (the timers of a freed video used to run on for the session).
 * play() is called only for a paused element that has data to play (readyState >= 3), with at
 * most one call in flight per URL; a rejected play() (no click yet, interrupted by a pause) is
 * retried after a backoff, sooner when the media becomes ready or on a click, key or touch.
 * It used to be called for every video cell in every frame until currentTime moved.
 * An element is registered only once it was made (a failed creation is retried after a backoff,
 * not on every draw); a play() whose promise never settles is given up after 8 s, and its late
 * settlement ignored; a media error (element.error) is not an autoplay refusal: no play() until
 * the element is reloaded after a backoff. */
type LmVideoFrameClock = {
  source: string,
  video: HTMLVideoElement,
  id: number | null,
  epoch: number,
  serial: number,
  presented: boolean,
  failed: boolean,
  reset: () => void,
  resume: () => void
};

type LmVideoSkinState = {
  video: HTMLVideoElement | null,
  nicks: Map<string, number>,
  ext: Map<string, number>,
  lastDraw: number,
  pending: boolean,
  fails: number,
  retryAt: number,
  /* the current play() attempt: a settlement of an older one (or of a freed state) is ignored */
  play: number,
  /* when the current play() attempt is given up (tick) */
  playUntil: number,
  /* media errors in a row, and when the element is reloaded (0: no error waiting) */
  errors: number,
  errorAt: number,
  /* the canplay handler createVideo attached, removed again by env.onFree */
  ready: (() => void) | null,
  frameClock?: LmVideoFrameClock | null,
  /* the volume ramp running now (null: the element is at its volume): from, to, started at */
  ramp: LmVideoSkinRamp | null,
  /* one of our units that drew it was closed: it fades out, then pauses and is freed once not drawn
   * (cleared when another player or unit still shows it) */
  closing: boolean,
  /* nick -> until: the draws of a closed unit's leftover cells (its removal animation), no say */
  quiet: Map<string, number> | null,
  /* nick -> when the renderer last presented this video for another player's cell on screen (presented():
   * after a successful draw of its picture, its body in the viewport, the element with a picture): the
   * only thing that lets his video be heard */
  seen?: Map<string, number> | null,
  /* nick -> the renderer frame (frame()) of that presentation: only one of the last completed frame starts
   * or raises his sound (#244 R244-04) */
  seenF?: Map<string, number> | null,
  /* nick -> the routes of the renderer frame being drawn that presented it (1 Canvas2D drawImage, 2 a
   * PixiJS batch): moved to seen / seenF only when that frame is submitted (frame(), R244-06) */
  pend?: Map<string, number> | null,
  /* #245 CAM-R11: the element plays a stream its owner made (env.stream: a live camera skin), not a URL: muted, no
   * sound decision, no load(); its owner keeps and recovers the stream */
  stream?: boolean
};

/* vis: a rise only another player's video on screen allows (not our controlled player's own sound): it
 * goes no higher than the loudest level a player still on screen in the last completed frame gives it, or
 * own, our own sound's level of that decision (R244-07, R244-08); url: the element's URL */
type LmVideoSkinRamp = { from: number, to: number, at: number, vis?: boolean, own?: number, url?: string };

type LmVideoSkinOwn = {
  nick: string,
  skinURL: string,
  unit: Spect | null,
  slot: number,
  others: string[],
  otherUrls: string[],
  /* the slots of our players open now and their nicks (P1 is slot 1); a slot missing from it was closed */
  slots: Array<{ slot: number, nick: string }>
};

type LmVideoSkinCtx = {
  settings: { music2: boolean, proportional: boolean, level: number },
  own: LmVideoSkinOwn,
  mix: (v: number) => number,
  top5: Map<string, number>
};

type LmVideoSkinEnv = {
  now: () => number,
  createVideo: (url: string, onReady: () => void) => HTMLVideoElement | null,
  onFree?: (url: string, v: HTMLVideoElement | null, onReady: (() => void) | null) => void,
  keep?: (url: string) => boolean,
  /* #245 CAM-R09: an entry whose source is gone for good (a camera skin's stream ended): freed at the next tick, not
   * after FREE_IDLE */
  retired?: (url: string) => boolean,
  /* #245 CAM-R11: the source is a stream its owner made (a camera skin's key), not a URL (LmVideoSkinState.stream) */
  stream?: (url: string) => boolean,
  startTimer: (fn: () => void, ms: number) => number,
  clearTimer: (id: number) => void,
  top5: () => LmTop5Row[],
  own: () => LmVideoSkinOwn,
  settings: () => { music2: boolean, proportional: boolean, level: number },
  mixVol: (v: number) => number,
  /* the volume ramps run on animation frames (one request at a time); without them, or in a hidden
   * tab (no frames there), a volume is set at once */
  frame?: (fn: () => void) => number,
  cancelFrame?: (id: number) => void,
  hidden?: () => boolean
};
/** @param {LmVideoSkinEnv} env */
function lmVideoSkinRegistry(env: LmVideoSkinEnv) {
    var PAUSE_IDLE = 3000, FREE_IDLE = 60000, TICK = 500, FADE = -1, PLAY_DEADLINE = 8000, CREATE_FAILS_MAX = 200;
    /* a volume the tick decides is reached over RAMP ms (it was set in one step: a Multibox switch
     * cut one video and started the other at full volume). Shorter than TICK, so each ramp ends
     * before the next decision; the tick also finishes a ramp whose frames did not come. */
    var RAMP = 300;
    /* another player's cell presented a video on screen in the last frame the renderer completed (frame()),
     * and that frame is at most FRESH ms old (half a tick): in view, its level. Presented within SEEN ms
     * but not in that frame (it left the screen, or frames stall: a slow frame or a late tick does not
     * start a fade): it keeps what it has (at most its level) and starts or raises nothing (#244 R244-03:
     * the same cached show of up to a second before started a video at the level after its cell had
     * left the screen; R244-04: a show of under FRESH ms before, then a frame without it, still did).
     * R244-06: a frame counts as completed only once the renderer submitted it (frame()). R244-07: a
     * rise that started while it was in view stops where it is when it no longer is; R244-08: and goes no
     * higher than the players still in view give it (riseCap) */
    var FRESH = TICK / 2, SEEN = 2 * TICK;
    /* the renderer frame being drawn (presented() tags its shows with it) and the last one completed
     * (frame(true)) and when; no frame completed yet: no show is current */
    var frameNo = 1, doneNo = 0, doneAt = 0;
    /* a frame failed after the last completed one (frame(0)): until one completes again, no show is
     * current (nothing starts or rises; what is audible keeps its volume for SEEN) */
    var failSince = false;
    /* the states with shows of the frame being drawn (st.pend), settled by frame() (R244-06) */
    /** @type {LmVideoSkinState[]} */
    var pendSt: LmVideoSkinState[] = [];
    /* the top 5 and the other-player music switch of the last decision (eligible()) */
    /** @type {Map<string, number> | null} */
    var lastTop5: Map<string, number> | null = null;
    var lastMusic2 = false;
    /* the last decision's context: the level a player on screen gives a rise (riseCap, R244-08) */
    var lastCtx: LmVideoSkinCtx | null = null;
    /** @type {number | null} */
    var frameId: number | null = null;
    /* the current frame request: a callback of a cancelled one does nothing */
    var frameSeq = 0;
    /* the nick each open slot of ours had at the last tick (a closed unit's leftover cells are its) */
    /** @type {string[]} */
    var slotNick: string[] = [];
    /* url -> { video, nicks: Map(nick -> last draw), ext: Map(nick -> last draw), lastDraw, pending,
     * fails, retryAt } (a Map keyed by URL with the nicks inside: "url|nick" strings could collide).
     * MB-R05 / 7.2: who drew it. nicks: draws by an unknown caller (the old two-argument
     * checkVideos), told apart by nick as before. ext: draws of a cell that is no player of ours
     * (slot 0): another player's, also one with our nick (never guessed to be us by its name). Our
     * players' draws (slot 1..MAX_SLOT, lmMultiboxRingPlayer) go to slotUrl / slotAt: the URL each
     * of our players drew last and when (fixed slots, nothing per cell). Only the player you
     * control gets sound from them; another player of ours drawing a URL adds nothing (silent). */
    /** @type {Map<string, LmVideoSkinState>} */
    var urls = new Map<string, LmVideoSkinState>();
    /** @type {number | null} */
    var timer: number | null = null;
    /* #240: every slot there can be (LM_MB_MAX_PLAYERS, 54; the arrays below grow only for a slot that drew) */
    var MAX_SLOT = typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 54;
    /** @type {string[]} */
    var slotUrl: string[] = [];
    /** @type {number[]} */
    var slotAt: number[] = [];
    /* URLs whose element could not be made: failures in a row and when to try again (oldest first,
     * at most CREATE_FAILS_MAX) */
    var createFails = new Map<string, { n: number, at: number }>();
    /* URLs being created now: a draw from inside createVideo makes no second state */
    var creating = new Set<string>();

    /** @param {unknown} n @returns {string} */
    function normNick(n: unknown): string {
        return String(n == null ? '' : n).replace(/\s{2,}/g, ' ');
    }
    /* playing = not paused and able to play on; currentTime > 0 is false at the start */
    /** @param {HTMLVideoElement | null | undefined} v @returns {boolean} */
    function isPlaying(v: HTMLVideoElement | null | undefined): boolean {
        return !!v && !v.paused && !v.ended && v.readyState >= 3;
    }
    /** @param {number} fails @returns {number} */
    function backoff(fails: number): number {
        return Math.min(8000, 250 * Math.pow(2, Math.max(0, fails - 1)));
    }
    /** @param {LmVideoSkinState} st @param {number} now @returns {boolean} */
    function shouldTryPlay(st: LmVideoSkinState, now: number): boolean {
        var v = st && st.video;
        return !!v && v.paused && !v.error && v.readyState >= 3 && !st.pending && now >= st.retryAt;
    }
    /* how this video was presented on screen for nick (st.seen): 2 in the last completed frame, at most
     * FRESH ms ago, and no frame failed since; 1 only within SEEN ms (keeps, starts nothing); 0 not lately */
    /** @param {LmVideoSkinState} st @param {string} nick @param {number} now @returns {number} */
    function seenNow(st: LmVideoSkinState, nick: string, now: number): number {
        var at = st.seen ? st.seen.get(nick) : undefined;
        if (at === undefined || now - at > SEEN) return 0;
        return st.seenF && st.seenF.get(nick) === doneNo && !failSince && now - doneAt <= FRESH ? 2 : 1;
    }
    /** @param {number} x @returns {number} */
    function clamp01(x: number): number {
        x = +x;
        return x > 0 ? (x < 1 ? x : 1) : 0;
    }
    /* the fade-out step of a player who is in the top 5 but out of view */
    /** @param {number} vol @returns {number} */
    function fadeStep(vol: number): number {
        if (vol >= 0.2) vol -= 0.1;
        if (vol >= 0.02) vol -= 0.02;
        else vol = 0;
        return vol;
    }
    /* what one nick wants for the video of this URL: a volume, FADE, or null (no say). seen: seenNow;
     * cur: the element's volume as the last decision left it */
    /** @param {string} nick @param {string} url @param {LmVideoSkinCtx} ctx @param {number} seen @param {number} cur @returns {number | null} */
    function nickVolume(nick: string, url: string, ctx: LmVideoSkinCtx, seen: number, cur: number): number | null {
        if (!nick) return null;
        var s = ctx.settings;
        if (nick == ctx.own.nick) {
            return ctx.own.skinURL == url ? clamp01(ctx.mix(s.level)) : 0;
        }
        /* MB-R05: another player of ours (P1 or a unit not controlled now): silent at once, so
         * two own videos never play together (as an "other" it played or faded for seconds) */
        if (ctx.own.others && ctx.own.others.indexOf(nick) >= 0) return 0;
        return otherVolume(nick, ctx, seen, cur);
    }
    /* what another player (a slot 0 draw, never ours) wants: the top 5 / in view rule, except for a
     * URL one of our players not controlled now is assigned (own.otherUrls: muted, also when
     * someone else draws it; the controlled player's own draw of it still decides, see tick) */
    /** @param {string} nick @param {string} url @param {LmVideoSkinCtx} ctx @param {number} seen @param {number} cur @returns {number | null} */
    function extVolume(nick: string, url: string, ctx: LmVideoSkinCtx, seen: number, cur: number): number | null {
        if (!nick) return null;
        if (ctx.own.otherUrls && ctx.own.otherUrls.indexOf(url) >= 0) return 0;
        return otherVolume(nick, ctx, seen, cur);
    }
    /* "Sound from other players' video skins when visible" (#244): in view is this video presented on
     * screen by the renderer (seen: seenNow of st.seen, set by presented() after a successful draw of its
     * picture for a cell whose body is in the viewport). A nick in the world counted (owner report
     * 2026-12-14): the whole view of the server, larger than the screen when zoomed in, and any cell of
     * that name, so a teammate's video was heard with nothing of it on screen. Presented within SEEN ms
     * but not in the last completed frame: what it has, at most its level (no start, no rise). Out of view: the fade-out
     * step, which only lowers. The top 5 is the leaderboard's nicks: the protocol gives no other
     * identity, so a cell of the same nick shown on screen counts as that player. */
    /** @param {string} nick @param {LmVideoSkinCtx} ctx @param {number} seen @param {number} cur @returns {number} */
    function otherVolume(nick: string, ctx: LmVideoSkinCtx, seen: number, cur: number): number {
        var s = ctx.settings;
        var mass = ctx.top5.get(normNick(nick));
        if (mass === undefined || !s.music2) return 0;
        if (!seen) return FADE;
        var lv = s.proportional && mass
            ? clamp01(ctx.mix(mass >= 24000 ? s.level : s.level * Math.pow(mass / 2.4, 1 / 2) * 0.01))
            : clamp01(ctx.mix(s.level));
        return seen === 2 ? lv : Math.min(lv, clamp01(cur));
    }
    /* one owner per element: the loudest nick decides; a fading one only while nobody is louder */
    /** @param {number} current @param {Array<number | null>} targets @returns {number} */
    function decideVolume(current: number, targets: Array<number | null>): number {
        var best = 0, fade = false;
        for (var i = 0; i < targets.length; i++) {
            var t = targets[i];
            if (t === FADE) fade = true;
            else if (t != null && t > best) best = t;
        }
        if (fade) {
            var f = fadeStep(current);
            if (f > best) best = f;
        }
        return clamp01(best);
    }
    /** @returns {LmVideoSkinCtx} */
    function context(): LmVideoSkinCtx {
        /** @type {Map<string, number>} */
        var top5 = new Map<string, number>(), unknown: string[] = [], list = env.top5() || [];
        for (var i = 0; i < list.length; i++) {
            var p = list[i];
            if (!p) continue;
            /* #255: a teammate's row with Multibox players: each player by its own nick and mass (review 7707671366:
             * also when the row's own nick is empty; a player without a nick is skipped below) */
            var slots = p._lmSlots && p._lmSlots.length ? p._lmSlots : [p], own = p.nick ? normNick(p.nick) : '';
            for (var j = 0; j < slots.length; j++) {
                if (!slots[j] || !slots[j]!.nick) continue;
                var k = normNick(slots[j]!.nick), m = slots[j]!.mass || 0, had = top5.get(k);
                if (had === undefined || m > had) top5.set(k, m);
            }
            /* #255 R16 / R42: the row's first player is unnamed (opcode 30 has no nick of his), so his mass is nobody's
             * known mass. The row's nick stays heard (as a row without players is) with an unknown mass, also when a
             * named player of the row or another row has that nick: the largest player of that nick is not known.
             * R43: so is a row marked _lmMassUnknown (an external row: its mass 1 only keeps it listed, as the HUD shows ?).
             * R45: and a Multibox owner's row that is not exact (_lmAggExact false: R44, his blocks lost, the row is his
             * record's player alone, who is not known to be the one with his nick); a named player keeps his own mass */
            if (own && (p._lmMassUnknown || p._lmAggExact === false || (slots[0] && !slots[0].nick))) unknown.push(own);
        }
        /* an unknown mass is 0: the proportional volume does not apply (the level, as for a player without mass) */
        for (var u = 0; u < unknown.length; u++) top5.set(unknown[u]!, 0);
        var settings = env.settings();
        lastTop5 = top5;
        lastMusic2 = !!(settings && settings.music2);
        return (lastCtx = {
            settings: settings,
            own: env.own() || ({} as LmVideoSkinOwn),
            mix: env.mixVol,
            top5: top5
        });
    }
    /** @param {HTMLVideoElement | null | undefined} v @param {number} vol */
    function setVolume(v: HTMLVideoElement | null | undefined, vol: number) {
        if (!v) return;
        if (v.volume !== vol) {
            try { v.volume = vol; } catch (e) { }
        }
    }
    /* the ramp's volume at now (timestamp based: a late frame or tick lands where the ramp is, no
     * catch-up); true while it runs on */
    /** @param {LmVideoSkinState} st @param {number} now @returns {boolean} */
    function stepRamp(st: LmVideoSkinState, now: number): boolean {
        var r = st.ramp, v = st.video;
        if (!r) return false;
        if (!v) { st.ramp = null; return false; }
        var k = (now - r.at) / RAMP, cur = +v.volume || 0;
        var next = k < 1 ? clamp01(r.from + (r.to - r.from) * (k > 0 ? k : 0)) : r.to;
        /* R244-07 / R244-08: a rise only another player's video on screen allowed goes no higher than the
         * players still on screen in the last completed frame give it (riseCap: a player who left, or a
         * louder one who left a quieter one on screen, adds nothing). Above that it ends: at that level
         * when the element is below it, where it is (no cut) when not; the tick decides from there (it
         * keeps that volume, or fades it) */
        if (r.vis && next > cur) {
            var cap = riseCap(st, r, now);
            if (next > cap) {
                st.ramp = null;
                if (cap > cur) setVolume(v, cap);
                return false;
            }
        }
        if (!(k < 1)) {
            st.ramp = null;
            setVolume(v, r.to);
            return false;
        }
        setVolume(v, next);
        return true;
    }
    function onFrame(seq: number) {
        if (seq !== frameSeq) return;
        frameId = null;
        var now = env.now(), more = false;
        urls.forEach(function (st) { if (stepRamp(st, now)) more = true; });
        if (more) requestFrame();
    }
    function requestFrame() {
        if (frameId != null || !env.frame) return;
        var seq = ++frameSeq;
        try { frameId = env.frame(function () { onFrame(seq); }); } catch (e) { frameId = null; }
    }
    function cancelFrame() {
        frameSeq++;
        if (frameId != null && env.cancelFrame) { try { env.cancelFrame(frameId); } catch (e) { } }
        frameId = null;
    }
    /* R244-07 / R244-08: how high a rise of this element may still go: the loudest level a nick that drew
     * it and was presented in the last completed frame (seenNow 2) gives it by the last decision's rule
     * (top 5 mass, proportional volume, music switch: nickVolume / extVolume), or our own sound's level of
     * that decision (r.own). Only while a rise runs (a few nicks per element) */
    /** @param {LmVideoSkinState} st @param {LmVideoSkinRamp} r @param {number} now @returns {number} */
    function riseCap(st: LmVideoSkinState, r: LmVideoSkinRamp, now: number): number {
        var cap = r.own || 0, c = lastCtx, url = r.url;
        if (!c || !url) return cap;
        var ctx = c, u = url;
        /** @param {number} _drawn @param {string} nick */
        var chkExt = function (_drawn: number, nick: string) {
            if (seenNow(st, nick, now) !== 2) return;
            var t = extVolume(nick, u, ctx, 2, 0);
            if (t !== null && t > cap) cap = t;
        };
        /** @param {number} _drawn @param {string} nick */
        var chkNick = function (_drawn: number, nick: string) {
            if (seenNow(st, nick, now) !== 2) return;
            var t = nickVolume(nick, u, ctx, 2, 0);
            if (t !== null && t > cap) cap = t;
        };
        st.ext.forEach(chkExt);
        st.nicks.forEach(chkNick);
        return cap;
    }
    /* the element goes to vol over RAMP ms from where it is now: a new target during a ramp starts
     * from the ramp's current volume (one ramp per element, never stacked). vis: the rise needs another
     * player's video on screen (riseCap), above own (our own sound's level, which needs none) */
    /** @param {LmVideoSkinState} st @param {number} vol @param {number} now @param {boolean} [vis] @param {number} [own] @param {string} [url] */
    function rampTo(st: LmVideoSkinState, vol: number, now: number, vis?: boolean, own?: number, url?: string) {
        var v = st.video;
        if (!v) return;
        stepRamp(st, now);
        var hidden = false;
        try { hidden = !!(env.hidden && env.hidden()); } catch (e) { }
        if (!env.frame || hidden) {
            st.ramp = null;
            setVolume(v, vol);
            return;
        }
        if (st.ramp ? st.ramp.to === vol : (+v.volume || 0) === vol) {
            if (st.ramp) { st.ramp.vis = !!vis; st.ramp.own = own || 0; st.ramp.url = url || ''; }
            return;
        }
        st.ramp = { from: +v.volume || 0, to: vol, at: now, vis: !!vis, own: own || 0, url: url || '' };
        requestFrame();
    }
    /* someone still shows this URL: an open slot of ours drew it lately, or a player whose draws
     * count (a closed unit's leftover cells are quiet) */
    /** @param {LmVideoSkinState} st @param {string} url @param {LmVideoSkinOwn} own @param {number} now @returns {boolean} */
    function shown(st: LmVideoSkinState, url: string, own: LmVideoSkinOwn, now: number): boolean {
        var list = own.slots || [], i, s;
        for (i = 0; i < list.length; i++) {
            s = list[i] ? (list[i] as { slot: number }).slot : 0;
            if (s >= 1 && s <= MAX_SLOT && slotUrl[s] === url && now - (slotAt[s] || 0) <= PAUSE_IDLE) return true;
        }
        var yes = false;
        /** @param {number} drawn */
        var fresh = function (drawn: number) { if (now - drawn <= PAUSE_IDLE) yes = true; };
        st.nicks.forEach(fresh);
        st.ext.forEach(fresh);
        return yes;
    }
    /* a slot of ours that drew a URL is no longer open (the unit was closed): that unit's share of
     * the sound goes. Its draws are forgotten, its leftover cells (removal animation) get no say for
     * PAUSE_IDLE, and its URL is closing (see tick). Once per tick; without the slot list nothing. */
    /** @param {LmVideoSkinOwn} own @param {number} now */
    function closedSlots(own: LmVideoSkinOwn, now: number) {
        var list = own.slots;
        if (!list) return;
        /** @type {boolean[]} */
        var open: boolean[] = [];
        for (var i = 0; i < list.length; i++) {
            var e = list[i];
            if (!e || !(e.slot >= 1 && e.slot <= MAX_SLOT)) continue;
            open[e.slot] = true;
            slotNick[e.slot] = e.nick || '';
        }
        for (var s = 2; s < slotUrl.length && s <= MAX_SLOT; s++) {
            var url = slotUrl[s];
            if (open[s] || !url) continue;
            var nick = slotNick[s] || '', st = urls.get(url);
            slotUrl[s] = '';
            slotAt[s] = 0;
            slotNick[s] = '';
            if (!st) continue;
            if (nick) {
                st.nicks.delete(nick);
                st.ext.delete(nick);
                if (st.seen) st.seen.delete(nick);
                if (st.seenF) st.seenF.delete(nick);
                (st.quiet || (st.quiet = new Map())).set(nick, now + PAUSE_IDLE);
            }
            st.closing = true;
        }
    }
    /** @param {LmVideoSkinState} st */
    function stopFrameClock(st: LmVideoSkinState) {
        var c = st.frameClock;
        if (!c) return;
        st.frameClock = null;
        c.epoch++;
        if (c.id !== null) {
            try { c.video.cancelVideoFrameCallback(c.id); } catch (e) { }
            c.id = null;
        }
        c.video.removeEventListener('seeking', c.reset);
        c.video.removeEventListener('emptied', c.reset);
        c.video.removeEventListener('seeked', c.resume);
        c.video.removeEventListener('loadeddata', c.resume);
    }
    /** Lazily observe decoded frames for the native renderer; not a new playback owner.
     * @param {string} url @param {HTMLVideoElement} v @returns {LmVideoFrameClock | null} */
    function frameClock(url: string, v: HTMLVideoElement): LmVideoFrameClock | null {
        var st = urls.get(url);
        if (!st || st.video !== v || typeof v.requestVideoFrameCallback !== 'function') return null;
        var source = v.currentSrc || v.src || '';
        var c = st.frameClock;
        if (c && (c.video !== v || c.source !== source)) {
            stopFrameClock(st);
            c = null;
        }
        if (c) return c.failed ? null : c;
        var owner = st;
        /** @type {LmVideoFrameClock} */
        var clock: LmVideoFrameClock = {
            source: source, video: v, id: null, epoch: 0, serial: 0,
            presented: false, failed: false, reset: reset, resume: schedule
        };
        owner.frameClock = clock;
        function current() {
            return urls.get(url) === owner && owner.video === v &&
                owner.frameClock === clock && clock.source === (v.currentSrc || v.src || '');
        }
        function schedule() {
            if (!current() || clock.failed || clock.id !== null || v.seeking) return;
            var epoch = clock.epoch;
            try {
                clock.id = v.requestVideoFrameCallback(function () {
                    if (!current() || clock.epoch !== epoch) return;
                    clock.id = null;
                    if (!v.seeking) {
                        clock.serial++;
                        clock.presented = true;
                    }
                    schedule();
                });
            } catch (e) { clock.failed = true; clock.id = null; }
        }
        function reset() {
            /* not current(): an emptied event can come after currentSrc changed */
            if (urls.get(url) !== owner || owner.frameClock !== clock) return;
            clock.epoch++;
            clock.serial++;
            clock.presented = false;
            if (clock.id !== null) {
                try { v.cancelVideoFrameCallback(clock.id); } catch (e) { }
                clock.id = null;
            }
        }
        v.addEventListener('seeking', reset);
        v.addEventListener('emptied', reset);
        v.addEventListener('seeked', schedule);
        v.addEventListener('loadeddata', schedule);
        schedule();
        return clock.failed ? null : clock;
    }
    /** @param {string} url @param {LmVideoSkinState} st */
    function release(url: string, st: LmVideoSkinState) {
        var v = st.video;
        st.play++;
        st.pending = false;
        if (v) {
            try { v.pause(); } catch (e) { }
            /* CAM-R11: a stream-owned element is no URL to unload (its owner ends the stream) */
            if (!st.stream) { try { v.removeAttribute('src'); v.load(); } catch (e) { } }
        }
        try { if (env.onFree) env.onFree(url, v, st.ready); } catch (e) { }
    }
    /** @param {string} url @param {LmVideoSkinState} st */
    function free(url: string, st: LmVideoSkinState) {
        stopFrameClock(st);
        urls.delete(url);
        /* #276 SKIN-R06: a slot's draw of this URL was the retired element's: a new element (Video skins on
         * again) gets the own sound only after the slot draws it again, not from that earlier draw */
        for (var s = 1; s < slotUrl.length; s++) if (slotUrl[s] === url) slotUrl[s] = '';
        release(url, st);
    }
    /* the element of a URL could not be made or registered: nothing stays, the next try waits */
    /** @param {string} url @param {LmVideoSkinState} st @param {number} now */
    function createFailed(url: string, st: LmVideoSkinState, now: number) {
        release(url, st);
        var had = createFails.get(url), n = had ? had.n + 1 : 1;
        createFails.delete(url);
        createFails.set(url, { n: n, at: now + backoff(n) });
        if (createFails.size > CREATE_FAILS_MAX) createFails.delete(createFails.keys().next().value as string);
    }
    /* a play() not settled in time, or a media error: the element's own state, checked once per tick */
    /** @param {LmVideoSkinState} st @param {number} now @param {number} idle */
    function checkMedia(st: LmVideoSkinState, now: number, idle: number) {
        var v = st.video;
        if (!v) return;
        if (st.pending && now >= st.playUntil) {
            /* the attempt is given up (its late settlement ignored) and retried after the backoff */
            st.play++;
            st.pending = false;
            st.fails++;
            st.retryAt = now + backoff(st.fails);
            try { v.pause(); } catch (e) { }
        }
        if (v.error) {
            if (!st.errorAt) {
                st.play++;
                st.pending = false;
                st.errors++;
                st.errorAt = now + backoff(st.errors);
            } else if (now >= st.errorAt && idle <= PAUSE_IDLE) {
                /* still drawn: load it again (load() clears element.error). CAM-R11: a stream-owned element is not
                 * loaded like a URL: its owner gives it its stream again (camera-skins.js wake) */
                st.errorAt = 0;
                if (!st.stream) { try { v.load(); } catch (e) { } }
            }
        } else st.errorAt = 0;
    }
    function stop() {
        if (timer != null) env.clearTimer(timer);
        timer = null;
        cancelFrame();
    }
    function tick() {
        var now = env.now();
        /** @type {LmVideoSkinCtx | null} */
        var ctx: LmVideoSkinCtx | null = null;
        if (urls.size) {
            try { ctx = context(); closedSlots(ctx.own, now); } catch (e) { ctx = null; }
        }
        urls.forEach(function (st, url) {
            var idle = now - st.lastDraw;
            /* a ramp whose frames did not come (a hidden tab) ends here, at its target */
            stepRamp(st, now);
            if (st.quiet) {
                st.quiet.forEach(function (until, nick) { if (now >= until) (st.quiet as Map<string, number>).delete(nick); });
                if (!st.quiet.size) st.quiet = null;
            }
            /* env.retired: a source gone for good goes now (its element, frame clock and, with the last entry, the sweeper) */
            if (env.retired && env.retired(url)) { free(url, st); return; }
            /* env.keep: the video skin of one of our players stays (only paused while not drawn) */
            if (idle > FREE_IDLE && !(env.keep && env.keep(url))) { free(url, st); return; }
            /* !paused, not "playing": a video stalled while buffering was never paused. One still heard
             * plays on only until its fade-out (below) reaches 0 (#244: it was cut at 3 s, mid-fade) */
            if (idle > PAUSE_IDLE && st.video && !st.video.paused && !st.ramp && !(st.video.volume > 0)) {
                try { st.video.pause(); } catch (e) { }
            }
            /* shows on screen older than the pause time say nothing any more */
            if (st.seen) {
                st.seen.forEach(function (at, nick) {
                    if (now - at > PAUSE_IDLE) {
                        (st.seen as Map<string, number>).delete(nick);
                        if (st.seenF) st.seenF.delete(nick);
                    }
                });
                if (!st.seen.size) { st.seen = null; st.seenF = null; }
            }
            checkMedia(st, now, idle);
            /* CAM-R11: a stream-owned element (a live camera skin) is muted video: no sound decision, no ramp; paused
             * once nothing drew it for PAUSE_IDLE (its volume says nothing), resumed by the next draw */
            if (st.stream) {
                st.ramp = null;
                st.closing = false;
                if (st.video && idle > PAUSE_IDLE && !st.video.paused) { try { st.video.pause(); } catch (e) { } }
                return;
            }
            if (!ctx) {
                try { ctx = context(); } catch (e) { return; }
            }
            var curCtx = (ctx as LmVideoSkinCtx);
            /* cur: the element's volume now (R244-08: not the target of a ramp still running, which a
             * player no longer on screen may not keep or fade from) */
            var cur = st.video ? +st.video.volume || 0 : 0;
            /** @type {Array<number | null>} */
            var targets: Array<number | null> = [];
            /* nicks that have not drawn this URL for 3 s (a changed skin, a player gone): no say of
             * their own any more, they only let the sound fade out, and are dropped once that fade
             * decides nothing */
            /** @type {string[]} */
            var staleNicks: string[] = [];
            /** @type {string[]} */
            var staleExt: string[] = [];
            /* the loudest target of our own sound (the own nick, the controlled player): a rise up to it
             * needs no screen (R244-07) */
            var ownBest = 0;
            st.nicks.forEach(function (drawn, nick) {
                var t = nickVolume(nick, url, curCtx, seenNow(st, nick, now), cur);
                if (now - drawn > PAUSE_IDLE) {
                    if (t === 0 || t === null) st.nicks.delete(nick);
                    else { t = FADE; staleNicks.push(nick); }
                }
                /* a player who left the top 5 has no say any more (own nick stays) */
                else if (t === 0 && nick != curCtx.own.nick && !curCtx.top5.has(normNick(nick))) st.nicks.delete(nick);
                if (t !== null && t > ownBest && nick == curCtx.own.nick) ownBest = t;
                targets.push(t);
            });
            st.ext.forEach(function (drawn, nick) {
                var t = extVolume(nick, url, curCtx, seenNow(st, nick, now), cur);
                if (now - drawn > PAUSE_IDLE) {
                    if (t === 0 || t === null) st.ext.delete(nick);
                    else { t = FADE; staleExt.push(nick); }
                }
                else if (t === 0 && !curCtx.top5.has(normNick(nick))) st.ext.delete(nick);
                targets.push(t);
            });
            /* the controlled player (own.slot) drew this URL last, lately (a URL it no longer draws,
             * the spawn skin after a profile change, is silent at the next tick) and it is its skin
             * now (own.skinURL: a slot reopened for another unit does not inherit the old one's).
             * #244: the player's own sound (MB-R05), not another player's: no screen rule, as before
             * (the camera follows the controlled player; an inactive unit of ours stays silent) */
            var cs = curCtx.own.slot;
            if (cs > 0 && slotUrl[cs] === url && now - slotAt[cs] <= PAUSE_IDLE && curCtx.own.skinURL === url) {
                var ownLv = clamp01(curCtx.mix(curCtx.settings.level));
                if (ownLv > ownBest) ownBest = ownLv;
                targets.push(ownLv);
            }
            var vol = decideVolume(cur, targets);
            rampTo(st, vol, now, vol > ownBest, ownBest, url);
            if ((staleNicks.length || staleExt.length) && (vol <= 0 || vol > fadeStep(cur))) {
                for (var i = 0; i < staleNicks.length; i++) st.nicks.delete(staleNicks[i] as string);
                for (var j = 0; j < staleExt.length; j++) st.ext.delete(staleExt[j] as string);
            }
            /* a closed unit's video: once its sound has faded out and nothing has drawn it for a
             * tick (its cells' removal animation is over), paused; freed as an idle one is, unless
             * one of our players is assigned it (env.keep: then only paused). Shown by another
             * player or unit: only the closed unit's share went, it plays on. */
            if (st.closing) {
                if (shown(st, url, curCtx.own, now)) st.closing = false;
                else if (idle >= TICK && !st.ramp && !(st.video && st.video.volume > 0)) {
                    st.closing = false;
                    if (env.keep && env.keep(url)) {
                        if (st.video && !st.video.paused) { try { st.video.pause(); } catch (e) { } }
                    } else free(url, st);
                }
            }
        });
        if (!urls.size) stop();
    }
    /** @param {LmVideoSkinState} st */
    function play(st: LmVideoSkinState) {
        var p: Promise<void> | null = null, v = st.video as HTMLVideoElement, token = ++st.play;
        st.pending = true;
        st.playUntil = env.now() + PLAY_DEADLINE;
        /* only the current attempt of this element settles (not one given up, nor a freed state's) */
        function live() { return st.play === token && st.video === v; }
        function ok() {
            if (!live()) return;
            st.pending = false;
            st.fails = 0;
            st.retryAt = 0;
            st.errors = 0;
        }
        function fail() {
            if (!live()) return;
            st.pending = false;
            /* the source failed (element.error is set before pending play() promises reject): no
             * autoplay refusal, the tick reloads it after its own backoff */
            if (v.error) return;
            st.fails++;
            st.retryAt = env.now() + backoff(st.fails);
        }
        try { p = v.play(); } catch (e) { fail(); return; }
        if (p && typeof p.then === 'function') p.then(ok, fail);
        else ok();
    }
    /* per drawn video cell, per frame: cheap unless the element must be created or resumed.
     * slot: whose cell (lmMultiboxRingPlayer: 1..MAX_SLOT one of our players, 0 nobody's of ours);
     * undefined (an old caller): unknown, the nick decides as before. #244: a draw prepares (makes,
     * resumes, keeps the element alive) and grants no sound to another player's video; only presented()
     * after the picture was really drawn on screen does */
    /** @param {string | null | undefined} url @param {string | null | undefined} [nick] @param {number} [slot] @returns {HTMLVideoElement | null} */
    function draw(url: string | null | undefined, nick?: string | null | undefined, slot?: number): HTMLVideoElement | null {
        if (!url) return null;
        // A lent camera element can outlive its eligible session until reconciliation.
        if (env.stream && env.stream(url) && env.retired && env.retired(url)) return null;
        var now = env.now(), st = urls.get(url);
        if (!st) {
            var failed = createFails.get(url);
            if ((failed && now < failed.at) || creating.has(url)) return null;
            /** @type {LmVideoSkinState} */
            var nst: LmVideoSkinState = {
                video: null, nicks: new Map(), ext: new Map(), lastDraw: now, pending: false, fails: 0, retryAt: 0,
                play: 0, playUntil: 0, errors: 0, errorAt: 0, ready: null, ramp: null, closing: false, quiet: null
            };
            /* a canplay before registration (or of a replaced state) changes nothing: retryAt starts at 0 */
            nst.ready = function () { if (urls.get(url as string) === nst) nst.retryAt = 0; };
            creating.add(url);
            try {
                nst.video = env.createVideo(url, nst.ready);
                if (!nst.video) throw new Error('no video element');
                /* CAM-R11: a stream-owned element stays muted (its owner made it so; nothing here unmutes it) */
                if (env.stream && env.stream(url)) { nst.stream = true; nst.video.muted = true; }
                if (timer == null) timer = env.startTimer(tick, TICK);
                urls.set(url, nst);
                createFails.delete(url);
            } catch (e) {
                createFailed(url, nst, now);
                return null;
            } finally {
                creating.delete(url);
            }
            st = nst;
        }
        st.lastDraw = now;
        if (((slot as number)) >= 1 && ((slot as number)) <= MAX_SLOT) { slotUrl[(slot as number)] = url; slotAt[(slot as number)] = now; }
        /* CAM-R11: a stream-owned element has no sound: no nick gets a say over it */
        else if (nick && !st.stream && !(st.quiet && (st.quiet.get(nick) || 0) > now)) {
            (slot === 0 ? st.ext : st.nicks).set(nick, now);
        }
        if (shouldTryPlay(st, now)) play(st);
        return st.video;
    }
    /* #244: the renderer drew this video's picture for another player's cell (nick, slot as in draw)
     * whose body is in the viewport: called only after the draw of that picture succeeded on the route
     * that shows it (gpu false: Canvas2D drawImage; true: a PixiJS batch that kept the cell with the
     * video's layer; never for a candidate, a failed or refused upload, an aborted batch or a draw that
     * threw). It counts only for a nick that drew it (draw first; a closed unit's quiet nick does not)
     * and an element with a picture now (not seeking, no error, data for the current frame, a width).
     * Our own players (slot 1..6) need none (MB-R05). R244-06: it is only a show of the frame being
     * drawn; frame() lets it count once the renderer really submitted that frame */
    /** @param {string | null | undefined} url @param {string | null | undefined} nick @param {number} [slot] @param {boolean} [gpu] */
    function presented(url: string | null | undefined, nick: string | null | undefined, slot?: number, gpu?: boolean) {
        if (!url || !nick || (((slot as number)) >= 1 && ((slot as number)) <= MAX_SLOT)) return;
        var st = urls.get(url), v = st ? st.video : null;
        if (!st || !v || !(slot === 0 ? st.ext : st.nicks).has(nick)) return;
        if (v.error || v.seeking || !(v.readyState >= 2) || !(v.videoWidth > 0)) return;
        var p = st.pend;
        if (!p) { p = st.pend = new Map(); pendSt.push(st); }
        p.set(nick, (p.get(nick) || 0) | (gpu ? 2 : 1));
    }
    /* #244 R244-04 / R244-06: the renderer frame is over, once per frame, after its outcome (the outer
     * render loop: drawRender._lmVidFrameDone). route 2: submitted by PixiJS (the stage with its batch and
     * its Canvas2D layers): all its shows count; 1: shown by Canvas2D alone (PixiJS off, or lost and the
     * frame prepared for Canvas): only its drawImage shows count, not a PixiJS batch's; 0: failed (not
     * submitted, a context loss, a slot upload or a scene that threw): none counts and no frame is
     * completed. Only a show of the last completed frame starts or raises a sound */
    /** @param {number} route */
    function frame(route: number) {
        var now = env.now(), mask = route >= 2 ? 3 : route === 1 ? 1 : 0;
        for (var i = 0; i < pendSt.length; i++) {
            var st = pendSt[i] as LmVideoSkinState, p = st.pend;
            st.pend = null;
            if (!p || !mask) continue;
            var seen = st.seen || (st.seen = new Map()), seenF = st.seenF || (st.seenF = new Map());
            p.forEach(function (bits, nick) {
                if (!(bits & mask)) return;
                seen.set(nick, now);
                seenF.set(nick, frameNo);
            });
        }
        pendSt.length = 0;
        if (mask) { doneNo = frameNo; doneAt = now; }
        failSince = !mask;
        frameNo++;
    }
    /* whether another player's video for nick could be heard now (its nick in the top 5 of the last
     * decision, the other-player music switch on): the renderer's confirmations favour these when full */
    /** @param {string | null | undefined} nick @returns {boolean} */
    function eligible(nick: string | null | undefined): boolean {
        return !!nick && lastMusic2 && !!lastTop5 && lastTop5.has(normNick(nick));
    }
    /* R244-09: how many nicks could be heard now (eligible: the players of the top 5 rows, #255 a teammate's row by
     * each of its players): the renderer keeps room for one confirmation of each beyond its shared 64 */
    function eligibleCount(): number {
        return lastMusic2 && lastTop5 ? lastTop5.size : 0;
    }
    /* R244-10: the element of url plays a stream its owner made (a live camera skin, CAM-R11): muted, never heard, so
     * the renderer spends no sound confirmation on it (its picture, frame clock and stream stay as they are) */
    function streamed(url: string | null | undefined): boolean {
        if (!url) return false;
        var st = urls.get(url);
        return st ? !!st.stream : !!(env.stream && env.stream(url));
    }
    /* #270 VIS-05: video skins may no longer show (Video skins off, No skins on, Custom skins off): every
     * video goes now (playback, sound and volume ramp end, its element unloads), not at the idle sweep. A
     * camera stream is its owner's (CAM-R11) and stays. The saved skin URLs stay; a draw makes it again. */
    function off() {
        urls.forEach(function (st, url) { if (!st.stream) { st.ramp = null; free(url, st); } });
        if (!urls.size) stop();
    }
    /* a click, key or touch may allow a play() the browser refused before */
    function kick() {
        urls.forEach(function (st) {
            if (st.fails) st.retryAt = 0;
        });
    }
    /* #253 ROOT-A14-10: a stream-owned element whose owner ended it (a camera skin's dropCam) leaves the registry now,
     * through the one release (its frame clock stopped, paused, unpublished by identity; a stream is never unloaded):
     * the owner no longer edits the registry's map. A URL whose source is not retired keeps its entry */
    /** @param {string} url @returns {boolean} */
    function retire(url: string): boolean {
        var st = urls.get(url);
        if (!st || !env.retired || !env.retired(url)) return false;
        free(url, st);
        /* DCE-25-A6-09: the last explicitly retired camera has no work
         * left for the shared sweeper; release it now, not at the next tick. */
        if (!urls.size) stop();
        return true;
    }
    return {
        retire: retire,
        draw: draw,
        presented: presented,
        frame: frame,
        eligible: eligible,
        eligibleCount: eligibleCount,
        streamed: streamed,
        tick: tick,
        kick: kick,
        off: off,
        frameClock: frameClock,
        /** @param {string} url @returns {LmVideoSkinState | undefined} */
        state: function (url: string): LmVideoSkinState | undefined { return urls.get(url); },
        size: function () { return urls.size; },
        running: function () { return timer != null; },
        isPlaying: isPlaying,
        backoff: backoff,
        fadeStep: fadeStep,
        decideVolume: decideVolume,
        FADE: FADE,
        RAMP: RAMP
    };
}

/* MB-R05: whose video skin sound is "own" (once per tick): the player you control
 * (window.multiboxPlayerEnabled: that unit's sent nick, as its cells show it, and its profile's
 * skin; P1's nick and skin otherwise, or when that unit or its profile is gone), and the nicks of
 * our other players (P1 while a unit is controlled, the other units), which stay silent. P1 used
 * to own it always: the controlled unit's video was silent or played as an "other". */
/* MB-R05: whose video skin sound is "own" (once per tick): the player you control
 * (window.multiboxPlayerEnabled: a valid unit of ours, lmMbUnitValid; slot as
 * lmMultiboxRingPlayer numbers it), its sent nick and the skin it draws (ownKey); P1
 * otherwise, or when that unit is gone. A controlled unit without a profile owns it too (no skin):
 * P1 is not controlled, its video no fallback. others / otherUrls: the nicks and skins of our
 * other players (P1 while a unit is controlled, the other open units; not a removed one), which
 * stay silent. P1 used to own it always: the controlled unit's video was silent or played as an
 * "other". */
/** @returns {LmVideoSkinOwn} */
function lmVideoSkinOwn(): LmVideoSkinOwn {
    /* MB-R05 (7.1): the key a player's video skin is drawn under now, as the renderer gets it
     * (cell-model.js: customSkinKey of its live own cell, a profile skin guard without a skin draws
     * none). Without a live cell: its profile's skin under the cache key (checkSkinURL, then
     * _lmSkinCacheKey, as _lmActiveSkinKeys), else fallback (no profiles yet: P1's skinURL). P1's
     * ogarcopythelb.skinURL is its spawn skin until it dies: a profile change mid-life (MB-R06) or a
     * profile without a skin left the old video sounding. A special skin set by its nick (the
     * dancer) is what the cell draws, so it still counts. Once per sound tick, nothing kept. */
    /** @param {LmCell[] | null | undefined} cells @param {LmPlayerProfile | null | undefined} prof @param {string | undefined} fallback @returns {string} */
    function ownKey(cells: LmCell[] | null | undefined, prof: LmPlayerProfile | null | undefined, fallback: string | undefined): string {
        var app = window.application, i, c, k;
        try {
            if (app && typeof app.customSkinKey === 'function') {
                for (i = 0; cells && i < cells.length; i++) {
                    c = cells[i];
                    if (!c || c.removed) continue;
                    if (c._lmProfileSkin && !c.skin) return '';
                    return app.customSkinKey(c.targetNick, c.color, c.skin, false, true, c._lmProfileSkin ? c._lmSrvSkin : null) || '';
                }
            }
            k = prof ? (prof.skinURL || '') : (fallback || '');
            if (k && app && typeof app.checkSkinURL === 'function') k = app.checkSkinURL(k) || '';
            if (k && app && typeof app._lmSkinCacheKey === 'function') k = app._lmSkinCacheKey(k);
            return k;
        } catch (e) { return ''; }
    }
    var lm = window.legendmod, pr = typeof profiles !== 'undefined' && profiles ? profiles : null;
    var idx = typeof lmMbProfileIdx === 'function' ? lmMbProfileIdx : null;
    var p1Key = ownKey(lm && lm.playerCells, pr && idx && lm ? pr[idx(lm)] : null, ogarcopythelb.skinURL);
    /** @type {LmVideoSkinOwn} */
    var me: LmVideoSkinOwn = { nick: ogarcopythelb.nick, skinURL: p1Key, unit: null, slot: 1, others: [], otherUrls: [], slots: [{ slot: 1, nick: ogarcopythelb.nick || '' }] };
    var u = +((window.multiboxPlayerEnabled as number)) || 0;
    var sp = u && typeof getActiveSpect === 'function' ? getActiveSpect(u) : null;
    if (sp && (sp.player !== true || sp._lmRemoved || (typeof lmMbUnitValid === 'function' && !lmMbUnitValid(sp)))) sp = null;
    if (sp) {
        var prof = pr && idx ? pr[idx(sp)] : null;
        if (me.nick) me.others.push(me.nick);
        if (p1Key) me.otherUrls.push(p1Key);
        me.nick = sp.nick != null ? sp.nick : (prof ? prof.nick : '');
        me.skinURL = ownKey(typeof sp.getOwnPlayerCells === 'function' ? sp.getOwnPlayerCells() : null, prof, '');
        me.unit = sp;
        me.slot = sp.slotId >= 2 ? sp.slotId : 2;
        me.slots.push({ slot: me.slot, nick: me.nick || '' });
    }
    var list = window.spects;
    if (list) {
        for (var i = 0; i < list.length; i++) {
            var s = list[i];
            /* units only (Full Map tiles and the in-game spectator are player false) */
            /* a unit no longer valid (a closed or replaced player) is not one of ours, as for the
             * controlled unit above (MB-R05 7.1) */
            if (!s || s === me.unit || s.player !== true || s._lmRemoved || (typeof lmMbUnitValid === 'function' && !lmMbUnitValid(s))) continue;
            if (s.nick) me.others.push(s.nick);
            me.slots.push({ slot: s.slotId >= 2 ? s.slotId : 2, nick: s.nick || '' });
            var k = ownKey(typeof s.getOwnPlayerCells === 'function' ? s.getOwnPlayerCells() : null, pr && idx ? pr[idx(s)] : null, '');
            if (k) me.otherUrls.push(k);
        }
    }
    return me;
}

/** @type {Record<string, HTMLVideoElement | undefined>} */
window.videoSkinPlayer = {};
/* the video skins tick (sound, pause, free); null while there is no video element */
/** @type {number | null} */
window.videoSkinSweeper = null;
var _lmVideoSkins = lmVideoSkinRegistry({
    now: function () { return Date.now(); },
    createVideo: function (url: string, onReady: () => void) {
        var v = window.videoSkinPlayer[url];
        if (v && v.tagName === 'VIDEO') {
            try { v.addEventListener('canplay', onReady); } catch (e) { }
            return v;
        }
        /* #245: a live camera skin's element comes from its stream (voice/camera-skins.js), never from a
         * source address; a key whose stream ended makes none (a failed creation, retried after its backoff) */
        var cam = window.LmCameraSkins;
        if (cam && cam.isKey(url)) {
            var cv = cam.element(url);
            if (!cv) return null;
            try { cv.addEventListener('canplay', onReady); } catch (e) { }
            window.videoSkinPlayer[url] = cv;
            return cv;
        }
        /* published only once made: handlers and crossOrigin before src; a half-made one is undone */
        var nv = document.createElement("video");
        try {
            nv.crossOrigin = 'anonymous';
            nv.volume = 0;
            nv.loop = true;
            nv.addEventListener('canplay', onReady);
            nv.src = url;
        } catch (e) {
            try { nv.removeEventListener('canplay', onReady); nv.removeAttribute('src'); nv.load(); } catch (e2) { }
            throw e;
        }
        console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " Video skins activated");
        window.videoSkinPlayer[url] = nv;
        return nv;
    },
    /* this element only: another one published under the URL since stays */
    onFree: function (url: string, v: HTMLVideoElement | null, onReady: (() => void) | null) {
        if (v && onReady) { try { v.removeEventListener('canplay', onReady); } catch (e) { } }
        if (window.videoSkinPlayer[url] === v) delete window.videoSkinPlayer[url];
    },
    keep: function (url: string) {
        /* #245: a camera skin stays while its stream lasts (only paused while not drawn) */
        var cam = window.LmCameraSkins;
        if (cam && cam.isKey(url) && cam.element(url)) return true;
        var app = window.application;
        return !!(app && app._lmActiveSkinKeys && app._lmActiveSkinKeys().indexOf(url) >= 0);
    },
    /* #245 CAM-R09: a camera skin whose stream ended (camera-skins.js dropCam) leaves the registry at the next tick */
    retired: function (url: string) {
        var cam = window.LmCameraSkins;
        return !!(cam && cam.isKey(url) && !cam.element(url));
    },
    /* #245 CAM-R11: a camera skin's element plays its stream (camera-skins.js owns it), not a URL */
    stream: function (url: string) {
        var cam = window.LmCameraSkins;
        return !!(cam && cam.isKey(url));
    },
    startTimer: function (fn: () => void, ms: number) {
        return (window.videoSkinSweeper = setInterval(fn, ms));
    },
    clearTimer: function (id: number) { clearInterval(id); window.videoSkinSweeper = null; },
    top5: function () { return application.top5; },
    own: lmVideoSkinOwn,
    settings: function () {
        return {
            music2: defaultmapsettings.videoSkinsMusic2 == true,
            proportional: !!defaultmapsettings.videoOthersSkinSoundLevelproportion,
            level: defaultmapsettings.videoSkinSoundLevel
        };
    },
    mixVol: function (v: number) { return _lmVideoVol(v); },
    /* only while a volume ramp runs (RAMP ms after a decision): one request at a time */
    frame: function (fn: () => void) { return window.requestAnimationFrame(fn); },
    cancelFrame: function (id: number) { window.cancelAnimationFrame(id); },
    hidden: function () { return typeof document !== 'undefined' && !!document.hidden; }
});
['pointerdown', 'keydown', 'touchstart'].forEach(function (type) {
    try { window.addEventListener(type, function () { _lmVideoSkins.kick(); }, { capture: true, passive: true }); } catch (e) { }
});
/* #270 VIS-05: a setting that hides video skins, applied (app-menu.js setSettings: settingApplied) */
if (window._lmHooks) window._lmHooks.on('settingApplied', function (d) {
    if (d.same) return;
    if ((d.key === 'videoSkins' || d.key === 'customSkins') ? !d.value : (d.key === 'noSkins' && !!d.value)) _lmVideoSkins.off();
});

/* a: the video URL, b: the cell's nick, slot (optional): whose cell, lmMultiboxRingPlayer (1..6 one
 * of our players, 0 another player's); without it (an old caller) the nick decides. It prepares the
 * video (#244: no sound from another player's video by itself, see checkVideosShown) */
/** @param {string} a @param {string} b @param {number} [slot] @returns {boolean} */
function checkVideos(a: string, b: string, slot?: number): boolean {
    _lmVideoSkins.draw(a, b, slot);
    return true;
}
/* #244: after checkVideos, the renderer drew the picture of video a for the cell of nick b (slot as
 * there) and its body is in the viewport (drawRender._lmCellOnScreen): what lets another player's
 * video be heard (lmVideoSkinRegistry presented). Callers: Cell paint after its drawImage, and
 * drawRender._lmVidShownFlush for the cells a PixiJS batch drew with the video's layer (gpu true). It
 * counts once that frame was submitted (drawRender._lmVidFrameDone, R244-06) */
/** @param {string} a @param {string} b @param {number} [slot] @param {boolean} [gpu] */
function checkVideosShown(a: string, b: string, slot?: number, gpu?: boolean): void {
    _lmVideoSkins.presented(a, b, slot, gpu);
}
/* #253 ROOT-A14-10: the element of a stream another owner made and keeps (a live camera skin, camera-skins.js makeCam
 * / dropCam). This file is the one writer of window.videoSkinPlayer: lend publishes the element under its key (the
 * stream owner keeps its stream, track and frame callback; the registry draws it, createVideo adopts it), retire takes
 * it back when its stream ended for good: the registry's entry is freed now through the one release (frame clock
 * stopped, paused, never unloaded) and the element unpublished by identity (another one published since stays) */
/** @param {string} url @param {HTMLVideoElement} v */
window.lmVideoSkinLend = function (url: string, v: HTMLVideoElement): void {
    if (url && v) window.videoSkinPlayer[url] = v;
};
/** @param {string} url @param {HTMLVideoElement | null} [v] @returns {boolean} */
window.lmVideoSkinRetire = function (url: string, v?: HTMLVideoElement | null): boolean {
    var freed = _lmVideoSkins.retire(url);
    if (v && window.videoSkinPlayer[url] === v) delete window.videoSkinPlayer[url];
    return freed;
};

/* Settings > Sounds: a volume setting is a number 0..1; anything else counts as 1 (unchanged). The one
 * owner of this normalization: the notification mixer's vol (modules/notifications.js) is this function */
/** @param {unknown} v @returns {number} */
function _lmVol01(v: unknown): number {
    var n = typeof v === 'number' ? v : (typeof v === 'string' && v !== '' ? Number(v) : NaN);
    if (!Number.isFinite(n)) return 1;
    return n < 0 ? 0 : n > 1 ? 1 : n;
}
/* the volume of one of the mod's sounds: its own volume (volChat, volCommands, volGameplay; none for
 * other sounds, e.g. scripts' application.playSound) times the master volume; all 1 = unchanged */
/** @param {string} key @returns {number} */
function lmSoundVolume(key: string): number {
    var s = ((window.defaultmapsettings || {}) as unknown as Record<string, unknown>);
    return _lmVol01(key ? s[key] : 1) * _lmVol01(s['volMaster']);
}
/* video skin volume: their own "Video skin sound level" (Settings > Skins) times the master volume,
 * through the sound mixer (ogario/modules/notifications.js) when it is loaded: lowered for a moment
 * by a chat sound when "audioDucking" is on (off by default) */
/** @param {number} v @returns {number} */
function _lmVideoVol(v: number): number {
    var m = window.LMNotifications;
    if (m && typeof m.videoVolume === 'function') return m.videoVolume(v);
    var b = Number(v);
    if (!Number.isFinite(b)) b = 0;
    var r = b * _lmVol01((window.defaultmapsettings || {}).volMaster);
    return r < 0 ? 0 : r > 1 ? 1 : r;
}

/** @param {string} b @param {unknown} [a] @returns {boolean} */
function checkIfPlayerIsInView(b: string, a?: unknown): boolean {
    for (var i = 0; i < legendmod.cells.length; i++) {
        if (b != "" && legendmod.cells[i].targetNick == b && !legendmod.cells[i].isPlayerCell && (!a || (a && legendmod.cells[i].spectator))) {
            return true
        }
    }
    return false
}

/** @param {Video} o */
function checkVideos3(o: Video) {
    /* compare with the address the skin is saved and played with: a link typed without https://
     * never equalled the video's src, so the warning was skipped */
    var own = String($("#skin").val() || '');
    try { own = new URL(application.checkSkinURL(own)).href; } catch (e) { }
    /* the skin preview and the profile box both check the same video: warn once per skin link */
    var state = (checkVideos3 as typeof checkVideos3 & { _warned?: string | null });
    if (state._warned !== own) state._warned = null;
    var vo = (o as unknown as HTMLVideoElement);
    if (vo.readyState > 0 && vo.src === own && state._warned !== own) {

        const minutes = parseInt(((vo.duration / 60) as unknown as string), 10);
        if (vo.videoWidth > 1080 || minutes > 4) {
            state._warned = own;
            toastr.error("<b>[" + Premadeletter123 + "]:</b> " + lmT('game1.video.tooLong'));

            //toastr.warning("<b>[" + Premadeletter123 + "]:</b> " + Premadeletter124);
        }

    }
}



/* P1's death: a second later, the videos of then that nothing draws any more are paused. #146 LM-COMB-MEDIA-01:
 * only the elements there at the death, and not one drawn since (DRAWN_MS: a surviving Multibox unit, another
 * player or a quick respawn with the same video): the old callback paused every video of that moment, a new
 * life's and a living unit's too. The registry tick pauses and frees the rest as they go idle. */
function pauseVideos() {
    var DRAWN_MS = 250;
    /** @type {Array<[string, HTMLVideoElement]>} */
    var atDeath: Array<[string, HTMLVideoElement]> = [];
    Object.getOwnPropertyNames(window.videoSkinPlayer).forEach(function (url) {
        var v = window.videoSkinPlayer[url];
        if (v) atDeath.push([url, v]);
    });
    setTimeout(function () {
        var now = Date.now();
        atDeath.forEach(function (e) {
            var url = e[0], v = e[1];
            /* !paused: "playing" was false for a video still buffering, which then went on */
            if (window.videoSkinPlayer[url] !== v || v.paused) return;
            var st = _lmVideoSkins.state(url);
            if (st && st.video === v && now - st.lastDraw < DRAWN_MS) return;
            v.pause();
        });
    }, 1000);
}

window._lmCore_video_skins = true;
