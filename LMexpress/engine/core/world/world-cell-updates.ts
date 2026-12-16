// @ts-check
/* world-cell-updates.js — Cell updates (Agar, Garix, Sigmally), death detection, cursor & LM.init.
 * Extracted from LMexpress/engine/ogario.v4.js legendmod (vanillaskins..init).
 */
(function () {
    var LM = window.legendmod;
    var application = window.application;

    window._lmMergeDescriptors(LM, {
        /** @param {string | null | undefined} y the name @param {string | null | undefined} g the skin id sent with the cell
         * @param {string | null} [cellColor] */
        vanillaskins(y: string | null | undefined, g: string | null | undefined, cellColor?: string | null) {
            try {
                if (!y && !g) return;
                var playerKey = /** @type {string} one of them is set (checked above) */ ((y || g) as string);
                if (LM.gameMode === ":party" && cellColor) {
                    playerKey = playerKey + cellColor;
                }

                /*
                 * A skin sent with a cell (g) belongs to that cell, not to its name:
                 * it is cached under the skin id and drawn from cell.skin
                 * (getCustomSkin). It used to be written under the player's name, so
                 * players sharing a name (common on agar.io, and both units of a
                 * multibox) overwrote each other on every packet and their skins kept
                 * switching. Only skins that come from the name itself (flag names,
                 * name skins) are stored under the name.
                 *
                 * nickSkinSeen keeps the last skin seen per name for places that only
                 * have a name (ghost cells / top players); it is never used for a cell.
                 * It belongs to the server: flushSkinsMap starts it over with customSkinsMap,
                 * and it starts over at 5000 names (_lmNickSkinSeenN) like the other skin memos.
                 *
                 * Fast path: skin id (or, without one, the name) already resolved.
                 */
                var seen = application.nickSkinSeen;
                if (!seen || !(application._lmNickSkinSeenN < 5000)) {
                    seen = application.nickSkinSeen = /** @type {Record<string, string>} */ ((Object.create(null)) as Record<string, string>);
                    application._lmNickSkinSeenN = 0;
                }
                /* #276 SKIN-R01: the map key each seen skin came from (the skin id, or the name for a name
                 * skin), so a name-only lookup judges its kind (custom / agar.io) and its current URL; it
                 * starts over with nickSkinSeen (_lmNickSkinSrcOf) */
                var seenSrc = application._lmNickSkinSrc;
                if (!seenSrc || application._lmNickSkinSrcOf !== seen) {
                    seenSrc = application._lmNickSkinSrc = Object.create(null) as Record<string, string>;
                    application._lmNickSkinSrcOf = seen;
                }
                var known = g ? application.customSkinsMap[g] : application.customSkinsMap[playerKey];
                if (known) {
                    if (y) {
                        if (!(playerKey in seen)) application._lmNickSkinSeenN++;
                        seen[playerKey] = known;
                        seenSrc[playerKey] = g || playerKey;
                    }
                    return;
                }

                var skinUrl = null;
                var isAnimated = false;
                var fromName = false;
                var cfgOrigin: { id: string; kind: 'map' | 'free' } | null = null;
                var skinRes = _lmSkinRes();
                var resolverCache = LM._lmVanillaResolver();

                /* 1. Direct HTTP/HTTPS skin URL (scheme in any case, as checkSkinURL and the skin
                 * resolver read it: "HTTPS://" is a URL too, #270 VIS-R08) */
                if (g && typeof g === 'string' && /^https?:\/\//i.test(g)) {
                    skinUrl = g;
                }
                /*
                 * 2-4. Explicit cell skin id (by LMexpress/engine/skinresolver.js classify): uploaded custom
                 * (skin_custom_*, %custom*, a number), level, premium/spine (VanillaSkinUrlMap). Must run
                 * BEFORE name-based flag/free fallbacks so a player named e.g. "usa" with an explicit
                 * official drawing keeps their drawing rather than the flag.
                 */
                else if (g && typeof g === 'string') {
                    var gKind = skinRes.classify(g);
                    if (gKind === 'custom') skinUrl = skinRes.custom(g);
                    else if (gKind === 'level') {
                        isAnimated = true;
                        skinUrl = skinRes.idUrl(g) || skinRes.level(g);
                        if (skinUrl) cfgOrigin = { id: g, kind: 'map' };
                    }
                    else if (gKind === 'premium' || gKind === 'spine') {
                        skinUrl = skinRes.idUrl(g);
                        if (skinUrl) cfgOrigin = { id: g, kind: 'map' };
                    }
                    if (!skinUrl) {
                        var cleanG = g.replace(/^%|^skin_/i, '').toLowerCase();
                        if (cleanG) {
                            if (resolverCache.flags[cleanG]) skinUrl = skinRes.flag(cleanG);
                            else if (resolverCache.free[cleanG]) {
                                skinUrl = skinRes.vanilla(resolverCache.free[cleanG]);
                                if (skinUrl) cfgOrigin = { id: cleanG, kind: 'free' };
                            }
                        }
                    }
                }
                /* 5-7. The name's own skin (flag, free name skin, an official skin of that name) when
                 * no explicit cell skin resolved (_lmNameVanillaSkin) */
                if (!skinUrl && y) {
                    var byName = LM._lmNameVanillaSkin(y);
                    if (byName) {
                        skinUrl = byName.url;
                        fromName = true;
                        if (byName.kind !== 'flag') cfgOrigin = { id: byName.id, kind: byName.kind };
                    }
                }

                if (skinUrl) {
                    var cfgKeys: string[] = [];
                    var colForCache = cellColor || '#000000';
                    if (fromName) {
                        /* the name decides this skin: same for everyone with that name. It never
                         * replaces a skin already set for the name (a teammate "bait" with a Legend
                         * custom skin showed the "bait" flag once his cell came with a skin id). */
                        if (y && application.customSkinsMap[y]) {
                            if (!(playerKey in seen)) application._lmNickSkinSeenN++;
                            seen[playerKey] = application.customSkinsMap[y];
                            seenSrc[playerKey] = y;
                            return;
                        }
                        /* cacheCustomSkin stores and loads it (core.registerSkin cached it again, as a
                         * custom skin, and kept every such name of every server in
                         * window.customskinsarray; the leaderboard handler then cached the last of
                         * them again as a custom skin, shown with agar.io skins off) */
                        if (isAnimated && !application.customSkinsCache.hasOwnProperty(skinUrl)) {
                            application.loadSkin(application.customSkinsCache, skinUrl, true);
                        }
                        if (y) {
                            window.lastusednameforskin = y;
                            application.cacheCustomSkin(y, colForCache, skinUrl, true);
                            _RE_CLAN_TAG.lastIndex = 0;
                            var _cnY = y.replace(_RE_CLAN_TAG, '').trim();
                            cfgKeys.push(y, y + '#000000', y + colForCache);
                            if (_cnY && _cnY !== y) cfgKeys.push(_cnY, _cnY + '#000000');
                        }
                        if (playerKey && playerKey !== y) {
                            application.cacheCustomSkin(playerKey, colForCache, skinUrl, true);
                            _RE_CLAN_TAG.lastIndex = 0;
                            var _cnP = playerKey.replace(_RE_CLAN_TAG, '').trim();
                            cfgKeys.push(playerKey, playerKey + '#000000', playerKey + colForCache);
                            if (_cnP && _cnP !== playerKey) cfgKeys.push(_cnP, _cnP + '#000000');
                        }
                    } else if (g) {
                        /* this cell's own skin: keyed strictly by the exact skin id (no nickname aliases) */
                        if (typeof application.registerSkinId === 'function') {
                            application.registerSkinId(g, skinUrl, skinUrl !== g, isAnimated);
                        } else {
                            var _resolvedG = application.checkSkinURL ? application.checkSkinURL(skinUrl) : skinUrl;
                            if (_resolvedG) {
                                if (typeof application._lmSkinSet === 'function') application._lmSkinSet(g, _resolvedG, skinUrl !== g);
                                else application.customSkinsMap[g] = _resolvedG;
                                if (application.loadSkin && !application.customSkinsCache.hasOwnProperty(_resolvedG)) {
                                    application.loadSkin(application.customSkinsCache, _resolvedG, isAnimated || undefined);
                                }
                            }
                        }
                        cfgKeys.push(g);
                    }
                    if (cfgOrigin && cfgKeys.length && typeof application._lmSkinMarkConfig === 'function') {
                        var markedUrl = application.checkSkinURL ? application.checkSkinURL(skinUrl) : skinUrl;
                        if (markedUrl) application._lmSkinMarkConfig(cfgKeys, markedUrl, cfgOrigin.id, cfgOrigin.kind);
                    }
                    if (y) {
                        if (!(playerKey in seen)) application._lmNickSkinSeenN++;
                        seen[playerKey] = skinUrl;
                        seenSrc[playerKey] = fromName ? y : (g as string);
                    }
                }
            } catch (eVanilla) {
                console.error('[OGARIO SKIN ERROR] Failed resolving skin for name/skin:', y, g, eVanilla);
            }
        },
        /* #276 SKIN-R13: a cell's skin was removed (an explicit empty skin): the name's observation goes when
         * that cell's previous skin id (prevSkin) gave it; one another cell or the name gave stays */
        _lmSeenRetire(y: string, cellColor: string | null | undefined, prevSkin: string) {
            var seen = application.nickSkinSeen, src = application._lmNickSkinSrc;
            if (!y || !seen || !src || application._lmNickSkinSrcOf !== seen) return;
            var playerKey = LM.gameMode === ":party" && cellColor ? y + cellColor : y;
            if (src[playerKey] !== prevSkin) return;
            delete seen[playerKey];
            delete src[playerKey];
            if (application._lmNickSkinSeenN > 0) application._lmNickSkinSeenN--;
        },
        /* window._lmVanillaSkinResolverCache: O(1) flag and free-skin indexes, built again only when
         * their sources or VanillaSkinUrlMap change; names: what each name gives (_lmNameVanillaSkin),
         * started over with the indexes and at 2000 names */
        _lmVanillaResolver(): LmVanillaSkinResolverCache {
            var resolverCache = window._lmVanillaSkinResolverCache;
            var flagSource = window.legendflags || (typeof legendflags !== 'undefined' ? legendflags : []);
            var freeSource = (window.FreeSkins as LmAgarConfigRows) || [];
            var vmap = window.VanillaSkinUrlMap || null;
            if (resolverCache &&
                resolverCache.flagSource === flagSource &&
                resolverCache.freeSource === freeSource &&
                resolverCache.flagsLength === flagSource.length &&
                resolverCache.freeLength === freeSource.length &&
                resolverCache.vmap === vmap) return resolverCache;
            resolverCache = {
                flagSource: flagSource,
                freeSource: freeSource,
                flagsLength: flagSource.length,
                freeLength: freeSource.length,
                vmap: vmap,
                flags: Object.create(null),
                free: Object.create(null),
                names: new Map()
            };
            for (var fi = 0; fi < flagSource.length; fi++) {
                resolverCache.flags[String(flagSource[fi]).toLowerCase()] = true;
            }
            for (var fs = 0; fs < freeSource.length; fs++) {
                var freeSkin = freeSource[fs];
                if (freeSkin && freeSkin['id'] && freeSkin['image']) {
                    resolverCache.free[String(freeSkin['id']).toLowerCase()] = freeSkin['image'];
                }
            }
            window._lmVanillaSkinResolverCache = resolverCache;
            return resolverCache;
        },
        /* The agar.io skin a name itself gives, the same for everyone with that name: a flag, a free
         * name skin (FreeSkins), else an official skin of that name (VanillaSkinUrlMap); null: none.
         * vanillaskins' name fallback, and application.customSkinKey's when a Legend Mod skin set for
         * the name is not shown (Custom skins off, a video with Video skins off). key: the URL as the
         * skins map keeps it (checkSkinURL). Kept per name on the resolver cache. */
        _lmNameVanillaSkin(y: string): LmNameVanillaSkin | null {
            var resolverCache = LM._lmVanillaResolver();
            var names = resolverCache.names;
            var hit = names.get(y);
            if (hit !== undefined) return hit;
            var skinRes = _lmSkinRes();
            var lowerName = LowerCase(y);
            var vmap = window.VanillaSkinUrlMap;
            var res: LmNameVanillaSkin | null = null;
            var url = '';
            if (lowerName && resolverCache.flags[lowerName]) {
                url = skinRes.flag(lowerName);
                if (url) res = { url: url, key: '', id: lowerName, kind: 'flag' };
            } else if (lowerName && resolverCache.free[lowerName]) {
                url = skinRes.vanilla(resolverCache.free[lowerName]);
                if (url) res = { url: url, key: '', id: lowerName, kind: 'free' };
            } else if (vmap) {
                var cleanY = lowerName || y.toLowerCase().trim();
                url = vmap[cleanY] || vmap['%' + cleanY] || '';
                if (url) res = { url: url, key: '', id: vmap[cleanY] ? cleanY : ('%' + cleanY), kind: 'map' };
            }
            if (res) res.key = (application.checkSkinURL ? application.checkSkinURL(res.url) : res.url) || '';
            if (names.size >= 2000) names.clear();
            names.set(y, res);
            return res;
        },
        //Sonia3 Adding three below functions
        /** @param {number} x @returns {number} */
        translateX(x: number): number {
            return this.mapMaxX - (x - this.mapMinX);
        },
        /** @param {number} x @returns {number} */
        translateY(x: number): number {
            return this.mapMaxY - (x - this.mapMinY);
        },
        /** @param {number} x @returns {number} */
        untranslateX(x: number): number {
            return 0 - (x - this.mapMaxX + this.mapMinX);
        },
        /** @param {number} x @returns {number} */
        untranslateY(x: number): number {
            return 0 - (x - this.mapMaxY + this.mapMinY);
        },
        /** @param {number} x @param {number} y @returns {number} the quadrant (0-3, 4: none) */
        calculatebgpi(x: number, y: number): number {
            var ofs = 150;
            //var ofs = 1;
            var calc = (x < this.mapMidX + ofs && x > this.mapMidX - ofs) || (y < this.mapMidY + ofs && y > this.mapMidY - ofs) ? 4 : x >= this.mapMidX && y < this.mapMidY ? 0 : x < this.mapMidX && y < this.mapMidY ? 1 : x < this.mapMidX && y >= this.mapMidY ? 2 : 3;
            //var calc = (x < this.mapOffsetX + ofs && x > this.mapOffsetX - ofs) || (y < this.mapOffsetY + ofs && y > this.mapOffsetY - ofs) ? 4 : x >= this.mapOffsetX && y < this.mapOffsetY ? 0 : x < this.mapOffsetX && y < this.mapOffsetY ? 1 : x < this.mapOffsetX && y >= this.mapOffsetY ? 2 : 3;
            if ((window.legendmod.lbgpi === 4 || calc === 4 || window.legendmod.lbgpi === calc) && window.legendmod.delstate < 0) {
                window.legendmod.lbgpi = calc;
                return calc;
            } else if (window.legendmod.lbgpi != calc) {
                window.legendmod.delstate = 0;
                window.legendmod.lbgpi = calc;
                return 4;
            } else {
                window.legendmod.lbgpi = calc;
                return 4;
            }
        },
        //https://github.com/NuclearC/agar.io-protocol
        megaFFAscore() {
            if (this.connectionIntegrity) {
                this.totalPlayerMass += this.playerMass
            }
        },
        /** @param {number} x1 @param {number} y1 @param {string} color1 @param {number} length
         * @param {string} sender @param {boolean} moreAnimation */
        sendWaves(x1: number, y1: number, color1: string, length: number, sender: string, moreAnimation: boolean) {
            var wave = /** @type {LmWave} the other fields are set below */ (({
                x: x1,
                y: y1
            }) as LmWave)
            wave.time = Date.now();
            wave.color = color1;
            wave.wavelength = length;
            wave.sender = sender
            wave.moreAnimation = moreAnimation
            this.Waves.push(wave)
        },
        /** @param {number} x1 @param {number} y1 @param {string} color1 @param {number} length
         * @param {string} sender @param {boolean} moreAnimation */
        changeWaves(x1: number, y1: number, color1: string, length: number, sender: string, moreAnimation: boolean) {
            if (this.Waves && this.Waves[0] && this.Waves[0].sender === sender) {
                this.Waves[0].x = x1
                this.Waves[0].y = y1
                this.Waves[0].color = color1;

                this.Waves[0].wavelength = length;
                this.Waves[0].moreAnimation = moreAnimation
            }
        },
    });
    window._lmCore_world_cell_updates = true;
})();
