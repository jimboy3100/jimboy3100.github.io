// ==UserScript==
// @name         Legend Delta agar.io
// @namespace    Legend addon for Delta mod agar.io
// @version      1.9.5
// @description  Agar.io PC addon for Delta (deltio / delt.io) and LegendMod. Discord webhook invites, Play auto-post, rich embeds, server join URLs, SNEZ broadcaster, server history & instant rejoin, cloud save/load, themes, skins, custom skin URLs, clan tags, macro & feed coordination, party play, bot reduction helpers, UI enhancements. Works with Legend, Ogario style play, Agar.io desktop, Discord, YouTube.
// @author       Jimboy3100
// @icon         https://www.legendmod.ml/LMexpress/assets/icons/icon48.png
// @match        https://agar.io/*
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      api.legendmod.ml
// @connect      discord.com
// @connect      discordapp.com
// @connect      ipapi.co
// @run-at       document-start
// ==/UserScript==

(function () {
'use strict';

const win: LmDeltaAddonWindow = (typeof unsafeWindow !== 'undefined' ? unsafeWindow : window) as unknown as LmDeltaAddonWindow;
win.LOG_TAG = "[LM-OVERLORD] ";
/* Text from the network (other players' nicks, chat links, servers) for HTML strings. Local copy of
   LM.utils.escapeHtml, which is not on Delta's page; owner: utils/html-escape.js */
const ESC_MAP: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "`": "&#96;" };
function lmEsc(v: unknown): string {
    return String(v == null ? "" : v).replace(/[&<>"'`]/g, c => ESC_MAP[c]);
}
// lm-delta-presence:start (developers/tests/public-url-contract.js runs this part on a fake Delta menu)
/* Delta's menu (ui/profileSelector.tsx) names neither its tag nor its nick input: it has no
   input[name="clantag"] or input[name="nickA"]. They carry the placeholders "Tag" and "Nіck" (the "і" is
   Cyrillic): the tag first, then the nick of profile A, then of profile B. The old names still match. */
function lmDeltaInput(doc: Document, kind: "tag" | "nick"): HTMLInputElement | null {
    const inputs = doc.getElementsByTagName("input");
    for (let i = 0; i < inputs.length; i++) {
        const el = inputs[i];
        const hint = (el.getAttribute("placeholder") || "").trim();
        if (kind === "tag" ? (el.name === "clantag" || /^tag$/i.test(hint)) : (el.name === "nickA" || /^n.ck$/i.test(hint))) return el;
    }
    return null;
}
/* Delta's game modes by its numeric app.server.gameMode (Delta's AgarioGamemodeToken), as agar.io mode tokens */
const LM_DELTA_MODE_TOKENS: Record<number, string> = { 1: ":ffa", 3: ":party", 4: ":experimental", 5: ":teams", 6: ":battleroyale", 100: ":ragainsanity-32x", 101: ":ragax64-64x" };
/* Delta's region. Older Delta menus had a <select name="region">; Delta 8.8 has none: the region is the
   room of its server selector (the global ServerSelectorModel, roomRegion, e.g. "EU-London"). "" if unknown. */
function lmDeltaRegion(doc: Document, selector: unknown): string {
    const el = doc.getElementsByName("region")[0] as HTMLSelectElement | undefined;
    if (el && typeof el.value === "string" && el.value) return el.value;
    const room = selector && typeof selector === "object" ? (selector as { roomRegion?: unknown }).roomRegion : undefined;
    return typeof room === "string" ? room : "";
}
/* Delta's game mode as an agar.io token (":ffa"). Older menus had a <select name="gamemode">; Delta 8.8 keeps
   only its numeric app.server.gameMode (1 FFA, 3 party, ...). "" if unknown. */
function lmDeltaMode(doc: Document, app: LmDeltaApp | null | undefined): string {
    const el = doc.getElementsByName("gamemode")[0] as HTMLSelectElement | undefined;
    if (el && typeof el.value === "string" && el.value) return el.value;
    const mode = app && app.server ? app.server.gameMode : undefined;
    if (typeof mode === "number") return LM_DELTA_MODE_TOKENS[mode] || "";
    return typeof mode === "string" ? mode : "";
}
/* The presence report of a Delta player (lm-server update_details), or null with no server. The server
   comes from Delta's app.server.ws (live-arena-<token>.agar.io), else from the "serverToken" input that
   Delta fills with the connected token; the region and mode from lmDeltaRegion and lmDeltaMode. */
function lmDeltaPresence(doc: Document, app: LmDeltaApp | null | undefined, country: unknown, selector?: unknown): LmDeltaPresence | null {
    const server = app ? app.server : undefined;
    if (server && server.connected === false) return null;
    const ws = server && typeof server.ws === "string" ? server.ws : "";
    const tokenEl = doc.getElementsByName("serverToken")[0] as HTMLInputElement | undefined;
    const token = (tokenEl && typeof tokenEl.value === "string" ? tokenEl.value : "").trim();
    const arena = /live-arena-([\w.]+?)\.agar\.io/.exec(ws);
    const host = arena ? "live-arena-" + arena[1] + ".agar.io" : token ? (token.indexOf(".") >= 0 ? token : "live-arena-" + token + ".agar.io") : "";
    if (!host) return null;
    const region = lmDeltaRegion(doc, selector);
    const mode = lmDeltaMode(doc, app);
    const unit = app && app.unitManager ? app.unitManager.activeUnit : undefined;
    const unitNick = unit && typeof unit.nick === "string" ? unit.nick.trim() : "";
    const nickEl = lmDeltaInput(doc, "nick");
    const tagEl = lmDeltaInput(doc, "tag");
    const code = typeof country === "string" && country ? country : "un";
    return {
        /* the plain nick: the monitor marks Delta players with its DELTA badge (features bit 32) */
        nickname: unitNick || (nickEl ? nickEl.value.trim() : "") || "Unnamed",
        server: host + "&?r=" + region + "&?m=" + mode,
        tagPlain: tagEl ? tagEl.value.trim() : "",
        isPlaying: !!(unit && unit.cells && unit.cells.length > 0),
        country: code.toUpperCase()
    };
}
// lm-delta-presence:end
win.FALLBACK_ICON = "https://deltav4.gitlab.io/v7/assets/map-logo-old.png";
win.SNEZ_WS_URL = "wss://api.legendmod.ml/lm-ws";
win.FLAG_CSS_LIB = "https://cdnjs.cloudflare.com/ajax/libs/flag-icon-css/3.5.0/css/flag-icon.min.css";
// 1. Initializer & session storage helpers
function lmReadSessionHistory(): LmDeltaSessionEntry[] {
    try {
        const raw = localStorage.getItem("LM_Server_History");
        if (!raw) return [];
        const parsed: unknown = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed
            .filter((entry): entry is LmDeltaSessionEntry =>
                !!entry && typeof entry === "object" && typeof (entry as { server?: unknown }).server === "string"
            )
            .slice(0, 10);
    } catch (_) {
        return [];
    }
}
function lmWriteSessionHistory(history: LmDeltaSessionEntry[]): void {
    try {
        localStorage.setItem("LM_Server_History", JSON.stringify(history.slice(0, 10)));
    } catch (_) { }
}
win.LM_Session = {
    current: { nick: "", tag: "", server: "", region: "", mode: "" },
    history: lmReadSessionHistory()
};
win.REMOVE_CHAT_MESSAGE_AFTER_PARSE = true;
let _lastPlayRecordAt = 0;
function lmRecordPlaySession(): void {
    const now = Date.now();
    if (now - _lastPlayRecordAt < 400) return;
    _lastPlayRecordAt = now;

    const getVal = (name: string): string => {
        const inputs = Array.from(document.querySelectorAll(`input[name="${name}"]`)) as HTMLInputElement[];
        const found = inputs.find(i => i.value.length > 0);
        return found ? found.value : ((document.querySelector(`input[name="${name}"]`) as HTMLInputElement | null)?.value || "");
    };
    let sipVal = getVal("serverToken");
    if (!sipVal) sipVal = (document.querySelector('.list-style .active') as HTMLElement | null)?.innerText.split(' ').pop() || "";
    if (!sipVal) return;

    const tagVal = lmDeltaInput(document, "tag")?.value || "";
    const nickVal = lmDeltaInput(document, "nick")?.value || "Guest";
    const regVal = lmDeltaRegion(document, win.ServerSelectorModel) || "Unknown";
    const modVal = lmDeltaMode(document, win.app) || ":ffa";

    // Logic: Same server only updates current data (region and mode too: #133 J10). New server pushes old current to history (capped at 10).
    if (win.LM_Session.current.server === sipVal) {
        win.LM_Session.current.nick = nickVal;
        win.LM_Session.current.tag = tagVal;
        win.LM_Session.current.region = regVal;
        win.LM_Session.current.mode = modVal;
    } else {
        if (win.LM_Session.current.server) {
            win.LM_Session.history.unshift({ ...win.LM_Session.current });
            if (win.LM_Session.history.length > 10) win.LM_Session.history.length = 10;
        }
        win.LM_Session.current = { nick: nickVal, tag: tagVal, server: sipVal, region: regVal, mode: modVal, time: new Date().toLocaleString() };
    }

    lmWriteSessionHistory(win.LM_Session.history);

    if (typeof win.LM_MASTER !== 'undefined' && win.LM_MASTER.discord.autoSend) {
        win.sendServerToDiscord();
    }
}
// 2. Single deduplicated Play listener
document.addEventListener('click', (e) => {
    const rawTarget = e.target as HTMLElement | null;
    const target = rawTarget && rawTarget.closest('.btn-layer') as HTMLElement | null;
    if (target && target.innerText.trim() === "Play") {
        lmRecordPlaySession();
    }
}, true);

win.rejoinLastServer = function () {
    // Check if Delta app exists and get the real connected token, otherwise empty string
    const realConnectedToken = win.app && win.app.server ? (win.app.server.serverToken || "") : "";

    // Check against our stored session (Corrected structure to LM_Session.current.server)
    if (realConnectedToken !== win.LM_Session.current.server) {
        const history = win.LM_Session.history;

        if (history && history.length > 0) {
            const last = history[0]; // Get the first element of history

            console.log(win.LOG_TAG + "Restoring Session from History: " + last.server);

            // 1. Make the history item the 'current' session
            win.LM_Session.current = {
                nick: last.nick,
                tag: last.tag,
                server: last.server,
                region: last.region,
                mode: last.mode,
                time: new Date().toLocaleString()
            };

            if (typeof win.startSovereignJoin === 'function') {
                win.startSovereignJoin(last.region, last.mode, last.server);
            } else if (typeof startSovereignJoin === 'function') {
                startSovereignJoin(last.region, last.mode, last.server);
            }

            if (win.toastr) win.toastr.success("[LM] Session restored from history.");
        } else {
            if (win.toastr) win.toastr.warning("[LM] No history found to restore.");
        }
    } else {
        // Fallback: If tokens match, just rejoin the last history item normally
        const history = win.LM_Session.history;
        if (history && history.length > 0) {
            const last = history[0];
            if (typeof win.startSovereignJoin === 'function') {
                win.startSovereignJoin(last.region, last.mode, last.server);
            }
        }
    }
};
win.injectHistoryButton = function () {
    const serverInput = document.querySelector('input[name="serverToken"]');
    if (!serverInput || document.getElementById('lm-rejoin-btn')) return;

    // Direct path: input -> input-box -> column (w-8/12)
    const inputCol = serverInput.parentElement && serverInput.parentElement.parentElement as HTMLElement | null;
    const btnCol = inputCol?.nextElementSibling as HTMLElement | null; // column (w-4/12)

    if (!inputCol || !btnCol) return;

    // Force widths using style.width to stay inside the border
    inputCol.style.setProperty('width', '58%', 'important');
    btnCol.style.setProperty('width', '42%', 'important');
    btnCol.style.display = 'flex';
    btnCol.style.gap = '4px';

    const buttons = Array.from(btnCol.querySelectorAll('button'));

    const connectBtn = buttons.find(b =>
        (b.textContent || '').trim().toLowerCase() === 'connect'
    );

    if (connectBtn) {
        // replace label with icon
        connectBtn.innerHTML = '<i class="fas fa-plug"></i>';
        connectBtn.title = 'Connect';

        // keep layout tight
        connectBtn.style.flex = "1 1 0";
        connectBtn.style.minWidth = "32px";
        connectBtn.style.padding = "0";
        connectBtn.style.boxSizing = "border-box";
    }

    const rejoinBtn = document.createElement('button');
    rejoinBtn.id = 'lm-rejoin-btn';
    rejoinBtn.className = connectBtn ? connectBtn.className : "btn";
    rejoinBtn.style.flex = "0 0 36px";
    rejoinBtn.style.minWidth = "36px";
    rejoinBtn.style.padding = "0";
    rejoinBtn.style.boxSizing = "border-box";
    rejoinBtn.style.minWidth = "35px";
    rejoinBtn.style.cursor = "pointer";
    rejoinBtn.style.pointerEvents = "auto"; // Fixes "unclickable" issue
    rejoinBtn.innerHTML = '<i class="fas fa-history"></i>';
    rejoinBtn.title = "Rejoin Last Played Server";

    // Re-linking the click event properly
    rejoinBtn.onclick = function (e) {
        e.preventDefault();
        e.stopPropagation();
        win.rejoinLastServer();
    };

    btnCol.appendChild(rejoinBtn);

    // --- Private Server button ---
    const pvtBtn = document.createElement('button');
    pvtBtn.id = 'lm-private-btn';
    pvtBtn.className = connectBtn ? connectBtn.className : "btn";
    pvtBtn.style.flex = "0 0 36px";
    pvtBtn.style.minWidth = "36px";
    pvtBtn.style.padding = "0";
    pvtBtn.style.boxSizing = "border-box";
    pvtBtn.style.cursor = "pointer";
    pvtBtn.style.pointerEvents = "auto";
    pvtBtn.innerHTML = '<i class="fas fa-server"></i>';
    pvtBtn.title = "Connect to Private Server (Legend)";
    pvtBtn.onclick = function (e) {
        e.preventDefault();
        e.stopPropagation();
        const lastUrl = localStorage.getItem("LM_Private_Server") || "wss://yourserver.com:8080";
        const url = prompt("[LM] Enter private server URL:\n\nExamples:\n  wss://myserver.com:8080\n  wss://play.legendmod.ml:443\n  ws://localhost:8080 (auto-upgraded to wss://)\n\nNote: ws:// only works if agar.io is loaded over http://", lastUrl);
        if (url && url.trim()) {
            win.connectPrivateServer(url.trim());
        }
    };
    btnCol.appendChild(pvtBtn);
};

// ==========================================================================
// [PRIVATE SERVER CONNECTION]
// Delta's getWs() handles raw ws:// and wss:// URLs directly via wsUniversal
// regex. We just pass the URL into the server token field as-is.
// ==========================================================================
let _privateConnGen = 0;
let _privateConnTimer: ReturnType<typeof setTimeout> | null = null;
win.connectPrivateServer = function (rawUrl: string) {
    let parsed: URL;
    try {
        parsed = new URL(String(rawUrl || "").trim());
    } catch (_) {
        if (win.toastr) win.toastr.error("[LM] Invalid private server URL.");
        return;
    }
    if (parsed.protocol !== "ws:" && parsed.protocol !== "wss:") {
        if (win.toastr) win.toastr.error("[LM] Private server URL must start with ws:// or wss://");
        return;
    }

    // Auto-upgrade ws:// to wss:// ONLY for non-loopback hosts on HTTPS pages
    const host = parsed.hostname.toLowerCase();
    const isLoopback = host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0" || host === "[::1]";
    if (parsed.protocol === "ws:" && !isLoopback && window.location.protocol === "https:") {
        console.warn(win.LOG_TAG + "Auto-upgrading ws:// to wss:// (mixed content not allowed on HTTPS)");
        parsed.protocol = "wss:";
        if (win.toastr) win.toastr.warning("[LM] Auto-upgraded to wss:// (HTTPS page can't use ws://)");
    }
    const url = parsed.toString();

    console.log(win.LOG_TAG + "Connecting to private server: " + url);

    // Save for next time
    try { localStorage.setItem("LM_Private_Server", rawUrl); } catch (_) { }

    // Pass the raw URL directly — Delta's tokensUtil.getWs() handles ws:// and wss:// natively
    const serverInput = document.querySelector('input[name="serverToken"]');
    if (!serverInput) {
        if (win.toastr) win.toastr.error("[LM] Server token input not found!");
        return;
    }

    // Use React-compatible value setter
    const setter = Object.getOwnPropertyDescriptor(
        win.HTMLInputElement.prototype, "value"
    )!.set!;
    setter.call(serverInput, url);
    serverInput.dispatchEvent(new Event('input', { bubbles: true }));
    serverInput.dispatchEvent(new Event('change', { bubbles: true }));

    // Cancel any pending rapid connect click and keep only the latest request
    if (_privateConnTimer) {
        clearTimeout(_privateConnTimer);
        _privateConnTimer = null;
    }
    const connGen = ++_privateConnGen;
    _privateConnTimer = setTimeout(() => {
        _privateConnTimer = null;
        if (connGen !== _privateConnGen) return;
        const btn = serverInput.closest('.flex.items-stretch')?.querySelector('button') ||
            Array.from(document.querySelectorAll('button')).find(b =>
                (b.textContent || '').trim().toLowerCase() === 'connect'
            );
        if (btn) {
            btn.click();
            if (win.toastr) win.toastr.info("[LM] Connecting to: " + lmEsc(url));
        }
    }, 300);
};

// ==========================================================================
// [LEGEND SERVER LIST ENTRY]
// DOM-based injection with MutationObserver. Delta uses Preact which re-renders
// the list from data, so we watch for DOM changes and re-append our entry.
// The Private tab's list-style has class "flex flex-col grow list-style"
// (vs Agar.io tab's "fcols grow hinherit list-style").
// ==========================================================================
win.LM_PRIVATE_SERVER_URL = "wss://ffa.legendmod.ml:8080";

// ==========================================================================
// [FIX: DELTA LEADERBOARD FOR PRIVATE SERVERS]
// Delta's protocol handler chain corrupts the reader offset for opcode 49.
// Fix: Intercept raw WebSocket messages, parse opcode 0x31 ourselves,
// and inject data directly into Delta's HudLeaderboard (window.leaderboard).
// ==========================================================================
(function fixDeltaPrivateServerLeaderboard() {
    function isOurServer(url?: unknown): boolean {
        /* Validate exact parsed URL + approved legendmod.ml host excluding api.legendmod.ml relay (#133 R12). */
        const raw = url instanceof URL ? url.href : typeof url === 'string' ? url : '';
        if (!raw) return false;
        try {
            const u = new URL(raw);
            const schemeOk = u.protocol === 'wss:' || u.protocol === 'ws:' || u.protocol === 'https:' || u.protocol === 'http:';
            if (!schemeOk) return false;
            const host = u.hostname.toLowerCase();
            if (host === 'api.legendmod.ml') return false;
            return host === 'legendmod.ml' || host.endsWith('.legendmod.ml');
        } catch (_e) {
            return false;
        }
    }

    // Parse opcode 0x31 leaderboard from raw ArrayBuffer
    function parseLeaderboard(buf: ArrayBuffer): LmDeltaLbEntry[] | null {
        if (buf.byteLength < 5) return null;
        const view = new DataView(buf);
        let offset = 0;
        const opcode = view.getUint8(offset++);
        if (opcode !== 0x31) return null;

        const count = view.getUint32(offset, true); offset += 4;
        if (count > 250) return null;
        const entries: LmDeltaLbEntry[] = [];
        for (let i = 0; i < count; i++) {
            if (offset + 5 > view.byteLength) return null;
            const isMe = view.getUint32(offset, true); offset += 4;
            let nick = '';
            let foundNull = false;
            while (offset < view.byteLength) {
                const ch = view.getUint8(offset++);
                if (ch === 0) { foundNull = true; break; }
                nick += String.fromCharCode(ch);
            }
            if (!foundNull) return null;
            try { nick = decodeURIComponent(escape(nick)); } catch (e) { }
            entries.push({
                nick: nick,
                id: isMe === 1 ? 'isPlayer' : 0,
                isFriend: false
            });
        }
        return entries;
    }

    // Parse opcode 0x45 ghost cells from raw ArrayBuffer
    // Format: [0x45][u16 count][i32 x][i32 y][u32 mass][u8 flags]...
    function parseGhostCells(buf: ArrayBuffer): LmDeltaGhostCell[] | null {
        if (buf.byteLength < 3) return null;
        const view = new DataView(buf);
        let offset = 0;
        const opcode = view.getUint8(offset++);
        if (opcode !== 0x45) return null;

        const count = view.getUint16(offset, true); offset += 2;
        if (count > 500 || offset + count * 13 > view.byteLength) return null;
        const cells: LmDeltaGhostCell[] = [];
        for (let i = 0; i < count; i++) {
            const x = view.getInt32(offset, true); offset += 4;
            const y = view.getInt32(offset, true); offset += 4;
            const mass = view.getUint32(offset, true); offset += 4;
            offset += 1; // flags byte
            cells.push({
                x: x,
                y: y,
                mass: mass,
                size: Math.sqrt(100 * mass) // Delta uses size for display
            });
        }
        return cells;
    }

    // Intercept WebSocket to hook onmessage for our server connections
    const _OrigWS = win.WebSocket;

    // Private storage so Delta's own handlers can't overwrite our data
    let _lmLeaderboard: LmDeltaLbEntry[] = [];
    let _lmGhostCells: LmDeltaGhostCell[] = [];
    let _activePrivateWs: LmDeltaWebSocket | null = null;
    let _wsGen = 0;
    /* each HUD this patched while a Legend private server was open, with what it had before, so the
     * native setters and emit come back when that session ends (#133 J6) */
    type LmHudSaved = { name: 'setLeaderboardData' | 'setGhostCellsdData' | 'emit'; own: boolean; orig: unknown; ours: unknown };
    const _patchedHuds = new Map<LmDeltaHudLeaderboard, LmHudSaved[]>();
    function lmRestoreHuds(): void {
        _patchedHuds.forEach((saved, hud) => {
            for (const s of saved) {
                const rec = hud as unknown as Record<string, unknown>;
                if (rec[s.name] !== s.ours) continue; /* someone wrapped it after us: leave theirs */
                try {
                    if (s.own) rec[s.name] = s.orig;
                    else delete rec[s.name];
                } catch (e) { }
            }
        });
        _patchedHuds.clear();
    }

    // Format mass like Delta/Legend: 500, 1.2k, 10.5k
    function shortMass(val: number): string {
        if (val < 1000) return String(val);
        const f = Math.round(val / 100) / 10;
        return (f % 1 === 0 ? f + '.0' : f) + 'k';
    }

    // Calculate map sector like A1, B3, C5 from coordinates
    function calcSector(x: number, y: number): string {
        try {
            const app = win.app;
            if (!app || !app.server) return '';
            const mapW = app.server.mapSizeH || 14142;
            const mapH = app.server.mapSizeV || 14142;
            const sectX = 5, sectY = 5;
            const offX = mapW / 2, offY = mapH / 2;
            let rX = Math.floor((x + offX) / (mapW / sectY));
            let rY = Math.floor((y + offY) / (mapH / sectX));
            rX = Math.max(0, Math.min(sectY - 1, rX));
            rY = Math.max(0, Math.min(sectX - 1, rY));
            return String.fromCharCode(rY + 65) + (rX + 1);
        } catch (e) { return ''; }
    }

    // Inject our data into hudLb and call Delta's own compiler,
    // then intercept the output state to add mass/sector
    function lmRenderLeaderboard(hudLb: LmDeltaHudLeaderboard): void {
        // Per-hudLb patch: prevent Delta from overwriting + intercept state emit
        if (!_patchedHuds.has(hudLb)) {
            const rec = hudLb as unknown as Record<string, unknown>;
            const saved: LmHudSaved[] = [];
            const keep = (name: LmHudSaved['name'], ours: unknown): void => {
                saved.push({ name, own: Object.prototype.hasOwnProperty.call(hudLb, name), orig: rec[name], ours });
                rec[name] = ours;
            };
            _patchedHuds.set(hudLb, saved);
            keep('setLeaderboardData', function () { }); // no-op while the private session lasts
            keep('setGhostCellsdData', function () { }); // no-op

            // Intercept 'state' emit to inject mass+sector from ghost cells
            const origEmit = hudLb.emit.bind(hudLb);
            keep('emit', function (event: string, data: { leaderboard?: LmDeltaLbEntry[] }) {
                if (event === 'state' && data && data.leaderboard) {
                    const ghosts = _lmGhostCells;
                    for (let i = 0; i < data.leaderboard.length; i++) {
                        const entry = data.leaderboard[i];
                        if (String(entry.mass ?? '').trim() === '') {
                            // Add mass+sector from ghost cells
                            let mass = '';
                            let sector = '';
                            if (entry.className === 'me') {
                                try {
                                    const app = win.app;
                                    if (app && app.unitManager && app.unitManager.activeUnit) {
                                        mass = shortMass(app.unitManager.activeUnit.mass);
                                        sector = calcSector(app.unitManager.activeUnit.view.x, app.unitManager.activeUnit.view.y);
                                    }
                                } catch (e) { }
                            } else if (ghosts[i]) {
                                mass = shortMass(ghosts[i].mass);
                                sector = calcSector(ghosts[i].x, ghosts[i].y);
                            }
                            entry.mass = mass + (sector ? ' [' + sector + ']' : '');
                        }
                    }
                }
                return origEmit(event, data);
            });

            console.log(win.LOG_TAG + '✓ Patched HudLeaderboard sync + emit');
        }

        // Inject our data right before compile (including empty arrays to clear stale HUD rows)
        hudLb.leaderboard = _lmLeaderboard;
        hudLb.ghostCells = _lmGhostCells;
        hudLb.connectedLength = 1;
        hudLb.lbStep = 0;
        hudLb.canSheludeFrame = true;

        if (typeof hudLb._compileLeaderboard === 'function') {
            hudLb._compileLeaderboard();
        }
    }

    const WrappedWS = function (url: string | URL, protocols?: string | string[]): LmDeltaWebSocket {
        const ws: LmDeltaWebSocket = protocols
            ? new _OrigWS(url, protocols)
            : new _OrigWS(url);

        if (isOurServer(url)) {
            const myGen = ++_wsGen;
            _activePrivateWs = ws;
            _lmLeaderboard = [];
            _lmGhostCells = [];
            ws._isLegendPrivate = true;
            console.log(win.LOG_TAG + '✓ Tagged WebSocket to Legend server');

            // Intercept raw messages to parse leaderboard + ghost cells
            ws.addEventListener('message', function (event: MessageEvent) {
                if (ws !== _activePrivateWs || myGen !== _wsGen) return;
                if (!(event.data instanceof ArrayBuffer)) return;
                const buf = event.data;
                if (buf.byteLength < 2) return;

                const opcode = new DataView(buf).getUint8(0);

                // Handle leaderboard (opcode 0x31 / 49)
                if (opcode === 0x31) {
                    const hudLb = win.leaderboard;
                    if (!hudLb) return;
                    const entries = parseLeaderboard(buf);
                    if (entries !== null) {
                        _lmLeaderboard = entries;
                        lmRenderLeaderboard(hudLb);
                    }
                }

                // Handle ghost cells (opcode 0x45 / 69)
                if (opcode === 0x45) {
                    const hudLb = win.leaderboard;
                    if (!hudLb) return;
                    const cells = parseGhostCells(buf);
                    if (cells !== null) {
                        _lmGhostCells = cells;
                        lmRenderLeaderboard(hudLb);
                    }
                }
            });

            const clearSnapshot = function (): void {
                if (ws !== _activePrivateWs || myGen !== _wsGen) return;
                _activePrivateWs = null;
                _lmLeaderboard = [];
                _lmGhostCells = [];
                const hudLb = win.leaderboard;
                if (hudLb && _patchedHuds.has(hudLb)) lmRenderLeaderboard(hudLb);
                /* the private session is over: Delta's own setters and emit work again (#133 J6) */
                lmRestoreHuds();
            };
            ws.addEventListener('close', clearSnapshot);

            // Fix Delta's server state for private servers
            ws.addEventListener('open', function () {
                setTimeout(function () {
                    try {
                        if (ws !== _activePrivateWs || myGen !== _wsGen || ws.readyState !== 1) return;
                        const app = win.app;
                        if (!app || !app.server) return;
                        if (app.server.ws && !isOurServer(app.server.ws)) return;

                        // Fix gameMode — URL param says ffa but Delta defaults to :party
                        const urlParams = new URLSearchParams(window.location.search);
                        const modeParam = urlParams.get('m') || urlParams.get('?m') || 'ffa';
                        const modeMap: Record<string, string> = { ffa: ':ffa', teams: ':teams', experimental: ':experimental' };
                        const correctMode = modeMap[modeParam] || ':ffa';
                        /* Delta 8.8 keeps the mode as a number (1 FFA, 4 experimental, 5 teams): write its own
                           kind, a string there would break Delta's mode checks; older Delta kept the token */
                        const numericMode: Record<string, number> = { ':ffa': 1, ':teams': 5, ':experimental': 4 };
                        const deltaMode: string | number = typeof app.server.gameMode === 'number' ? numericMode[correctMode] ?? 1 : correctMode;
                        if (app.server.gameMode !== deltaMode) {
                            app.server.gameMode = deltaMode;
                            console.log(win.LOG_TAG + '✓ Fixed gameMode: ' + correctMode);
                        }

                        // Fix isAgario on server level
                        app.server.isAgario = true;

                        // Force re-trigger sendRoomInfo by toggling connected
                        // This ensures the relay gets correct serverToken + gameMode
                        app.server.connected = false;
                        app.server.connected = true;

                        console.log(win.LOG_TAG + '=== CHAT STATE ===');
                        console.log(win.LOG_TAG + 'serverToken:', app.server.serverToken);
                        console.log(win.LOG_TAG + 'gameMode:', app.server.gameMode);
                        console.log(win.LOG_TAG + 'isAgario:', app.server.isAgario);
                        console.log(win.LOG_TAG + 'connected:', app.server.connected);
                    } catch (e) {
                        console.error(win.LOG_TAG + 'Chat fix error:', e);
                    }
                }, 1500);
            });
        }

        return ws;
    } as unknown as LmDeltaWebSocketConstructor;
    WrappedWS.prototype = _OrigWS.prototype;
    WrappedWS.CONNECTING = _OrigWS.CONNECTING;
    WrappedWS.OPEN = _OrigWS.OPEN;
    WrappedWS.CLOSING = _OrigWS.CLOSING;
    WrappedWS.CLOSED = _OrigWS.CLOSED;
    win.WebSocket = WrappedWS;

    // Fix: ApiDelta loses playerID when recycled from pool after reconnect.
    // setUnit() doesn't call connect(), so the tab is never re-registered with the relay.
    // Without playerID, sendChatMessage() silently returns → no chat.
    const _pendingApiDeltaConnectAt = new WeakMap<object, number>();
    /* bounded wait (2 minutes) for ApiDelta.prototype.setUnit, installed once: a second copy of the
     * add-on finds the marker and leaves the wrapper alone (#133 O7) */
    let _patchApiDeltaTries = 0;
    const patchApiDelta = setInterval(() => {
        if (++_patchApiDeltaTries > 600) { clearInterval(patchApiDelta); return; }
        const proto = win.ApiDelta && win.ApiDelta.prototype;
        if (!proto || typeof proto.setUnit !== 'function') return;
        clearInterval(patchApiDelta);
        const marked = proto.setUnit as { _lmSetUnitWrap?: boolean };
        if (marked._lmSetUnitWrap) return;

        const origSetUnit = proto.setUnit;
        const wrapped = function (this: ThisParameterType<typeof origSetUnit>, _unit: unknown) {
            const ret = origSetUnit.apply(this, arguments as unknown as [unknown]);
            // Re-register with relay if RootSocket is already established, coalescing rapid retries while ack is pending
            if (this.RootSocket && this.RootSocket.established && !this.playerID) {
                const now = Date.now();
                const last = _pendingApiDeltaConnectAt.get(this) || 0;
                if (now - last > 3000) {
                    _pendingApiDeltaConnectAt.set(this, now);
                    console.log(win.LOG_TAG + '✓ Re-registering ApiDelta tab with relay (playerID was lost)');
                    try { this.connect(); } catch (e) { console.warn(win.LOG_TAG + 'relay re-register failed', e); }
                }
            }
            return ret;
        };
        (wrapped as { _lmSetUnitWrap?: boolean })._lmSetUnitWrap = true;
        proto.setUnit = wrapped;
        console.log(win.LOG_TAG + '✓ Patched ApiDelta.setUnit for reconnect fix');
    }, 200);

    // Also patch Delta's app for isAgario and modeInt
    const patchPoll = setInterval(() => {
        const app = win.app;
        if (!app || !app.clients) return;
        const allClients = [
            ...(app.clients.render || []),
            ...(app.clients.player || [])
        ];

        for (const client of allClients) {
            const isTagged = client.socket && client.socket._isLegendPrivate;
            const isUrlMatch = isOurServer(client.ws);
            if (!isTagged && !isUrlMatch) continue;
            if (client._lmLbPatched) continue;

            client._lmLbPatched = true;
            client.isAgario = true;

            if (client.modeInt === 3 || !client.modeInt) {
                client.modeInt = 1;
                client.gameMode = ':ffa';
                client.emit('gameMode', client);
            }

            console.log(win.LOG_TAG + '✓ Patched Delta: isAgario=true, modeInt=FFA');
        }
    }, 1000);
    window.addEventListener('pagehide', (e: PageTransitionEvent) => {
        if (!e.persisted) {
            clearInterval(patchApiDelta);
            clearInterval(patchPoll);
        }
    }); /* gone for good, not into the back/forward cache */
})();


(function () {
    const ENTRY_ID = 'lm-legend-ffa-entry';
    const SERVER_URL = win.LM_PRIVATE_SERVER_URL;

    function getPrivateTabList(): Element | null {
        // The Private tab's list has different classes than the Agar.io tab's list
        const lists = document.querySelectorAll('.list-style');
        for (const list of lists) {
            // Private tab list has "flex flex-col grow" not "fcols grow hinherit"
            if (list.classList.contains('flex') && list.classList.contains('flex-col')) {
                return list;
            }
        }
        return null;
    }

    function appendLegendEntry(listEl: Element | null): void {
        if (!listEl) return;
        if (listEl.querySelector('#' + ENTRY_ID)) return;

        const entry = document.createElement('div');
        entry.id = ENTRY_ID;
        entry.textContent = 'Expanding Land FFA';
        entry.style.color = '#01d9cc';
        entry.style.fontWeight = 'bold';
        entry.style.cursor = 'pointer';
        entry.addEventListener('click', function (e) {
            e.stopPropagation();
            // Remove active from siblings, add to ours
            Array.from(listEl.children).forEach(c => c.classList.remove('active'));
            entry.classList.add('active');
            // Use Delta's application.connect directly
            if (win.app && typeof win.app.connect === 'function') {
                win.app.connect(SERVER_URL);
            } else if (win.application && typeof win.application.connect === 'function') {
                win.application.connect(SERVER_URL);
            } else {
                // Fallback: inject URL into input and click connect
                win.connectPrivateServer(SERVER_URL);
            }
        });
        listEl.appendChild(entry);
        console.log(win.LOG_TAG + "✓ Expanding Land FFA appended to Private tab list");
    }

    // MutationObserver: re-append when Preact re-renders the list
    let observer: MutationObserver | null = null;
    function startObserving(listEl: Element): void {
        if (observer) observer.disconnect();
        observer = new MutationObserver(function () {
            if (!listEl.querySelector('#' + ENTRY_ID)) {
                appendLegendEntry(listEl);
            }
        });
        observer.observe(listEl, { childList: true });
    }

    // Poll until the Private tab list exists, then attach
    const poll = setInterval(function () {
        const listEl = getPrivateTabList();
        if (listEl) {
            appendLegendEntry(listEl);
            startObserving(listEl);
            clearInterval(poll);
        }
    }, 500);

    // Fallback: also check periodically in case observer gets disconnected
    setInterval(function () {
        const listEl = getPrivateTabList();
        if (listEl && !listEl.querySelector('#' + ENTRY_ID)) {
            appendLegendEntry(listEl);
            startObserving(listEl);
        }
    }, 3000);
})();
(function () {
    'use strict';

    // ==========================================================================
    // [1. GLOBAL CONSTANTS & PALETTE]
    // ==========================================================================

    const THEME = {
        cyan: "#01d9cc",
        dark: "rgba(0, 10, 18, 0.98)",
        gold: "#f1c40f",
        red: "#ff3e3e",
        discord: "#7289da",
        border: "1px solid #01d9cc"
    };

    // ==========================================================================
    // [2. THE IMMUTABLE VAULT - CAPTURES URL BEFORE DELTA CLEANS IT]
    // ==========================================================================
    const START_URL = window.location.href;
    const VAULT_KEY = 'LM_OVERLORD_VAULT_FINAL';
    const VAULT_TTL_MS = 15000;
    let URL_VAULT = START_URL;
    let _navEntryUrl = '';
    try {
        const navs = typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function' ? performance.getEntriesByType('navigation') : null;
        if (navs && navs[0] && typeof (navs[0] as { name?: unknown }).name === 'string') _navEntryUrl = (navs[0] as { name: string }).name;
    } catch (_) { }
    if (START_URL.includes('sip=')) {
        try { sessionStorage.setItem(VAULT_KEY, JSON.stringify({ url: START_URL, ts: Date.now(), navUrl: _navEntryUrl || START_URL })); } catch (_) { }
    } else {
        try {
            const raw = sessionStorage.getItem(VAULT_KEY);
            sessionStorage.removeItem(VAULT_KEY);
            if (raw) {
                const parsed = JSON.parse(raw) as { url?: unknown; ts?: unknown; navUrl?: unknown };
                /* Only restore stripped sip= when this navigation's own initial URL or same rewritten document originated it (#133 R3). */
                const sameNavRewrite = !!(_navEntryUrl && _navEntryUrl.includes('sip=') && parsed.navUrl === _navEntryUrl);
                if (
                    sameNavRewrite && parsed && typeof parsed === 'object' &&
                    typeof parsed.url === 'string' && parsed.url.includes('sip=') &&
                    typeof parsed.ts === 'number' && Date.now() - parsed.ts >= 0 && Date.now() - parsed.ts <= VAULT_TTL_MS
                ) {
                    try {
                        if (new URL(parsed.url).origin === window.location.origin) URL_VAULT = parsed.url;
                    } catch (_) { }
                }
            }
        } catch (_) { }
    }

    win.originalURL = URL_VAULT;
    try {
        Object.defineProperty(win, 'url', { get: () => URL_VAULT, configurable: true });
        Object.defineProperty(win, 'originalURL', { get: () => URL_VAULT, configurable: true });
    } catch (e) {
        win.url = URL_VAULT;
    }

    // ==========================================================================
    // [3. MASTER STATE]
    // ==========================================================================
    win.LM_MASTER = {
        socket: null,
        playerCache: [],
        lastBroadcast: "",
        searching: false,
        myCountryCode: "un",
        onlineCount: 0,
        joinInProgress: false,
        discord: {
            webhook1: localStorage.getItem("discwebhook1") || "",
            webhook2: localStorage.getItem("discwebhook2") || "",
            autoSend: localStorage.getItem("lmAutoDiscord") === "true"
        }
    };

    // ==========================================================================
    // [4. DISCORD & FLAG UTILS]
    // ==========================================================================
    function isValidWebhook(url: string): boolean {
        return /^https:\/\/(?:(?:ptb|canary)\.)?(?:discord|discordapp)\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_.-]+$/i.test(String(url || "").trim());
    }

    win.sendServerToDiscord = function (customToken = null, customRegion = null, customMode = null) {
        const sip = customToken || (document.querySelector('input[name="serverToken"]') as HTMLInputElement | null)?.value;
        const tag = lmDeltaInput(document, "tag")?.value || "";
        const nick = lmDeltaInput(document, "nick")?.value || "Guest";
        const region = customRegion || lmDeltaRegion(document, win.ServerSelectorModel) || "Unknown";
        const mode = customMode || lmDeltaMode(document, win.app) || ":ffa";

        const avatarIcon = (document.querySelector('img.avatar') as HTMLImageElement | null)?.src || win.FALLBACK_ICON;

        const manualSkin =
            (document.querySelector('input[name="skinA"]') as HTMLInputElement | null)?.value ||
            (document.querySelector('input[name="skinB"]') as HTMLInputElement | null)?.value;

        const thumbnailIcon = (manualSkin && manualSkin.length > 10)
            ? manualSkin
            : avatarIcon;

        if (!sip) return;

        let sharePass = true;
        try { sharePass = localStorage.getItem("lmDiscordSharePass") !== "0"; } catch (_) { }
        const sharedTag = sharePass ? tag : "";

        const lmSip = sip.includes(".") ? sip : `live-arena-${sip}.agar.io`;
        const joinLink =
            `${win.location.origin}${win.location.pathname}` +
            `?sip=${encodeURIComponent(lmSip)}` +
            (sharedTag ? `&pass=${encodeURIComponent(sharedTag)}` : "") +
            `&?r=${encodeURIComponent(region)}&?m=${encodeURIComponent(mode)}`;

        // format HH:MM (local time)
        const now = new Date();
        const time =
            now.getHours().toString().padStart(2, "0") +
            ":" +
            now.getMinutes().toString().padStart(2, "0");

        const fields = [
            { name: "🖥️", value: `[\`${sip}\`](${joinLink})`, inline: true },
            { name: "🌍", value: `\`${region}\``, inline: true },
            { name: "🎮", value: `\`${mode}\``, inline: true }
        ];

        if (sharedTag) {
            fields.push(
                { name: "🏷️", value: `\`${sharedTag}\``, inline: true },
                { name: "⠀", value: "⠀", inline: true }
            );
        }

        const payload = {
            embeds: [{
                author: {
                    name: `${nick} joined – ${time}`,
                    icon_url: avatarIcon
                },
                color: 5763719,
                thumbnail: {
                    url: thumbnailIcon
                },
                fields
            }]
        };

        const webhooks = Array.from(new Set(
            [win.LM_MASTER.discord.webhook1, win.LM_MASTER.discord.webhook2]
                .map(wh => String(wh || "").trim())
                .filter(isValidWebhook)
        ));
        /* each destination once, with a 10 s timeout; success only on a 2xx answer, told per
         * result: sent, partly sent or failed (#133 O6) */
        const deliver = (wh: string): Promise<boolean> => {
            const ac = typeof AbortController === "function" ? new AbortController() : null;
            const timer = setTimeout(() => { if (ac) { try { ac.abort(); } catch (_) { } } }, 10000);
            return fetch(wh, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
                signal: ac ? ac.signal : null
            }).then(r => r.ok, () => false).then(ok => { clearTimeout(timer); return ok; });
        };
        if (!webhooks.length) return;
        Promise.all(webhooks.map(deliver)).then(results => {
            const sent = results.filter(Boolean).length;
            if (!win.toastr) return;
            if (sent === results.length) win.toastr.success("[LM] Server sent to Discord.");
            else if (sent > 0) win.toastr.warning("[LM] Server sent to " + sent + " of " + results.length + " Discord webhooks.");
            else win.toastr.error("[LM] Discord did not accept the server post.");
        });
    };

    function getISO(code?: string): string {
        if (!code) return "un";
        let c = code.toLowerCase().trim();
        const map: Record<string, string> = { "turkey": "tr", "tk-turkey": "tr", "brazil": "br", "br-brazil": "br", "london": "gb", "eu-london": "gb", "atlanta": "us", "us-atlanta": "us", "russia": "ru", "ru-russia": "ru", "tokyo": "jp", "jp-tokyo": "jp", "china": "cn", "cn-china": "cn", "singapore": "sg", "sg-singapore": "sg" };
        if (map[c]) return map[c];
        if (c.length === 2) return c;
        if (c.includes('-')) return c.split('-')[0];
        return "un";
    }

    async function runGeo(): Promise<void> {
        /* navigator.languages can be empty: a throw here used to stop the startup chain before initNetwork */
        const nav = String((navigator.languages && navigator.languages[0]) || navigator.language || "");
        if (nav) win.LM_MASTER.myCountryCode = (nav.includes('-') ? nav.split('-')[1] : nav).toLowerCase();
        const ctrl = typeof AbortController === "function" ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), 4000) : null;
        try {
            const res = await fetch('https://ipapi.co/json/', ctrl ? { signal: ctrl.signal } : undefined);
            if (!res.ok) return;
            const data = await res.json() as { country_code?: string } | null;
            if (data && data.country_code) win.LM_MASTER.myCountryCode = String(data.country_code).toLowerCase();
        } catch (err) {
        } finally {
            if (timer) clearTimeout(timer);
        }
    }

    // ==========================================================================
    // [5. SOVEREIGN JOIN PIPELINE]
    // ==========================================================================
    function hijackUI(target: string | Element | null, value: string): boolean {
        const el = typeof target === "string" ? document.querySelector(target) : target;
        if (!el) return false;
        const isSelect = el instanceof HTMLSelectElement;
        const setter = Object.getOwnPropertyDescriptor(isSelect ? win.HTMLSelectElement.prototype : win.HTMLInputElement.prototype, "value")!.set!;
        setter.call(el, value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        if (isSelect) { for (let i = 0; i < el.options.length; i++) { if (el.options[i].value === value) { el.selectedIndex = i; break; } } }
        return true;
    }

    let _joinGen = 0;
    win.startSovereignJoin = async function (region: string, mode: string, token: string) {
        if (win.LM_MASTER.joinInProgress) return;
        const myGen = ++_joinGen;
        win.LM_MASTER.joinInProgress = true;
        try {
            hijackUI('select[name="region"]', region);
            hijackUI('select[name="gamemode"]', mode);
            await new Promise(r => setTimeout(r, 1200));
            if (myGen !== _joinGen) return;
            if (!hijackUI('input[name="serverToken"]', token)) return;
            await new Promise(r => setTimeout(r, 200));
            if (myGen !== _joinGen) return;
            hijackUI('input[name="serverToken"]', token);
            await new Promise(r => setTimeout(r, 500));
            if (myGen !== _joinGen) return;
            const btn = document.querySelector('input[name="serverToken"]')?.closest('.flex.items-stretch')?.querySelector('button') ||
                Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Connect'));
            if (btn) btn.click();
        } finally {
            if (myGen === _joinGen) win.LM_MASTER.joinInProgress = false;
        }
    };

    // ==========================================================================
    // [6. THE OVERLORD COMPACT HUD]
    // ==========================================================================
    function injectHUD(): void {
        if (document.getElementById('lm-over-root')) return;
        /* Delta rewrites the whole document while it starts: for a moment there is no body or head */
        if (!document.body || !document.head) return;
        /* a rebuild after a re-render reuses the stylesheets that are still there */
        if (!document.getElementById('lm-hud-flags-css')) {
            const link = document.createElement('link'); link.id = 'lm-hud-flags-css'; link.rel = 'stylesheet'; link.href = win.FLAG_CSS_LIB; document.head.appendChild(link);
        }

        const styleEl = document.getElementById('lm-hud-style') || document.createElement('style');
        styleEl.id = 'lm-hud-style';
        styleEl.textContent = `
                #lm-over-root { font-family: 'Ubuntu', sans-serif; pointer-events: none; font-size: 13px; }
                .lm-win { background: ${THEME.dark}; border: 1px solid ${THEME.border}; color: #fff; pointer-events: auto; border-radius: 8px; position: fixed; z-index: 10020; box-shadow: 0 0 40px #000; overflow: hidden; width: 600px; }
                .lm-bar { background: rgba(1, 217, 204, 0.1); padding: 10px; cursor: move; text-align: center; font-weight: bold; border-bottom: 1px solid #222; position: relative; }
                .lm-stats { background: #000; font-size: 10px; color: ${THEME.cyan}; padding: 3px; text-align: center; }
                .lm-main { padding: 15px; }
                .lm-search-box { display: flex; gap: 8px; margin-bottom: 12px; }
                .lm-in-pro { flex-grow: 1; background: #000; border: 1px solid #444; color: #fff; padding: 8px; text-align: center; font-size: 14px; border-radius: 4px; outline: none; }
                .lm-in-pro:focus { border-color: ${THEME.cyan}; }
                .lm-btn-s { background: ${THEME.cyan}; color: #000; border: none; font-weight: bold; border-radius: 4px; padding: 0 15px; cursor: pointer; height: 38px; }
                .lm-log { height: 320px; overflow-y: scroll; background: rgba(0,0,0,0.3); border: 1px solid #111; border-radius: 4px; }
                .lm-row { padding: 8px 12px; border-bottom: 1px solid #222; cursor: pointer; display: flex; justify-content: space-between; align-items: center; }
                .lm-row:hover { background: rgba(1, 217, 204, 0.1); }
                .lm-ds-icon { color: ${THEME.discord}; font-size: 18px; cursor: pointer; margin-left: 8px; }

                .lm-footer { padding: 12px 15px; border-top: 1px solid #222; background: #050505; display: flex; flex-direction: column; gap: 8px; }
                .lm-wh-row { display: flex; align-items: center; gap: 10px; width: 100%; }
                .lm-wh-in { flex-grow: 1; background: #000; border: 1px solid #333; color: ${THEME.discord}; padding: 6px; font-size: 11px; border-radius: 3px; outline: none; }
                .lm-wh-in:focus { border-color: ${THEME.discord}; }
                .lm-help-btn { color: ${THEME.gold}; font-weight: bold; font-size: 18px; cursor: pointer; user-select: none; width: 20px; text-align: center; }

                .lm-x { position: absolute; right: 10px; top: 8px; cursor: pointer; color: ${THEME.red}; font-size: 20px; }
.lm-h-panel { position: absolute; top: 40px; left: 10px; right: 10px; bottom: 10px; background: ${THEME.dark}; border: 1px solid ${THEME.gold}; padding: 15px; z-index: 10025; display: none; overflow-y: auto; text-shadow:none; font-size: 13px; }
        `;
        if (!styleEl.parentNode) document.head.appendChild(styleEl);

        document.body.insertAdjacentHTML('beforeend', `
            <div id="lm-over-root">
                <div id="lm-shade" style="display:none; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.8); z-index:10019;"></div>
                <div id="lm-main-win" class="lm-win" style="display:none; top: 15%; left: 50%; transform: translateX(-50%);">
                    <div class="lm-bar" id="lm-drag">
                        <span class="lm-x" id="lm-quit">×</span>
                        Search Players Across the Network
                    </div>
                    <div class="lm-stats" id="lm-st-online">Network Online...</div>
                    <div class="lm-main">
                        <div class="lm-search-box">
                            <input id="lm-search-in" class="lm-in-pro" placeholder="Player, Tag, or Token...">
                            <button id="lm-search-btn" class="lm-btn-s">SEARCH</button>
                        </div>
                        <div id="lm-log" class="lm-log">
                            <div style="text-align:center; color:#333; padding-top:140px;">Network active. Start typing.</div>
                        </div>
                        <div id="lm-h-panel" class="lm-help-panel">
                            <h4 style="color:${lmEsc(THEME.gold)}; margin-top:0;">Discord Webhook Guide</h4>
                            <p><b>1.</b> Open Discord, go to <b>Server Settings</b>.</p>
                            <p><b>2.</b> Click <b>Integrations</b> then <b>Webhooks</b>.</p>
                            <p><b>3.</b> Click <b>New Webhook</b> and <b>Copy Webhook URL</b>.</p>
                            <p><b>4.</b> Paste the URL into the boxes below.</p>
                            <p><b>5.</b> Use the Discord icon <i class="fa fa-discord"></i> next to players to share them!</p>
                            <button id="lm-h-close" class="lm-btn-s" style="width:100%;">Got it!</button>
                        </div>
                    </div>
                    <div class="lm-footer">
                        <div class="lm-wh-row">
                            <span class="lm-help-btn" id="lm-help">?</span>
                            <input id="lm-wh1" class="lm-wh-in" placeholder="Discord Webhook URL 1" value="${lmEsc(win.LM_MASTER.discord.webhook1)}">
                        </div>
                        <input id="lm-wh2" class="lm-wh-in" style="margin-left: 30px; width: calc(100% - 30px);" placeholder="Discord Webhook URL 2" value="${lmEsc(win.LM_MASTER.discord.webhook2)}">
                        <label style="font-size:10px;color:#9aa0a6;margin-left:30px;display:inline-flex;align-items:center;gap:6px;white-space:nowrap;cursor:pointer;"><input type="checkbox" id="lm-auto-d" ${win.LM_MASTER.discord.autoSend ? 'checked' : ''} style="margin:0;width:13px;height:13px;accent-color:#5865F2;"> Auto-post to Discord on "Play"</label>
                    </div>
                </div>
            </div>
        `);

        // Bind events
        (document.getElementById('lm-search-in') as HTMLInputElement).oninput = () => {
            win.LM_MASTER.searching = true; refreshHUD();
            requestPlayers();
        };
        document.getElementById('lm-help')!.onclick = () => { document.getElementById('lm-h-panel')!.style.display = 'block'; };
        document.getElementById('lm-h-close')!.onclick = () => { document.getElementById('lm-h-panel')!.style.display = 'none'; };
        document.getElementById('lm-quit')!.onclick = hideUI;

        ['lm-wh1', 'lm-wh2'].forEach((id, i) => {
            document.getElementById(id)!.onblur = (e) => {
                const v = (e.target as HTMLInputElement).value;
                localStorage.setItem(`discwebhook${i + 1}`, v);
                win.LM_MASTER.discord[`webhook${i + 1}`] = v;
            };
        });
        document.getElementById('lm-auto-d')!.onchange = (e) => {
            const checked = (e.target as HTMLInputElement).checked;
            localStorage.setItem("lmAutoDiscord", String(checked));
            win.LM_MASTER.discord.autoSend = checked;
        };

        setupDragging(document.getElementById('lm-main-win')!, document.getElementById('lm-drag')!);
    }

    /* Same as Legend Mod (LMexpress _lmTagHash): the relay groups by "h:" + FNV-1a 32
     * of the clan tag (the team password) in `tag`; the tag itself goes in `tagPlain`,
     * served only to the monitor key. */
    function lmTagHash(tag: string): string {
        tag = String(tag || "");
        if (!tag) return "";
        let bytes: string;
        try { bytes = unescape(encodeURIComponent(tag)); } catch (e) { bytes = tag; }
        let h = 0x811c9dc5;
        for (let i = 0; i < bytes.length; i++) {
            h ^= bytes.charCodeAt(i);
            h = Math.imul(h, 0x01000193) >>> 0;
        }
        return "h:" + ("0000000" + h.toString(16)).slice(-8);
    }

    /* lm-server answers { type: "search" } with the whole players_list (the client filters);
     * it has no "get_players". At most one request every 3 s while typing. */
    function requestPlayers(): void {
        if (win.LM_MASTER.socket?.readyState !== 1) return;
        const now = Date.now();
        if (now - (win.LM_MASTER.lastSearchAt || 0) < 3000) return;
        win.LM_MASTER.lastSearchAt = now;
        win.LM_MASTER.socket.send(JSON.stringify({ type: "search", data: "" }));
    }

    function refreshHUD(): void {
        const rawQuery = (document.getElementById('lm-search-in') as HTMLInputElement).value;
        const query = rawQuery.toLowerCase();
        const log = document.getElementById('lm-log')!;
        if (!query) { log.innerHTML = '<div style="text-align:center; color:#333; padding-top:140px;">Network active. Start typing.</div>'; return; }
        log.innerHTML = "";

        win.LM_MASTER.playerCache.forEach(p => {
            if (!p || typeof p !== 'object') return;
            const nick = typeof p.nickname === 'string' ? p.nickname : '';
            const srv = typeof p.server === 'string' ? p.server : '';
            if (nick.toLowerCase().includes(query) || srv.includes(query)) {
                const token = (srv.split('live-arena-').pop() || '').split('.agar.io')[0];
                const region = (new RegExp('[\\?&]\\??r=([^&#]*)').exec(srv)?.[1]) || "Unknown";
                const mode = (new RegExp('[\\?&]\\??m=([^&#]*)').exec(srv)?.[1]) || ":ffa";
                let iso = getISO(p.country || p.c || p.loc || "un");
                if (!/^[a-z]{2}$/.test(iso)) iso = "un";

                const row = document.createElement('div');
                row.className = 'lm-row';
                row.innerHTML = `
                    <div style="display:flex; align-items:center;">
                        <span class="flag-icon flag-icon-${lmEsc(iso)}" style="font-size:20px; margin-right:12px;"></span>
                        <div><b>${lmEsc(nick)}</b><br><small style="color:#666;">${lmEsc(region)} • ${lmEsc(mode)}</small></div>
                    </div>
                    <div style="text-align:right; display:flex; align-items:center;">
                        <div><b style="color:${lmEsc(THEME.gold)}; font-family:monospace; font-size:15px;">${lmEsc(token)}</b><br><small style="color:#444;">Lvl ${lmEsc(p.agario_level || p.agarioLEVEL || '?')}</small></div>
                        <i class="fa fa-discord lm-ds-icon"></i>
                    </div>
                `;
                (row.querySelector('.lm-ds-icon') as HTMLElement).onclick = (e) => {
                    e.stopPropagation(); win.sendServerToDiscord(token, region, mode);
                };
                row.onclick = () => { hideUI(); win.startSovereignJoin(region, mode, token); };
                log.appendChild(row);
            }
        });
    }

    function hideUI(): void { document.getElementById('lm-shade')!.style.display = 'none'; document.getElementById('lm-main-win')!.style.display = 'none'; win.LM_MASTER.searching = false; }
    function setupDragging(el: HTMLElement, h: HTMLElement): void {
        let x1 = 0, y1 = 0, x2 = 0, y2 = 0;
        const onMouseMove = (ev: MouseEvent): void => {
            ev.preventDefault();
            x1 = x2 - ev.clientX;
            y1 = y2 - ev.clientY;
            x2 = ev.clientX;
            y2 = ev.clientY;
            el.style.top = (el.offsetTop - y1) + "px";
            el.style.left = (el.offsetLeft - x1) + "px";
            el.style.transform = "none";
        };
        const onMouseUp = (): void => {
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
        };
        h.addEventListener('mousedown', (e: MouseEvent) => {
            e.preventDefault();
            x2 = e.clientX;
            y2 = e.clientY;
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
        });
    }

    // ==========================================================================
    // [7. NETWORK & BROADCASTER]
    // ==========================================================================
    let _networkReconnectTimer: ReturnType<typeof setTimeout> | null = null;
    function scheduleNetworkReconnect(): void {
        if (_networkReconnectTimer !== null) return;
        _networkReconnectTimer = setTimeout(() => {
            _networkReconnectTimer = null;
            initNetwork();
        }, 5000);
    }
    function initNetwork(): void {
        /* one relay socket: keep a connecting or open one; detach and close any other before replacing it */
        if (_networkReconnectTimer !== null) {
            clearTimeout(_networkReconnectTimer);
            _networkReconnectTimer = null;
        }
        const old = win.LM_MASTER.socket;
        if (old && (old.readyState === 0 || old.readyState === 1)) return;
        if (old) {
            old.onopen = null; old.onmessage = null; old.onclose = null;
            try { old.close(); } catch (e) { }
            if (win.LM_MASTER.detailsTimer) clearInterval(win.LM_MASTER.detailsTimer);
            win.LM_MASTER.detailsTimer = null;
        }
        try {
            win.LM_MASTER.socket = new WebSocket(win.SNEZ_WS_URL);
        } catch (e) {
            win.LM_MASTER.socket = null;
            scheduleNetworkReconnect();
            return;
        }
        /* the presence report: no server, no report; a throw is logged and the next tick tries again */
        const sendDetails = (): void => {
            try {
                const socket = win.LM_MASTER.socket;
                if (!socket || socket.readyState !== 1) return;
                const p = lmDeltaPresence(document, win.app, win.LM_MASTER.myCountryCode, win.ServerSelectorModel);
                if (!p) return;
                socket.send(JSON.stringify({
                    type: "update_details", data: {
                        nickname: p.nickname, server: p.server,
                        tag: lmTagHash(p.tagPlain), tagPlain: p.tagPlain, isPlaying: p.isPlaying,
                        agarioLEVEL: win.agarioLEVEL || 0, country: p.country,
                        /* presence feature bit 32: Legend Mod for Delta (lm-server normalizeFeatures; an older server drops it) */
                        features: 32
                    }
                }));
            } catch (e) {
                console.warn(win.LOG_TAG + "presence report failed", e);
            }
        };
        win.LM_MASTER.socket.onopen = () => {
            /* one details timer for the open socket: a reconnect replaces it (onclose clears it) */
            if (win.LM_MASTER.detailsTimer) clearInterval(win.LM_MASTER.detailsTimer);
            win.LM_MASTER.detailsTimer = setInterval(sendDetails, 10000);
            sendDetails();
            win.LM_MASTER.lastSearchAt = 0;
            requestPlayers();
        };
        win.LM_MASTER.socket.onmessage = (msg) => {
            let data: { type?: string; data?: unknown } | null = null;
            try { data = JSON.parse(String(msg.data)) as { type?: string; data?: unknown } | null; } catch (e) { return; }
            if (!data) return;
            /* the server drops a socket that does not answer its ping */
            if (data.type === "ping") { try { win.LM_MASTER.socket?.send(JSON.stringify({ type: "pong" })); } catch (e) { } return; }
            if (data.type === "players_list") {
                let list: unknown = data.data;
                if (typeof list === "string") { try { list = JSON.parse(list); } catch (e) { list = []; } }
                win.LM_MASTER.playerCache = Array.isArray(list) ? list as LmDeltaPlayerRecord[] : [];
                const countLabel = document.getElementById('lm-st-online');
                if (countLabel) countLabel.innerText = `Network Online: ${win.LM_MASTER.playerCache.length} players`;
                if (win.LM_MASTER.searching) refreshHUD();
            }
        };
        win.LM_MASTER.socket.onclose = () => {
            if (win.LM_MASTER.detailsTimer) clearInterval(win.LM_MASTER.detailsTimer);
            win.LM_MASTER.detailsTimer = null;
            scheduleNetworkReconnect();
        };
    }

    // ==========================================================================
    // [8. STARTUP & ADRES SYNC]
    // ==========================================================================
    win.syncAdres = function () {
        const t = (document.querySelector('input[name="serverToken"]') as HTMLInputElement | null)?.value;
        const g = lmDeltaInput(document, "tag")?.value;
        const r = lmDeltaRegion(document, win.ServerSelectorModel);
        const m = lmDeltaMode(document, win.app);
        if (!t || t.length < 3 || win.LM_MASTER.joinInProgress) return;
        /* Delta 8.8 shows a private server's full address in the field (wss://arctida.ws.imsolo.pro): keep an
           address as it is, as the Discord join link does; only a bare agar.io token becomes live-arena-<token> */
        const sip = t.indexOf(".") >= 0 ? t : "live-arena-" + t + ".agar.io";
        const u = win.location.origin + win.location.pathname + "?sip=" + sip + (g ? "&pass=" + g : "") + (r ? "&?r=" + r : "") + (m ? "&?m=" + m : "");
        if (win.location.href !== u) win.history.replaceState(null, "", u);
    };

    /* bounded (3 minutes): a page without Delta's menu stops looking instead of polling for ever (#133 F4) */
    let bootTries = 0;
    const boot = setInterval(() => {
        if (++bootTries > 360) {
            clearInterval(boot);
            console.warn(win.LOG_TAG + "Delta's server field did not appear; the add-on stays off on this page");
            return;
        }
        /* Delta's server address field; Delta 8.8 has no region select any more, so it is no longer awaited */
        if (document.querySelector('input[name="serverToken"]')) {
            clearInterval(boot);
            /* the presence socket first: a HUD error, a failed or unanswered geo lookup must not keep it off */
            initNetwork();
            try { injectHUD(); win.injectHistoryButton(); } catch (e) { console.warn(win.LOG_TAG + "HUD failed", e); }
            /* Expose the window builder only now, once Delta's menu exists: the cloud buttons' body
               observer/poll (a separate IIFE) then rebuilds it after Delta (Preact) re-renders the menu and
               drops #lm-over-root. Earlier, while Delta still rewrites the document, it must not run. */
            win.injectHUD = injectHUD;
            runGeo().catch(() => { });
            setTimeout(() => {
                let sip = "", reg = "", mod = "", pss = "";
                try {
                    const params = new URL(URL_VAULT).searchParams;
                    sip = params.get("sip") || params.get("?sip") || "";
                    reg = params.get("?r") || params.get("r") || "";
                    mod = params.get("?m") || params.get("m") || "";
                    pss = params.get("pass") || params.get("?pass") || "";
                } catch (_) {
                    const dec = (m: RegExpExecArray | null): string => {
                        if (!m || !m[1]) return "";
                        try { return decodeURIComponent(m[1]); } catch (_) { return m[1]; }
                    };
                    sip = dec(new RegExp('[\\?&]\\??sip=([^&#]*)').exec(URL_VAULT));
                    reg = dec(new RegExp('[\\?&]\\??r=([^&#]*)').exec(URL_VAULT));
                    mod = dec(new RegExp('[\\?&]\\??m=([^&#]*)').exec(URL_VAULT));
                    pss = dec(new RegExp('[\\?&]\\??pass=([^&#]*)').exec(URL_VAULT));
                }
                if (sip && reg && mod) win.startSovereignJoin(reg, mod, sip.replace("live-arena-", "").replace(".agar.io", ""));
                if (pss) hijackUI(lmDeltaInput(document, "tag"), pss);

                // --- LISTENERS ---
                document.addEventListener('keydown', (e) => {
                    const active = document.activeElement as HTMLElement | null;
                    const isEditable = !!active && (['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName) || active.isContentEditable);
                    if (e.keyCode === 8 && !isEditable) {
                        e.preventDefault();
                        /* Delta re-renders the menu and can drop #lm-over-root; rebuild before opening. */
                        if (!document.getElementById('lm-shade') || !document.getElementById('lm-main-win') || !document.getElementById('lm-search-in')) injectHUD();
                        const shade = document.getElementById('lm-shade');
                        const winEl = document.getElementById('lm-main-win');
                        const input = document.getElementById('lm-search-in');
                        if (shade) shade.style.display = 'block';
                        if (winEl) winEl.style.display = 'block';
                        if (input) input.focus();
                    }
                });

                document.addEventListener('change', (e) => {
                    const target = e.target as HTMLInputElement | HTMLSelectElement | null;
                    if (target && (['region', 'gamemode', 'clantag', 'serverToken'].includes(target.name) || target === lmDeltaInput(document, "tag"))) setTimeout(win.syncAdres, 100);
                }, true);
                setInterval(win.syncAdres, 3500);
            }, 1200);
        }
    }, 500);
})();
// ==========================================================================
// [SNEZ CLOUD] Delta full bundle Export/Import + UI buttons
// Upload/Download must talk to SNEZ server (NO file pickers)
// Endpoint: https://api.legendmod.ml/lm-settings
// Auth headers: username=<uid>, password=LMSettings
// ==========================================================================

(function () {
    'use strict';

    interface DeltaBundle {
        version: number;
        deltaHotkeys: unknown;
        ogarioPlayerProfiles?: unknown;
        settings: unknown;
        ogarioThemeSettings: unknown;
    }

    const ENDPOINT = "https://api.legendmod.ml/lm-settings";
    const PASS = "LMSettings";

    // -------------------------
    // STRICT helper to verify login and get an ID
    // (your earlier logic: app.accountManager.tokens.all keys)
    // -------------------------
    function checkLoginAndGetID(): string | null {
        try {
            const all = win?.app?.accountManager?.tokens?.all;
            if (all && typeof all === "object") {
                const keys = Object.keys(all);
                if (keys.length > 0 && keys[0]) return keys[0] + "DM";
            }
        } catch (e) {
            console.error((win.LOG_TAG || "[LM] ") + "Token check error", e);
        }

        if (win.toastr) win.toastr.error("<b>[LM]:</b> Login Required!<br>Please login with Google/Facebook first.");
        return null;
    }
    function replaceButtonWithUidTextarea(btn: HTMLElement): void {
        const uid = checkLoginAndGetID();
        if (!uid) return;

        const ta = document.createElement("textarea");
        ta.id = "lm-uid-textarea";
        ta.value = uid;
        ta.readOnly = true;
        ta.spellcheck = false;

        // match your injected button sizing
        ta.style.width = "100%";
        ta.style.marginTop = "6px";
        ta.style.height = "28px";
        ta.style.padding = "4px 8px";
        ta.style.resize = "none";
        ta.style.borderRadius = "6px";
        ta.style.border = "1px solid rgba(255,255,255,.25)";
        ta.style.background = "rgba(0,0,0,.25)";
        ta.style.color = "#fff";
        ta.style.outline = "none";

        btn.replaceWith(ta);

        setTimeout(() => {
            ta.focus();
            ta.select();
        }, 0);
    }

    // -------------------------
    // Robust "wait for Delta API"
    // -------------------------
    function waitForDeltaApi(timeoutMs = 20000): Promise<boolean> {
        const start = Date.now();
        return new Promise((resolve, reject) => {
            const t = setInterval(() => {
                const ok =
                    !!win.keyMaster && typeof win.keyMaster.export === "function" && typeof win.keyMaster.import === "function" &&
                    !!win.profiles && typeof win.profiles.export === "function" && typeof win.profiles.import === "function" &&
                    !!win.settings && typeof win.settings.export === "function" && typeof win.settings.import === "function" &&
                    !!win.theme && typeof win.theme.export === "function" && typeof win.theme.import === "function";

                if (ok) { clearInterval(t); resolve(true); return; }
                if (Date.now() - start > timeoutMs) { clearInterval(t); reject(new Error("Delta API not ready: keyMaster/profiles/settings/theme")); }
            }, 120);
        });
    }

    // -------------------------
    // Build / Apply bundle
    // -------------------------
    function buildDeltaBundle(): DeltaBundle {
        return {
            version: 1,
            deltaHotkeys: win.keyMaster!.export(),
            ogarioPlayerProfiles: win.profiles!.export(),
            settings: win.settings!.export(),
            ogarioThemeSettings: win.theme!.export(),
        };
    }

    function applyDeltaBundle(bundle: DeltaBundle): void {
        if (!bundle || typeof bundle !== "object") throw new Error("Invalid bundle object");
        if (bundle.version !== 1) {
            throw new Error("Unsupported bundle version");
        }
        if (
            !bundle.deltaHotkeys || typeof bundle.deltaHotkeys !== "object" ||
            !bundle.settings || typeof bundle.settings !== "object" ||
            !bundle.ogarioThemeSettings || typeof bundle.ogarioThemeSettings !== "object"
        ) {
            throw new Error("Bundle missing required objects: deltaHotkeys/settings/ogarioThemeSettings");
        }

        const prev = buildDeltaBundle();
        try {
            win.keyMaster!.import(bundle.deltaHotkeys);
            if (bundle.ogarioPlayerProfiles !== undefined) {
                win.profiles!.import(bundle.ogarioPlayerProfiles);
            }
            win.settings!.import(bundle.settings);
            win.theme!.import(bundle.ogarioThemeSettings);
        } catch (err) {
            try { win.keyMaster!.import(prev.deltaHotkeys); } catch (_) { }
            try {
                if (prev.ogarioPlayerProfiles !== undefined) {
                    win.profiles!.import(prev.ogarioPlayerProfiles);
                }
            } catch (_) { }
            try { win.settings!.import(prev.settings); } catch (_) { }
            try { win.theme!.import(prev.ogarioThemeSettings); } catch (_) { }
            throw err;
        }
    }

    // -------------------------
    // SNEZ requests
    // -------------------------
    function snezPost(uid: string, payloadObj: DeltaBundle): Promise<LmGmAddonXhrResponse> {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest!({
                method: "POST",
                url: ENDPOINT,
                headers: { username: uid, password: PASS },
                // Keep escape/unescape since your server already uses it
                data: escape(JSON.stringify(payloadObj)),
                timeout: 15000,
                onload: (res) => resolve(res),
                onerror: (err) => reject(err),
                ontimeout: () => reject(new Error("SNEZ upload request timed out")),
            });
        });
    }

    function snezGet(uid: string): Promise<LmGmAddonXhrResponse> {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest!({
                method: "GET",
                url: ENDPOINT,
                headers: { username: uid, password: PASS },
                timeout: 15000,
                onload: (res) => resolve(res),
                onerror: (err) => reject(err),
                ontimeout: () => reject(new Error("SNEZ download request timed out")),
            });
        });
    }

    // -------------------------
    // Exposed functions (your buttons call these)
    // -------------------------
    win.SNEZDeltaUpload = async function () {
        const uid = checkLoginAndGetID();
        if (!uid) return;

        try {
            await waitForDeltaApi();

            const bundle = buildDeltaBundle();

            if (win.toastr) win.toastr.info("<b>[LM]:</b> Uploading full Delta bundle...");
            const res = await snezPost(uid, bundle);

            if (res && res.status === 200) {
                if (win.toastr) win.toastr.success(`<b>[LM]:</b> Bundle saved to cloud!<br>ID: <span style="color:yellow">${lmEsc(uid)}</span>`);
                console.log((win.LOG_TAG || "[LM] ") + "Cloud upload OK", uid);
            } else {
                if (win.toastr) win.toastr.error("<b>[LM]:</b> Cloud upload failed (server error).");
                console.error((win.LOG_TAG || "[LM] ") + "Cloud upload failed", res);
            }
        } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            if (win.toastr) win.toastr.error(`<b>[LM]:</b> Upload failed: ${lmEsc(msg)}`);
            console.error((win.LOG_TAG || "[LM] ") + "Upload failed", e);
        }
    };

    win.SNEZDeltaDownload = async function (): Promise<boolean> {
        const uid = checkLoginAndGetID();
        if (!uid) return false;

        try {
            await waitForDeltaApi();

            if (win.toastr) win.toastr.info("<b>[LM]:</b> Downloading full Delta bundle...");
            const res = await snezGet(uid);

            if (!res || res.status !== 200 || !res.responseText) {
                if (win.toastr) win.toastr.warning("<b>[LM]:</b> No cloud data found for this ID.");
                console.warn((win.LOG_TAG || "[LM] ") + "Cloud download: empty", res);
                return false;
            }

            const raw = unescape(res.responseText);
            const bundle = JSON.parse(raw) as DeltaBundle;

            applyDeltaBundle(bundle);

            if (win.toastr) win.toastr.success("<b>[LM]:</b> Cloud bundle loaded! Save theme/profile/hotkeys... you like to from their own menu tab");
            console.log((win.LOG_TAG || "[LM] ") + "Cloud download+import OK", uid);
            return true;
        } catch (e) {
            if (win.toastr) win.toastr.error("<b>[LM]:</b> Corrupt cloud data or import failed.");
            console.error((win.LOG_TAG || "[LM] ") + "Cloud data parse/import failed", e);
            return false;
        }
    };

    // ========================================================================
    // UI injection: add UPLOAD under EXPORT, DOWNLOAD under IMPORT
    // ========================================================================
    function injectSettingsButtons(): void {
        try {
            const LOG = (win.LOG_TAG || "[LM] ");

            const forms = Array.from(document.querySelectorAll("form"));
            const settingsForm = forms.find(f => (f.textContent || "").includes("Export / import settings"));
            if (!settingsForm) return;
            // -------------------------
            // Extras row: 50% mobile devtools (left) + 50% Themes website (right)
            // -------------------------
            (function addThemesButtonNextToMobileDevtools() {
                const THEMES_URL = "https://www.legendmod.ml/themes/";

                // Find the "Extras" header inside THIS settingsForm
                const extrasHeader = Array.from(settingsForm.querySelectorAll("div"))
                    .find(d => (d.textContent || "").trim() === "Extras");
                if (!extrasHeader) return;

                // The row is usually the next sibling: <div class="row"><div class="col-auto">...</div></div>
                const extrasRow = extrasHeader.nextElementSibling as HTMLElement | null;
                if (!extrasRow || !extrasRow.classList.contains("row")) return;

                // Make row 2 columns
                extrasRow.style.display = "flex";
                extrasRow.style.gap = "6px";
                extrasRow.style.alignItems = "center";

                const leftCol = extrasRow.querySelector(":scope > .col-auto") as HTMLElement | null;
                if (!leftCol) return;

                // Left col = 50%
                leftCol.style.flex = "1 1 50%";
                leftCol.style.maxWidth = "50%";

                const mobileBtn = leftCol.querySelector("button");
                if (mobileBtn) mobileBtn.style.width = "100%";

                // Right col + button only once
                if (extrasRow.querySelector("#lm-themes-site-btn")) return;

                const rightCol = document.createElement("div");
                rightCol.className = "col-auto";
                rightCol.style.flex = "1 1 50%";
                rightCol.style.maxWidth = "50%";

                const btn = document.createElement("button");
                btn.id = "lm-themes-site-btn";
                btn.type = "button";
                btn.className = mobileBtn ? mobileBtn.className : "btn";
                btn.style.width = "100%";

                btn.innerHTML = `
    <div class="btn-layer px-3" style="justify-content: center;">
        <div class="btn-logo">
            <div class="btn-icon fas fa-palette"></div>
        </div>
        <div class="btn-info">Themes website</div>
    </div>
`;

                btn.addEventListener("click", (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    window.open(THEMES_URL, "_blank", "noreferrer");
                });

                rightCol.appendChild(btn);
                extrasRow.appendChild(rightCol);
            })();

            const buttons = Array.from(settingsForm.querySelectorAll("button"));
            const exportBtn = buttons.find(b => (b.innerText || "").trim() === "EXPORT");
            const importBtn = buttons.find(b => (b.innerText || "").trim() === "IMPORT");
            if (!exportBtn || !importBtn) return;

            const exportCol = exportBtn.closest('div[class*="w-1/3"]') || exportBtn.parentElement;
            const importCol = importBtn.closest('div[class*="w-1/3"]') || importBtn.parentElement;
            if (!exportCol || !importCol) return;

            const alreadyUpload = exportCol.querySelector("#lm-cloud-upload-btn");
            const alreadyDownload = importCol.querySelector("#lm-cloud-download-btn");
            if (alreadyUpload && alreadyDownload) return;

            const makeBtn = (id: string, iconClass: string, text: string, onClick: () => unknown): HTMLButtonElement => {
                const b = document.createElement("button");
                b.id = id;
                b.className = exportBtn.className;

                b.style.width = "100%";
                b.style.marginTop = "6px";
                b.style.height = "28px";
                b.style.padding = "0 10px";
                b.style.opacity = "0.95";
                b.type = "button";

                const layer = document.createElement("div"); layer.className = "btn-layer";
                const logo = document.createElement("div"); logo.className = "btn-logo";
                const iconEl = document.createElement("div"); iconEl.className = "btn-icon fas " + iconClass;
                logo.appendChild(iconEl);
                const info = document.createElement("div"); info.className = "btn-info"; info.textContent = text;
                layer.append(logo, info); b.appendChild(layer);

                b.addEventListener("click", (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    Promise.resolve()
                        .then(onClick)
                        .catch(err => console.error(LOG + "Cloud button error:", err));
                });

                return b;
            };

            if (!alreadyUpload) {
                exportCol.appendChild(
                    makeBtn("lm-cloud-upload-btn", "fa-cloud-upload-alt", "UPLOAD", () => win.SNEZDeltaUpload())
                );
            }

            if (!alreadyDownload) {
                importCol.appendChild(
                    makeBtn("lm-cloud-download-btn", "fa-cloud-download-alt", "DOWNLOAD", async () => {
                        const ok = await win.SNEZDeltaDownload();      // download + import
                        if (ok) await clickSaveAfterDownload();        // persist only after valid import
                    })
                );
            }
            // REVEAL UID should be under RESET (3rd column), not under IMPORT
            if (!document.getElementById("lm-reveal-uid-btn") && !document.getElementById("lm-uid-textarea")) {
                const resetBtn = buttons.find(b => (b.innerText || "").trim() === "RESET");
                const resetCol = resetBtn?.closest('div[class*="w-1/3"]') || resetBtn?.parentElement;
                if (resetCol) {
                    resetCol.appendChild(
                        makeBtn("lm-reveal-uid-btn", "fa-id-badge", "REVEAL UID", () => {
                            const b = document.getElementById("lm-reveal-uid-btn");
                            if (b) replaceButtonWithUidTextarea(b);
                        })
                    );
                }
            }

            console.log(LOG + "Cloud buttons injected under EXPORT/IMPORT.");
        } catch (e) {
            console.error((win.LOG_TAG || "[LM] ") + "injectSettingsButtons failed:", e);
        }

        function findSaveButton(root: Document | Element = document): HTMLButtonElement | null {
            // Fast: icon-based
            const iconBtn = root.querySelector(".btn-icon.fas.fa-save")?.closest("button") as HTMLButtonElement | null;
            if (iconBtn) return iconBtn;

            // Text-based fallback
            const buttons = Array.from(root.querySelectorAll("button"));
            return buttons.find(b => {
                const info = b.querySelector(".btn-info");
                if (info && (info.textContent || "").trim().toLowerCase() === "save") return true;
                const t = (b.innerText || "").trim().toLowerCase();
                return t === "save";
            }) || null;
        }

        async function clickSaveAfterDownload(retries = 10, gapMs = 250): Promise<boolean> {
            const LOG = (win.LOG_TAG || "[LM] ");
            for (let i = 0; i < retries; i++) {
                const saveBtn = findSaveButton(document);
                if (saveBtn) {
                    /* one save: the click alone already submits a form the button is in, a second
                     * requestSubmit() saved twice (#133 F7) */
                    const ok = technicalClick(saveBtn);

                    console.log(LOG + "Triggered Save after cloud download.", { ok, attempt: i + 1 });
                    return true;
                }
                await new Promise(r => setTimeout(r, gapMs));
            }
            console.warn(LOG + "Save button not found to persist after cloud download.");
            return false;
        }
    }

    /* Rebuild the Legend search window if a Delta (Preact) re-render dropped #lm-over-root. Reuses the
       cloud buttons' body observer/poll (below) rather than adding a second loop; injectHUD is a no-op
       when the window already exists. */
    function reinjectHudIfMissing(): void {
        if (typeof win.injectHUD === 'function' && !document.getElementById('lm-over-root')) win.injectHUD();
    }

    const settingsObserver = new MutationObserver((mutations) => {
        for (const m of mutations) {
            if (m.addedNodes && m.addedNodes.length > 0) { reinjectHudIfMissing(); injectSettingsButtons(); break; }
        }
    });
    // -------------------------
    // Dispatch click on Delta "Save" button to persist imported settings
    // -------------------------
    function technicalClick(el: HTMLElement | null): boolean {
        if (!el) return false;

        // Make sure it can receive input (some Delta elements use pointer-events tricks)
        try { el.style.pointerEvents = "auto"; } catch (_) { }

        const opts = { bubbles: true, cancelable: true, composed: true };

        // Pointer events (some frameworks listen here)
        try {
            el.dispatchEvent(new PointerEvent("pointerdown", { ...opts, pointerId: 1, pointerType: "mouse", isPrimary: true }));
            el.dispatchEvent(new PointerEvent("pointerup", { ...opts, pointerId: 1, pointerType: "mouse", isPrimary: true }));
        } catch (_) { }

        // Mouse events (React-style delegation)
        el.dispatchEvent(new MouseEvent("mousedown", opts));
        el.dispatchEvent(new MouseEvent("mouseup", opts));
        el.dispatchEvent(new MouseEvent("click", opts));

        return true;
    }

    const observeBody = (): void => { settingsObserver.observe(document.body, { childList: true, subtree: true }); };
    if (document.body) observeBody();
    else document.addEventListener("DOMContentLoaded", observeBody, { once: true });
    /* until the cloud buttons exist, at most 2 minutes: the body observer above re-injects them
     * whenever Delta renders the form later (#133 F4) */
    let settingsPollTries = 0;
    const settingsPoll = setInterval(() => {
        reinjectHudIfMissing();
        injectSettingsButtons();
        if (++settingsPollTries >= 48 || (document.getElementById("lm-cloud-upload-btn") && document.getElementById("lm-cloud-download-btn"))) clearInterval(settingsPoll);
    }, 2500);

})();

