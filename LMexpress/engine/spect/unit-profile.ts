// @ts-check
/* unit-profile.js — the profile a multibox unit plays (lmUnitProfileIdx) and the preload of its profile
 * skin (loadMultiCellSkin, lmPreloadUnitSkin), moved unchanged from LMexpress/engine/spect.js (#80).
 * play.html loads it right before spect.js. The application, the profiles and the
 * player slots are read only when a function is called, never while this file loads.
 */

/** @param {Spect} spect @returns {ProfileId | -1} */
/* The profile a unit plays: the one of its player slot (lmMbProfileIdx, ogario.v4.js: P2 is
 * application.mbSlots[1] ...). An older core: by its number, as before. */
function lmUnitProfileIdx(spect: Spect): ProfileId | -1 {
    if (typeof lmMbProfileIdx === 'function') return lmMbProfileIdx(spect);
    if (!(application.mbSlots && spect && spect.number < application.mbSlots.length)) return application.selectedOldProfile;
    /* an older core without lmMbProfileIdx: its slot as before; an empty one (null) is -1, unassigned */
    var slot = application.mbSlots[spect.number];
    return slot == null ? -1 : slot;
}

/** @param {Spect} spect */
function loadMultiCellSkin(spect: Spect) {
    var prof = profiles[lmUnitProfileIdx(spect)];
    if (prof && prof.nick && prof.skinURL) {
        lmPreloadUnitSkin(prof.skinURL);
    }
}

/** @param {string} url */
/*
 * A unit's profile skin is carried by its own cells (cell.skin = the URL), so it is
 * only loaded here. It used to be stored under the profile's nick, which is often
 * the main player's nick too: the main player and the unit then kept swapping skins.
 */
function lmPreloadUnitSkin(url: string) {
    if (!url || typeof application === 'undefined' || !application || !application.loadSkin) return;
    var clean = application.checkSkinURL ? application.checkSkinURL(url) : url;
    if (clean && application.customSkinsCache && !Object.prototype.hasOwnProperty.call(application.customSkinsCache, clean)) {
        application.loadSkin(application.customSkinsCache, clean);
    }
}
