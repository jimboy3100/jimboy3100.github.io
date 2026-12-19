// @ts-check
/* Legend Mod shared utilities namespace.
 * Loaded before all other LM modules. Provides window.LM as the shared
 * object for extracted helpers and domain modules so every part of the
 * codebase stays modular, self-contained, and free of cross-file patches.
 *
 * Convention: each sub-namespace is created lazily by its owning module;
 * _namespace.js seeds the root so early code can rely on window.LM existing.
 * The load guard follows the same pattern across all modules.
 */
(function () {
    'use strict';
    /* The one dynamic page-global access: window[name] for a name built at run time (a fixed name is
     * declared on Window instead, developers/types). lmWinGet reads it as unknown, so the caller
     * narrows it (typeof, instanceof, LM.utils.asType); lmWinSet assigns it and, like an assignment in
     * strict code, throws a TypeError when the property cannot be written. This file is the first of
     * every module list, so the modules and the engine can use both; the loaders, which run before
     * it, read their [path, flag] lists through the declared flags (LmLoadFlag, types/loader.d.ts). */
    if (typeof window.lmWinGet !== 'function') {
        window.lmWinGet = function lmWinGet(name: string): unknown { return Reflect.get(window, name); };
    }
    if (typeof window.lmWinSet !== 'function') {
        window.lmWinSet = function lmWinSet(name: string, value: unknown): void {
            if (!Reflect.set(window, name, value)) throw new TypeError('Cannot assign to read only property \'' + name + '\' of window');
        };
    }
    /* The one copy of the small helpers the feature scripts share: storage reads and writes (a blocked
     * or full storage gives null / false; the keys stay with each feature), number and time formats,
     * clamp and the own-property test. A page global, as lmWinGet: feature-loaders.js can start a
     * feature script before LMexpress.js has loaded the other utils, and this file is first on every
     * page. LM.utils carries the same functions. The Node-run pure parts (practice-sim.js, lab.js and
     * the pure half of plugins.js) keep their own clamp / hasOwn: they run with no window. */
    /* #269: the one stored document of Legend Mod. Everything Legend Mod saves as text (settings, theme, hotkeys,
     * profiles, layouts, choices, flags, lists) lives in ONE localStorage entry, 'lmStore': the document of the
     * Export Settings JSON (the same section names: ogarioSettings, ogarioThemeSettings, ..., legendSettings: {...},
     * the LM_EXPORT_KEYS), grown with every other stored text under its old key name. Kept outside on purpose
     * (developers/audit/storage.json): the IndexedDB stores and caches (images, recordings, files: unchanged),
     * agar.io's own keys, the loaders' keys and the public add-ons' keys.
     * A section is registered in LM_STORE_SECTIONS (kind json or text; legendSettings ones also their bag and name).
     * A key that is no section passes through to the storage, so the owners move one section at a time.
     * Load once: the first access parses the document; a document that cannot be read is kept once as
     * 'lmStore.lmBroken' and every section then reads and writes as a blocked storage (a failed read never
     * authorises an overwrite). Reads come from memory (LM-R01: nothing per frame touches the storage); a write is
     * checked (its kind, the owner's rule from rule(), the size limits) and refused alone by an exception, as a
     * full storage refuses it, then written in a bounded batch (FLUSH_MS after the last write, at most
     * FLUSH_MAX_MS after the first, and at pagehide). The batch reads the stored document again and replaces only
     * this tab's changed sections, so another tab's change of another section is never written over.
     * Migration: a registered section whose old key exists is moved in, a batch of at most MIGRATE_BATCH
     * characters at a time: written, read back and compared, and only then is the old key removed. A batch that
     * does not verify (or does not fit) is rolled back: the old keys stay, its sections keep reading them, and
     * the next load tries again. An old value that is not JSON for a json section stays where it is, for its
     * owner's own recovery (lsKeepBroken), until the owner writes a good one. */
    var LM_STORE_VERSION = 1;
    var LM_STORE_SECTION_MAX = 1000000;
    var LM_STORE_DOC_MAX = 4000000;
    var LM_STORE_MIGRATE_BATCH = 524288;
    var LM_STORE_FLUSH_MS = 200;
    var LM_STORE_FLUSH_MAX_MS = 1000;
    /* a refused write is tried again after RETRY_MS, doubling up to RETRY_MAX_MS, until it is stored */
    var LM_STORE_RETRY_MS = 2000;
    var LM_STORE_RETRY_MAX_MS = 60000;
    /* the registered sections (#269 phase 3 adds them group by group, with their owners) */
    var LM_STORE_SECTIONS: Record<string, LmStoreSpec> = {
        /* the first section, the version the player last saw (boot/dom-setup.js: the update notice) */
        lmLastSeenOgVer: { kind: 'text' },
        /* the settings group (phase 3.1): the Export Settings sections of the gameplay settings, the theme, the
         * hotkeys and commands and the player profiles with their selection (app-settings-storage.js, settings-theme.js,
         * hotkeys-setup.js, app-profiles.js, settings-io.js, the sync frame) */
        ogarioSettings: { kind: 'json' },
        ogarioThemeSettings: { kind: 'json' },
        ogarioHotkeys: { kind: 'json' },
        ogarioHotkeysKnown: { kind: 'json' },
        ogarioCommands: { kind: 'json' },
        ogarioPlayerProfiles: { kind: 'json' },
        ogarioPlayerProfilesExtra: { kind: 'json' },
        ogarioSelectedProfile: { kind: 'json' },
        ogarioSelectedOldProfile: { kind: 'json' },
        /* phase 3.3: the HUD layouts (hudeditor.js; lmHudAdopt: map-settings.js lmHudAdoptOld), the phone controls
         * (LMmobile.js, LMmobile-editor.js), the gamepad (gamepad.js), the add-on windows (smalltools.js: the radial
         * menu and the screenshot options; replaystudio-ui.js: the window's place) and the consents (voice-room.js,
         * legend-legacy.js) */
        lmHudLayouts: { kind: 'json' },
        lmHudAdopt: { kind: 'json' },
        'lm-mobile-layouts': { kind: 'json' },
        'lm-mobile-prefs': { kind: 'json' },
        lmGamepad: { kind: 'json' },
        lmRadialMenu: { kind: 'json' },
        lmSmallTools: { kind: 'json' },
        lmReplayStudioPos: { kind: 'json' },
        lmVoiceDirectConsent: { kind: 'text' },
        lmLegacyConsent: { kind: 'json' },
        /* phase 3.4: the Multibox players' profiles (app-profiles.js), the features' choices (director.js, practice.js,
         * analytics.js, notifications.js, voice-chat.js, themeworkshop.js, legend-legacy.js, server-browser.js, lab.js,
         * rewards.js, i18n-bridge.js), the histories (history-badges.js, analytics.js, notifications.js, practice.js,
         * settings-io.js), the Undo preset copy (app-menu-build.js), the sync revision (settings-io.js and the frame) and
         * the device's last choices (private-rooms.js, app-menu-panels.js, runtime-globals.js, app-respawn.js,
         * packet-dispatcher.js, app-chat-state.js, snez-relay.js) */
        lmMbProfileSlots: { kind: 'json' },
        'lm-director': { kind: 'json' },
        'lm-director-bookmarks': { kind: 'json' },
        'lm-director-watch': { kind: 'json' },
        lmPracticeCfg: { kind: 'json' },
        lmPracticeStore: { kind: 'json' },
        lmAnalyticsGoals: { kind: 'json' },
        lmAnalyticsGames: { kind: 'json' },
        lmAnalyticsTracks: { kind: 'json' },
        lmNotificationPrefs: { kind: 'json' },
        lmNotifications: { kind: 'json' },
        lmThemeWorkshop: { kind: 'json' },
        lmLegacyQueue: { kind: 'json' },
        lmServerBrowser: { kind: 'json' },
        lmLab: { kind: 'json' },
        lmChatSentHist: { kind: 'json' },
        lmMatchHistory: { kind: 'json' },
        lmPersonalBests: { kind: 'json' },
        lmPresetUndo: { kind: 'json' },
        lmSettingsHistory: { kind: 'json' },
        _lmSyncMeta: { kind: 'json' },
        _lmSyncV2: { kind: 'json' },
        _lmSyncChoice: { kind: 'json' },
        prefix: { kind: 'text' },
        lang: { kind: 'text' },
        lmClaimRemind: { kind: 'text' },
        lmLangAsked: { kind: 'text' },
        lmLastRoom: { kind: 'text' },
        lmQuickBeforeBR: { kind: 'text' },
        lmBrStartPlayers: { kind: 'text' },
        lmLastPrivateServer: { kind: 'text' },
        lmSkipStatsByAutoResp: { kind: 'text' },
        lm_session_id: { kind: 'text' },
        scale_setting: { kind: 'text' },
        /* the device's other choices: the Shop special effect (shopscript.js, team-panels.js), the newest skin seen
         * (skin-discovery.js), the admin clan symbol (admin.js), the legacy Premium check (premium.js) and the delt.io
         * client fingerprint (deltio.js) */
        isActualUsingSpecialEffectsSkin: { kind: 'text' },
        lm_lastSeenMaxGameplayId: { kind: 'text' },
        AdminClanSymbol: { kind: 'text' },
        lmLegacyCheck: { kind: 'text' },
        lmDeltioFp: { kind: 'text' }
    };
    /* key families: each plugin's settings (plugins.js, 'lmPluginSettings.' + its id) in the lmPluginSettings bag */
    var LM_STORE_FAMILIES: LmStoreFamily[] = [{ prefix: 'lmPluginSettings.', kind: 'json', bag: 'lmPluginSettings' }];
    /* phase 3.4: the Legend Mod part of the export (settings-io.js), in its legendSettings bag under its export name (the
     * Discord webhooks are secrets and stay outside; the image data of the chat media slots too, *dataimg) */
    (function () {
        var bag = function (name: string): LmStoreSpec { return { kind: 'text', bag: 'legendSettings', name: name }; };
        var legend: Record<string, string> = {
            gamemode: 'previousMode', showTK: 'showToken', showPlayer: 'showPlayer', SHOSHOBtn: 'SHOSHOBtn', lastIP: 'lastIP',
            checkonlyonce: 'checkonlyonce', previousnickname: 'previousnickname', timesopened: 'timesopened',
            minimapbckimg: 'minimapbckimg', teambimg: 'teambimg', canvasbimg: 'canvasbimg', leadbtext: 'leadbtext', leadbimg: 'leadbimg',
            teambtext: 'teambtext', imgUrl: 'imgUrl', imgHref: 'imgHref'
        };
        var i: number;
        for (i = 1; i <= 7; i++) legend['note' + i] = 'note' + i;
        for (i = 1; i <= 6; i++) { legend['pic' + i + 'urlimg'] = 'pic' + i + 'urlimg'; legend['yt' + i + 'urlimg'] = 'yt' + i + 'urlimg'; }
        for (i = 1; i <= 5; i++) ['Userscript', 'Userscripttexture', 'UserscriptEnabled', 'Userscripttext1'].forEach(function (p) { legend[p + i] = p + i; });
        for (var k in legend) LM_STORE_SECTIONS[k] = bag(legend[k]!);
    })();
    /* the session-only part (sessionStorage 'lmStoreSession', window.lmStore.session): this visit's statistics
     * (history-badges.js), the update notice shown (version.js) and the accounts check of the profiles (mb-login.js) */
    var LM_STORE_SESSION_SECTIONS: Record<string, LmStoreSpec> = {
        lmSessionStats: { kind: 'json' },
        lmUpdateNoticeShown: { kind: 'text' },
        lmMbProfileAccStale: { kind: 'text' }
    };
    var lmStoreOwn = function (o: object, k: string): boolean { return Object.prototype.hasOwnProperty.call(o, k); };
    var lmStoreRec = function (v: unknown): v is Record<string, unknown> { return !!v && typeof v === 'object' && !Array.isArray(v); };
    /* a refusal as a full storage gives it: the owners' storage-full paths handle it as before */
    var lmStoreRefuse = function (why: string): Error {
        var e: Error;
        try { e = new DOMException('lmStore: ' + why, 'QuotaExceededError'); } catch (eD) { e = new Error('lmStore: ' + why); e.name = 'QuotaExceededError'; }
        return e;
    };
    /* Language stays in raw localStorage for pre-store boot and extension readers. */
    var LM_SYNC_V2_HUD = ['minimapbckimg', 'leadbimg', 'teambimg', 'canvasbimg', 'leadbtext', 'teambtext'];
    var LM_SYNC_V2_RESET_LOCAL = ['lmPresetUndo', 'lm-mobile-prefs', 'lmSettingsHistory'];
    var LM_SYNC_V2_PROFILE_LOCAL = ['ogarioPlayerProfilesExtra', 'ogarioSelectedProfile', 'ogarioSelectedOldProfile', 'lmMbProfileSlots'];
    var LM_SYNC_V2_SECTIONS = ['ogarioSettings', 'ogarioThemeSettings', 'ogarioHotkeys', 'ogarioHotkeysKnown', 'ogarioPlayerProfiles', 'ogarioCommands', 'scale_setting'].concat(LM_SYNC_V2_HUD, LM_SYNC_V2_PROFILE_LOCAL, LM_SYNC_V2_RESET_LOCAL);
    class LmStoreDoc implements LmStoreApi {
        private readonly docKey: string;
        private readonly area: () => Storage | null;
        private readonly specs: Record<string, LmStoreSpec>;
        /* key families (a prefix): each key of one is a section in the family's bag, under the rest of its name */
        private readonly families: LmStoreFamily[];
        /* the sections in the document: their text (json: JSON text, text: the string itself) */
        private texts: Record<string, string> = Object.create(null);
        /* the sections the document owns (moved in, or written here): their old key is not read again */
        private owned: Record<string, 1> = Object.create(null);
        private dirty: Record<string, 1> = Object.create(null);
        /* old keys removed once the batch that holds their section is written and verified */
        private pendingOld: Record<string, 1> = Object.create(null);
        private rules: Record<string, (v: unknown) => boolean> = Object.create(null);
        /* #265: the owners' merges (merge()) and each section's text as this tab last read or wrote it in the document */
        private mergers: Record<string, (mine: unknown, theirs: unknown, base: unknown) => unknown> = Object.create(null);
        private synced: Record<string, string | null> = Object.create(null);
        private listeners: Record<string, Array<(text: string | null) => void>> = Object.create(null);
        private loaded = false;
        private broken = false;
        private total = 0;
        private timer: ReturnType<typeof setTimeout> | null = null;
        private firstDirty = 0;
        private warned = false;
        private retries = 0;
        /* the stored document could not be parsed and its raw copy is kept: the next write replaces it */
        private resetDoc = false;
        /* the session-only part (sessionStorage 'lmStoreSession'), same API; null on itself */
        session: LmStoreApi | null = null;
        /* the size limits (characters), the one rule export, import and sync check a section and a document against */
        readonly limits = { section: LM_STORE_SECTION_MAX, doc: LM_STORE_DOC_MAX };
        constructor(docKey: string, area: () => Storage | null, specs: Record<string, LmStoreSpec>, families?: LmStoreFamily[]) {
            this.docKey = docKey;
            this.area = area;
            this.specs = specs;
            this.families = families || [];
        }
        /* the section's spec: registered, or made from its family (a name that would change the bag's prototype is none) */
        private spec(k: string): LmStoreSpec | null {
            if (lmStoreOwn(this.specs, k)) return this.specs[k]!;
            for (var i = 0; i < this.families.length; i++) {
                var f = this.families[i]!, name = k.slice(f.prefix.length);
                if (k.indexOf(f.prefix) === 0 && name && name !== '__proto__' && name !== 'constructor' && name !== 'prototype') return { kind: f.kind, bag: f.bag, name: name };
            }
            return null;
        }
        /* every section key: the registered ones, the family keys this tab holds and those in doc (or, as old keys, in ls) */
        private sectionKeys(doc: Record<string, unknown> | null, ls: Storage | null): string[] {
            var out = Object.keys(this.specs), seen: Record<string, 1> = Object.create(null);
            out.forEach(function (x) { seen[x] = 1; });
            var add = (x: string) => { if (!seen[x] && this.spec(x)) { seen[x] = 1; out.push(x); } };
            for (var t in this.texts) add(t);
            for (var i = 0; i < this.families.length; i++) {
                var f = this.families[i]!, bag = doc ? doc[f.bag] : null;
                if (lmStoreRec(bag)) Object.keys(bag).forEach(function (n) { add(f.prefix + n); });
                if (ls && typeof ls.length === 'number' && typeof ls.key === 'function') {
                    for (var j = 0; j < ls.length; j++) { var lk = ls.key(j); if (typeof lk === 'string' && lk.indexOf(f.prefix) === 0) add(lk); }
                }
            }
            return out;
        }
        get blocked(): boolean { this.load(); return this.broken; }
        isSection(k: string): boolean { return this.spec(k) !== null; }
        rule(k: string, fit: (v: unknown) => boolean): void { this.rules[k] = fit; }
        /* #265 CRIT-ANALYTICS-CONCURRENT-LOSS: a json section of records another tab adds to (the games, the tracks). A flush
         * finds the section changed in the document since this tab last read it (another tab wrote it while this one
         * had changes): it writes fn(mine, theirs, base) instead of its own value, so both tabs' records stay. Without
         * a merge the section is written whole, as before (settings, profiles: the last write wins) */
        merge(k: string, fn: (mine: unknown, theirs: unknown, base: unknown) => unknown): void { this.mergers[k] = fn; }
        on(k: string, fn: (text: string | null) => void): () => void {
            var list = this.listeners[k] || (this.listeners[k] = []);
            list.push(fn);
            return function () { var i = list.indexOf(fn); if (i >= 0) list.splice(i, 1); };
        }
        private store(): Storage {
            var s = this.area();
            if (!s) throw new Error('lmStore: no storage');
            return s;
        }
        /* the section's value inside a parsed document (a legendSettings one in its bag) */
        private pick(doc: Record<string, unknown>, k: string): { has: boolean, v: unknown } {
            var sp = this.spec(k)!, bag: unknown = sp.bag ? doc[sp.bag] : doc, name = sp.name || k;
            return lmStoreRec(bag) && lmStoreOwn(bag, name) ? { has: true, v: bag[name] } : { has: false, v: undefined };
        }
        private put(doc: Record<string, unknown>, k: string, text: string | undefined): void {
            var sp = this.spec(k)!, name = sp.name || k, bag: Record<string, unknown> = doc;
            if (sp.bag) {
                var b = doc[sp.bag];
                if (!lmStoreRec(b)) { if (text === undefined) return; b = doc[sp.bag] = {}; }
                bag = b as Record<string, unknown>;
            }
            if (text === undefined) delete bag[name];
            else bag[name] = sp.kind === 'json' ? JSON.parse(text) : text;
        }
        /* a value read from a document as the section's text, or null when it does not fit its kind */
        private textOf(k: string, v: unknown): string | null {
            if (this.spec(k)!.kind === 'text') return typeof v === 'string' ? v : null;
            try { return v === undefined ? null : JSON.stringify(v); } catch (e) { return null; }
        }
        private setText(k: string, text: string | undefined): void {
            var had = lmStoreOwn(this.texts, k) ? this.texts[k]!.length : 0;
            if (text === undefined) delete this.texts[k]; else this.texts[k] = text;
            this.total += (text === undefined ? 0 : text.length) - had;
        }
        /* the stored document, parsed; null: there is none; false: it cannot be read or parsed */
        private readDoc(): Record<string, unknown> | null | false {
            var raw: string | null;
            try { raw = this.store().getItem(this.docKey); } catch (e) { return false; }
            if (raw === null) return null;
            try { var d: unknown = JSON.parse(raw); return lmStoreRec(d) ? d : false; } catch (e) { return false; }
        }
        private adopt(doc: Record<string, unknown>, all: boolean): string[] {
            var meta = doc['_lmStore'], list = lmStoreRec(meta) && Array.isArray(meta['owned']) ? meta['owned'] : [], changed: string[] = [];
            for (var i = 0; i < list.length; i++) if (typeof list[i] === 'string' && this.isSection(list[i])) this.owned[list[i]] = 1;
            var allKeys = this.sectionKeys(doc, null);
            for (var ki = 0; ki < allKeys.length; ki++) {
                var k = allKeys[ki]!;
                if (!all && lmStoreOwn(this.dirty, k)) continue;
                var p = this.pick(doc, k), t = p.has ? this.textOf(k, p.v) : null;
                this.synced[k] = t;
                var before = lmStoreOwn(this.texts, k) ? this.texts[k] : null;
                if (t === before) continue;
                this.setText(k, t === null ? undefined : t);
                changed.push(k);
            }
            return changed;
        }
        load(): void {
            if (this.loaded) return;
            var doc = this.readDoc();
            if (doc === false) {
                /* a document that cannot be parsed is replaced only once its raw copy is kept (#212 lmBroken); a copy
                 * that cannot be kept pauses every section. A storage that cannot be read pauses them only while it
                 * cannot: the next access reads it again (a refused read, #212: nothing unread is ever replaced) */
                var kept = false, readable = false;
                try { var raw = this.store().getItem(this.docKey); readable = true; kept = raw !== null && !!window.lmUtil && window.lmUtil.lsKeepBroken(this.docKey, raw); } catch (e) { }
                this.broken = true;
                if (!readable) return;
                this.loaded = true;
                if (!kept) return;
                this.broken = false;
                this.resetDoc = true;
                doc = null;
            }
            this.loaded = true;
            this.broken = false;
            if (doc) this.adopt(doc, true);
            var self = this;
            if (typeof window.addEventListener === 'function') {
                window.addEventListener('storage', function (ev: StorageEvent) {
                    if (ev.key !== self.docKey || self.broken) return;
                    try { if (ev.storageArea && ev.storageArea !== self.area()) return; } catch (e) { return; }
                    var d: unknown;
                    try { d = JSON.parse(ev.newValue || '{}'); } catch (e) { return; }
                    if (!lmStoreRec(d)) return;
                    self.adopt(d, false).forEach(function (k) { self.emit(k); });
                });
                /* the batch is written when the page goes away or to the background (no beforeunload: it would keep
                 * the page out of the back/forward cache) */
                window.addEventListener('pagehide', function () { self.flush(); });
                if (typeof document !== 'undefined' && document && typeof document.addEventListener === 'function') {
                    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') self.flush(); });
                }
            }
            this.migrate();
        }
        private emit(k: string): void {
            var list = this.listeners[k], t = lmStoreOwn(this.texts, k) ? this.texts[k]! : null;
            if (list) list.slice().forEach(function (fn) { try { fn(t); } catch (e) { } });
        }
        /* the one-time move of the old keys (see above); true when every section is in the document */
        migrate(): boolean {
            var ls: Storage;
            try { ls = this.store(); } catch (e) { return false; }
            var keys = this.sectionKeys(null, ls).filter((k) => !lmStoreOwn(this.owned, k)), done = true;
            while (keys.length) {
                var batch: string[] = [], size = 0;
                while (keys.length && size < LM_STORE_MIGRATE_BATCH) {
                    var k = keys.shift()!, raw: string | null;
                    try { raw = ls.getItem(k); } catch (e) { return false; }
                    var text: string | null = raw;
                    if (raw !== null && this.spec(k)!.kind === 'json') {
                        try { text = JSON.stringify(JSON.parse(raw)); } catch (e) { text = null; }
                        /* not JSON: left for its owner's recovery, the section keeps reading it */
                        if (text === null) { done = false; continue; }
                    }
                    if (text !== null && text.length > LM_STORE_SECTION_MAX) { done = false; continue; }
                    if (lmStoreOwn(this.texts, k) && raw === null) { this.owned[k] = 1; this.dirty[k] = 1; continue; }
                    batch.push(k);
                    this.owned[k] = 1;
                    this.dirty[k] = 1;
                    if (text !== null) { this.setText(k, text); this.pendingOld[k] = 1; size += text.length; }
                }
                if (!batch.length) continue;
                if (!this.flush()) {
                    /* rollback: the batch's sections read their old keys again, nothing old was removed */
                    for (var i = 0; i < batch.length; i++) {
                        var b = batch[i]!;
                        delete this.owned[b]; delete this.dirty[b]; delete this.pendingOld[b];
                        this.setText(b, undefined);
                    }
                    /* and a document that was written without verifying loses them again (best effort) */
                    var rest = this.readDoc();
                    if (rest) {
                        var m = rest['_lmStore'];
                        for (i = 0; i < batch.length; i++) this.put(rest, batch[i]!, undefined);
                        if (lmStoreRec(m) && Array.isArray(m['owned'])) m['owned'] = m['owned'].filter(function (x: unknown) { return batch.indexOf(x as string) < 0; });
                        try { this.store().setItem(this.docKey, JSON.stringify(rest)); } catch (e) { }
                    }
                    return false;
                }
            }
            if (Object.keys(this.dirty).length) this.flush();
            return done;
        }
        private writeDoc(base: Record<string, unknown>): void {
            var ownedList = Object.keys(this.owned);
            var meta = base['_lmStore'], had = lmStoreRec(meta) && Array.isArray(meta['owned']) ? meta['owned'] : [];
            for (var i = 0; i < had.length; i++) if (typeof had[i] === 'string' && ownedList.indexOf(had[i]) < 0) ownedList.push(had[i]);
            base['_lmStore'] = { v: LM_STORE_VERSION, owned: ownedList.sort() };
            var text = JSON.stringify(base);
            if (text.length > LM_STORE_DOC_MAX) throw lmStoreRefuse('document over its size limit');
            this.store().setItem(this.docKey, text);
        }
        /* writes this tab's changed sections now; false when the storage refused them (they stay to write) */
        flush(): boolean {
            if (this.timer !== null) { clearTimeout(this.timer); this.timer = null; }
            this.firstDirty = 0;
            var keys = Object.keys(this.dirty);
            if (!this.loaded || !keys.length) return true;
            if (this.broken) return false;
            var base = this.readDoc();
            if (base === false && !this.resetDoc) { this.failed(); return false; }
            base = base || {};
            var merged: string[] = [], held: string[] = [];
            for (var i = 0; i < keys.length; i++) {
                var k = keys[i]!, how = this.mergeIn(base, k);
                /* an unresolved conflict: the document keeps the other tab's newer section, this tab's stays to write */
                if (how === 2) { held.push(k); continue; }
                if (how === 1) merged.push(k);
                this.put(base, k, lmStoreOwn(this.texts, k) ? this.texts[k] : undefined);
            }
            try { this.writeDoc(base); } catch (e) { this.failed(); return false; }
            this.resetDoc = false;
            /* read back: every changed section as written, then the old keys of the moved ones go */
            var back = this.readDoc();
            if (!back) { this.failed(); return false; }
            for (i = 0; i < keys.length; i++) {
                k = keys[i]!;
                if (held.indexOf(k) >= 0) continue;
                var p = this.pick(back, k), t = p.has ? this.textOf(k, p.v) : null, want = lmStoreOwn(this.texts, k) ? this.texts[k]! : null;
                if (t !== want && !(t !== null && want !== null && this.spec(k)!.kind === 'json' && t === JSON.stringify(JSON.parse(want)))) { this.failed(); return false; }
            }
            this.dirty = Object.create(null);
            this.retries = 0;
            var ls = this.store();
            for (k in this.pendingOld) { if (held.indexOf(k) < 0) { try { ls.removeItem(k); } catch (e) { } delete this.pendingOld[k]; } }
            held.forEach((h) => { this.dirty[h] = 1; });
            var told = this.adopt(back, false);
            merged.forEach(function (m) { if (told.indexOf(m) < 0) told.push(m); });
            told.forEach((c) => this.emit(c));
            if (held.length) { try { if (typeof window.lmDiagCode === 'function') window.lmDiagCode('storage.merge-conflict', undefined, undefined, { stage: 'write', outcome: 'refused', obj: 'storage' }); } catch (e) { } }
            /* A verified commit ends the failure episode; a later outage deserves its own report. */
            if (!held.length) this.warned = false;
            return !held.length;
        }
        /* #301: versioned sync reads durable sections, never a cached or dirty tab view.
         * Legacy keys that failed migration must not be mistaken for missing preferences. */
        private syncV2Read(doc: Record<string, unknown>): LmSyncStorageSnapshot | null {
            var sections: Record<string, string | null> = Object.create(null);
            var meta = doc['_lmStore'], owned = lmStoreRec(meta) && Array.isArray(meta['owned']) ? meta['owned'] : [];
            for (var k of LM_SYNC_V2_SECTIONS.concat('_lmSyncV2')) {
                if (!this.isSection(k)) return null;
                var p = this.pick(doc, k), text = p.has ? this.textOf(k, p.v) : null;
                if (p.has && text === null) return null;
                if (!p.has && owned.indexOf(k) < 0 && this.store().getItem(k) !== null) return null;
                sections[k] = text;
            }
            var metadata = sections['_lmSyncV2']!;
            delete sections['_lmSyncV2'];
            /* Early loader and extension keep reading this raw key. */
            sections['languagemod'] = this.store().getItem('languagemod');
            return { sections: sections, metadata: metadata };
        }
        /* #301: the one gate for versioned-sync paths; callers add their own LM.settings.syncV2X term. */
        syncV2Active(): boolean {
            return typeof this.syncV2Snapshot === 'function' && !!(window.lmStoreRules && window.lmStoreRules.syncV2);
        }
        syncV2Snapshot(): LmSyncStorageSnapshot | null {
            if (this.docKey !== 'lmStore') return null;
            try {
                this.load();
                if (this.broken || !this.flush()) return null;
                var doc = this.readDoc();
                return doc === false ? null : this.syncV2Read(doc || {});
            } catch (e) { return null; }
        }
        /* Owner-validated canonical registers and materialized patch. A stale snapshot
         * cannot replace newer sections. Values and revisions share one physical write. */
        syncV2Commit(expected: LmSyncStorageSnapshot, updates: Readonly<Record<string, string | null>>,
            meta: LmSyncStorageMeta, policy: LmSyncStoragePolicy, local?: boolean): boolean {
            if (this.docKey !== 'lmStore') return false;
            var langBefore: string | null = null, langAfter: string | null = null, langWritten = false, docBefore: string | null = null;
            try {
                this.load();
                if (this.broken || !this.flush()) return false;
                docBefore = this.store().getItem(this.docKey);
                var doc = this.readDoc();
                if (doc === false) return false;
                const base = doc || {}, current = this.syncV2Read(base), rules = window.lmStoreRules;
                if (!current || !rules) return false;
                if (!lmStoreRec(updates) || !meta || meta.v !== 2 ||
                    typeof meta.replica !== 'string' || !/^[a-f0-9]{32}$/.test(meta.replica) ||
                    current.metadata !== expected.metadata || current.sections['languagemod'] !== expected.sections['languagemod'] ||
                    LM_SYNC_V2_SECTIONS.some(k => current.sections[k] !== expected.sections[k])) return false;
                var fit = policy.fit;
                var state = rules.syncV2.read(meta.state, fit);
                if (!state) return false;
                var priorLanguage: LmSyncRegister | undefined, languageConflict = false;
                var matches = function (candidate: LmSyncState, sections: Readonly<Record<string, string | null>>, skipLanguage?: boolean): boolean {
                    var projected = policy.project(sections);
                    if (!projected || !rules.syncV2.seed(projected, fit)) return false;
                    for (var rowKey of Object.keys(candidate.rows)) {
                        if (skipLanguage && rowKey === 'locale.language') continue;
                        var row = candidate.rows[rowKey]!, actual = lmStoreOwn(projected, rowKey) ? projected[rowKey] : undefined;
                        var def = policy.defaults && lmStoreOwn(policy.defaults, rowKey) ? policy.defaults[rowKey] : undefined;
                        if (row.value === null ? actual !== undefined && actual !== def : row.value !== actual) return false;
                    }
                    return true;
                };
                if (current.metadata !== null) {
                    var prior: unknown = JSON.parse(current.metadata);
                    if (!lmStoreRec(prior) || prior['v'] !== 2 || prior['replica'] !== meta.replica) return false;
                    var priorState = rules.syncV2.read(prior['state'], fit);
                    var monotonic = priorState && rules.syncV2.merge(priorState, state, fit);
                    priorLanguage = priorState?.rows['locale.language'];
                    var existingProjection = policy.project(current.sections);
                    languageConflict = !!(local && priorLanguage && existingProjection && fit('locale.language', priorLanguage.value) &&
                        priorLanguage.value !== existingProjection['locale.language']);
                    if (!priorState || !matches(priorState, current.sections, languageConflict) || !monotonic || JSON.stringify(monotonic.state) !== JSON.stringify(state)) return false;
                }
                var keys = Object.keys(updates), canonical: Record<string, string | null> = Object.create(null);
                for (var k of keys) {
                    var v = updates[k];
                    if (k === 'languagemod') {
                        if (!local || typeof v !== 'string' || !/^(?:[1-9]|1[0-6])$/.test(v) || !fit('locale.language', v)) return false;
                        canonical[k] = v;
                        continue;
                    }
                    if ((!local && (LM_SYNC_V2_HUD.indexOf(k) >= 0 || LM_SYNC_V2_PROFILE_LOCAL.indexOf(k) >= 0 || LM_SYNC_V2_RESET_LOCAL.indexOf(k) >= 0)) || LM_SYNC_V2_SECTIONS.indexOf(k) < 0 ||
                        (v !== null && (typeof v !== 'string' || v.length > LM_STORE_SECTION_MAX || !rules.usable(k, v)))) return false;
                    if (v !== null && this.rules[k] && !this.rules[k]!(this.spec(k)!.kind === 'json' ? JSON.parse(v) : v)) return false;
                    canonical[k] = v === null ? null : this.spec(k)!.kind === 'json' ? JSON.stringify(JSON.parse(v)) : v;
                }
                updates = canonical;
                /* Profile/account rebinding has its own owner outside lmStore. Until that
                 * owner is integrated, this transaction may not replace its list/count. */
                if (lmStoreOwn(updates, 'ogarioPlayerProfiles') && updates['ogarioPlayerProfiles'] !== current.sections['ogarioPlayerProfiles']) {
                    if (!local || !lmStoreOwn(updates, 'ogarioSettings') || updates['ogarioPlayerProfiles'] === null) return false;
                    var profileList: unknown = JSON.parse(updates['ogarioPlayerProfiles']!);
                    var profileSettings: unknown = JSON.parse(updates['ogarioSettings'] || '{}');
                    if (!Array.isArray(profileList) || !lmStoreRec(profileSettings) || profileSettings['profileNumber'] !== profileList.length) return false;
                }
                if (lmStoreOwn(updates, 'ogarioSettings')) {
                    var oldG: unknown = JSON.parse(current.sections['ogarioSettings'] || '{}');
                    var newG: unknown = JSON.parse(updates['ogarioSettings'] || '{}');
                    if (!lmStoreRec(oldG) || !lmStoreRec(newG) ||
                        (!local && (oldG['profileNumber'] !== newG['profileNumber'] ||
                        oldG['settingsAutoSync'] !== newG['settingsAutoSync']))) return false;
                    var actualList = lmStoreOwn(updates, 'ogarioPlayerProfiles') ? updates['ogarioPlayerProfiles'] : current.sections['ogarioPlayerProfiles'];
                    if (local && actualList != null && (lmStoreOwn(updates, 'ogarioPlayerProfiles') || oldG['profileNumber'] !== newG['profileNumber'])) {
                        var actual: unknown = JSON.parse(actualList);
                        if (!Array.isArray(actual) || newG['profileNumber'] !== actual.length) return false;
                    }
                }
                if (lmStoreOwn(updates, 'ogarioHotkeys') !== lmStoreOwn(updates, 'ogarioHotkeysKnown')) return false;
                var text = JSON.stringify({ v: 2, replica: meta.replica, state: state });
                if (text.length > LM_STORE_SECTION_MAX) return false;
                var expectedAfter: Record<string, string | null> = Object.assign({}, current.sections, updates);
                /* A legacy raw-language writer may have changed the mirror. Do not
                 * block unrelated local saves or claim that change was versioned.
                 * Only a deliberate language choice can repair the mismatch. */
                var preserveLanguageConflict = languageConflict && !lmStoreOwn(updates, 'languagemod');
                if (preserveLanguageConflict && JSON.stringify(state.rows['locale.language']) !== JSON.stringify(priorLanguage)) return false;
                if (languageConflict && !preserveLanguageConflict) {
                    var resolved = state.rows['locale.language'];
                    if (!resolved?.stamp || !priorLanguage || (priorLanguage.stamp && resolved.stamp[0] <= priorLanguage.stamp[0])) return false;
                }
                if (!matches(state, expectedAfter, preserveLanguageConflict)) return false;
                var before = policy.project(current.sections), after = policy.project(expectedAfter);
                if (!before || !after) return false;
                for (var changedKey of new Set(Object.keys(before).concat(Object.keys(after)))) {
                    if (before[changedKey] !== after[changedKey] && !state.rows[changedKey] &&
                        !(before[changedKey] === undefined && policy.defaults &&
                            lmStoreOwn(policy.defaults, changedKey) && after[changedKey] === policy.defaults[changedKey])) return false;
                }
                if (current.metadata === text && keys.every(k => updates[k] === current.sections[k])) return true;
                var oldMeta = base['_lmStore'];
                var owned = lmStoreRec(oldMeta) && Array.isArray(oldMeta['owned']) ? oldMeta['owned'].slice() : [];
                for (var key of keys.concat('_lmSyncV2')) {
                    if (key === 'languagemod') continue;
                    if (owned.indexOf(key) < 0) owned.push(key);
                    var value = key === '_lmSyncV2' ? text : updates[key];
                    this.put(base, key, value === null ? undefined : value);
                }
                base['_lmStore'] = { v: LM_STORE_VERSION, owned: owned };
                langBefore = current.sections['languagemod'] ?? null;
                if (this.store().getItem(this.docKey) !== docBefore || this.store().getItem('languagemod') !== langBefore) return false;
                if (lmStoreOwn(updates, 'languagemod') && updates['languagemod'] !== langBefore) {
                    langAfter = updates['languagemod']!;
                    this.store().setItem('languagemod', langAfter!);
                    langWritten = true;
                    if (this.store().getItem('languagemod') !== langAfter || this.store().getItem(this.docKey) !== docBefore) return false;
                }
                this.writeDoc(base);
                const back = this.readDoc();
                if (!back) return false;
                const verified = this.syncV2Read(back);
                if (!verified || verified.metadata !== text || verified.sections['languagemod'] !== expectedAfter['languagemod'] ||
                    LM_SYNC_V2_SECTIONS.some(k => verified.sections[k] !== expectedAfter[k])) return false;
                langWritten = false; // verified; do not roll back even if bytes are unchanged
                this.adopt(back, false).forEach(k => this.emit(k));
                return true;
            } catch (e) { return false; }
            finally {
                /* Never roll a raw language back over another writer or a document
                 * whose physical commit succeeded but could not be acknowledged. */
                if (langWritten) try {
                    if (this.store().getItem(this.docKey) === docBefore && this.store().getItem('languagemod') === langAfter) {
                        if (langBefore === null) this.store().removeItem('languagemod');
                        else this.store().setItem('languagemod', langBefore);
                    }
                } catch (e) { }
            }
        }
        /* #265: section k of this tab (json, with an owner's merge) when the document holds another tab's newer value.
         * 0: no conflict (this tab's value is written); 1: merged (the merged value becomes this tab's); 2: unresolved
         * (the merge throws or gives a value the section refuses, its rule or its size): the newer stored section stays
         * and this tab's value is not acknowledged as written */
        private mergeIn(doc: Record<string, unknown>, k: string): 0 | 1 | 2 {
            var fn = this.mergers[k];
            if (!fn || !lmStoreOwn(this.texts, k) || this.spec(k)!.kind !== 'json') return 0;
            var p = this.pick(doc, k), theirs = p.has ? this.textOf(k, p.v) : null, was = lmStoreOwn(this.synced, k) ? this.synced[k]! : null;
            if (theirs === null || theirs === was) return 0;
            try {
                var v = fn(JSON.parse(this.texts[k]!), JSON.parse(theirs), was === null ? null : JSON.parse(was)), text = JSON.stringify(v);
                if (typeof text !== 'string' || text.length > LM_STORE_SECTION_MAX || (lmStoreOwn(this.rules, k) && !this.rules[k]!(v))) return 2;
                if (text === this.texts[k]) return 0;
                this.setText(k, text);
                return 1;
            } catch (e) { return 2; }
        }
        private failed(): void {
            this.retryLater();
            if (this.warned) return;
            this.warned = true;
            try { if (typeof window.lmDiagCode === 'function') window.lmDiagCode('storage.flush-failed', undefined, undefined, { stage: 'flush', outcome: this.broken ? 'corrupt' : 'refused', obj: 'storage' }); } catch (e) { }
            /* the player is told once, as the owners' own storage-full path did when they wrote their keys themselves */
            try { if (window.toastr && typeof window.lmT === 'function') window.toastr.warning(window.lmT('modules.smalltools.storageFull')); } catch (e) { }
        }
        /* a refused write keeps its sections dirty: they are written again without waiting for the next change or pagehide */
        private retryLater(): void {
            if (this.timer !== null || typeof setTimeout !== 'function') return;
            var wait = Math.min(LM_STORE_RETRY_MAX_MS, LM_STORE_RETRY_MS * Math.pow(2, this.retries++));
            this.timer = setTimeout(() => { this.timer = null; this.flush(); }, wait);
        }
        private schedule(): void {
            var now = Date.now();
            if (!this.firstDirty) this.firstDirty = now;
            if (this.timer !== null) clearTimeout(this.timer);
            var wait = Math.max(0, Math.min(LM_STORE_FLUSH_MS, this.firstDirty + LM_STORE_FLUSH_MAX_MS - now));
            if (typeof setTimeout !== 'function') return;
            this.timer = setTimeout(() => { this.timer = null; this.flush(); }, wait);
        }
        getItem(k: string): string | null {
            if (!this.isSection(k)) return this.store().getItem(k);
            this.load();
            if (this.broken) throw new Error('lmStore: the stored document could not be read');
            if (!lmStoreOwn(this.owned, k)) return this.store().getItem(k);
            return lmStoreOwn(this.texts, k) ? this.texts[k]! : null;
        }
        setItem(k: string, value: string): void {
            if (!this.isSection(k)) { this.store().setItem(k, value); return; }
            this.load();
            if (this.broken) throw lmStoreRefuse('the stored document could not be read');
            var text = String(value), sp = this.spec(k)!, v: unknown = text;
            if (sp.kind === 'json') v = JSON.parse(text);
            if (lmStoreOwn(this.rules, k) && !this.rules[k]!(v)) throw lmStoreRefuse(k + ' does not fit its section');
            var had = lmStoreOwn(this.texts, k) ? this.texts[k]!.length : 0;
            if (text.length > LM_STORE_SECTION_MAX || this.total - had + text.length > LM_STORE_DOC_MAX) throw lmStoreRefuse(k + ' over the size limit');
            if (!lmStoreOwn(this.owned, k)) { this.owned[k] = 1; this.pendingOld[k] = 1; }
            this.setText(k, text);
            this.dirty[k] = 1;
            this.schedule();
        }
        removeItem(k: string): void {
            if (!this.isSection(k)) { this.store().removeItem(k); return; }
            this.load();
            if (this.broken) throw lmStoreRefuse('the stored document could not be read');
            if (!lmStoreOwn(this.owned, k)) { this.owned[k] = 1; this.pendingOld[k] = 1; }
            this.setText(k, undefined);
            this.dirty[k] = 1;
            this.schedule();
        }
        /* typed: the section's value (JSON parsed; untrusted, the owner checks it), null when none or unreadable */
        get(k: string): unknown {
            try { var t = this.getItem(k); return t === null ? null : this.isSection(k) && this.spec(k)!.kind === 'text' ? t : JSON.parse(t); } catch (e) { return null; }
        }
        set(k: string, v: unknown): boolean {
            try { this.setItem(k, typeof v === 'string' && this.isSection(k) && this.spec(k)!.kind === 'text' ? v : JSON.stringify(v)); return true; } catch (e) { return false; }
        }
    }
    /* #269: the one copy of the rules that export, import and sync check the document's sections with. The page
     * (settings-io.js, app-settings-storage.js) and the sync frame (settings-sync-frame.js, settings-sync.html loads
     * this file first) both use it; each keeps its own list of the sections it sends or takes (the frame never trusts
     * the sender's). Secrets (the Discord webhooks, anything named like a token, a secret or an auth value) are never
     * exported or synced. */
    if (!window.lmStoreRules) {
        /* the stored JSON shape of a synced section, as its loader reads it: a value of another shape or damaged JSON
         * is not taken or sent (#146 LM-ORG-06: an empty bag read from it removed every key binding) */
        var LM_STORE_SHAPES: Record<string, 'dict' | 'object' | 'array'> = {
            ogarioSettings: 'object',
            ogarioThemeSettings: 'object',
            ogarioHotkeys: 'dict',
            ogarioCommands: 'dict',
            ogarioPlayerProfiles: 'array',
            ogarioHotkeysKnown: 'array'
        };
        var LM_STORE_SECRET_RE = /webhook|token|secret|auth/i;
        var LM_STORE_WEBHOOKS: Record<string, 1> = { discwebhook1: 1, discwebhook2: 1 };
        var lmStoreReserved = function (rec: Record<string, unknown>): boolean {
            var keys = Object.keys(rec);
            for (var i = 0; i < keys.length; i++) {
                var k = keys[i]!;
                if (k === '__proto__' || k === 'constructor' || k === 'prototype' || lmStoreOwn(Object.prototype, k)) return true;
            }
            return false;
        };
        var lmStoreUsable = function (k: string, text: string): boolean {
            var shape = lmStoreOwn(LM_STORE_SHAPES, k) ? LM_STORE_SHAPES[k] : null;
            if (!shape) return true;
            var v: unknown;
            try { v = JSON.parse(text); } catch (e) { return false; }
            if (shape === 'dict') {
                if (!lmStoreRec(v) || lmStoreReserved(v)) return false;
                var d: Record<string, unknown> = v;
                return Object.keys(d).every(function (n) { return typeof d[n] === 'string'; });
            }
            if (shape === 'object') return lmStoreRec(v) && !lmStoreReserved(v);
            return Array.isArray(v) && (k !== 'ogarioHotkeysKnown' || v.every(function (c) { return typeof c === 'string'; }));
        };
        var lmStoreSecret = function (k: string): boolean { return lmStoreOwn(LM_STORE_WEBHOOKS, k) || LM_STORE_SECRET_RE.test(k); };
        /* the sections kept together: the profile list with the settings (their profile count), the key bindings with the
         * commands they were saved with */
        var LM_STORE_PAIRS: Array<[string, string]> = [['ogarioPlayerProfiles', 'ogarioSettings'], ['ogarioHotkeys', 'ogarioHotkeysKnown']];
        /* #301: shared versioned-register merge for both sync endpoints. Pure: callers
         * supply canonical values, validate at the owning schema and commit atomically.
         * No wall clock, storage, network or gameplay dependency. A legacy disagreement
         * is deliberately unresolved, not evidence that either preference is newer. */
        var syncV2: LmSyncMergeCore = (function (): LmSyncMergeCore {
            var maxRows = 2048, maxClock = Number.MAX_SAFE_INTEGER;
            var idOk = function (id: unknown): id is string {
                return typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);
            };
            var keyOk = function (key: string): boolean {
                return /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,191}$/.test(key) &&
                    !lmStoreOwn(Object.prototype, key) && key !== 'prototype' && (!lmStoreSecret(key) || key === 'settings.autoSkipBrewTokens');
            };
            var make = function (): LmSyncState {
                return { v: 2, rows: Object.create(null) as Record<string, LmSyncRegister> };
            };
            var stampOk = function (s: unknown): s is LmSyncStamp {
                return Array.isArray(s) && s.length === 2 && Number.isSafeInteger(s[0]) &&
                    s[0] > 0 && s[0] <= maxClock && idOk(s[1]);
            };
            var bounded = function (s: LmSyncState): boolean {
                return Object.keys(s.rows).length <= maxRows && JSON.stringify(s).length <= LM_STORE_SECTION_MAX;
            };
            var valOk = function (k: string, v: unknown, fit: LmSyncValueCheck): v is string | null {
                return keyOk(k) && (k !== 'settings.autoSkipBrewTokens' || v === null || v === 'true' || v === 'false') &&
                    (v === null || (typeof v === 'string' && v.length <= LM_STORE_SECTION_MAX)) &&
                    fit(k, v as string | null);
            };
            var read = function (raw: unknown, fit: LmSyncValueCheck): LmSyncState | null {
                try {
                    if (!lmStoreRec(raw) || raw['v'] !== 2 || Object.keys(raw).length !== 2 ||
                        !lmStoreRec(raw['rows'])) return null;
                    var rows = raw['rows'], keys = Object.keys(rows).sort();
                    if (keys.length > maxRows) return null;
                    var out = make(), size = 0;
                    for (var k of keys) {
                        var row = rows[k];
                        if (!lmStoreRec(row) || Object.keys(row).length !== 2 ||
                            !lmStoreOwn(row, 'stamp') || !lmStoreOwn(row, 'value')) return null;
                        var stamp = row['stamp'], value = row['value'];
                        if (!valOk(k, value, fit) || (stamp !== null && !stampOk(stamp)) ||
                            (stamp === null && value === null)) return null;
                        size += k.length + (value === null ? 0 : value.length);
                        if (size > LM_STORE_SECTION_MAX) return null;
                        out.rows[k] = { stamp: stamp === null ? null : [stamp[0], stamp[1]], value: value };
                    }
                    return bounded(out) ? out : null;
                } catch (e) { return null; }
            };
            var seed = function (values: Readonly<Record<string, string>>, fit: LmSyncValueCheck): LmSyncState | null {
                if (!lmStoreRec(values)) return null;
                var out = make();
                for (var k of Object.keys(values).sort()) out.rows[k] = { stamp: null, value: values[k]! };
                return read(out, fit);
            };
            var edit = function (state: LmSyncState, replica: string, changes: Readonly<Record<string, string | null>>,
                fit: LmSyncValueCheck, resolveLegacy?: readonly string[], force?: readonly string[]): LmSyncState | null {
                try {
                    var out = read(state, fit);
                    if (!out || !idOk(replica) || !lmStoreRec(changes)) return null;
                    var n = 0;
                    for (var row of Object.values(out.rows)) if (row.stamp) n = Math.max(n, row.stamp[0]);
                    for (var k of Object.keys(changes).sort()) {
                        var v = changes[k]!, prev = out.rows[k];
                        if (!valOk(k, v, fit)) return null;
                        if (prev && prev.value === v && (prev.stamp || !resolveLegacy || resolveLegacy.indexOf(k) < 0) && (!force || force.indexOf(k) < 0)) continue;
                        if (n >= maxClock) return null;
                        out.rows[k] = { stamp: [++n, replica], value: v };
                    }
                    return read(out, fit);
                } catch (e) { return null; }
            };
            var compare = function (a: LmSyncStamp | null, b: LmSyncStamp | null): number {
                if (!a) return b ? -1 : 0;
                if (!b) return 1;
                return a[0] !== b[0] ? (a[0] < b[0] ? -1 : 1) :
                    a[1] === b[1] ? 0 : a[1] < b[1] ? -1 : 1;
            };
            var merge = function (local: LmSyncState, remote: LmSyncState, fit: LmSyncValueCheck): LmSyncMergeResult | null {
                var a = read(local, fit), b = read(remote, fit);
                if (!a || !b) return null;
                var out = make(), changed: string[] = [], legacyConflicts: string[] = [];
                var keys = Array.from(new Set(Object.keys(a.rows).concat(Object.keys(b.rows)))).sort();
                if (keys.length > maxRows) return null;
                for (var k of keys) {
                    var mine = a.rows[k], theirs = b.rows[k];
                    if (!mine) { out.rows[k] = theirs!; changed.push(k); continue; }
                    if (!theirs) { out.rows[k] = mine; continue; }
                    var cmp = compare(mine.stamp, theirs.stamp);
                    if (cmp === 0 && mine.value !== theirs.value) {
                        if (mine.stamp) return null; // equal version, unequal data: refuse, never acknowledge
                        legacyConflicts.push(k); // no evidence either legacy value is newer
                    }
                    var win = cmp < 0 ? theirs : mine;
                    out.rows[k] = win;
                    if (win.value !== mine.value) changed.push(k);
                }
                return bounded(out) ? { state: out, changed: changed, legacyConflicts: legacyConflicts } : null;
            };
            /* Compare durable canonical rows, not a save's live snapshot.
             * Missing first-save provenance is legacy, not a new edit. */
            var capture = function (state: LmSyncState | null, replica: string,
                before: Readonly<Record<string, string>>, after: Readonly<Record<string, string>>,
                fit: LmSyncValueCheck, defaults?: Readonly<Record<string, string>>, explicit?: readonly string[], legacyMaterialized?: readonly string[], reset?: readonly string[]): LmSyncState | null {
                var old = seed(before, fit), next = seed(after, fit);
                var out = state === null ? make() : read(state, fit);
                if (!old || !next || !out || !idOk(replica)) return null;
                var changes: Record<string, string | null> = Object.create(null);
                var keys = Array.from(new Set(Object.keys(old.rows).concat(Object.keys(next.rows), Object.keys(out.rows), Array.from(reset || [])))).sort();
                if (keys.length > maxRows) return null;
                for (var k of keys) {
                    var prev = old.rows[k], now = next.rows[k], known = out.rows[k];
                    var def = defaults && lmStoreOwn(defaults, k) ? defaults[k] : undefined;
                    var bv = prev ? prev.value : undefined, nv = now ? now.value : undefined;
                    /* An old writer or failed metadata commit changed the stored value without
                     * provenance: do not infer a local edit from the mismatch. */
                    if (known && known.value !== bv &&
                        !(known.value === null && (bv === undefined || bv === def))) return null;
                    var chosen = !!explicit && explicit.indexOf(k) >= 0;
                    if (!known && prev && (state === null || bv !== def || chosen)) out.rows[k] = prev;
                    if (reset && reset.indexOf(k) >= 0) {
                        if (nv !== undefined && nv !== def) return null;
                        if (!valOk(k, null, fit)) return null;
                        changes[k] = null;
                        continue;
                    }
                    if (bv === nv) {
                        if (chosen && nv !== undefined) changes[k] = nv;
                        continue;
                    }
                    if (known && known.value === null && nv === def && !chosen) continue;
                    if (!prev && !known) {
                        if (!now) continue;
                        if (def === undefined && !chosen) { out.rows[k] = now; continue; }
                        if (nv === def && !chosen) continue;
                        if (!chosen && legacyMaterialized && legacyMaterialized.indexOf(k) >= 0) { out.rows[k] = now; continue; }
                    }
                    changes[k] = nv === undefined ? null : nv;
                }
                return edit(out, replica, changes, fit, explicit, reset);
            };
            return { read: read, seed: seed, edit: edit, merge: merge, capture: capture };
        })();
        window.lmStoreRules = {
            syncV2: syncV2,
            shapes: LM_STORE_SHAPES,
            webhooks: Object.keys(LM_STORE_WEBHOOKS),
            pairs: LM_STORE_PAIRS,
            isSecret: lmStoreSecret,
            hasReservedKey: lmStoreReserved,
            usable: lmStoreUsable,
            /* a key the export may carry: no secret and no meta of the store or the sync (_lmStore, _lmSyncMeta) */
            exportable: function (k: string): boolean { return !lmStoreSecret(k) && k.charAt(0) !== '_'; },
            /* a received copy of the sections keys (a sync pull or push): the ones refused alone (not text, a shape that does
             * not fit, over a section's size limit, a secret), a pair together; null: the copy is over the document's limit
             * and is not taken at all; limits: the store's (lmStore.limits), these by default */
            refused: function (copy: Record<string, unknown>, keys: readonly string[], limits?: { section: number, doc: number } | null): Record<string, boolean> | null {
                var out: Record<string, boolean> = Object.create(null), total = 0;
                var secMax = limits ? limits.section : LM_STORE_SECTION_MAX, docMax = limits ? limits.doc : LM_STORE_DOC_MAX;
                for (var i = 0; i < keys.length; i++) {
                    var k = keys[i]!;
                    if (!lmStoreOwn(copy, k)) continue;
                    var v = copy[k];
                    if (typeof v === 'string') total += v.length;
                    if (lmStoreSecret(k) || typeof v !== 'string' || v.length > secMax || !lmStoreUsable(k, v)) out[k] = true;
                }
                if (total > docMax) return null;
                LM_STORE_PAIRS.forEach(function (p) { if (out[p[0]] || out[p[1]]) { out[p[0]] = true; out[p[1]] = true; } });
                return out;
            }
        };
    }
    if (!window.LmStore) window.LmStore = LmStoreDoc;
    if (!window.lmStore) {
        window.lmStore = new LmStoreDoc('lmStore', function () { return window.localStorage || null; }, LM_STORE_SECTIONS, LM_STORE_FAMILIES);
        window.lmStore.session = new LmStoreDoc('lmStoreSession', function () { return window.sessionStorage || null; }, LM_STORE_SESSION_SECTIONS);
    }
    /* #267: the lifecycle scope of a feature. What a feature starts (its timers, page listeners, LMEvents and
     * _lmHooks listeners, any other step to undo) is added to its scope, and ONE dispose() takes it all back, the
     * last added first, each step alone (one that throws does not keep the next ones from running). A timer that
     * has run is forgotten; each add returns its own undo (run once). After dispose() nothing new starts.
     * lmUtil.scope(id) gives the one live scope of an id (the feature id of window._lmLoader.load, or
     * 'feature.part' for a part with its own on / off); after its dispose() the next scope(id) is a new one. */
    class LmScopeImpl implements LmFeatureScope {
        readonly id: string;
        private steps: Array<{ undo: (() => void) | null }> = [];
        private done = false;
        constructor(id: string) { this.id = id; }
        get disposed(): boolean { return this.done; }
        /* the steps it still holds (a diagnostic count) */
        get size(): number { return this.steps.length; }
        private keep(undo: () => void): { undo: (() => void) | null } {
            var e = { undo: undo as (() => void) | null };
            this.steps.push(e);
            return e;
        }
        private forget(e: { undo: (() => void) | null }): (() => void) | null {
            var u = e.undo;
            e.undo = null;
            var i = this.steps.lastIndexOf(e);
            if (i >= 0) this.steps.splice(i, 1);
            return u;
        }
        private undoer(e: { undo: (() => void) | null }): () => void {
            var self = this;
            return function () { var u = self.forget(e); if (u) self.run(u); };
        }
        private run(u: () => void): void {
            try { u(); } catch (err) { try { console.warn('[LM] ' + this.id + ': a step of its dispose failed', err); } catch (e2) { } }
        }
        add(undo: () => void): () => void {
            if (this.done) { this.run(undo); return function () { }; }
            return this.undoer(this.keep(undo));
        }
        timeout(fn: () => void, ms: number): () => void {
            if (this.done) return function () { };
            var self = this, id: ReturnType<typeof setTimeout> | undefined;
            var e = this.keep(function () { clearTimeout(id); });
            id = setTimeout(function () { self.forget(e); fn(); }, ms);
            return this.undoer(e);
        }
        interval(fn: () => void, ms: number): () => void {
            if (this.done) return function () { };
            var id = setInterval(fn, ms);
            return this.undoer(this.keep(function () { clearInterval(id); }));
        }
        /* the typed overloads are LmFeatureScope's (lm-globals.d.ts): each passes the event its type names */
        listen(target: EventTarget, type: string, fn: (e: never) => void, opts?: boolean | AddEventListenerOptions): () => void {
            if (this.done) return function () { };
            var capture = typeof opts === 'boolean' ? opts : !!(opts && opts.capture), f = fn as unknown as EventListener;
            target.addEventListener(type, f, opts);
            return this.undoer(this.keep(function () { target.removeEventListener(type, f, capture); }));
        }
        event<K extends LmEventName>(E: LmEvents | null | undefined, name: K, fn: (data: LmEventMap[K]) => void): () => void {
            if (this.done || !E || typeof E.on !== 'function') return function () { };
            E.on(name, fn);
            return this.undoer(this.keep(function () { E.off(name, fn); }));
        }
        hook<K extends LmHookName>(H: LmHooks | null | undefined, name: K, fn: (data: LmHookMap[K]) => void): () => void {
            if (this.done || !H || typeof H.on !== 'function') return function () { };
            H.on(name, fn);
            return this.undoer(this.keep(function () { H.off(name, fn); }));
        }
        /* a request held by the scope: its signal (null where the browser has no AbortController) is aborted by
         * abort() or by dispose(); done() lets it go without aborting it (it answered). A scope already disposed
         * gives one aborted at once. */
        request(): LmScopeRequest {
            var ac = typeof AbortController === 'function' ? new AbortController() : null;
            var stop = function () { if (ac) { try { ac.abort(); } catch (e) { } } };
            if (this.done) { stop(); return { signal: ac ? ac.signal : null, abort: function () { }, done: function () { } }; }
            var e = this.keep(stop), self = this;
            return { signal: ac ? ac.signal : null, abort: this.undoer(e), done: function () { self.forget(e); } };
        }
        dispose(): void {
            if (this.done) return;
            this.done = true;
            while (this.steps.length) {
                var u = this.forget(this.steps[this.steps.length - 1]!);
                if (u) this.run(u);
            }
        }
    }
    var lmScopes: Record<string, LmScopeImpl> = Object.create(null);
    if (!window.lmUtil) {
        /* the storage helpers go through the store (#269): a section's key reads and writes its part of the
         * document, any other key the storage itself */
        var lsGet = function lsGet(k: string): string | null { try { return window.lmStore.getItem(k); } catch (e) { return null; } };
        var lsSet = function lsSet(k: string, v: string): boolean { try { window.lmStore.setItem(k, v); return true; } catch (e) { return false; } };
        /* #212: a read that tells a key that is not there ({ ok: true, value: null }) from a storage
         * that could not be read ({ ok: false }). An owner whose read failed runs on its defaults for
         * the session and writes its key again only when lsWritable says nothing unread would be
         * replaced: the key now reads as not there. */
        var lsRead = function lsRead(k: string): LmStorageRead { try { return { ok: true, value: window.lmStore.getItem(k) }; } catch (e) { return { ok: false, value: null }; } };
        /* #212: before an owner replaces a stored value it could not parse, or one that failed its check, it
         * keeps one raw copy: '<key>.lmBroken' = { t: when, n: the length there was, raw: at most
         * LS_BROKEN_MAX characters of it }. Only the latest copy (the same text again writes nothing), never
         * exported or synced (developers/audit/storage.json); putting it back is manual. The copy is best
         * effort: a full or blocked storage gives false and the owner's own load and save go on. */
        var LS_BROKEN_MAX = 65536;
        var lsKeepBroken = function lsKeepBroken(k: string, raw: string | null | undefined): boolean {
            if (typeof raw !== 'string' || !raw || /\.lmBroken$/.test(k)) return false;
            var cut = raw.length > LS_BROKEN_MAX ? raw.slice(0, LS_BROKEN_MAX) : raw, bk = k + '.lmBroken';
            try {
                var had: unknown = JSON.parse(window.localStorage.getItem(bk) || 'null');
                if (had && typeof had === 'object' && (had as { raw?: unknown }).raw === cut && (had as { n?: unknown }).n === raw.length) return true;
            } catch (e) { }
            try { window.localStorage.setItem(bk, JSON.stringify({ t: Date.now(), n: raw.length, raw: cut })); return true; } catch (e) { return false; }
        };
        var pad2 = function pad2(n: number): string { return (n < 10 ? '0' : '') + n; };
        /* fmtCount's number formats, one per locale and decimals */
        var fmtCountNf: Record<string, Intl.NumberFormat> = {};
        window.lmUtil = {
            lsGet: lsGet,
            lsSet: lsSet,
            lsRead: lsRead,
            lsWritable: function lsWritable(k: string): boolean { var r = lsRead(k); return r.ok && r.value === null; },
            lsKeepBroken: lsKeepBroken,
            /* stored JSON (untrusted: the caller checks it); null when missing, blocked or not JSON */
            lsGetJson: function lsGetJson(k: string): unknown { try { var r = lsGet(k); return r ? JSON.parse(r) : null; } catch (e) { return null; } },
            lsSetJson: function lsSetJson(k: string, v: unknown): boolean { try { return lsSet(k, JSON.stringify(v)); } catch (e) { return false; } },
            pad2: pad2,
            /* ms as m:ss or h:mm:ss (what is not a number is 0, below 0 is 0); whole seconds floored,
             * or rounded with round true */
            fmtDuration: function fmtDuration(ms: unknown, round?: boolean): string {
                var v = Math.max(0, Number(ms) || 0) / 1000, s = round ? Math.round(v) : Math.floor(v);
                var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
                s = s % 60;
                return (h ? h + ':' + pad2(m) : m) + ':' + pad2(s);
            },
            /* a rounded number with en-US thousands commas (what is not a number is 0, no -0) */
            fmtInt: function fmtInt(n: unknown): string {
                var v = Math.round(Number(n) || 0) || 0;
                if (!isFinite(v) || Math.abs(v) >= 1e21) return v.toLocaleString('en-US');
                var s = String(Math.abs(v)), out = '';
                while (s.length > 3) { out = ',' + s.slice(-3) + out; s = s.slice(0, -3); }
                return (v < 0 ? '-' : '') + s + out;
            },
            averageUint64: function averageUint64(score: unknown, games: unknown): string | null {
                try {
                    var divisor = Number(games);
                    if (!Number.isSafeInteger(divisor) || divisor <= 0 || divisor > 4294967295) return null;
                    if (score !== null && typeof score === 'object') {
                        var long = score as { toNumber?: () => number; toString(): string };
                        var digits = long.toString();
                        score = /^\d+$/.test(digits) ? digits : typeof long.toNumber === 'function' ? long.toNumber() : null;
                    }
                    if (typeof score === 'number') {
                        /* A decoder which already rounded an unsafe Number has lost the original
                         * bits; no formatter can reconstruct them. Do not claim an exact average. */
                        if (!Number.isSafeInteger(score) || score < 0) return null;
                        score = String(score);
                    }
                    if (typeof score !== 'string' || score.length > 64 || !/^\d+$/.test(score)) return null;
                    var raw = score.replace(/^0+(?=\d)/, '');
                    if (raw.length > 20 || (raw.length === 20 && raw > '18446744073709551615')) return null;
                    var rem = 0, out = '';
                    for (var i = 0; i < raw.length; i++) {
                        var value = rem * 10 + Number(raw.charAt(i));
                        out += String(Math.floor(value / divisor));
                        rem = value % divisor;
                    }
                    return out.replace(/^0+(?=\d)/, '');
                } catch (e) { return null; }
            },
            /* a count for the player in the chosen Legend Mod language (LMi18n.lang(); the browser's
             * language before it is known), with Latin digits: 113,708,143 in English, 113.708.143 in
             * German. Every digit is kept: a protobuf Long or a decimal string (uint64 above 2^53) is
             * grouped from its digits, never through Number. A number is rounded to fd decimals (0 when
             * omitted). Another string (a dash) reads as unknown, anything else as 0. Display only. */
            fmtCount: function fmtCount(v: unknown, fd?: number): string {
                var f = fd && fd > 0 ? Math.min(6, Math.floor(fd)) : 0;
                if (v !== null && typeof v === 'object') {
                    var o = v as { toNumber?: () => number; toString(): string };
                    var t = String(o);
                    v = /^\d+$/.test(t) ? t : typeof o.toNumber === 'function' ? o.toNumber() : null;
                }
                var code = '';
                try { code = window.LMi18n && typeof window.LMi18n.lang === 'function' ? String(window.LMi18n.lang() || '') : ''; } catch (e) { }
                var loc = /^[a-z]{2,3}$/.test(code) ? (code === 'zh' ? 'zh-Hant' : code === 'pt' ? 'pt-BR' : code) + '-u-nu-latn' : undefined;
                var key = (loc || '') + '|' + f, nf = fmtCountNf[key];
                if (!nf) {
                    var opts = { minimumFractionDigits: f, maximumFractionDigits: f };
                    try { nf = new Intl.NumberFormat(loc, opts); } catch (e) { nf = new Intl.NumberFormat(undefined, opts); }
                    fmtCountNf[key] = nf;
                }
                if (typeof v === 'string') {
                    if (!/^\d+$/.test(v)) return '—';
                    var raw = v.replace(/^0+(?=\d)/, '');
                    if (raw.length < 16) return nf.format(Number(raw));
                    try { if (typeof BigInt === 'function') return nf.format(BigInt(raw)); } catch (e) { }
                    /* no BigInt: the locale's group separator between groups of three digits */
                    var sep = ',';
                    try { nf.formatToParts(1000000).forEach(function (p) { if (p.type === 'group') sep = p.value; }); } catch (e) { }
                    return raw.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
                }
                return typeof v === 'number' && isFinite(v) ? nf.format(v) : nf.format(0);
            },
            clamp: function clamp(v: number, a: number, b: number): number { return v < a ? a : v > b ? b : v; },
            /* o has k as its own property (false for null and undefined) */
            hasOwn: function hasOwn(o: unknown, k: string | number): boolean { return o != null && Object.prototype.hasOwnProperty.call(o, k); },
            /* #267: the one live lifecycle scope of a feature id (LmFeatureScope); a new one after its dispose() */
            scope: function scope(id: string): LmFeatureScope {
                var s = lmScopes[id];
                if (!s || s.disposed) s = lmScopes[id] = new LmScopeImpl(id);
                return s;
            }
        };
    }
    if (window._lmNamespaceLoaded) return;
    window._lmNamespaceLoaded = true;

    var LM: LmModules = window.LM = window.LM || {};

    /* Sub-namespace stubs — domain modules enrich these. */
    LM.utils       = LM.utils       || {};
    Object.assign(LM.utils, window.lmUtil);
    LM.auth        = LM.auth        || {};
    LM.chat        = LM.chat        || {};
    LM.skins       = LM.skins       || {};
    LM.theme       = LM.theme       || {};
    LM.ui          = LM.ui          || {};
    LM.i18n        = LM.i18n        || {};
    LM.dl          = LM.dl          || {};
    LM.server      = LM.server      || {};
    LM.admin       = LM.admin       || {};
    LM.settings    = LM.settings    || {};
    LM.shop        = LM.shop        || {};
    LM.leagues     = LM.leagues     || {};
    LM.social      = LM.social      || {};
    LM.economy     = LM.economy     || {};
    LM.store       = LM.store       || {};
    LM.profile     = LM.profile     || {};
    LM.userscripts = LM.userscripts || {};
    LM.voice       = LM.voice       || {};
    LM.boot        = LM.boot        || {};

    /* Module version: bumped when module architecture evolves */
    LM.VERSION = '0.7.0';
})();
