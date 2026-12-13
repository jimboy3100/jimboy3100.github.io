// @ts-check
/* Legend Mod — Weekly Leagues core helpers, identity resolution, board projection and prize resolver
 * (extracted from LMexpress/lm_extended_ui.js L417-1824).
 *
 * Exposes on LM.leagues and window.*:
 *   currentLeagueTab, getLeagueTierFromLevel, _escapeLeagueHtmlText,
 *   _normalizeLeagueCountryCode, _leagueCurrentUserIdentity,
 *   _normalizeLeagueIdentityId, _normalizeLeagueIdentityName,
 *   _getLeagueEntryIdentityId, _getLeagueEntryIdentityName,
 *   _captureLeagueCurrentUserIdentity, _isLeagueCurrentUser,
 *   _normalizeLeagueAvatarUrl, _resolveOfficialLeaguePrizeData,
 *   _leagueAccountIds, _leagueAccountKey, _currentLeagueIdentity, _projectLeagueBoard,
 *   _leagueRowsHtml, _ensureLeagueCSS, _normalizeLeaguePrizeSchedule, _leaguePrizePodiumHtml
 * and on LM.leagues only: getLeagueTierFromName
 *
 * #227 (seven-agent audit): one tier resolver (config-events.js), one board projection
 * (_projectLeagueBoard: the server's rank, level and trophies as they came or unknown, never invented),
 * one account-bound identity (_leagueAccountIds: the confirmed account's ids, never a name or a position)
 * and one validated prize schedule (_normalizeLeaguePrizeSchedule) for the header and More Prizes.
 *
 * Depends on: LM namespace (_namespace.js), LM.utils.escapeHtml (html-escape.js),
 *             LM.theme.getModalTheme (modal-chrome.js), _lmUR / _lmUE / lmT (i18n)
 */
