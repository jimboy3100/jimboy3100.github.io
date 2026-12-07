// @ts-check
/* The old ban entry point (admin.js loads it once at startLM; older pages may load it by URL too).
 * A browser that ban-system.js flagged (localStorage bannedUID = "true") gets ban-system.js' one
 * restriction panel, which checks the list again; the page is no longer emptied (#130). */
var bannedUID: string | null = null;
try { bannedUID = localStorage.getItem("bannedUID"); } catch (e) { }
if (bannedUID == "true") {
    var _lmBanAdmin = window.LM && window.LM.admin;
    if (_lmBanAdmin && typeof _lmBanAdmin.showRestriction === 'function') _lmBanAdmin.showRestriction();
}
