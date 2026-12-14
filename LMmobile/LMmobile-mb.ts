// @ts-check
/**
 * LM Mobile multibox: the compact adaptive switcher (the Multibox button: tap = next player, hold =
 * the direct selector, slide and lift to choose) and the drawer's manage button.
 *
 * LMmobile.js loads this file through window._lmLoader.load('mobileMb', ...) and installs it with
 * window.LMMobileMb.install(host). The host (LmMobileMbHost) is the phone script's slot model,
 * viewport helpers and state; the returned LmMobileMbApi is all LMmobile.js calls. Until this file
 * is there (or when it failed to load) LMmobile.js uses a stand-in that does nothing: every other
 * control keeps working, only the Multibox button is missing.
 */
(function () {
    'use strict';
    if (window.LMMobileMb) return;
    window.LMMobileMb = { install: install };

    function install(host: LmMobileMbHost): LmMobileMbApi {
        var T = host.T, mk = host.mk, tById = host.tById;
        /* #240: every slot there can be (as many as profiles, at most LM_MB_MAX_PLAYERS); the selector's chips are made as needed */
        var MB_MAX = typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6;
        var mbRegistry = host.registry, mbPlayerNo = host.playerNo, mbPlayer = host.player;
        var mbSession = host.session, mbSameSession = host.sameSession;
        var mbSnapshot = host.snapshot, mbSnapshotValid = host.snapshotValid, mbEditorOpen = host.editorOpen;
        var mbVisibleRect = host.visibleRect, mbViewport = host.viewport;
        var isMenuVisible = host.menuVisible, replayBarShown = host.replayBarShown;
        var bMb: HTMLButtonElement | null = null;
        var bMbManage: HTMLButtonElement | null = null;
        var mbFace: HTMLSpanElement | null = null;
        var mbPanel: HTMLDivElement | null = null;
        var mbChips: (HTMLButtonElement & { _mbSig?: string })[] = []; /* mbPanel's chips, in order (six, more for more players: mbAddChips) */
        var mbGesture: LmMbGesture | null = null;
        var mbChipTap: LmMbChipTap | null = null;
        var mbPanelSession: LmMbSession | null = null;
        var mbOpen = false;
        var mbHoldT: number | null = null;
        var mbToken = 0;
        var mbHits: DOMRect[] = [];
        var mbChoices: LmMbSlotSnap[] = [];
        var mbPick = -1;
        var mbSig = '';
        var mbLayoutSig = '';
        var mbAnchorRect: { left: number, top: number, right: number, bottom: number } | null = null;
        var mbPanelRect: { left: number, top: number, right: number, bottom: number } | null = null;
        var mbOpenSoft: { left: number, top: number, right: number, bottom: number }[] = [];
        var mbListen = false;
        var mbOutsideOn = false;
        var MB_HOLD = 300;
        var MB_SLOP2 = 100; /* 10 CSS px radius */

        /** @returns {number} attached players only (excludes unattached registry reservations) */
        function mbAttachedCount(): number {
            var r = mbRegistry();
            if (r) {
                var n = 0;
                for (var s = 1; s <= MB_MAX; s++) if (mbPlayer(s)) n++;
                return n;
            }
            var lm = window.legendmod;
            if (!lm || !lm.multiBoxPlayerExists) return lm ? 1 : 0;
            var list = window.spects, c = 1;
            for (var i = 0; list && i < list.length; i++) if (list[i] && list[i].player === true && !list[i]._lmRemoved) c++;
            return c;
        }
        /** @returns {number} */
        function mbPendingSlot(): number {
            var p = typeof window.lmMbPendingUnit === 'function' ? window.lmMbPendingUnit() : null;
            return p && p.slotId >= 2 && mbPlayer(p.slotId) === p ? p.slotId : 0;
        }
        function mbConnectingSlot(): number {
            for (let slot = 2; slot <= MB_MAX; slot++) {
                const player = mbPlayer(slot);
                if (player && mbStatus(player) === 'connecting') return slot;
            }
            return 0;
        }
        /** @param {number} s @returns {string} */
        function mbColour(s: number): string {
            var c = typeof window.lmMbSlotColor === 'function' ? window.lmMbSlotColor(s) : '';
            return c || (s === 1 ? '#01d9cc' : '#ffa500');
        }
        /** @param {LmConnection | LmMbUnit} p @returns {'alive' | 'dead' | 'connecting' | 'offline'} */
        function mbStatus(p: LmConnection | LmMbUnit): 'alive' | 'dead' | 'connecting' | 'offline' {
            return typeof window.lmMbStatus === 'function' ? window.lmMbStatus(p, true) : 'offline';
        }
        function mbPractising() {
            return !!(window.LMPractice && window.LMPractice.on);
        }
        /** @param {unknown} v @returns {boolean} */
        function mbZeroOpacity(v: unknown): boolean {
            return v !== undefined && v !== null && String(v).trim() !== '' && Number(v) === 0;
        }
        /** @param {HTMLElement | null} el @param {boolean} [ignorePointer] @returns {boolean} */
        function mbElVisible(el: HTMLElement | null, ignorePointer?: boolean): boolean {
            if (!el || el.hidden || (el.style && (el.style.visibility === 'hidden' || el.style.display === 'none' ||
                mbZeroOpacity(el.style.opacity) || (!ignorePointer && el.style.pointerEvents === 'none')))) return false;
            if (el.getClientRects && el.getClientRects().length === 0) return false;
            if (typeof getComputedStyle === 'function') {
                try {
                    var cs = getComputedStyle(el);
                    if (cs && (cs.display === 'none' || cs.visibility === 'hidden' ||
                        mbZeroOpacity(cs.opacity) || (!ignorePointer && cs.pointerEvents === 'none'))) return false;
                } catch (e) { }
            }
            return true;
        }
        function mbTriggerVisible() {
            if (!mbElVisible(bMb)) return false;
            var pel = bMb ? bMb.parentElement : null;
            while (pel && pel !== document.body && pel !== document.documentElement) {
                if (pel.hidden || (pel.style && (pel.style.display === 'none' || pel.style.visibility === 'hidden' ||
                    mbZeroOpacity(pel.style.opacity)))) return false;
                if (pel.classList && pel.classList.contains('lm-ed-slot') && !mbElVisible(pel, true)) return false;
                pel = pel.parentElement;
            }
            return true;
        }
        /** @returns {LmMbSlotSnap[]} */
        function mbCaptureRoster(): LmMbSlotSnap[] {
            var out: LmMbSlotSnap[] = [];
            for (var s = 1; s <= MB_MAX; s++) {
                var k = mbSnapshot(s);
                if (k) out.push(k);
            }
            return out;
        }
        /** @param {LmMbSlotSnap[] | null | undefined} snap @returns {boolean} */
        function mbRosterMatches(snap: LmMbSlotSnap[] | null | undefined): boolean {
            if (!snap) return true;
            var cur = mbCaptureRoster();
            if (cur.length !== snap.length) return false;
            for (var i = 0; i < snap.length; i++) {
                var a = snap[i], b = cur[i];
                if (!b || a.slot !== b.slot || a.p !== b.p || a.epoch !== b.epoch || a.gen !== b.gen) return false;
            }
            return true;
        }
        /** @param {{ left: number, top: number, right: number, bottom: number } | null | undefined} a @param {{ left: number, top: number, right: number, bottom: number } | null | undefined} b @param {number} [tol] @returns {boolean} */
        function mbSameRect(a: { left: number, top: number, right: number, bottom: number } | null | undefined, b: { left: number, top: number, right: number, bottom: number } | null | undefined, tol?: number): boolean {
            if (!a || !b) return false;
            var e = tol || 2;
            return Math.abs(a.left - b.left) <= e && Math.abs(a.top - b.top) <= e &&
                Math.abs(a.right - b.right) <= e && Math.abs(a.bottom - b.bottom) <= e;
        }
        function mbPickerGeometryValid() {
            if (!mbOpen || !bMb || !mbPanel || mbPanel.hidden || !mbCanInteract()) return false;
            if (!mbAnchorRect || !mbPanelRect) return false;
            if (!mbSameRect(bMb.getBoundingClientRect(), mbAnchorRect, 2)) return false;
            var pr = mbPanel.getBoundingClientRect ? mbPanel.getBoundingClientRect() : mbPanelRect;
            if (!pr || !mbSameRect(pr, mbPanelRect, 2)) return false;
            var v = mbViewport({ x: (mbAnchorRect.left + mbAnchorRect.right) / 2, y: (mbAnchorRect.top + mbAnchorRect.bottom) / 2 });
            if (!mbFits(pr, { left: v.left - 2, top: v.top - 2, right: v.right + 2, bottom: v.bottom + 2 })) return false;
            var H = window._lmMobileHost;
            var obs = mbCollectObstacles(H ? H.controls() : null, true);
            for (var i = 0; i < obs.length; i++) {
                var r = obs[i];
                if (r.hard) {
                    if (mbOverlaps(pr, r, 2)) return false;
                } else if (mbOverlaps(pr, r, 0)) {
                    var allowed = false;
                    for (var j = 0; j < mbOpenSoft.length; j++) {
                        if (mbSameRect(mbOpenSoft[j], r, 2)) { allowed = true; break; }
                    }
                    if (!allowed) return false;
                }
            }
            return true;
        }
        function mbCanInteract(): boolean {
            return mbGameplayContext() && mbTriggerVisible();
        }
        function mbGameplayContext(): boolean {
            return !!window.application &&
                !document.hidden && !isMenuVisible() && !host.chatOn() && !mbEditorOpen() &&
                !replayBarShown() && !window._lmEvReplayOn && !mbPractising();
        }
        function mbInstant(): boolean {
            var n = mbAttachedCount();
            var mode = host.prefs().mbMode;
            return n < 2 || mode === 'instant' || (mode === 'auto' && n <= 2);
        }
        function mbNextPlayer() {
            if (!mbCanInteract()) return;
            var app = window.application;
            if (!app) return;
            if (mbAttachedCount() < 2) {
                if (typeof app.mbEnable === 'function') app.mbEnable();
                else if (typeof app.multiboxswap === 'function') app.multiboxswap();
            } else {
                if (typeof app.mbSelectAdjacent === 'function') app.mbSelectAdjacent(1);
                else if (typeof app.multiboxswap === 'function') app.multiboxswap();
            }
            syncMbIndicator();
        }
        /** @param {LmMbSlotSnap | null} k @param {LmMbSession | null} session */
        function mbSelect(k: LmMbSlotSnap | null, session: LmMbSession | null) {
            if (!k || !(k.slot >= 1 && k.slot <= MB_MAX) || !mbCanInteract() || !mbSameSession(session) ||
                !mbSnapshotValid(k) || mbStatus(k.p) === 'offline') return;
            var app = window.application;
            if (app && typeof app.mbSelectPlayer === 'function') app.mbSelectPlayer(k.slot);
            syncMbIndicator();
        }
        function mbStopTimer() {
            if (mbHoldT !== null) { clearTimeout(mbHoldT); mbHoldT = null; }
        }
        function mbCloseSelector() {
            mbOpen = false;
            mbToken++;
            mbChipTap = null;
            mbPanelSession = null;
            mbAnchorRect = null;
            mbPanelRect = null;
            mbOpenSoft.length = 0;
            mbHits.length = 0;
            mbChoices.length = 0;
            mbPick = -1;
            if (mbPanel) {
                mbPanel.hidden = true;
                for (var i = 0; i < mbPanel.children.length; i++) mbPanel.children[i].classList.remove('pick');
            }
            if (bMb) bMb.setAttribute('aria-expanded', 'false');
            if (mbOutsideOn) {
                document.removeEventListener('touchstart', mbOutside, true);
                mbOutsideOn = false;
            }
        }
        function mbCancel() {
            mbStopTimer();
            mbGesture = null;
            if (bMb) bMb.classList.remove('p');
            mbCloseSelector();
        }
        /** @param {Event} e */
        function mbConsume(e: Event) {
            if (e.cancelable) e.preventDefault();
            e.stopPropagation();
        }
        /** @param {TouchEvent} e */
        function mbOutside(e: TouchEvent) {
            if (!mbOpen || !mbPanel || !bMb) return;
            var target = host.asType(e.target, window.Node);
            if (!mbPanel.contains(target) && !bMb.contains(target)) mbCancel();
        }
        /** @param {TouchEvent} e */
        function mbOnStart(e: TouchEvent) {
            mbConsume(e);
            if (!mbCanInteract() || mbGesture || !bMb || e.changedTouches.length !== 1) return;
            var dr = host.drawer();
            if (dr && bMb.parentNode === dr) host.holdLeftRow();
            if (mbOpen) { mbCancel(); return; }
            var t = e.changedTouches[0];
            var tok = ++mbToken;
            /* Swiping is opt-in. With multiple attached slots, delay the tap until
             * release so a swipe cannot first commit a different slot. */
            var swipe = !!host.prefs().mbSwipe && !!mbRegistry() && mbAttachedCount() >= 2 &&
                !!window.application && typeof window.application.mbSelectAdjacent === 'function';
            var instant = !swipe && mbInstant();
            /** @type {LmMbGesture} */
            var g: LmMbGesture = {
                id: t.identifier,
                x: t.clientX,
                y: t.clientY,
                token: tok,
                session: mbSession(),
                instant: instant,
                expanded: false,
                cancelled: false,
                committed: false,
                started: typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now(),
                eventAt: typeof e.timeStamp === 'number' && isFinite(e.timeStamp) && e.timeStamp > 0 ? e.timeStamp : -1,
                roster: instant || !mbRegistry() ? null : mbCaptureRoster(),
                swipe: swipe, swipeMoved: false, focus: mbPlayerNo()
            };
            mbGesture = g;
            bMb.classList.add('p');
            if (g.instant) {
                g.committed = true;
                mbNextPlayer();
                return;
            }
            mbHoldT = setTimeout(function () {
                mbHoldT = null;
                if (mbGesture !== g || g.token !== mbToken || g.cancelled || g.committed ||
                    !mbSameSession(g.session) || !mbCanInteract() || !mbRosterMatches(g.roster)) return;
                g.expanded = mbOpenSelector(g.session);
                if (!g.expanded) g.cancelled = true;
            }, MB_HOLD);
        }
        /** @param {TouchEvent} e */
        function mbOnMove(e: TouchEvent) {
            var g = mbGesture, t = g ? tById(e.changedTouches, g.id) : null;
            if (!g || !t) return;
            mbConsume(e);
            if (g.instant || g.cancelled) return;
            if (g.expanded) { mbSetPick(t.clientX, t.clientY); return; }
            var dx = t.clientX - g.x, dy = t.clientY - g.y;
            if (dx * dx + dy * dy > MB_SLOP2) {
                mbStopTimer();
                if (g.swipe && Math.abs(dy) <= Math.abs(dx)) g.swipeMoved = true;
                else g.cancelled = true;
                if (bMb) bMb.classList.remove('p');
            }
        }
        /** @param {TouchEvent} e */
        function mbOnEnd(e: TouchEvent) {
            var g = mbGesture, t = g ? tById(e.changedTouches, g.id) : null;
            if (!g || !t) return;
            mbConsume(e);
            mbStopTimer();
            mbGesture = null;
            if (bMb) bMb.classList.remove('p');
            if (g.cancelled || !mbSameSession(g.session) || !mbCanInteract()) { mbCloseSelector(); return; }
            if (g.committed) return;
            if (g.expanded) {
                if (!mbPickerGeometryValid() || !mbRosterMatches(g.roster)) { mbCloseSelector(); return; }
                var index = mbHitForCommit(t.clientX, t.clientY);
                if (index === -2) { mbCloseSelector(); return; }
                var k = index >= 0 ? mbChoices[index] : null;
                if (k && mbStatus(k.p) !== 'offline') {
                    mbCloseSelector();
                    mbSelect(k, g.session);
                } else if (k) {
                    mbCloseSelector();
                } else if (!bMb || (!mbInside(bMb.getBoundingClientRect(), t.clientX, t.clientY) &&
                    (t.clientX - g.x) * (t.clientX - g.x) + (t.clientY - g.y) * (t.clientY - g.y) > MB_SLOP2)) {
                    mbCloseSelector();
                } else {
                    mbSetPick(-1e6, -1e6);
                }
                return;
            }
            if (!mbRosterMatches(g.roster)) { mbCloseSelector(); return; }
            var dx = t.clientX - g.x, dy = t.clientY - g.y;
            var dt = e && typeof e.timeStamp === 'number' ? e.timeStamp - g.eventAt : NaN;
            var heldFor = g.eventAt >= 0 && isFinite(dt) && dt >= 0
                ? dt
                : ((typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now()) - g.started);
            if (g.swipeMoved || dx * dx + dy * dy > MB_SLOP2) {
                if (g.swipe && host.prefs().mbSwipe && g.focus === mbPlayerNo() && heldFor < MB_HOLD &&
                    Math.abs(dx) >= 40 && Math.abs(dx) >= Math.abs(dy) * 1.5) {
                    var app = window.application;
                    if (app && typeof app.mbSelectAdjacent === 'function') {
                        app.mbSelectAdjacent(dx < 0 ? 1 : -1);
                        syncMbIndicator();
                    }
                }
                return;
            }
            if (heldFor >= MB_HOLD) {
                mbOpenSelector(g.session);
                return;
            }
            mbNextPlayer();
        }
        /** @param {TouchEvent} e */
        function mbOnCancel(e: TouchEvent) {
            if (mbGesture && tById(e.changedTouches, mbGesture.id)) mbCancel();
        }
        /** @param {{ left: number, right: number, top: number, bottom: number }} r @param {number} x @param {number} y */
        function mbInside(r: { left: number, right: number, top: number, bottom: number }, x: number, y: number) {
            return x >= r.left && x < r.right && y >= r.top && y < r.bottom;
        }
        /** @param {number} x @param {number} y @returns {number} */
        function mbHit(x: number, y: number): number {
            for (var i = 0; i < mbHits.length; i++) if (mbInside(mbHits[i], x, y)) return i;
            return -1;
        }
        /** @param {number} x @param {number} y @returns {number}
         * -2 means chip layout changed since opening: cancel rather than reinterpreting stale coordinates. */
        function mbHitForCommit(x: number, y: number): number {
            if (!mbOpen || !mbPanel || mbChoices.length !== mbHits.length) return -2;
            for (var i = 0; i < mbHits.length; i++) {
                var old = mbHits[i], el = mbChips[i];
                if (!el || el.hidden || typeof el.getBoundingClientRect !== 'function') return -2;
                var r = el.getBoundingClientRect();
                if (Math.abs(r.left - old.left) > 0.5 || Math.abs(r.right - old.right) > 0.5 ||
                    Math.abs(r.top - old.top) > 0.5 || Math.abs(r.bottom - old.bottom) > 0.5) return -2;
            }
            return mbHit(x, y);
        }
        /** @param {number} x @param {number} y */
        function mbSetPick(x: number, y: number) {
            var n = mbHit(x, y);
            if (n >= 0 && (!mbChoices[n] || mbStatus(mbChoices[n].p) === 'offline')) n = -1;
            if (n === mbPick || !mbPanel) return;
            var kids = mbPanel.children;
            if (mbPick >= 0 && kids[mbPick]) kids[mbPick].classList.remove('pick');
            mbPick = n;
            if (n >= 0 && kids[n]) kids[n].classList.add('pick');
        }
        /** @param {number} x @param {number} y @param {number} w @param {number} h */
        function mbRectAt(x: number, y: number, w: number, h: number) {
            return { left: x, top: y, right: x + w, bottom: y + h };
        }
        /** @param {{ left: number, top: number, right: number, bottom: number }} a @param {{ left: number, top: number, right: number, bottom: number }} v */
        function mbFits(a: { left: number, top: number, right: number, bottom: number }, v: { left: number, top: number, right: number, bottom: number }) {
            return a.left >= v.left && a.top >= v.top && a.right <= v.right && a.bottom <= v.bottom;
        }
        /** @param {{ left: number, top: number, right: number, bottom: number }} a @param {{ left: number, top: number, right: number, bottom: number }} b @param {number} gap */
        function mbOverlaps(a: { left: number, top: number, right: number, bottom: number }, b: { left: number, top: number, right: number, bottom: number }, gap: number) {
            return a.left < b.right + gap && a.right + gap > b.left && a.top < b.bottom + gap && a.bottom + gap > b.top;
        }
        /** @returns {string} */
        function mbOpacity(): string {
            return String(host.prefs().btnOpacity);
        }
        /** @returns {number} visible circle diameter inside fixed >=48px hitbox */
        function mbFaceSize(): number {
            return Math.max(24, Math.min(48, Math.round(32 * (host.prefs().btnScale || 1))));
        }
        function mbMakePanel() {
            if (mbPanel) return;
            var p = mk('div');
            p.id = 'lm-mb-mobile-picker';
            p.hidden = true;
            p.setAttribute('role', 'group');
            p.setAttribute('aria-label', T('misc.mobile.mbSelectTitle'));
            p.setAttribute('data-i18n-aria-label', 'misc.mobile.mbSelectTitle');
            document.body.appendChild(p);
            mbPanel = p;
            p.addEventListener('keydown', function (e) {
                if (e.key === 'Escape' && mbOpen) {
                    mbConsume(e);
                    mbCancel();
                    if (bMb && typeof bMb.focus === 'function') bMb.focus();
                }
            });
            mbAddChips(6);
        }
        /* the panel's chips up to want (six at first; #240: one more per player beyond them, kept once made) */
        /** @param {number} want */
        function mbAddChips(want: number) {
            var p = mbPanel;
            if (!p) return;
            for (var i = mbChips.length; i < want && i < MB_MAX; i++) {
                var el: HTMLButtonElement & { _mbSig?: string } = mk('button');
                el.type = 'button';
                el.className = 'lm-mb-mobile-chip';
                el.hidden = true;
                mbChips.push(el);
                el.addEventListener('touchstart', function (e) {
                    mbConsume(e);
                    if (!mbOpen || mbGesture || mbChipTap || e.changedTouches.length !== 1) return;
                    var t = e.changedTouches[0];
                    mbChipTap = { id: t.identifier, x: t.clientX, y: t.clientY, session: mbPanelSession || mbSession() };
                    mbSetPick(t.clientX, t.clientY);
                }, { passive: false });
                el.addEventListener('touchmove', function (e) {
                    var t = mbChipTap ? tById(e.changedTouches, mbChipTap.id) : null;
                    if (!t) return;
                    mbConsume(e);
                    mbSetPick(t.clientX, t.clientY);
                }, { passive: false });
                el.addEventListener('touchend', function (e) {
                    var ct = mbChipTap, t = ct ? tById(e.changedTouches, ct.id) : null;
                    if (!ct || !t) return;
                    mbConsume(e);
                    mbChipTap = null;
                    mbSetPick(-1e6, -1e6);
                    if (!mbOpen || !mbSameSession(ct.session) || !mbPickerGeometryValid()) {
                        mbCloseSelector();
                        return;
                    }
                    var n = mbHitForCommit(t.clientX, t.clientY);
                    var choice = n >= 0 ? mbChoices[n] : null;
                    mbCloseSelector();
                    if (choice && mbStatus(choice.p) !== 'offline') mbSelect(choice, ct.session);
                }, { passive: false });
                el.addEventListener('touchcancel', function (e) {
                    if (mbChipTap && tById(e.changedTouches, mbChipTap.id)) mbCancel();
                }, { passive: true });
                el.addEventListener('click', function (e) {
                    mbConsume(e);
                    if (e.detail !== 0 || !mbOpen || !mbPanel || !mbPickerGeometryValid()) {
                        if (e.detail === 0 && mbOpen) mbCloseSelector();
                        return;
                    }
                    var n = Array.prototype.indexOf.call(mbPanel.children, this);
                    var k = mbChoices[n], session = mbPanelSession;
                    mbCloseSelector();
                    mbSelect(k, session);
                });
                p.appendChild(el);
            }
        }
        function mbPaintChips() {
            if (!mbOpen || !mbPanel) return;
            var active = mbPlayerNo(), pending = mbPendingSlot();
            mbAddChips(mbChoices.length);
            for (var i = 0; i < mbChips.length; i++) {
                var el = mbChips[i]!;
                var k = mbChoices[i];
                if (!k) {
                    if (!el.hidden) { el.hidden = true; el._mbSig = ''; }
                    continue;
                }
                var state = mbStatus(k.p);
                var col = mbColour(k.slot);
                var sel = active === k.slot, pend = pending === k.slot;
                var sig = [k.slot, state, col, sel ? 1 : 0, pend ? 1 : 0].join('|');
                if (el.hidden) el.hidden = false;
                if (el._mbSig === sig) continue;
                el._mbSig = sig;
                var label = 'P' + k.slot;
                if (el.textContent !== label) el.textContent = label;
                el.style.setProperty('--lm-mb-slot', col);
                el.dataset['state'] = state;
                el.classList.toggle('sel', sel);
                el.classList.toggle('pend', pend);
                el.setAttribute('aria-pressed', String(sel));
                if (state === 'offline') el.setAttribute('aria-disabled', 'true');
                else el.removeAttribute('aria-disabled');
                var stText = T('game1.hud.mb' + state.charAt(0).toUpperCase() + state.slice(1));
                el.setAttribute('aria-label', label + ' ' + stText + (pend ? ', ' + T('misc.mobile.mbPending', [k.slot]) : ''));
            }
        }
        /** @param {{ [k: string]: HTMLElement | null } | null} c @param {boolean} includeHeldJoystick @returns {LmMbObstacle[]} */
        function mbCollectObstacles(c: { [k: string]: HTMLElement | null } | null, includeHeldJoystick: boolean): LmMbObstacle[] {
            /** @type {LmMbObstacle[]} */
            var obstacles: LmMbObstacle[] = [];
            /** @type {HTMLElement[]} */
            var seenHard: HTMLElement[] = [];
            /** @param {HTMLElement | null | undefined} el */
            var addHardEl = function (el: HTMLElement | null | undefined) {
                if (!el || seenHard.indexOf(el) >= 0) return;
                seenHard.push(el);
                var r = mbVisibleRect(el);
                if (r) obstacles.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, hard: true });
            };
            if (c) Object.keys(c).forEach(function (id) {
                if (id === 'multibox') return;
                addHardEl(c[id]);
            });
            host.hardControls().forEach(addHardEl);
            addHardEl(bMbManage);
            ['minimap-hud', 'leaderboard-hud', 'leaderboard-data', 'top5-hud', 'lm-stats', 'lm-mb-roster', 'lm-replay-bar'].forEach(function (id) {
                var el = document.getElementById(id), r = mbVisibleRect(el);
                if (r) obstacles.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, hard: false });
                if (el && id === 'minimap-hud') {
                    for (var ci = 0; ci < el.children.length; ci++) {
                        var kd = host.asType(el.children[ci], window.HTMLElement);
                        if (!kd || !kd.classList.contains('hud')) continue;
                        var kr = mbVisibleRect(kd);
                        if (kr) obstacles.push({ left: kr.left, top: kr.top, right: kr.right, bottom: kr.bottom, hard: false });
                    }
                }
            });
            var joy = host.joy(), joyZone = joy.zone, org = joy.held;
            if (joyZone && isFinite(joyZone.l) && isFinite(joyZone.t) && isFinite(joyZone.r) && isFinite(joyZone.b) &&
                joyZone.r > joyZone.l && joyZone.b > joyZone.t) {
                obstacles.push({ left: joyZone.l, top: joyZone.t, right: joyZone.r, bottom: joyZone.b, hard: true });
            } else if (host.prefs().fixedJoystick) {
                var fx = window.innerWidth * 0.2, fy = window.innerHeight * 0.7, fr = (joy.r || 55) + 10;
                obstacles.push({ left: fx - fr, top: fy - fr, right: fx + fr, bottom: fy + fr, hard: true });
            } else if (includeHeldJoystick && org) {
                var jr = (joy.r || 55) + 10;
                obstacles.push({ left: org.x - jr, top: org.y - jr, right: org.x + jr, bottom: org.y + jr, hard: true });
            }
            return obstacles;
        }
        /** @param {number} cols @param {number} count @param {{ left: number, top: number, right: number, bottom: number }} v @param {{ left: number, top: number, right: number, bottom: number }} a @param {LmMbObstacle[]} obstacles @param {boolean} allowSoftOverlap */
        function mbFindPickerRect(cols: number, count: number, v: { left: number, top: number, right: number, bottom: number }, a: { left: number, top: number, right: number, bottom: number }, obstacles: LmMbObstacle[], allowSoftOverlap: boolean) {
            var rows = Math.max(1, Math.ceil(count / cols));
            var pw = cols * 44 + (cols - 1) * 8 + 14;
            var ph = rows * 44 + (rows - 1) * 8 + 14;
            var g = 8;
            if (pw > v.right - v.left || ph > v.bottom - v.top) return null;
            /** @param {number} x */
            var clampX = function (x: number) { return Math.max(v.left, Math.min(v.right - pw, x)); };
            /** @param {number} y */
            var clampY = function (y: number) { return Math.max(v.top, Math.min(v.bottom - ph, y)); };
            var cx = clampX((a.left + a.right - pw) / 2);
            var cy = clampY((a.top + a.bottom - ph) / 2);
            var cand = [
                mbRectAt(cx, a.top - g - ph, pw, ph),
                mbRectAt(cx, a.bottom + g, pw, ph),
                mbRectAt(clampX(a.right - pw), a.top - g - ph, pw, ph),
                mbRectAt(clampX(a.left), a.top - g - ph, pw, ph),
                mbRectAt(clampX(a.right - pw), a.bottom + g, pw, ph),
                mbRectAt(clampX(a.left), a.bottom + g, pw, ph),
                mbRectAt(a.left - g - pw, cy, pw, ph),
                mbRectAt(a.right + g, cy, pw, ph),
                mbRectAt(clampX(a.left), clampY(a.top - g - ph), pw, ph),
                mbRectAt(clampX(a.left), clampY(a.bottom + g), pw, ph)
            ];
            for (var i = 0; i < cand.length; i++) {
                var q = cand[i];
                if (!mbFits(q, v) || mbOverlaps(q, a, 2)) continue;
                if (obstacles.some(function (r) { return (!allowSoftOverlap || r.hard) && mbOverlaps(q, r, 4); })) continue;
                return q;
            }
            return null;
        }
        /** @returns {boolean} */
        function mbPositionPanel(): boolean {
            if (!mbPanel || !bMb) return false;
            var a = bMb.getBoundingClientRect();
            var v = mbViewport({ x: (a.left + a.right) / 2, y: (a.top + a.bottom) / 2 });
            if (!a || !(a.right > a.left) || !(a.bottom > a.top)) return false;
            /* #240: more than six players get more columns (at most 6), so the rows stay few */
            var n = mbChoices.length, maxCols = Math.min(n <= 6 ? 3 : n <= 16 ? 4 : 6, n);
            var H = window._lmMobileHost, c = H ? H.controls() : null;
            var obstacles = mbCollectObstacles(c, true);
            var chosen = null, chosenCols = maxCols;
            for (var pass = 0; pass < 2 && !chosen; pass++) {
                for (var cols = maxCols; cols >= 1; cols--) {
                    var q = mbFindPickerRect(cols, n, v, a, obstacles, pass === 1);
                    if (q) { chosen = q; chosenCols = cols; break; }
                }
            }
            if (!chosen) return false;
            mbPanel.style.gridTemplateColumns = 'repeat(' + chosenCols + ',44px)';
            mbPanel.style.left = Math.round(chosen.left) + 'px';
            mbPanel.style.top = Math.round(chosen.top) + 'px';
            return true;
        }
        /** @param {LmMbSession} session @returns {boolean} */
        function mbOpenSelector(session: LmMbSession): boolean {
            if (!bMb || !mbCanInteract() || !mbSameSession(session)) return false;
            mbMakePanel();
            if (!mbPanel) return false;
            mbChoices.length = 0;
            for (var s = 1; s <= MB_MAX; s++) {
                var k = mbSnapshot(s);
                if (k) mbChoices.push(k);
            }
            if (mbChoices.length < 2) return false;
            mbPanelSession = session;
            mbOpen = true;
            mbPanel.hidden = false;
            mbPaintChips();
            if (!mbPositionPanel()) {
                mbCloseSelector();
                return false;
            }
            mbAnchorRect = bMb.getBoundingClientRect();
            mbPanelRect = mbPanel.getBoundingClientRect ? mbPanel.getBoundingClientRect() : null;
            mbOpenSoft.length = 0;
            if (mbPanelRect) {
                var H0 = window._lmMobileHost;
                var obs0 = mbCollectObstacles(H0 ? H0.controls() : null, true);
                for (var oi = 0; oi < obs0.length; oi++) {
                    if (!obs0[oi].hard && mbOverlaps(mbPanelRect, obs0[oi], 0)) {
                        mbOpenSoft.push({ left: obs0[oi].left, top: obs0[oi].top, right: obs0[oi].right, bottom: obs0[oi].bottom });
                    }
                }
            }
            mbHits.length = 0;
            for (var i = 0; i < mbChoices.length; i++) mbHits.push(mbPanel.children[i].getBoundingClientRect());
            bMb.setAttribute('aria-expanded', 'true');
            if (!mbOutsideOn) {
                document.addEventListener('touchstart', mbOutside, { capture: true, passive: true });
                mbOutsideOn = true;
            }
            return true;
        }
        function mbPlaceTrigger() {
            if (!bMb || bMb.hidden || mbGesture || mbOpen) return;
            var dr = host.drawer(), inDrawer = !!dr && bMb.parentNode === dr;
            if (bMb.parentNode !== document.body && !inDrawer) {
                bMb.style.position = 'relative';
                bMb.style.left = '';
                bMb.style.top = '';
                bMb.style.opacity = '';
                if (!mbEditorOpen()) { bMb.style.visibility = ''; bMb.style.pointerEvents = ''; }
                return;
            }
            var w = 48, h = 48, g = 8;
            var H = window._lmMobileHost, c = H ? H.controls() : null;
            var obstacles = mbCollectObstacles(c, false);
            var f = mbVisibleRect(c && c['feed']), s = mbVisibleRect(c && c['split']);
            var a = f || s, cand = [];
            var v = mbViewport(a ? { x: (a.left + a.right) / 2, y: (a.top + a.bottom) / 2 } : undefined);
            if (a) {
                cand.push(mbRectAt(a.left - g - w, a.top + (a.height - h) / 2, w, h));
                cand.push(mbRectAt(a.right + g, a.top + (a.height - h) / 2, w, h));
            }
            if (s) {
                cand.push(mbRectAt(s.left - g - w, s.top + (s.height - h) / 2, w, h));
                cand.push(mbRectAt(s.right + g, s.top + (s.height - h) / 2, w, h));
            }
            for (var row = 0; row < 3; row++) {
                for (var col = 0; col < 4; col++) cand.push(mbRectAt(v.right - w - col * (w + g), v.bottom - h - row * (h + g), w, h));
            }
            for (var ui = 0; ui < 4; ui++) cand.push(mbRectAt(v.left + ui * (w + g), v.bottom - h, w, h));
            var chosen = null;
            for (var j = 0; j < cand.length; j++) {
                var q = cand[j];
                if (mbFits(q, v) && !obstacles.some(function (r) { return mbOverlaps(q, r, 6); })) { chosen = q; break; }
            }
            if (chosen) {
                if (inDrawer) {
                    document.body.appendChild(bMb);
                    host.layoutRefresh();
                }
                if (!mbEditorOpen()) { bMb.style.visibility = 'visible'; bMb.style.pointerEvents = ''; }
                bMb.style.position = 'fixed';
                bMb.style.left = Math.round(chosen.left) + 'px';
                bMb.style.top = Math.round(chosen.top) + 'px';
                bMb.style.opacity = mbOpacity();
            } else if (dr) {
                if (!inDrawer) host.drawerInsert(bMb);
                bMb.style.position = 'relative';
                bMb.style.left = '';
                bMb.style.top = '';
                bMb.style.opacity = '';
                if (!mbEditorOpen()) { bMb.style.visibility = ''; bMb.style.pointerEvents = ''; }
                host.layoutRefresh();
            } else {
                bMb.style.visibility = 'hidden';
                bMb.style.pointerEvents = 'none';
                bMb.style.opacity = mbOpacity();
            }
        }
        function syncMbManageBtn() {
            var btn = bMbManage;
            if (!btn) return;
            var active = mbAttachedCount() >= 2;
            var key = active ? 'misc.mobile.mbManageRoster' : 'misc.mobile.mbManageEnable';
            var label = T(key);
            var face = active ? '\u22EF' : '\u21C4';
            if (btn.textContent !== face) btn.textContent = face;
            if (btn.getAttribute('aria-label') !== label) btn.setAttribute('aria-label', label);
            if (btn.title !== label) btn.title = label;
            /* P1 has one activation entry normally; the drawer covers a hidden custom trigger. */
            var hide = !active && (mbEditorOpen() || mbTriggerVisible());
            if (btn.hidden !== hide) btn.hidden = hide;
        }
        function mbManageAction() {
            if (!mbGameplayContext()) return;
            mbCancel();
            var app = window.application;
            if (!app) return;
            if (mbAttachedCount() < 2) {
                if (typeof app.mbEnable === 'function') app.mbEnable();
                else if (typeof app.multiboxswap === 'function') app.multiboxswap();
                syncMbIndicator();
                return;
            }
            var statsOff = typeof defaultmapsettings !== 'undefined' && defaultmapsettings.showStats === false;
            var orig = document.getElementById('stats-hud');
            if (!statsOff && orig) {
                var next = orig.style.getPropertyValue('display') !== 'block';
                orig.style.setProperty('display', next ? 'block' : 'none', 'important');
                if (next) orig.style.setProperty('z-index', '100', 'important');
                else orig.style.removeProperty('z-index');
                if (typeof app.displayStats === 'function') app.displayStats();
                return;
            }
            app._lmMbMobileRoster = !app._lmMbMobileRoster;
            if (typeof app._lmMbRosterPaint === 'function') {
                var lm = window.legendmod;
                app._lmMbRosterPaint(app._lmMbMobileRoster && lm && lm.multiBoxPlayerExists && typeof app._lmMbRosterHtml === 'function' ? app._lmMbRosterHtml() : '');
            }
        }
        function syncMbIndicator() {
            if (!bMb || !mbFace) { syncMbManageBtn(); return; }
            var n = mbAttachedCount(), s = mbPlayerNo(), p = mbPendingSlot();
            const connecting = mbConnectingSlot();
            var col = mbColour(s), label = n > 1 ? 'P' + s : '\u21C4';
            var ed = mbEditorOpen();
            var show = ed || (!mbPractising() && !replayBarShown() && !window._lmEvReplayOn);
            if ((!show || !mbCanInteract()) && (mbGesture || mbOpen)) mbCancel();
            var fs = bMb.parentNode === document.body ? mbFaceSize() : 32;
            var op = bMb.parentNode === document.body ? mbOpacity() : '';
            var inBody = bMb.parentNode === document.body ? 1 : 0;
            var dr = host.drawer(), inDrawer = dr && bMb.parentNode === dr ? 1 : 0;
            var sig = [label, col, p, connecting, show ? 1 : 0, ed ? 1 : 0, fs, op, inBody].join('|');
            if (sig !== mbSig) {
                mbSig = sig;
                if (mbFace.textContent !== label) mbFace.textContent = label;
                mbFace.style.width = fs === 32 ? '' : fs + 'px';
                mbFace.style.height = fs === 32 ? '' : fs + 'px';
                bMb.style.setProperty('--lm-mb-slot', col);
                bMb.dataset['pending'] = p ? String(p) : '';
                bMb.dataset['connecting'] = connecting ? String(connecting) : '';
                bMb.hidden = !show;
                const description = n > 1
                    ? T('misc.mobile.mbControlled', [label]) + (p ? ', ' + T('misc.mobile.mbPending', [p]) : '')
                    : T('misc.mobile.mbEnableAction');
                bMb.setAttribute('aria-label', description +
                    (connecting && connecting !== p ? ', P' + connecting + ' ' + T('game1.hud.mbConnecting') : ''));
            }
            syncMbManageBtn();
            var manageVis = bMbManage && !bMbManage.hidden ? 1 : 0;
            var layoutSig = [show ? 1 : 0, ed ? 1 : 0, fs, op, inBody, inDrawer, manageVis].join('|');
            if (layoutSig !== mbLayoutSig) {
                mbLayoutSig = layoutSig;
                mbPlaceTrigger();
            }
            if (mbOpen) mbPaintChips();
            var app = window.application;
            if (app && app._lmMbMobileRoster) {
                if (n < 2) {
                    app._lmMbMobileRoster = false;
                    if (typeof app._lmMbRosterPaint === 'function') app._lmMbRosterPaint('');
                } else if (typeof defaultmapsettings !== 'undefined' && defaultmapsettings.showStats === false &&
                    typeof app._lmMbRosterPaint === 'function' && typeof app._lmMbRosterHtml === 'function') {
                    app._lmMbRosterPaint(app._lmMbRosterHtml());
                }
            }
        }
        function mbOnSwap() {
            if (mbGesture && mbGesture.swipe && !mbGesture.committed) mbCancel();
            host.swapReset();
            syncMbIndicator();
        }
        /** @param {{ active?: boolean }} [e] */
        function mbOnLifecycle(e?: { active?: boolean }) {
            if (host.stopPending() && e && e.active) host.stopClear();
            if (mbGesture && !mbGesture.committed && !mbGesture.instant &&
                (!mbSameSession(mbGesture.session) || !mbRosterMatches(mbGesture.roster))) {
                mbCancel();
            }
            if (mbOpen) {
                var liveN = 0;
                for (var s = 1; s <= MB_MAX; s++) if (mbPlayer(s)) liveN++;
                if (!mbSameSession(mbPanelSession) || mbChoices.some(function (k) { return !mbSnapshotValid(k); }) || liveN !== mbChoices.length) {
                    mbCancel();
                }
            }
            syncMbIndicator();
        }
        function buildMbButton() {
            if (!bMb) {
                bMb = mk('button');
                bMb.type = 'button';
                bMb.id = 'lm-mb-mobile';
                bMb.className = 'lm-mb-mobile-target lm-nomenu';
                bMb.setAttribute('aria-expanded', 'false');
                mbFace = mk('span');
                mbFace.className = 'lm-mb-mobile-face';
                bMb.appendChild(mbFace);
                document.body.appendChild(bMb);
                bMb.addEventListener('touchstart', mbOnStart, { passive: false });
                bMb.addEventListener('touchmove', mbOnMove, { passive: false });
                bMb.addEventListener('touchend', mbOnEnd, { passive: false });
                bMb.addEventListener('touchcancel', mbOnCancel, { passive: true });
                bMb.addEventListener('click', function (e) {
                    mbConsume(e);
                    if (e.detail === 0 && mbCanInteract()) mbNextPlayer();
                });
                bMb.addEventListener('keydown', function (e) {
                    if (!mbCanInteract()) return;
                    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !mbOpen) {
                        mbConsume(e);
                        if (mbOpenSelector(mbSession()) && mbPanel) {
                            for (var fi = 0; fi < mbChips.length; fi++) {
                                var ch = mbChips[fi];
                                if (mbElVisible(ch) && typeof ch.focus === 'function') { ch.focus(); break; }
                            }
                        }
                    } else if (e.key === 'Escape' && mbOpen) {
                        mbConsume(e);
                        mbCancel();
                    }
                });
            } else {
                mbCancel();
            }
            if (!bMbManage && host.drawer()) {
                var btn = document.createElement('button');
                btn.type = 'button';
                btn.id = 'lm-mb-manage';
                btn.className = 'lm-d lm-b lm-nomenu';
                bMbManage = btn;
                host.drawerInsert(btn);
                btn.addEventListener('touchstart', function () { host.holdLeftRow(); }, { passive: true });
                btn.addEventListener('click', function (e) {
                    mbConsume(e);
                    if (mbGameplayContext()) mbManageAction();
                });
            }
            if (!mbListen && window.LMEvents && typeof window.LMEvents.on === 'function') {
                mbListen = true;
                var E = window.LMEvents;
                E.on('multiboxSwap', mbOnSwap);
                E.on('playerAdded', function (e) { mbOnLifecycle(e); });
                E.on('playerRemoved', function (e) { mbOnLifecycle(e); });
                E.on('playerSpawned', function (e) { mbOnLifecycle(e); });
                E.on('playerDied', function (e) { mbOnLifecycle(e); });
                E.on('playerDisconnected', function (e) { mbOnLifecycle(e); });
                E.on('serverChange', function () {
                    mbCancel(); host.clearAim(); syncMbIndicator();
                    if (window.application && typeof window.application._lmMbRosterTapCancel === 'function') window.application._lmMbRosterTapCancel();
                });
            }
            mbSig = '';
            mbLayoutSig = '';
            syncMbIndicator();
        }
        return {
            build: buildMbButton,
            sync: syncMbIndicator,
            /* the face again (and with layout, its place too) on the next sync */
            resync: function (layout: boolean) {
                mbSig = '';
                if (layout) mbLayoutSig = '';
                syncMbIndicator();
            },
            syncManage: syncMbManageBtn,
            place: mbPlaceTrigger,
            cancel: mbCancel,
            busy: function () { return mbOpen || !!mbGesture; },
            button: function () { return bMb; },
            /* the inside, for developers/tests/phoneextras.js */
            _test: {
                manage: function () { return bMbManage; }, face: function () { return mbFace; }, panel: function () { return mbPanel; },
                playerNo: mbPlayerNo, attachedCount: mbAttachedCount, elVisible: mbElVisible, triggerVisible: mbTriggerVisible,
                manageAction: mbManageAction, gameplayContext: mbGameplayContext, openSelector: mbOpenSelector, session: mbSession,
                overlaps: mbOverlaps, pickerGeometryValid: mbPickerGeometryValid
            }
        };
    }
})();
