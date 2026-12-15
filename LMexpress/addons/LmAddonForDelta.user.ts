// ==UserScript==
// @name         Legend Delta agar.io
// @namespace    Legend addon for Delta mod agar.io
// @version      1.10.8
// @description  Agar.io PC addon for Delta (deltio / delt.io) and LegendMod. Discord webhook invites, Play auto-post, rich embeds, server join URLs, SNEZ broadcaster, Legend Companion toolbar (team, voice, server history with favourites and notes, daily challenges, personal stats, video skins), server history & instant rejoin, cloud save/load, themes, skins, custom skin URLs, clan tags, macro & feed coordination, party play, bot reduction helpers, UI enhancements. Works with Legend, Ogario style play, Agar.io desktop, Discord, YouTube.
// @author       Jimboy3100
// @icon         https://www.legendmod.ml/LMexpress/assets/icons/icon48.png
// @updateURL    https://jimboy3100.github.io/LMexpress/addons/LmAddonForDelta.user.js
// @downloadURL  https://jimboy3100.github.io/LMexpress/addons/LmAddonForDelta.user.js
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
// lm-delta-companion:start (developers/tests/public-url-contract.js runs this part on synthetic Delta APIs and a fake document, #258)
/* Legend Companion (#258): one compact entry in Delta's menu and its panel (Team, Voice, History, Challenges,
 * Skins, Cloud, Stats). It reads Delta only through Delta's public userscript API: the app's spawn and death
 * events, app.server's ws / connected / gameMode events and getters, and the active unit's mass and cells. It
 * also reads the player's own visible leaderboard row. It changes nothing of Delta's files, protocol, renderer
 * or input, and sends nothing new on Delta's chat socket. One local observation adapter (ldaObserver) feeds
 * history, stats and the challenge practice figures. Its 1 s sampler runs only while a life is observed and
 * writes no DOM. The only new network reads are the challenge metadata, fetched when that tab is opened. Texts
 * are English: the add-on runs on Delta's page without Legend Mod's translation runtime. */
