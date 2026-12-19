// @ts-check
/* mb-login.js — the ownership of a multibox login popup (lmMbLoginReq, lmMbLoginOwns, lmMbLoginDone,
 * lmMbLoginCancelled) and the token a unit logs in with (MultiTokenReady), moved unchanged from
 * LMexpress/engine/spect.js (#80). play.html loads it right after spect.js and
 * before the unit factories (engine/spect/factories.js): no unit exists before these helpers do.
 * The saved multibox accounts (lmMbAcc*, below) are the one store of the accounts the units log in with.
 */

/** @param {string} provider @returns {LmMbLoginReq | null} */
/* The owner of a login popup, taken by ogario.v4.master.js when the popup opens: the unit waiting
 * for it (window.MultiPending), its request (_lmPendId: the socket and slot epoch _lmPendLogin took
 * with it) and the popup's provider. null: no unit waits, the popup is the main player's. Its
 * answer (lmMbLoginDone) and its cancel (lmMbLoginCancelled) act only for that request: a popup
 * of an earlier request, of another unit or of the other provider changes nothing.
 * No unit waits while Settings > MultiBox "Add account" opens its popup (lmMbAccAdd): the request is
 * that one ('save', no unit), its answer only saved to the account list. */
function lmMbLoginReq(provider: string): LmMbLoginReq | null {
    var sp = window.MultiPending;
    if (sp) {
        if (sp._lmPendProv && provider && sp._lmPendProv !== provider) return null;
        return { unit: sp, id: sp._lmPendId, provider: provider, purpose: 'multi' };
    }
    return _lmMbAccOpen && _lmMbAccReq && _lmMbAccReq.provider === provider ? _lmMbAccReq : null;
}
window.lmMbLoginReq = lmMbLoginReq;
/** @param {string} provider @returns {boolean} */
/* the login popup opening now is not the main player's: a unit waits for it, or "Add account" opens it */
function lmMbLoginWanted(provider: string): boolean {
    return !!lmMbLoginReq(provider);
}
window.lmMbLoginWanted = lmMbLoginWanted;
/** @param {LmMbLoginReq | null | undefined} req @returns {req is LmMbLoginReq & { unit: Spect }} */
function lmMbLoginOwns(req: LmMbLoginReq | null | undefined): req is LmMbLoginReq & { unit: Spect } {
    var sp = req && req.unit;
    return !!(sp && req && req.purpose !== 'save' && window.MultiPending === sp && sp._lmPendId === req.id && sp._lmPendProv === req.provider);
}
/** @param {LmMbLoginReq | null | undefined} req @returns {boolean} */
/* The popup of req answered with its provider's token (master.accessToken*, kept there for the
 * next multibox login in every case): sent only on the socket and slot that asked (MultiTokenReady
 * fromLogin). false: nothing sent (the answer of another request changes nothing). */
function lmMbLoginDone(req: LmMbLoginReq | null | undefined): boolean {
    if (req && req.purpose === 'save') return lmMbAccAddDone(req);
    if (!lmMbLoginOwns(req)) return false;
    /* its socket or slot changed since (a reconnect, a removal): the wait ends, nothing sent */
    if (!req.unit._lmPendBound()) { req.unit._lmLoginEnd(false); return false; }
    /* the wait and its 60 s timer end through their owner (#266 FX-MB-11); _lmPendBound stays true, so
     * the token below is still this socket's */
    req.unit._lmLoginRelease();
    /* lifecycle: the login wait ends with the token sent (its login answer spawns it) */
    req.unit._lmUnitSync('login end');
    /* the click that signs a saved Google account in again (lmMbAccAskClick) */
    if (req.unit._lmAccClick === req.id) { lmMbAccClickDone(req.unit); return true; }
    MultiTokenReady(req.unit, true);
    return true;
}
window.lmMbLoginDone = lmMbLoginDone;
/** @param {LmMbLoginReq | null | undefined} req @returns {boolean} */
/* The multibox login popup req was cancelled (ogario.v4.master.js): the unit that waited plays as
 * guest now (it waited 60 s), on the socket that asked only (Spect._lmLoginEnd). An "Add account"
 * popup: nothing is saved. */
function lmMbLoginCancelled(req: LmMbLoginReq | null | undefined): boolean {
    if (req && req.purpose === 'save') {
        if (req !== _lmMbAccReq) return false;
        _lmMbAccReq = null;
        return true;
    }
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
    /* #240 review PACC-R15: the popup was an Automatic request; the profile this unit plays was given Guest or
     * an account meanwhile: that choice decides this socket's login now (lmMbPaccLogin), not the popup's
     * account (kept in the bank only) */
    if (lmMbPaccRedecide(spector)) return;
    /*
     * The multibox player must log in with the OTHER provider's account.
     * Sending the main account's token logs the main connection out
     * ("Login elsewhere"), so pick the token by the main login context.
     */
    var neededAt = master.context === "facebook" ? master.accessTokenGPlusAt : master.accessTokenFBAt;
    var needed = master.context === "facebook" ? master.accessTokenGPlus : master.accessTokenFB;
    if (needed && !lmMbTokenUsable(spector, needed, neededAt)) {
        /* the popup answered with an account another player plays with: sending it logs that one out.
         * This unit plays as guest; another account is added in Settings > MultiBox. */
        var user = fromLogin ? lmMbAccUser(lmMbAccByToken(needed), spector) : '';
        if (user) {
            lmMbAccToast('warning', lmT('game2.mbAcc.taken', [user]));
            spector._lmSpawn('hello');
            return;
        }
        /* Expired cached token (or its account plays on another unit): getTheOppositeSocialToken drops it and logs in again. */
        spector.getTheOppositeSocialToken();
        return;
    }
    /* #240 review PACC-R14: the account is recorded as this unit's only once its token really went out
     * (sendAccessToken: accessTokenSent), never before the send */
    if (master.context === "facebook" && master.accessTokenGPlus) {
        lmMbTokenSend(spector, master.accessTokenGPlus, true);
    } else if (master.context === "google" && master.accessTokenFB) {
        lmMbTokenSend(spector, master.accessTokenFB, false);
    }
    /* no token went out (P1 logged out or changed provider while the popup answered, or the send was
     * refused): the wait is over, so this socket plays as a guest instead of staying unspawned */
    if (!spector.accessTokenSent) spector._lmSpawn('hello');
}
/** @param {Spect} unit @param {string} token @param {boolean} google */
/* MultiTokenReady's send of the other provider's token: as every send of a saved account (lmMbAccLogin,
 * lmMbAccClickDone) its account is reserved for unit while the token goes out (BUG 2: no other unit picks
 * it meanwhile), recorded (lmMbAccAttach) only once it really went out (PACC-R14), and given back to its
 * holder of before when the send fails */
function lmMbTokenSend(unit: Spect, token: string, google: boolean) {
    var a = lmMbAccByToken(token), prev = a ? a.unit || null : null;
    if (a) a.unit = unit;
    if (google) unit.sendGplusToken(token);
    else unit.sendFbToken(token);
    if (unit.accessTokenSent) lmMbAccAttach(unit, token);
    else if (a && a.unit === unit) a.unit = prev;
}

/* ---- The saved multibox accounts ----------------------------------------------------------------
 * The agar.io accounts the multibox units log in with: Google and Facebook, any number, a provider
 * more than once. Kept across reloads in localStorage 'lmMbAccounts', with only what a login needs:
 * the provider, the account id (Google sub, Facebook user id), a display name, the Google e-mail (the
 * login hint of a silent refresh), the last token with its expiry (Google ID tokens live 1 h, the
 * Facebook SDK's 1-2 h; no refresh token or password exists) and when it was last used. A token
 * past its expiry is dropped on load and never sent. The key is in no settings export or import, no
 * cloud sync and no debug info (each lists the keys it takes).
 * Assignment: P1 keeps its own login, and its account is never given to a unit. A unit takes, at its
 * hello (spect.js getTheOppositeSocialToken), the account it had before (a reconnect) or a free one
 * (not P1's, not another live unit's): with a valid token at once, else after a silent refresh
 * (Google: One Tap with the saved e-mail as login hint; Facebook: the SDK's status, when that account
 * is the browser's Facebook session). With none, P2 alone is asked (P3-P6 play as guests),
 * once per arena (lmMbLoginAsk below; on agar.io's own page, which has no silent Google refresh, a saved
 * Google account's click notice: lmMbAccAskClick), and the answer is saved here too; else a guest.
 * The order of these steps is spect.js getTheOppositeSocialToken's.
 * Units in play get their token refreshed silently near its expiry (visibilitychange, online,
 * pageshow, every 5 min), so a reconnect does not need the popup again. */
var LM_MB_ACC_KEY = 'lmMbAccounts';
/* a token closer than this to its expiry is not sent */
var LM_MB_ACC_SKEW = 2 * 60 * 1000;
/* a unit's token closer than this to its expiry is refreshed in the background */
var LM_MB_ACC_SOON = 10 * 60 * 1000;
/* a failed silent refresh of an account is not tried again for this long */
var LM_MB_ACC_RETRY = 10 * 60 * 1000;
/* a popup token whose account is not known (no id): the old 45 min limit */
var LM_MB_ACC_OLD_AGE = 45 * 60 * 1000;
var LM_MB_ACC_MAX = 24;
/** @type {LmMbAccount[] | null} */
var _lmMbAcc: LmMbAccount[] | null = null;
/* the "Add account" request (lmMbAccAdd) until its popup answers or is cancelled; _lmMbAccOpen: only
 * while its click opens the popup (lmMbLoginReq gives it then, never to a later main login click) */
/** @type {LmMbLoginReq | null} */
var _lmMbAccReq: LmMbLoginReq | null = null;
var _lmMbAccOpen = false;
var _lmMbAccSeq = 0;
/* the silent refreshes, one at a time (Google has one One Tap prompt): the accounts waiting for theirs */
/** @type {LmMbAccount[]} */
var _lmMbAccQueue: LmMbAccount[] = [];
var _lmMbAccRunning = false;
var _lmMbAccWatched = false;

/** @returns {LmMbAccount[]} the saved accounts, read once from localStorage */
function lmMbAccList(): LmMbAccount[] {
    if (_lmMbAcc) return _lmMbAcc;
    var list: LmMbAccount[] = [];
    _lmMbAcc = list;
    var raw: unknown = null;
    try { raw = JSON.parse(localStorage.getItem(LM_MB_ACC_KEY) || 'null'); } catch (e) { raw = null; }
    var now = Date.now();
    if (Array.isArray(raw)) for (var i = 0; i < raw.length && list.length < LM_MB_ACC_MAX; i++) {
        var a = lmMbAccClean(raw[i], now);
        if (a && !lmMbAccById(a.id)) list.push(a);
    }
    lmMbAccWatch();
    return list;
}
/** @param {unknown} v @param {number} now @returns {LmMbAccount | null} a stored entry checked field by field (JSON boundary) */
function lmMbAccClean(v: unknown, now: number): LmMbAccount | null {
    if (!v || typeof v !== 'object') return null;
    var o = v as Record<string, unknown>;
    var provider: LmMbAccount['provider'] | null = o['provider'] === 'google' ? 'google' : o['provider'] === 'facebook' ? 'facebook' : null;
    var id = typeof o['id'] === 'string' && o['id'].length <= 200 ? o['id'] : '';
    if (!provider || !id || id.indexOf(provider === 'google' ? 'g:' : 'f:') !== 0) return null;
    var str = function (x: unknown, max: number): string { return typeof x === 'string' ? x.slice(0, max) : ''; };
    var exp = typeof o['exp'] === 'number' && isFinite(o['exp']) ? o['exp'] : 0;
    var token = typeof o['token'] === 'string' && o['token'].length <= 8192 ? o['token'] : '';
    /* an expired token is dropped on load */
    if (!token || exp <= now) { token = ''; exp = 0; }
    var by = typeof o['by'] === 'string' && /^P\d{1,2}$/.test(o['by']) ? o['by'] : '';
    return { id: id, provider: provider, name: str(o['name'], 80), email: provider === 'google' ? str(o['email'], 200) : '', token: token, exp: exp, used: typeof o['used'] === 'number' && isFinite(o['used']) ? o['used'] : 0, by: by };
}
/* writes the list (the persisted fields only; tokens past their expiry are left out) and shows it */
function lmMbAccStore() {
    var list = lmMbAccList(), now = Date.now(), out = [];
    for (var i = 0; i < list.length; i++) {
        var a = list[i], live = !!a.token && a.exp > now;
        out.push({ id: a.id, provider: a.provider, name: a.name, email: a.email, token: live ? a.token : '', exp: live ? a.exp : 0, used: a.used, by: a.by });
    }
    try {
        if (out.length) localStorage.setItem(LM_MB_ACC_KEY, JSON.stringify(out));
        else localStorage.removeItem(LM_MB_ACC_KEY);
    } catch (e) { }
    lmMbAccRender();
}
/** @param {string} id @returns {LmMbAccount | null} */
function lmMbAccById(id: string): LmMbAccount | null {
    var list = lmMbAccList();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
}
/** @param {string | null | undefined} token @returns {LmMbAccount | null} */
function lmMbAccByToken(token: string | null | undefined): LmMbAccount | null {
    if (!token) return null;
    var list = lmMbAccList();
    for (var i = 0; i < list.length; i++) if (list[i].token === token) return list[i];
    return null;
}
/** @param {unknown} token @returns {LmGoogleIdProfile | null} a Google ID token's payload (master-oauth.js reads it) */
function lmMbAccJwt(token: unknown): LmGoogleIdProfile | null {
    var d = typeof window._lmDecodeJwtPayload === 'function' ? window._lmDecodeJwtPayload(token) : null;
    return d && typeof d === 'object' ? d as LmGoogleIdProfile : null;
}
/** @param {string} provider @param {string | null | undefined} token @param {string} [userID] @returns {string} the account id ('' unknown) */
function lmMbAccIdOf(provider: string, token: string | null | undefined, userID?: string): string {
    if (!token) return '';
    if (provider === 'facebook') return userID ? 'f:' + userID : '';
    var p = provider === 'google' ? lmMbAccJwt(token) : null;
    return p && typeof p.sub === 'string' && p.sub ? 'g:' + p.sub : '';
}
/** @returns {string} the main player's (P1) account id, '' when it is not logged in or not known */
/* a forced refresh (reason 11, 14, 15) takes master.accessToken away until it answers (up to 15 s):
 * P1 still plays with the dropped token's account (master._lmTokenDropped), no unit takes it */
