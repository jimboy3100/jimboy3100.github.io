// @ts-check
/* mb-login.js — the ownership of a multibox login popup (lmMbLoginReq, lmMbLoginOwns, lmMbLoginDone,
 * lmMbLoginCancelled) and the token a unit logs in with (MultiTokenReady), moved unchanged from
 * LMexpress/engine/spect.js (#80). play.html and LMexpress.html load it right after spect.js and
 * before the unit factories (engine/spect/factories.js): no unit exists before these helpers do.
 */

/** @param {string} provider @returns {LmMbLoginReq | null} */
/* The owner of a login popup, taken by ogario.v4.master.js when the popup opens: the unit waiting
 * for it (window.MultiPending), its request (_lmPendId: the socket and slot epoch _lmPendLogin took
 * with it) and the popup's provider. null: no unit waits, the popup is the main player's. Its
 * answer (lmMbLoginDone) and its cancel (lmMbLoginCancelled) act only for that request: a popup
 * of an earlier request, of another unit or of the other provider changes nothing. */
function lmMbLoginReq(provider: string): LmMbLoginReq | null {
    var sp = window.MultiPending;
    return sp ? { unit: sp, id: sp._lmPendId, provider: provider, purpose: 'multi' } : null;
}
window.lmMbLoginReq = lmMbLoginReq;
/** @param {LmMbLoginReq | null | undefined} req @returns {req is LmMbLoginReq} */
function lmMbLoginOwns(req: LmMbLoginReq | null | undefined): req is LmMbLoginReq {
    var sp = req && req.unit;
    return !!(sp && window.MultiPending === sp && sp._lmPendId === /** @type {LmMbLoginReq} sp is its unit */ ((req) as LmMbLoginReq).id && sp._lmPendProv === /** @type {LmMbLoginReq} */ ((req) as LmMbLoginReq).provider);
}
/** @param {LmMbLoginReq | null | undefined} req @returns {boolean} */
/* The popup of req answered with its provider's token (master.accessToken*, kept there for the
 * next multibox login in every case): sent only on the socket and slot that asked (MultiTokenReady
 * fromLogin). false: nothing sent (the answer of another request changes nothing). */
function lmMbLoginDone(req: LmMbLoginReq | null | undefined): boolean {
    if (!lmMbLoginOwns(req)) return false;
    /* its socket or slot changed since (a reconnect, a removal): the wait ends, nothing sent */
    if (!req.unit._lmPendBound()) { req.unit._lmLoginEnd(false); return false; }
    window.MultiPending = null;
    /* lifecycle: the login wait ends with the token sent (its login answer spawns it) */
    req.unit._lmUnitSync('login end');
    MultiTokenReady(req.unit, true);
    return true;
}
window.lmMbLoginDone = lmMbLoginDone;
/** @param {LmMbLoginReq | null | undefined} req @returns {boolean} */
/* The multibox login popup req was cancelled (ogario.v4.master.js): the unit that waited plays as
 * guest now (it waited 60 s), on the socket that asked only (Spect._lmLoginEnd). */
function lmMbLoginCancelled(req: LmMbLoginReq | null | undefined): boolean {
    return lmMbLoginOwns(req) && req.unit._lmLoginEnd(true);
}
window.lmMbLoginCancelled = lmMbLoginCancelled;

/** @param {Spect | null | undefined} spector @param {boolean} [fromLogin] */
/* fromLogin: the answer of the login popup (ogario.v4.master.js), taken only for the socket and
 * slot that asked (a reconnect or a removed unit since: the token stays in master for the next
 * login and nothing is sent) */
function MultiTokenReady(spector: Spect | null | undefined, fromLogin?: boolean) {
    if (!spector) return;
    if (fromLogin && !spector._lmPendBound()) return;
    /* the popup answered for this socket: its 60 s wait has nothing left to release */
    if (fromLogin && spector._multiPendingTimer) { clearTimeout(spector._multiPendingTimer); spector._multiPendingTimer = null; }
    /*
     * The multibox player must log in with the OTHER provider's account.
     * Sending the main account's token logs the main connection out
     * ("Login elsewhere"), so pick the token by the main login context.
     */
    var maxTokenAge = 45 * 60 * 1000;
    var neededAt = master.context === "facebook" ? master.accessTokenGPlusAt : master.accessTokenFBAt;
    var needed = master.context === "facebook" ? master.accessTokenGPlus : master.accessTokenFB;
    if (needed && !(Date.now() - (neededAt || 0) < maxTokenAge)) {
        /* Expired cached token: getTheOppositeSocialToken drops it and logs in again. */
        spector.getTheOppositeSocialToken();
        return;
    }
    if (master.context === "facebook" && master.accessTokenGPlus) {
        spector.sendGplusToken(master.accessTokenGPlus)
    } else if (master.context === "google" && master.accessTokenFB) {
        spector.sendFbToken(master.accessTokenFB)
    }
}
