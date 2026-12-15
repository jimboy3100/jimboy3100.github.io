// @ts-check
/* app-profile-identity.js — The main player's identity from the selected profile: the owned vanilla
 * skin, the typed profile fields, the clan tag sent to Legend Mod users and setPlayerSettings.
 * Moved unchanged out of LMexpress/engine/core/app/app-menu.js (#80 A9: menu state and user actions
 * apart); loaded right after it, so the application object keeps its member order.
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var core = window.core;
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {
        findOwnedVanillaSkin() {
            let player, freeImage = '';
            const isFlag = legendflags.includes(LowerCase(ogarcopythelb.nick));
            /* free-skin ids keep their case in the configuration (Pika, Sonic): compared ignoring
             * case, as other cells' names are (vanillaskins). The only own free-skin registration.
             * window.FreeSkins: the configuration's Free Skins rows when set (config-economy.js; the global stays
             * loosely typed for its other readers) */
            for (player = 0; !isFlag && !freeImage && window.FreeSkins && player < (window.FreeSkins as LmAgarConfigRows).length; player++) {
                if ((window.FreeSkins as LmAgarConfigRows)[player] && LowerCase(String((window.FreeSkins as LmAgarConfigRows)[player]['id'])) === LowerCase(ogarcopythelb.nick)) freeImage = (window.FreeSkins as LmAgarConfigRows)[player]['image'];
            }
            if (isFlag) {
                core.registerSkin(ogarcopythelb.nick, null, _lmSkinRes().flag(LowerCase(ogarcopythelb.nick)), null);
            } else if (freeImage) {
                core.registerSkin(ogarcopythelb.nick, null, _lmSkinRes().vanilla(freeImage), null);
            } else if (!ogarcopythelb.skinURL && (defaultmapsettings.vanillaSkins || defaultmapsettings.ownVanillaSkin) && window.UserVanillaSkin && window.EquippableSkins && !application.customSkinsMap[ogarcopythelb.nick]) {
                //console.log("1. skin_" + window.UserVanillaSkin);
                if (window.UserVanillaSkin.includes("skin_custom")) {
                    application._lmSkinSet(ogarcopythelb.nick, window.UserVanillaSkin + (window.UserVanillaSkin.includes('?') ? '' : '?'), true);
                    application.loadSkin(application.customSkinsCache, window.UserVanillaSkin + (window.UserVanillaSkin.includes('?') ? '' : '?'));
                    //core.registerSkin(ogarcopythelb.nick, null, window.UserVanillaSkin, null);
                    //window.UserVanillaSkin=null;
                } else {
                    var ownSkinKey = '%' + window.UserVanillaSkin;
                    var ownSkinUrl = window.VanillaSkinUrlMap && window.VanillaSkinUrlMap[ownSkinKey];
                    if (ownSkinUrl) {
                        window.lastusednameforskin = ogarcopythelb.nick;
                        application._lmSkinSet(ogarcopythelb.nick, ownSkinUrl, true);
                        application.loadSkin(application.customSkinsCache, ownSkinUrl);
                    }
                }
            } else {
                //console.log('findOwnedVanillaSkin failed execution')				
                if (!window.EquippableSkins && !window.findOwnedVanillaSkinOnce) {
                    window.findOwnedVanillaSkinOnce = true;
                    //console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' findOwnedVanillaSkin: window.EquippableSkins not loaded');
                    setTimeout(function () {
                        application.findOwnedVanillaSkin();
                    }, 4000);
                }
            }
        },
        /** @param {boolean} [stageOnly] */
        saveProfileFields(stageOnly?: boolean) {
            if (this._lmProfColorT) { clearTimeout(this._lmProfColorT); this._lmProfColorT = null; }
            var profile = profiles[this.selectedProfile];
            if (!profile) return;
            var nick = $('#nick').val();
            var tag = $('#clantag').val();
            var skin = $('#skin').val();
            var color = $('#color').val();
            if (typeof nick === 'string') profile.nick = nick;
            if (typeof tag === 'string') profile.clanTag = tag.trim();
            if (typeof skin === 'string') profile.skinURL = this.checkSkinURL(skin.trim());
            /* '' is the server's colour (#254 BGI-R27: a profile without a colour was given the last one) */
            if (typeof color === 'string' && (color === '' || 7 === color.length)) profile.color = color;
            if (typeof this._lmProfileLabels === 'function') this._lmProfileLabels(this.selectedProfile);
            if (!stageOnly) this.saveSettings(profiles, 'ogarioPlayerProfiles');
        },
        /* Expanding Land: send clan tag to game server via opcode 203 (0xCB),
         * [203][UTF-8 tag bytes][0x00]; server stores it in player->clan_tag.
         * Each connection starts without a tag, so the LW beacon sends it again
         * (onlyIfSet); otherwise the server drops team chat (202) until the next Play. */
        sendElClanTag(onlyIfSet) {
            if (LM.isLegendWorld && legendmod.isSocketOpen()) {
                var tagStr = ogarcopythelb.clanTag || '';
                if (onlyIfSet && !tagStr) return;
                /* Real UTF-8 (was masked to 7 bits, so "Ⓜ" became "B"). The server keeps
                 * 15 bytes; cut on a character boundary so no partial character is sent. */
                var tagBytes = new TextEncoder().encode(tagStr);
                var tagLen = Math.min(tagBytes.length, 15);
                while (tagLen > 0 && tagLen < tagBytes.length && (tagBytes[tagLen] & 0xC0) === 0x80) tagLen--;
                var tagView = legendmod.createView(2 + tagLen);
                tagView.setUint8(0, 203); // opcode 0xCB
                for (var ci = 0; ci < tagLen; ci++) {
                    tagView.setUint8(1 + ci, tagBytes[ci]);
                }
                tagView.setUint8(1 + tagLen, 0); // null terminator
                legendmod.sendMessage(tagView);
            }
        },
        setPlayerSettings() {
            /* Prevent name/skin changes while alive — server ignores the join
             * anyway, but this also prevents the relay/minimap from showing
             * the updated nick to other LM users mid-game. */
            if (ogario.play) return;
            /* the values of the profile's text inputs */
            var nick: string = $('#nick').val();
            var tag: string = $('#clantag').val();
            var skin: string = $('#skin').val();
            var color: string = $('#color').val();
            ogarcopythelb.nick = nick;
            //changed
            ogarcopythelb.clanTag = tag.trim();
            //ogarcopythelb.clanTag = tag.trim() + "@";
            ogarcopythelb.skinURL = this.checkSkinURL(skin.trim());
            if (!ogarcopythelb.skinURL) this.clearOwnCustomSkin(ogarcopythelb.nick, ogario.playerColor);
            if ('' === color || 7 === color.length) {
                ogarcopythelb.color = color;
            }
            if (ogarcopythelb.clanTag.length > 0) {
                ogario.clanTag = ogarcopythelb.clanTag;
            }
            this.sendElClanTag();
            if (profiles[this.selectedProfile]) {
                profiles[this.selectedProfile].nick = ogarcopythelb.nick;
                profiles[this.selectedProfile].clanTag = ogarcopythelb.clanTag;
                profiles[this.selectedProfile].skinURL = ogarcopythelb.skinURL;
                profiles[this.selectedProfile].color = ogarcopythelb.color;
                if (typeof this._lmProfileLabels === 'function') this._lmProfileLabels(this.selectedProfile);
            }
            this.saveSettings(profiles, 'ogarioPlayerProfiles');
            this.findOwnedVanillaSkin();
        },
        /* ─── §4.9 Skin Loading ─── */
        /* ─── §4.9 High-Performance Skin Loading ─── */
    });
    window._lmCore_app_profile_identity = true;
})();