function lmMbAccMainId(): string {
    var token = typeof master === 'undefined' || !master ? null : master.accessToken || master._lmTokenDropped;
    if (!token) return '';
    if (master.context === 'google') return lmMbAccIdOf('google', token);
    if (master.context === 'facebook') return lmMbAccIdOf('facebook', token, master._lmFbUserId || '');
    return '';
}
/** @param {Spect} u @returns {boolean} the unit still plays (not closed or removed, its slot still its own) */
function lmMbAccLive(u: Spect): boolean {
    return !u.closedByUser && !u._lmRemoved && (!u.slotId || typeof lmMbPlayers === 'undefined' || !lmMbPlayers || lmMbPlayers.isCurrent(u));
}
/** Current Agar.io socket's recorded social identity (not the next login's credential). */
function lmMbAccMainSentId(): string {
    var lm = window.legendmod;
    return lm && lm.serverType === 'agario' && lm._lmAuthSentSeq === (lm._connectSeq || 0) &&
        typeof lm.isSocketOpen === 'function' && lm.isSocketOpen() ? lm._lmAuthAccountId || '' : '';
}
/* The current socket and the next main login can differ. Keep both reserved until the
 * former socket closes, rather than giving its authenticated account to a secondary. */
function lmMbAccUser(a: LmMbAccount | null, unit?: Spect | null): string {
    if (!a) return '';
    if (a.id === lmMbAccMainSentId() || (typeof window.lmMbPaccMainRetiringId === 'function' && a.id === window.lmMbPaccMainRetiringId())) return 'P1';
    // A next-login preference never overrides a secondary's existing reservation.
    return lmMbAccSecondaryUser(a.id, unit) || (a.id === lmMbAccMainId() ||
        (typeof window.lmMbPaccMainSavedId === 'function' && a.id === window.lmMbPaccMainSavedId()) ? 'P1' : '');
}
function lmMbAccSecondaryUser(id: string, unit?: Spect | null): string {
    if (!id) return '';
    var a = lmMbAccById(id), u = a && a.unit;
    if (u && u !== unit && lmMbAccLive(u)) return 'P' + (u.slotId || u.number);
    // Removing a bank entry does not log its player out. A later sign-in of the same
    // account must still respect the live socket's recorded identity.
    if (typeof lmMbPlayers !== 'undefined' && lmMbPlayers && typeof lmMbPlayers.get === 'function') {
        var max = typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6;
        for (var sl = 2; sl <= max; sl++) {
            var other = lmMbPlayers.get(sl) as Spect | null;
            if (other && other !== unit && lmMbAccLive(other) && other.accessTokenSent &&
                other._lmAccId === id && other._lmAccIdGen === other.connectionGeneration) return 'P' + sl;
        }
    }
    return '';
}
function lmMbAccSessionState(a: LmMbAccount | null, _unit?: Spect | null): 'confirmed' | 'connecting' | 'failed' | 'inactive' {
    if (!a) return 'inactive';
    var now = Date.now(), lm = window.legendmod;
    var p1Sent = lmMbAccMainSentId();
    if (a.id === p1Sent && lm && lm.serverType === 'agario' && typeof lm.isSocketOpen === 'function' && lm.isSocketOpen() &&
        lm._lmAuthSentSeq === (lm._connectSeq || 0)) {
        if (lm.loginConfirmed === true) return 'confirmed';
        if (lm.accessTokenSent === true) return 'connecting';
    }
    if (typeof lmMbPlayers !== 'undefined' && lmMbPlayers && typeof lmMbPlayers.get === 'function') {
        var max = typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6;
        for (var sl = 2; sl <= max; sl++) {
            var u = lmMbPlayers.get(sl) as Spect | null;
            if (!u || !lmMbAccLive(u)) continue;
            if (u.accessTokenSent) {
                if (u._lmAccId === a.id && u._lmAccIdGen === u.connectionGeneration) {
                    return typeof u._lmAccountReady === 'function' && u._lmAccountReady() ? 'confirmed' : 'connecting';
                }
            } else if (a.unit === u &&
                (u._lmPaccGen === u.connectionGeneration || u._lmAccGen === u.connectionGeneration || window.MultiPending === u)) {
                return 'connecting';
            }
        }
    }
    return !lmMbAccValid(a, now) || !!a.failAt ? 'failed' : 'inactive';
}
window.lmMbAccSessionState = lmMbAccSessionState;
/* An ordinary main provider answer must not take another player's live/reserved account.
 * Fail before changing main identity or provider storage. No credential or account id in the notice. */
function lmMbAccMainAllowed(provider: string, token: string, fbId?: string): boolean {
    // The Agar.io account bank is not the Expanding Land authentication owner.
    var lm = window.legendmod;
    if (lm && (lm.serverType === 'expandingland' || lm.isLegendWorld === true)) return true;
    var id = lmMbAccIdOf(provider, token, fbId), user = lmMbAccSecondaryUser(id);
    if (!user) return true;
    lmMbAccToast('warning', lmT('game2.mbAcc.taken', [user]));
    return false;
}
/** @param {LmMbAccount} a @param {number} now @returns {boolean} */
function lmMbAccValid(a: LmMbAccount, now: number): boolean {
    return !!a.token && a.exp - LM_MB_ACC_SKEW > now;
}
/** @param {LmMbAccount} a @returns {boolean} a silent refresh may give it a token */
function lmMbAccCanRefresh(a: LmMbAccount): boolean {
    if (a.busy) return true;
    /* 10 min after a failed refresh; a wall clock set back since (a negative time) does not wait out the jump */
    var failAge = Date.now() - (a.failAt || 0);
    if (a.failAt && failAge >= 0 && failAge < LM_MB_ACC_RETRY) return false;
    if (a.provider === 'google') return !!a.email && typeof window._lmGisRefresh === 'function';
    return !!(window.FB && typeof window.FB.getLoginStatus === 'function');
}
/** @param {'info' | 'warning'} kind @param {string} text */
function lmMbAccToast(kind: 'info' | 'warning', text: string) {
    if (typeof toastr === 'undefined' || !toastr) return;
    toastr[kind]('<b>[' + _lmG1e(lmT('game2.tag.multibox')) + ']:</b> ' + _lmG1e(text));
}

/** @param {string} provider @param {string} token @param {string} [userID] Facebook's user id @param {number} [expiresIn] seconds
 * @returns {LmMbAccount | null} */
/* A login of a multibox popup (master-oauth.js, every provider path) or a silent refresh: the account
 * is added to the list, or its token and expiry updated. null: the account is not known (no id). */
function lmMbAccSave(provider: string, token: string, userID?: string, expiresIn?: number): LmMbAccount | null {
    var prov: LmMbAccount['provider'] | null = provider === 'google' ? 'google' : provider === 'facebook' ? 'facebook' : null;
    if (!token || !prov) return null;
    var id = lmMbAccIdOf(provider, token, userID);
    if (!id) return null;
    var now = Date.now(), p = provider === 'google' ? lmMbAccJwt(token) : null, secs = Number(expiresIn) || 0;
    var exp = p && typeof p.exp === 'number' ? p.exp * 1000 : secs > 0 ? now + secs * 1000 : now + LM_MB_ACC_OLD_AGE;
    var list = lmMbAccList(), a = lmMbAccById(id);
    if (!a) {
        /* full: the account used longest ago that no player plays with makes room */
        if (list.length >= LM_MB_ACC_MAX) {
            var drop = -1;
            /* #240: an account given to a profile is kept (lmMbPaccRefs) */
            for (var i = 0; i < list.length; i++) if (!lmMbAccUser(list[i]) && !list[i].busy && !lmMbPaccRefs(list[i].id) && (drop < 0 || list[i].used < list[drop].used)) drop = i;
            if (drop < 0) return null;
            list.splice(drop, 1);
        }
        a = { id: id, provider: prov, name: '', email: '', token: '', exp: 0, used: now, by: '' };
        list.push(a);
    }
    a.token = token;
    a.exp = exp;
    a.failAt = 0;
    /* the token's revision: a silent refresh started before a newer login of this account does not
     * put its older token back (lmMbAccRefreshRun, #146 LM-ACC-02) */
    a.rev = (a.rev || 0) + 1;
    if (p) {
        var nm = typeof p.name === 'string' && p.name ? p.name : typeof p.given_name === 'string' ? p.given_name : '';
        if (nm) a.name = nm.slice(0, 80);
        if (typeof p.email === 'string' && p.email) a.email = p.email.slice(0, 200);
    }
    if (provider === 'facebook' && !a.name) lmMbAccFbName(a);
    lmMbAccStore();
    return a;
}
window.lmMbAccSave = lmMbAccSave;
/** @param {LmMbAccount} a */
/* a Facebook account's name, asked with its own token (shown in the list only) */
function lmMbAccFbName(a: LmMbAccount) {
    var fb = window.FB, tok = a.token;
    if (!fb || typeof fb.api !== 'function' || !tok) return;
    try {
        fb.api('/me', { fields: 'name', access_token: tok }, function (r) {
            if (r && typeof r.name === 'string' && r.name && lmMbAccById(a.id) === a) { a.name = r.name.slice(0, 80); lmMbAccStore(); }
        });
    } catch (e) { }
}
/** @param {string} id */
/* Settings > MultiBox: the account's remove button. No unit picks it again (lmMbAccPick), nor the old
 * flow: its token kept in master for the next multibox login (master-oauth.js) goes with it, else the
 * next unit's hello would send it (lmMbTokenUsable no longer knows who plays with it) and log out the
 * unit that still plays with it. That unit plays on; a new login of the account saves it again. */
function lmMbAccRemove(id: string) {
    var list = lmMbAccList();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) {
        var tok = list[i].token;
        list.splice(i, 1);
        if (typeof window.lmMbPaccMainRemoved === 'function') window.lmMbPaccMainRemoved(id);
        if (tok && typeof master !== 'undefined' && master) {
            if (master.accessTokenGPlus === tok) master.accessTokenGPlus = null;
            if (master.accessTokenFB === tok) master.accessTokenFB = null;
        }
        break;
    }
    lmMbAccStore();
}
/** @param {LmMbAccount} a @param {Spect} unit */
/* a plays on unit now: who used it last and when (shown in the list) */
/* #240 review PACC-R13: a socket sends one token, so the account it sent is the unit's only one: another
 * account still reserved by this unit (an older login, a reservation of before) is released here, and the
 * unit keeps the id of the account sent on this connection (_lmAccId, _lmAccIdGen): the badge and the
 * Profiles tab name that account, never an older association */
function lmMbAccUsedBy(a: LmMbAccount, unit: Spect) {
    var list = lmMbAccList();
    for (var i = 0; i < list.length; i++) if (list[i] !== a && list[i].unit === unit) list[i].unit = null;
    a.unit = unit;
    unit._lmAccId = a.id;
    unit._lmAccIdGen = unit.connectionGeneration;
    a.used = Date.now();
    var n = unit.slotId || unit.number;
    if (n) a.by = 'P' + n;
}
/** @param {Spect} unit @param {string} token */
/* the old flow sent token on unit: its account (when saved) plays there now */
function lmMbAccAttach(unit: Spect, token: string) {
    var a = lmMbAccByToken(token);
    if (!a) return;
    lmMbAccUsedBy(a, unit);
    lmMbAccStore();
}
/** @param {Spect} unit @param {string} token the token it sent */
/* the server refused the token unit sent (spect/unit-spawn.js _lm102): its account's token is dropped
 * (only the account that holds that token: another one the unit used before keeps its own) */
function lmMbAccRefused(unit: Spect, token: string) {
    var list = lmMbAccList(), changed = false;
    for (var i = 0; i < list.length; i++) if (list[i].unit === unit && list[i].token && list[i].token === token) { list[i].token = ''; list[i].exp = 0; changed = true; }
    if (changed) lmMbAccStore();
}
/** @param {Spect} unit @param {string} token @param {number | undefined} at @returns {boolean} */
/* the old flow's cached token of the other provider may go to unit: before its saved account's expiry
 * and while no other player plays with that account (an account not known: 45 min after its login) */
function lmMbTokenUsable(unit: Spect, token: string, at: number | undefined): boolean {
    var a = lmMbAccByToken(token);
    if (!a) return Date.now() - (at || 0) < LM_MB_ACC_OLD_AGE;
    /* #240 review PACC-R14: the same eligibility as the bank's own pick (lmMbAccPick): an account given to
     * another profile is that profile's only, also as a cached token */
    return lmMbAccValid(a, Date.now()) && !lmMbAccUser(a, unit) && lmMbPaccFreeFor(unit, a);
}

/** @param {Spect} unit @returns {LmMbAccount | null} the saved account unit logs in with, null: none */
/* its own account of before (a reconnect) first, then a free one; one with a valid token before one
 * that needs a silent refresh */
function lmMbAccPick(unit: Spect): LmMbAccount | null {
    var list = lmMbAccList();
    if (!list.length) return null;
    var now = Date.now(), best: LmMbAccount | null = null, bestRank = 0;
    for (var i = 0; i < list.length; i++) {
        var a = list[i];
        /* #240: an account given to another profile is that profile's only */
        if (lmMbAccUser(a, unit) || !lmMbPaccFreeFor(unit, a)) continue;
        var rank = lmMbAccValid(a, now) ? 4 : lmMbAccCanRefresh(a) ? 1 : 0;
        if (!rank) continue;
        if (a.unit === unit) rank += 2;
        if (rank > bestRank) { best = a; bestRank = rank; }
    }
    return best;
}
/** @param {Spect} unit @returns {boolean} */
/* Steps 1 and 2 of a unit socket's login (spect.js getTheOppositeSocialToken): unit logs in with its
 * own saved account of before, else a free one of the bank (lmMbAccPick), reserved (acc.unit) before
 * its token is sent (true: sent, or its silent refresh runs and its answer logs it in; a token goes
 * only to agar.io's servers: sendAccessToken, integrity). false: no saved account for it (steps 3-4). */