const LDA_VERSION = "1.10.8";
const LDA_HISTORY_MAX = 10;
const LDA_FAV_MAX = 20;
const LDA_NOTE_MAX = 120;
const LDA_SAMPLE_MS = 1000;
const LDA_STALE_MS = 5000;
const LDA_DEATH_SETTLE_MS = 1500;
const LDA_SERIES_MAX = 120;
const LDA_LIVES_MAX = 50;
const LDA_SERIES_LIVES = 5;
const LDA_WEEKS_MAX = 12;
const LDA_VIDEO_FAV_MAX = 20;
const LDA_VIDEO_RECENT_MAX = 10;
const LDA_SKIN_FIELD_MAX = 70;
const LDA_JSON_MAX = 65536;
const LDA_STATS_KEY = "LM_Delta_Stats";
/* the recording generation of the device: every switch change and every clear moves it (#258 LDA-R32) */
const LDA_STATS_GEN_KEY = "LM_Delta_Stats_Gen";
const LDA_STATS_OFF_KEY = "LM_Delta_Stats_Off";
const LDA_VIDEO_KEY = "LM_Delta_VideoSkins";
const LDA_CHALLENGE_BASE = "https://www.legendmod.ml/LMexpress/challenges/";
const LDA_VOICE_URL = "https://www.legendmod.ml/voice/";
const LDA_THEMES_URL = "https://www.legendmod.ml/themes/";
const LDA_SKINS_URL = "https://www.legendmod.ml/skins";
const LDA_VIDEO_GUIDE_URL = "https://www.legendmod.ml/developers/videoskins.html";
const LDA_T = {
    launcher: "Legend Companion",
    close: "Close",
    tabs: { team: "Team", voice: "Voice", history: "History", challenges: "Challenges", skins: "Skins", cloud: "Cloud", stats: "Stats" },
    teamIntro: "Find Legend Mod and Delta players on the Legend network and share servers through your Discord webhooks.",
    teamSearch: "Open player search",
    teamHint: "Shortcut: Backspace in the menu.",
    voiceIntro: "Legend Voice for Delta players runs on its own page, in the same rooms as Legend Mod's voice. Nothing joins and your microphone stays off until you press the buttons there.",
    voiceOpen: "Open Legend Voice",
    voiceRoom: "The room is this server's token. Enter your clan tag on the voice page if your team uses one.",
    voiceNoRoom: "Not connected to a server: choose the room on the voice page.",
    voiceWhy: "Voice is not built into Delta's page: the microphone permission would belong to agar.io, and Delta controls the page's connections.",
    historyEmpty: "No sessions yet.",
    current: "Current",
    allModes: "All modes",
    allRegions: "All regions",
    anyDate: "Any date",
    day: "Last 24 hours",
    week: "Last 7 days",
    month: "Last 30 days",
    favsOnly: "Favourites",
    rejoin: "Rejoin",
    share: "Share to Discord",
    remove: "Remove",
    favourite: "Favourite",
    notePlaceholder: "Personal note",
    confirmed: "Last connected",
    notConfirmed: "Connection not confirmed",
    duration: "Time",
    visits: "Visits",
    tagSet: "Tag saved (hidden)",
    lives: "Lives",
    deaths: "Deaths",
    peak: "Peak mass",
    exportFile: "Export",
    clearHistory: "Clear history (keeps favourites)",
    clearAll: "Clear all",
    clearAllConfirm: "Remove every history entry, favourites included?",
    challengesLoading: "Loading today's challenge...",
    challengesError: "Today's challenge could not be loaded.",
    challengesNone: "No challenge is published for today.",
    retry: "Retry",
    challengesUnavailable: "Not available on Delta",
    challengesWhy: "Trophies need evidence that Delta's public interface does not give: every committed world update, eats, cell ownership and a fresh rank. No trophies are awarded here.",
    needs: "Needs: ",
    practice: "Local practice (not trophies)",
    practiceHint: "Your own figures in this life and session, observed on this device only.",
    survival: "Survival",
    mass: "Mass",
    rank: "Best rank",
    noLife: "Not playing.",
    skinsThemes: "Themes website",
    skinsLegend: "Legend skins",
    videoTitle: "Video skins",
    videoIntro: "MP4 or WebM over https, at most 70 characters (Delta's skin field) and 5 MiB (Delta's limit). Delta decides which hosts its skin field accepts.",
    videoAdd: "Add",
    videoUse: "Use",
    videoPreview: "Preview",
    videoStop: "Stop",
    videoPlaceholder: "https://... .mp4 or .webm",
    profileA: "Profile A",
    profileB: "Profile B",
    videoAnimatedOff: "Delta's Animated skins setting is off: video skins show as a still image until you turn it on in Delta's settings.",
    videoCatalogue: "Legend's skin catalogue has no video skins on a host Delta accepts. Legend video skins hosted on GitHub Pages keep their image skin here.",
    videoGuide: "How to make a video skin",
    videoEmpty: "No video skins saved yet.",
    videoErr: {
        empty: "Enter a video URL.",
        invalid: "This is not a valid URL.",
        https: "Use an https URL.",
        format: "The URL must end in .mp4 or .webm.",
        length: "Longer than the 70 characters Delta's skin field takes."
    },
    videoApplied: "Video skin set.",
    videoRejected: "Delta did not accept this URL; your previous skin is back.",
    videoNoField: "Open Delta's menu to change the skin.",
    videoFailed: "The video could not be loaded.",
    cloudIntro: "Save or load your Delta settings, profiles, hotkeys and theme in the Legend cloud (login required).",
    cloudSaveHint: "[LM] Open Delta's settings and press Save to keep the loaded settings.",
    upload: "Upload",
    download: "Download",
    statsRecord: "Record my stats on this device (from the next life; History still counts lives and deaths)",
    statsSession: "This session",
    statsRecords: "Records by mode",
    statsWeeks: "Weekly",
    statsRecent: "Recent lives",
    statsEmpty: "No lives recorded yet.",
    avg: "Average mass",
    lb: "Time on leaderboard",
    longest: "Longest life",
    chart: "Chart",
    statsActive: "Delta reports only the active tab; a life lasts while any of your tabs plays.",
    statsGaps: "gaps",
    statsPartial: "joined mid-life",
    statsStorage: "Stats could not be saved on this device (storage full or blocked).",
    saveFailed: "Could not be saved on this device (storage full or blocked).",
    statsBad: "Saved stats are unreadable; Clear stats starts them again.",
    statsUnavailable: "Delta's spawn and death events are not available: stats are off.",
    end: { death: "death", connection: "connection ended", server: "server changed", stopped: "stopped" },
    clearStats: "Clear stats",
    clearStatsConfirm: "Remove all recorded stats?",
    unknownMode: "unknown mode"
};
const LDA_CSS = `
#lm-cmp-root { font-family: 'Ubuntu', sans-serif; font-size: 13px; }
.lm-cmp-win { position: fixed; z-index: 10021; top: 10%; left: 50%; transform: translateX(-50%); width: min(560px, 96vw); background: rgba(0, 10, 18, 0.98); border: 1px solid #01d9cc; border-radius: 8px; color: #fff; box-shadow: 0 0 40px #000; overflow: hidden; pointer-events: auto; text-align: left; }
.lm-cmp-bar { background: rgba(1, 217, 204, 0.1); padding: 8px 40px 8px 10px; font-weight: bold; position: relative; border-bottom: 1px solid #222; }
.lm-cmp-x { position: absolute; right: 6px; top: 2px; background: none; border: 0; color: #ff3e3e; font-size: 22px; cursor: pointer; min-width: 32px; }
.lm-cmp-tabs { display: flex; flex-wrap: wrap; gap: 3px; padding: 6px; border-bottom: 1px solid #222; }
.lm-cmp-tab { background: #000; color: #ccc; border: 1px solid #333; border-radius: 4px; padding: 5px 9px; cursor: pointer; font-size: 12px; }
.lm-cmp-tab[aria-selected="true"] { background: #01d9cc; color: #000; border-color: #01d9cc; font-weight: bold; }
.lm-cmp-tab:focus-visible, .lm-cmp-b:focus-visible, .lm-cmp-x:focus-visible, .lm-cmp-star:focus-visible { outline: 2px solid #f1c40f; }
.lm-cmp-body { padding: 10px 12px; max-height: calc(80vh - 96px); overflow-y: auto; }
.lm-cmp-b { background: #01d9cc; color: #000; border: 0; border-radius: 4px; padding: 5px 10px; font-weight: bold; cursor: pointer; margin: 2px 4px 2px 0; font-size: 12px; }
.lm-cmp-row { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; margin: 4px 0; }
.lm-cmp-item { border-bottom: 1px solid #222; padding: 6px 0; }
.lm-cmp-in { background: #000; color: #fff; border: 1px solid #444; border-radius: 4px; padding: 4px 6px; font-size: 12px; }
.lm-cmp-note { width: 100%; box-sizing: border-box; margin-top: 4px; }
.lm-cmp-p { margin: 4px 0; }
.lm-cmp-hint { color: #9aa0a6; font-size: 11px; margin: 4px 0; }
.lm-cmp-warn { color: #f1c40f; font-size: 12px; margin: 4px 0; }
.lm-cmp-h { color: #01d9cc; margin: 10px 0 4px; font-size: 13px; }
.lm-cmp-star { background: none; border: 0; color: #f1c40f; font-size: 16px; cursor: pointer; padding: 0 4px; }
.lm-cmp-srv { font-family: monospace; color: #f1c40f; word-break: break-all; }
.lm-cmp-url { font-family: monospace; font-size: 11px; word-break: break-all; flex: 1 1 200px; }
.lm-cmp-video { display: block; width: 120px; height: 120px; object-fit: cover; border-radius: 50%; margin-top: 4px; }
.lm-cmp-chart { width: 100%; height: 40px; display: block; }
.lm-cmp-trials { padding-left: 18px; margin: 4px 0; }
.lm-cmp-check { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; cursor: pointer; }
@media (max-width: 480px) { .lm-cmp-win { top: 3%; } .lm-cmp-tab { padding: 7px 9px; } }
`;
type LdaTab = "team" | "voice" | "history" | "challenges" | "skins" | "cloud" | "stats";
type LdaHow = "death" | "connection" | "server" | "stopped";
type LdaFn = (...args: unknown[]) => void;
type LdaVideoProblem = "" | "empty" | "invalid" | "https" | "format" | "length";
interface LdaEventSource {
    on?: ((ev: string, fn: LdaFn) => unknown) | undefined;
    removeListener?: ((ev: string, fn: LdaFn) => unknown) | undefined;
}
interface LdaStore { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
interface LdaLife {
    start: number; end: number; how: LdaHow | ""; mode: string; key: string; peak: number; sum: number; n: number;
    rank: number; lbMs: number; series: number[]; stride: number; gaps: number; last: number; partial: boolean;
    /* false once recording was off or the stats were cleared during this life: it is not stored in the stats */
    keep: boolean;
    /* the recording generation the life began under; another one (a switch or a clear in any tab) ends its keep */
    gen: number;
    /* the stats' clear revision when the life began: a later clear in any tab drops it (#258 LDA-R36) */
    rev: number;
    /* begun under this tab's clear not stored yet (rev is that clear's): dropped when another tab's clear is stored
       instead, as its order to that clear is not known (#258 LDA-R43) */
    local?: boolean;
}
interface LdaLifeSummary {
    at: number; ms: number; mode: string; peak: number; avg: number; rank: number; lbMs: number; how: LdaHow; gaps: number;
    partial?: boolean; series?: number[];
}
interface LdaRecord { peak: number; ms: number; rank: number }
interface LdaWeek { lives: number; deaths: number; ms: number; peak: number }
/* cleared: when the stats were last cleared (in any tab; kept for older versions of this add-on, #258 LDA-R07); rev:
   how many clears the stats have had, the boundary a life is checked against: a clock set back cannot move it
   (#258 LDA-R36) */
interface LdaStats { v: 1; lives: LdaLifeSummary[]; records: Record<string, LdaRecord>; weeks: Record<string, LdaWeek>; cleared?: number; rev?: number }
/* "This session": totals of every life of the connection, not only of the 50 kept in the stats (#258 LDA-R18) */
interface LdaSessionAgg { lives: number; deaths: number; peak: number; longest: number; rank: number; lb: number; avgSum: number; avgN: number }
interface LdaTrial { slot: number; title: string; instructions: string; trophies: number }
interface LdaDay { date: string; revision: number; title: string; introduction: string; summary: string; capabilities: string[]; trials: LdaTrial[] }
interface LdaGap { id: string; reason: string; detail: string }
interface LdaVideoLib { v: 1; fav: string[]; recent: string[] }
interface LdaHistoryFilter { mode: string; region: string; days: number; fav: boolean }
/* began / sampled: a life began, or its figures changed (the open Challenges view shows them) */
interface LdaObserverHooks { life(l: LdaLife): void; connected(key: string): void; ended(key: string): void; began(): void; sampled(): void }
interface LdaObserver { attach(): boolean; available(): boolean; life(): LdaLife | null; connection(): string; withhold(): void; stop(): void }
interface LdaEnv {
    doc: Document;
    now(): number;
    app(): LmDeltaApp | undefined;
    store(): LdaStore | null;
    /* the player's own row on Delta's visible leaderboard, 0 when not listed or hidden */
    rank(): number;
    mode(): string;
    modeOf(v: unknown): string;
    token(): string;
    setTimeout(fn: () => void, ms: number): unknown;
    clearTimeout(id: unknown): void;
    setInterval(fn: () => void, ms: number): unknown;
    clearInterval(id: unknown): void;
    /* one bounded JSON read (64 KiB, 15 s), rejected otherwise */
    fetchJson(url: string): Promise<unknown>;
    open(url: string): void;
    join(region: string, mode: string, server: string): void;
    share(server: string, region: string, mode: string): void;
    search(): void;
    cloud(kind: "upload" | "download"): void;
    session(): LmDeltaSession;
    /* false: the session could not be stored (the stored pair is left as it was) */
    saveSession(): boolean;
    animatedSkins(): boolean | null;
    skinInput(which: "skinA" | "skinB"): HTMLInputElement | null;
    setInput(el: HTMLInputElement, value: string): void;
    negotiate(): LmDeltaTrophyNegotiate | null;
    download(name: string, text: string): void;
    confirm(text: string): boolean;
}
interface LdaCompanion { ensure(): void; open(tab?: LdaTab): void; close(): void; isOpen(): boolean; play(): void; stop(): void; observer: LdaObserver }

function ldaStr(v: unknown, max: number): string { return typeof v === "string" ? v.slice(0, max) : ""; }
function ldaNum(v: unknown): number | undefined { return typeof v === "number" && isFinite(v) && v >= 0 ? v : undefined; }
function ldaPad(n: number): string { return (n < 10 ? "0" : "") + n; }
function ldaDur(ms: number): string {
    const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
    return h ? h + "h " + ldaPad(m) + "m" : m + "m " + ldaPad(s % 60) + "s";
}
function ldaMass(v: number): string { return v >= 1000 ? Math.round(v / 100) / 10 + "k" : String(Math.round(v)); }
/* one server key for a game socket address, a server field value or a token: the agar.io token, or the host
   of a private server's address */
function ldaServerKey(v: unknown): string {
    const s = String(v == null ? "" : v).trim().toLowerCase();
    if (!s) return "";
    const m = /live-arena-([\w.]+?)\.agar\.io/.exec(s);
    if (m && m[1]) return m[1];
    if (/^wss?:\/\//.test(s)) { try { return new URL(s).host; } catch (_) { return s; } }
    return s;
}

/* ---- LDA-05 history: LM_Server_History entries keep their old fields; the new ones are optional ---- */
function ldaBlankEntry(): LmDeltaSessionEntry { return { nick: "", tag: "", server: "", region: "", mode: "" }; }
function ldaHistoryEntry(raw: unknown): LmDeltaSessionEntry | null {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const r = raw as Record<string, unknown>;
    const server = ldaStr(r["server"], 200).trim();
    if (!server) return null;
    const e: LmDeltaSessionEntry = { nick: ldaStr(r["nick"], 64), tag: ldaStr(r["tag"], 64), server, region: ldaStr(r["region"], 64), mode: ldaStr(r["mode"], 64) };
    const time = ldaStr(r["time"], 64);
    if (time) e.time = time;
    if (r["fav"] === true) e.fav = true;
    const note = ldaStr(r["note"], LDA_NOTE_MAX).trim();
    if (note) e.note = note;
    const at = ldaNum(r["at"]), c = ldaNum(r["confirmedAt"]), lc = ldaNum(r["lastConfirmedAt"]), en = ldaNum(r["endedAt"]);
    const d = ldaNum(r["durationMs"]), vi = ldaNum(r["visits"]), op = ldaNum(r["openAt"]);
    if (at !== undefined) e.at = at;
    if (c !== undefined) e.confirmedAt = c;
    if (lc !== undefined) e.lastConfirmedAt = lc;
    /* a connection still open when the page went away ends at its last confirmation (openAt is not restored); its
       time up to that confirmation counts, the unknown rest does not (#258 LDA-R28) */
    let dur = d;
    if (en !== undefined) e.endedAt = en;
    else if (c !== undefined) {
        e.endedAt = lc !== undefined ? lc : c;
        if (op !== undefined && e.endedAt > op) dur = (dur || 0) + (e.endedAt - op);
    }
    if (dur !== undefined) e.durationMs = dur;
    if (vi !== undefined) e.visits = Math.floor(vi);
    const st = r["stats"];
    if (st && typeof st === "object") {
        const s = st as Record<string, unknown>;
        e.stats = { lives: Math.floor(ldaNum(s["lives"]) || 0), deaths: Math.floor(ldaNum(s["deaths"]) || 0), peak: Math.round(ldaNum(s["peak"]) || 0) };
    }
    return e;
}
/* at most 10 entries plus at most 20 favourites, newest first (history[0] stays the last played server) */
function ldaHistoryCap(list: LmDeltaSessionEntry[]): LmDeltaSessionEntry[] {
    let favs = 0, others = 0;
    const out: LmDeltaSessionEntry[] = [];
    for (const e of list) {
        if (e.fav) { if (favs < LDA_FAV_MAX) { favs++; out.push(e); } }
        else if (others < LDA_HISTORY_MAX) { others++; out.push(e); }
    }
    return out;
}
function ldaHistoryLoad(raw: string | null): LmDeltaSessionEntry[] {
    if (!raw) return [];
    try {
        const parsed: unknown = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        const out: LmDeltaSessionEntry[] = [];
        for (const x of parsed.slice(0, 200)) {
            const e = ldaHistoryEntry(x);
            if (e) out.push(e);
        }
        return ldaHistoryCap(out);
    } catch (_) {
        return [];
    }
}
function ldaHistoryClose(e: LmDeltaSessionEntry, now: number): void {
    if (e.openAt === undefined) return;
    e.durationMs = (e.durationMs || 0) + Math.max(0, now - e.openAt);
    e.endedAt = now;
    e.lastConfirmedAt = now;
    delete e.openAt;
}
/* the current session moves into the history (a new server, or a rejoin of another one) */
function ldaHistoryRetire(s: LmDeltaSession, now: number): void {
    const c = s.current;
    if (!c.server) return;
    ldaHistoryClose(c, now);
    s.history.unshift({ ...c });
    s.history = ldaHistoryCap(s.history);
}
/* an observed successful connection to the current session's server. A repeated report of the same connection
   changes nothing; a new connection after the last one ended is another visit. */
function ldaHistoryConfirm(s: LmDeltaSession, key: string, now: number): boolean {
    const c = s.current;
    if (!key || !c.server || ldaServerKey(c.server) !== key || c.openAt !== undefined) return false;
    if (c.confirmedAt === undefined) { c.confirmedAt = now; c.visits = 1; }
    else if (c.endedAt !== undefined) c.visits = (c.visits || 1) + 1;
    delete c.endedAt;
    c.openAt = now;
    c.lastConfirmedAt = now;
    return true;
}
function ldaHistoryEnd(s: LmDeltaSession, key: string, now: number): boolean {
    const c = s.current;
    if (!c.server || c.openAt === undefined || ldaServerKey(c.server) !== key) return false;
    ldaHistoryClose(c, now);
    return true;
}
/* a life of the open connection; it also marks the connection as seen until now, so a page that goes away without
   closing it keeps that time (#258 LDA-R28). A life that began before a Play click moved its session into the
   history (another server) belongs to that history row (#258 LDA-R10) */
function ldaHistoryLife(s: LmDeltaSession, key: string, how: LdaHow, peak: number, start: number, now: number): boolean {
    if (!key) return false;
    let c = s.current;
    if (c.server && c.openAt !== undefined && ldaServerKey(c.server) === key) c.lastConfirmedAt = now;
    else {
        const h = s.history[0];
        if (!h || !h.server || h.openAt !== undefined || h.endedAt === undefined || h.endedAt < start || ldaServerKey(h.server) !== key) return false;
        c = h;
    }
    const st = c.stats || (c.stats = { lives: 0, deaths: 0, peak: 0 });
    st.lives++;
    if (how === "death") st.deaths++;
    st.peak = Math.max(st.peak, Math.round(peak));
    return true;
}
/* the date filter goes by the last time a session was played: its start, its last connection, or now while open
   (#258 LDA-R21) */
function ldaHistoryFilter(list: LmDeltaSessionEntry[], f: LdaHistoryFilter, now: number): LmDeltaSessionEntry[] {
    const last = (e: LmDeltaSessionEntry): number => e.openAt !== undefined ? now : Math.max(e.at !== undefined ? e.at : -1, e.lastConfirmedAt !== undefined ? e.lastConfirmedAt : -1);
    return list.filter(e => (!f.fav || !!e.fav) && (!f.mode || e.mode === f.mode) && (!f.region || e.region === f.region) &&
        (!f.days || (last(e) >= 0 && now - last(e) <= f.days * 86400000)));
}
/* the export leaves out the nick and the clan tag (the team password). An open connection is exported as it is
   now: its time so far and "active" (#258 LDA-R20); nothing stored changes */
function ldaHistoryExport(s: LmDeltaSession, now: number): string {
    const keys = ["time", "at", "fav", "note", "confirmedAt", "lastConfirmedAt", "endedAt", "durationMs", "visits", "stats"] as const;
    const rows = (s.current.server ? [s.current] : []).concat(s.history).map(e => {
        const o: Record<string, unknown> = { server: e.server, region: e.region, mode: e.mode };
        for (const k of keys) if (e[k] !== undefined) o[k] = e[k];
        if (e.openAt !== undefined) {
            o["durationMs"] = (e.durationMs || 0) + Math.max(0, now - e.openAt);
            o["active"] = true;
        }
        return o;
    });
    return JSON.stringify({ kind: "legend-delta-history", v: 1, sessions: rows }, null, 2);
}

/* ---- LDA-04 stats: local, bounded (50 lives, mass series for the last 5, 12 weeks), no server, nick or tag ---- */
function ldaStatsEmpty(): LdaStats { return { v: 1, lives: [], records: {}, weeks: {} }; }
function ldaWeekKey(t: number): string {
    const d = new Date(t);
    const day = (d.getUTCDay() + 6) % 7;
    const thursday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3));
    const year = thursday.getUTCFullYear();
    const week = 1 + Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / 604800000);
    return year + "-W" + ldaPad(week);
}
const LDA_HOWS: readonly LdaHow[] = ["death", "connection", "server", "stopped"];
function ldaLifeRow(raw: unknown): LdaLifeSummary | null {
    if (!raw || typeof raw !== "object") return null;
    const r = raw as Record<string, unknown>;
    const at = ldaNum(r["at"]), ms = ldaNum(r["ms"]), how = r["how"];
    if (at === undefined || ms === undefined || typeof how !== "string" || LDA_HOWS.indexOf(how as LdaHow) < 0) return null;
    const l: LdaLifeSummary = {
        at, ms, mode: ldaStr(r["mode"], 32), peak: ldaNum(r["peak"]) || 0, avg: ldaNum(r["avg"]) || 0, rank: Math.floor(ldaNum(r["rank"]) || 0),
        lbMs: ldaNum(r["lbMs"]) || 0, how: how as LdaHow, gaps: Math.floor(ldaNum(r["gaps"]) || 0)
    };
    if (r["partial"] === true) l.partial = true;
    const series = r["series"];
    if (Array.isArray(series)) l.series = series.slice(0, LDA_SERIES_MAX).filter((v): v is number => ldaNum(v) !== undefined);
    return l;
}
function ldaStatsLoad(raw: string | null): { stats: LdaStats; bad: boolean } {
    if (!raw) return { stats: ldaStatsEmpty(), bad: false };
    try {
        const p = JSON.parse(raw) as Record<string, unknown> | null;
        if (!p || typeof p !== "object" || p["v"] !== 1 || !Array.isArray(p["lives"])) throw new Error("stats");
        const st = ldaStatsEmpty();
        for (const x of (p["lives"] as unknown[]).slice(0, LDA_LIVES_MAX)) {
            const l = ldaLifeRow(x);
            if (l) st.lives.push(l);
        }
        const recs = p["records"] && typeof p["records"] === "object" ? p["records"] as Record<string, unknown> : {};
        for (const k of Object.keys(recs).slice(0, 32)) {
            const v = recs[k] as Record<string, unknown> | null;
            if (v && typeof v === "object") st.records[k.slice(0, 32)] = { peak: ldaNum(v["peak"]) || 0, ms: ldaNum(v["ms"]) || 0, rank: Math.floor(ldaNum(v["rank"]) || 0) };
        }
        const weeks = p["weeks"] && typeof p["weeks"] === "object" ? p["weeks"] as Record<string, unknown> : {};
        for (const k of Object.keys(weeks).filter(k => /^\d{4}-W\d{2}$/.test(k)).sort().reverse().slice(0, LDA_WEEKS_MAX)) {
            const v = weeks[k] as Record<string, unknown> | null;
            if (v && typeof v === "object") st.weeks[k] = { lives: Math.floor(ldaNum(v["lives"]) || 0), deaths: Math.floor(ldaNum(v["deaths"]) || 0), ms: ldaNum(v["ms"]) || 0, peak: ldaNum(v["peak"]) || 0 };
        }
        const cleared = ldaNum(p["cleared"]);
        if (cleared !== undefined) st.cleared = cleared;
        const rev = ldaNum(p["rev"]);
        if (rev !== undefined && Number.isSafeInteger(rev) && rev > 0) st.rev = rev;
        return { stats: st, bad: false };
    } catch (_) {
        return { stats: ldaStatsEmpty(), bad: true };
    }
}
function ldaStatsCopy(st: LdaStats): LdaStats { return ldaStatsLoad(JSON.stringify(st)).stats; }
/* "Longest life" counts only a life observed from its spawn to its confirmed death. A life joined in progress, or
   one whose observation ended without a confirmed death (connection ended, server changed, stopped), keeps its
   observed time in the history and the weekly time, but is no full life (#258 LDA-04-R04) */