(function () {
    'use strict';
    if (window._lmLeaguesCoreLoaded) return;

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.leagues present) */
    var LM = Object.assign(window.LM = window.LM || {}, { leagues: window.LM.leagues || {} });
    /* Canonical owners, checked: theme/ui/auth/utils (modal-chrome.js, html-escape.js) load before leagues-core.js.
     * #227 L7-01: the loaded flag is set only after they are there, so a later run once they loaded registers it */
    if (!LM.theme || !LM.theme.getModalTheme) throw new Error('leagues-core.js: theme/modal-chrome.js loads first');
    var getTheme = LM.theme.getModalTheme;
    if (!LM.utils || !LM.utils.escapeHtml) throw new Error('leagues-core.js: utils/html-escape.js loads first');
    var escapeLeagueText = LM.utils.escapeHtml;
    window._lmLeaguesCoreLoaded = true;
    var _lmUR = window._lmUR;
    var _lmUE = window._lmUE;
    var GUEST_AVATAR = 'https://www.legendmod.ml/LMexpress/assets/icons/profilepic_guest.png';

    // ─── Component 1: 🏆 Leaderboards & Weekly Leagues Modal ───
    if (window.currentLeagueTab === undefined) {
        window.currentLeagueTab = 1; // 1 = My League, 2 = Country, 3 = World, 4 = Friends
    }

    /*
     * ═════════════════════════════════════════════════════════════════════
     * CONFIG-DRIVEN LEAGUE TIER + VISUAL PRESENTATION
     * ═════════════════════════════════════════════════════════════════════
     *
     * LEVEL RANGE / NAME:  Leagues - Tiers (config-events.js, the one validated resolver)
     * COLOR / ICON / LOCALE: Visual - Leagues
     * WEEKLY RANK / PRIZES:  the official Agar.io league response only
     *
     * Do not hardcode account-level thresholds here.
     */
    /* the presentation of a resolved "Leagues - Tiers" row; null: the neutral unknown tier (theme colours) */
    function presentLeagueTier(configuredTier: LmAgarLeagueTier | null): LmLeagueTierInfo {
        var theme = getTheme();
        if (!configuredTier) {
            return {
                id: 'unknown',
                configName: '',
                name: _lmUR('lmx.ui.league'),
                localeTag: '',
                color: theme.mc,
                gradient: 'linear-gradient(135deg, ' + theme.mc + ' 0%, ' + theme.pc2 + ' 100%)',
                icon: null,
                isTiered: false,
                levelFrom: null,
                levelTo: null,
                spread: null,
                topSize: null,
                raw: null,
                rawVisual: null
            };
        }
        var visual = typeof window.getAgarVisualLeague === 'function'
            ? window.getAgarVisualLeague(configuredTier.configName || configuredTier.name || configuredTier.id || '')
            : null;
        /* Do not recreate the old fly/wasp/bat/... hardcoded palette. */
        var outline = visual && visual.outlineColor && visual.outlineColor.valid ? visual.outlineColor : null;
        var visualColor = outline && outline.css ? outline.css : theme.mc;
        var gradientEnd = outline ? 'rgba(' + outline.r + ',' + outline.g + ',' + outline.b + ',0.42)' : theme.pc2;
        return {
            id: configuredTier.id,
            configName: configuredTier.configName,
            /* the resolver's configured name until LM's localization resolves localeTag */
            name: configuredTier.name,
            localeTag: visual ? visual.localeTag : '',
            color: visualColor,
            gradient: 'linear-gradient(135deg, ' + visualColor + ' 0%, ' + gradientEnd + ' 100%)',
            icon: visual ? visual.icon : null,
            isTiered: visual ? visual.isTiered : true,
            levelFrom: configuredTier.levelFrom,
            levelTo: configuredTier.levelTo,
            spread: configuredTier.spread,
            topSize: configuredTier.topSize,
            raw: configuredTier.raw,
            rawVisual: visual ? visual.raw : null
        };
    }
    /** @param {unknown} level the account level (an estimate of the weekly league, which the server assigns) */
    function getLeagueTierFromLevel(level: unknown) {
        return presentLeagueTier(typeof window.getAgarLeagueTierFromLevel === 'function' ? window.getAgarLeagueTierFromLevel(level) : null);
    }

    /*
     * The tier of a weekly league name (Fox, fox_league, "Fox League"): its own "Leagues - Tiers" row
     * (#227 L1-02: it was read back through the row's first level, so an overlapping range or a scope
     * name showed another tier). null when the name is not exactly one configured tier.
     */
    /** @param {unknown} leagueName */
    function getLeagueTierFromName(leagueName: unknown) {
        var configured = typeof window.getAgarLeagueTierFromName === 'function' ? window.getAgarLeagueTierFromName(leagueName) : null;
        return configured ? presentLeagueTier(configured) : null;
    }

    /** @param {unknown} value @returns {string} '' unless a string or number */
    function _escapeLeagueHtmlText(value: unknown): string {
        if (typeof value !== 'string' && typeof value !== 'number') return '';
        return escapeLeagueText(value);
    }

    /* #227 L2-07: a two-letter country code (and a flag-icons subdivision such as gb-eng), lower case;
     * '' when missing or malformed: an unknown country is shown as unknown, never as the US */
    /** @param {unknown} value @returns {string} */
    function _normalizeLeagueCountryCode(value: unknown): string {
        if (typeof value !== 'string') return '';
        var normalized = value.trim().toLowerCase();
        return /^[a-z]{2}(?:-[a-z]{3})?$/.test(normalized) ? normalized : '';
    }

    /*
     * Identity (#227 L2-01..10): the player's rows are the rows whose userId is one of the confirmed
     * account's ids (login: agarioUID; Expanding Land: expandingLandUID; the official bridge's user on
     * agar.io pages). Names, row markers, the array position and an unscoped cache never identify him.
     * _leagueCurrentUserIdentity keeps only this week's metadata of his My League row (its weekly tier),
     * bound to the account it was taken for.
     */
    window._leagueCurrentUserIdentity = window._leagueCurrentUserIdentity || null;

    /* a row or account id: a string, an optional provider prefix (google$, facebook$, ...) removed, the
     * case kept; '' for a non-string, a sentinel (undefined, null, guest, 0) or a malformed prefix */
    /** @param {unknown} value @returns {string} */
    function _normalizeLeagueIdentityId(value: unknown): string {
        if (typeof value !== 'string') return '';
        var normalized = value.trim();
        var parts = normalized.split('$');
        if (parts.length > 2 || (parts.length === 2 && !/^[A-Za-z]+$/.test(parts[0] || ''))) return '';
        normalized = (parts[parts.length - 1] || '').trim();
        if (!normalized || normalized.length > 256 || /^(undefined|null|nan|guest|0+)$/i.test(normalized)) return '';
        return normalized;
    }

    /** @param {unknown} value @returns {string} (kept for callers: names are display text, never identity) */
    function _normalizeLeagueIdentityName(value: unknown): string {
        return typeof value === 'string' ? value.trim().toLowerCase() : '';
    }

    /** @param {LmLeagueEntry | null | undefined} entry @returns {string} */
    function _getLeagueEntryIdentityId(entry: unknown): string {
        if (!entry || typeof entry !== 'object') return '';
        const row: Record<string, unknown> = Object(entry);
        return _normalizeLeagueIdentityId(row['userId'] || row['uid'] || row['id'] || '');
    }

    /** @param {LmLeagueEntry | null | undefined} entry @returns {string} */
    function _getLeagueEntryIdentityName(entry: LmLeagueEntry | null | undefined): string {
        if (!entry) return '';
        return _normalizeLeagueIdentityName(entry.displayName || entry.name || '');
    }

    /* the confirmed account's ids (none for a guest or before the server confirmed the login) */
    function _leagueAccountIds(): string[] {
        var ids: string[] = [];
        function add(value: unknown) {
            var id = _normalizeLeagueIdentityId(value);
            if (id && ids.indexOf(id) === -1) ids.push(id);
        }
        add(window.agarioUID);
        add(window.expandingLandUID);
        try {
            var api = window.agarApp && window.agarApp.API;
            var official = api && typeof api.getUserInfo === 'function' ? api.getUserInfo() : null;
            if (official && typeof official === 'object') {
                const view: Record<string, unknown> = Object(official);
                add(view['id'] || view['userId']);
            }
        } catch (officialUserError) { }
        return ids;
    }
    /* the account a league snapshot belongs to ('' without a confirmed account) */
    function _leagueAccountKey(): string {
        return _leagueAccountIds().join('|');
    }

    /** @param {LmLeagueEntry | null | undefined} entry @param {unknown} _currentUserName @param {unknown} _isOfficialEntry @returns {boolean} */
    function _isLeagueCurrentUser(entry: LmLeagueEntry | null | undefined, _currentUserName: unknown, _isOfficialEntry: unknown): boolean {
        var entryId = _getLeagueEntryIdentityId(entry);
        return !!entryId && _leagueAccountIds().indexOf(entryId) !== -1;
    }

    /* the stored identity when it belongs to the account now confirmed; an old account's is dropped (L2-05) */
    var capturedResponse: unknown = null;
    var capturedKey = '';
    function _currentLeagueIdentity(): LmLeagueIdentity | null {
        var identity = window._leagueCurrentUserIdentity;
        if (!identity) return null;
        if (identity.accountKey !== _leagueAccountKey()) {
            window._leagueCurrentUserIdentity = null;
            capturedResponse = null;
            return null;
        }
        return identity;
    }

    /*
     * Take this week's metadata of the player's own My League row from an accepted current-week
     * response (type 1). One row whose id is the account's: his weekly tier, level, country and avatar.
     * None or more than one (a conflicting duplicate): no identity for this week, nothing guessed.
     */
    /** @param {LmLeagueResponse | null | undefined} data a league response (only My League, type 1, sets the identity) */
    function _captureLeagueCurrentUserIdentity(data: LmLeagueResponse | null | undefined) {
        data = data || {};
        var current = _currentLeagueIdentity();
        if (Number(data.leagueRequestType) !== 1) return current;
        var key = _leagueAccountKey();
        /* once per accepted response and account (the listener and every tab render ask) */
        if (data === capturedResponse && key === capturedKey) return current;
        capturedResponse = data;
        capturedKey = key;
        var board = _projectLeagueBoard(data.league);
        var row = board.selfIndex >= 0 ? board.rows[board.selfIndex] : null;
        if (!row || !key) {
            window._leagueCurrentUserIdentity = null;
            return null;
        }
        window._leagueCurrentUserIdentity = {
            normalizedId: row.userId,
            userId: row.userId,
            displayName: row.name,
            level: row.level,
            countryCode: row.country,
            avatarUrl: row.avatar,
            /* the weekly tier of his row: it stays for the week while his level changes */
            leagueName: row.leagueName,
            source: 'account-id',
            capturedAt: Date.now(),
            accountKey: key
        };
        return window._leagueCurrentUserIdentity;
    }

    /** @param {unknown} value @returns {string} */
    function _normalizeLeagueAvatarUrl(value: unknown): string {
        if (typeof value !== 'string') return GUEST_AVATAR;
        var url = value.trim();
        if (!url) return GUEST_AVATAR;
        /* Recover a valid URL if a binary prefix, account ID or control character was accidentally
         * placed before the real URL. */
        var embeddedUrl = url.match(/https?:\/\/[^\u0000- "'<>]+/i);
        if (embeddedUrl) url = embeddedUrl[0];
        try {
            var parsed = new URL(url);
            if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return GUEST_AVATAR;
            /* Reject malformed relative requests such as https://agar.io/<id>%1Ahttps://platform-lookaside... */
            if (parsed.hostname === window.location.hostname && /https?:\/\//i.test(parsed.pathname + parsed.search)) return GUEST_AVATAR;
            return parsed.href;
        } catch (error) {
            return GUEST_AVATAR;
        }
    }

    /*
     * ═════════════════════════════════════════════════════════════════════
     * BOARD PROJECTION (#227 Agent 4; L1-05/06/07, L4-01/02/05/07/10, L5-06)
     * ═════════════════════════════════════════════════════════════════════
     * One reading of a board's rows for the current week, last week and the prize resolver. A row's rank,
     * level and trophies are the server's whole numbers or unknown (null): a missing rank is not the list
     * position, a missing level not 100, missing trophies not 0. A decoded protobuf row reads its
     * omitted trophies as the field default 0, which is the protocol's own value: userLeaguesPlayerInfo is
     * proto3 (proto.decoder.js) and its uint32 fields have no presence, so a conforming sender leaves an
     * explicit 0 out and the receiver cannot tell the two apart (#227 R06, checked with the bundled
     * protobuf in shopentry.js). The server order is kept (ties and gaps too); nothing is sorted or ranked
     * here. The same id twice: an exact copy is shown once, two different rows both stay, neither is marked
     * as the player and both are drawn as unverified (#227 R02). partial: a row was skipped as unreadable or
     * two rows contradict each other (the window says the list may be incomplete).
     */
    function leagueUint(value: unknown, min: number): number | null {
        return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= 0xffffffff ? value : null;
    }
    function leagueText(value: unknown): string {
        return typeof value === 'string' ? value.trim() : '';
    }
    /** @param {unknown} rows a board of a league response (league, country, world or friends) @returns {LmLeagueBoard} */
    function _projectLeagueBoard(rows: unknown): LmLeagueBoard {
        if (!Array.isArray(rows)) return { state: 'absent', rows: [], selfIndex: -1, partial: false };
        if (!rows.length) return { state: 'empty', rows: [], selfIndex: -1, partial: false };
        var out: LmLeagueBoardRow[] = [];
        var byId: Record<string, LmLeagueBoardRow> = Object.create(null);
        var partial = false;
        for (var i = 0; i < rows.length; i++) {
            var raw: unknown = rows[i];
            if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { partial = true; continue; }
            var entry: LmLeagueEntry = Object(raw);
            var userId = _getLeagueEntryIdentityId(entry);
            var name = leagueText(entry.displayName) || leagueText(entry.name);
            if (!userId && !name) { partial = true; continue; }
            var row: LmLeagueBoardRow = {
                userId: userId,
                name: name,
                rank: leagueUint(entry.rank, 1),
                level: leagueUint(entry.level, 1),
                trophies: leagueUint(entry.trophies, 0),
                country: _normalizeLeagueCountryCode(entry.countryCode || entry.country),
                avatar: _normalizeLeagueAvatarUrl(entry.avatarUrl || entry.icon || entry.avatar),
                leagueName: leagueText(entry.leagueName),
                self: false,
                conflict: false
            };
            if (userId) {
                var first = byId[userId];
                if (first) {
                    if (first.rank === row.rank && first.trophies === row.trophies && first.name === row.name &&
                        first.level === row.level && first.country === row.country && first.leagueName === row.leagueName) continue;
                    first.conflict = true;
                    row.conflict = true;
                    partial = true;
                } else {
                    byId[userId] = row;
                }
            }
            out.push(row);
        }
        var ids = _leagueAccountIds(), selfIndex = -1, selfCount = 0;
        for (var j = 0; ids.length && j < out.length; j++) {
            var candidate = out[j] as LmLeagueBoardRow;
            if (candidate.userId && ids.indexOf(candidate.userId) !== -1) {
                selfCount++;
                selfIndex = candidate.conflict ? -1 : j;
            }
        }
        if (selfCount !== 1 || selfIndex < 0) selfIndex = -1;
        else (out[selfIndex] as LmLeagueBoardRow).self = true;
        return { state: out.length ? 'rows' : 'invalid', rows: out, selfIndex: selfIndex, partial: partial };
    }

    /* the league windows' own layout (#227 L6-01/02/05/12/13): wrapping banner and tabs, one grid for the
     * column heads and the rows (a long name or a big number never pushes the score out of the window),
     * no hover movement, no animation with reduced motion. Nothing is hidden on a small screen. */
    function _ensureLeagueCSS() {
        if (document.getElementById('lm-leagues-styles')) return;
        var style = document.createElement('style');
        style.id = 'lm-leagues-styles';
        style.textContent = // i18n-ok: stylesheet CSS only, no UI text
            '.lm-lg-box{width:680px;max-width:94vw;}' +
            '.lm-lg-box .lm-modal-body{min-height:0;}' +
            '.lm-lg-head-row{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-width:0;}' +
            '.lm-lg-title{margin:0;font-size:17px;font-weight:800;color:var(--lm-mc,#01d9cc);text-transform:uppercase;letter-spacing:1px;min-width:0;overflow-wrap:anywhere;}' +
            /* the title takes the focus when a window opens (screen readers start there): no focus ring on it */
            '.lm-lg-title[tabindex="-1"]:focus{outline:none;}' +
            '.lm-lg-sub{font-size:11px;font-weight:600;color:var(--lm-tc2,#8096a7);margin-top:2px;}' +
            '.lm-lg-banner{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px;margin-bottom:12px;border-radius:var(--lm-radius,6px);color:#fff;}' +
            '.lm-lg-banner-main{display:flex;align-items:center;gap:12px;min-width:0;flex:1 1 200px;}' +
            '.lm-lg-banner-icon{flex:none;font-size:24px;width:40px;height:40px;border-radius:50%;background:rgba(255,255,255,0.15);display:flex;align-items:center;justify-content:center;}' +
            '.lm-lg-banner-title{font-size:17px;font-weight:800;text-shadow:0 1px 3px rgba(0,0,0,0.4);overflow-wrap:anywhere;}' +
            '.lm-lg-actions{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:8px;flex:1 1 260px;min-width:0;}' +
            '.lm-lg-prizes{background:rgba(0,0,0,0.3);padding:5px 10px;border-radius:var(--lm-radius,6px);border:1px solid rgba(255,255,255,0.2);font-size:11px;text-align:center;}' +
            '.lm-lg-btn{font-weight:800;font-size:11px;padding:6px 10px;border-radius:var(--lm-radius,6px);border:none;cursor:pointer;white-space:normal;}' +
            '.lm-lg-tabs{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;}' +
            '.lm-lg-tabs .lm-tab-btn{flex:1 1 110px;min-width:0;padding:8px 10px;border-radius:var(--lm-radius,6px);font-weight:700;font-size:12px;cursor:pointer;}' +
            '.lm-lg-cols,.lm-lg-row{display:grid;grid-template-columns:minmax(40px,60px) minmax(0,1fr) minmax(56px,auto);align-items:center;gap:8px;}' +
            '.lm-lg-cols{padding:4px 12px;margin-bottom:6px;font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;}' +
            '.lm-lg-row{padding:6px 12px;margin-bottom:6px;border-radius:var(--lm-radius,6px);background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.06);}' +
            '.lm-lg-row.lm-lg-self{background:rgba(0,230,118,0.15);border:2px solid #00e676;}' +
            '.lm-lg-row.lm-lg-conflict{border:1px dashed rgba(255,193,7,0.6);}' +
            '.lm-lg-rank .lm-rank-badge{width:28px;height:28px;font-size:13px;}' +
            '.lm-lg-rankpill{display:inline-block;padding:3px 8px;border-radius:var(--lm-radius,6px);font-weight:800;font-size:12px;}' +
            '.lm-lg-player{display:flex;align-items:center;gap:8px;min-width:0;}' +
            '.lm-lg-avatar{flex:none;width:30px;height:30px;border-radius:50%;object-fit:cover;border:1px solid rgba(255,255,255,0.2);}' +
            '.lm-lg-level{flex:none;background:#00e676;color:#000;font-size:10px;font-weight:900;border-radius:50%;min-width:22px;height:22px;padding:0 2px;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;}' +
            '.lm-lg-flag{flex:none;}' +
            '.lm-lg-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700;font-size:13px;}' +
            '.lm-lg-score{text-align:end;white-space:nowrap;font-weight:800;font-size:13px;font-variant-numeric:tabular-nums;}' +
            '.lm-lg-status{font-size:12px;font-weight:600;text-align:center;margin:0 0 8px;}' +
            '.lm-lg-status:empty{display:none;}' +
            '.lm-lg-note{text-align:center;padding:30px 16px;font-size:14px;font-weight:600;line-height:1.6;}' +
            '@media (max-width:480px){.lm-lg-avatar{width:24px;height:24px;}.lm-lg-row,.lm-lg-cols{padding-left:8px;padding-right:8px;gap:6px;}}' +
            '@media (prefers-reduced-motion:reduce){.lm-lg-overlay{animation:none !important;}}';
        (document.head || document.documentElement).appendChild(style);
    }

    /* the rows of a projected board (current week and last week alike), escaped */
    /** @param {LmLeagueBoard} board @returns {string} HTML */
    function _leagueRowsHtml(board: LmLeagueBoard): string {
        var t = getTheme();
        /* #227 R02: skipped or contradictory rows: the list is said to be possibly incomplete (neutral) */
        var html = board.partial
            ? '<div class="lm-lg-status lm-lg-partial" style="color:' + t.tc2 + ';">' + _lmUE('lmx.ui.lbPartialRows') + '</div>'
            : '';
        board.rows.forEach(function (row: LmLeagueBoardRow) {
            var rank = row.rank;
            var badge;
            if (row.conflict) {
                /* two different rows of one id: no medal, its rank is not shown as verified */
                badge = '<span class="lm-lg-rankpill" style="background:rgba(255,193,7,0.15);color:#ffc107;" title="' + _lmUE('lmx.ui.lbRowConflict') + '">' +
                    '<span aria-hidden="true">⚠ </span>' + (rank === null ? '–' : '#' + _escapeLeagueHtmlText(String(rank))) + '</span>';
            } else if (rank === 1 || rank === 2 || rank === 3) {
                badge = '<span class="lm-rank-badge lm-rank-' + rank + '">' + rank + '</span>';
            } else if (rank === null) {
                badge = '<span class="lm-lg-rankpill" style="background:rgba(255,255,255,0.08);color:' + t.tc2 + ';" title="' +
                    _lmUE('game2.unknown') + '">–</span>';
            } else {
                badge = '<span class="lm-lg-rankpill" style="background:' + t.b1 + ';color:' + t.btc + ';">#' + _escapeLeagueHtmlText(String(rank)) + '</span>';
            }
            /* a row without a name: a generic label, never its account id (L2-09, L4-10) */
            var name = row.name || _lmUR('game2.player');
            var shownName = row.self ? _lmUE('lmx.ui.nameYou', [name]) : _escapeLeagueHtmlText(name);
            var level = row.level === null ? '' :
                '<span class="lm-lg-level" title="' + _lmUE('lmx.ui.goalLevel', [row.level]) + '">' + _escapeLeagueHtmlText(String(row.level)) + '</span>';
            var flag = row.country ? '<span class="lm-lg-flag country-icon flag-icon flag-icon-' + row.country + '" role="img" aria-label="' +
                _escapeLeagueHtmlText(row.country.toUpperCase()) + '" title="' + _escapeLeagueHtmlText(row.country.toUpperCase()) + '"></span>' : '';
            var score = row.trophies === null ? '–' : _escapeLeagueHtmlText(row.trophies.toLocaleString());
            html += '<div class="lm-lg-row' + (row.self ? ' lm-lg-self' : '') + (row.conflict ? ' lm-lg-conflict' : '') + '" role="listitem">' +
                '<div class="lm-lg-rank">' + badge + '</div>' +
                '<div class="lm-lg-player">' +
                    /* the URL normaliser keeps a quote in a host name: escaped for the attribute; one fallback */
                    '<img class="lm-lg-avatar" alt="" src="' + _escapeLeagueHtmlText(row.avatar) + '" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.onerror=null; this.src=\'' + GUEST_AVATAR + '\';">' +
                    level + flag +
                    '<bdi class="lm-lg-name" dir="auto" title="' + _escapeLeagueHtmlText(name) + '" style="color:' + (row.self ? '#00e676' : t.tc) + ';">' + shownName + '</bdi>' +
                '</div>' +
                '<div class="lm-lg-score" style="color:' + (row.self ? '#00e676' : t.tc) + ';"><bdi dir="ltr">' + score + '</bdi> <i class="fa fa-trophy" aria-hidden="true" style="color:' + t.mc + ';"></i></div>' +
            '</div>';
        });
        return html;
    }

    /*
     * ═════════════════════════════════════════════════════════════════════
     * PRIZES (#227 L5-02/03): one validated schedule for the header and More Prizes
     * ═════════════════════════════════════════════════════════════════════
     * A row needs whole positive positionFrom <= positionTo, a whole quantity and the coin or dna
     * currency. A null, negative or fractional value, an overlapping range or a non-object row makes the
     * schedule invalid; a 0 quantity or another currency unsupported: nothing is shown as 0 or as rank 1.
     */
    function prizeInt(value: unknown, min: number): number | null {
        var n = typeof value === 'number' ? value
            : (typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : NaN);
        return Number.isSafeInteger(n) && n >= min ? n : null;
    }
    /** @param {unknown} raw what getLeaguesPrizes returned @returns {LmLeaguePrizeSchedule} */
    function _normalizeLeaguePrizeSchedule(raw: unknown): LmLeaguePrizeSchedule {
        if (!Array.isArray(raw)) return { status: 'unavailable', rows: [] };
        if (!raw.length) return { status: 'empty', rows: [] };
        var rows: LmLeaguePrizeRow[] = [];
        var unsupported = false;
        for (var i = 0; i < raw.length; i++) {
            var value: unknown = raw[i];
            if (!value || typeof value !== 'object' || Array.isArray(value)) return { status: 'invalid', rows: [] };
            var prize: LmLeaguePrize = Object(value);
            var from = prizeInt(prize.positionFrom, 1), to = prizeInt(prize.positionTo, 1), quantity = prizeInt(prize.price, 0);
            if (from === null || to === null || from > to || quantity === null) return { status: 'invalid', rows: [] };
            var currency = typeof prize.currency === 'string' ? prize.currency.trim().toLowerCase() : '';
            if (quantity === 0 || (currency !== 'coin' && currency !== 'dna')) { unsupported = true; continue; }
            rows.push({
                positionFrom: from,
                positionTo: to,
                price: quantity,
                currency: currency === 'coin' ? 'coin' : 'dna',
                place: typeof prize.place === 'string' && prize.place.trim() ? prize.place.trim() : (from === to ? '#' + from : '#' + from + '–' + to)
            });
        }
        if (unsupported) return { status: 'unsupported', rows: [] };
        var byRank = rows.slice().sort(function (a, b) { return a.positionFrom - b.positionFrom || a.positionTo - b.positionTo; });
        for (var k = 1; k < byRank.length; k++) {
            if ((byRank[k] as LmLeaguePrizeRow).positionFrom <= (byRank[k - 1] as LmLeaguePrizeRow).positionTo) return { status: 'invalid', rows: [] };
        }
        return { status: 'ok', rows: rows };
    }
    /* a prize's currency sprite (the official More Prizes classes) with its name for screen readers */
    function _leagueCurrencyHtml(currency: string): string {
        if (currency === 'coin') return '<i class="Coins_S sprite-common coins" role="img" aria-label="' + _lmUE('lmx.ui.coins') + '"></i>';
        if (currency === 'dna') return '<i class="DNA_S sprite-common dna" role="img" aria-label="' + _lmUE('lmx.ui.dna') + '"></i>';
        return '';
    }
    /* the header's top three: the prize of rank 1, 2 and 3 from the band that holds each rank (a 4-10 band
     * is never shown as rank 1); '—' when none */
    /** @param {LmLeaguePrizeRow[]} rows a validated schedule @returns {string} HTML */
    function _leaguePrizePodiumHtml(rows: LmLeaguePrizeRow[]): string {
        var parts: string[] = [];
        [1, 2, 3].forEach(function (rank) {
            var band = rows.filter(function (r) { return r.positionFrom <= rank && rank <= r.positionTo; })[0];
            if (band) parts.push(rank + '. ' + _escapeLeagueHtmlText(band.price.toLocaleString()) + ' ' + _leagueCurrencyHtml(band.currency));
        });
        return parts.join(' &nbsp; ') || '—';
    }

    /*
     * Resolve League prizes exclusively through Agar.io's official MiniclipAPI instance
     * (window.agarApp.API or window.MC). No manual GameConfiguration parsing and no hardcoded
     * quantities. My League asks for the weekly tier of the player's own row (his account id) in this
     * week's response; the prizes returned are validated (_normalizeLeaguePrizeSchedule).
     */
    /** @param {unknown} tabType 1 my league, 2 country, 3 world, 4 friends @param {LmLeagueResponse | null | undefined} response @returns {LmLeaguePrizeData} */
    function _resolveOfficialLeaguePrizeData(tabType: unknown, response: LmLeagueResponse | null | undefined): LmLeaguePrizeData {
        var result: LmLeaguePrizeData = {
            ok: false, reason: '', api: null, user: null, userTier: '', league: '', total: 100,
            totalIsEstimate: false, entries: [], prizes: []
        };
        var api: LmMiniclipApi | null = null;
        if (window.agarApp && window.agarApp.API && typeof window.agarApp.API.getLeaguesPrizes === 'function') {
            api = window.agarApp.API;
        } else if (window.MC && typeof window.MC.getLeaguesPrizes === 'function') {
            /* Official bundle: agarApp.API = MC; window.MC = MC; */
            api = window.MC;
        }
        if (!api) {
            result.reason = 'api-unavailable';
            return result;
        }
        result.api = api;
        try {
            if (typeof api.getUserInfo === 'function') result.user = api.getUserInfo();
        } catch (userError) {
            console.warn('[LM LEAGUES] Official getUserInfo failed:', userError);
        }
        /* never null after this (|| {}); the cast keeps the any window value from widening it */
        response = ((response || window.currentLeaguesResponse || {}) as LmLeagueResponse);
        /* #227 L5-04: last week's response is not this week's prize input */
        if (response.leagueRequestType !== undefined && response.leagueRequestType !== null && Number(response.leagueRequestType) !== 1) {
            result.reason = 'not-current';
            return result;
        }
        /*
         * Match official Agar.io: the user's weekly tier is the leagueName of his own row in res.league
         * (his account id, not his level: the weekly tier stays fixed while the level changes). The
         * official cached row counts only when it is his account's row (#227 L2-10, L5-04).
         */
        var board = _projectLeagueBoard(response.league);
        var selfRow = board.selfIndex >= 0 ? board.rows[board.selfIndex] : null;
        var tierName = selfRow ? selfRow.leagueName : '';
        if (!tierName && typeof api.getCachedDataLeague === 'function') {
            try {
                var cached: unknown = api.getCachedDataLeague();
                var cachedId = _getLeagueEntryIdentityId(cached);
                if (cachedId && _leagueAccountIds().indexOf(cachedId) !== -1) {
                    const cachedRow: Record<string, unknown> = Object(cached);
                    tierName = leagueText(cachedRow['leagueName']);
                }
            } catch (cachedLeagueError) {
                console.warn('[LM LEAGUES] Official cached league lookup failed:', cachedLeagueError);
            }
        }
        /* the exact official value: not lowercased, "League" not stripped */
        result.userTier = tierName;
        var currentTab = Number(tabType) || 1;
        function boardOf(rows: unknown): LmLeagueEntry[] { return Array.isArray(rows) ? rows : []; }
        switch (currentTab) {
            case 2: result.league = 'country'; result.entries = boardOf(response.country); break;
            case 3: result.league = 'world'; result.entries = boardOf(response.world); break;
            case 4: result.league = 'friends'; result.entries = boardOf(response.friends); break;
            case 1:
            default: result.league = result.userTier; result.entries = boardOf(response.league); break;
        }
        if (!result.league) {
            result.reason = 'tier-unavailable';
            return result;
        }
        /* Exact official fallback: with no selected records, 100 is passed, not zero. It is the official
         * client's display assumption, not a player count (#227 L5-05): totalIsEstimate says so. */
        result.totalIsEstimate = result.entries.length === 0;
        result.total = result.totalIsEstimate ? 100 : result.entries.length;
        var rawPrizes: unknown;
        try {
            if (typeof api.getLeaguesPrizes !== 'function') throw new TypeError('MC.getLeaguesPrizes is not a function');
            rawPrizes = api.getLeaguesPrizes(result.league, result.total);
        } catch (prizeError) {
            result.reason = 'lookup-failed';
            result.error = prizeError;
            console.error('[LM LEAGUES] Official getLeaguesPrizes failed:', { league: result.league, total: result.total, error: prizeError });
            return result;
        }
        var schedule = _normalizeLeaguePrizeSchedule(rawPrizes);
        if (schedule.status !== 'ok') {
            result.reason = schedule.status === 'unavailable' ? 'empty' : schedule.status;
            return result;
        }
        result.prizes = schedule.rows;
        result.ok = true;
        return result;
    }

    /* ---- namespace registration ---------------------------------------- */

    LM.leagues.currentLeagueTab                 = window.currentLeagueTab;
    LM.leagues.getLeagueTierFromLevel           = getLeagueTierFromLevel;
    LM.leagues.getLeagueTierFromName            = getLeagueTierFromName;
    LM.leagues._escapeLeagueHtmlText            = _escapeLeagueHtmlText;
    LM.leagues._normalizeLeagueCountryCode      = _normalizeLeagueCountryCode;
    LM.leagues._normalizeLeagueIdentityId       = _normalizeLeagueIdentityId;
    LM.leagues._normalizeLeagueIdentityName     = _normalizeLeagueIdentityName;
    LM.leagues._getLeagueEntryIdentityId        = _getLeagueEntryIdentityId;
    LM.leagues._getLeagueEntryIdentityName      = _getLeagueEntryIdentityName;
    LM.leagues._captureLeagueCurrentUserIdentity = _captureLeagueCurrentUserIdentity;
    LM.leagues._isLeagueCurrentUser             = _isLeagueCurrentUser;
    LM.leagues._normalizeLeagueAvatarUrl        = _normalizeLeagueAvatarUrl;
    LM.leagues._resolveOfficialLeaguePrizeData  = _resolveOfficialLeaguePrizeData;
    LM.leagues._leagueAccountIds                = _leagueAccountIds;
    LM.leagues._leagueAccountKey                = _leagueAccountKey;
    LM.leagues._currentLeagueIdentity           = _currentLeagueIdentity;
    LM.leagues._projectLeagueBoard              = _projectLeagueBoard;
    LM.leagues._leagueRowsHtml                  = _leagueRowsHtml;
    LM.leagues._ensureLeagueCSS                 = _ensureLeagueCSS;
    LM.leagues._normalizeLeaguePrizeSchedule    = _normalizeLeaguePrizeSchedule;
    LM.leagues._leaguePrizePodiumHtml           = _leaguePrizePodiumHtml;
    LM.leagues._leagueCurrencyHtml              = _leagueCurrencyHtml;

    /* ---- backward-compat window globals -------------------------------- */

    /** @type {Record<string, (...args: never[]) => unknown>} Alias transfer only: no calls through this map. */
    var globals: Record<string, (...args: never[]) => unknown> = {
        getLeagueTierFromLevel:           getLeagueTierFromLevel,
        _escapeLeagueHtmlText:            _escapeLeagueHtmlText,
        _normalizeLeagueCountryCode:      _normalizeLeagueCountryCode,
        _normalizeLeagueIdentityId:       _normalizeLeagueIdentityId,
        _normalizeLeagueIdentityName:     _normalizeLeagueIdentityName,
        _getLeagueEntryIdentityId:        _getLeagueEntryIdentityId,
        _getLeagueEntryIdentityName:      _getLeagueEntryIdentityName,
        _captureLeagueCurrentUserIdentity: _captureLeagueCurrentUserIdentity,
        _isLeagueCurrentUser:             _isLeagueCurrentUser,
        _normalizeLeagueAvatarUrl:        _normalizeLeagueAvatarUrl,
        _resolveOfficialLeaguePrizeData:  _resolveOfficialLeaguePrizeData,
        _leagueAccountIds:                _leagueAccountIds,
        _leagueAccountKey:                _leagueAccountKey,
        _currentLeagueIdentity:           _currentLeagueIdentity,
        _projectLeagueBoard:              _projectLeagueBoard,
        _leagueRowsHtml:                  _leagueRowsHtml,
        _ensureLeagueCSS:                 _ensureLeagueCSS,
        _normalizeLeaguePrizeSchedule:    _normalizeLeaguePrizeSchedule,
        _leaguePrizePodiumHtml:           _leaguePrizePodiumHtml,
        _leagueCurrencyHtml:              _leagueCurrencyHtml
    };
    Object.keys(globals).forEach(function (name) {
        if (typeof window.lmWinGet(name) === 'undefined') {
            window.lmWinSet(name, globals[name]);
        }
    });
})();