function lmMbAccLogin(unit: Spect): boolean {
    var gen = unit.connectionGeneration;
    if (!unit.integrity || unit._lmAccSkip === gen) return false;
    if (unit._lmAccGen === gen) return true;
    var a = lmMbAccPick(unit);
    if (!a) return false;
    var acc = a, prevUnit = acc.unit || null;
    /* taken by this unit now: no other unit picks it while its refresh runs */
    acc.unit = unit;
    if (lmMbAccValid(acc, Date.now())) {
        if (lmMbAccSend(unit, acc)) return true;
        /* the token did not go out (the socket closed, no cipher yet, the send refused): this attempt's
         * reservation goes, the old flow below runs as with no saved account (it was reported as
         * logged in and the account kept from the other units, #146 LM-ACC-01) */
        if (acc.unit === unit) acc.unit = prevUnit;
        return false;
    }
    unit._lmAccGen = gen;
    lmMbAccRefresh(acc, function (ok: boolean) {
        if (unit._lmAccGen !== gen) return;
        unit._lmAccGen = -1;
        /* a reconnect, a removal, a login or a spawn of this socket since: nothing to do here */
        if (unit.closedByUser || unit.connectionGeneration !== gen || unit.accessTokenSent || unit._lmSpawnGen === gen || !lmMbAccLive(unit)) return;
        /* #240 review PACC-R15: the profile was given Guest or an account while this Automatic refresh ran:
         * that choice decides now; this account is not sent and its reservation goes */
        if (lmMbPaccBound(unit)) {
            if (acc.unit === unit) acc.unit = null;
            unit.getTheOppositeSocialToken();
            return;
        }
        if (ok && acc.unit === unit && lmMbAccValid(acc, Date.now()) && !lmMbAccUser(acc, unit) && lmMbPaccFreeFor(unit, acc) && lmMbAccSend(unit, acc)) return;
        if (acc.unit === unit) {
            acc.unit = null;
            /* said, not silent: the unit goes on without its saved account (the old flow below, often
             * a guest with its profile name); "Add account" signs it in again with a click */
            if (!ok) lmMbAccToast('warning', lmT('game2.mbAcc.refreshFailed', ['P' + (unit.slotId || unit.number), acc.name || lmT('game2.mbAcc.unnamed', [acc.provider === 'google' ? 'Google' : 'Facebook'])]));
        }
        /* no saved account for this socket: the decision goes on at step 3 (asked, or a guest) */
        unit._lmAccSkip = gen;
        unit.getTheOppositeSocialToken();
    }, true);
    return true;
}
/** @param {Spect} unit @param {LmMbAccount} a @returns {boolean} the token went out on unit's socket now
 * (sendAccessToken: accessTokenSent); false: not sent (not agar.io, the socket closed or without its
 * cipher, the send refused, or a token sent on it before), and the account is not recorded as unit's */
function lmMbAccSend(unit: Spect, a: LmMbAccount): boolean {
    if (unit.accessTokenSent) return false;
    if (a.provider === 'google') unit.sendGplusToken(a.token);
    else unit.sendFbToken(a.token);
    if (!unit.accessTokenSent) return false;
    unit._lmPaccHold = -1;
    unit._lmPaccHoldWhy = '';
    console.log('[SPECT] Login Tokens - Multi: saved ' + a.provider + ' account');
    lmMbAccUsedBy(a, unit);
    lmMbAccStore();
    return true;
}

/* ---- A saved Google account that only a click signs in again ------------------------------------
 * On agar.io itself (the userscript or extension over agar.io's page) Google sign-in is gapi.auth2 with
 * agar.io's client (master-oauth.js setup); the silent refresh with the saved e-mail (_lmGisRefresh) is
 * Google Identity Services', set up on our sites only. There a saved Google account past its 1 h token
 * could not be refreshed (lmMbAccCanRefresh) and was skipped: the unit's old flow then clicked the
 * Google button without a user gesture (the browser blocks that popup) and the unit played as a guest.
 * Now the unit waits for its login as under a popup (_lmPendLogin: at most 60 s, then a guest) and a
 * notice offers the sign-in: its click opens Google's popup inside that click. Not while P1 plays with
 * Google: gapi.auth2 keeps one signed-in user, and the unit's sign-in would replace P1's (its token
 * refresh, its next load). An account is offered once per LM_MB_ACC_RETRY (failAt). */
/** @param {Spect} unit @returns {LmMbAccount | null} the saved Google account unit may sign in again with a click */
function lmMbAccClickPick(unit: Spect): LmMbAccount | null {
    if (typeof window._lmGisRefresh === 'function' || typeof master === 'undefined' || !master || master.context === 'google') return null;
    /* another unit waits for its login popup: one popup at a time (lmMbTokenSlot decides then) */
    if (window.MultiPending && window.MultiPending !== unit) return null;
    var list = lmMbAccList(), now = Date.now(), best: LmMbAccount | null = null;
    for (var i = 0; i < list.length; i++) {
        var a = list[i], failAge = now - (a.failAt || 0);
        if (a.provider !== 'google' || a.busy || lmMbAccValid(a, now) || lmMbAccUser(a, unit) || !lmMbPaccFreeFor(unit, a)) continue;
        if (a.failAt && failAge >= 0 && failAge < LM_MB_ACC_RETRY) continue;
        if (a.unit === unit) return a;
        if (!best || a.used > best.used) best = a;
    }
    return best;
}
/** @param {Spect} unit @returns {boolean} true: unit waits for the click (a prompt of step 3, lmMbLoginAsk);
 * false: no such account, or Google's sign-in not ready (lmMbLoginAsk waits for it, bounded) */
function lmMbAccAskClick(unit: Spect): boolean {
    var a = lmMbAccClickPick(unit);
    if (!a || !lmMbLoginReady('google')) return false;
    a.failAt = Date.now();
    var id = lmMbLoginClickWait(unit, 'google', lmT('game2.mbAcc.reloginClick', ['P' + (unit.slotId || unit.number), a.name || a.email || lmT('game2.mbAcc.unnamed', ['Google'])]));
    unit._lmAccClick = id;
    return true;
}
/** @returns {boolean} a sign-in popup opened now would be blocked: the page has no user activation */
/* The old flow (spect.js getTheOppositeSocialToken) opened the other provider's popup from the unit's
 * hello, a socket message: the browser opens a popup only within a few seconds of a click or key
 * (transient user activation), so on agar.io's page Google's (gapi.auth2) failed as
 * popup_blocked_by_browser and Facebook's FB.login often never answered: the unit waited 60 s ("taking
 * a long time to start") and then played as a guest under the profile nick (owner report 2026-12-08).
 * navigator.userActivation tells; a browser without it: false (the popup is tried as before). */
function lmMbLoginNeedsClick(): boolean {
    var ua = typeof navigator !== 'undefined' && navigator ? navigator.userActivation : undefined;
    return !!ua && ua.isActive === false;
}
/** @param {Spect} unit @param {'google' | 'facebook'} provider @param {string} text the notice @returns {number} its login request (_lmPendId) */
/* unit waits for its login popup as under one (_lmPendLogin: the 60 s bound, then _lmLoginEnd) with a
 * notice whose click opens provider's popup for it inside that click (lmMbAccClick); nothing is opened
 * or clicked before the player's click */
function lmMbLoginClickWait(unit: Spect, provider: 'google' | 'facebook', text: string): number {
    unit._lmPendLogin(provider);
    var id = unit._lmPendId || 0;
    unit._lmLoginClick = id;
    if (typeof toastr !== 'undefined' && toastr) {
        toastr.warning('<b>[' + _lmG1e(lmT('game2.tag.multibox')) + ']:</b> ' + _lmG1e(text), '',
            { timeOut: 60000, extendedTimeOut: 5000, onclick: function () { lmMbAccClick(unit, id, provider); } });
    }
    return id;
}
/** @param {Spect} unit @param {'google' | 'facebook'} provider @returns {boolean} true: unit waits for the click (spect.js
 * getTheOppositeSocialToken, the old flow); false: a popup may open now (the page has user activation) */
function lmMbLoginAskClick(unit: Spect, provider: 'google' | 'facebook'): boolean {
    if (!lmMbLoginNeedsClick()) return false;
    lmMbLoginClickWait(unit, provider, lmT('game2.mbAcc.loginClick', ['P' + (unit.slotId || unit.number), provider === 'google' ? 'Google' : 'Facebook']));
    return true;
}

/* ---- Step 3 of a unit socket's login: asked (spect.js getTheOppositeSocialToken) -------------------
 * Only when the bank had nothing for it (steps 1-2, lmMbAccLogin), and only P2 (owner 2026-12-11: "only
 * P2 ever be asked"; P3-P6 never see a popup or a click notice, also not a saved Google account's), once per arena (the server it plays on: a decline, a cancel or a
 * wait that ran out is not asked again there; a new arena asks again), one prompt at a time
 * (lmMbTokenSlot, window.MultiPending). The provider is the one P1 does not play with (never P1's
 * account; on agar.io's page no Google for a unit while P1 plays with Google: gapi.auth2 holds one user).
 * Its answer is saved to the bank by master-oauth.js (lmMbAccSave), reserved (lmMbAccAttach) and sent on
 * the unit's current socket (lmMbLoginDone -> MultiTokenReady); an account another player plays with:
 * the "taken" notice and a guest. Owner report 2026-12-11: P2 got no login when Google's library was
 * still loading at the first Tab (a guest with a console line only, and the click of a saved account
 * was later offered to P3); now P2 waits for it LM_MB_LOGIN_READY_MS at most, then plays as a guest with
 * a notice whose click still logs it in on its current socket (lmMbLoginLate), no reconnect. */
var LM_MB_LOGIN_READY_MS = 6000;
var LM_MB_LOGIN_READY_STEP = 250;
/* the arena (its server address) where a unit was asked last: never again there */
var _lmMbLoginArena = '';
/** @param {Spect} unit @returns {string} the server unit plays on (connect(): legendmod.ws) */
function lmMbLoginArenaOf(unit: Spect): string {
    return String(unit.ws || '');
}
/** @returns {'google' | 'facebook' | null} the provider a unit logs in with: the one P1 does not play with (null: P1 not logged in) */
function lmMbLoginProvider(): 'google' | 'facebook' | null {
    if (typeof master === 'undefined' || !master) return null;
    return master.context === 'facebook' ? 'google' : master.context === 'google' ? 'facebook' : null;
}
/** @param {'google' | 'facebook'} provider @returns {boolean} a click on its login starts a sign-in now (master-oauth.js) */
function lmMbLoginReady(provider: 'google' | 'facebook'): boolean {
    if (provider === 'facebook') return !!(window.FB && typeof window.FB.login === 'function' && typeof window.facebookRelogin === 'function');
    var gBtn = typeof document !== 'undefined' ? document.getElementById('gplusLogin') : null;
    return !!gBtn && typeof window._lmGoogleLoginReady === 'function' && window._lmGoogleLoginReady();
}
/** @param {Spect} unit @returns {boolean} unit may be asked now (step 3): P2 only (a unit without a slot, an older
 * spect.js, is P2 too), on agar.io (a token goes nowhere else), not asked in this arena yet, no other
 * unit's prompt open (one at a time: tokenSlot) */
function lmMbLoginMayAsk(unit: Spect): boolean {
    if (unit.slotId && unit.slotId !== 2) return false;
    if (!unit.integrity || (_lmMbLoginArena && _lmMbLoginArena === lmMbLoginArenaOf(unit))) return false;
    var mp = window.MultiPending;
    if (mp && mp !== unit && mp._lmPendBound()) return false;
    return typeof lmMbTokenSlot !== 'function' || lmMbTokenSlot(unit);
}
/** @param {Spect} unit @param {'google' | 'facebook'} provider */
/* the prompt itself, the provider's sign-in ready: the click of a saved Google account (lmMbAccAskClick),
 * else the notice whose click opens the popup (no user activation), else the popup now */
function lmMbLoginOpen(unit: Spect, provider: 'google' | 'facebook') {
    if (provider === 'google' && lmMbAccAskClick(unit)) return;
    if (lmMbLoginAskClick(unit, provider)) return;
    unit._lmPendLogin(provider);
    if (provider === 'google') {
        var gBtn = document.getElementById('gplusLogin');
        if (gBtn) gBtn.click();
    } else master.facebookLogin('multibox');
}
/** @param {Spect} unit @returns {boolean} step 3: true, unit is asked (or the last popup's token, its account free,
 * went out); false: not asked (step 4, a guest) */
function lmMbLoginAsk(unit: Spect): boolean {
    var provider = lmMbLoginProvider();
    if (!provider || !lmMbLoginMayAsk(unit)) return false;
    var prov: 'google' | 'facebook' = provider;
    /* the last popup's answer kept in master, its account free (lmMbTokenUsable): no second popup */
    var cached = prov === 'google' ? master.accessTokenGPlus : master.accessTokenFB;
    if (cached && lmMbTokenUsable(unit, cached, prov === 'google' ? master.accessTokenGPlusAt : master.accessTokenFBAt)) {
        MultiTokenReady(unit);
        return true;
    }
    _lmMbLoginArena = lmMbLoginArenaOf(unit);
    if (lmMbLoginReady(prov)) {
        lmMbLoginOpen(unit, prov);
        return true;
    }
    /* not ready yet (its library still loading): the unit waits for it as for its popup (_lmPendLogin:
     * no spawn meanwhile), LM_MB_LOGIN_READY_MS at most (LM-R01), then plays as a guest now with a notice
     * whose click still logs it in. Its socket or slot changing, a cancel or another login ends the wait. */
    unit._lmPendLogin(prov);
    var id = unit._lmPendId, left = Math.ceil(LM_MB_LOGIN_READY_MS / LM_MB_LOGIN_READY_STEP);
    var step = function () {
        if (window.MultiPending !== unit || unit._lmPendId !== id || !unit._lmPendBound()) return;
        if (lmMbLoginReady(prov)) { lmMbLoginOpen(unit, prov); return; }
        if (--left > 0) { setTimeout(step, LM_MB_LOGIN_READY_STEP); return; }
        /* PACC-R15: a profile given Guest or an account meanwhile decides in _lmLoginEnd: no guest notice */
        if (unit._lmLoginEnd(true) && !lmMbPaccBound(unit)) lmMbLoginGuestNotice(unit, prov);
    };
    setTimeout(step, LM_MB_LOGIN_READY_STEP);
    return true;
}
/** @param {Spect} unit @param {'google' | 'facebook'} provider */
/* unit plays as a guest because its sign-in was not ready: said, with a notice whose click logs it in on
 * this socket (lmMbLoginLate) */
function lmMbLoginGuestNotice(unit: Spect, provider: 'google' | 'facebook') {
    var gen = unit.connectionGeneration, epoch = unit.slotEpoch;
    if (typeof toastr === 'undefined' || !toastr) return;
    toastr.warning('<b>[' + _lmG1e(lmT('game2.tag.multibox')) + ']:</b> ' +
        _lmG1e(lmT('game2.mbAcc.guestClick', ['P' + (unit.slotId || unit.number), provider === 'google' ? 'Google' : 'Facebook'])), '',
        { timeOut: 60000, extendedTimeOut: 5000, onclick: function () { lmMbLoginLate(unit, gen, epoch, provider); } });
}
/** @param {Spect} unit @param {number} gen @param {number} epoch @param {'google' | 'facebook'} provider @returns {boolean}
 * the provider's popup opened for unit (true) */