function ldaFullLife(l: { partial?: boolean | undefined; how: LdaHow | "" }): boolean {
    return !l.partial && l.how === "death";
}
/* one finished life into the stats; only a confirmed death counts as a death */
function ldaStatsRecord(st: LdaStats, l: LdaLife): LdaLifeSummary {
    const how: LdaHow = l.how || "stopped";
    const ms = Math.max(0, (l.end || l.start) - l.start);
    const sum: LdaLifeSummary = { at: l.start, ms, mode: l.mode, peak: Math.round(l.peak), avg: l.n ? Math.round(l.sum / l.n) : 0, rank: l.rank, lbMs: l.lbMs, how, gaps: l.gaps };
    if (l.partial) sum.partial = true;
    if (l.series.length > 1) sum.series = l.series.slice();
    st.lives.unshift(sum);
    if (st.lives.length > LDA_LIVES_MAX) st.lives.length = LDA_LIVES_MAX;
    for (let i = LDA_SERIES_LIVES; i < st.lives.length; i++) { const x = st.lives[i]; if (x) delete x.series; }
    const key = l.mode || "?";
    const rec = st.records[key] || (st.records[key] = { peak: 0, ms: 0, rank: 0 });
    rec.peak = Math.max(rec.peak, sum.peak);
    if (ldaFullLife(sum)) rec.ms = Math.max(rec.ms, ms);
    if (l.rank > 0) rec.rank = rec.rank ? Math.min(rec.rank, l.rank) : l.rank;
    const wk = ldaWeekKey(l.start);
    const w = st.weeks[wk] || (st.weeks[wk] = { lives: 0, deaths: 0, ms: 0, peak: 0 });
    w.lives++;
    if (how === "death") w.deaths++;
    w.ms += ms;
    w.peak = Math.max(w.peak, sum.peak);
    const keep = Object.keys(st.weeks).sort().reverse().slice(0, LDA_WEEKS_MAX);
    for (const k of Object.keys(st.weeks)) if (keep.indexOf(k) < 0) delete st.weeks[k];
    return sum;
}
function ldaSessionEmpty(): LdaSessionAgg { return { lives: 0, deaths: 0, peak: 0, longest: 0, rank: 0, lb: 0, avgSum: 0, avgN: 0 }; }
function ldaSessionAdd(a: LdaSessionAgg, l: LdaLifeSummary): void {
    a.lives++;
    if (l.how === "death") a.deaths++;
    a.peak = Math.max(a.peak, l.peak);
    if (ldaFullLife(l)) a.longest = Math.max(a.longest, l.ms);
    if (l.rank > 0) a.rank = a.rank ? Math.min(a.rank, l.rank) : l.rank;
    a.lb += l.lbMs;
    if (l.avg > 0) { a.avgSum += l.avg; a.avgN++; }
}
/* a mass of 0 was never observed (only samples with mass count): it shows as unknown (#258 LDA-R17) */
function ldaMassOr(v: number): string { return v > 0 ? ldaMass(v) : "-"; }
function ldaSessionText(a: LdaSessionAgg): string {
    if (!a.lives) return "";
    return [LDA_T.lives + " " + a.lives, LDA_T.deaths + " " + a.deaths, LDA_T.peak + " " + ldaMassOr(a.peak),
        LDA_T.avg + " " + (a.avgN ? ldaMass(a.avgSum / a.avgN) : "-"), LDA_T.longest + " " + ldaDur(a.longest),
        LDA_T.rank + " " + (a.rank || "-"), LDA_T.lb + " " + ldaDur(a.lb)].join(" · ");
}

/* ---- the shared local observation adapter (LDA-01/04/05, LDA-02 practice) ---- */
/* recording: the device's recording generation, -1 while recording is off; clearRev: the stored stats' clear revision */
function ldaObserver(env: LdaEnv, hooks: LdaObserverHooks, recording: () => number, clearRev: () => { rev: number; local: boolean }): LdaObserver {
    let app: LmDeltaApp | undefined;
    let ok = false;
    let life: LdaLife | null = null;
    let sampler: unknown = null, settle: unknown = null;
    let pendingKey: string | null = null;
    let key = "", mode = "";
    /* the server export the listeners were added on (Delta keeps one per app; a replaced one is re-attached) */
    let srv: LmDeltaApp["server"] = undefined;
    const subs: Array<[LdaEventSource, string, LdaFn]> = [];
    /* a callback acts only for the app and server export it was added on: a late call from a replaced one is ignored */
    function sub(owner: LmDeltaApp, src: LdaEventSource, ev: string, fn: LdaFn): void {
        if (typeof src.on !== "function") throw new Error("no events");
        const at = owner.server;
        const scoped: LdaFn = (...args: unknown[]) => { if (app === owner && srv === at) fn(...args); };
        src.on(ev, scoped);
        subs.push([src, ev, scoped]);
    }
    function detach(): void {
        for (const [src, ev, fn] of subs.splice(0)) {
            try { if (typeof src.removeListener === "function") src.removeListener(ev, fn); } catch (_) { }
        }
        app = undefined;
        srv = undefined;
        ok = false;
    }
    function stopSampler(): void {
        if (sampler !== null) { env.clearInterval(sampler); sampler = null; }
    }
    function liveUnit(): LmDeltaUnit | undefined {
        const u = app && app.unitManager ? app.unitManager.activeUnit : undefined;
        return u && u.cells && u.cells.length > 0 ? u : undefined;
    }
    function currentKey(): string {
        const s = app ? app.server : undefined;
        return s && s.connected === true ? ldaServerKey(s.ws) : "";
    }
    function finish(how: LdaHow): void {
        const l = life;
        if (!l) return;
        if (settle !== null) { env.clearTimeout(settle); settle = null; }
        pendingKey = null;
        stopSampler();
        if (!l.end) l.end = env.now();
        l.how = how;
        lbAt = 0;
        life = null;
        hooks.life(l);
    }
    /* a death is confirmed only when the same server is still connected after the settle window: Delta's
       death event also fires when a lost connection clears the world */
    function resolveDeath(): void {
        if (!life || pendingKey === null) return;
        const s = app ? app.server : undefined;
        finish(pendingKey && pendingKey === key && !!s && s.connected === true ? "death" : "connection");
    }
    /* the previous sample that saw the own rank on the visible leaderboard: its time, tab and mode (#258 LDA-04-R05) */
    let lbAt = 0, lbUnit: LmDeltaUnit | null = null, lbMode = "";
    function sample(): void {
        const l = life;
        if (!l || l.end) { stopSampler(); return; }
        /* recording off in any tab stops this life's recording; a generation moved meanwhile (off and on again, or a
           clear) leaves it unstored even when recording is on again (#258 LDA-R32) */
        const g = recording();
        if (g < 0) { l.keep = false; stopSampler(); return; }
        if (g !== l.gen) l.keep = false;
        const u = liveUnit();
        const mass = u && typeof u.mass === "number" && isFinite(u.mass) && u.mass > 0 ? u.mass : 0;
        /* no mass observed: the leaderboard time does not run through this sample */
        if (!mass || !u) { lbAt = 0; return; }
        const now = env.now();
        const dt = l.last ? now - l.last : 0;
        /* a throttled background tab or a clock that went back: the time between is not credited */
        const gap = dt > LDA_STALE_MS || dt < 0;
        if (gap) l.gaps++;
        l.last = now;
        l.peak = Math.max(l.peak, mass);
        l.sum += mass;
        l.n++;
        const r = env.rank();
        if (r > 0) {
            l.rank = l.rank ? Math.min(l.rank, r) : r;
            /* time on the leaderboard is estimated from samples: an interval counts only when the samples on both
               of its ends saw the own row, of the same tab and mode, with no gap between them */
            const lbDt = now - lbAt;
            if (lbAt && !gap && lbDt > 0 && lbDt <= LDA_STALE_MS && lbUnit === u && lbMode === mode) l.lbMs += lbDt;
            lbAt = now; lbUnit = u; lbMode = mode;
        } else lbAt = 0;
        if ((l.n - 1) % l.stride === 0) {
            l.series.push(Math.round(mass));
            if (l.series.length > LDA_SERIES_MAX) { l.series = l.series.filter((_v, i) => i % 2 === 0); l.stride *= 2; }
        }
        hooks.sampled();
    }
    function begin(partial: boolean): void {
        if (life && !life.end) return;
        if (life) resolveDeath();
        if (life) finish("connection");
        const gen = recording(), keep = gen >= 0, cr = keep ? clearRev() : { rev: 0, local: false };
        lbAt = 0;
        life = { start: env.now(), end: 0, how: "", mode: mode || env.mode(), key, peak: 0, sum: 0, n: 0, rank: 0, lbMs: 0, series: [], stride: 1, gaps: 0, last: 0, partial, keep, gen, rev: cr.rev, local: cr.local };
        if (keep) {
            sampler = env.setInterval(sample, LDA_SAMPLE_MS);
            sample();
        }
        hooks.began();
    }
    function onSpawn(): void { begin(false); }
    function onDeath(): void {
        if (!life || life.end) return;
        stopSampler();
        life.end = env.now();
        pendingKey = key;
        settle = env.setTimeout(() => { settle = null; resolveDeath(); }, LDA_DEATH_SETTLE_MS);
    }
    function onConnection(): void {
        const k = currentKey();
        if (k === key) return;
        const old = key;
        key = k;
        if (life) finish(life.end || !k ? "connection" : "server");
        if (old) hooks.ended(old);
        if (k) hooks.connected(k);
    }
    function onMode(v: unknown): void {
        const m = env.modeOf(v);
        if (m) mode = m;
    }
    /* the connection as the current app reports it; without one it ends */
    function endConnection(): void {
        const old = key;
        key = "";
        if (old) hooks.ended(old);
    }
    function attach(): boolean {
        const a = env.app();
        if (a && a === app && a.server === srv) return ok;
        /* the app (or its server export) was removed or replaced: the observation of the old one ends here (a life
           as "stopped", never a death; its pending death check and sampler with it) and its mode is not carried over */
        if (life) finish("stopped");
        mode = "";
        detach();
        if (!a || typeof a.on !== "function" || !a.server || typeof a.server.on !== "function") { endConnection(); return false; }
        app = a;
        srv = a.server;
        try {
            sub(a, a, "spawn", onSpawn);
            sub(a, a, "death", onDeath);
            sub(a, a.server, "connected", onConnection);
            sub(a, a.server, "ws", onConnection);
            sub(a, a.server, "gameMode", onMode);
        } catch (_) {
            detach();
            endConnection();
            return false;
        }
        ok = true;
        /* the same server through the new app keeps its connection (no new visit); another one ends it */
        onConnection();
        if (liveUnit()) begin(true);
        return true;
    }
    return {
        attach,
        available: () => ok,
        life: () => life,
        connection: () => key,
        /* recording switched off or the stats cleared: the current life is not stored, and without recording its
           sampler stops; switching recording on waits for the next life */
        withhold(): void {
            if (life) life.keep = false;
            if (recording() < 0) stopSampler();
        },
        stop(): void {
            if (life) finish("stopped");
            endConnection();
            mode = "";
            detach();
        }
    };
}

/* ---- LDA-02 challenges: an adapter descriptor in the trophy SDK's shape (sdk/spec/adapter.md). Delta's public
   interface proves none of the evidence the days need, so it offers nothing and names why: every day
   negotiates as unavailable and nothing can be awarded. ---- */
