// @ts-check
/* app-skin-lookup.js — Skin identity and lookup: skin keys, cache trimming, the custom skin cache and map,
 * customSkinKey (_lmSkinKeys .. _lmSkinCacheKey).
 * Moved unchanged out of LMexpress/engine/core/app/app-skins.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-skin-jobs.js, so the application object
 * keeps its member order.
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var drawRender = window.drawRender;

    window._lmMergeDescriptors(application, {
        /*
         * Map key strings for a nick (clean nick, nick/clean nick + colour, + "#000000")
         * and for a skin URL ('_cached3', '_cached'), built once instead of for every
         * skinned cell in every frame. Only the strings are kept, never what they look
         * up, so newly cached or mapped skins show as before. Bounded: cleared at 2000.
         */
        _lmSkinKeys(nick, color, hexColor) {
            var m = this._lmSkinKeyMemo || (this._lmSkinKeyMemo = new Map<string, LmSkinNickKeys>());
            var e = m.get(nick);
            if (e === undefined) {
                if (m.size >= 2000) m.clear();
                _RE_CLAN_TAG.lastIndex = 0;
                var cn = nick.replace(_RE_CLAN_TAG, '').trim();
                e = { cn: cn, n0: nick + "#000000", c0: cn + "#000000", hx: null, nh: '', ch: '', col: null, nc: '' };
                m.set(nick, e);
            }
            if (e.hx !== hexColor) {
                e.hx = hexColor;
                e.nh = nick + hexColor;
                e.ch = e.cn + hexColor;
            }
            if (color && e.col !== color) {
                e.col = color;
                e.nc = nick + color;
            }
            return e;
        },
        _lmUrlKeys(url) {
            var m = this._lmUrlKeyMemo || (this._lmUrlKeyMemo = new Map<string, { c3: string; c: string }>());
            var e = m.get(url);
            if (e === undefined) {
                e = { c3: url + '_cached3', c: url + '_cached' };
                /* long data: URLs are not kept (their key copies would be large) */
                if (typeof url === 'string' && url.length <= 2048) {
                    if (m.size >= 2000) m.clear();
                    m.set(url, e);
                }
            }
            return e;
        },
        _lmTrimSkinCache() {
            var use = this._lmSkinUse;
            var cache = this.customSkinsCache;
            if (!use || !cache) return;
            var now = Date.now();
            /* one pass (a few hundred lookups) at most every second during a burst of loads,
             * at once when the URL count runs well past the limit; a pass skipped here runs at the
             * end of that second (the one wake-up, _lmSkinTrimLater), so the last loads of a burst
             * are counted */
            var since = now - (this._lmSkinTrimAt || 0);
            if (use.size <= this._lmSkinCacheMax + 50 && this._lmSkinTrimAt && since >= 0 && since < 1000) {
                this._lmSkinTrimLater(1000 - since + 1);
                return;
            }
            this._lmSkinTrimAt = now;
            /* the skins our players are assigned count as used now, drawn or not */
            var act = this._lmActiveSkinKeys();
            for (var a = 0; a < act.length; a++) {
                if (cache[act[a]]) use.set(act[a], now);
            }
            /* '_cached[object Object]': the key cacheSkinAnimated writes ('_cached' + the cache
             * object), counted and dropped with its URL (#74 PX-CPU-SKIN-IDENTITY) */
            var suffixes = ['', '_cached', '_cached2', '_cached3', '_cached4', '_cached[object Object]'];
            var /** @type {[string, number, number][]} */ held: [string, number, number][] = [];
            /* every picture is counted once, by object (#74 PX-SKIN-MEMORY-BOUNDS): the same image
             * under two URLs, in a job and in the memory cache */
            var counted = new Set<object>();
            /* one scratch array for the whole scan, emptied for each URL and after it */
            var /** @type {LmSkinPic[]} */ objs: LmSkinPic[] = [];
            use.forEach(function (t, u) {
                objs.length = 0;
                var any = false;
                for (var s = 0; s < suffixes.length; s++) {
                    var o = cache[u + suffixes[s]];
                    if (!o) continue;
                    any = true;
                    if (counted.has(o)) continue;
                    counted.add(o);
                    objs.push(o);
                }
                if (any) held.push([u, t, lmSkinBytes(objs)]);
                else if (now - t > 60000) /** @type {Map<string, number>} */ ((use) as Map<string, number>).delete(u); /* checked at the top */
            });
            objs.length = 0;
            /* the pictures of skin jobs (waiting, decoding or for their canvases): counted, never dropped here */
            var jobBytes = 0;
            if (this._lmSkinJobMap) {
                this._lmSkinJobMap.forEach(function (job) {
                    if (!job || !job.obj || counted.has(job.obj)) return;
                    counted.add(job.obj);
                    objs.push(job.obj);
                    jobBytes += lmSkinBytes(objs);
                    objs.length = 0;
                });
            }
            /* the memory cache's pictures that nothing above holds (a dropped job's image, ...):
             * counted, and the oldest go first when over the budget (asked again, they download) */
            var mem = window._skinMemoryCache, /** @type {[string, object, number][]} */ memOnly: [string, object, number][] = [], memBytes = 0;
            if (mem) {
                /* (the memory cache holds the skin images of processOnLoad) */
                mem.forEach(function (im: LmSkinImage | null | undefined, u: string) {
                    if (!im || counted.has(im)) return;
                    counted.add(im);
                    objs.push(im);
                    var b = lmSkinBytes(objs);
                    objs.length = 0;
                    if (b > 0) {
                        memOnly.push([u, im, b]);
                        memBytes += b;
                    }
                });
            }
            var heldBytes = 0;
            for (var hb = 0; hb < held.length; hb++) heldBytes += held[hb][2];
            var budget = this._lmSkinBudget || (this._lmSkinBudget = lmSkinByteBudget(window.navigator && Number(window.navigator.deviceMemory)));
            if (mem && memOnly.length && heldBytes + jobBytes + memBytes > budget) {
                for (var mo = 0; mo < memOnly.length && heldBytes + jobBytes + memBytes > budget * 0.9; mo++) {
                    /* only that entry (a newer picture stored under the URL stays) */
                    if (mem.get(memOnly[mo][0]) === memOnly[mo][1]) mem.delete(memOnly[mo][0]);
                    memBytes -= memOnly[mo][2];
                }
            }
            /* the published skins get what the jobs and the kept memory-only pictures leave of the budget */
            var room = Math.max(0, budget - jobBytes - memBytes);
            var drop = lmSkinCachePickEvict(held, now, this._lmSkinCacheMax, room, 1000);
            var dropped = new Set<string>();
            for (var i = 0; i < drop.length; i++) {
                var u = drop[i];
                dropped.add(u);
                use.delete(u);
                for (var s = 0; s < suffixes.length; s++) delete cache[u + suffixes[s]];
                if (mem) mem.delete(u);
            }
            /* still over a limit while skins drawn in the last second (not our players' own) are
             * kept: one more pass when that second is over (#74 PX-SKIN-MEMORY-BOUNDS); only the
             * assigned skins left over the limit wait for the next load */
            var count = held.length - drop.length, bytes = jobBytes + memBytes, graced = false;
            for (var h = 0; h < held.length; h++) {
                if (dropped.has(held[h][0])) continue;
                bytes += held[h][2];
                if (!graced && now - held[h][1] < 1000 && act.indexOf(held[h][0]) < 0) graced = true;
            }
            if (graced && (count > this._lmSkinCacheMax || bytes > budget)) this._lmSkinTrimLater(1001);
        },
        /* the one deferred cache trim (a timer: also in a hidden tab); a pass it runs schedules
         * no other, so nothing polls while only recently drawn or assigned skins are left */
        _lmSkinTrimLater(ms) {
            if (this._lmSkinTrimWake || this._lmSkinTrimWaking) return;
            var self = this;
            this._lmSkinTrimWake = setTimeout(function () {
                self._lmSkinTrimWake = null;
                self._lmSkinTrimAt = 0;
                self._lmSkinTrimWaking = true;
                try {
                    self._lmTrimSkinCache();
                } finally {
                    self._lmSkinTrimWaking = false;
                }
            }, ms);
        },
        /* the picture Canvas2D draws for skin URL skinMap now: the frame lookup the PixiJS packers use
         * too (drawRender._lmSkinFrame: the second frame of an animated skin in its half minute, else the
         * first; null when none is ready); in our own cache it is also told what that frame needs */
        getCachedSkin(skinCache, skinMap) {
            if (!skinMap) return null;
            var own = skinCache === this.customSkinsCache;
            if (own) this._lmTouchSkin(skinMap);
            /** @type {DrawRender} */
            var dr: DrawRender = drawRender;
            dr._lmSkinFrame(skinMap, skinCache, own ? this : null, this._lmUrlKeys(skinMap));
            return dr._lmSkinFrameNode;
        },
        /*
         * The 64 px thumbnail of skin URL url (its variant 'thumbnail', #74 PX-SKIN-VARIANT-DEMAND 3):
         * made only when asked for here, from the loaded picture through the job queue (no download),
         * once; null until it is made. No loaded skin makes one by itself any more.
         */
        _lmSkinThumb(url) {
            var t = this.customSkinsCache[url + '_cached2'];
            if (t) return t;
            this._lmSkinVariantAsk(url, 'thumbnail');
            return null;
        },
        /* a picture of skin URL url that is ready, made for nobody: its thumbnail if one was asked for,
         * else its cell canvas, else the loaded picture; null when none (the teamboard and the target
         * panel test readiness with it and show the URL, not these pixels: no thumbnail is made for them) */
        _lmSkinShown(url) {
            var c = this.customSkinsCache;
            return c[url + '_cached2'] || c[url + '_cached'] || c[url] || null;
        },
        /* cacheCustomSkin ignores an empty URL, so the own nick kept its previous custom
         * skin (and blocked the owned vanilla skin) after the skin field was cleared. */
        clearOwnCustomSkin(nick, color) {
            if (!nick) return;
            _RE_CLAN_TAG.lastIndex = 0;
            var cleanNick = nick.replace(_RE_CLAN_TAG, '').trim();
            var keys = [nick, nick + "#000000", cleanNick, cleanNick + "#000000"];
            if (color) keys.push(nick + color);
            for (var k = 0; k < keys.length; k++) {
                if (!keys[k]) continue;
                /* keep the owned vanilla/flag skin that setPlayerSettings mapped for the own nick */
                var mapped = String(this.customSkinsMap[keys[k]] || '');
                if (window.UserVanillaSkin && mapped && mapped.indexOf(window.UserVanillaSkin) === 0) continue;
                delete this.customSkinsMap[keys[k]];
            }
        },
        /* A teammate's skin from the team list (lmTeamSkinMap, rebuilt per leaderboard): exact
         * nick first in every renderer; loose (nick without symbols) only after the name map. */
        teamSkinUrl(nick, loose, skinId, color) {
            return lmTeamSkinFor(window._lmTeamSkins, nick, loose, this._lmLooseNickMemo || (this._lmLooseNickMemo = new Map()), skinId, color);
        },
        /* A skin URL another player sent (the team relay, the team list): the checked URL
         * (checkSkinURL) when loadSkin can fetch it (http(s) with a host that has a dot: loadSkin's own
         * test, and Delta's: Texture.cacheKey takes only http(s) URLs), not a picture found blank; else
         * ''. A data: URL is no skin here: loadSkin never loads one, and a relay text cut at its length
         * is a corrupt picture (the teamboard showed the browser's broken image). */
        _lmTeamSkinUrl(url) {
            if (!url || typeof url !== 'string') return '';
            var u = this.checkSkinURL(url);
            return u && u.length <= 2048 && /^https?:\/\/[^/]+\.[^/]+/i.test(u) && !window._lmBlankSkins[u] ? u : '';
        },
        /* vanilla: an agar.io skin (vanillaskins: skin ids, flag and free name skins), which the
         * "Vanilla skins" option shows; else a custom one ("Custom skins"). */
        cacheCustomSkin(nick, color, skinUrl, vanilla) {
            if (!skinUrl) return;
            skinUrl = this.checkSkinURL(skinUrl);
            if (!skinUrl) return;
            _RE_CLAN_TAG.lastIndex = 0;
            var cleanNick = nick ? nick.replace(_RE_CLAN_TAG, '').trim() : '';
            const s = ':party' === this.gameMode ? nick + color : nick;
            if (s) this._lmSkinSet(s, skinUrl, vanilla);
            if (nick) {
                this._lmSkinSet(nick, skinUrl, vanilla);
                this._lmSkinSet(nick + "#000000", skinUrl, vanilla);
            }
            if (cleanNick && cleanNick !== nick) {
                this._lmSkinSet(cleanNick, skinUrl, vanilla);
                this._lmSkinSet(cleanNick + "#000000", skinUrl, vanilla);
            }
            if (nick && color) this._lmSkinSet(nick + color, skinUrl, vanilla);
            if (!this.customSkinsCache.hasOwnProperty(skinUrl)) {
                this.loadSkin(this.customSkinsCache, skinUrl);
            }
        },
        /* Store a skin strictly under its skin ID (no nickname/#000000 aliases) and load once if needed. */
        registerSkinId(skinId, skinUrl, vanilla, animated) {
            if (!skinId || !skinUrl) return;
            skinUrl = this.checkSkinURL(skinUrl);
            if (!skinUrl) return;
            this._lmSkinSet(skinId, skinUrl, vanilla);
            if (!this.customSkinsCache.hasOwnProperty(skinUrl)) {
                this.loadSkin(this.customSkinsCache, skinUrl, animated);
            }
        },
        /* A skin for a key of customSkinsMap, remembering whether it is an agar.io skin. A custom
         * skin stored later under the same key (teammate data) makes the entry custom again. */
        _lmSkinSet(key, url, vanilla) {
            this.customSkinsMap[key] = url;
            var vk = this.vanillaSkinKeys || (this.vanillaSkinKeys = Object.create(null));
            if (vanilla) vk[key] = url;
            else if (vk[key] !== undefined) delete vk[key];
        },
        /* the skin stored under key when its kind is shown (custom / vanilla), else null; an
         * entry another writer replaced with a different URL is custom */
        _lmSkinAt(key, custom, vanilla) {
            var u = this.customSkinsMap[key];
            if (!u) return null;
            var vk = this.vanillaSkinKeys;
            return ((vk && vk[key] === u) ? vanilla : custom) ? u : null;
        },
        checkSkinsMap(nick, color) {
            if (!nick) return false;
            /* Cache lowered color to avoid per-call string allocation */
            var hexColor;
            if (color && typeof color === 'string') {
                /* set together with _lastColor */
                if (color === this._lastColor) { hexColor = /** @type {string} */ ((this._lastColorLower) as string); }
                else { hexColor = this._lastColorLower = (this._lastColor = color).toLowerCase(); }
            } else { hexColor = '#000000'; }
            var _k = this._lmSkinKeys(nick, color, hexColor);
            var cleanNick = _k.cn;
            /* the map has no prototype (nick keys such as "constructor"), so no method of its own */
            var own = Object.prototype.hasOwnProperty, map = this.customSkinsMap;
            return !!(
                own.call(map, nick) ||
                own.call(map, _k.nh) ||
                own.call(map, _k.n0) ||
                (cleanNick && (
                    own.call(map, cleanNick) ||
                    own.call(map, _k.c0) ||
                    own.call(map, _k.ch)
                ))
            );
        },
        /*
         * Skin for a cell: its own skin URL (a multibox unit's profile skin, a private
         * server's URL), else a skin set for its name (Legend Mod players' custom
         * skins, flag/name skins), else its own agar.io skin id (vanillaskins caches
         * those by id). nameOnly: for places with only a name (ghost cells), also use
         * the last skin seen with that name.
         */
        getCustomSkin(nick, color, skinKey, nameOnly, own) {
            var key = this.customSkinKey(nick, color, skinKey, nameOnly, own);
            return key ? this.getCachedSkin(this.customSkinsCache, key) : null;
        },
        /* The customSkinsCache key of a cell's skin (its URL, or the address loadSkin really
         * fetched it from), starting the download when needed; null = no skin. Shared by
         * getCustomSkin (Canvas, teamboard) and the WebGL cell batch: the batch had its own
         * copy of the lookup that did not follow the loadSkin aliases (jimboy3100.github.io
         * asked on www.legendmod.ml, mirror fallbacks) nor a cell's own skin URL, so such skins
         * (often the ones teammates send over the chat socket) were drawn only in the frames
         * that fell back to Canvas, e.g. while two cells overlap. */
        customSkinKey(nick, color, skinKey, nameOnly, own) {
            /* A player without a name shows no skin at all (custom, vanilla or server skin). */
            if (!nick || !String(nick).trim()) return null;
            /* "Custom skins": Legend Mod skins (own, teammates', a skin URL sent with the cell).
             * "Vanilla skins": agar.io skins (skin ids, flag and free name skins). "Own vanilla
             * skin when no custom": own cells (own) keep their agar.io skin with Vanilla skins
             * off. Each option shows only its kind: before, every skin needed Custom skins on
             * and Vanilla skins changed nothing. */
            var ms = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null;
            var useC = !ms || !!ms.customSkins;
            var useV = !ms || !!(ms.vanillaSkins || (own && ms.ownVanillaSkin));
            if (!useC && !useV) return null;
            var isUrlKey = !!(skinKey && typeof skinKey === 'string' && (skinKey.startsWith('http://') || skinKey.startsWith('https://')));
            /* the cell's own URL wins, even while it loads (no flash of another skin) */
            var ownUrl = useC && isUrlKey ? this.checkSkinURL(skinKey) : '';
            /* Cache lowered color to avoid per-call string allocation */
            var hexColor;
            if (color && typeof color === 'string') {
                /* set together with _lastColor */
                if (color === this._lastColor) { hexColor = /** @type {string} */ ((this._lastColorLower) as string); }
                else { hexColor = this._lastColorLower = (this._lastColor = color).toLowerCase(); }
            } else { hexColor = '#000000'; }
            /* clean nick and nick/colour keys built once per nick (see _lmSkinKeys) */
            var _k = this._lmSkinKeys(nick, color, hexColor);
            var cleanNick = _k.cn;

            var vanillaLookup = (useV && skinKey && !isUrlKey && window.VanillaSkinUrlMap) ? (window.VanillaSkinUrlMap[skinKey] || window.VanillaSkinUrlMap['%' + skinKey] || window.VanillaSkinUrlMap[skinKey.toLowerCase()]) : null;
            var explicitKeyUrl = skinKey && !isUrlKey ? this._lmSkinAt(skinKey, useC, useV) : null;
            if (!explicitKeyUrl && !vanillaLookup && useV && skinKey && !isUrlKey) {
                var _srKey = _lmSkinRes();
                if (_srKey && typeof _srKey.officialCustomUrl === 'function') {
                    var _dynUrl = _srKey.officialCustomUrl(skinKey);
                    if (_dynUrl) {
                        var _dynChecked = this.checkSkinURL ? this.checkSkinURL(_dynUrl) : _dynUrl;
                        if (_dynChecked) {
                            if (typeof this._lmSkinSet === 'function') this._lmSkinSet(skinKey, _dynChecked, true);
                            else this.customSkinsMap[skinKey] = _dynChecked;
                            explicitKeyUrl = _dynChecked;
                        }
                    }
                }
            }
            var serverSkinUrl = explicitKeyUrl || vanillaLookup;

            /* A remote cell's explicit game skin is authoritative over generic relay/name aliases.
             * A deliberate teammate override needs an exact, unambiguous matching game identity;
             * our own profile URL remains first. Name-only cells retain the existing fallback. */
            var identifiedTeamUrl = useC && !own && serverSkinUrl ?
                this.teamSkinUrl(nick, false, skinKey, color ? hexColor : null) : null;
            var allowNameVanilla = useV && !serverSkinUrl;
            /* Party: several players can share a nick, so the nick+colour entry comes first,
             * as in the WebGL renderer (the canvas renderer showed the last cached nick's skin
             * for both and could switch skin whenever a frame changed renderer). */
            var partyUrl = (nick && color && typeof LM !== 'undefined' && LM && LM.gameMode === ':party') ?
                (this._lmSkinAt(_k.nc, useC, allowNameVanilla) || this._lmSkinAt(_k.nh, useC, allowNameVanilla)) : null;
            var skinUrl: string | null | undefined = ownUrl || identifiedTeamUrl || (!own && serverSkinUrl) ||
                partyUrl || (useC ? this.teamSkinUrl(nick) : null) ||
                (nick ? (
                    this._lmSkinAt(nick, useC, allowNameVanilla) ||
                    this._lmSkinAt(_k.nh, useC, allowNameVanilla) ||
                    this._lmSkinAt(_k.n0, useC, allowNameVanilla) ||
                    (cleanNick ? (
                        this._lmSkinAt(cleanNick, useC, allowNameVanilla) ||
                        this._lmSkinAt(_k.c0, useC, allowNameVanilla) ||
                        this._lmSkinAt(_k.ch, useC, allowNameVanilla)
                    ) : null)
                ) : null) ||
                (useC ? this.teamSkinUrl(nick, true) : null) ||
                serverSkinUrl ||
                /* the last skin seen with the name (ghost cells): agar.io skins */
                (useV && nameOnly && this.nickSkinSeen ? (this.nickSkinSeen[nick] || this.nickSkinSeen[nick + hexColor]) : null);

            if (!skinUrl && useC && isUrlKey) {
                skinUrl = skinKey;
            }

            if (!skinUrl) return null;
            var skinKeyUrl = this._lmSkinCacheKey(skinUrl);
            if (!this.customSkinsCache.hasOwnProperty(skinKeyUrl)) {
                this.loadSkin(this.customSkinsCache, skinUrl, undefined, true);
                /* loadSkin records the spelling's alias (again, after the bounded alias map
                 * started over): an image already kept under the resolved key shows this frame */
                skinKeyUrl = this._lmSkinCacheKey(skinUrl);
            }
            return skinKeyUrl;
        },
        /* The key loadSkin keeps a skin URL's image under: it follows the original -> resolved
         * aliases loadSkin records (ogario/skinresolver.js identity, typo-domain fixes; bounded). */
        _lmSkinCacheKey(skinUrl) {
            var skinKeyUrl = skinUrl;
            if (this._skinUrlAlias) {
                for (var hop = 0; hop < 5 && !this.customSkinsCache.hasOwnProperty(skinKeyUrl) && this._skinUrlAlias[skinKeyUrl]; hop++) {
                    skinKeyUrl = this._skinUrlAlias[skinKeyUrl];
                }
            }
            return skinKeyUrl;
        },
    });
    window._lmCore_app_skin_lookup = true;
})();