/* The click on lmMbLoginGuestNotice: unit, already a guest on this socket (gen) and slot (epoch), logs in
 * now; inside that click the popup may open (lmMbAccClick). Its answer is saved to the bank and sent on
 * the same socket (lmMbLoginDone -> MultiTokenReady: sendAccessToken, once per socket), with no
 * reconnect and no end of the life: agar.io takes a token on a socket that already plays (the main
 * client sends one after a login during play, master.doLoginWithFB -> login()), and the unit's next
 * spawn on it plays with that account. Nothing when the socket or slot changed, a token went out on it
 * already, or another unit's prompt is open. */
function lmMbLoginLate(unit: Spect, gen: number, epoch: number, provider: 'google' | 'facebook'): boolean {
    if (unit.closedByUser || unit.connectionGeneration !== gen || unit.slotEpoch !== epoch || unit.accessTokenSent) return false;
    if (unit.slotId && typeof lmMbPlayers !== 'undefined' && lmMbPlayers && !lmMbPlayers.isCurrent(unit)) return false;
    var mp = window.MultiPending;
    if (mp && mp !== unit && mp._lmPendBound()) { lmMbAccToast('info', lmT('game2.mbAcc.busy')); return false; }
    unit._lmPendLogin(provider);
    var id = unit._lmPendId || 0;
    unit._lmLoginClick = id;
    return lmMbAccClick(unit, id, provider);
}
/** @param {Spect} unit @param {number} id @param {'google' | 'facebook'} [provider] @returns {boolean} the notice's click: the
 * provider's popup opens for unit (true) */
function lmMbAccClick(unit: Spect, id: number, provider?: 'google' | 'facebook'): boolean {
    /* its wait ended (60 s, a cancel, a removal, another login) or is another request's: nothing */
    if (window.MultiPending !== unit || unit._lmPendId !== id || unit._lmLoginClick !== id || !unit._lmPendBound()) return false;
    if (provider && unit._lmPendProv && unit._lmPendProv !== provider) return false;
    /* Revalidate main provider before saved-account reauth click so switching P1 to Google cannot be hijacked:
     * the unit plays as a guest, as lmMbAccClickDone does then (with false it stayed connected and never
     * spawned, with no message: #146 LM-B07) */
    if (provider === 'google' && unit._lmAccClick === id && typeof master !== 'undefined' && master && master.context === 'google') {
        unit._lmAccClick = 0;
        lmMbAccToast('warning', lmT('game2.mbAcc.taken', ['P1']));
        unit._lmLoginEnd(true);
        return false;
    }
    if (provider === 'facebook') {
        if (!(window.FB && typeof window.FB.login === 'function' && typeof window.facebookRelogin === 'function')) {
            lmMbAccToast('warning', lmT('game2.mbAcc.unavailable', ['Facebook']));
            unit._lmLoginEnd(true);
            return false;
        }
        /* inside the player's click: FB.login may open its popup (master-oauth.js takes it for this
         * unit's request, lmMbLoginReq; its answer: lmMbLoginDone -> MultiTokenReady) */
        master.facebookLogin('multibox');
        return true;
    }
    var gBtn = document.getElementById('gplusLogin');
    if (!gBtn || typeof window._lmGoogleLoginReady !== 'function' || !window._lmGoogleLoginReady()) {
        lmMbAccToast('warning', lmT('game2.mbAcc.unavailable', ['Google']));
        unit._lmLoginEnd(true);
        return false;
    }
    /* inside the player's click: the browser lets gapi.auth2 open its popup (master-oauth.js takes it
     * for this unit's request, lmMbLoginReq) */
    gBtn.click();
    return true;
}
/** @param {Spect} unit */
/* the popup of that click answered (lmMbLoginDone; master-oauth.js saved its token first): unit logs in
 * with that account when no other player plays with it (never P1's), else it plays as a guest */
function lmMbAccClickDone(unit: Spect) {
    unit._lmAccClick = 0;
    if (unit._multiPendingTimer) { clearTimeout(unit._multiPendingTimer); unit._multiPendingTimer = null; }
    /* #240 review PACC-R15: a choice made on the profile's badge meanwhile decides (lmMbPaccLogin) */
    if (lmMbPaccRedecide(unit)) return;
    if (typeof master !== 'undefined' && master && master.context === 'google') {
        lmMbAccToast('warning', lmT('game2.mbAcc.taken', ['P1']));
        unit._lmSpawn('hello');
        return;
    }
    var a = lmMbAccByToken(master.accessTokenGPlus), user = lmMbAccUser(a, unit);
    /* PACC-R14: an account given to another profile is that profile's only (lmMbPaccFreeFor, as lmMbAccPick) */
    if (a && !user && lmMbAccValid(a, Date.now()) && lmMbPaccFreeFor(unit, a)) {
        /* reserved for unit before its token goes out (no other unit picks it meanwhile) */
        var prevUnit = a.unit || null;
        a.unit = unit;
        if (lmMbAccSend(unit, a)) return;
        if (a.unit === unit) a.unit = prevUnit;
    }
    if (user) lmMbAccToast('warning', lmT('game2.mbAcc.taken', [user]));
    unit._lmSpawn('hello');
}
/** @param {LmMbAccount} a @param {(ok: boolean) => void} cb @param {boolean} [unitWaits] a unit's login waits for it */
/* a silent refresh of a's token (one at a time); cb(true): a has a fresh token of the same account.
 * A unit's login (unitWaits) goes before the background refreshes not started yet, and its wait is
 * bounded from its own request: LM_MB_ACC_WAIT later cb(false) (the unit goes on without the account),
 * the refresh itself still runs in turn. The 20 s bound of lmMbAccRefreshRun counted only from the
 * start of the run, so a unit behind other refreshes waited 20 s for each (#146 LM-ACC-03). */
var LM_MB_ACC_WAIT = 20000;
function lmMbAccRefresh(a: LmMbAccount, cb: (ok: boolean) => void, unitWaits?: boolean) {
    var waiter = cb;
    if (unitWaits) {
        var settled = false;
        var bound = setTimeout(function () {
            if (settled) return;
            settled = true;
            var w = a.waiters || [], i = w.indexOf(waiter);
            if (i >= 0) w.splice(i, 1);
            cb(false);
        }, LM_MB_ACC_WAIT);
        waiter = function (ok: boolean) {
            if (settled) return;
            settled = true;
            clearTimeout(bound);
            cb(ok);
        };
    }
    (a.waiters = a.waiters || []).push(waiter);
    if (a.busy) {
        /* queued behind background refreshes: moved to the front */
        var at = _lmMbAccQueue.indexOf(a);
        if (unitWaits && at > 0) { _lmMbAccQueue.splice(at, 1); _lmMbAccQueue.unshift(a); }
        return;
    }
    a.busy = true;
    if (unitWaits) {
        /* after the other unit logins already waiting, before the background ones */
        var k = 0;
        while (k < _lmMbAccQueue.length && _lmMbAccQueue[k]!.unitWaits) k++;
        _lmMbAccQueue.splice(k, 0, a);
    } else _lmMbAccQueue.push(a);
    if (unitWaits) a.unitWaits = true;
    lmMbAccNext();
}
function lmMbAccNext() {
    if (_lmMbAccRunning) return;
    var a = _lmMbAccQueue.shift();
    if (!a) return;
    _lmMbAccRunning = true;
    a.unitWaits = false;
    lmMbAccRefreshRun(a);
}
/** @param {LmMbAccount} a */
/* Owner report 2026-12-15 ("sign in needed? it should auto sign in"): Google's silent sign-in answers at once
 * with no token, without asking Google, while it cannot ask yet (its library still loading at page start,
 * another refresh such as P1's own in progress, the player's own Google click waiting): notAsked. That is no
 * failed refresh: the run asks again each second within its own 20 s bound (no request is made meanwhile)
 * and, never having asked, sets no 10 min retry wait (failAt) at its end, so a bound account restored at page
 * start signs in on its own once Google is ready. A refusal by Google itself (its cool-down, a click needed)
 * stays a failed refresh: the badge says how to sign in again (one click on it). */
/* #240 review PACC-R19: Google's request still open when the run's 20 s are over ends by Google's own deadline
 * (One Tap 15 s, master-oauth.js _lmGisRefresh): the run waits for that answer, at most this long more */
