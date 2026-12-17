// @ts-check
/* user-settings.js: the account settings packet (updateUserSettings) and the account skin links
 * (urlReplaces, getImg, getLink, createSkinsHTML).
 * Moved unchanged from LMexpress/engine/core/world/economy-handlers.js (#80 A3).
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);
    var application = window.application;

    window._lmMergeDescriptors(LM, {

        /** @param {Array<{ key?: number, valueString?: string, valueInt32?: number }>} s */
        updateUserSettings(s: Array<{ key?: number, valueString?: string, valueInt32?: number }>) {
            for (var i = 0; i < s.length; i++) {
                var key = s[i].key;
                switch (key) {
                    case 1:
                        var configuredUnequippedTag =
                            typeof window.getAgarUserSetting === 'function'
                                ? String(window.getAgarUserSetting('skinUnequippedTag', 'skin_empty') || 'skin_empty')
                                : 'skin_empty';
                        var rawSkinVal = s[i].valueString || '';
                        var skinVal = (rawSkinVal === 'skin_empty' || rawSkinVal === configuredUnequippedTag) ? '' : rawSkinVal;
                        var pendingRaw = window._lmSkinEquipId || '';
                        var pendingNorm = (pendingRaw === 'skin_empty' || pendingRaw === configuredUnequippedTag) ? '' : pendingRaw;
                        var curEquipEpoch = (LM && LM._lmAccountResponseEpoch) || 0;
                        var pendingEquipEpoch = window._lmSkinEquipEpoch;
                        var sameEquipEpoch = pendingEquipEpoch === undefined || pendingEquipEpoch === curEquipEpoch;
                        // Guard: if we recently sent an equip (opcode 80), and the
                        // server's opcode 81 response has a DIFFERENT skin, this is
                        // a stale response from the login settings sync racing
                        // against our equip request. Skip the overwrite and re-send.
                        var recentEquipAge = (window._lmSkinEquipTime) ? (Date.now() - window._lmSkinEquipTime) : Infinity;
                        var weJustEquipped = !!(pendingRaw && sameEquipEpoch && recentEquipAge >= 0 && recentEquipAge < 10000);

                        if (weJustEquipped && skinVal !== pendingNorm) {
                            /*
                             * Ignore an older server settings value while the requested skin
                             * is pending, but NEVER send another equip request from inside
                             * the server-response handler.
                             *
                             * Calling changeSkin() here creates an opcode 80 → opcode 81 →
                             * changeSkin() feedback loop and continuously resets
                             * _lmSkinEquipTime, preventing the 10s expiry from ever firing.
                             */
                            var mismatchLogTime = Date.now();
                            if (!window._lmLastSkinMismatchLogAt || mismatchLogTime - window._lmLastSkinMismatchLogAt >= 1000) {
                                window._lmLastSkinMismatchLogAt = mismatchLogTime;
                                console.warn('[SKIN] Ignoring stale server skin response. Server=' + rawSkinVal + ', pending=' + pendingRaw + ', elapsed=' + recentEquipAge + 'ms. No recursive resend.');
                            }
                            break;
                        }

                        // Server confirmed our skin, or pending expired / no pending — clear any pending marker
                        if (pendingRaw) {
                            if (weJustEquipped) {
                                console.log('[SKIN] Server confirmed equip: ' + rawSkinVal + ' (' + recentEquipAge + 'ms)');
                            }
                            window._lmSkinEquipId = null;
                            window._lmSkinEquipTime = 0;
                            window._lmLastSkinMismatchLogAt = 0;
                            window._lmSkinEquipEpoch = undefined;
                        }

                        window.serverEquippedSkinId = skinVal;
                        /* Expanding Land: the join packet (<%skin>nick) and the own-skin lookup read
                         * UserVanillaSkin, which only the agar.io raw login parse set. Custom skins: none,
                         * the server applies the equipped one when the join carries no skin. */
                        if (LM.isLegendWorld || this.serverType === 'expandingland') {
                            if (!skinVal) {
                                window.UserVanillaSkin = null;
                            } else {
                                var _elVs = String(skinVal).replace(/^skin_/, '').replace(/\W+/g, '');
                                window.UserVanillaSkin = (_elVs && _elVs !== 'empty' && _elVs.indexOf('custom') === -1) ? _elVs : null;
                            }
                        }
                        if (!skinVal) {
                            try { localStorage.removeItem('equippedSkinId'); } catch (e) { }
                            try { localStorage.removeItem('equippedSkinImage'); } catch (e) { }
                        } else {
                            /* a full or blocked storage must not stop the shop and preview updates below;
                             * another skin's image goes with its id (the shop looks the new one up,
                             * syncEquippedSkinFromServer) (#146 LM-CONCEPT-SKIN-03) */
                            try {
                                if (localStorage.getItem('equippedSkinId') !== skinVal) localStorage.removeItem('equippedSkinImage');
                                localStorage.setItem('equippedSkinId', skinVal);
                            } catch (e) { }
                        }
                        if (window._lmHooks) window._lmHooks.emit('equippedSkinChanged', undefined); /* modules/shop follows (DEP-D3a) */
                        try { _lmVanillaPreviewSync(); } catch (e) { }
                        break;
                    case 2:
                        //stop moving on relise (1,0)
                        break;
                    case 3:
                        //direction on touch (1,0)
                        break;
                    case 4:
                        //touch button position (string)
                        break;
                    case 5:
                        //show mass (1,0)
                        break;
                    case 6:
                        //show arrow(to cursor) (1,0)
                        break;
                    case 7:
                        //dark theme (1,0)
                        break;
                    case 8:
                        //show level (1,0)
                        break;
                    case 9:
                        //language (string)
                        break;
                    case 10:
                        //game sounds (1,0)
                        break;
                    case 11:
                        //menu sounds (1,0)
                        break;
                    case 12:
                        //show quest (1,0)
                        break;
                    case 13:
                        //show quest (1,0)
                        if (this.user) this.user.showOnline = s[i].valueInt32; //FIX IT
                        break;
                    default:
                        console.log("unknown settings", s[i])
                }
            }
        },
        urlReplaces: {},
        /**
         * @param {string} url
         * @param {string} name
         * @param {(img: HTMLImageElement) => void} callback
         * @param {number=} tryIndex
         */
        getImg(url: string, name: string, callback: (img: HTMLImageElement) => void, tryIndex?: number) {
            const app = this;
            /* the places to try come from LMexpress/engine/skinresolver.js, the same list loadSkin uses (it
             * used to turn any failed legendmod.ml URL into a vanilla skin URL by file name only) */
            var res = _lmSkinRes().resolve(url);
            var cands = res && res.cands && res.cands.length ? res.cands : [url];
            var at = tryIndex || 0;
            var src = cands[at] || url;
            var img = new Image();
            /* same rules as loadSkin's network path (see there): imgur and www.legendmod.ml
             * support CORS; jimboy3100.github.io is requested on www.legendmod.ml directly */
            var _srGet = _lmSkinRes();
            var _isOff = typeof _srGet.isOfficialCustomUrl === 'function' && _srGet.isOfficialCustomUrl(src);
            var _srcHost = (src.replace(/^[a-z]+:\/\/([^/:?#]+).*$/i, '$1') || '').toLowerCase();
            var isCorsBlocked = !_isOff && (_srcHost === 'agario.miniclippt.com' || _srcHost.endsWith('.agario.miniclippt.com'));
            if (isCorsBlocked) {
                img.referrerPolicy = 'no-referrer';
            } else {
                img.crossOrigin = 'anonymous';
                if (src.includes('imgur.com')) img.referrerPolicy = 'no-referrer';
            }
            img.setAttribute("alt", name);
            img.onload = function () {
                if ((/** @type {HTMLImageElement} */ (((this)) as HTMLImageElement)).complete && (/** @type {HTMLImageElement} */ (((this)) as HTMLImageElement)).width && (/** @type {HTMLImageElement} */ (((this)) as HTMLImageElement)).height) {
                    callback(img);
                }
            };
            img.onerror = function () {
                var newURL = cands[at + 1];
                if (!newURL) {
                    if (application.brokenSkins && !application.brokenSkins.hasOwnProperty(url)) {
                        application.brokenSkins[url] = 1;
                    }
                    return null;
                }
                app.urlReplaces[url] = newURL;
                var _lmOwnSkin = app.user && app.user.skins && app.user.skins[url];
                if (_lmOwnSkin) {
                    _lmOwnSkin['url'] = newURL;
                }
                app.getImg(url, name, callback, at + 1);
                return newURL;
            };
            img.src = src.indexOf('https://jimboy3100.github.io/') === 0
                ? 'https://www.legendmod.ml/' + src.slice('https://jimboy3100.github.io/'.length)
                : src;
        },
        /**
         * @param {string | null | undefined} link
         * @returns {[string, string] | void}
         */
        getLink(link: string | null | undefined): [string, string] | void {
            var type = "premium";
            if (link != null) {

                if ((/** @type {{ includes?: unknown }} */ (((/** @type {unknown} */ ((((link))) as unknown))) as { includes?: unknown })).includes && link.includes("custom_")) {
                    type = "custom";
                    return [window.LM_CUSTOM_SKINS_CDN + "/" + link + ".png", type];
                } else if ((/** @type {{ includes?: unknown }} */ (((/** @type {unknown} */ ((((link))) as unknown))) as { includes?: unknown })).includes && link.includes("_level_")) {
                    type = "potion";
                    /* the configuration's picture (VanillaSkinUrlMap), else the base skin's name (LMexpress/engine/skinresolver.js) */
                    return [_lmSkinRes().idUrl(link) || _lmSkinRes().level(link), type];
                } else if (window.VanillaSkinUrlMap) {
                    var mapKey = link.replace('skin_', '%');
                    var mapUrl = window.VanillaSkinUrlMap[mapKey]
                        || window.VanillaSkinUrlMap[mapKey.toLowerCase()]
                        || window.VanillaSkinUrlMap[link]
                        || window.VanillaSkinUrlMap[link.toLowerCase()];
                    if (mapUrl) { return [mapUrl, type]; }
                }
            }
        },
        createSkinsHTML() {
            const s = this.user && this.user.skins;
            $("#player-skins").html(``);
            if (!s || typeof s !== 'object') return;
            /* Image callbacks of an earlier call must not append after this clear. */
            var app = this;
            var gen = this._skinsHtmlGen = (this._skinsHtmlGen || 0) + 1;
            var pending: HTMLImageElement[] = [];
            var flushScheduled = false;
            var flush = function () {
                flushScheduled = false;
                if (gen !== app._skinsHtmlGen || !pending.length) {
                    pending.length = 0;
                    return;
                }
                var batch = pending;
                pending = [];
                var $skins = $("#player-skins");
                var host = $skins && $skins[0];
                if (host && typeof document !== 'undefined' && typeof document.createDocumentFragment === 'function') {
                    var frag = document.createDocumentFragment();
                    for (var j = 0; j < batch.length; j++) {
                        frag.appendChild(batch[j]);
                    }
                    host.appendChild(frag);
                } else {
                    $skins.append(batch);
                }
            };
            /** @param {HTMLImageElement} img */
            var callback = function (img: HTMLImageElement) {
                if (gen !== app._skinsHtmlGen) return;
                try { img.decoding = 'async'; } catch (_e) {}
                (/** @type {{ style: unknown }} */ (((/** @type {unknown} */ ((((img))) as unknown))) as { style: unknown })).style = "display:inline-block;width:100px;height:100px;border-radius: 50px;";
                pending.push(img);
                if (!flushScheduled) {
                    flushScheduled = true;
                    Promise.resolve().then(flush);
                }
            };
            var seen = /** @type {Record<string, boolean>} */ (Object.create(null) as Record<string, boolean>);
            var seenUrl = /** @type {Record<string, boolean>} */ (Object.create(null) as Record<string, boolean>);
            for (var [, value] of Object.entries<LmOwnedSkinItem & { url?: string } | null | undefined>(s)) {
                if (!value || !value.productId) continue;
                /* Skip duplicates (skins are dual-keyed by URL and productId; a replaced
                 * lower level keeps its old productId key but has the same url) */
                if (seen[value.productId]) continue;
                seen[value.productId] = true;
                if (value.url && seenUrl[value.url]) continue;
                if (value.url) seenUrl[value.url] = true;
                if (value.url) {
                    this.getImg(value.url, value.productId, callback);
                }
            }
        }
    });
    window._lmCore_user_settings = true;
})();