/* ============================================================================
   [LM] Delta Chat Commands (IIFE)
   - Delta chat DOM: .chat-messages-container ul.chatmessages li.message
   - Optional: also parse toastr.* content
   - Commands: [url], [tag], [yut], [img], [discord]
   - [yut] => embedded YouTube iframe (no Play button)
   - Close (✕) => removes the toast itself
   - FIXES:
     1) No double toasts (Delta re-hydrates same <li> multiple times)
     2) Works on characterData (Text node) mutations
     3) Dedup between chat parsing and toastr-hook
     4) Prevent multiple observers if IIFE runs twice
   ============================================================================ */
(function () {
    'use strict';

    interface BoundElement extends Element {
        __lm_bound?: boolean;
    }

    const LOG = (win.LOG_TAG || "[LM] ") + "ChatCmd: ";

    const TAGS = ["url", "tag", "yut", "img", "discord"];
    const CMD_OPEN_RE = new RegExp("\\[(" + TAGS.join("|") + ")\\]", "i");
    const CMD_CLOSE_RE = new RegExp("\\[\\/(" + TAGS.join("|") + ")\\]", "i");

    // --------- cross-source dedup (chat + toastr hook) ----------
    const __LM_TOAST_DEDUP__ = new Map<string, number>();
    const __LM_TOAST_DEDUP_CAP__ = 250;
    function lmToastDedupHit(key: string, ttlMs = 1500): boolean {
        const now = Date.now();
        const exp = __LM_TOAST_DEDUP__.get(key) || 0;
        if (exp > now) return true;
        if (__LM_TOAST_DEDUP__.size >= __LM_TOAST_DEDUP_CAP__) {
            __LM_TOAST_DEDUP__.forEach((v, k) => {
                if (v <= now) __LM_TOAST_DEDUP__.delete(k);
            });
            while (__LM_TOAST_DEDUP__.size >= __LM_TOAST_DEDUP_CAP__) {
                const oldest = __LM_TOAST_DEDUP__.keys().next().value;
                if (oldest === undefined) break;
                __LM_TOAST_DEDUP__.delete(oldest);
            }
        }
        __LM_TOAST_DEDUP__.set(key, now + ttlMs);
        return false;
    }

    // ---------- helpers ----------
    function shouldParse(text?: string | null): boolean {
        if (!text) return false;
        return CMD_OPEN_RE.test(text) && CMD_CLOSE_RE.test(text);
    }

    function stripHtmlToText(el: Element | null): string {
        return (el && el.textContent) ? el.textContent : "";
    }

    function getNickFromLi(li: Element | null): string {
        const n = li?.querySelector?.(".nick");
        return (n?.textContent || "").trim().replace(/:\s*$/, "") || "Unknown";
    }

    function getTextEl(li: Element | null): Element | null {
        return li?.querySelector?.(".text") || null;
    }

    function extractBetween(text: string, openTag: string, closeTag: string): string | null {
        const low = String(text).toLowerCase();
        const a = low.indexOf(openTag);
        if (a === -1) return null;
        const b = low.indexOf(closeTag, a + openTag.length);
        if (b === -1) return null;
        return String(text).substring(a + openTag.length, b);
    }

    function normalizeUrl(u?: string | null): string | null {
        if (!u) return null;
        u = String(u).trim();
        if (!u) return null;
        if (!/^https?:\/\//i.test(u)) u = "https://" + u;
        /* chat text: only a well-formed https address with a plain host name goes into the toast */
        let parsed: URL;
        try { parsed = new URL(u); } catch (_) { return null; }
        if (parsed.protocol !== "https:" || !/^(?:[a-z0-9-]+\.)*[a-z0-9-]+$|^\[[0-9a-f:.]+\]$/i.test(parsed.hostname)) return null;
        return parsed.href;
    }

    function extractUrlPreferAnchor(textEl: Element | null, fallbackText?: string): string | null {
        const payload = String(fallbackText || "").trim();
        const directMatch = payload.match(/https?:\/\/[^\s\]]+/i);
        if (directMatch) return directMatch[0];
        if (textEl && payload) {
            const anchors = Array.from(textEl.querySelectorAll("a[href]")) as HTMLAnchorElement[];
            const hit = anchors.find(a => {
                const txt = (a.textContent || "").trim();
                return a.href === payload || (!!txt && (payload.includes(txt) || txt.includes(payload)));
            });
            if (hit?.href) return hit.href;
        }
        return payload || null;
    }

    function makeToastId(): string {
        return "lm_toast_" + Date.now() + "_" + Math.random().toString(16).slice(2);
    }

    function toast(type: 'info' | 'warning' | 'error' | 'success', html: string, timeoutMs?: number): boolean {
        if (!win.toastr) {
            console.warn(LOG + "toastr not found; cannot show popup.");
            return false;
        }
        const fn = win.toastr[type] || win.toastr.info;
        try {
            fn.call(win.toastr, html, "", {
                timeOut: timeoutMs || 20000,
                extendedTimeOut: timeoutMs || 20000
            });
            return true;
        } catch (err) {
            console.warn(LOG + "toastr call failed", err);
            return false;
        }
    }

    function bindCloseForToastRoot(toastRootId: string): void {
        // Bind once after toast inserts into DOM
        setTimeout(() => {
            const root = document.getElementById(toastRootId);
            if (!root) return;

            const closeBtn = root.querySelector('[data-lm-close="1"]') as BoundElement | null;
            if (!closeBtn || closeBtn.__lm_bound) return;
            closeBtn.__lm_bound = true;

            closeBtn.addEventListener("click", (e) => {
                e.preventDefault();
                e.stopPropagation();
                const toastEl = root.closest(".toast");
                if (toastEl) toastEl.remove();
            });
        }, 0);
    }

    // ---------- youtube helpers ----------
    function extractYoutubeId(url?: string | null): string | null {
        const u = String(url || "");
        // watch?v=VIDEOID
        let m = u.match(/[?&]v=([A-Za-z0-9_-]{6,})/);
        if (m && m[1]) return m[1];
        // youtu.be/VIDEOID
        m = u.match(/youtu\.be\/([A-Za-z0-9_-]{6,})/);
        if (m && m[1]) return m[1];
        // shorts/VIDEOID
        m = u.match(/youtube\.com\/shorts\/([A-Za-z0-9_-]{6,})/);
        if (m && m[1]) return m[1];
        // embed/VIDEOID
        m = u.match(/youtube\.com\/embed\/([A-Za-z0-9_-]{6,})/);
        if (m && m[1]) return m[1];
        return null;
    }

    // ---------- command actions ----------
    function handleUrlCommand(payload: string | null, nick: string): boolean {
        const url = normalizeUrl(payload);
        if (!url) return false;

        const tid = makeToastId();
        const shown = toast("warning",
            `<div id="${tid}">
               <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
                 <div><b>${lmEsc(nick)}</b> shared a link</div>
                 <button data-lm-close="1"
                   style="cursor:pointer;background:#111;border:1px solid #444;color:#fff;border-radius:6px;padding:2px 8px;">✕</button>
               </div>
               <div style="margin-top:8px;">
                 <a href="${lmEsc(url)}" target="_blank" rel="noreferrer" style="color:#3aa0ff">${lmEsc(url)}</a>
               </div>
             </div>`,
            20000
        );
        if (shown) bindCloseForToastRoot(tid);
        return shown;
    }

    function handleTagCommand(payload: string | null, nick: string): boolean {
        const tag = String(payload || "").trim();
        const tid = makeToastId();

        const shown = toast("warning",
            `<div id="${tid}">
               <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
                 <div><b>${lmEsc(nick)}</b> shared a tag</div>
                 <button data-lm-close="1"
                   style="cursor:pointer;background:#111;border:1px solid #444;color:#fff;border-radius:6px;padding:2px 8px;">✕</button>
               </div>

               <div style="margin-top:8px;color:#f1c40f;font-family:monospace;">
                 ${tag ? lmEsc(tag) : "(empty)"}
               </div>

               <button data-lm-apply-tag="1"
                 style="margin-top:10px;width:100%;cursor:pointer;background:#0b74ff;border:1px solid #0b74ff;color:#fff;border-radius:6px;padding:6px 10px;">
                 Apply Tag
               </button>
             </div>`,
            20000
        );
        if (!shown) return false;

        setTimeout(() => {
            const root = document.getElementById(tid);
            if (!root) return;

            const apply = root.querySelector('[data-lm-apply-tag="1"]') as BoundElement | null;
            if (apply && !apply.__lm_bound) {
                apply.__lm_bound = true;
                apply.addEventListener("click", (e) => {
                    e.preventDefault();
                    e.stopPropagation();

                    const el = (lmDeltaInput(document, "tag") || document.getElementById("clantag")) as HTMLInputElement | null;
                    if (el) {
                        el.value = tag;
                        el.dispatchEvent(new Event("input", { bubbles: true }));
                        el.dispatchEvent(new Event("change", { bubbles: true }));
                        if (el.dataset.lmOrigBg === undefined) {
                            el.dataset.lmOrigBg = el.style.backgroundColor || "";
                        }
                        const bgGen = String((Number(el.dataset.lmBgGen || "0") || 0) + 1);
                        el.dataset.lmBgGen = bgGen;
                        el.style.backgroundColor = "#ff6347";
                        setTimeout(() => {
                            if (el.dataset.lmBgGen === bgGen) {
                                el.style.backgroundColor = el.dataset.lmOrigBg || "";
                                delete el.dataset.lmOrigBg;
                            }
                        }, 3000);
                    }
                });
            }
        }, 0);

        bindCloseForToastRoot(tid);
        return true;
    }

    function handleDiscordCommand(payload: string | null, nick: string): boolean {
        const url = normalizeUrl(payload);
        if (!url) return false;

        if (!/(discord(app)?\.com\/invite|discord\.gg|discord\.com)/i.test(url)) return false;

        const tid = makeToastId();
        const shown = toast("warning",
            `<div id="${tid}">
               <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
                 <div><b>${lmEsc(nick)}</b> shared Discord</div>
                 <button data-lm-close="1"
                   style="cursor:pointer;background:#111;border:1px solid #444;color:#fff;border-radius:6px;padding:2px 8px;">✕</button>
               </div>
               <div style="margin-top:8px;">
                 <a href="${lmEsc(url)}" target="_blank" rel="noreferrer" style="color:#7289da">${lmEsc(url)}</a>
               </div>
             </div>`,
            20000
        );
        if (shown) bindCloseForToastRoot(tid);
        return shown;
    }

    function handleImgCommand(payload: string | null, nick: string): boolean {
        const url = normalizeUrl(payload);
        if (!url) return false;

        const tid = makeToastId();
        const p = previewImageUrl(url);

        const shown = toast("warning",
            `<div id="${tid}">
           <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
             <div><b>${lmEsc(nick)}</b> shared image</div>
             <button data-lm-close="1"
               style="cursor:pointer;background:#111;border:1px solid #444;color:#fff;border-radius:6px;padding:2px 8px;">✕</button>
           </div>

           <center><img
             src="${lmEsc(p.direct)}"
             referrerpolicy="no-referrer"
             loading="lazy"
             decoding="async"
             style="max-width:100%;margin-top:8px;border:1px solid #222;border-radius:8px;"
           ></center>
         </div>`,
            20000
        );
        if (!shown) return false;

        /* proxy fallback bound here: no chat text inside an inline event handler */
        setTimeout(() => {
            const img = document.getElementById(tid)?.querySelector("img");
            if (img) img.addEventListener("error", () => { img.src = p.proxy; }, { once: true });
        }, 0);
        bindCloseForToastRoot(tid);
        return true;
    }

    // [yut] => embed instead of Play button
    function handleYoutubeCommand(payload: string | null, nick: string): boolean {
        const url = normalizeUrl(payload);
        if (!url) return false;

        const vid = extractYoutubeId(url);
        if (!vid) {
            // not a recognizable youtube link; just show as url
            return handleUrlCommand(url, nick);
        }

        const tid = makeToastId();
        const shown = toast("warning",
            `<div id="${tid}">
               <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
                 <div><b>${lmEsc(nick)}</b> shared YouTube</div>
                 <button data-lm-close="1"
                   style="cursor:pointer;background:#111;border:1px solid #444;color:#fff;border-radius:6px;padding:2px 8px;">✕</button>
               </div>

               <div style="margin-top:8px;">
                 <iframe
                   width="100%"
                   style="aspect-ratio:16/9;border:0;border-radius:8px;overflow:hidden;"
                   src="https://www.youtube.com/embed/${vid}?autoplay=1&mute=0&vq=tiny"
                   title="YouTube video player"
                   allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                   allowfullscreen></iframe>
               </div>

               <div style="margin-top:8px;font-size:12px;">
                 <a href="${lmEsc(url)}" target="_blank" rel="noreferrer" style="color:#e74c3c">${lmEsc(url)}</a>
               </div>
             </div>`,
            20000
        );
        if (shown) bindCloseForToastRoot(tid);
        return shown;
    }

    // ---------- main parser ----------
    function LM_ParseChatCommand(rawText: string, nick: string, textEl: Element | null, liToOptionallyRemove: HTMLElement | null): boolean {
        const text = String(rawText || "");
        if (!shouldParse(text)) return false;

        let handled = false;
        // [url]
        if (/\[url\]/i.test(text) && /\[\/url\]/i.test(text)) {
            const payload = extractBetween(text, "[url]", "[/url]");
            const url = extractUrlPreferAnchor(textEl, payload || "");
            handled = handleUrlCommand(url || payload, nick);
        } else if (/\[tag\]/i.test(text) && /\[\/tag\]/i.test(text)) {
            // [tag]
            const payload = extractBetween(text, "[tag]", "[/tag]");
            handled = handleTagCommand(payload, nick);
        } else if (/\[yut\]/i.test(text) && /\[\/yut\]/i.test(text)) {
            // [yut]
            const payload = extractBetween(text, "[yut]", "[/yut]");
            const url = extractUrlPreferAnchor(textEl, payload || "");
            handled = handleYoutubeCommand(url || payload, nick);
        } else if (/\[img\]/i.test(text) && /\[\/img\]/i.test(text)) {
            // [img]
            const payload = extractBetween(text, "[img]", "[/img]");
            const url = extractUrlPreferAnchor(textEl, payload || "");
            handled = handleImgCommand(url || payload, nick);
        } else if (/\[discord\]/i.test(text) && /\[\/discord\]/i.test(text)) {
            // [discord]
            const payload = extractBetween(text, "[discord]", "[/discord]");
            const url = extractUrlPreferAnchor(textEl, payload || "");
            handled = handleDiscordCommand(url || payload, nick);
        }

        if (handled && win.REMOVE_CHAT_MESSAGE_AFTER_PARSE && liToOptionallyRemove) {
            try { liToOptionallyRemove.remove(); } catch (_) { }
        }
        return handled;
    }

    // ---------- Delta chat observer ----------
    let observedChatContainer: Element | null = null;
    let activeChatObs: MutationObserver | null = null;
    function attachDeltaChatObserver(): boolean {
        const container = document.querySelector(".chat-messages-container ul.chatmessages");
        if (!container) return false;
        if (observedChatContainer === container && activeChatObs) return true;
        if (activeChatObs) {
            activeChatObs.disconnect();
            activeChatObs = null;
        }
        observedChatContainer = container;

        const parseMessageLi = (li: Element | null): void => {
            if (!li || !(li instanceof HTMLElement)) return;
            if (!li.classList.contains("message")) return;

            const textEl = getTextEl(li);
            if (!textEl) return;

            const nick = getNickFromLi(li);
            const text = stripHtmlToText(textEl);

            // Delta hydrates: same li gets updated multiple times.
            // Prevent duplicate handling for the same final text.
            const sig = nick + "||" + text;
            if (li.dataset && li.dataset.lmCmdSig === sig) return;
            if (li.dataset) li.dataset.lmCmdSig = sig;

            // Dedup between chat parsing + toastr-hook (short TTL)
            if (lmToastDedupHit("chat::" + sig)) return;

            if (shouldParse(text)) {
                LM_ParseChatCommand(text, nick, textEl, li);
            }
        };

        // Parse existing
        Array.from(container.querySelectorAll("li.message")).forEach(parseMessageLi);

        const obs = new MutationObserver((mutations) => {
            for (const m of mutations) {
                // A) new nodes added
                if (m.addedNodes && m.addedNodes.length) {
                    m.addedNodes.forEach((n) => {
                        if (!(n instanceof HTMLElement)) return;

                        if (n.matches?.("li.message")) parseMessageLi(n);
                        n.querySelectorAll?.("li.message")?.forEach(parseMessageLi);

                        // Sometimes only .text gets replaced, not the li
                        const li = n.closest?.("li.message");
                        if (li) parseMessageLi(li);
                    });
                }

                // B) text/html updates inside existing nodes
                // Delta often mutates Text nodes => m.target is NOT HTMLElement
                if (m.type === "characterData") {
                    const p = m.target && m.target.parentElement ? m.target.parentElement : null;
                    const li = p && p.closest ? p.closest("li.message") : null;
                    if (li) parseMessageLi(li);
                } else if (m.target && m.target instanceof HTMLElement) {
                    const li = m.target.closest?.("li.message");
                    if (li) parseMessageLi(li);
                }
            }
        });

        activeChatObs = obs;
        obs.observe(container, {
            childList: true,
            subtree: true,
            characterData: true
        });

        console.log(LOG + "Delta chat observer attached.");
        return true;
    }
    function previewImageUrl(url: string): { direct: string; proxy: string } {
        const u = String(url || "").trim();

        // If user pasted an imgur PAGE link, convert single-segment page IDs to direct CDN
        let direct = u;
        try {
            const parsed = new URL(u);
            const host = parsed.hostname.toLowerCase();
            if (host === "imgur.com" || host === "www.imgur.com") {
                const m = parsed.pathname.match(/^\/([A-Za-z0-9]+)\/?$/);
                if (m && m[1].toLowerCase() !== "gallery" && m[1].toLowerCase() !== "a") {
                    direct = "https://i.imgur.com/" + m[1] + ".png";
                }
            }
        } catch (_) { }

        // Proxy fallback (bypasses referrer/hotlink blocks)
        // weserv expects URL without protocol
        const noProto = direct.replace(/^https?:\/\//i, "");
        return {
            direct,
            proxy: "https://images.weserv.nl/?url=" + encodeURIComponent(noProto)
        };
    }
    // ---------- Optional: Hook toastr so commands inside toast messages also work ----------
    function hookToastrIfPresent(): void {
        if (!win.toastr || win.toastr.__LM_CHATCMD_HOOKED__) return;
        win.toastr.__LM_CHATCMD_HOOKED__ = true;

        (['info', 'warning', 'error', 'success'] as const).forEach((type) => {
            const orig = win.toastr![type];
            if (typeof orig !== "function") return;

            win.toastr![type] = function (this: LmToastr, msg: string, title?: string, opts?: object) {
                try {
                    if (typeof msg === "string" && shouldParse(msg)) {
                        const t = String(msg);
                        const sig = ((title || "").trim() || "System") + "||" + t;

                        // If chat already processed it very recently, skip.
                        if (!lmToastDedupHit("toastr::" + sig)) {
                            LM_ParseChatCommand(t, (title || "").trim() || "System", null, null);
                        }
                    }
                } catch (_) { }
                return orig.call(this, msg, title, opts);
            };
        });

        console.log(LOG + "toastr hook attached.");
    }

    // ---------- boot ----------
    if (!win.__LM_DELTA_CHAT_OBS__) {
        win.__LM_DELTA_CHAT_OBS__ = true;
        const chatObsInterval = setInterval(() => {
            if (!observedChatContainer || !observedChatContainer.isConnected) {
                attachDeltaChatObserver();
            }
            hookToastrIfPresent();
        }, 1000);
        window.addEventListener("pagehide", (e: PageTransitionEvent) => {
            if (!e.persisted) {
                clearInterval(chatObsInterval);
                if (activeChatObs) {
                    activeChatObs.disconnect();
                    activeChatObs = null;
                }
            }
        });
    }
})();

(function () {
    'use strict';

    const INTERVAL = setInterval(function () {
        try {
            // 1) Find the existing "Hide" button
            const hideBtn = Array.from(document.querySelectorAll("button"))
                .find(function (b) { return (b.textContent || "").trim() === "Hide"; });

            if (!hideBtn) return;
            if (hideBtn.dataset.lmHideIcon === "1") { clearInterval(INTERVAL); return; }

            const parent = hideBtn.parentElement;
            if (!parent) return;

            // 2) Prevent double patching
            hideBtn.dataset.lmHideIcon = "1";

            // 3) Ensure parent is horizontal layout
            parent.style.display = "flex";
            parent.style.gap = "4px";
            parent.style.alignItems = "stretch";

            // 4) Force 50/50 width
            hideBtn.style.flex = "1 1 50%";
            hideBtn.style.width = "50%";

            // 5) Turn existing Hide button into ICON button (keep its click handler)
            hideBtn.innerHTML = ""; // replace the text
            const hideLayer = document.createElement("div");
            hideLayer.className = "btn-layer";
            hideLayer.style.justifyContent = "center";
            hideLayer.style.width = "100%";

            // Choose an icon you want for hide (eye-slash is typical)
            const hideIcon = document.createElement("i");
            hideIcon.className = "fas fa-eye-slash";
            hideLayer.appendChild(hideIcon);
            hideBtn.appendChild(hideLayer);

            // 6) Add Skins icon button on the LEFT (only once)
            let skinsBtn = parent.querySelector('button[data-lm-skins-btn="1"]') as HTMLButtonElement | null;
            if (!skinsBtn) {
                skinsBtn = document.createElement("button");
                skinsBtn.dataset.lmSkinsBtn = "1";

                // Copy classes from Hide so it matches styling
                skinsBtn.className = hideBtn.className;

                skinsBtn.style.flex = "1 1 50%";
                skinsBtn.style.width = "50%";

                const skinsLayer = document.createElement("div");
                skinsLayer.className = "btn-layer";
                skinsLayer.style.justifyContent = "center";
                skinsLayer.style.width = "100%";

                // Icon for skins (palette is typical)
                const skinsIcon = document.createElement("i");
                skinsIcon.className = "fas fa-palette";
                skinsLayer.appendChild(skinsIcon);

                skinsBtn.appendChild(skinsLayer);

                skinsBtn.addEventListener("click", function (e) {
                    e.preventDefault();
                    e.stopPropagation();
                    window.open("https://www.legendmod.ml/skins", "_blank", "noopener");
                });

                // Insert Skins button BEFORE Hide button (left)
                parent.insertBefore(skinsBtn, hideBtn);
            }

            // Done
            clearInterval(INTERVAL);

        } catch (e) {
            // keep waiting; UI may still be hydrating
        }
    }, 300);
})();

})();