var LM_MB_ACC_ASK_GRACE = 16000;
function lmMbAccRefreshRun(a: LmMbAccount) {
    var settled = false, timer = 0, retry = 0, rev = a.rev || 0, notAsked = false;
    /* asking: this run's request to Google not answered yet; local: the run ended by its own wait, not by an answer */
    var asking = false, local = false, over = false;
    var end = function (token: string | null, userID?: string, expiresIn?: number) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearTimeout(retry);
        /* a newer login of this account saved its token meanwhile (lmMbAccSave: rev): this older
         * answer is not saved over it; the waiters get the account as it is now, and this is no
         * failed refresh (#146 LM-ACC-02) */
        var superseded = (a.rev || 0) !== rev;
        /* only a token of this very account (One Tap or Facebook may answer with another one) */
        var ok = superseded ? lmMbAccById(a.id) === a && lmMbAccValid(a, Date.now())
            : !!token && lmMbAccById(a.id) === a && lmMbAccIdOf(a.provider, token, userID) === a.id && !!lmMbAccSave(a.provider, token, userID, expiresIn);
        /* PACC-R19: a wait of ours that ran out with Google's answer still to come is no refusal by Google */
        if (!ok && !superseded && !notAsked && !(local && a.provider === 'google')) a.failAt = Date.now();
        a.busy = false;
        var w = a.waiters || [];
        a.waiters = [];
        _lmMbAccRunning = false;
        for (var i = 0; i < w.length; i++) { try { w[i](ok); } catch (e) { console.error('[SPECT] Saved account refresh:', e); } }
        lmMbAccNext();
    };
    timer = setTimeout(function () {
        timer = 0;
        if (settled) return;
        /* PACC-R19: Google still has this run's request: its answer (a token, or its refusal at its own deadline)
         * ends the run and decides failAt; the next account waits for it, bounded (LM_MB_ACC_ASK_GRACE). The units
         * waiting have their own bound (LM_MB_ACC_WAIT) */
        if (asking) {
            over = true;
            timer = setTimeout(function () { timer = 0; local = true; end(null); }, LM_MB_ACC_ASK_GRACE);
            return;
        }
        local = true;
        end(null);
    }, 20000);
    var askGoogle = function () {
        retry = 0;
        notAsked = false;
        if (settled) return;
        try {
            if (lmMbAccById(a.id) !== a || typeof window._lmGisRefresh !== 'function') { end(null); return; }
            asking = true;
            window._lmGisRefresh(function (t: string | null, waitMore?: boolean) {
                /* this run's own request only: a run that ended ignores it (end: settled) */
                asking = false;
                if (!t && waitMore === true && !settled) {
                    notAsked = true;
                    /* past the 20 s: no new request (it ends, never asked: no retry wait) */
                    if (over) { end(null); return; }
                    if (!retry) retry = setTimeout(askGoogle, 1000) as unknown as number;
                    return;
                }
                end(t);
            }, a.email, true);
        } catch (e) {
            asking = false;
            end(null);
        }
    };
    try {
        if (lmMbAccById(a.id) !== a) end(null);
        else if (a.provider === 'google' && a.email && typeof window._lmGisRefresh === 'function') askGoogle();
        else if (a.provider === 'facebook' && window.FB && typeof window.FB.getLoginStatus === 'function') {
            window.FB.getLoginStatus(function (res) {
                var ar = res && res.status === 'connected' ? res.authResponse : null;
                end(ar && ar.accessToken ? ar.accessToken : null, ar && ar.userID ? ar.userID : '', ar && ar.expiresIn ? ar.expiresIn : 0);
            }, true);
        } else end(null);
    } catch (e) {
        end(null);
    }
}
/* the tokens of the units in play near their expiry: refreshed silently, so a reconnect has one */
function lmMbAccDue() {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    var list = lmMbAccList(), now = Date.now();
    for (var i = 0; i < list.length; i++) {
        var a = list[i];
        if (a.unit && lmMbAccLive(a.unit) && !a.busy && a.exp - now < LM_MB_ACC_SOON && lmMbAccCanRefresh(a)) lmMbAccRefresh(a, function () { });
    }
    /* owner report 2026-12-15: a player held because its profile's account could not be signed in silently
     * (lmMbPaccHold 'reauth') tries again on its own once that account may be refreshed again (its 10 min wait
     * over, Google or Facebook ready): the same check (5 min, a return to the tab, back online), one decision
     * per held player and account (lmMbPaccResume); a held player whose account is still waiting stays held */
    if (typeof lmMbPlayers === 'undefined' || !lmMbPlayers) return;
    var max = typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6;
    for (var sl = 2; sl <= max; sl++) {
        var u = lmMbPlayers.get(sl) as Spect | null;
        var key = u && !u.closedByUser && u.connectionGeneration && u._lmPaccHold === u.connectionGeneration ? String(u._lmPaccHoldWhy || '') : '';
        if (key.indexOf('reauth:') !== 0) continue;
        var held = lmMbAccById(key.slice(7));
        if (held && !held.busy && (lmMbAccValid(held, now) || lmMbAccCanRefresh(held))) lmMbPaccResume(-1, held.id);
    }
}
function lmMbAccWatch() {
    if (_lmMbAccWatched || typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
    _lmMbAccWatched = true;
    document.addEventListener('visibilitychange', lmMbAccDue);
    window.addEventListener('online', lmMbAccDue);
    window.addEventListener('pageshow', lmMbAccDue);
    setInterval(lmMbAccDue, 5 * 60 * 1000);
}

/** @param {'google' | 'facebook'} provider @returns {boolean} */
/* Settings > MultiBox "Add Google account" / "Add Facebook account" (a click): the provider's login
 * popup opens for the account list only (no unit, never the main player's login). */
/* want: the account a profile's badge signs in again ("Sign in again", #240 review PACC-R05): an answer
 * of another account is said as such and the profile keeps its own (lmMbAccAddDone) */
function lmMbAccAdd(provider: 'google' | 'facebook', want?: string, onChoice?: () => boolean): boolean {
    if (lmMbPaccRealm() !== 'agario') return false;
    if (window.MultiPending) { lmMbAccToast('info', lmT('game2.mbAcc.busy')); return false; }
    var label = provider === 'google' ? 'Google' : 'Facebook';
    var gBtn = provider === 'google' ? document.getElementById('gplusLogin') : null;
    if (provider === 'google' ? !gBtn : !(window.FB && typeof window.FB.login === 'function' && typeof window.facebookRelogin === 'function')) {
        lmMbAccToast('warning', lmT('game2.mbAcc.unavailable', [label]));
        return false;
    }
    var req: LmMbLoginReq = { unit: null, id: ++_lmMbAccSeq, provider: provider, purpose: 'save' };
    if (want) req.want = want;
    if (onChoice) req.onChoice = onChoice;
    _lmMbAccReq = req;
    _lmMbAccOpen = true;
    try {
        if (gBtn) gBtn.click();
        else master.facebookLogin('multibox');
    } finally {
        _lmMbAccOpen = false;
    }
    return true;
}
/** @param {LmMbLoginReq} req @returns {boolean} the "Add account" popup req answered (its token was saved first) */
function lmMbAccAddDone(req: LmMbLoginReq): boolean {
    if (req !== _lmMbAccReq) return false;
    _lmMbAccReq = null;
    var a = lmMbAccByToken(req.provider === 'google' ? master.accessTokenGPlus : master.accessTokenFB);
    var name = a ? a.name || lmT('game2.mbAcc.unnamed', [a.provider === 'google' ? 'Google' : 'Facebook']) : '';
    var want = req.want || '';
    /* A badge-originated add or mismatch offers the saved result in the same menu.
     * Never rewrite the requested profile binding in the provider callback. */
    lmMbAccRender();
    var reopened = false;
    if (a && (!want || a.id !== want) && req.onChoice) {
        try { reopened = req.onChoice(); } catch (e) { /* stale UI: use the existing notice */ }
    }
    if (!a) lmMbAccToast('warning', lmT('game2.mbAcc.notSaved'));
    else if (reopened) { /* the existing account menu is the choice */ }
    else if (want && a.id !== want) {
        /* signed in again for a profile, but the provider answered with another account: no success for
         * the profile's own one, which it keeps (its binding is not changed here) */
        var wa = lmMbAccById(want);
        lmMbAccToast('warning', lmT('game2.pacc.reauthOther', [name, lmMbPaccName(wa, want.charAt(0) === 'f' ? 'facebook' : 'google')]));
    } else if (lmMbAccUser(a) === 'P1') lmMbAccToast('info', lmT('game2.mbAcc.isMain', [name]));
    else lmMbAccToast('info', lmT('game2.mbAcc.saved', [name]));
    /* #240 review PACC-R02: a player held for this account decides again now (never modifies P1 main login) */
    if (a) lmMbPaccResume(-1, a.id);
    return true;
}
/** @param {LmMbLoginReq | null | undefined} req @returns {boolean} the "Add account" request req still waits for its popup */
function lmMbAccAddOpen(req: LmMbLoginReq | null | undefined): boolean {
    return !!req && req.purpose === 'save' && req === _lmMbAccReq;
}
window.lmMbAccAddOpen = lmMbAccAddOpen;

/* ---- #240: the account of a profile (the account badge of the profile circles) -------------------
 * A profile may name how its Multibox player logs in: Automatic (nothing stored: inherit the main
 * login or Guest if occupied/unavailable), Guest (no login) or one saved account of this bank,
 * by its id only (never a token or a copy of the account). Kept on this device only, in localStorage
 * 'lmMbProfileAcc' (no settings export or import, cloud sync, Workshop or debug info lists it, as
 * lmMbAccounts). The key of a profile is its place in the whole list, the visible profiles then the
 * hidden ones of a lower profile count (application._lmFitProfiles keeps that order: a resize moves no
 * binding; this device's own rewrite of the list leaves the bound profiles: lmMbPaccLocalStep). A list that
 * another one replaces (application._lmImportProfilesLive) keeps no binding of an
 * import or a cloud pull (lmMbPaccRemap: a same-looking profile is no proof); the others are left
 * unassigned (Automatic). Auto on a profile follows the main account (owned by P1), so the additional
 * player is Guest; an explicit duplicate is also Guest without changing its binding. Other explicit
 * credential failures retain the sign-in-again path (lmMbPaccHold). P1 keeps its own main
 * login: a binding acts only while its profile plays as P2-P6, read at the login of each socket of that
 * player (lmMbPaccLogin), never in the middle of a life. An account given to a profile is not taken
 * by an Automatic player (lmMbAccPick) and is not dropped when the bank is full (lmMbAccSave). */
var LM_MB_PACC_KEY = 'lmMbProfileAcc';
/* the places of the whole profile list a binding may name (54 visible + 54 hidden at most) */
var LM_MB_PACC_MAX = 108;
/** @type {Record<string, LmMbProfAcc> | null} */
var _lmMbPacc: Record<string, LmMbProfAcc> | null = null;
/* #240 review PACC-R03: true while the stored bindings cannot be read (the storage refused the read) or
 * were saved in a version this page does not know (v other than 1): they count as none here (Automatic)
 * and are never written over (lmMbPaccStore refuses). Text that is not JSON is damaged: read as none and
 * replaced by the next choice. */
var _lmMbPaccRO = false;
/* #240 review PACC-R08: true when a replaced profile list dropped bindings this page could not remove from
 * storage (the read, or the write and the removal, refused). The stored bindings then name the old list's
 * profiles: while storage still holds that same record (_lmMbPaccDetachedText) no fresh read reattaches it,
 * and this tab's sessionStorage keeps a mark (LM_MB_PACC_STALE: that record's text) so a reload counts it as
 * none too (all Automatic) until a write replaces it. Nothing unreadable or newer is erased: the first write
 * is the user's own next choice. The replacements of a whole list (an import, a cloud pull) drop the stored
 * bindings in their own storage transaction before the list is stored (lmMbPaccForeignText), so a new tab or
 * a browser restart never finds the old bindings with the new list; this mark is the rest: a remap whose own
 * write the storage refused. This device's own rewrite (the skin collections) no longer remaps: it keeps each
 * binding with its profile in its own transaction (lmMbPaccLocalStep, #240 review 7707592464), and empties a
 * record this tab detached from there. */
var _lmMbPaccDetached = false;
/** @type {string | null} the stored text this tab detached from (null: none known) */
var _lmMbPaccDetachedText: string | null = null;
/* the last read of the stored bindings was refused (not a newer version) */
var _lmMbPaccNoRead = false;
var LM_MB_PACC_STALE = 'lmMbProfileAccStale';
/** @param {string | null | true} text the stale record's text (true: not readable, whatever is stored; null:
 * the mark goes) @returns {boolean} the mark was written or removed */
function lmMbPaccStale(text: string | null | true): boolean {
    try {
        if (text === null) (window.lmStore && window.lmStore.session || window.sessionStorage).removeItem(LM_MB_PACC_STALE);
        else (window.lmStore && window.lmStore.session || window.sessionStorage).setItem(LM_MB_PACC_STALE, text === true ? '1' : 's:' + text);
        return true;
    } catch (e) { return false; }
}
/** @returns {boolean} the tab's mark was written (PACC-R08: the stored bindings name a replaced list and could
 * not be removed; this tab detaches from that record, a reload in this tab too) */
function lmMbPaccDetach(): boolean {
    var t: string | null = null;
    try { t = localStorage.getItem(LM_MB_PACC_KEY); } catch (e) { t = null; }
    _lmMbPaccDetached = true;
    _lmMbPaccDetachedText = t;
    return lmMbPaccStale(t === null ? true : t);
}
/** @param {string} text the stored bindings now @returns {boolean} this tab marked exactly this record as naming
 * a replaced profile list (a mark of an earlier page, '1', names whatever is stored) */
function lmMbPaccStaleNow(text: string): boolean {
    var m: string | null = null;
    try { m = (window.lmStore && window.lmStore.session || window.sessionStorage).getItem(LM_MB_PACC_STALE); } catch (e) { return false; }
    return m === '1' || m === 's:' + text;
}
/** @param {string | null} text @returns {Record<string, unknown> | null} the stored record (null: none or not JSON) */
function lmMbPaccParse(text: string | null): Record<string, unknown> | null {
    var raw: unknown = null;
    if (text !== null) { try { raw = JSON.parse(text); } catch (e) { raw = null; } }
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
}
/** @param {boolean} [fresh] read localStorage again (a choice, a remap, another tab: read-modify-write)
 * @returns {Record<string, LmMbProfAcc>} the bindings (checked entry by entry) */
function lmMbPaccAll(fresh?: boolean): Record<string, LmMbProfAcc> {
    if (_lmMbPacc && !fresh) return _lmMbPacc;
    var text: string | null = null;
    try { text = localStorage.getItem(LM_MB_PACC_KEY); } catch (e) {
        /* refused: the bindings read before stay in use, nothing is written */
        _lmMbPaccRO = true;
        _lmMbPaccNoRead = true;
        if (_lmMbPacc) return _lmMbPacc;
        _lmMbPacc = {};
        return _lmMbPacc;
    }
    _lmMbPaccNoRead = false;
    var o = lmMbPaccParse(text);
    /* #240 review PACC-R11: the version is checked in every state; a newer record is never written over */
    var newer = !!o && o['v'] !== 1;
    /* PACC-R08: the stored record is still the one this tab could not remove (a replaced list's): none of it
     * is used (Automatic); what this page holds since (_lmMbPacc) stays */
    if (text !== null && (_lmMbPaccDetached ? _lmMbPaccDetachedText === null || text === _lmMbPaccDetachedText : lmMbPaccStaleNow(text))) {
        if (!_lmMbPaccDetached || !_lmMbPacc) { _lmMbPacc = {}; _lmMbPaccP1Guest = !!(o && !newer && o['p1'] === 'guest'); }
        /* a record not readable at the detachment (or an earlier page's mark) is the first one read since */
        if (_lmMbPaccDetachedText !== text) lmMbPaccStale(text);
        _lmMbPaccDetached = true;
        _lmMbPaccDetachedText = text;
        _lmMbPaccRO = newer;
        return _lmMbPacc;
    }
    /* PACC-R11: another tab replaced (or removed) that record: its bindings are this device's now, read as
     * they are (no write of this tab goes over them); the mark goes */
    if (_lmMbPaccDetached) {
        lmMbPaccStale(null);
        _lmMbPaccDetached = false;
        _lmMbPaccDetachedText = null;
    }
    var out: Record<string, LmMbProfAcc> = {};
    _lmMbPaccRO = newer;
    _lmMbPaccP1Guest = !!(o && !newer && o['p1'] === 'guest');
    var b = o && !newer ? o['b'] : null;
    if (b && typeof b === 'object' && !Array.isArray(b)) {
        var rec = b as Record<string, unknown>;
        Object.keys(rec).forEach(function (k) {
            var v = lmMbPaccClean(rec[k]);
            if (v && /^\d{1,3}$/.test(k) && +k < LM_MB_PACC_MAX) out[String(+k)] = v;
        });
    }
    _lmMbPacc = out;
    return out;
}
/** @param {unknown} v @returns {LmMbProfAcc | null} a stored binding checked (JSON boundary) */
function lmMbPaccClean(v: unknown): LmMbProfAcc | null {
    if (!v || typeof v !== 'object') return null;
    var o = v as Record<string, unknown>;
    if (o['k'] === 'guest') return { k: 'guest' };
    var id = o['id'];
    if (o['k'] === 'acc' && typeof id === 'string' && id.length <= 200 && /^[gf]:/.test(id)) return { k: 'acc', id: id };
    return null;
}
/** @returns {boolean} written (false: the storage refused it; the bindings in use stay as they are) */
function lmMbPaccStore(): boolean {
    var all = lmMbPaccAll(), keys = Object.keys(all);
    if (_lmMbPaccRO) return false;
    try {
        if (keys.length || _lmMbPaccP1Guest) {
            var payload: Record<string, unknown> = { v: 1, b: all };
            if (_lmMbPaccP1Guest) payload['p1'] = 'guest';
            localStorage.setItem(LM_MB_PACC_KEY, JSON.stringify(payload));
        } else localStorage.removeItem(LM_MB_PACC_KEY);
    } catch (e) { return false; }
    /* the stored bindings are this page's again (PACC-R08) */
    if (_lmMbPaccDetached) { _lmMbPaccDetached = false; _lmMbPaccDetachedText = null; lmMbPaccStale(null); }
    return true;
}
/** @param {number} idx a place of the whole profile list @param {boolean} [fresh] read localStorage again
 * @returns {LmMbProfAcc | null} null: Automatic */
function lmMbPaccGet(idx: number, fresh?: boolean): LmMbProfAcc | null {
    if (!(idx >= 0 && idx < LM_MB_PACC_MAX && idx % 1 === 0)) return null;
    return lmMbPaccAll(fresh)[String(idx)] || null;
}
window.lmMbPaccGet = lmMbPaccGet;
/** @param {number} idx @param {LmMbProfAcc | null} v null: Automatic @returns {boolean} kept */
/* the badge's choice for profile idx: saved, nothing opened or sent (a player that plays now takes it
 * at its next login). Read-modify-write of this place only on what localStorage holds now (#240 review
 * PACC-R04: another tab's choices for other profiles are kept; the menu refuses a choice made on a state
 * that changed meanwhile). A player held for this profile's account (lmMbPaccHold) decides again now:
 * this is the user's own choice. */
function lmMbPaccSet(idx: number, v: LmMbProfAcc | null): boolean {
    if (!(idx >= 0 && idx < LM_MB_PACC_MAX && idx % 1 === 0)) return false;
    var all = lmMbPaccAll(true), k = String(idx), old = all[k] || null, val = v ? lmMbPaccClean(v) : null;
    if (v && !val) return false;
    if (val) all[k] = val; else delete all[k];
    if (!lmMbPaccStore()) {
        if (old) all[k] = old; else delete all[k];
        if (_lmMbPaccRO) lmMbAccToast('warning', lmT('game2.pacc.readOnly'));
        return false;
    }
    lmMbPaccRefresh();
    lmMbPaccResume(idx, '');
    return true;
}
window.lmMbPaccSet = lmMbPaccSet;
var _lmMbPaccP1Guest = false;
function lmMbPaccMainMode(): 'auto' | 'guest' {
    lmMbPaccAll();
    return _lmMbPaccP1Guest ? 'guest' : 'auto';
}
window.lmMbPaccMainMode = lmMbPaccMainMode;
function lmMbPaccMainReset(): void {
    lmMbPaccAll(true);
    if (!_lmMbPaccP1Guest) return;
    _lmMbPaccP1Guest = false;
    if (!lmMbPaccStore()) {
        // A deliberate HUD login/logout supersedes Guest for this page even if
        // persistence fails. Do not claim that the next page has saved it.
        lmMbAccToast('warning', lmT('game2.pacc.notSaved'));
    }
    lmMbPaccRefresh();
}
window.lmMbPaccMainReset = lmMbPaccMainReset;
function lmMbPaccMainSet(mode: 'auto' | 'guest'): boolean {
    if (lmMbPaccRealm() !== 'agario') return false;
    lmMbPaccAll(true);
    var nextGuest = mode === 'guest';
    var prevGuest = _lmMbPaccP1Guest;
    _lmMbPaccP1Guest = nextGuest;
    if (prevGuest !== nextGuest && !lmMbPaccStore()) {
        _lmMbPaccP1Guest = prevGuest;
        lmMbAccToast('warning', lmT(_lmMbPaccRO ? 'game2.pacc.readOnly' : 'game2.pacc.notSaved'));
        return false;
    }
    if (typeof window.lmMbPaccMainApply === 'function') window.lmMbPaccMainApply();
    lmMbPaccRefresh();
    return true;
}
window.lmMbPaccMainSet = lmMbPaccMainSet;
/** @param {string} id @param {number} [except] a place not counted @returns {boolean} a profile (other than except) is given account id */
function lmMbPaccRefs(id: string, except?: number): boolean {
    var all = lmMbPaccAll();
    for (var k in all) {
        var b = all[k];
        if (b && b.k === 'acc' && b.id === id && +k !== except) return true;
    }
    return false;
}
/** @param {readonly LmPlayerProfile[]} before @param {readonly LmPlayerProfile[]} after
 * @param {boolean} [foreign] the new list came from outside this device's own list (an import, a cloud pull)
 * @param {boolean} [hiddenSame] the hidden profiles (ogarioPlayerProfilesExtra) were not changed
 * @returns {number} bindings left unassigned */
/* a profile list replaced by another one. #240 review PACC-R03: a profile that only looks the same (nick,
 * tag, skin) is no proof that it is the same one, so a foreign list (an import, a cloud pull: foreign)
 * keeps no binding of the visible places; this device's own rewrite (the old skin collections moved into
 * the profiles) keeps one where the same-looking profile stays at its place. A hidden place (past the
 * visible list) keeps its binding only while the hidden profiles and the visible count stay as they were
 * (hiddenSame): its key is visible count + its place there. A write the storage refuses leaves no stale
 * binding behind: the whole key is removed (all Automatic, said), or, refused too, the player is told to
 * check the badges after a reload. Unreadable or newer bindings (_lmMbPaccRO) are not touched. #240 review
 * PACC-R08: a binding this page holds is dropped here also when the storage refuses the read, and when no
 * write or removal goes through the page detaches from the stored bindings (_lmMbPaccDetached, the tab's
 * mark): neither a fresh read nor a reload in this tab reattaches them to the new list. */
function lmMbPaccRemap(before: readonly LmPlayerProfile[], after: readonly LmPlayerProfile[], foreign?: boolean, hiddenSame?: boolean): number {
    var all = lmMbPaccAll(true), gone = 0;
    /* a refused read keeps the bindings read before (all): dropped below in memory, never written */
    var ro = _lmMbPaccRO;
    var same = function (a: LmPlayerProfile | undefined, b: LmPlayerProfile | undefined): boolean {
        return !!a && !!b && a.nick === b.nick && a.clanTag === b.clanTag && a.skinURL === b.skinURL;
    };
    Object.keys(all).forEach(function (k) {
        var i = +k;
        var keep = i < before.length ? !foreign && i < after.length && same(before[i], after[i]) : !!hiddenSame && before.length === after.length;
        if (keep) return;
        delete all[k];
        gone++;
    });
    /* unreadable now: what it holds cannot be matched to the new list (fail closed) */
    if (ro && (gone || _lmMbPaccNoRead)) {
        lmMbPaccDetach();
        lmMbAccToast('warning', lmT('game2.pacc.remapFailed'));
    } else if (gone) {
        if (!lmMbPaccStore()) {
            var reset = false;
            try { localStorage.removeItem(LM_MB_PACC_KEY); reset = true; } catch (e) { reset = false; }
            if (reset) {
                Object.keys(all).forEach(function (k) { delete all[k]; });
                // Remove obsolete bindings even if storage is failing, but keep
                // the independent P1 choice in a compact record when possible.
                if (_lmMbPaccP1Guest && !lmMbPaccStore()) lmMbAccToast('warning', lmT('game2.pacc.notSaved'));
            } else lmMbPaccDetach();
            lmMbAccToast('warning', lmT(reset ? 'game2.pacc.remapReset' : 'game2.pacc.remapFailed'));
        }
    }
    /* the badges and an open account menu name the old list's profiles: shown again, the menu closed */
    lmMbPaccRefresh(true);
    return gone;
}
window.lmMbPaccRemap = lmMbPaccRemap;
/** @param {number} beforeLen the visible profiles now @param {number} afterLen the visible profiles of the list to
 * be stored @param {boolean} hiddenSame the hidden profiles (ogarioPlayerProfilesExtra) stay as they are
 * @returns {LmMbPaccListStep | null} null: the stored bindings cannot be read, the list must not be stored */
/* #240 review PACC-R08: a whole profile list from outside this device (an import, a cloud pull) is about to be
 * stored. The stored bindings name this device's list, so they change first, in the writer's own storage
 * transaction (app-menu.js importSettings, settings-io.js applyPulledSync): key, the text there now (prev, for
 * the writer's rollback) and the text to store (next; null: removed), as lmMbPaccRemap keeps them for a foreign
 * list (no visible place; a hidden place only while the hidden profiles and the count stay). A refused write
 * or removal fails the writer's step, so the list is not stored either: a new tab or a browser restart never
 * finds the old bindings with the new list. Nothing stored, or a newer version (read as none here, never
 * written over: PACC-R11): {} (no step). A record this tab detached from (PACC-R08) names an older list: removed. */
function lmMbPaccForeignText(beforeLen: number, afterLen: number, hiddenSame: boolean): LmMbPaccListStep | null {
    var text: string | null;
    try { text = localStorage.getItem(LM_MB_PACC_KEY); } catch (e) { return null; }
    if (text === null) return {};
    var o = lmMbPaccParse(text);
    if (o && o['v'] !== 1) return {};
    var stale = _lmMbPaccDetached ? _lmMbPaccDetachedText === null || text === _lmMbPaccDetachedText : lmMbPaccStaleNow(text);
    var b = o && !stale ? o['b'] : null, out: Record<string, LmMbProfAcc> = {}, n = 0;
    if (b && typeof b === 'object' && !Array.isArray(b) && hiddenSame && beforeLen === afterLen) {
        var rec = b as Record<string, unknown>;
        Object.keys(rec).forEach(function (k) {
            var v = lmMbPaccClean(rec[k]);
            if (v && /^\d{1,3}$/.test(k) && +k >= beforeLen && +k < LM_MB_PACC_MAX) { out[String(+k)] = v; n++; }
        });
    }
    // The local P1 policy does not belong to the imported skin/profile list.
    var p1Keep = !!(o && o['p1'] === 'guest');
    var payload: Record<string, unknown> = { v: 1, b: out };
    if (p1Keep) payload['p1'] = 'guest';
    var next = n || p1Keep ? JSON.stringify(payload) : null;
    return next === text ? {} : { key: LM_MB_PACC_KEY, prev: text, next: next };
}
window.lmMbPaccForeignText = lmMbPaccForeignText;
/** @param {number} total the places of the whole profile list now (the visible profiles, then the hidden ones)
 * @returns {LmMbPaccLocal | null} null: the stored bindings cannot be read (refused) or are a newer version: the
 * rewrite waits (the old profiles stay; it is tried again at the next load) */
/* #240 review 7707592464 PACC-R08 residual and PACC-R12: this device's own rewrite of its profile list (the old
 * skin collections moved into unused profiles: application._lmSkinCollectionsToProfiles, at every load and at
 * the import of an older export) keeps every binding with its profile, in the rewrite's own storage transaction
 * (_lmCommitProfilePartition), so no later read, reload or new tab finds a binding on another profile:
 *   bound: the places that name an account or Guest; the rewrite leaves those profiles as they are (the hidden
 *     profiles keep their places too: new ones come after them);
 *   step(added): the write of the stored bindings the rewrite commits with the profile lists (null: none), when
 *     it adds hidden profiles at places a binding names past the list (that binding goes: it named no profile),
 *     or when the record is one this tab detached from (it names an older list: emptied);
 *   done(): after the commit, the bindings are read again (badges, an open account menu). */
function lmMbPaccLocalStep(total: number): LmMbPaccLocal | null {
    var text: string | null;
    try { text = localStorage.getItem(LM_MB_PACC_KEY); } catch (e) { return null; }
    var o = lmMbPaccParse(text);
    if (o && o['v'] !== 1) return null;
    var stale = text !== null && (_lmMbPaccDetached ? _lmMbPaccDetachedText === null || text === _lmMbPaccDetachedText : lmMbPaccStaleNow(text));
    var b = o && !stale ? o['b'] : null, kept: Record<string, LmMbProfAcc> = {}, bound: number[] = [];
    if (b && typeof b === 'object' && !Array.isArray(b)) {
        var rec = b as Record<string, unknown>;
        Object.keys(rec).forEach(function (k) {
            var v = lmMbPaccClean(rec[k]);
            if (v && /^\d{1,3}$/.test(k) && +k < LM_MB_PACC_MAX) { kept[String(+k)] = v; bound.push(+k); }
        });
    }
    bound.sort(function (x, y) { return x - y; });
    var p1Keep = !!(o && o['p1'] === 'guest');
    var prev = text;
    return {
        bound: bound,
        step: function (added: number): LmProfileWrite | null {
            if (prev === null) return null;
            var cut = false, out: Record<string, LmMbProfAcc> = {};
            Object.keys(kept).forEach(function (k) {
                if (added > 0 && +k >= total && +k < total + added) cut = true;
                else out[k] = kept[k]!;
            });
            if (!(stale || cut)) return null;
            var payload: Record<string, unknown> = { v: 1, b: out };
            if (p1Keep) payload['p1'] = 'guest';
            return { key: LM_MB_PACC_KEY, raw: prev, text: JSON.stringify(payload) };
        },
        done: function () {
            lmMbPaccAll(true);
            lmMbPaccRefresh(true);
        }
    };
}
window.lmMbPaccLocalStep = lmMbPaccLocalStep;
/** @param {Spect} unit @returns {number} the profile place unit plays (-1: none, or P1 / not a Multibox player) */
function lmMbPaccIdxOf(unit: Spect): number {
    if (!unit || unit.player !== true || !unit.slotId || unit.slotId < 2 || typeof lmMbProfileIdx !== 'function') return -1;
    return lmMbProfileIdx(unit);
}
/** @param {Spect} unit @param {LmMbAccount} a @returns {boolean} an Automatic login of unit may take a:
 * it is given to no profile, or to the profile unit plays */
function lmMbPaccFreeFor(unit: Spect, a: LmMbAccount): boolean {
    return !lmMbPaccRefs(a.id, lmMbPaccIdxOf(unit));
}
/** @param {Spect} unit @returns {boolean} the unit has a profile whose login policy owns its login */
function lmMbPaccBound(unit: Spect): boolean {
    // A real profile owns its login decision, including Auto. A late legacy popup must not
    // send another account after a profile was assigned to its waiting unit.
    return lmMbPaccIdxOf(unit) >= 0;
}
/** @param {Spect} unit @returns {boolean} true: an Automatic login request that completes now (a popup's
 * answer, a click's sign-in) is obsolete, and the profile's own choice decided this socket's login instead */
/* #240 review PACC-R15: the profile was given Guest or an account while the request waited. The request's
 * account is not sent (it stays in the bank); this socket (same connection, not logged in, never spawned)
 * decides again with that choice (getTheOppositeSocialToken -> lmMbPaccLogin): Guest plays as one, an account
 * is sent, refreshed or held. A socket that already logged in or spawned keeps its life (the choice is taken
 * at its next login, as the badge says). */
function lmMbPaccRedecide(unit: Spect): boolean {
    if (!lmMbPaccBound(unit)) return false;
    if (unit.closedByUser || unit.accessTokenSent || unit._lmSpawnGen === unit.connectionGeneration) return true;
    unit.getTheOppositeSocialToken();
    return true;
}
/** @param {Spect} unit @param {string} reason game2.pacc.why.* @param {LmMbAccount | null} a */
function lmMbPaccTold(unit: Spect, reason: string, a: LmMbAccount | null) {
    var who = 'P' + (unit.slotId || unit.number);
    var name = lmMbPaccName(a, a ? a.provider : 'google');
    var why = reason === 'inUse' ? lmT('game2.pacc.why.inUse') : reason === 'reauth' ? lmT('game2.pacc.why.reauth') : reason === 'send' ? lmT('game2.pacc.why.send') : lmT('game2.pacc.why.missing');
    lmMbAccToast('warning', lmT('game2.pacc.held', [who, name, why]));
}
/** @param {Spect} unit @param {string} why missing / inUse / reauth / send @param {LmMbAccount | null} a @returns {boolean} true */
/* #240 review PACC-R02 / #290: the account given to unit's profile cannot be used on this socket.
 * The unit does not play as a guest in its place (including occupied/conflicting explicit accounts; an
 * explicit account is never silently substituted without the user's choice): it stays connected and
 * unspawned (_lmPaccHold: this socket; its spawns and respawns wait, unit-spawn.js _lmLoginWaits / _lmSpawnOk)
 * until the user chooses Guest or an eligible account on the badge (lmMbPaccSet) or signs that account
 * in again (lmMbAccAddDone): lmMbPaccResume. Said once per reason and account, not per socket. */
function lmMbPaccHold(unit: Spect, why: string, a: LmMbAccount | null): boolean {
    unit._lmPaccHold = unit.connectionGeneration;
    var key = why + ':' + (a ? a.id : '');
    if (unit._lmPaccHoldWhy !== key) {
        unit._lmPaccHoldWhy = key;
        lmMbPaccTold(unit, why, a);
    }
    lmMbPaccRefresh();
    return true;
}
/** @param {number} idx a profile place chosen (-1 none) @param {string} id an account signed in again ('' none) */
/* the players held for their profile's account (lmMbPaccHold) whose profile idx was chosen on its badge, or
 * whose profile names account id: they decide their login again on the socket they hold (a new choice, a
 * new sign-in); still unusable, they are held again */
function lmMbPaccResume(idx: number, id: string) {
    if (lmMbPaccRealm() !== 'agario') return;
    if (typeof lmMbPlayers === 'undefined' || !lmMbPlayers) return;
    var max = typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6;
    for (var sl = 2; sl <= max; sl++) {
        var u = lmMbPlayers.get(sl) as Spect | null;
        if (!u || u.closedByUser || !u.connectionGeneration || u._lmPaccHold !== u.connectionGeneration) continue;
        var pi = lmMbPaccIdxOf(u), b = pi >= 0 ? lmMbPaccGet(pi) : null;
        if (!(idx >= 0 && pi === idx) && !(id && b && b.k === 'acc' && b.id === id)) continue;
        u._lmPaccHold = -1;
        u._lmPaccHoldWhy = '';
        try { u.getTheOppositeSocialToken(); } catch (e) { console.error('[SPECT] Profile account login:', e); }
    }
}
/** @param {LmMbProfAccView['state']} state @returns {string} the words of a login state (badge, menu, Profiles tab) */
function lmMbPaccStateText(state: LmMbProfAccView['state']): string {
    switch (state) {
        case 'signedIn': return lmT('game2.pacc.st.signedIn');
        case 'connecting': return lmT('game2.pacc.st.connecting');
        case 'guest': return lmT('game2.pacc.st.guest');
        case 'reauth': return lmT('game2.pacc.st.reauth');
        case 'missing': return lmT('game2.pacc.st.missing');
        case 'held': return lmT('game2.pacc.st.held');
        default: return lmT('game2.pacc.st.inactive');
    }
}
window.lmMbPaccStateText = lmMbPaccStateText;
/** @param {LmMbProfAccView} v @returns {boolean} the account the profile names was not signed in on its own and
 * waits for the user (owner report 2026-12-15): its silent sign-in was refused by the provider or waits out its
 * 10 min retry, the player held for it or not playing. One click on the badge starts that account's own sign-in
 * (lmMbAccAdd with it as the wanted account: another account's answer is said as such); the badge's words say
 * so. Agar.io only (the saved accounts sign in there; Expanding Land: the main menu's login). */
function lmMbPaccNeedsClick(v: LmMbProfAccView): boolean {
    var gameLm = typeof legendmod !== 'undefined' ? legendmod : null;
    if (v.slot === 1 || (gameLm && (gameLm.isLegendWorld === true || gameLm.serverType === 'expandingland'))) return false;
    return v.policy === 'acc' && !!v.wantProvider && !!v.wantId && (v.state === 'reauth' || (v.state === 'held' && v.held === 'reauth'));
}
/** @param {Spect} unit @returns {boolean} true: the login of this socket is decided here (a guest, or the
 * profile's own account sent or refreshing); false: the profile is Automatic (the steps of before) */
/* Step 0 of a unit socket's login (spect.js getTheOppositeSocialToken, before lmMbAccLogin). Guest: no
 * login, no prompt. An account: only that one, never another account in its place: free and valid it
 * is reserved (acc.unit) and sent; expired it is refreshed silently (one at a time, bounded:
 * lmMbAccRefresh); an account occupied by another player (P1 included) becomes Guest without erasing its binding;
 * missing, refused by its refresh or by the server on the last socket (refused: spect.js _lmGuestNext),
 * or not sent on this socket, the player is held unspawned and says why (lmMbPaccHold). The
 * refresh's answer is used only while the profile still names that account (PACC-R04: a choice on the
 * badge, another tab or a new profile list meanwhile: decided again). Nothing waits longer than the
 * refresh's own bound (LM-R01). Only on agar.io (a token goes nowhere else). */
/* Earlier eligible units have priority even while their hello is still on the way.
 * Do not reserve for inactive cards, or displace an already authenticated later socket. */
function lmMbPaccOccupied(unit: Spect, a: LmMbAccount): boolean {
    if (lmMbAccUser(a, unit)) return true;
    if (typeof lmMbPlayers === 'undefined' || !lmMbPlayers || typeof lmMbPlayers.get !== 'function') return false;
    for (var sl = 2; sl < (unit.slotId || 2); sl++) {
        var u = lmMbPlayers.get(sl) as Spect | null;
        if (!u || u === unit || !u.integrity || !lmMbAccLive(u) || u.accessTokenSent ||
            u._lmSpawnGen === u.connectionGeneration) continue;
        var idx = lmMbPaccIdxOf(u), b = idx >= 0 ? lmMbPaccGet(idx) : null;
        if (b && b.k === 'acc' && b.id === a.id) return true;
    }
    return false;
}
/* Do not release anyone else's reservation, overwrite the saved assignment, or hold the spawn
 * when the chosen account belongs to an earlier/current player. */
function lmMbPaccGuest(unit: Spect): boolean {
    var all = lmMbAccList();
    for (var i = 0; i < all.length; i++) if (all[i].unit === unit) all[i].unit = null;
    unit._lmPaccHold = -1;
    unit._lmPaccHoldWhy = '';
    unit._lmPaccGen = -1;
    unit._lmSpawn('hello');
    lmMbPaccRefresh();
    return true;
}
function lmMbPaccLogin(unit: Spect, refused?: boolean): boolean {
    var idx = lmMbPaccIdxOf(unit);
    var b = idx >= 0 ? lmMbPaccGet(idx) : null;
    if (idx < 0 || !unit.integrity) return false;
    var gen = unit.connectionGeneration;
    if (unit.accessTokenSent || unit._lmSpawnGen === gen || unit._lmPaccGen === gen || unit._lmPaccHold === gen) return true;
    // Auto follows the main login: P1 owns its credential, not an arbitrary bank entry.
    // With no main account there is nothing to inherit. The unit plays as Guest in either case.
    if (!b || b.k === 'guest') return lmMbPaccGuest(unit);
    /* #240 review PACC-R13: a new connection of this unit: an account it held before that the profile no
     * longer names (A -> B, account -> Guest) is released here (free for another player; this unit's earlier
     * connection is over), never another player's */
    var all = lmMbAccList();
    for (var ri = 0; ri < all.length; ri++) if (all[ri].unit === unit && all[ri].id !== b.id) all[ri].unit = null;
    var a = lmMbAccById(b.id), now = Date.now();
    if (a && lmMbPaccOccupied(unit, a)) {
        if (a.unit === unit) a.unit = null;
        return lmMbPaccHold(unit, 'inUse', a);
    }
    var why = !a ? 'missing' : refused || (!lmMbAccValid(a, now) && !lmMbAccCanRefresh(a)) ? 'reauth' : '';
    if (why || !a) return lmMbPaccHold(unit, why || 'missing', a);
    var acc = a, prevUnit = acc.unit || null, wantId = b.id;
    acc.unit = unit;
    if (lmMbAccValid(acc, now)) {
        if (lmMbAccSend(unit, acc)) { lmMbPaccRefresh(); return true; }
        if (acc.unit === unit) acc.unit = prevUnit;
        return lmMbPaccHold(unit, 'send', acc);
    }
    unit._lmPaccGen = gen;
    lmMbPaccRefresh();
    lmMbAccRefresh(acc, function (ok: boolean) {
        if (unit._lmPaccGen !== gen) return;
        unit._lmPaccGen = -1;
        if (unit.closedByUser || unit.connectionGeneration !== gen || unit.accessTokenSent || unit._lmSpawnGen === gen || !lmMbAccLive(unit)) return;
        var nowIdx = lmMbPaccIdxOf(unit), nb = nowIdx >= 0 ? lmMbPaccGet(nowIdx) : null;
        if (nowIdx !== idx || !nb || nb.k !== 'acc' || nb.id !== wantId) {
            if (acc.unit === unit) acc.unit = null;
            unit.getTheOppositeSocialToken();
            return;
        }
        if (lmMbPaccOccupied(unit, acc)) {
            if (acc.unit === unit) acc.unit = null;
            lmMbPaccHold(unit, 'inUse', acc);
            return;
        }
        if (ok && acc.unit === unit && lmMbAccValid(acc, Date.now()) && lmMbAccSend(unit, acc)) { lmMbPaccRefresh(); return; }
        if (acc.unit === unit) acc.unit = null;
        lmMbPaccHold(unit, 'reauth', acc);
    }, true);
    return true;
}
/** @param {LmMbAccount | null} a @param {string} provider @returns {string} a's name for the badge and its
 * menu: never the e-mail or an id; under Streamer Mode only the provider */
function lmMbPaccName(a: LmMbAccount | null, provider: string): string {
    var label = provider === 'facebook' ? 'Facebook' : provider === 'discord' ? 'Discord' : 'Google';
    var ui = window.LM && window.LM.ui, st = ui && ui.streamer;
    var hide = !!(st && typeof st.isActive === 'function' && st.isActive());
    return a && a.name && !hide ? a.name : lmT('game2.mbAcc.unnamed', [label]);
}
window.lmMbPaccName = lmMbPaccName;
/** @param {number} idx a place of the visible profile list @returns {LmMbProfAccView} what the badge, its menu
 * and the Profiles tab show for profile idx: its binding, the slot that plays it now and that slot's login
 * as the server confirmed it (green only then: never a saved token alone). Reads only. #240 review PACC-R01:
 * the account chosen (want, wantId, wantProvider) and the account a P2-P6 socket really sent (acc,
 * provider) are kept apart: a choice that waits (pending) never shows as the account that plays, and the
 * Profiles tab shows coins and DNA only beside the account they belong to. */
// Presentation follows the connection's realm, never a saved token or page host.
function lmMbPaccRealm(): 'agario' | 'expandingland' | 'deltio' | 'none' {
    var lm = window.legendmod;
    if (!lm || lm._accountDomainSwitchTimer || lm._lmConnState === 'practice' || lm._lmConnState === 'idle' || lm._lmConnState === 'connecting' || lm._lmConnState === 'reconnect-wait' || lm._lmConnState === 'closing' || lm._lmConnState === 'replay' || lm._lmConnState === 'gave-up' || lm._lmConnState === 'outdated') return 'none';
    if (lm.serverType === 'agario' && !lm.isLegendWorld) return 'agario';
    // A gameplay beacon alone does not establish native login eligibility.
    if (lm.serverType === 'expandingland' && lm._lmElTokenHost === true) return 'expandingland';
    return lm.serverType === 'deltio' ? 'deltio' : 'none';
}
window.lmMbPaccRealm = lmMbPaccRealm;
/* One presentation update from the main connection's existing lifecycle.
 * A resolved target can reserve the launcher space while provider actions remain unavailable. */
var _lmPaccPendingLauncher: boolean | undefined;
function lmMbPaccSyncUi(unavailable?: boolean, targetSocial?: boolean): void {
    var realm = unavailable ? 'none' : lmMbPaccRealm(), lm = window.legendmod;
    var connecting = !!lm && (!!lm._accountDomainSwitchTimer || lm._lmConnState === 'connecting' || lm._lmConnState === 'reconnect-wait');
    if (unavailable) _lmPaccPendingLauncher = targetSocial;
    else if (realm !== 'none' || !connecting) _lmPaccPendingLauncher = undefined;
    // Only the launcher's layout follows the pending target. The realm still governs every login action.
    var pending = realm === 'none' && (_lmPaccPendingLauncher === true || (!unavailable && connecting && _lmPaccPendingLauncher === undefined &&
        !!lm && ((lm.serverType === 'agario' && !lm.isLegendWorld) || (lm.serverType === 'expandingland' && lm._lmElTokenHost === true))));
    if (typeof $ === 'function') {
        var agar = realm === 'agario', el = realm === 'expandingland';
        // Discord is installed by the existing supported-site initializer.
        // Do not assume it exists on every host that can play Expanding Land.
        var fb = $('.btn-fb'), discord = $('.btn-discord'), google = $('.btn-gplus, #gplusLogin');
        var social = (agar && !!fb.length) || (el && !!discord.length) || ((agar || el) && !!google.length);
        // Let logged-in CSS govern supported controls.
        fb.css('display', agar ? '' : 'none').prop('disabled', !agar);
        discord.css('display', el ? '' : 'none').prop('disabled', !el);
        google.css('display', agar || el ? '' : 'none').prop('disabled', !(agar || el));
        var launcher = $('#helloContainer .btn-login-play');
        var showLauncher = social || pending;
        launcher.css('display', showLauncher ? '' : 'none').prop('disabled', !social || launcher.attr('data-lm-play-off') === '1');
        $('#helloContainer .btn-play-guest').css('width', showLauncher ? '' : '100%');
        if (!social) {
            $('#socialLoginContainer').hide();
        }
        if (realm === 'none') $('.lm-pacc').remove();
        if (realm !== 'agario') $('#logoutbtn[data-lm-reservation]').hide();
        if (realm !== 'agario') $('#lm-mb-accounts').hide();
    }
    var app = window.application;
    if (app && typeof app._lmSyncDeltaHud === 'function') app._lmSyncDeltaHud(realm === 'deltio');
    lmMbPaccRefresh(true);
    if (!unavailable) lmMbAccRender();
}
window.lmMbPaccSyncUi = lmMbPaccSyncUi;
function lmMbPaccView(idx: number): LmMbProfAccView {
    var b = lmMbPaccGet(idx);
    var assigned = b && b.k === 'acc' ? lmMbAccById(b.id) : null;
    var v: LmMbProfAccView = {
        policy: b && b.k === 'acc' ? 'acc' : 'guest', acc: null, slot: 0, provider: '', state: 'inactive', pending: false, unit: null,
        want: assigned, wantId: b && b.k === 'acc' ? b.id : '', wantProvider: b && b.k === 'acc' ? (b.id.charAt(0) === 'f' ? 'facebook' : 'google') : '', held: '', anon: false
    };
    var app = window.application, max = typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6;
    var now = Date.now(), realm = lmMbPaccRealm();
    for (var sl = 1; sl <= max && typeof lmMbProfileIdx === 'function'; sl++) {
        var pi = lmMbProfileIdx(sl === 1 ? window.legendmod : /** @type {LmMbUnit} a stand-in: only its slotId is read */ ({ slotId: sl } as LmMbUnit));
        if (pi !== idx) continue;
        // #290: Agar.io account menus follow assignment, not whether the player is open.
        // Native realms retain their existing participation-based presentation.
        if (sl === 1 || realm === 'agario' || (app && typeof app._lmMbSlotState === 'function' && app._lmMbSlotState(sl))) v.slot = sl;
        break;
    }
    if (realm !== 'agario') {
        // Never expose or use an Agar.io profile binding in another realm.
        v.policy = 'guest'; v.want = null; v.wantId = ''; v.wantProvider = '';
        v.state = v.slot ? 'guest' : 'inactive';
        if (realm === 'deltio' && v.slot >= 1) {
            var delta = window.LM && window.LM.delta, da = delta && delta.account;
            // Delta's native account owner is shared. A kept session or sent
            // token alone is not confirmation from the game socket.
            if (da && (da.signedIn || da.pending)) {
                v.policy = 'auto'; v.provider = 'google';
                v.state = da.pending ? 'connecting' : 'inactive';
            }
            return v;
        }
        if (realm !== 'expandingland' || v.slot !== 1) return v;
    }
    if (v.slot === 1) {
        /* P1: always retains main login owner (Automatic or explicit P1 Guest), independent of any secondary preference on the profile */
        var ctx = typeof master !== 'undefined' && master ? master.context : '';
        var lm = window.legendmod;
        var open = !!lm && typeof lm.isSocketOpen === 'function' && lm.isSocketOpen();
        if (lm && (lm.serverType === 'expandingland' || lm.isLegendWorld === true)) {
            v.policy = 'auto';
            var la = window._lwAuth, lp = la ? String(la.provider || la.failureProvider || '') : '';
            var nativeFailure = typeof window.lmMbPaccMainState === 'function' && window.lmMbPaccMainState() === 'reauth';
            if (!lp && nativeFailure) lp = 'google';
            if (!lp && (lm.loginConfirmed === true || lm.accessTokenSent === true) && ctx === 'google') lp = ctx;
            v.provider = lp === 'google' || lp === 'discord' ? lp : '';
            var lst = la ? String(la.state || '') : '';
            var confirmed = lm.loginConfirmed === true && !window._lwAuthRetrying;
            var waiting = lst === 'waiting_oauth' || lst === 'processing_oauth' || lst === 'waiting_server' ||
                (lst === 'logged_in' && open && (window._lwAuthRetrying === true || lm.accessTokenSent === true));
            v.state = !v.provider ? 'guest' : open && confirmed && (lst === 'logged_in' || (lp === 'google' && ctx === 'google')) ? 'signedIn' :
                waiting || (open && lm.accessTokenSent === true && !confirmed) ? 'connecting' : (la && la.failureProvider) || nativeFailure ? 'reauth' : 'inactive';
            return v;
        }
        v.policy = _lmMbPaccP1Guest ? 'guest' : 'auto';
        v.provider = ctx === 'google' || ctx === 'facebook' ? ctx : '';
        var mainId = lmMbAccMainId();
        var sentId = lmMbAccMainSentId();
        var live = !!lm && lm.serverType === 'agario' && open && (lm.loginConfirmed === true || lm.accessTokenSent === true);
        var mainState = !_lmMbPaccP1Guest && typeof window.lmMbPaccMainState === 'function' ? window.lmMbPaccMainState() : null;
        if (live) {
            v.state = lm!.loginConfirmed === true ? 'signedIn' : mainState === 'reauth' ? 'reauth' : 'connecting';
            v.provider = lm!._lmAuthSentSeq === (lm!._connectSeq || 0) ? lm!._lmAuthAccountProvider || '' : '';
            v.acc = sentId ? lmMbAccById(sentId) : null;
            v.anon = !v.acc && !sentId;
        } else {
            v.state = mainState || (v.provider ? 'inactive' : 'guest');
            if (mainState === 'reauth' && !v.provider && typeof window.lmMbPaccMainSavedId === 'function') {
                var savedMain = window.lmMbPaccMainSavedId();
                v.provider = savedMain.indexOf('g:') === 0 ? 'google' : savedMain.indexOf('f:') === 0 ? 'facebook' : '';
            }
        }
        v.pending = _lmMbPaccP1Guest ? (live || !!v.provider) : (live ? mainId !== sentId : !!lm && lm.loginConfirmed === true);
        return v;
    }
    // Only a participating unit can supply actual login state. A dormant assignment
    // falls through to the saved preference view without opening a socket.
    if (v.slot >= 2 && app && typeof app._lmMbSlotState === 'function' && app._lmMbSlotState(v.slot)) {
        var unit = typeof lmMbPlayers !== 'undefined' && lmMbPlayers ? lmMbPlayers.get(v.slot) : null;
        var u = unit as Spect | null;
        v.unit = u;
        var actual: LmMbAccount | null = u && u.accessTokenSent && u._lmAccId && u._lmAccIdGen === u.connectionGeneration ? lmMbAccById(u._lmAccId) : null;
        if (actual) { v.acc = actual; v.provider = actual.provider; }
        var ready = !!u && typeof u._lmAccountReady === 'function' && u._lmAccountReady();
        var held = !!u && !!u.connectionGeneration && u._lmPaccHold === u.connectionGeneration;
        if (held) { v.state = 'held'; v.held = String((u && u._lmPaccHoldWhy) || '').split(':')[0] || 'missing'; }
        else if (ready) { v.state = 'signedIn'; v.anon = !actual; }
        else if (u && (u.accessTokenSent || u._lmPaccGen === u.connectionGeneration || u._lmAccGen === u.connectionGeneration || window.MultiPending === u)) v.state = 'connecting';
        else v.state = u ? 'guest' : 'inactive';
        var logged = ready || !!(u && u.accessTokenSent);
        v.pending = !held && (v.policy === 'guest' ? !!actual || ready : logged ? !actual || actual.id !== v.wantId : v.state === 'guest');
        return v;
    }
    if (v.policy === 'guest') v.state = v.slot >= 2 ? 'inactive' : 'guest';
    else if (v.policy === 'acc') v.state = !assigned ? 'missing' : lmMbAccValid(assigned, now) || lmMbAccCanRefresh(assigned) ? 'inactive' : 'reauth';
    return v;
}
window.lmMbPaccView = lmMbPaccView;
/* the badges and the Profiles tab's account line shown again, once for a burst of changes (a login, a
 * refresh, a choice); only while the menu shows them (nothing per frame, no request) */
var _lmMbPaccT = 0;
/** @param {boolean} [close] the open account menu of a badge is closed now (#240 review PACC-R06: the
 * profile list was replaced, another tab changed the choices, Streamer Mode changed what it may name);
 * its choice could act on a profile or a name that is no longer there */
function lmMbPaccRefresh(close?: boolean) {
    if (close && typeof $ === 'function' && typeof document !== 'undefined') {
        $('.lm-pacc-menu').remove();
        $(document).off('mousedown.lmPaccMenu keydown.lmPaccMenu');
    }
    if (_lmMbPaccT || typeof setTimeout !== 'function') return;
    _lmMbPaccT = setTimeout(function () {
        _lmMbPaccT = 0;
        var app = window.application;
        // Existing Logout also releases a retained reservation without a live
        // main login. Let normal CSS own its visibility at all other times.
        if (typeof document !== 'undefined' && typeof document.getElementById === 'function') {
            var logoutButton = document.getElementById('logoutbtn');
            if (logoutButton) {
                var release = lmMbPaccRealm() === 'agario' && typeof window.lmMbPaccMainSavedId === 'function' &&
                    !!window.lmMbPaccMainSavedId() && !lmMbAccMainId() && !lmMbAccMainSentId();
                if (release) { logoutButton.style.display = 'inline-block'; logoutButton.setAttribute('data-lm-reservation', '1'); }
                else if (logoutButton.hasAttribute('data-lm-reservation')) {
                    logoutButton.style.display = ''; logoutButton.removeAttribute('data-lm-reservation');
                }
            }
        }
        try { if (app && typeof app._lmProfileAccBadges === 'function') app._lmProfileAccBadges(); } catch (e) { console.error('[LM] Profile account badges:', e); }
        var prof = window.LM && window.LM.profile;
        try { if (prof && typeof prof.viewApply === 'function') prof.viewApply(); } catch (e) { console.error('[LM] Profiles account view:', e); }
    }, 50) as unknown as number;
}
window.lmMbPaccRefresh = lmMbPaccRefresh;
/* #240 review PACC-R04 / R06: another tab saved the choices (its write wins for the places it chose; this
 * tab reads them again before its own next write), and Streamer Mode from any of its toggles (the eye, the
 * Mini Scripts button, the chip, a setting) */
if (typeof window.addEventListener === 'function') {
    window.addEventListener('storage', function (ev: StorageEvent) {
        if (ev && ev.key !== LM_MB_PACC_KEY && ev.key !== null) return;
        _lmMbPacc = null;
        lmMbPaccRefresh(true);
    });
}
if (window._lmHooks && typeof window._lmHooks.on === 'function') window._lmHooks.on('streamerChange', function () { lmMbPaccRefresh(true); });

/* The account list in Settings > MultiBox (app-menu-build.js adds the box #lm-mb-accounts): one row
 * per saved account (provider, name, who plays with it or used it last, expired, remove) and the two
 * add buttons. Every multibox login saves its account here by itself (lmMbAccSave); the add buttons
 * only add one before a unit needs it. P1's own login is not listed: it keeps its own session. */
function lmMbAccRender() {
    /* #240: the profile badges show the accounts too */
    lmMbPaccRefresh();
    var box = typeof document !== 'undefined' && typeof document.getElementById === 'function' ? document.getElementById('lm-mb-accounts') : null;
    if (!box) return;
    box.style.display = lmMbPaccRealm() === 'agario' ? '' : 'none';
    if (lmMbPaccRealm() !== 'agario') return;
    if (!box.getAttribute('data-lm-acc')) {
        box.setAttribute('data-lm-acc', '1');
        if (!document.getElementById('lm-mb-acc-style')) {
            var st = document.createElement('style');
            st.id = 'lm-mb-acc-style';
            /* a Settings row's look (owner 2026-12-15, ogario.v3.css #og-options): the name in the row's 12px, the sides of
             * the rows; secondary text in the theme's second text colour (menuTextColor2), not faded */
            st.textContent = '#lm-mb-accounts{padding-top:6px;padding-bottom:6px;font-size:12px}#lm-mb-accounts .lm-mb-acc-hint{color:var(--lm-tc2,#8096a7);margin:2px 0 4px}' +
                '#lm-mb-accounts .lm-mb-acc-row{display:flex;align-items:center;gap:6px;font-size:12px;margin:2px 0}#lm-mb-accounts .lm-mb-acc-name{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
                '#lm-mb-accounts .lm-mb-acc-state{color:var(--lm-tc2,#8096a7);white-space:nowrap}#lm-mb-accounts .lm-mb-acc-add{display:flex;gap:6px;margin-top:4px}#lm-mb-accounts .lm-mb-acc-add .btn{flex:1}';
            document.head.appendChild(st);
        }
        var head = document.createElement('div');
        head.className = 'lm-mb-acc-title';
        head.setAttribute('data-i18n', 'game2.mbAcc.title');
        head.textContent = lmT('game2.mbAcc.title');
        /* its note is the heading's tooltip (owner 2026-12-15: Settings notes are tooltips); focusable for the keyboard */
        head.setAttribute('data-i18n-title', 'game2.mbAcc.hint');
        head.title = lmT('game2.mbAcc.hint');
        head.tabIndex = 0;
        var rows = document.createElement('div');
        rows.className = 'lm-mb-acc-list';
        var add = document.createElement('div');
        add.className = 'lm-mb-acc-add';
        var addBtn = function (provider: 'google' | 'facebook', key: string) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn btn-xs btn-primary';
            b.setAttribute('data-lm-acc-add', provider);
            b.setAttribute('data-i18n', key);
            b.textContent = lmT(key);
            add.appendChild(b);
        };
        addBtn('google', 'game2.mbAcc.addGoogle');
        addBtn('facebook', 'game2.mbAcc.addFacebook');
        box.appendChild(head);
        box.appendChild(rows);
        box.appendChild(add);
        box.addEventListener('click', function (ev: MouseEvent) {
            var t = ev.target instanceof Element ? ev.target : null;
            var addEl = t && t.closest('[data-lm-acc-add]'), rmEl = t && t.closest('[data-lm-acc-rm]');
            if (addEl) { ev.preventDefault(); lmMbAccAdd(addEl.getAttribute('data-lm-acc-add') === 'facebook' ? 'facebook' : 'google'); }
            else if (rmEl && lmMbPaccRealm() === 'agario') { ev.preventDefault(); lmMbAccRemove(rmEl.getAttribute('data-lm-acc-rm') || ''); }
        });
        /* who plays with which account changes in play: shown again when the pointer comes */
        box.addEventListener('mouseenter', function () { lmMbAccRender(); });
        if (window.LMi18n && typeof window.LMi18n.onChange === 'function') window.LMi18n.onChange(function () { lmMbAccRender(); });
    }
    var list = box.querySelector('.lm-mb-acc-list');
    if (!list) return;
    while (list.firstChild) list.removeChild(list.firstChild);
    var accs = lmMbAccList(), now = Date.now();
    if (!accs.length) {
        var none = document.createElement('div');
        none.className = 'lm-mb-acc-hint';
        none.textContent = lmT('game2.mbAcc.none');
        list.appendChild(none);
    }
    for (var i = 0; i < accs.length; i++) {
        var a = accs[i], label = a.provider === 'google' ? 'Google' : 'Facebook', user = lmMbAccUser(a);
        var row = document.createElement('div');
        row.className = 'lm-mb-acc-row';
        var prov = document.createElement('b');
        prov.textContent = label;
        var nm = document.createElement('span');
        nm.className = 'lm-mb-acc-name';
        nm.textContent = a.name || lmT('game2.mbAcc.unnamed', [label]);
        if (a.email) nm.title = a.email;
        var state = document.createElement('span');
        state.className = 'lm-mb-acc-state';
        /* an expired token stays listed (its account signs in again when a unit needs it); the token itself is never shown */
        state.textContent = user ? lmT('game2.mbAcc.inUse', [user]) :
            (lmMbAccValid(a, now) ? lmT('game2.mbAcc.free') : lmT('game2.mbAcc.expired')) + (a.by ? ' · ' + lmT('game2.mbAcc.lastBy', [a.by]) : '');
        var rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'btn btn-xs btn-danger';
        rm.setAttribute('data-lm-acc-rm', a.id);
        rm.title = lmT('game2.mbAcc.remove');
        rm.setAttribute('aria-label', rm.title);
        rm.textContent = '×';
        row.appendChild(prov);
        row.appendChild(nm);
        row.appendChild(state);
        row.appendChild(rm);
        list.appendChild(row);
    }
}
window.lmMbAccRender = lmMbAccRender;
/* the settings box may be built before this file ran */
if (typeof document !== 'undefined' && typeof document.getElementById === 'function' && document.getElementById('helloContainer')) lmMbPaccSyncUi();
else lmMbAccRender();