const LDA_TROPHY_GAPS: ReadonlyArray<readonly [string, string]> = [
    ["lifecycle", "Delta's death event also fires when the connection drops: spawns and deaths with their cause are not proven"],
    ["world.mass", "Delta's public API gives the active tab's mass at a moment, not the mass of every committed world update"],
    ["world.cells", "Delta's public API gives own cell positions only, not the committed world"],
    ["world.interval", "no committed world update interval is exported"],
    ["ownership", "cell ownership is not exported"],
    ["consumption.own", "eats are not exported"],
    ["combat.eats", "eats are not exported"],
    ["combat.accounting", "eats are not exported"],
    ["rank.fresh", "the own rank is read from the visible leaderboard only, without its update time"],
    ["rank.listed", "the own rank is read from the visible leaderboard only, without its update time"],
    ["source.agario.live", "the add-on cannot prove the source of the world updates Delta applies"],
    ["observe.source", "the add-on cannot prove the source of the world updates Delta applies"],
    ["observe.units", "Delta exports only the active tab"],
    ["observe.own-cells", "own cells are not exported per committed update"],
    ["observe.cell-deltas", "cell updates are not exported"],
    ["observe.party", "party membership is not exported"]
];
function ldaTrophyDescriptor(): LmDeltaTrophyDescriptor {
    return {
        adapterId: "legend-delta-addon", adapterVersion: LDA_VERSION, contractMajor: 1, supportedMinor: 13,
        capabilities: [], unavailable: LDA_TROPHY_GAPS.map(([id, reason]) => ({ id, reason }))
    };
}
/* without the SDK on the page: exact for a descriptor that offers nothing (the SDK's negotiate gives the same,
   developers/tests/public-url-contract.js compares them for every published day) */
function ldaNegotiate(required: string[], d: LmDeltaTrophyDescriptor, sdk: LmDeltaTrophyNegotiate | null, mode: string): LdaGap[] {
    if (sdk) {
        try {
            const r = sdk(required.map(id => ({ id, minimumRevision: 1 })), d, mode);
            return r.missing.map(g => ({ id: g.id, reason: g.reason, detail: g.detail }));
        } catch (_) { }
    }
    const declared = new Map<string, string>();
    for (const u of d.unavailable) declared.set(u.id, u.reason);
    const offered = new Set(d.capabilities.map(c => c.id));
    return required.filter(id => !offered.has(id)).map(id => {
        const why = declared.get(id);
        return why !== undefined ? { id, reason: "declared", detail: why } : { id, reason: "missing", detail: "not offered" };
    });
}
function ldaChallengeText(v: unknown, max: number): string { return typeof v === "string" && v.trim() && v.length <= max ? v : ""; }
/* today's entry of manifest.json (monthly: day N of every month is category 01-N, UTC); null: none today */
function ldaReadManifest(m: unknown, now: number): { date: string; revision: number; summary: string } | null {
    const r = m && typeof m === "object" && !Array.isArray(m) ? m as Record<string, unknown> : null;
    if (!r || r["schemaVersion"] !== 1 || (r["cadence"] !== undefined && r["cadence"] !== "monthly") || !Array.isArray(r["days"])) throw new Error("Invalid challenge calendar");
    const t = new Date(now);
    const date = r["cadence"] === "monthly" ? "01-" + ldaPad(t.getUTCDate()) : ldaPad(t.getUTCMonth() + 1) + "-" + ldaPad(t.getUTCDate());
    for (const raw of r["days"] as unknown[]) {
        const d = raw && typeof raw === "object" ? raw as Record<string, unknown> : null;
        if (!d || d["date"] !== date) continue;
        const rev = d["revision"];
        if (typeof rev !== "number" || !Number.isInteger(rev) || rev < 1 || rev > 999999) throw new Error("Invalid challenge revision");
        const s = ldaChallengeText(d["summary"], 600);
        return { date, revision: rev, summary: /[\u0000-\u001f\u007f]/.test(s) ? "" : s };
    }
    return null;
}
function ldaReadDay(raw: unknown, date: string, revision: number, summary: string): LdaDay {
    const d = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
    const trials = d ? d["trials"] : null, caps = d ? d["capabilities"] : null;
    if (!d || d["date"] !== date || d["revision"] !== revision || !Array.isArray(trials) || trials.length !== 5 || !Array.isArray(caps) || caps.length > 32) throw new Error("Invalid daily package");
    const title = ldaChallengeText(d["title"], 100), introduction = ldaChallengeText(d["introduction"], 4000);
    const capabilities = (caps as unknown[]).map(v => ldaChallengeText(v, 64));
    if (!title || !introduction || capabilities.some(c => !/^[a-z][a-z0-9.-]*$/.test(c))) throw new Error("Invalid daily package");
    const list = (trials as unknown[]).map((t, i): LdaTrial => {
        const x = t && typeof t === "object" ? t as Record<string, unknown> : {};
        const tt = ldaChallengeText(x["title"], 100), ins = ldaChallengeText(x["instructions"], 2000);
        if (x["slot"] !== i + 1 || x["trophies"] !== i + 1 || !tt || !ins) throw new Error("Invalid trial");
        return { slot: i + 1, title: tt, instructions: ins, trophies: i + 1 };
    });
    return { date, revision, title, introduction, summary, capabilities, trials: list };
}

/* ---- LDA-06 video skins: applied only through Delta's own skin field; Delta keeps deciding ---- */
function ldaVideoCheck(url: string): LdaVideoProblem {
    const u = String(url || "").trim();
    if (!u) return "empty";
    let p: URL;
    try { p = new URL(u); } catch (_) { return "invalid"; }
    if (p.protocol !== "https:") return "https";
    if (p.username || p.password) return "invalid";
    /* Delta plays a video skin only when the address itself ends in .mp4 or .webm (Texture.ts) */
    if (!/\.(mp4|webm)$/i.test(u)) return "format";
    if (u.length > LDA_SKIN_FIELD_MAX) return "length";
    return "";
}
function ldaVideoLoad(raw: string | null): LdaVideoLib {
    const lib: LdaVideoLib = { v: 1, fav: [], recent: [] };
    try {
        const p = raw ? JSON.parse(raw) as Record<string, unknown> | null : null;
        if (p && typeof p === "object") {
            for (const k of ["fav", "recent"] as const) {
                const a = p[k];
                if (Array.isArray(a)) for (const u of a) if (typeof u === "string" && !ldaVideoCheck(u) && lib[k].indexOf(u) < 0) lib[k].push(u);
            }
        }
    } catch (_) { }
    lib.fav = lib.fav.slice(0, LDA_VIDEO_FAV_MAX);
    lib.recent = lib.recent.slice(0, LDA_VIDEO_RECENT_MAX);
    return lib;
}
function ldaVideoRemember(lib: LdaVideoLib, url: string): void {
    lib.recent = [url].concat(lib.recent.filter(u => u !== url)).slice(0, LDA_VIDEO_RECENT_MAX);
}
/* as if typed into Delta's skin field; Delta marks a URL it does not accept input-wrong, then the old one is put back */
function ldaApplySkin(env: LdaEnv, which: "skinA" | "skinB", url: string): "applied" | "rejected" | "missing" {
    const el = env.skinInput(which);
    if (!el) return "missing";
    const prev = el.value;
    env.setInput(el, url);
    if (el.classList && el.classList.contains("input-wrong")) {
        env.setInput(el, prev);
        return "rejected";
    }
    return "applied";
}

