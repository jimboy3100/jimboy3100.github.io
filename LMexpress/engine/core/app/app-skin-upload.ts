// @ts-check
/* app-skin-upload.js — Skin metadata and custom skin upload (generateStrictFooter, parseSkinMeta,
 * uploadCustomSkin, setupSkinUploadInterface) with the one XML escaper of their closure
 * (_lmEscapeSkinXml), the account request APIs, sendProto, application.init and, after the merge, the
 * application.user accessor.
 * Moved unchanged out of LMexpress/engine/core/app/app-chat-upload.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-targeting.js, so the application object
 * keeps its member order.
 */
(function () {
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var Settings = window.Settings;
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {

        // --- 1. STRICT PROTOCOL HANDLER (VER 4.4 - FINAL) ---
        writeVarint(value) {
            var v = (typeof value === 'number' && isFinite(value) && value >= 0) ? (value >>> 0) : 0;
            return encodeProtoVarint(v);
        },
        /* The <integer> colour of a custom skin's metadata (0xRRGGBB, as agar.io's own editor writes it), the
         * one writer for generateStrictFooter and uploadCustomSkin: a full #RRGGBB (the # optional), else
         * orange #E05A00. Black is written as 1 (#000001): agar.io's desktop client reads the colour with
         * Haxe Std.parseInt twice (agario/mc/agario.js addCustomSkin: Std.parseInt(obj.color) on the number
         * its plist reader gave), and for the number 0 that call throws (HxOverrides.cca(0, 1): a number
         * has no charCodeAt), so a skin with colour 0 never reached its skin list and was not shown on PC
         * (#271). agar.io's editor never writes 0 (its darkest border is #C3C3C3). */
        skinMetaColorInt(colorHex) {
            var hex = application.skinMetaColorHex(colorHex);
            return hex ? parseInt(hex.slice(1), 16) : 14703104;
        },
        /* #271: the colour the metadata gets for a full #RRGGBB (the # optional), as '#RRGGBB' (black: '#000001', see
         * above); '' when it is not one. The uploader shows it before an upload, and an upload refuses '' */
        skinMetaColorHex(colorHex) {
            var hex = typeof colorHex === 'string' ? colorHex.trim().replace(/^#/, '') : '';
            if (!/^[0-9a-fA-F]{6}$/.test(hex)) return '';
            hex = hex.toUpperCase();
            return '#' + (hex === '000000' ? '000001' : hex);
        },
        generateStrictFooter(name, colorHex) {
            var colorInt = application.skinMetaColorInt(colorHex);
            const timestamp = 1766099274; // Matches your sniffer
            var rawName = typeof name === 'string' ? name.replace(/[^\x20-\x7E]/g, "").substring(0, 15) : "";
            if (rawName.trim() === "") rawName = "test";
            const safeName = _lmEscapeSkinXml(rawName);

            // BUILDING XML EXACTLY AS SNIFFED (DO NOT ADD EXTRA SPACES)
            const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
                '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n' +
                '<plist version="1.0">\n' +
                '<dict>\n' +
                '\t<key>name</key>\n' +
                '\t<string>' + safeName + '</string>\n' +
                '\t<key>color</key>\n' +
                '\t<integer>' + colorInt + '</integer>\n' +
                '\t<key>indexedSubscriptions</key>\n' + /* i18n-ok: Apple plist keys sent to the server */
                '\t<array/>\n' +
                '\t<key>creationDate</key>\n' + /* i18n-ok: Apple plist keys sent to the server */
                '\t<integer>' + timestamp + '</integer>\n' +
                '</dict>\n' +
                '</plist>';

            let xmlBytes = typeof TextEncoder !== 'undefined'
                ? Array.from(new TextEncoder().encode(xml))
                : [];
            if (!xmlBytes.length && xml.length) {
                for (let i = 0; i < xml.length; i++) xmlBytes.push(xml.charCodeAt(i) & 0xFF);
            }

            const xmlLenVarint = this.writeVarint(xmlBytes.length);

            // Result is [Tag 18][Length][XML Data]
            let footerField = [18];
            footerField.push(...xmlLenVarint);
            footerField.push(...xmlBytes);
            return footerField; // This is a standard Array
        },
        /* ─── §4.20b Soft Purchase (DNA buy) ─── */
        softPurchase(purchaseId, target) {
            /* #236: a Multibox account's purchase, only after the roster's explicit confirmation of that
             * account, product and price (app-multibox-roster.js _lmMbEcoConfirm), on its own socket */
            if (target) return !!purchaseId && this.sendProto(70, { softPurchaseRequestField: { purchaseId: purchaseId } }, target);
            console.log("[LM] Soft Purchase — id: " + purchaseId);
            if (typeof window.lmAccountReady !== 'function' || !window.lmAccountReady()) {
                if (window.toastr) window.toastr.error(_lmG1tag('game1.tag.error', 'game1.buy.login'));
                return false;
            }
            if (!purchaseId) {
                if (window.toastr) window.toastr.error(_lmG1tag('game1.tag.error', 'game1.buy.noId'));
                return false;
            }
            if (window.mesega) {
                try {
                    var buffer = window.mesega.encode({
                        contentType: 1,
                        uncompressedData: {
                            type: 70,
                            softPurchaseRequestField: {
                                purchaseId: purchaseId
                            }
                        }
                    }).finish();

                    if (
                        window.core &&
                        typeof window.core.proxyMobileData === 'function' &&
                        window.core.proxyMobileData(buffer) === true
                    ) {
                        try {
                            console.log("%c[LM] SUCCESS: Sent soft purchase request (" + buffer.length + " bytes) for " + purchaseId, "color: #00FF00;");
                            if (window.toastr) {
                                window.toastr.info(_lmG1tag('game1.tag.server', 'game1.buy.sent', [_lmG1e(String(purchaseId).replace('com.miniclip.agar.io.', ''))]));
                            }
                        } catch (_) {}
                        return true;
                    } else {
                        if (window.toastr) window.toastr.error(_lmG1tag('game1.tag.error', 'game1.buy.notConnected'));
                        return false;
                    }
                } catch (e) {
                    console.error("[LM] Protobuf encode error (soft purchase):", e);
                    try {
                        if (window.toastr) window.toastr.error(_lmG1tag('game1.tag.error', 'game1.buy.encodeFailed', [_lmG1e(/** @type {Error} */ ((e) as Error).message)])); /* a thrown value, read like an Error */
                    } catch (_) {}
                    return false;
                }
            } else {
                if (window.toastr) window.toastr.error(_lmG1tag('game1.tag.error', 'game1.buy.protocolRefresh'));
                return false;
            }
        },
        /* ─── §4.20c Protocol Automation Helpers ─── */
        claimGifts(giftIds, meta) {
            if (!giftIds || !giftIds.length) return false;
            var lm = window.legendmod;
            var curSock = lm ? lm.socket : null;
            if (!curSock) return false;
            var curSeq = lm ? (lm._connectSeq || 0) : 0;
            var curEpoch = lm ? (lm._lmAccountResponseEpoch || 0) : 0;
            var curOwner = lm && typeof lm._lmAccountResponseContext === 'function' ? lm._lmAccountResponseContext() : null;
            var prevPend = window._lmGiftClaimPending || null;
            if (prevPend) {
                /* #229 E1: a claim the server has not answered in 30 s (or a clock that went back) counts as
                 * failed, so it no longer blocks a new claim until a reconnect; its late answer, if any,
                 * still updates the wallet through updateProducts */
                var pendAge = Date.now() - (prevPend.at || 0);
                if ((prevPend.sock !== undefined && (prevPend.sock !== curSock || (prevPend.seq || 0) !== curSeq)) || pendAge < 0 || pendAge >= 30000) {
                    window._lmGiftClaimPending = null;
                } else {
                    return false;
                }
            }
            var pend: NonNullable<Window['_lmGiftClaimPending']> = {
                from: meta ? meta.from : undefined,
                at: Date.now(),
                list: meta && 'list' in meta ? meta.list : window._lmUserGifts,
                sock: curSock,
                seq: curSeq,
                epoch: curEpoch,
                ownerCurrent: curOwner
            };
            if (meta && Array.isArray(meta.items)) pend.items = meta.items;
            window._lmGiftClaimPending = pend;
            var sent = this.sendProto(100, { claimGiftsRequestField: { giftIds: giftIds } }) === true;
            if (!sent) {
                if (window._lmGiftClaimPending === pend) window._lmGiftClaimPending = null;
                return false;
            }
            return true;
        },
        brewPotion(slot, target) {
            return this.sendProto(122, { brewPotionForSlotRequestField: { slot: parseInt(/** @type {string} */ ((slot) as string), 10) } }, target); /* a number works too: parseInt reads its text */
        },
        openPotion(slot, isUserAction, target) {
            var n = parseInt(/** @type {string} */ ((slot) as string), 10); /* a number works too: parseInt reads its text */
            if (!Number.isInteger(n) || n < 1 || n > 3) return false;
            /* #236: a Multibox account's open: its own socket; its one pending open is its economy's
             * (economy-handlers.js lmUnitEcoSend), not P1's queue below */
            if (target) return this.sendProto(124, { openPotionForSlotRequestField: { slot: n } }, target);
            /* #146 RA-17-02: bound queue to <=3 unique slots, socket+epoch+owner scoped; reserve before send and refuse behind expired/stale head. */
            var now = Date.now();
            var lm = window.legendmod;
            var curSock = lm ? lm.socket : null;
            if (!curSock) return false;
            var curSeq = lm ? (lm._connectSeq || 0) : 0;
            var curEpoch = lm ? (lm._lmAccountResponseEpoch || 0) : 0;
            var curOwner = lm && typeof lm._lmAccountResponseContext === 'function' ? lm._lmAccountResponseContext() : null;
            var q = ((window._lmPotionOpens || []) as LmPotionOpenEntry[]).filter(function (o) {
                return o && (o.sock === undefined || (o.sock === curSock && (o.seq || 0) === curSeq));
            });
            if (q.some(function (o) {
                return (o.ownerCurrent && !o.ownerCurrent()) || (o.epoch !== undefined && o.epoch !== curEpoch) || (now - o.at < 0) || (now - o.at >= 15000);
            })) return false;
            if (q.length >= 3 || q.some(function (o) { return o.slot === n; })) return false;
            var entry: LmPotionOpenEntry = { slot: n, at: now, user: isUserAction !== false, sock: curSock, seq: curSeq, epoch: curEpoch, ownerCurrent: curOwner };
            q.push(entry);
            window._lmPotionOpens = q;
            var sent = this.sendProto(124, { openPotionForSlotRequestField: { slot: n } }) === true;
            if (!sent) {
                var curQ = window._lmPotionOpens;
                if (Array.isArray(curQ)) {
                    var idx = curQ.indexOf(entry);
                    if (idx >= 0) curQ.splice(idx, 1);
                }
            }
            return sent;
        },
        activateTimedEvent(eventId, target) {
            console.log("[LM] Activate Timed Event: " + eventId);
            return this.sendProto(110, { activateTimedEventRequestField: { eventId: eventId } }, target);
        },
        activateQuest(productId, target) {
            console.log("[LM] Activate Quest: " + productId);
            if (window._lmRoomShopOff && window._lmRoomShopOff()) return false;
            /* silent: it runs on its own from the wallet, also on every server change */
            return this.sendProto(114, { activateQuestRequestField: { productId: productId } }, target);
        },
        activateBoost(productId, target) {
            console.log("[LM] Activate Boost: " + productId);
            if (window._lmRoomShopOff && window._lmRoomShopOff()) return false;
            /* #236: a Multibox account's activation shows in the roster, not as P1's notice */
            if (!target) toastr.info('<b>[' + _lmG1e(lmT('game1.tag.server')) + ']:</b> ' + _lmTH('activatingBoost', 'Activating boost...'));
            return this.sendProto(112, { activateBoostRequestField: { productId: productId } }, target);
        },
        requestAdRewardToken() {
            console.log("[LM] Requesting Ad Reward Token...");
            return this.sendProto(185, { genericVideoAdRewardTokenRequestField: {} });
        },
        inspectUserStats(userId) {
            if (!userId) return false;
            console.log("[LM] Inspect User Stats for: " + userId);
            return this.sendProto(82, { userStatsRequestField: { userId: userId } });
        },
        sendGifts(giftIds) {
            if (!giftIds || !giftIds.length) return false;
            console.log("[LM] Send Gifts: " + giftIds);
            return this.sendProto(102, { sendGiftsField: { giftIds: giftIds } });
        },
        consumeGiftRequests(requestIds) {
            if (!requestIds || !requestIds.length) return false;
            console.log("[LM] Consume Gift Requests: " + requestIds);
            return this.sendProto(103, { consumeRequestsField: { requestIds: requestIds } });
        },
        requestGifts(giftIds) {
            if (!giftIds || !giftIds.length) return false;
            console.log("[LM] Request Gifts: " + giftIds);
            return this.sendProto(104, { requestGiftsField: { giftIds: giftIds } });
        },
        openPotionForProduct(productId) {
            if (!productId) return false;
            console.log("[LM] Open Potion for Product: " + productId);
            return this.sendProto(120, { openPotionForProductRequestField: { productId: productId } });
        },
        activateRewardLink(token) {
            if (!token) return false;
            console.log("[LM] Activate Reward Link: " + token);
            toastr.info(_lmG1tag('game1.tag.server', 'game1.buy.rewardLink'));
            return this.sendProto(183, { activateRewardLinkRequestField: { token: token } });
        },
        activateUserRewards(rewardsFor) {
            /* Official activate_user_rewards_request has one field, rewards_for
             * (1 = progressive_video); there are no reward ids. */
            var forValue = Number(rewardsFor) || 1;
            console.log("[LM] Activate User Rewards for:", forValue);
            return this.sendProto(117, { activateUserRewardsRequestField: { __for: forValue } });
        },
        requestLeaguesInfo(type) {
            var reqType = type || 1;
            window._leaguesRequestType = reqType; // Track: 1=current, 2=last week
            console.log("[LM] Request Leagues Info — type: " + reqType);
            var leaguesSent = this.sendProto(130, { userLeaguesInfoRequestField: { leagueRequestType: reqType } });
            /* Like the official LeaguesModel, the next 131 (or 22) answers the oldest
             * pending request; remember which week each one asked for. */
            if (leaguesSent) window._lmTakePendingLeagueRequest(0, reqType);
            return leaguesSent;
        },
        updateLeaguesPass(data) {
            console.log("[LM] Update Leagues Pass:", data);
            return this.sendProto(132, { userLeaguesPassUpdateField: data || {} });
        },
        sendFacebookInvite(friendIds) {
            if (!friendIds || !friendIds.length) return false;
            console.log("[LM] Send Facebook Invite to:", friendIds);
            /* official field: repeated string facebookIds = 1 (undeclared fields were dropped by encode) */
            return this.sendProto(146, { userPartyFacebookInviteField: { facebookIds: friendIds } });
        },
        requestFriendListUpdate() {
            /* 147 is server push only: the official client never sends it (it registers no
             * friend or party handler at all). Replay the last pushed list instead. */
            var cached = window._friendListData;
            if (cached) {
                try { document.dispatchEvent(new CustomEvent('friendListUpdate', { detail: cached })); } catch (e) { }
                return true;
            }
            console.log("[LM] No friend list pushed by the server yet (147)");
            return false;
        },
        sendAutomationUpdate(eventFinished) {
            console.log("[LM] Send Automation Update — eventFinished: " + eventFinished);
            return this.sendProto(160, { automationRequestUpdateField: { eventFinished: eventFinished || "" } });
        },
        sendActionCountersUpdate(counters) {
            console.log("[LM] Send Action Counters Update:", counters);
            return this.sendProto(170, { actionCountersUpdateField: counters || {} });
        },
        sendAbTestGroupsUpdate(groups) {
            console.log("[LM] Send A/B Test Groups Update:", groups);
            return this.sendProto(171, { userAbTestGroupsUpdateField: groups || {} });
        },
        /* ─── §4.20k Parse Plist XML Metadata ─── */
        parseSkinMeta(metaXmlString) {
            if (!metaXmlString) return null;
            try {
                /** @type {LmSkinMeta} */
                var metaObj: LmSkinMeta = {};
                var nameMatch = metaXmlString.match(/<key>name<\/key>\s*<string>(.*?)<\/string>/i);
                if (nameMatch) metaObj.name = nameMatch[1];

                var colorMatch = metaXmlString.match(/<key>color<\/key>\s*<integer>(\d+)<\/integer>/i);
                if (colorMatch) {
                    var colorInt = parseInt(colorMatch[1], 10);
                    metaObj.color = colorInt;
                    metaObj.colorHex = '#' + ('000000' + colorInt.toString(16)).slice(-6).toUpperCase();
                }

                var dateMatch = metaXmlString.match(/<key>creationDate<\/key>\s*<integer>(\d+)<\/integer>/i);
                if (dateMatch) {
                    var dateSec = parseInt(dateMatch[1], 10);
                    metaObj.creationDate = new Date(dateSec * 1000).toLocaleString();
                }

                return metaObj;
            } catch (e) {
                console.warn("[LM] Error parsing skin metadata plist:", e);
                return null;
            }
        },
        sendProto(type, payload, target) {
            /* Private rooms keep no economy: timed events (hourly bonus, daily quest, potion
             * skip-brew), boosts, quests and user rewards are not sent there (the room ignores them). */
            if ((type === 110 || type === 112 || type === 114 || type === 117) && window._lmInPrivateRoom && window._lmInPrivateRoom()) {
                console.log("[LM] Account request " + type + " not sent: private room (nothing is saved).");
                return false;
            }
            /* #236: a Multibox account's (P2-P6) own request, on its own socket and only after its own
             * login was answered there (Spect _lmAccountReady); P1's connection is not used. Silent: the
             * roster shows what happened (economy-handlers.js lmUnitEcoSend). */
            if (target) {
                if (typeof target._lmAccountReady !== 'function' || !target._lmAccountReady() || !window.mesega) return false;
                try {
                    return target._lmSendProto102(window.mesega.encode({ contentType: 1, uncompressedData: Object.assign({ type: type }, payload) }).finish()) === true;
                } catch (eTarget) {
                    return false;
                }
            }
            /* Account request on an official connection before the login was
             * confirmed: the server can drop the session (packet not authorized). */
            if (!window.lmAccountReady()) {
                console.warn("[LM] Account request " + type + " skipped: login not confirmed on this connection yet.");
                return false;
            }
            if (!window.mesega) {
                toastr.error(_lmG1tag('game1.tag.error', 'game1.buy.protocol'));
                return false;
            }
            if (!window.core || !window.core.proxyMobileData) {
                toastr.error(_lmG1tag('game1.tag.error', 'game1.buy.notConnected'));
                return false;
            }
            try {
                var buffer = window.mesega.encode({
                    contentType: 1,
                    uncompressedData: Object.assign({ type: type }, payload)
                }).finish();
                /* #146 RA-17-02/03: a refused transport must not create pending account work. */
                return window.core.proxyMobileData(buffer) === true;
            } catch (e) {
                console.error("[LM] Protobuf encode error (type " + type + "):", e);
                toastr.error(_lmG1tag('game1.tag.error', 'game1.buy.encodeError', [_lmG1e(/** @type {Error} */ ((e) as Error).message)])); /* a thrown value, read like an Error */
                return false;
            }
        },
        /* ─── §4.21 Skin Upload (Autonomous — always uses mesega protobuf) ─── */
        uploadCustomSkin(imageUint8Array, skinName, skinColorHex) {
            console.log(
                "[LM] Upload Started. Name: " +
                skinName +
                " Image Size: " +
                (imageUint8Array ? imageUint8Array.length : 0) +
                " bytes"
            );

            /* ── Pre-flight: basic argument validation ── */
            /* #271: a paid upload takes only a full #RRGGBB border colour, never a default in place of another value */
            if (!application.skinMetaColorHex(skinColorHex)) {
                toastr.error(_lmG1tag('game1.tag.skin', 'lmx.sd.hexInvalid'));
                return false;
            }
            if (
                !imageUint8Array ||
                !(imageUint8Array instanceof Uint8Array) ||
                !imageUint8Array.length
            ) {
                toastr.error(
                    _lmG1tag('game1.tag.skin', 'game1.skin.noData')
                );
                return false;
            }

            /*
             * The Agar.io game server drops the WebSocket (close 1006) when
             * one message is larger than about 32KB. Measured 2026-11-18:
             * 32,278 bytes accepted, 32,790 bytes cut. The exact packet size
             * is checked again below, before any token is bought.
             */
            var LM_AGAR_MAX_MESSAGE_BYTES = 32256;
            /* Expanding Land (LegendWorld) reads each frame into an 8192-byte buffer
             * and closes the socket for anything larger (net.c RECV_BUF_SIZE). */
            var _lmSkinServerName = "Agar.io";
            if (window.legendmod && window.legendmod.isLegendWorld) {
                LM_AGAR_MAX_MESSAGE_BYTES = 8100;
                _lmSkinServerName = "Expanding Land";
            }

            if (imageUint8Array.length > LM_AGAR_MAX_MESSAGE_BYTES) {
                toastr.error(
                    _lmG1tag('game1.tag.skin', 'game1.skin.tooBig', [(imageUint8Array.length / 1024).toFixed(1), _lmSkinServerName, Math.floor(LM_AGAR_MAX_MESSAGE_BYTES / 1024)])
                );
                return false;
            }

            if (imageUint8Array.length < 33) {
                toastr.error(
                    _lmG1tag('game1.tag.skin', 'game1.skin.tooSmall', [imageUint8Array.length])
                );
                return false;
            }

            /* ── PNG signature check ── */
            var pngSignature = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
            for (var si = 0; si < pngSignature.length; si++) {
                if (imageUint8Array[si] !== pngSignature[si]) {
                    console.error(
                        "[SKIN] Invalid PNG signature:",
                        Array.from(imageUint8Array.slice(0, 8))
                    );
                    toastr.error(
                        _lmG1tag('game1.tag.skin', 'game1.skin.notPng')
                    );
                    return false;
                }
            }

            /* ── IHDR validation (bytes 8–24 after 8-byte signature) ── */
            var ihdrView = new DataView(
                imageUint8Array.buffer,
                imageUint8Array.byteOffset,
                imageUint8Array.byteLength
            );

            /* First chunk must be IHDR: 4-byte length + "IHDR" */
            var ihdrChunkType = String.fromCharCode(
                imageUint8Array[12],
                imageUint8Array[13],
                imageUint8Array[14],
                imageUint8Array[15]
            );

            if (ihdrChunkType !== "IHDR" || ihdrView.getUint32(8, false) !== 13) {
                toastr.error(
                    _lmG1tag('game1.tag.skin', 'game1.skin.firstChunk', [_lmG1e(ihdrChunkType)])
                );
                return false;
            }

            var pngWidth = ihdrView.getUint32(16, false);
            var pngHeight = ihdrView.getUint32(20, false);
            var pngBitDepth = imageUint8Array[24];
            var pngColorType = imageUint8Array[25];
            var pngCompression = imageUint8Array[26];
            var pngFilter = imageUint8Array[27];
            var pngInterlace = imageUint8Array[28];

            console.log(
                "[SKIN] IHDR: " + pngWidth + "x" + pngHeight +
                " bitDepth=" + pngBitDepth +
                " colorType=" + pngColorType
            );

            if (pngWidth !== 512 || pngHeight !== 512) {
                toastr.error(
                    _lmG1tag('game1.tag.skin', 'game1.skin.size', [pngWidth + 'x' + pngHeight])
                );
                return false;
            }

            /*
             * PNG color type 3 = indexed/palette (PNG8).
             * The Agar.io server requires this exact type.
             */
            if (pngColorType !== 3) {
                var colorTypeName = {
                    0: "Greyscale",
                    2: "Truecolor (RGB)",
                    4: "Greyscale+Alpha",
                    6: "Truecolor+Alpha (RGBA)"
                }[pngColorType] || ("Unknown (" + pngColorType + ")");

                toastr.error(
                    _lmG1tag('game1.tag.skin', 'game1.skin.colorType', [colorTypeName])
                );
                return false;
            }

            if (
                pngBitDepth !== 1 &&
                pngBitDepth !== 2 &&
                pngBitDepth !== 4 &&
                pngBitDepth !== 8
            ) {
                toastr.error(
                    _lmG1tag('game1.tag.skin', 'game1.skin.bitDepth', [pngBitDepth])
                );
                return false;
            }

            if (pngCompression !== 0 || pngFilter !== 0 || (pngInterlace !== 0 && pngInterlace !== 1)) {
                toastr.error(
                    _lmG1tag('game1.tag.skin', 'game1.skin.notPng')
                );
                return false;
            }

            /* ── Walk PNG chunks: validate PLTE, warn on tRNS ── */
            var paletteEntries = 0;
            var hasTRNS = false;
            var chunkOffset = 8; /* after 8-byte signature */
            /* the image data (IDAT, after the palette) and the closing IEND with nothing after it are
             * required, and the palette is whole entries that the bit depth can index: bytes without
             * their image, or a palette of 4 bytes or of 3 entries at depth 1, went on to the account,
             * token and upload steps (#146 LM-ENC-02) */
            var plteBytes = -1, hasIDAT = false, idatState = 0, idatFirst = false, hasIEND = false;
            var isPngAsciiLetter = function (b: number): boolean {
                return (b >= 65 && b <= 90) || (b >= 97 && b <= 122);
            };

            while (chunkOffset + 12 <= imageUint8Array.length) {
                var chunkLen = ihdrView.getUint32(chunkOffset, false);
                var b0 = imageUint8Array[chunkOffset + 4];
                var b1 = imageUint8Array[chunkOffset + 5];
                var b2 = imageUint8Array[chunkOffset + 6];
                var b3 = imageUint8Array[chunkOffset + 7];
                var chunkType = String.fromCharCode(b0, b1, b2, b3);

                if (chunkLen > imageUint8Array.length - chunkOffset - 12) {
                    toastr.error(
                        _lmG1tag('game1.tag.skin', 'game1.skin.truncated', [_lmG1e(chunkType)])
                    );
                    return false;
                }

                if (!isPngAsciiLetter(b0) || !isPngAsciiLetter(b1) || !isPngAsciiLetter(b2) || !isPngAsciiLetter(b3) || (b2 & 0x20) !== 0) {
                    toastr.error(_lmG1tag('game1.tag.skin', 'game1.skin.notPng'));
                    return false;
                }

                if ((b0 & 0x20) === 0 && chunkType !== "IHDR" && chunkType !== "PLTE" && chunkType !== "IDAT" && chunkType !== "IEND") {
                    toastr.error(_lmG1tag('game1.tag.skin', 'game1.skin.notPng'));
                    return false;
                }

                /* #146 RA-17-04: critical chunk boundaries, before any account/upload operation. */
                if ((chunkType === "IHDR" && chunkOffset !== 8) ||
                    (chunkType === "PLTE" && plteBytes !== -1) ||
                    (chunkType === "IEND" && chunkLen !== 0)) {
                    toastr.error(_lmG1tag('game1.tag.skin', 'game1.skin.truncated', [_lmG1e(chunkType)]));
                    return false;
                }
                if (chunkType === "IDAT") {
                    if (idatState === 2) {
                        toastr.error(_lmG1tag('game1.tag.skin', 'game1.skin.notPng'));
                        return false;
                    }
                    idatState = 1;
                    hasIDAT = true;
                } else if (idatState === 1) {
                    idatState = 2;
                }

                if (chunkType === "PLTE") {
                    paletteEntries = chunkLen / 3;
                    plteBytes = chunkLen;
                    if (hasIDAT) idatFirst = true;
                }

                if (chunkType === "tRNS") {
                    hasTRNS = true;
                }

                chunkOffset += 12 + chunkLen;

                if (chunkType === "IEND") {
                    hasIEND = true;
                    break;
                }
            }

            if (!hasIDAT || !hasIEND || chunkOffset !== imageUint8Array.length) {
                toastr.error(
                    _lmG1tag('game1.tag.skin', 'game1.skin.truncated', [!hasIDAT ? 'IDAT' : 'IEND'])
                );
                return false;
            }

            if (plteBytes % 3 !== 0 || idatFirst || paletteEntries < 1 || paletteEntries > 16 || paletteEntries > (1 << pngBitDepth)) {
                toastr.error(
                    _lmG1tag('game1.tag.skin', 'game1.skin.palette', [paletteEntries])
                );
                return false;
            }

            if (hasTRNS) {
                console.warn(
                    "[SKIN] PNG contains a tRNS (transparency) chunk. " +
                    "This may cause issues with the Agar.io server."
                );
            }

            /* ── Empty/uniform image check ── */
            /* Quick heuristic: if the compressed data is very small,
             * the image is likely all one color / empty. */
            if (imageUint8Array.length < 200) {
                console.warn(
                    "[SKIN] PNG file is suspiciously small (" +
                    imageUint8Array.length +
                    " bytes). Image may be empty."
                );
            }

            console.log(
                "[SKIN] PNG8 validated: 512x512, " +
                paletteEntries + " palette colors, " +
                "bitDepth=" + pngBitDepth +
                ", tRNS=" + hasTRNS +
                ", size=" + (imageUint8Array.length / 1024).toFixed(1) + "KB"
            );

            /* ── Protocol availability ── */
            if (!window.lmAccountReady()) {
                toastr.error(
                    _lmG1tag('game1.tag.skin', 'game1.skin.loginUpload')
                );
                return false;
            }
            if (!window.mesega || !window.core || !window.core.proxyMobileData) {
                toastr.error(
                    _lmG1tag('game1.tag.error', 'game1.skin.noProtocol')
                );
                return false;
            }

            /*
             * ── Wallet/token purchase logic (fully autonomous) ──
             *
             * Uses LM's own tracked state:
             *   this.user.dna / this.user.coins — currency balance
             *   this.user.skinCreateTokens — standard skin token balance
             *   this.user.skinCreateVIPTokens — VIP skin token balance
             *   getAgarCustomSkinPurchaseId() — config-driven purchaseId
             *   getAgarSoftPurchaseInfo() — price/currency from config
             *   window.softPurchase() — sends opcode 70 and waits for opcode 71
             */
            var app = this, mesegaType = window.mesega; /* checked above; native-proto.js sets it once */

            /*
             * Resolve the purchase ID through the full config chain:
             *
             *   Default Settings - Custom Skins
             *       → createUserSkinsPurchaseID
             *       → Wallet - Amount Variable Prices
             *           (skins_created counter selects first-skin vs normal)
             *       → final purchaseId
             *
             * Falls back to "1_create_skin_token" only if the config
             * chain is entirely unavailable.
             */
            var standardTokenPurchaseId =
                (
                    typeof window
                        .getAgarCustomSkinPurchaseId ===
                        'function' &&
                    window
                        .getAgarCustomSkinPurchaseId()
                ) ||
                "1_create_skin_token";

            console.log(
                "[LM SKIN] Resolved purchaseId: " +
                standardTokenPurchaseId
            );

            var indexedSubscriptions = [];

            var standardTokenBalance =
                Number(
                    app.user &&
                    app.user.skinCreateTokens
                ) || 0;

            var vipTokenBalance =
                Number(
                    app.user &&
                    app.user
                        .skinCreateVIPTokens
                ) || 0;

            var needsTokenPurchase =
                false;

            var configuredCost = 0;
            var configuredCurrency =
                "dna";

            /*
             * Purchase actually sent before the upload. Same order as the
             * official client: a weekly VIP token is used only while the
             * VIP subscription is active, and it is first converted into a
             * create_skin_token through its own soft purchase.
             */
            var tokenPurchaseId =
                standardTokenPurchaseId;

            var vipStatus =
                typeof window.getAgarVipStatus ===
                    'function'
                    ? window.getAgarVipStatus()
                    : null;

            var vipSubscriptionActive =
                !!(vipStatus && vipStatus.active === true);

            if (
                vipTokenBalance > 0 &&
                vipSubscriptionActive
            ) {
                indexedSubscriptions.push(
                    "vip_weekly"
                );

                needsTokenPurchase =
                    true;

                tokenPurchaseId =
                    "1_create_skin_token_for_vip_weekly";

                console.log(
                    "[LM SKIN] Converting a VIP skin token (" +
                    vipTokenBalance +
                    " available)."
                );
            } else if (
                standardTokenBalance > 0
            ) {
                console.log(
                    "[LM SKIN] Using existing skin creation token (" +
                    standardTokenBalance +
                    ")."
                );
            } else {
                needsTokenPurchase =
                    true;

                /*
                 * Look up the resolved purchaseId
                 * in Wallet - Soft Purchases via the
                 * indexed config, not the raw array.
                 */
                var spInfo: LmGcSoftPurchaseRow | null =
                    (
                        typeof window
                            .getAgarSoftPurchaseInfo ===
                            'function'
                    )
                    ? window
                        .getAgarSoftPurchaseInfo(
                            standardTokenPurchaseId
                        )
                    : null;

                if (
                    spInfo &&
                    spInfo.currencyAmount
                ) {
                    configuredCost =
                        Number(
                            spInfo
                                .currencyAmount
                        ) || 0;

                    configuredCurrency =
                        String(
                            spInfo
                                .currencyProductId ||
                            "dna"
                        )
                            .trim()
                            .toLowerCase();
                }

                if (!configuredCost) {
                    console.warn(
                        "[LM SKIN] Soft-purchase config not found for '" +
                        standardTokenPurchaseId +
                        "'; purchase will proceed but balance check is skipped."
                    );
                }

                var currentBalance = 0;

                if (
                    configuredCurrency ===
                    "dna"
                ) {
                    currentBalance =
                        Number(
                            app.user &&
                            app.user.dna
                        ) || 0;
                } else if (
                    configuredCurrency ===
                    "coin"
                ) {
                    currentBalance =
                        Number(
                            app.user &&
                            app.user.coins
                        ) || 0;
                }

                if (
                    configuredCost > 0 &&
                    currentBalance <
                        configuredCost
                ) {
                    toastr.error(
                        _lmG1tag('game1.tag.skin', 'game1.skin.tokenCost', [configuredCost.toLocaleString(), _lmG1e(configuredCurrency.toUpperCase()), currentBalance.toLocaleString()])
                    );

                    console.error(
                        "[LM SKIN] Balance check failed:",
                        {
                            cost:
                                configuredCost,
                            currency:
                                configuredCurrency,
                            balance:
                                currentBalance
                        }
                    );

                    return false;
                }
            }

            /* ── Build the plist meta XML ── */
            var colorInt = application.skinMetaColorInt(skinColorHex);

            var safeName = _lmEscapeSkinXml(
                String(skinName || "My Skin")
                    .replace(/[^\x20-\x7E]/g, "")
                    .substring(0, 15)
            );
            if (safeName.trim() === "") {
                safeName = "My Skin";
            }

            var subscriptionsXml = '<array/>';
            if (indexedSubscriptions.length) {
                subscriptionsXml =
                    '<array>\n' +
                    indexedSubscriptions
                        .map(function (item) {
                            return '      <string>' + _lmEscapeSkinXml(item) + '</string>';
                        })
                        .join('\n') +
                    '\n    </array>';
            }

            /*
             * XML plist meta — exact match of official plist.build() output.
             *
             * The official uses npm 'plist' which calls xmlbuilder.create('plist')
             * with doc.end({ pretty: true }).  Defaults: 2-space indent, \n newline.
             *
             * Structure:
             *   Level 0: <plist> (root)
             *   Level 1: <dict>  (2-space indent)
             *   Level 2: <key>, <string>, <integer>, <array/> (4-space indent)
             */
            var xmlMeta =
                '<?xml version="1.0" encoding="UTF-8"?>\n' +
                '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" ' +
                '"http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n' +
                '<plist version="1.0">\n' +
                '  <dict>\n' +
                '    <key>name</key>\n' +
                '    <string>' + safeName + '</string>\n' +
                '    <key>color</key>\n' +
                '    <integer>' + colorInt + '</integer>\n' +
                '    <key>indexedSubscriptions</key>\n' + /* i18n-ok: Apple plist keys sent to the server */
                '    ' + subscriptionsXml + '\n' +
                '    <key>creationDate</key>\n' + /* i18n-ok: Apple plist keys sent to the server */
                '    <integer>' + Math.round(Date.now() / 1000) +
                '</integer>\n' +
                '  </dict>\n' +
                '</plist>';

            /*
             * ── Exact message-size check (before any token purchase) ──
             * The sent message is opcode 102 + this protobuf buffer.
             */
            try {
                var uploadMessageBytes =
                    window.mesega
                        .encode({
                            contentType: 1,
                            uncompressedData: {
                                type: 150,
                                userSkinsCreateRequestField: {
                                    content: imageUint8Array,
                                    meta: xmlMeta
                                }
                            }
                        })
                        .finish().length + 1;
            } catch (sizeCheckError) {
                toastr.error(
                    _lmG1tag('game1.tag.error', 'game1.skin.encodeFailed', [_lmG1e(/** @type {Error} */ ((sizeCheckError) as Error).message) /* a thrown value, read like an Error */])
                );
                return false;
            }

            if (uploadMessageBytes > LM_AGAR_MAX_MESSAGE_BYTES) {
                toastr.error(
                    _lmG1tag('game1.tag.skin', 'game1.skin.uploadTooBig', [(uploadMessageBytes / 1024).toFixed(1), _lmSkinServerName, (LM_AGAR_MAX_MESSAGE_BYTES / 1024).toFixed(1)])
                );

                console.error(
                    "[LM SKIN] Upload message too large:",
                    {
                        messageBytes: uploadMessageBytes,
                        limit: LM_AGAR_MAX_MESSAGE_BYTES,
                        pngBytes: imageUint8Array.length,
                        metaLength: xmlMeta.length
                    }
                );

                return false;
            }

            var uploadLm = window.legendmod;
            var uploadOwner = uploadLm && typeof uploadLm._lmAccountResponseContext === 'function'
                ? uploadLm._lmAccountResponseContext()
                : null;
            var uploadSelectionGen = window._lmSkinEncodeJobId || 0;

            /* ── Send opcode 150 through the active Agar.io protocol path ── */
            function sendSkinUpload() {
                if (uploadOwner && !uploadOwner()) {
                    return false;
                }
                if (
                    window
                        ._lmSkinCreatePending
                ) {
                    toastr.warning(
                        _lmG1tag('game1.tag.skin', 'game1.skin.uploadPending')
                    );

                    return false;
                }

                var pendingUpload: (LmSkinCreatePending & {
                    ownerCurrent?: (() => boolean) | null;
                    sock?: WebSocket | null;
                    seq?: number;
                }) | null = null;
                try {
                    var buffer =
                        mesegaType
                            .encode({
                                contentType:
                                    1,

                                uncompressedData:
                                    {
                                        type:
                                            150,

                                        userSkinsCreateRequestField:
                                            {
                                                content:
                                                    imageUint8Array,

                                                meta:
                                                    xmlMeta
                                            }
                                    }
                            })
                            .finish();

                    console.log(
                        "[LM SKIN] Opcode 150 buffer ready:",
                        {
                            totalBytes:
                                buffer.length,

                            pngBytes:
                                imageUint8Array
                                    .length,

                            metaLength:
                                xmlMeta.length,

                            first40:
                                Array.from(
                                    buffer.slice(
                                        0,
                                        40
                                    )
                                ),

                            pngSig:
                                Array.from(
                                    imageUint8Array
                                        .slice(
                                            0,
                                            8
                                        )
                                )
                        }
                    );

                    var lmNow = window.legendmod;
                    pendingUpload = {
                        createdAt:
                            Date.now(),

                        skinName:
                            safeName,

                        timeoutId:
                            null,

                        ownerCurrent:
                            uploadOwner,

                        sock:
                            lmNow ? lmNow.socket : null,

                        seq:
                            lmNow ? (lmNow._connectSeq || 0) : 0
                    };

                    window
                        ._lmSkinCreatePending =
                        pendingUpload;

                    if (
                        typeof window
                            ._lmSetSkinUploadBusy ===
                            "function"
                    ) {
                        window
                            ._lmSetSkinUploadBusy( lmT('game1.skinUp.uploading') );
                    }

                    /*
                     * Send exactly once through the authenticated Agar.io
                     * mobile-protocol path.
                     *
                     * Do not replace WebSocket.prototype.send.
                     * Do not select an arbitrary cp5 socket.
                     * Do not resend the packet through a second transport.
                     */
                    var sent = !!(window.core &&
                        typeof window.core.proxyMobileData === 'function' &&
                        window.core.proxyMobileData(buffer) === true);
                    if (!sent) {
                        if (window._lmSkinCreatePending === pendingUpload) {
                            if (typeof window._lmClearSkinCreatePending === "function") {
                                window._lmClearSkinCreatePending();
                            } else {
                                window._lmSkinCreatePending = null;
                            }
                        }
                        if ((!uploadOwner || uploadOwner()) && typeof window._lmFinishSkinUploadUi === "function") {
                            window._lmFinishSkinUploadUi(false, lmT('game1.skinUp.notSent'));
                        }
                        try {
                            toastr.error(_lmG1tag('game1.tag.skin', 'game1.skin.noProtocol'));
                        } catch (_) { }
                        return false;
                    }

                    pendingUpload.timeoutId =
                        setTimeout(
                            function () {
                                if (
                                    window
                                        ._lmSkinCreatePending !==
                                    pendingUpload
                                ) {
                                    return;
                                }
                                /* also when its owner is no longer current (a reconnect, a token refresh):
                                 * the answer is not taken for it then (_lmProtoSkinCreate) and only an
                                 * account reset released it, so every later upload was refused as pending
                                 * and the save button stayed busy. An account reset clears this timer. */

                                if (
                                    typeof window
                                        ._lmClearSkinCreatePending ===
                                        "function"
                                ) {
                                    window
                                        ._lmClearSkinCreatePending();
                                } else {
                                    window
                                        ._lmSkinCreatePending =
                                        null;
                                }

                                toastr.error(
                                    _lmG1tag('game1.tag.skin', 'game1.skin.noAnswer')
                                );

                                if (
                                    typeof window
                                        ._lmFinishSkinUploadUi ===
                                        "function"
                                ) {
                                    window
                                        ._lmFinishSkinUploadUi(
                                            false,
                                            lmT('game1.skinUp.timedOut')
                                        );
                                }
                            },
                            30000
                        );

                    console.log(
                        "[LM SKIN] Sent opcode 150: " +
                        buffer.length +
                        " bytes (" +
                        imageUint8Array
                            .length +
                        " PNG + " +
                        xmlMeta.length +
                        " meta)"
                    );

                    try {
                        toastr.info(
                            _lmG1tag('game1.tag.server', 'game1.skin.sent')
                        );
                    } catch (_) { }

                    return true;
                } catch (
                    encodeOrSendError
                ) {
                    if (pendingUpload && window._lmSkinCreatePending === pendingUpload) {
                        if (
                            typeof window
                                ._lmClearSkinCreatePending ===
                                "function"
                        ) {
                            window
                                ._lmClearSkinCreatePending();
                        } else {
                            window
                                ._lmSkinCreatePending =
                                null;
                        }
                    }

                    console.error(
                        "[LM SKIN] Skin upload failed before completion:",
                        encodeOrSendError
                    );

                    if (!uploadOwner || uploadOwner()) {
                        try {
                            toastr.error(
                                _lmG1tag('game1.tag.error', 'game1.skin.sendFailed', [_lmG1e(/** @type {Error} */ ((encodeOrSendError) as Error).message) /* a thrown value, read like an Error */])
                            );
                        } catch (_) { }

                        if (
                            typeof window
                                ._lmFinishSkinUploadUi ===
                                "function"
                        ) {
                            window
                                ._lmFinishSkinUploadUi(
                                    false,
                                    lmT('game1.skinUp.notSent')
                                );
                        }
                    }

                    return false;
                }
            }

            /*
             * Do not guess that 500ms is enough.
             *
             * Opcode 150 is sent only after the matching opcode 71 confirms
             * that the skin-token soft-purchase was actually completed.
             */
            if (needsTokenPurchase) {
                if (
                    typeof window
                        ._lmHasPendingSoftPurchase ===
                        "function" &&
                    window
                        ._lmHasPendingSoftPurchase(
                            tokenPurchaseId
                        )
                ) {
                    toastr.warning(
                        _lmG1tag('game1.tag.skin', 'game1.skin.tokenPending')
                    );

                    return false;
                }

                if (
                    typeof window
                        ._lmSetSkinUploadBusy ===
                        "function"
                ) {
                    window
                        ._lmSetSkinUploadBusy(
                            lmT('game1.skinUp.buyingToken')
                        );
                }

                /*
                 * window.softPurchase registers the callbacks for the
                 * matching opcode 71 response. application.softPurchase
                 * only sends the request and would drop them.
                 */
                var purchaseSent =
                    window.softPurchase(
                        tokenPurchaseId,
                        {
                            kind:
                                "skin-token",

                            onSuccess:
                                /** @param {unknown} response the purchase reply */
                                function (
                                    response: unknown
                                ) {
                                    if (uploadOwner && !uploadOwner()) return;
                                    console.log(
                                        "[LM SKIN] Skin-token purchase confirmed:",
                                        response
                                    );

                                    toastr.success(
                                        _lmG1tag('game1.tag.server', 'game1.skin.tokenBought')
                                    );

                                    if ((window._lmSkinEncodeJobId || 0) !== uploadSelectionGen) {
                                        if (typeof window._lmFinishSkinUploadUi === "function") {
                                            window._lmFinishSkinUploadUi(false, lmT('game1.skinUp.tokenNoUpload'));
                                        }
                                        return;
                                    }

                                    if (
                                        !sendSkinUpload() &&
                                        typeof window
                                            ._lmFinishSkinUploadUi ===
                                            "function"
                                    ) {
                                        window
                                            ._lmFinishSkinUploadUi(
                                                false,
                                                lmT('game1.skinUp.tokenNoUpload')
                                            );
                                    }
                                },

                            onFailure:
                                /** @param {unknown} resultCode */
                                function (
                                    resultCode: unknown
                                ) {
                                    if (uploadOwner && !uploadOwner()) return;
                                    console.error(
                                        "[LM SKIN] Skin-token purchase failed:",
                                        resultCode
                                    );

                                    if (
                                        typeof window
                                            ._lmFinishSkinUploadUi ===
                                            "function"
                                    ) {
                                        window
                                            ._lmFinishSkinUploadUi(
                                                false,
                                                lmT('game1.skinUp.tokenFailed')
                                            );
                                    }
                                },

                            onTimeout:
                                function () {
                                    if (uploadOwner && !uploadOwner()) return;
                                    toastr.error(
                                        _lmG1tag('game1.tag.skin', 'game1.skinUp.tokenTimedOut')
                                    );

                                    if (
                                        typeof window
                                            ._lmFinishSkinUploadUi ===
                                            "function"
                                    ) {
                                        window
                                            ._lmFinishSkinUploadUi(
                                                false,
                                                lmT('game1.skinUp.tokenTimedOut')
                                            );
                                    }
                                }
                        }
                    ) === true;

                if (!purchaseSent) {
                    if (
                        typeof window
                            ._lmFinishSkinUploadUi ===
                            "function"
                    ) {
                        window
                            ._lmFinishSkinUploadUi(
                                false,
                                lmT('game1.skinUp.tokenNoStart')
                            );
                    }

                    return false;
                }

                console.log(
                    "[LM SKIN] Waiting for opcode 71 before sending opcode 150:",
                    {
                        purchaseId:
                            tokenPurchaseId,
                        cost:
                            configuredCost,
                        currency:
                            configuredCurrency
                    }
                );

                return true;
            }

            return sendSkinUpload();
        },
        setupSkinUploadInterface() {
            /*
             * Keep only the uploader inside #specialShopModal.
             *
             * The deleted legacy uploader encoded the canvas using
             * canvas.toBlob("image/png"). That does not guarantee indexed
             * PNG8, while uploadCustomSkin() correctly requires color type 3.
             */
            $(".quick-custom-skin")
                .off(
                    "click.lmCustomSkinUploader"
                )
                .on(
                    "click.lmCustomSkinUploader",
                    /** @param {{ preventDefault(): void }} event the jQuery event */
                    function (event: { preventDefault(): void }) {
                        event.preventDefault();

                        /* modules/shop/shop-loader.js opens the shop on its upload tab (shopOpen,
                         * DEP-D3a): the loaded shop, or BeforeSpecialDeals loads it (the upload needs
                         * login and a UID anyway: shop-uploader.js) */
                        var H = window._lmHooks;
                        if (H && H.has('shopOpen')) {
                            H.emit('shopOpen', { tab: 'upload' });
                        } else {
                            toastr.error(
                                _lmG1tag('game1.tag.skin', 'game1.skin.noUploader')
                            );
                        }
                    }
                );
        },
        /* ─── §4.22 Init ─── */
        init() {
            if (this._lmAppInitState === 'starting' || this._lmAppInitState === 'complete') return;
            if (this._lmAppInitState === 'failed') throw new Error('[LM APP] Startup already failed; reload required');
            this._lmAppInitState = 'starting';
            try {
                this.loadSettings();
                this.loadProfiles();
                this.setLang();
                this.setMenu();
                this.setUI();
                try { this.setupSkinUploadInterface(); } catch (eUp) { console.warn('[LM APP] Skin uploader setup failed:', eUp); }
                if (Settings) {
                    Settings.setTheme();
                }
                this.setShowQuickMenu();
                /* the bots and Battle Royale buttons follow the game server (hidden until an agar.io connection) */
                this.syncQuickPanels();
                this.setShowSkinsPanel();
                this.setProfile();
                this.setMainButtons();
                this.setStreamMode();
                this.setHideSkinUrl();
                this.setMiniMap();
                this.setAutoResp();
                this.setDisableChat();
                this.setShowChatBox();
                this.setTop5();
                /* Settings > HUD Show Everything (#203): one class on the page, so before the HUD exists too */
                this.setShowEverything();
                this.setTargetingHUD();
                /* a clock switched on before is shown again (nothing showed it on load) */
                if (defaultmapsettings.showTime) $('#time-hud').show();
                this.displayTime();
                this.setCenteredLb();
                //this.setNormalLb();
                this.setVanillaSkins();
                this.setTweenMaxEffect();
                this.displayStats();
                this.setBlockPopups();
                try { this.preloadChatSounds(); } catch (eSnd) { console.warn('[LM APP] Sound preparation failed:', eSnd); }
                try { this.setChatSoundsBtn(); } catch (eBtn) { console.warn('[LM APP] Sound button setup failed:', eBtn); }
                this.setFBIDs();
                if (defaultmapsettings.multiBoxShadow) {
                    this.setProfileboxShadow()
                }
                var app = this;
                /* Guard against interval stacking and roll back incomplete groups if timer registration throws */
                if (!app._lmIntervalsSet) {
                    /** @type {ReturnType<typeof setInterval>[]} */
                    var acquired: ReturnType<typeof setInterval>[] = [];
                    try {
                        acquired.push(setInterval(function () {
                            /* hidden tab: nothing to see; the next visible tick recomputes sector/position */
                            if (document.hidden) return;
                            /* minimap switched off: it was still drawn 30x/s; only keep the sector
                             * (team chat %currentSector%, quadrant replies) up to date */
                            var _lmMmOff = !defaultmapsettings.showMiniMap;
                            /* the same while it is hidden (no layout read): Alt+H screenshot mode
                             * (smalltools.js, it draws the minimap itself for a capture), the HUD box
                             * hidden (setShowHUD without that module), Show Everything off (#270 MM-01) or a
                             * HUD layout's hide while the editor is closed */
                            var _lmMmHid = false;
                            if (!_lmMmOff) {
                                var _lmOvHud = document.getElementById('overlays-hud'), _lmHed = window.LMHudEditor, _lmHee = null;
                                _lmMmHid = defaultmapsettings.showEverything === false || document.body.classList.contains('lm-shot-on') || !!(_lmOvHud && _lmOvHud.style.display === 'none')
                                    || !!(_lmHed && typeof _lmHed.isEditing === 'function' && typeof _lmHed.entry === 'function' && !_lmHed.isEditing() && (_lmHee = _lmHed.entry('minimap')) && _lmHee.hide);
                            }
                            if (_lmMmOff || _lmMmHid) {
                                if (ogario.mapOffsetFixed) { var _lmSecP = typeof window.lmPlayerPoint === 'function' ? window.lmPlayerPoint(false, false, app._lmSecPt || (app._lmSecPt = {})) : null; /* the controlled player, not the camera (a centred multibox frame) */ app.currentSector = app.calculateMapSector(_lmSecP ? _lmSecP.x : ogario.playerX, _lmSecP ? _lmSecP.y : ogario.playerY, true); }
                                /* #270 MM-01: a hidden minimap with its trail on is drawn only at the trail's pace (a point each
                                 * LM_MINIMAP_TRAIL_MS, gathered by the draw), not 30 times a second */
                                if (_lmMmOff || !defaultmapsettings.showMiniMapTrail) return;
                                var _lmHidNow = Date.now(), _lmHidLast = app._lmMmHidDrawT || 0;
                                if (_lmHidNow - _lmHidLast < LM_MINIMAP_TRAIL_MS && _lmHidNow >= _lmHidLast) return;
                                app._lmMmHidDrawT = _lmHidNow;
                            }
                            app.drawMiniMap();
                        }, 33));
                        acquired.push(setInterval(function () {
                            if (typeof repeatSendingSpecialSkins === "function") {
                                repeatSendingSpecialSkins();
                            }
                        }, 10000));
                        acquired.push(setInterval(function () {
                            app.updateTeamPlayers();
                        }, this.updateInterval));
                        app._lmIntervalsSet = true;
                    } catch (eTimers) {
                        acquired.forEach(function (id) { clearInterval(id); });
                        throw eTimers;
                    }
                }
                this._lmAppInitState = 'complete';
            } catch (eInit) {
                this._lmAppInitState = 'failed';
                throw eInit;
            }
        }
    });
    Object.defineProperty(application, 'user', {
        get: function (this: LmApplication) {
            return (window.legendmod && window.legendmod.user) ? window.legendmod.user : (this._user || (this._user = { coins: 0, dna: 0, trophy: 0, boosts: {}, rushBoosts: {}, skins: {}, skinPieces: {}, potions: {}, potionsStatus: {}, skipBrew: {} }));
        },
        set: function (this: LmApplication, val: LmAppUser) {
            if (window.legendmod) window.legendmod.user = val;
            this._user = val;
        },
        configurable: true,
        enumerable: true
    });

    /* XML text of the skin data: _lmG1e (LM.utils.escapeHtml) with its output as before (' as &apos;,
     * ` as it is); & is escaped first, so the entities are the characters' own */
    /** @param {unknown} value */
    function _lmEscapeSkinXml(value: unknown) {
        return _lmG1e(String(value)).replace(/&#39;/g, '&apos;').replace(/&#96;/g, '`');
    }

    window._lmCore_app_skin_upload = true;
})();