/* ---- LDA-03 voice: the standalone page (the #246 core's own Delta adapter), room = server token, no tag ---- */
function ldaVoiceLink(key: string): string {
    const k = String(key || "").trim().slice(0, 120);
    if (!k) return LDA_VOICE_URL;
    const b64 = btoa(unescape(encodeURIComponent(JSON.stringify({ s: k })))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    return LDA_VOICE_URL + "#join=" + b64;
}

/* ---- LDA-01 the toolbar entry and its panel ---- */
function ldaCreateCompanion(env: LdaEnv): LdaCompanion {
    const doc = env.doc;
    const ID = { root: "lm-cmp-root", win: "lm-cmp-win", body: "lm-cmp-body", tabs: "lm-cmp-tabs", btn: "lm-cmp-btn", style: "lm-cmp-style" };
    const TABS: LdaTab[] = ["team", "voice", "history", "challenges", "skins", "cloud", "stats"];
    const store = env.store();
    /* undefined: the read failed, which is not an absent value (#258 LDA-R41/R42) */
    const readOk = (k: string): string | null | undefined => { try { return store ? store.getItem(k) : null; } catch (_) { return undefined; } };
    const read = (k: string): string | null => readOk(k) ?? null;
    const write = (k: string, v: string): boolean => { try { if (!store) return false; store.setItem(k, v); return true; } catch (_) { return false; } };
    let tab: LdaTab = "team";
    let isOpen = false;
    const loaded = ldaStatsLoad(read(LDA_STATS_KEY));
    /* stats: what this tab shows (the stored stats with its unsaved lives); durable: the stored stats as last read or
       written (#258 LDA-R33/R34) */
    let stats = loaded.stats, durable = ldaStatsCopy(loaded.stats);
    let statsBad = loaded.bad, statsSaveFailed = false, historySaveFailed = false, videoSaveFailed = false;
    /* this tab's recording state and clear when they could not be saved: they hold here (#258 LDA-R08) until another
       tab stores a choice; base: the stored generation when the user made the change (#258 LDA-R38). clearUnsaved: the
       clear revision this tab's clear gives the stats */
    let recUnsaved: { g: number; off: boolean; base: number | null } | null = null, clearUnsaved: number | null = null;
    /* clearBlind: this tab's clear was made while the stats could not be read, so its revision is chosen again at the
       first read (#258 LDA-R41); lostClear: this tab's clear that another tab's stored clear replaced (#258 LDA-R43);
       statsRead: the last read of the stats: read, not valid, or failed */
    let clearBlind = false, lostClear = -1, statsRead: "ok" | "bad" | "fail" = "ok";
    /* the finished lives this tab could not save yet (bounded): each retry adds them to the stats stored then, and a
       later clear in any tab drops those begun before it (#258 LDA-R34) */
    let pending: LdaLife[] = [];
    let session = ldaSessionEmpty();
    const video = ldaVideoLoad(read(LDA_VIDEO_KEY));
    const videoFailed = new Set<string>();
    let preview: HTMLVideoElement | null = null, previewUrl = "", videoNote = "";
    let previewError: (() => void) | null = null;
    let target: "skinA" | "skinB" = "skinA";
    const filter: LdaHistoryFilter = { mode: "", region: "", days: 0, fav: false };
    const chal: { state: "idle" | "loading" | "ready" | "none" | "error"; day: LdaDay | null; utcDay: number; gen: number } = { state: "idle", day: null, utcDay: -1, gen: 0 };
    const openChart = new Set<number>();
    /* the open Challenges view's line of the life in progress, and its wake-up at the next UTC midnight */
    let practiceEl: HTMLElement | null = null;
    let dayTimer: unknown = null;

    /* the recording state as the device has it: the switch and its generation in one stored value, so a write stores
       both or neither (#258 LDA-R07/R32/R35). An older version's values (a bare generation, the switch in its own
       key) are read when there is no such value. null: not known (a read failed, or a value this add-on never writes):
       nothing is recorded then and nothing is written over the stored choice (#258 LDA-R42) */
    function recStored(): { g: number; off: boolean } | null {
        const raw = readOk(LDA_STATS_GEN_KEY);
        if (raw === undefined) return null;
        if (raw && raw.charAt(0) === "{") {
            try {
                const p = JSON.parse(raw) as { g?: unknown; off?: unknown } | null;
                if (p && typeof p.g === "number" && Number.isSafeInteger(p.g) && p.g >= 0 && typeof p.off === "boolean") return { g: p.g, off: p.off };
            } catch (_) { /* not valid */ }
            return null;
        }
        const v = raw === null ? 0 : Number(raw), o = readOk(LDA_STATS_OFF_KEY);
        if (!Number.isSafeInteger(v) || v < 0 || o === undefined || (o !== null && o !== "0" && o !== "1")) return null;
        return { g: v, off: o === "1" };
    }
    /* the stored state as it is now (null: not known). An unsaved change of this tab holds only while the stored
       generation is still the one it was made on: a stored generation that moved is another tab's choice, made after
       it, and that choice wins; the unsaved change is dropped, never written over it later (#258 LDA-R38). A change
       made while the stored state was not known has no base: once it is known, recording off is applied on top of it
       (off is always safe), recording on is not (the stored choice stands) (#258 LDA-R42) */
    function rec(): { g: number; off: boolean } | null {
        const d = recStored();
        if (!d) return null;
        if (recUnsaved && recUnsaved.base === null) recUnsaved = recUnsaved.off && !d.off ? { g: d.g + 1, off: true, base: d.g } : null;
        if (recUnsaved && d.g !== recUnsaved.base) recUnsaved = null;
        return recUnsaved || d;
    }
    function off(): boolean { const r = rec(); return !r || r.off; }
    function gen(): number { const r = rec(); return r ? r.g : -1; }
    function recWrite(r: { g: number; off: boolean }): boolean {
        if (!write(LDA_STATS_GEN_KEY, JSON.stringify({ g: r.g, off: r.off }))) return false;
        /* for an older version of this add-on in another tab (it reads the switch here; best effort) */
        write(LDA_STATS_OFF_KEY, r.off ? "1" : "0");
        return true;
    }
    /* a switch change or a clear (the user's): the next generation, never below the stored one (another tab's newer
       change is not rolled back). Not stored: it holds in this tab only, is shown as not saved and is written again at
       the next life's end or save (recRetry). True when stored */
    function setRec(isOff: boolean): boolean {
        const s = recStored();
        if (!s) { recUnsaved = { g: 0, off: isOff, base: null }; return false; }
        const d = rec() || s, base = s.g;
        const next = { g: Math.max(base, d.g) + 1, off: isOff, base };
        recUnsaved = recWrite(next) ? null : next;
        return recUnsaved === null;
    }
    /* the retry of an unsaved change, as it was made (its generation): a background save, so only while no other tab
       stored a choice since (rec) and the stored state is known, never as a new press (#258 LDA-R38/R39/R42) */
    function recRetry(): void {
        const known = rec(), r = recUnsaved;
        if (known && r && recWrite(r)) recUnsaved = null;
    }
    /* the clear revision a life begins under: the stored one, or this tab's clear not stored yet (local) */
    function clearRev(): { rev: number; local: boolean } {
        const s = statsNow();
        reconcile(s);
        const r = (s || durable).rev || 0;
        return clearUnsaved !== null && r < clearUnsaved ? { rev: clearUnsaved, local: true } : { rev: r, local: false };
    }
    /* the stored stats (now: null when not read) have had as many clears as this tab's clear not stored yet: another
       tab's clear. One made while the stats could not be read takes the next revision at this first read, with the
       lives begun under it; otherwise that clear replaces it (#258 LDA-R41/R43) */
    function reconcile(now: LdaStats | null): void {
        const rv = (now || durable).rev || 0;
        if (clearUnsaved !== null && rv >= clearUnsaved) {
            if (now && clearBlind) {
                const nu = rv + 1, old = clearUnsaved, live = observer.life();
                for (const l of pending) if (l.local && l.rev === old) l.rev = nu;
                if (live && live.local && live.rev === old) live.rev = nu;
                clearUnsaved = nu;
            } else { lostClear = clearUnsaved; clearUnsaved = null; }
        }
        if (now) clearBlind = false;
    }
    /* the stats as stored now: another tab may have added lives or cleared them since this one read them; a life is
       added to that, never to an old copy (#258 LDA-R06/R07). null: they could not be read or are not valid; the last
       stored copy (durable) is then only shown, never written back (#258 LDA-R41) */
    function statsNow(): LdaStats | null {
        const raw = readOk(LDA_STATS_KEY);
        if (raw === undefined) { statsRead = "fail"; return null; }
        const s = ldaStatsLoad(raw);
        if (s.bad) { statsRead = "bad"; statsBad = true; return null; }
        statsRead = "ok";
        statsBad = false;
        durable = ldaStatsCopy(s.stats);
        return s.stats;
    }
    /* a life that still counts under clear revision rv: not begun before a clear of any tab (by the revision, not the
       clock, #258 LDA-R36), nor under this tab's clear that another tab's clear replaced (#258 LDA-R43) */
    function counts(l: LdaLife, rv: number): boolean { return l.rev >= rv && !(l.local && l.rev === lostClear); }
    /* the stats as stored now, with this tab's unsaved clear and lives on top; with save they are written (a life's end
       and a clear; the Stats view and its export only read, so an unsaved state stays shown until a write succeeds).
       What another tab cleared stays cleared: an unsaved life begun before that clear is dropped (#258 LDA-R33/R34) */
    function statsSync(save: boolean): void {
        const now = statsNow();
        let cur = now || ldaStatsCopy(durable);
        reconcile(now);
        if (clearUnsaved !== null) {
            cur = ldaStatsEmpty();
            cur.rev = clearUnsaved;
            cur.cleared = env.now();
        }
        const rv = cur.rev || 0;
        if (rv !== (stats.rev || 0)) { session = ldaSessionEmpty(); openChart.clear(); }
        pending = pending.filter(l => counts(l, rv));
        const dirty = pending.length > 0 || clearUnsaved !== null;
        for (const l of pending) ldaStatsRecord(cur, l);
        stats = cur;
        if (!save) return;
        /* a recording change that could not be stored is written again (#258 LDA-R35) */
        recRetry();
        if (!dirty) return;
        /* never written over stats that could not be read or are not valid: held until a read succeeds; only a clear
           replaces stats that are not valid (#258 LDA-R41) */
        if (!now && !(statsRead === "bad" && clearUnsaved !== null)) { statsSaveFailed = true; return; }
        /* the stats document's own failure, apart from the recording state's (#258 LDA-R40) */
        const ok = write(LDA_STATS_KEY, JSON.stringify(cur));
        statsSaveFailed = !ok;
        if (ok) { pending = []; clearUnsaved = null; durable = ldaStatsCopy(cur); statsBad = false; }
    }
    /* one warning for everything this tab holds unsaved: the recording state (also one that cannot be read), or lives
       and a clear whose write failed; each goes only when its own write succeeds (#258 LDA-R40/R42) */
    function unsaved(): boolean { const known = rec(); return !known || recUnsaved !== null || (statsSaveFailed && (pending.length > 0 || clearUnsaved !== null)); }
    function saveSession(): void { historySaveFailed = !env.saveSession(); }

    const observer = ldaObserver(env, {
        life(l: LdaLife): void {
            /* only a life recorded from its start to its end, under the generation it began with (an unsaved change of
               this tab counts only while no other tab stored a choice since, #258 LDA-R38); the history keeps counting
               lives and deaths */
            const kept = l.keep && !off() && l.gen === gen();
            if (kept) {
                pending.push(l);
                if (pending.length > LDA_LIVES_MAX) pending.splice(0, pending.length - LDA_LIVES_MAX);
            }
            /* every life's end writes again what this tab holds unsaved: a recording change (also one that turned
               recording off, when no life is stored) and lives or a clear (#258 LDA-R39/R40) */
            statsSync(true);
            /* a life begun before the stats were cleared (in this tab or another) is not stored */
            if (kept && counts(l, stats.rev || 0)) ldaSessionAdd(session, ldaStatsRecord(ldaStatsEmpty(), l));
            if (ldaHistoryLife(env.session(), l.key, l.how || "stopped", l.keep ? l.peak : 0, l.start, env.now())) saveSession();
            refresh(["stats", "challenges", "history"]);
        },
        connected(key: string): void {
            session = ldaSessionEmpty();
            if (ldaHistoryConfirm(env.session(), key, env.now())) saveSession();
            refresh(["history", "voice", "stats"]);
        },
        ended(key: string): void {
            if (ldaHistoryEnd(env.session(), key, env.now())) saveSession();
            refresh(["history", "voice"]);
        },
        began(): void { refresh(["challenges"]); },
        sampled(): void {
            const l = observer.life();
            if (practiceEl && l && !l.end) practiceEl.textContent = practiceText(l);
        }
    }, () => off() ? -1 : gen(), clearRev);

    function byId(id: string): HTMLElement | null { return doc.getElementById(id); }
    function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
        const e = doc.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined) e.textContent = text;
        return e;
    }
    function add<T extends Node>(parent: Node, child: T): T { parent.appendChild(child); return child; }
    function btn(parent: Node, text: string, onClick: () => void, cls = "lm-cmp-b"): HTMLButtonElement {
        const b = add(parent, el("button", cls, text));
        b.type = "button";
        b.addEventListener("click", (e: Event) => { e.preventDefault(); e.stopPropagation(); onClick(); });
        return b;
    }
    function clear(node: Node): void { while (node.firstChild) node.removeChild(node.firstChild); }
    function refresh(tabs: LdaTab[]): void { if (isOpen && tabs.indexOf(tab) >= 0) render(); }
    function saveVideo(): void { videoSaveFailed = !write(LDA_VIDEO_KEY, JSON.stringify(video)); }
    function stopDayTimer(): void {
        if (dayTimer !== null) { env.clearTimeout(dayTimer); dayTimer = null; }
    }

    function ensureLauncher(): boolean {
        if (byId(ID.btn)) return true;
        const anchor = byId("lm-private-btn") || byId("lm-rejoin-btn");
        const parent = anchor ? anchor.parentNode : null;
        if (!anchor || !parent) return false;
        const b = el("button", anchor.className || "btn", "LM");
        b.id = ID.btn;
        b.type = "button";
        b.title = LDA_T.launcher;
        b.setAttribute("aria-label", LDA_T.launcher);
        b.setAttribute("aria-haspopup", "dialog");
        b.style.cssText = "flex:0 0 36px;min-width:35px;padding:0;box-sizing:border-box;cursor:pointer;pointer-events:auto;color:#01d9cc;font-weight:bold;";
        b.addEventListener("click", (e: Event) => { e.preventDefault(); e.stopPropagation(); if (isOpen) close(); else open(); });
        parent.insertBefore(b, anchor.nextSibling);
        return true;
    }
    function ensureWindow(): HTMLElement | null {
        const have = byId(ID.win);
        if (have) return have;
        if (!doc.body) return null;
        if (!byId(ID.style) && doc.head) {
            const s = el("style");
            s.id = ID.style;
            s.textContent = LDA_CSS;
            doc.head.appendChild(s);
        }
        const root = el("div");
        root.id = ID.root;
        const w = add(root, el("div", "lm-cmp-win"));
        w.id = ID.win;
        w.setAttribute("role", "dialog");
        w.setAttribute("aria-label", LDA_T.launcher);
        w.style.display = "none";
        const bar = add(w, el("div", "lm-cmp-bar"));
        add(bar, el("span", "", LDA_T.launcher + " " + LDA_VERSION));
        const x = btn(bar, "×", close, "lm-cmp-x");
        x.title = LDA_T.close;
        x.setAttribute("aria-label", LDA_T.close);
        const tabs = add(w, el("div", "lm-cmp-tabs"));
        tabs.id = ID.tabs;
        tabs.setAttribute("role", "tablist");
        for (const t of TABS) {
            const b = btn(tabs, LDA_T.tabs[t], () => show(t), "lm-cmp-tab");
            b.id = "lm-cmp-tab-" + t;
            b.setAttribute("role", "tab");
            b.setAttribute("aria-selected", "false");
        }
        tabs.addEventListener("keydown", (e: Event) => {
            const k = (e as KeyboardEvent).key;
            if (k !== "ArrowLeft" && k !== "ArrowRight") return;
            e.preventDefault();
            const next = TABS[(TABS.indexOf(tab) + (k === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length];
            if (!next) return;
            show(next);
            const b = byId("lm-cmp-tab-" + next);
            if (b) b.focus();
        });
        const body = add(w, el("div", "lm-cmp-body"));
        body.id = ID.body;
        body.setAttribute("role", "tabpanel");
        doc.body.appendChild(root);
        return w;
    }
    function onKey(e: Event): void {
        if ((e as KeyboardEvent).key !== "Escape") return;
        e.stopPropagation();
        close();
    }
    function onDown(e: Event): void {
        const t = e.target as Node | null;
        const w = byId(ID.win), b = byId(ID.btn);
        if (t && ((w && w.contains(t)) || (b && b.contains(t)))) return;
        close();
    }
    /* another tab changed the stats or the recording switch (a clear, a life, on/off): the open Stats view shows it at
       once; listened to only while the window is open (#258 LDA-R37) */
    function onStorage(e: Event): void {
        const k = (e as StorageEvent).key;
        if (k === null || k === LDA_STATS_KEY || k === LDA_STATS_GEN_KEY || k === LDA_STATS_OFF_KEY) refresh(["stats"]);
    }
    function reset(): void {
        doc.removeEventListener("keydown", onKey, true);
        doc.removeEventListener("pointerdown", onDown, true);
        if (doc.defaultView) doc.defaultView.removeEventListener("storage", onStorage);
        isOpen = false;
        releasePreview();
        stopDayTimer();
        practiceEl = null;
    }
    function open(t?: LdaTab): void {
        if (isOpen && !byId(ID.win)) reset();
        const w = ensureWindow();
        if (!w) return;
        w.style.display = "block";
        if (!isOpen) {
            isOpen = true;
            doc.addEventListener("keydown", onKey, true);
            doc.addEventListener("pointerdown", onDown, true);
            if (doc.defaultView) doc.defaultView.addEventListener("storage", onStorage);
        }
        show(t || tab);
        const b = byId("lm-cmp-tab-" + tab);
        if (b) b.focus();
    }
    function close(): void {
        if (!isOpen) return;
        reset();
        const w = byId(ID.win);
        if (w) w.style.display = "none";
        const b = byId(ID.btn);
        if (b) b.focus();
    }
    function show(t: LdaTab): void {
        tab = t;
        for (const x of TABS) {
            const b = byId("lm-cmp-tab-" + x);
            if (b) b.setAttribute("aria-selected", x === t ? "true" : "false");
        }
        render();
    }
    function render(): void {
        const body = byId(ID.body);
        if (!body) return;
        if (tab !== "skins") releasePreview();
        if (tab !== "challenges") stopDayTimer();
        practiceEl = null;
        clear(body);
        if (tab === "team") renderTeam(body);
        else if (tab === "voice") renderVoice(body);
        else if (tab === "history") renderHistory(body);
        else if (tab === "challenges") renderChallenges(body);
        else if (tab === "skins") renderSkins(body);
        else if (tab === "cloud") renderCloud(body);
        else renderStats(body);
    }

    function renderTeam(body: HTMLElement): void {
        add(body, el("p", "lm-cmp-p", LDA_T.teamIntro));
        btn(body, LDA_T.teamSearch, () => { close(); env.search(); });
        add(body, el("p", "lm-cmp-hint", LDA_T.teamHint));
    }
    function renderVoice(body: HTMLElement): void {
        add(body, el("p", "lm-cmp-p", LDA_T.voiceIntro));
        const room = (): string => observer.connection() || ldaServerKey(env.token());
        add(body, el("p", "lm-cmp-hint", room() ? LDA_T.voiceRoom : LDA_T.voiceNoRoom));
        /* the room as it is at the press, not when the tab was drawn (#258 LDA-R29) */
        btn(body, LDA_T.voiceOpen, () => env.open(ldaVoiceLink(room())));
        add(body, el("p", "lm-cmp-hint", LDA_T.voiceWhy));
    }
    function renderHistory(body: HTMLElement): void {
        const s = env.session();
        const all = (s.current.server ? [s.current] : []).concat(s.history);
        const bar = add(body, el("div", "lm-cmp-row"));
        const select = (label: string, opts: Array<[string, string]>, val: string, set: (v: string) => void): void => {
            const se = add(bar, el("select", "lm-cmp-in"));
            se.setAttribute("aria-label", label);
            for (const [v, t] of opts) {
                const o = add(se, el("option", "", t));
                o.value = v;
                if (v === val) o.selected = true;
            }
            se.addEventListener("change", () => { set(se.value); render(); });
        };
        const uniq = (k: "mode" | "region"): Array<[string, string]> =>
            Array.from(new Set(all.map(e => e[k]).filter(Boolean))).sort().map(v => [v, v] as [string, string]);
        const modes = uniq("mode"), regions = uniq("region");
        /* a mode or region no session has any more (removed, cleared) is no filter: the select shows what applies (#258 LDA-R27) */
        if (filter.mode && !modes.some(([v]) => v === filter.mode)) filter.mode = "";
        if (filter.region && !regions.some(([v]) => v === filter.region)) filter.region = "";
        select(LDA_T.allModes, [["", LDA_T.allModes] as [string, string]].concat(modes), filter.mode, v => { filter.mode = v; });
        select(LDA_T.allRegions, [["", LDA_T.allRegions] as [string, string]].concat(regions), filter.region, v => { filter.region = v; });
        select(LDA_T.anyDate, [["0", LDA_T.anyDate], ["1", LDA_T.day], ["7", LDA_T.week], ["30", LDA_T.month]], String(filter.days), v => { filter.days = Number(v) || 0; });
        const favLabel = add(bar, el("label", "lm-cmp-check"));
        const fav = add(favLabel, el("input"));
        fav.type = "checkbox";
        fav.checked = filter.fav;
        add(favLabel, doc.createTextNode(" " + LDA_T.favsOnly));
        fav.addEventListener("change", () => { filter.fav = fav.checked; render(); });
        if (historySaveFailed) add(body, el("p", "lm-cmp-warn", LDA_T.saveFailed));
        const list = ldaHistoryFilter(all, filter, env.now());
        if (!list.length) add(body, el("p", "lm-cmp-hint", LDA_T.historyEmpty));
        for (const e of list) historyRow(body, e, e === s.current);
        const tools = add(body, el("div", "lm-cmp-row"));
        btn(tools, LDA_T.exportFile, () => env.download("legend-delta-history.json", ldaHistoryExport(env.session(), env.now())));
        btn(tools, LDA_T.clearHistory, () => { const ss = env.session(); ss.history = ss.history.filter(e => e.fav); saveSession(); render(); });
        /* every entry, the current session included: nothing of it comes back into the history later (#258 LDA-R23) */
        btn(tools, LDA_T.clearAll, () => {
            if (!env.confirm(LDA_T.clearAllConfirm)) return;
            const ss = env.session();
            ss.history = [];
            ss.current = ldaBlankEntry();
            saveSession();
            render();
        });
    }
    function historyRow(body: HTMLElement, e: LmDeltaSessionEntry, isCurrent: boolean): void {
        const row = add(body, el("div", "lm-cmp-item"));
        const top = add(row, el("div", "lm-cmp-row"));
        const star = btn(top, e.fav ? "★" : "☆", () => {
            const s = env.session();
            /* the current session's star counts too: it moves into the history later (#258 LDA-R25) */
            const favs = s.history.filter(x => x.fav).length + (s.current.server && s.current.fav ? 1 : 0);
            if (e.fav) delete e.fav;
            else if (favs < LDA_FAV_MAX) e.fav = true;
            s.history = ldaHistoryCap(s.history);
            saveSession();
            render();
        }, "lm-cmp-star");
        star.title = LDA_T.favourite;
        star.setAttribute("aria-label", LDA_T.favourite);
        star.setAttribute("aria-pressed", e.fav ? "true" : "false");
        add(top, el("b", "lm-cmp-srv", (isCurrent ? LDA_T.current + ": " : "") + e.server));
        add(top, el("span", "lm-cmp-hint", [e.region, e.mode].filter(Boolean).join(" · ")));
        btn(top, LDA_T.rejoin, () => { close(); env.join(e.region, e.mode, e.server); });
        btn(top, LDA_T.share, () => env.share(e.server, e.region, e.mode));
        if (!isCurrent) btn(top, LDA_T.remove, () => { const s = env.session(); s.history = s.history.filter(x => x !== e); saveSession(); render(); });
        const facts: string[] = [];
        if (e.at !== undefined) facts.push(new Date(e.at).toLocaleString());
        else if (e.time) facts.push(e.time);
        facts.push(e.lastConfirmedAt !== undefined ? LDA_T.confirmed + " " + new Date(e.lastConfirmedAt).toLocaleString() : LDA_T.notConfirmed);
        const dur = (e.durationMs || 0) + (e.openAt !== undefined ? Math.max(0, env.now() - e.openAt) : 0);
        if (dur) facts.push(LDA_T.duration + " " + ldaDur(dur));
        if (e.visits && e.visits > 1) facts.push(LDA_T.visits + " " + e.visits);
        if (e.stats) facts.push(LDA_T.lives + " " + e.stats.lives + ", " + LDA_T.deaths + " " + e.stats.deaths + ", " + LDA_T.peak + " " + ldaMass(e.stats.peak));
        if (e.tag) facts.push(LDA_T.tagSet);
        add(row, el("div", "lm-cmp-hint", facts.join(" · ")));
        const note = add(row, el("input", "lm-cmp-in lm-cmp-note"));
        note.maxLength = LDA_NOTE_MAX;
        note.placeholder = LDA_T.notePlaceholder;
        note.setAttribute("aria-label", LDA_T.notePlaceholder);
        note.value = e.note || "";
        const keepNote = (): void => {
            const v = String(note.value || "").trim().slice(0, LDA_NOTE_MAX);
            if (v) e.note = v;
            else delete e.note;
        };
        /* what is typed is kept at once (in memory), so a redraw of the list does not lose it; it is stored on change
           (#258 LDA-R26) */
        note.addEventListener("input", keepNote);
        note.addEventListener("change", () => { keepNote(); saveSession(); });
    }
    function loadChallenge(): void {
        const gen = ++chal.gen;
        chal.state = "loading";
        chal.day = null;
        const now = env.now();
        env.fetchJson(LDA_CHALLENGE_BASE + "manifest.json").then(m => {
            if (gen !== chal.gen) return undefined;
            const entry = ldaReadManifest(m, now);
            if (!entry) { chal.state = "none"; return undefined; }
            return env.fetchJson(LDA_CHALLENGE_BASE + "days/" + entry.date + "/r" + entry.revision + "/description.json").then(d => {
                if (gen !== chal.gen) return;
                chal.day = ldaReadDay(d, entry.date, entry.revision, entry.summary);
                chal.state = "ready";
            });
        }).catch(() => { if (gen === chal.gen) chal.state = "error"; })
            .then(() => { if (gen === chal.gen) refresh(["challenges"]); });
    }
    function renderChallenges(body: HTMLElement): void {
        const now = env.now(), today = Math.floor(now / 86400000);
        if (chal.state === "idle" || (chal.utcDay !== today && chal.state !== "loading")) {
            chal.utcDay = today;
            loadChallenge();
        }
        /* an open view turns to the next day by itself, one wake-up at UTC midnight (#258 LDA-R14) */
        stopDayTimer();
        dayTimer = env.setTimeout(() => { dayTimer = null; refresh(["challenges"]); }, (today + 1) * 86400000 - now + 1000);
        if (chal.state === "loading") add(body, el("p", "lm-cmp-hint", LDA_T.challengesLoading));
        else if (chal.state === "error") {
            add(body, el("p", "lm-cmp-warn", LDA_T.challengesError));
            btn(body, LDA_T.retry, () => { loadChallenge(); render(); });
        } else if (chal.state === "none") add(body, el("p", "lm-cmp-hint", LDA_T.challengesNone));
        else if (chal.day) {
            const d = chal.day;
            add(body, el("h4", "lm-cmp-h", d.title));
            if (d.summary) add(body, el("p", "lm-cmp-p", d.summary));
            const gaps = ldaNegotiate(d.capabilities, ldaTrophyDescriptor(), env.negotiate(), env.mode());
            add(body, el("p", "lm-cmp-warn", LDA_T.challengesUnavailable));
            add(body, el("p", "lm-cmp-hint", LDA_T.challengesWhy));
            if (gaps.length) add(body, el("p", "lm-cmp-hint", LDA_T.needs + gaps.map(g => g.id).join(", ")));
            const ol = add(body, el("ol", "lm-cmp-trials"));
            for (const t of d.trials) {
                const li = add(ol, el("li"));
                add(li, el("b", "", t.title + " (" + t.trophies + ")"));
                add(li, el("div", "lm-cmp-hint", t.instructions));
            }
        }
        add(body, el("h4", "lm-cmp-h", LDA_T.practice));
        add(body, el("p", "lm-cmp-hint", LDA_T.practiceHint));
        const l = observer.life();
        if (!observer.available()) add(body, el("p", "lm-cmp-warn", LDA_T.statsUnavailable));
        /* the life in progress, kept current by its samples (#258 LDA-R13) */
        else if (l && !l.end) practiceEl = add(body, el("p", "lm-cmp-p", practiceText(l)));
        else add(body, el("p", "lm-cmp-hint", LDA_T.noLife));
        const ses = ldaSessionText(session);
        if (ses) add(body, el("p", "lm-cmp-hint", LDA_T.statsSession + ": " + ses));
    }
    /* a life not recorded (recording off, or the stats cleared during it) has no observed mass (#258 LDA-R17) */
    function practiceText(l: LdaLife): string {
        return LDA_T.survival + " " + ldaDur(env.now() - l.start) + " · " + LDA_T.mass + " " + (l.keep && l.n ? ldaMass(l.peak) : "-") + " · " + LDA_T.rank + " " + (l.keep && l.rank ? l.rank : "-");
    }
    /* a preview's error counts only while that element is the current preview: releasing it (which empties its
       source) or an earlier preview of the same URL cannot mark the URL failed or stop the newer preview. A failed
       URL keeps its Preview button: pressing it again is the only retry */
    function startPreview(u: string): void {
        releasePreview();
        videoFailed.delete(u);
        const v = el("video", "lm-cmp-video");
        v.muted = true;
        v.loop = true;
        v.autoplay = true;
        v.playsInline = true;
        v.preload = "metadata";
        v.crossOrigin = "anonymous";
        v.setAttribute("muted", "");
        v.setAttribute("playsinline", "");
        const onError = (): void => {
            if (preview !== v) return;
            videoFailed.add(u);
            releasePreview();
            refresh(["skins"]);
        };
        v.addEventListener("error", onError);
        previewError = onError;
        v.src = u;
        preview = v;
        previewUrl = u;
    }
    function releasePreview(): void {
        const v = preview;
        preview = null;
        previewUrl = "";
        if (!v) return;
        if (previewError) { try { v.removeEventListener("error", previewError); } catch (_) { } previewError = null; }
        try { v.pause(); } catch (_) { }
        try { v.removeAttribute("src"); v.load(); } catch (_) { }
        if (v.parentNode) v.parentNode.removeChild(v);
    }
    function renderSkins(body: HTMLElement): void {
        const links = add(body, el("div", "lm-cmp-row"));
        btn(links, LDA_T.skinsThemes, () => env.open(LDA_THEMES_URL));
        btn(links, LDA_T.skinsLegend, () => env.open(LDA_SKINS_URL));
        add(body, el("h4", "lm-cmp-h", LDA_T.videoTitle));
        add(body, el("p", "lm-cmp-hint", LDA_T.videoIntro));
        if (env.animatedSkins() === false) add(body, el("p", "lm-cmp-warn", LDA_T.videoAnimatedOff));
        const row = add(body, el("div", "lm-cmp-row"));
        const input = add(row, el("input", "lm-cmp-in lm-cmp-url"));
        input.type = "url";
        input.maxLength = 200;
        input.placeholder = LDA_T.videoPlaceholder;
        input.setAttribute("aria-label", LDA_T.videoTitle);
        if (env.skinInput("skinB")) {
            const se = add(row, el("select", "lm-cmp-in"));
            for (const [v, t] of [["skinA", LDA_T.profileA], ["skinB", LDA_T.profileB]] as const) {
                const o = add(se, el("option", "", t));
                o.value = v;
                if (v === target) o.selected = true;
            }
            se.addEventListener("change", () => { target = se.value === "skinB" ? "skinB" : "skinA"; });
        } else target = "skinA";
        btn(row, LDA_T.videoAdd, () => {
            const u = String(input.value || "").trim();
            const p = ldaVideoCheck(u);
            if (p) videoNote = LDA_T.videoErr[p];
            else {
                videoNote = "";
                if (video.fav.indexOf(u) < 0) { ldaVideoRemember(video, u); saveVideo(); }
            }
            render();
        });
        if (videoNote) add(body, el("p", "lm-cmp-warn", videoNote));
        if (videoSaveFailed) add(body, el("p", "lm-cmp-warn", LDA_T.saveFailed));
        const urls = video.fav.concat(video.recent.filter(u => video.fav.indexOf(u) < 0));
        /* failure marks only for URLs still in the library; a preview whose URL left it (pushed out of the recent
           list, or its star taken away) has no row and stops (#258 LDA-R12) */
        for (const u of Array.from(videoFailed)) if (urls.indexOf(u) < 0) videoFailed.delete(u);
        if (previewUrl && urls.indexOf(previewUrl) < 0) releasePreview();
        if (!urls.length) add(body, el("p", "lm-cmp-hint", LDA_T.videoEmpty));
        for (const u of urls) videoRow(body, u);
        add(body, el("p", "lm-cmp-hint", LDA_T.videoCatalogue));
        btn(body, LDA_T.videoGuide, () => env.open(LDA_VIDEO_GUIDE_URL));
    }
    function videoRow(body: HTMLElement, u: string): void {
        const row = add(body, el("div", "lm-cmp-item"));
        const top = add(row, el("div", "lm-cmp-row"));
        const isFav = video.fav.indexOf(u) >= 0;
        const star = btn(top, isFav ? "★" : "☆", () => {
            if (isFav) video.fav = video.fav.filter(x => x !== u);
            else if (video.fav.length < LDA_VIDEO_FAV_MAX) video.fav.unshift(u);
            saveVideo();
            render();
        }, "lm-cmp-star");
        star.title = LDA_T.favourite;
        star.setAttribute("aria-label", LDA_T.favourite);
        star.setAttribute("aria-pressed", isFav ? "true" : "false");
        add(top, el("span", "lm-cmp-url", u));
        if (videoFailed.has(u)) add(top, el("span", "lm-cmp-warn", LDA_T.videoFailed));
        btn(top, previewUrl === u ? LDA_T.videoStop : LDA_T.videoPreview, () => { if (previewUrl === u) releasePreview(); else startPreview(u); render(); });
        btn(top, LDA_T.videoUse, () => {
            const r = ldaApplySkin(env, target, u);
            videoNote = r === "applied" ? LDA_T.videoApplied : r === "rejected" ? LDA_T.videoRejected : LDA_T.videoNoField;
            if (r === "applied") { ldaVideoRemember(video, u); saveVideo(); }
            render();
        });
        btn(top, LDA_T.remove, () => {
            video.fav = video.fav.filter(x => x !== u);
            video.recent = video.recent.filter(x => x !== u);
            if (previewUrl === u) releasePreview();
            saveVideo();
            render();
        });
        if (preview && previewUrl === u) row.appendChild(preview);
    }
    function renderCloud(body: HTMLElement): void {
        add(body, el("p", "lm-cmp-p", LDA_T.cloudIntro));
        const row = add(body, el("div", "lm-cmp-row"));
        btn(row, LDA_T.upload, () => env.cloud("upload"));
        btn(row, LDA_T.download, () => env.cloud("download"));
    }
    function chart(series: number[]): Element | null {
        if (typeof doc.createElementNS !== "function" || series.length < 2) return null;
        const NS = "http://www.w3.org/2000/svg";
        const max = Math.max(1, ...series);
        const svg = doc.createElementNS(NS, "svg");
        svg.setAttribute("viewBox", "0 0 200 40");
        svg.setAttribute("class", "lm-cmp-chart");
        svg.setAttribute("role", "img");
        svg.setAttribute("aria-label", LDA_T.mass);
        const line = doc.createElementNS(NS, "polyline");
        line.setAttribute("points", series.map((v, i) => (i * 200 / (series.length - 1)).toFixed(1) + "," + (38 - v / max * 36).toFixed(1)).join(" "));
        line.setAttribute("fill", "none");
        line.setAttribute("stroke", "#01d9cc");
        line.setAttribute("stroke-width", "1.5");
        svg.appendChild(line);
        return svg;
    }
    function lifeRow(body: HTMLElement, l: LdaLifeSummary): void {
        const row = add(body, el("div", "lm-cmp-item"));
        const parts = [new Date(l.at).toLocaleString(), LDA_T.survival + " " + ldaDur(l.ms), l.mode || LDA_T.unknownMode, LDA_T.peak + " " + ldaMassOr(l.peak),
            LDA_T.avg + " " + ldaMassOr(l.avg), LDA_T.rank + " " + (l.rank || "-"), LDA_T.lb + " " + ldaDur(l.lbMs), LDA_T.end[l.how]];
        if (l.gaps) parts.push(l.gaps + " " + LDA_T.statsGaps);
        if (l.partial) parts.push(LDA_T.statsPartial);
        const top = add(row, el("div", "lm-cmp-row"));
        add(top, el("span", "lm-cmp-hint", parts.join(" · ")));
        const series = l.series;
        if (series && series.length > 1) {
            btn(top, LDA_T.chart, () => { if (openChart.has(l.at)) openChart.delete(l.at); else openChart.add(l.at); render(); });
            if (openChart.has(l.at)) { const c = chart(series); if (c) row.appendChild(c); }
        }
    }
    function renderStats(body: HTMLElement): void {
        /* shown as stored now: a clear or a life of another tab, never an old copy of this one (#258 LDA-R33) */
        statsSync(false);
        const lab = add(body, el("label", "lm-cmp-check"));
        const cb = add(lab, el("input"));
        cb.type = "checkbox";
        cb.checked = !off();
        add(lab, doc.createTextNode(" " + LDA_T.statsRecord));
        /* a switch that could not be saved still holds in this tab, and the failure is shown (#258 LDA-R08) */
        cb.addEventListener("change", () => {
            const isOff = !cb.checked;
            /* the switch and the next generation in one write: a life running across the change is not stored, in any
               tab (#258 LDA-R32); a failed write changes nothing stored and is shown (#258 LDA-R35) */
            /* its own failure state: the stats document's is not touched (#258 LDA-R40) */
            if (!setRec(isOff) || isOff) observer.withhold();
            render();
        });
        if (!observer.available()) add(body, el("p", "lm-cmp-warn", LDA_T.statsUnavailable));
        if (statsBad) add(body, el("p", "lm-cmp-warn", LDA_T.statsBad));
        if (unsaved()) add(body, el("p", "lm-cmp-warn", LDA_T.statsStorage));
        add(body, el("p", "lm-cmp-hint", LDA_T.statsActive));
        add(body, el("h4", "lm-cmp-h", LDA_T.statsSession));
        add(body, el("p", "lm-cmp-p", ldaSessionText(session) || LDA_T.statsEmpty));
        add(body, el("h4", "lm-cmp-h", LDA_T.statsRecords));
        const modes = Object.keys(stats.records).sort();
        if (!modes.length) add(body, el("p", "lm-cmp-hint", LDA_T.statsEmpty));
        for (const m of modes) {
            const r = stats.records[m];
            if (r) add(body, el("p", "lm-cmp-p", (m === "?" ? LDA_T.unknownMode : m) + ": " + LDA_T.peak + " " + ldaMass(r.peak) + " · " + LDA_T.longest + " " + ldaDur(r.ms) + " · " + LDA_T.rank + " " + (r.rank || "-")));
        }
        add(body, el("h4", "lm-cmp-h", LDA_T.statsWeeks));
        const weeks = Object.keys(stats.weeks).sort().reverse();
        if (!weeks.length) add(body, el("p", "lm-cmp-hint", LDA_T.statsEmpty));
        for (const k of weeks) {
            const w = stats.weeks[k];
            if (w) add(body, el("p", "lm-cmp-p", k + ": " + LDA_T.lives + " " + w.lives + " · " + LDA_T.deaths + " " + w.deaths + " · " + ldaDur(w.ms) + " · " + LDA_T.peak + " " + ldaMass(w.peak)));
        }
        add(body, el("h4", "lm-cmp-h", LDA_T.statsRecent));
        if (!stats.lives.length) add(body, el("p", "lm-cmp-hint", LDA_T.statsEmpty));
        for (const l of stats.lives.slice(0, 10)) lifeRow(body, l);
        const tools = add(body, el("div", "lm-cmp-row"));
        btn(tools, LDA_T.exportFile, () => { statsSync(false); env.download("legend-delta-stats.json", JSON.stringify(stats, null, 2)); render(); });
        /* the clear is stored as empty stats with its time, so a life begun before it is not stored by any tab, and
           a clear that could not be stored is shown (#258 LDA-R07/R08) */
        btn(tools, LDA_T.clearStats, () => {
            if (!env.confirm(LDA_T.clearStatsConfirm)) return;
            pending = [];
            /* the next clear revision: higher than the stored one and than this tab's own clear not stored yet; stats
               that could not be read give it again at the first read (#258 LDA-R41) */
            const s = statsNow();
            clearBlind = !s && statsRead === "fail";
            clearUnsaved = Math.max((s || durable).rev || 0, clearUnsaved || 0) + 1;
            session = ldaSessionEmpty();
            /* the life in progress began before the clear: it is not stored; a recording state that cannot be read is
               left as stored (#258 LDA-R42) */
            if (rec()) setRec(off());
            observer.withhold();
            openChart.clear();
            statsBad = false;
            statsSync(true);
            render();
        });
    }

    return {
        ensure(): void {
            observer.attach();
            ensureLauncher();
            if (isOpen && !byId(ID.win)) reset();
        },
        open, close,
        isOpen: () => isOpen,
        play(): void {
            const k = observer.connection();
            if (k && ldaHistoryConfirm(env.session(), k, env.now())) saveSession();
        },
        /* a stopped Companion starts no further challenge read (#258 LDA-R19) */
        stop(): void {
            close();
            releasePreview();
            stopDayTimer();
            chal.gen++;
            if (chal.state === "loading") chal.state = "idle";
            observer.stop();
        },
        observer
    };
}
// lm-delta-companion:end
win.FALLBACK_ICON = "https://deltav4.gitlab.io/v7/assets/map-logo-old.png";
win.SNEZ_WS_URL = "wss://api.legendmod.ml/lm-ws";
win.FLAG_CSS_LIB = "https://cdnjs.cloudflare.com/ajax/libs/flag-icon-css/3.5.0/css/flag-icon.min.css";
// 1. Initializer & session storage helpers
/* LM_Server_History: the last 10 sessions plus up to 20 favourites (#258 LDA-05); older entries load unchanged */
function lmReadSessionHistory(): LmDeltaSessionEntry[] {
    try {
        return ldaHistoryLoad(localStorage.getItem("LM_Server_History"));
    } catch (_) {
        return [];
    }
}
/* the current session survives a reload (LM_Server_Current), so its time, note and favourite are not lost */
function lmReadCurrentSession(): LmDeltaSessionEntry {
    try {
        const raw = localStorage.getItem("LM_Server_Current");
        const e = raw ? ldaHistoryEntry(JSON.parse(raw)) : null;
        if (e) return e;
    } catch (_) { }
    return ldaBlankEntry();
}
/* the history and the current session are stored as a pair: when the second write fails, the history goes back to
   what it was, so a reload finds the last pair that was stored whole (#258 LDA-R24) */
function lmSaveSession(): boolean {
    let prev: string | null;
    try {
        prev = localStorage.getItem("LM_Server_History");
        localStorage.setItem("LM_Server_History", JSON.stringify(ldaHistoryCap(win.LM_Session.history)));
    } catch (_) {
        return false;
    }
    try {
        localStorage.setItem("LM_Server_Current", JSON.stringify(win.LM_Session.current));
        return true;
    } catch (_) {
        try {
            if (prev === null) localStorage.removeItem("LM_Server_History");
            else localStorage.setItem("LM_Server_History", prev);
        } catch (_e) { }
        return false;
    }
}
win.LM_Session = {
    current: lmReadCurrentSession(),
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
        ldaHistoryRetire(win.LM_Session, now);
        win.LM_Session.current = { nick: nickVal, tag: tagVal, server: sipVal, region: regVal, mode: modVal, time: new Date().toLocaleString(), at: now };
    }

    lmSaveSession();
    /* the Play click is not proof of a connection: the Companion marks the session only while Delta is connected to it */
    if (win.LM_Companion) win.LM_Companion.play();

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
    /* Delta's exported server has its address (ws) and connected, not serverToken: the last played server is the
       current session (kept over a reload), compared by its key (#258 LDA-R22) */
    const cur = win.LM_Session.current;
    const srv = win.app ? win.app.server : undefined;
    const onCurrent = !!cur.server && !!srv && srv.connected === true && ldaServerKey(srv.ws) === ldaServerKey(cur.server);
    if (cur.server && !onCurrent) {
        console.log(win.LOG_TAG + "Rejoining the last server: " + cur.server);
        if (typeof win.startSovereignJoin === 'function') {
            win.startSovereignJoin(cur.region, cur.mode, cur.server);
        } else if (typeof startSovereignJoin === 'function') {
            startSovereignJoin(cur.region, cur.mode, cur.server);
        }
        if (win.toastr) win.toastr.success("[LM] Session restored from history.");
        return;
    }

    // No current session: the newest history entry becomes it
    if (!onCurrent) {
        const history = win.LM_Session.history;

        if (history && history.length > 0) {
            const last = history[0]; // Get the first element of history

            console.log(win.LOG_TAG + "Restoring Session from History: " + last.server);

            // 1. Make the history item the 'current' session; the session it replaces goes into the history (#258)
            if (win.LM_Session.current.server && win.LM_Session.current.server !== last.server) ldaHistoryRetire(win.LM_Session, Date.now());
            win.LM_Session.current = {
                nick: last.nick,
                tag: last.tag,
                server: last.server,
                region: last.region,
                mode: last.mode,
                time: new Date().toLocaleString(),
                at: Date.now()
            };
            lmSaveSession();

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
                        <div id="lm-h-panel" class="lm-h-panel">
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
                        <div style="font-size:10px;color:#9aa0a6;margin-left:30px;">Open this window: <button type="button" id="lm-search-key" class="lm-btn-s" style="padding:0 6px;font-size:10px;">${lmEsc(ldaSearchKey() || '—')}</button></div>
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

        document.getElementById('lm-search-key')!.onclick = (e) => {
            e.preventDefault();
            ldaChoosing = !ldaChoosing;
            ldaShowSearchKey();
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

    /* #272: the key that opens the player search (Backspace by default), named as Delta names its keys (its global
     * Keyboard.resolveKey: BACK_SPACE, CTRL+F...). Saved in lmDeltaSearchKey ('' none). A key Delta's own Hotkeys use
     * is Delta's: it is refused when chosen, and a Delta binding made later wins at the press (no second action). */
    const LDA_SEARCH_KEY = 'lmDeltaSearchKey', LDA_SEARCH_DEF = 'BACK_SPACE';
    function ldaKeyName(e: KeyboardEvent): string {
        const kb = (win as unknown as { Keyboard?: { resolveKey?(ev: KeyboardEvent): { key: string } } }).Keyboard;
        try { if (kb && typeof kb.resolveKey === 'function') return String(kb.resolveKey(e).key || ''); } catch (_) { }
        const c = e.keyCode, bare = c === 8 ? 'BACK_SPACE' : c >= 65 && c <= 90 || c >= 48 && c <= 57 ? String.fromCharCode(c) : c >= 112 && c <= 123 ? 'F' + (c - 111) : '';
        if (!bare) return '';
        return (e.ctrlKey ? 'CTRL+' : '') + (e.altKey ? 'ALT+' : '') + bare;
    }
    function ldaSearchKey(): string {
        try { const v = localStorage.getItem(LDA_SEARCH_KEY); return v === null ? LDA_SEARCH_DEF : v; } catch (_) { return LDA_SEARCH_DEF; }
    }
    /* Delta's own Hotkeys window binds this key (its keyMaster index by key, BindField.key = 0) */
    function ldaDeltaUses(name: string): boolean {
        const km = win.keyMaster as unknown as { by?: Record<number, Record<string, unknown[] | undefined> | undefined> } | undefined;
        const list = km && km.by && km.by[0] ? km.by[0][name] : undefined;
        return !!(list && list.length);
    }
    let ldaChoosing = false;
    function ldaShowSearchKey(): void {
        const b = document.getElementById('lm-search-key');
        if (b) b.textContent = ldaChoosing ? 'press a key…' : (ldaSearchKey() || '—');
    }
    /* a key pressed while choosing: Esc keeps it, Delete unbinds, a key Delta uses is refused, another is saved */
    function ldaChooseKey(e: KeyboardEvent): void {
        const name = ldaKeyName(e);
        if (!name || /^(CTRL|ALT|SHIFT)$/.test(name)) return;
        e.preventDefault();
        e.stopPropagation();
        ldaChoosing = false;
        if (name === 'ESC') { ldaShowSearchKey(); return; }
        if (name !== 'DEL' && ldaDeltaUses(name)) {
            if (win.toastr) win.toastr.warning('[LM] ' + lmEsc(name) + ' is used by a Delta hotkey');
            ldaShowSearchKey();
            return;
        }
        try { localStorage.setItem(LDA_SEARCH_KEY, name === 'DEL' ? '' : name); } catch (_) { }
        ldaShowSearchKey();
    }

    /* the player search window: its key (Backspace by default) in the menu and the Companion's Team tab (#258) */
    function openSearch(): void {
        /* Delta re-renders the menu and can drop #lm-over-root; rebuild before opening. */
        if (!document.getElementById('lm-shade') || !document.getElementById('lm-main-win') || !document.getElementById('lm-search-in')) injectHUD();
        const shade = document.getElementById('lm-shade');
        const winEl = document.getElementById('lm-main-win');
        const input = document.getElementById('lm-search-in');
        if (shade) shade.style.display = 'block';
        if (winEl) winEl.style.display = 'block';
        if (input) input.focus();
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
        const u = win.location.origin + win.location.pathname + "?sip=" + encodeURIComponent(sip) + (g ? "&pass=" + encodeURIComponent(g) : "") + (r ? "&?r=" + encodeURIComponent(r) : "") + (m ? "&?m=" + encodeURIComponent(m) : "");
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
            win.LM_OpenSearch = openSearch;
            /* the Legend Companion entry next to the history buttons (#258) */
            if (win.LM_Companion) win.LM_Companion.ensure();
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
                /* #272: the search key is the one chosen in the search window (Backspace by default); a key Delta's own
                 * Hotkeys bind is Delta's (no second action), typing never opens it */
                document.addEventListener('keydown', (e) => {
                    if (ldaChoosing) { ldaChooseKey(e); return; }
                    if (e.repeat) return;
                    const active = document.activeElement as HTMLElement | null;
                    const isEditable = !!active && (['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName) || active.isContentEditable);
                    const key = ldaSearchKey(), name = key && !isEditable ? ldaKeyName(e) : '';
                    if (name && name === key && !ldaDeltaUses(name)) {
                        e.preventDefault();
                        openSearch();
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
        /* the Companion entry and its observer: an id lookup when nothing is missing (#258) */
        if (typeof win.injectHUD === 'function' && win.LM_Companion) win.LM_Companion.ensure();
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
        const u = normalizeUrl(url);
        if (!u) return null;
        let parsed: URL;
        try { parsed = new URL(u); } catch (_) { return null; }
        const host = parsed.hostname.toLowerCase();
        let vid: string | null = null;
        if (host === "youtu.be") {
            vid = parsed.pathname.replace(/^\/+/, "").split("/")[0] || null;
        } else if (/^(?:(?:www|m|music)\.)?youtube\.com$|^(?:www\.)?youtube-nocookie\.com$/.test(host)) {
            const p = parsed.pathname;
            if (/^\/watch$/i.test(p)) {
                vid = parsed.searchParams.get("v");
            } else {
                const m = p.match(/^\/(?:shorts|embed|live)\/([A-Za-z0-9_-]{6,32})/i);
                if (m && m[1]) vid = m[1];
            }
        }
        return vid && /^[A-Za-z0-9_-]{6,32}$/.test(vid) ? vid : null;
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

    function hasActiveDeltaTag(): boolean {
        const el = (lmDeltaInput(document, "tag") || document.getElementById("clantag")) as HTMLInputElement | null;
        return !!(el && String(el.value || "").trim());
    }

    function handleTagCommand(payload: string | null, nick: string): boolean {
        const tag = String(payload || "").trim();
        if (!tag || tag.length > 64 || /[\u0000-\u001f\u007f]/.test(tag)) return false;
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
                        if (el.dataset['lmOrigBg'] === undefined) {
                            el.dataset['lmOrigBg'] = el.style.backgroundColor || "";
                        }
                        const bgGen = String((Number(el.dataset['lmBgGen'] || "0") || 0) + 1);
                        el.dataset['lmBgGen'] = bgGen;
                        el.style.backgroundColor = "#ff6347";
                        setTimeout(() => {
                            if (el.dataset['lmBgGen'] === bgGen) {
                                el.style.backgroundColor = el.dataset['lmOrigBg'] || "";
                                delete el.dataset['lmOrigBg'];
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

        let parsed: URL;
        try { parsed = new URL(url); } catch (_) { return false; }
        const host = parsed.hostname.toLowerCase();
        const isDiscordHost = host === "discord.gg" || /^(?:(?:www|ptb|canary)\.)?discord(?:app)?\.com$/.test(host);
        if (!isDiscordHost) return false;
        if (host === "discord.gg") {
            if (!/^\/[A-Za-z0-9-]{2,64}(?:\/.*)?$/.test(parsed.pathname)) return false;
        } else if (!/^\/invite\/[A-Za-z0-9-]{2,64}(?:\/.*)?$/i.test(parsed.pathname)) {
            return false;
        }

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
            return false;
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
                   src="https://www.youtube.com/embed/${vid}?autoplay=1&mute=0&rel=0&playsinline=1"
                   title="YouTube video player"
                   referrerpolicy="strict-origin-when-cross-origin"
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
        const inDeltaTeam = hasActiveDeltaTag();
        const trimmed = text.trim();
        const invM = /^\[(url|tag|yut|discord)\]([\s\S]*?)\[\/\1\]$/i.exec(trimmed);
        // [img] stays allowed in general Delta chat; team invites require exact closed shortcodes and an active clan tag
        if (/\[img\]/i.test(text) && /\[\/img\]/i.test(text)) {
            const payload = extractBetween(text, "[img]", "[/img]");
            const url = extractUrlPreferAnchor(textEl, payload || "");
            handled = handleImgCommand(url || payload, nick);
        } else if (!inDeltaTeam || !invM) {
            return false;
        } else {
            const invTag = invM[1]!.toLowerCase();
            const payload = invM[2]!;
            if (invTag === "url") {
                const url = extractUrlPreferAnchor(textEl, payload);
                handled = handleUrlCommand(url || payload, nick);
            } else if (invTag === "tag") {
                handled = handleTagCommand(payload, nick);
            } else if (invTag === "yut") {
                const url = extractUrlPreferAnchor(textEl, payload);
                handled = handleYoutubeCommand(url || payload, nick);
            } else if (invTag === "discord") {
                const url = extractUrlPreferAnchor(textEl, payload);
                handled = handleDiscordCommand(url || payload, nick);
            }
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
            if (li.dataset && li.dataset['lmCmdSig'] === sig) return;
            if (li.dataset) li.dataset['lmCmdSig'] = sig;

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
    // ---------- boot ----------
    if (!win.__LM_DELTA_CHAT_OBS__) {
        win.__LM_DELTA_CHAT_OBS__ = true;
        const chatObsInterval = setInterval(() => {
            if (!observedChatContainer || !observedChatContainer.isConnected) {
                attachDeltaChatObserver();
            }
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
            if (hideBtn.dataset['lmHideIcon'] === "1") { clearInterval(INTERVAL); return; }

            const parent = hideBtn.parentElement;
            if (!parent) return;

            // 2) Prevent double patching
            hideBtn.dataset['lmHideIcon'] = "1";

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
                skinsBtn.dataset['lmSkinsBtn'] = "1";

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

/* Legend Companion (#258): the page side of ldaCreateCompanion (lm-delta-companion above). Created at Delta's
   menu by boot and kept by the existing body observer (reinjectHudIfMissing); one copy per page, and a second
   copy of the add-on leaves the first one's in place. */
(function () {
    'use strict';
    if (win.LM_Companion) return;
    const env: LdaEnv = {
        doc: document,
        now: () => Date.now(),
        app: () => win.app,
        store: () => { try { return localStorage; } catch (_) { return null; } },
        rank: () => {
            const n = document.querySelector("#leaderboard-hud .me .n");
            /* a hidden leaderboard keeps its last row: only a shown row is a rank */
            if (!n || (typeof n.getClientRects === "function" && n.getClientRects().length === 0)) return 0;
            const v = parseInt(n.textContent || "", 10);
            return v > 0 && v < 1000 ? v : 0;
        },
        mode: () => lmDeltaMode(document, win.app),
        modeOf: (v: unknown) => typeof v === "number" ? LM_DELTA_MODE_TOKENS[v] || "" : typeof v === "string" ? v.slice(0, 32) : "",
        token: () => {
            const el = document.querySelector('input[name="serverToken"]') as HTMLInputElement | null;
            return el ? el.value : "";
        },
        setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
        clearTimeout: (id: unknown) => clearTimeout(id as ReturnType<typeof setTimeout>),
        setInterval: (fn: () => void, ms: number) => setInterval(fn, ms),
        clearInterval: (id: unknown) => clearInterval(id as ReturnType<typeof setInterval>),
        fetchJson: (url: string) => {
            const ctrl = typeof AbortController === "function" ? new AbortController() : null;
            const timer = setTimeout(() => { if (ctrl) ctrl.abort(); }, 15000);
            return fetch(url, { credentials: "omit", cache: "no-cache", redirect: "error", signal: ctrl ? ctrl.signal : null })
                .then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
                .then(text => { if (text.length > LDA_JSON_MAX) throw new Error("too large"); return JSON.parse(text) as unknown; })
                .finally(() => clearTimeout(timer));
        },
        open: (url: string) => { window.open(url, "_blank", "noopener,noreferrer"); },
        join: (region: string, mode: string, server: string) => { void win.startSovereignJoin(region, mode, server); },
        share: (server: string, region: string, mode: string) => win.sendServerToDiscord(server, region, mode),
        search: () => { if (win.LM_OpenSearch) win.LM_OpenSearch(); },
        cloud: (kind: "upload" | "download") => {
            /* the cloud buttons in Delta's settings, when that form is open (download then presses Save) */
            const b = document.getElementById(kind === "upload" ? "lm-cloud-upload-btn" : "lm-cloud-download-btn");
            if (b) { b.click(); return; }
            if (kind === "upload") { void win.SNEZDeltaUpload(); return; }
            void win.SNEZDeltaDownload().then(ok => { if (ok && win.toastr) win.toastr.info(lmEsc(LDA_T.cloudSaveHint)); });
        },
        session: () => win.LM_Session,
        saveSession: lmSaveSession,
        animatedSkins: () => {
            const raw = win.settings && win.settings.raw;
            const opt = raw ? raw["animatedSkins"] : undefined;
            return opt && typeof opt.value === "boolean" ? opt.value : null;
        },
        skinInput: (which: "skinA" | "skinB") => (document.getElementsByName(which)[0] as HTMLInputElement | undefined) || null,
        setInput: (el: HTMLInputElement, value: string) => {
            /* Delta's (Preact) input handler reads the value of an input event, as for typing */
            const d = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, "value");
            if (d && d.set) d.set.call(el, value);
            else el.value = value;
            el.dispatchEvent(new Event("input", { bubbles: true }));
            el.dispatchEvent(new Event("change", { bubbles: true }));
        },
        negotiate: () => {
            const sdk = win.DailyTrophies;
            return sdk && typeof sdk.negotiate === "function" ? sdk.negotiate.bind(sdk) : null;
        },
        download: (name: string, text: string) => {
            const a = document.createElement("a");
            const href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
            a.href = href;
            a.download = name;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(href), 1000);
        },
        confirm: (text: string) => window.confirm(text)
    };
    let companion: LdaCompanion | null = null;
    win.LM_Companion = {
        ensure(): void {
            if (!document.body || !document.querySelector('input[name="serverToken"]')) return;
            /* the history buttons the entry sits next to, back after a re-render of Delta's menu */
            if (!document.getElementById('lm-rejoin-btn')) win.injectHistoryButton();
            if (!companion) companion = ldaCreateCompanion(env);
            companion.ensure();
        },
        play(): void { if (companion) companion.play(); }
    };
    window.addEventListener("pagehide", (e: PageTransitionEvent) => { if (!e.persisted && companion) companion.stop(); });
})();

})();
