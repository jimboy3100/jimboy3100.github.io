/* Gameplay settings checks with the real code of ogario/ogario.v4.js: the settings schema
 * (LM_SETTINGS_SCHEMA + lmSettingValue: type, range, step, choices), the shared change path
 * (application.saveSettings + lmSettingsCommit: one 'settingsChange' per changed setting) and
 * the live player profile count (_lmFitProfiles + setProfileCount + loadProfiles).
 * node developers/tests/settings.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import vm = require('vm');
import path = require('path');
import childProcess = require('child_process');
import hostHelpers = require('./lib/host-helpers');
import jsscan = require('./lib/jsscan');
import sourceAst = require('./lib/source-ast');
import testHelpers = require('./lib/test-helpers');
/* scenario groups (lib/test-helpers.ts scenarioGroups): --group=<name>[,<name>] runs the shared fixtures (the top-level code
 * outside the scenario blocks) and those groups only, --groups lists them; without either every group runs (the complete suite) */
const groups = testHelpers.scenarioGroups(['schema', 'controls', 'sync', 'menus', 'storage', 'writer']);

const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const root = path.join(__dirname, '..', '..');
const main = _lmReadSource('ogario/ogario.v4.js');
/* the code of ogario.v4.js by symbol name (lib/source-ast.ts) */
const mainAst = sourceAst.symbols(main, 'ogario.v4.js');
let fail = 0;
const check = (n: string, c: unknown, info?: unknown): void => {
    console.log((c ? 'ok   ' : 'FAIL ') + n + (c || info === undefined ? '' : ' [' + String(info) + ']'));
    if (!c) fail++;
};
groups.at('schema');
/* #146 uint64 average: the shared utility is loaded exactly as on the page. */
if (groups.on()) {
    const ctx: Record<string, unknown> = {};
    ctx['window'] = ctx;
    vm.createContext(ctx);
    vm.runInContext(_lmReadSource('LMexpress/modules/utils/_namespace.js'), ctx);
    /* #204: the profile numbers follow the chosen Legend Mod language (English here) */
    let lang = 'en';
    const langFns: Array<() => void> = [];
    ctx['LMi18n'] = { lang: () => lang, onChange: (fn: () => void) => { langFns.push(fn); } };
    const util = ctx['lmUtil'] as { averageUint64(score: unknown, games: unknown): string | null };
    const cases: Array<[unknown, unknown, string | null]> = [
        ['9007199254740995', 3, '3002399751580331'], ['18446744073709551615', 1, '18446744073709551615'],
        ['18446744073709551615', '4294967295', '4294967297'], [0, 4, '0'], [100, 3, '33'], ['0000100', 3, '33'],
        [{ low: 3, high: 2097152, toString: () => '9007199254740995', toNumber: () => 9007199254740996 }, 3, '3002399751580331'],
        [null, 3, null], [100, 0, null], ['18446744073709551616', 3, null], [9007199254740992, 3, null],
        ['-1', 3, null], ['12x', 3, null], [100, 1.5, null]
    ];
    check('#146 uint64 exact average: decimal, Long, safe Number and invalid input',
        typeof util.averageUint64 === 'function' && cases.every(c => util.averageUint64(c[0], c[1]) === c[2]));
    /* Real modal consumes the shared quotient without a Number round-trip. */
    const modal = { innerHTML: '' };
    const ns = ctx['LM'] as { theme: Record<string, unknown>; ui: Record<string, unknown> };
    ns.theme['getModalTheme'] = () => ({});
    ns.ui['createModalOverlay'] = () => modal;
    ctx['document'] = { body: { appendChild() {} } };
    vm.runInContext(_lmReadSource('LMexpress/modules/profile/profile-stats.js'), ctx);
    (ctx['showUserStatsModal'] as (s: object) => void)({ gamesPlayed: 3, allTimeScore: '9007199254740995' });
    check('#146 uint64 exact average: modal retains quotient digits', modal.innerHTML.includes(BigInt('3002399751580331').toLocaleString('en-US')));
    const lm: Record<string, unknown> = {}, score = '9007199254740995';
    const long = { low: 3, high: 2097152, toString: () => score, toNumber: () => Number(score) };
    let panel = '', received: unknown;
    ctx['legendmod'] = lm;
    ctx['application'] = { user: { stats: { allTimeScore: Number(score), _lmAllTimeScoreExact: score } } };
    ctx['_lmMergeDescriptors'] = (obj: object, fields: object) => Object.assign(obj, fields);
    ctx['lmIdentitySet'] = () => {}; ctx['updateLegendXpPanel'] = () => {};
    ctx['$'] = () => ({ html: (value: string) => { panel = value; } });
    ctx['lmT'] = (key: string) => key; ctx['_lmTH'] = ctx['lmT']; ctx['PremiumUsersLMscore'] = () => {};
    /* the stats render looks for open profile stats (owner 12-13: the Daily Challenges entry made again after a server join) */
    const statsDoc = (ctx['document'] || {}) as Record<string, unknown>;
    if (typeof statsDoc['getElementById'] !== 'function') statsDoc['getElementById'] = () => null;
    ctx['document'] = statsDoc;
    vm.runInContext(_lmReadSource('LMexpress/engine/core/account/user-info.js'), ctx);
    const display = lm['displayStats'] as (s: object) => void;
    display.call(lm, { allTimeScore: long, gamesPlayed: 3, massConsumed: 0 });
    const ownExact = panel.includes('>avgMass</span> : 3,002,399,751,580,331<br/>');
    display.call(lm, { gamesPlayed: 3, massConsumed: 0 });
    check('#146 uint64 exact average: own account panel and cached exact score', ownExact && panel.includes('>avgMass</span> : 3,002,399,751,580,331<br/>'));
    const show = ctx['showUserStatsModal'] as (s: object) => void;
    ctx['showUserStatsModal'] = (s: { allTimeScore?: unknown }) => { received = s.allTimeScore; show(s); };
    vm.runInContext(_lmReadSource('LMexpress/engine/core/world/proto-account.js'), ctx);
    const protoStats = lm['_lmProtoUserStats'] as (s: object) => void;
    protoStats.call(lm, { userId: 'u', level: 1, userStats: { gamesPlayed: 3, allTimeScore: long, massConsumed: 0 } });
    check('#146 uint64 exact average: inspected stats preserves Long rather than rounding it', received === long && modal.innerHTML.includes(BigInt('3002399751580331').toLocaleString('en-US')));
    /* The actual vendored protobuf and parsed schema, without Long. Construct precise wire fixtures
     * with BigInt in the test only; never let the encoder round the input before the test. */
    ctx['Uint8Array'] = Uint8Array; // align the host fixture and VM reader's typed-array constructor
    vm.runInContext(_lmReadSource('LMexpress/vendor/protobuf.min.js'), ctx);
    vm.runInContext(_lmReadSource('LMexpress/proto.decoder.js'), ctx);
    const root = ctx['_lmProtoRoot'] as { lookupType(name: string): { decode(data: Uint8Array): Record<string, unknown> } };
    const varint = (value: number | string): number[] => {
        let n = BigInt(value), out: number[] = [];
        while (n >= BigInt(128)) { out.push(Number(n % BigInt(128)) | 128); n /= BigInt(128); }
        out.push(Number(n)); return out;
    };
    const f = (id: number, value: number | string) => [...varint(id * 8), ...varint(value)];
    const message = (id: number, data: number[]) => [...varint(id * 8 + 2), ...varint(data.length), ...data];
    const stats = (value: number | string) => [...f(1, 3), ...f(2, 123), ...f(3, value), ...f(4, 456)];
    const decodeStats = (bytes: number[]) => root.lookupType('userStats').decode(Uint8Array.from(bytes));
    const raw = decodeStats(stats(score)), max = decodeStats(stats('18446744073709551615')), safe = decodeStats(stats(100));
    check('#146 uint64 exact wire: retain exact digits through actual vendored protobuf, preserve numeric field and safe values',
        raw['_lmAllTimeScoreExact'] === score && raw['allTimeScore'] === Number(score) && max['_lmAllTimeScoreExact'] === '18446744073709551615' &&
        safe['allTimeScore'] === 100 && safe['_lmAllTimeScoreExact'] === undefined && safe['massConsumed'] === 123 && safe['highestMass'] === 456);
    const nested = [...f(1, 83), ...message(83, message(2, stats(score)))];
    const inner = root.lookupType('uncompressedData').decode(Uint8Array.from(nested)) as { userStatsResponseField: { userStats: Record<string, unknown> } };
    const envelope = (ctx['decodeMobileData'] as (b: Uint8Array) => { uncompressedData: typeof inner })(Uint8Array.from([...f(1, 1), ...message(2, nested)]));
    check('#146 uint64 exact wire: both nested envelope and inflated-message type share exact decoding',
        inner.userStatsResponseField.userStats['_lmAllTimeScoreExact'] === score && envelope.uncompressedData.userStatsResponseField.userStats['_lmAllTimeScoreExact'] === score);
    protoStats.call(lm, { userId: 'u', level: 1, userStats: envelope.uncompressedData.userStatsResponseField.userStats });
    check('#146 uint64 exact wire: real decoded Number sidecar reaches the inspected modal', received === score && modal.innerHTML.includes(BigInt('3002399751580331').toLocaleString('en-US')));
    const duplicate = decodeStats([...stats(score), ...f(3, '18446744073709551615')]);
    const lastSafe = decodeStats([...stats(score), ...f(3, 100)]);
    const unknownField = decodeStats([...message(15, [1, 2, 3]), ...stats(score)]);
    const oversized = decodeStats([...stats(score), ...message(15, Array(4096).fill(1))]);
    check('#146 uint64 exact wire: duplicate last wins, unknown fields skip, optional scan bounded',
        duplicate['_lmAllTimeScoreExact'] === '18446744073709551615' && lastSafe['allTimeScore'] === 100 && lastSafe['_lmAllTimeScoreExact'] === undefined &&
        unknownField['_lmAllTimeScoreExact'] === score && oversized['_lmAllTimeScoreExact'] === undefined);
    /* #179 A07-01: massConsumed and allTimeScore exact uint64 wire, own-account panel, XP quotient, null guard, and inspected modal */
    {
        const massBig = '9007199254740995', scoreBig = '9007199254740993';
        const bothExact = decodeStats([...f(1, 1), ...f(2, massBig), ...f(3, scoreBig)]);
        const bothMax = decodeStats([...f(2, '18446744073709551615'), ...f(3, '18446744073709551615')]);
        const lastMassSafe = decodeStats([...f(2, massBig), ...f(2, 100), ...f(3, scoreBig)]);
        display.call(lm, bothExact);
        const panelBothOk = panel.includes('>game2.stAllTime</span> : ' + BigInt(scoreBig).toLocaleString('en-US') + '<br/>') && panel.includes('>game2.stConsumed</span> : ' + BigInt(massBig).toLocaleString('en-US') + '<br/>');
        let lastIdentity: Record<string, unknown> | null = null;
        ctx['lmIdentitySet'] = (x: Record<string, unknown>) => { lastIdentity = x; };
        const boundary = '9007199255999999';
        display.call(lm, decodeStats([...f(1, 1), ...f(3, boundary)]));
        const xpExactOk = !!lastIdentity && (lastIdentity as Record<string, unknown>)['LMscore'] === Number(BigInt(boundary) / 2000000n);
        display.call(lm, { massConsumed: null, gamesPlayed: 0 });
        const nullMassOk = panel.includes('>game2.stConsumed</span> : 0<br/>');
        display.call(lm, decodeStats([...f(1, 1), ...f(2, 100), ...f(3, 200)]));
        const safeOk = panel.includes('>game2.stAllTime</span> : 200<br/>') && panel.includes('>game2.stConsumed</span> : 100<br/>');
        let modalMass: unknown = null;
        const origModal = ctx['showUserStatsModal'] as (s: { massConsumed?: unknown }) => void;
        ctx['showUserStatsModal'] = (s: { massConsumed?: unknown }) => { modalMass = s.massConsumed; origModal(s); };
        protoStats.call(lm, { userId: 'u2', level: 1, userStats: bothExact });
        const inspectedMassOk = modalMass === massBig && modal.innerHTML.includes(BigInt(massBig).toLocaleString('en-US'));
        check('#179 A07-01: uint64 massConsumed & allTimeScore exact wire, own panel, exact XP quotient, null mass, and inspected modal',
            bothExact['_lmMassConsumedExact'] === massBig && bothExact['_lmAllTimeScoreExact'] === scoreBig &&
            bothMax['_lmMassConsumedExact'] === '18446744073709551615' && bothMax['_lmAllTimeScoreExact'] === '18446744073709551615' &&
            lastMassSafe['massConsumed'] === 100 && lastMassSafe['_lmMassConsumedExact'] === undefined && lastMassSafe['_lmAllTimeScoreExact'] === scoreBig &&
            panelBothOk && xpExactOk && nullMassOk && safeOk && inspectedMassOk,
            JSON.stringify({ panelBothOk, xpExactOk, nullMassOk, safeOk, inspectedMassOk, lastIdentity, modalMass }));
    }
    /* #204: the profile numbers grouped in the chosen language, every uint64 digit kept, a dash stays a
     * dash; account age as years with the exact days in its tooltip; again after a language change */
    {
        const fc = (ctx['lmUtil'] as { fmtCount(v: unknown, fd?: number): string }).fmtCount;
        const big = '18446744073709551615';
        const longV = { low: 3, high: 2097152, toString: () => '9007199254740995', toNumber: () => 9007199254740996 };
        lang = 'en';
        const enOk = fc(113708143) === '113,708,143' && fc(67996) === '67,996' && fc(0) === '0' && fc(null) === '0' && fc(undefined) === '0' &&
            fc(NaN) === '0' && fc('—') === '—' && fc('12x') === '—' && fc(big) === '18,446,744,073,709,551,615' &&
            fc('0009007199254740995') === '9,007,199,254,740,995' && fc(longV) === '9,007,199,254,740,995' && fc(10.8, 1) === '10.8' && fc(10, 1) === '10.0';
        lang = 'de';
        const deOk = fc(67996) === '67.996' && fc(big) === '18.446.744.073.709.551.615' && fc(10.8, 1) === '10,8';
        lang = 'fr';
        const frOk = fc(67996) === new Intl.NumberFormat('fr-u-nu-latn').format(67996) && fc(67996) !== '67996';
        lang = 'ar';
        const arLatn = fc(1234567) === new Intl.NumberFormat('ar-u-nu-latn').format(1234567) && /^[0-9,.\s  ٬]+$/.test(fc(1234567));
        const realBigInt = ctx['BigInt'];
        ctx['BigInt'] = undefined;
        lang = 'de';
        const noBigInt = fc(big) === '18.446.744.073.709.551.615';
        ctx['BigInt'] = realBigInt;
        check('#204 fmtCount: chosen-language grouping, exact uint64 digits (Long, decimal string, no BigInt), zero, missing, dash, Latin digits',
            enOk && deOk && frOk && arLatn && noBigInt, JSON.stringify({ enOk, deOk, frOk, arLatn, noBigInt }));
        const lmTOld = ctx['lmT'];
        ctx['lmT'] = (key: string, v?: unknown[]) => Array.isArray(v) ? key + '(' + v.join('|') + ')' : key;
        (ctx['application'] as Record<string, unknown>)['escapeHTML'] = (x: unknown) => String(x).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
        let filled = true;
        ctx['document'] = { body: { appendChild() {} }, getElementById: () => ({ innerHTML: filled ? 'x' : '' }) };
        const scoreBefore = ctx['_lastAllTimeScoreExact'];
        lang = 'en';
        display.call(lm, { _lmAllTimeScoreExact: '9007199254740995', gamesPlayed: 67996, highestMass: 123456, _lmMassConsumedExact: big, mostCellsEaten: 1234, longestTimeAlive: 1234 * 3600 + 65 });
        const statsEn = panel.includes('>game2.stGames</span> : 67,996<br/>') && panel.includes('>game2.stConsumed</span> : 18,446,744,073,709,551,615<br/>') &&
            panel.includes('>game2.stAllTime</span> : 9,007,199,254,740,995<br/>') && panel.includes('>game2.stHighest</span> : 123,456<br/>') &&
            panel.includes('>game2.stLongest</span> : 1,234h 01m 05s<br/>') && panel.includes('>game2.stMostCells</span> : 1,234') &&
            panel.includes('>avgMass</span> : 132,466,604,722<br/>');
        const scoreSame = ctx['_lastAllTimeScoreExact'] === '9007199254740995' && ctx['_lastAllTimeScoreExact'] !== scoreBefore;
        lang = 'de';
        langFns.forEach((fn) => fn());
        const statsDe = panel.includes('>game2.stGames</span> : 67.996<br/>') && panel.includes('>game2.stConsumed</span> : 18.446.744.073.709.551.615<br/>');
        const render = lm['renderUserInfoPanel'] as (i: object) => void;
        lang = 'en';
        render.call(lm, { accountAge: 3959, actionCounters: { potionsObtained: 12345 }, displayName: 'P' });
        /* review 7644318795 204-R03: the years are a button (tap, click, Enter: the exact days in place) whose tooltip and
         * accessible name hold the exact days */
        const ageBtn = (y: string, d: string) => panel.includes('<button type="button" class="lm-age" aria-pressed="false" title="game2.uiDays(' + d + ')" aria-label="game2.uiYears(' + y + ') (game2.uiDays(' + d + '))" data-lm-alt="game2.uiDays(' + d + ')"') &&
            panel.includes('>game2.uiYears(' + y + ')</button><br/>');
        const ageEn = panel.includes('>game2.uiAccountAge</span> : <button') && ageBtn('10.8', '3,959') && panel.includes('>game2.uiPotions</span> : 12,345<br/>');
        render.call(lm, { accountAge: 3959 * 86400, displayName: 'P' });
        const ageSecs = ageBtn('10.8', '3,959');
        /* 204-R02: days until the conversion reaches 1.0 years (365 d was "0.9 years"), in days and in seconds */
        const at = (v: number) => { render.call(lm, { accountAge: v, displayName: 'P' }); return panel; };
        const bound = at(364).includes(': game2.uiDays(364)<br/>') && at(365).includes(': game2.uiDays(365)<br/>') && !at(365).includes('uiYears(0.9)') &&
            (at(366), ageBtn('1.0', '366')) && at(365 * 86400).includes(': game2.uiDays(365)<br/>') && (at(366 * 86400), ageBtn('1.0', '366'));
        render.call(lm, { accountAge: 200, displayName: 'P' });
        const ageDays = panel.includes('>game2.uiAccountAge</span> : game2.uiDays(200)<br/>');
        /* #254 BGI-R30: Expanding Land sends seconds: an account of an hour (3600) is 0 days, not 3600 days (9.8 years) */
        lm['isLegendWorld'] = true;
        render.call(lm, { accountAge: 3600, displayName: 'P' });
        const elHour = panel.includes('>game2.uiAccountAge</span> : game2.uiDays(0)<br/>');
        render.call(lm, { accountAge: 3959 * 86400, displayName: 'P' });
        const elYears = ageBtn('10.8', '3,959');
        delete lm['isLegendWorld'];
        check('#254 BGI-R30: on Expanding Land the account age is seconds at any size (an hour: 0 days, not 3600 days)', elHour && elYears, panel.slice(0, 300));
        render.call(lm, { accountAge: 3959, displayName: 'P' });
        lang = 'de';
        langFns.forEach((fn) => fn());
        const ageDe = ageBtn('10,8', '3.959');
        filled = false; panel = '';
        langFns.forEach((fn) => fn());
        const loggedOut = panel === '';
        ctx['lmT'] = lmTOld; lang = 'en'; filled = true;
        check('#204 profile panel: grouped exact stats, years as a button with the exact days in its tooltip and name (days and seconds read as before), days until 1.0 years (364/365/366), a language change rewrites it, a logout stays empty',
            statsEn && scoreSame && statsDe && ageEn && ageSecs && ageDays && bound && ageDe && loggedOut,
            JSON.stringify({ statsEn, scoreSame, statsDe, ageEn, ageSecs, ageDays, bound, ageDe, loggedOut, panel: panel.slice(0, 400) }));
        /* 204-R04: the inspected player's window groups every count and the hours in the chosen language (string and
         * number counts alike), and an open window is written again in another language */
        {
            const sm = ctx['showUserStatsModal'] as (st: Record<string, unknown>) => void;
            lang = 'de';
            sm({ highestMass: '123456', mostCellsEaten: 23456, gamesPlayed: '67996', longestTimeAlive: 1234 * 3600 + 65, massConsumed: big, allTimeScore: '9007199254740995' });
            const card = (v: string) => modal.innerHTML.includes('>' + v + '</div>');
            const modalDe = card('123.456') && card('23.456') && card('67.996') && card('1.234h 01m 05s') && card('18.446.744.073.709.551.615');
            lang = 'en';
            const was = modal;
            langFns.forEach((fn) => fn());
            const modalEn = card('123,456') && card('67,996') && card('1,234h 01m 05s');
            check('#204 inspected stats window: highest mass, cells eaten, games (string or number) and the hours grouped in the chosen language as the other counts; an open window follows a language change',
                modalDe && modalEn, JSON.stringify({ modalDe, modalEn, same: was === modal, html: modal.innerHTML.slice(0, 600) }));
        }
    }
}
const J = (v: unknown): string => JSON.stringify(v);
const rd = (o: Record<string, unknown>, k: string): unknown => o[k];

interface SchemaEntry {
    range?: number[];
    choices?: unknown[];
    owner?: string;
    consumers?: string[];
    from?: string[];
    alias?: string;
    menu?: Record<string, string>;
}
interface SettingsMap {
    macroFeeding: number;
    profileNumber: number;
    fpsLimit: number;
    massFormat: number;
    hudBlur: number;
    showMass: boolean;
    positionClass: string;
    messageSound: string;
    videoSkinSoundLevel: number;
    multiboxAmount: number;
    virusSound: boolean;
    lbPassToast: boolean;
    mbInactive: string;
    volNotifications: number;
    audioDucking: boolean;
    volMaster: number | string;
    volChat: number;
    volGameplay: number;
    hudRelativeMass: boolean;
    hudMoveDir: boolean;
    hudEdgeTeammates: boolean;
    hudEdgeThreats: boolean;
    mergeTimer: boolean;
    mergeRings: boolean;
    showGrid: boolean;
    showTop5: boolean;
    showStats: boolean;
    autoResp: boolean;
    highDPI: boolean;
    jellyPhisycs: boolean;
    hudMergeSound: boolean;
    notificationCentre: boolean;
    onlineStatus: boolean;
    glAntialias: boolean;
    mentionNotify: boolean;
    autoHideFood: boolean;
    showMapBorders?: boolean;
    rainbowMapBorders?: boolean;
    autoHideMass?: boolean;
    oppRings?: boolean;
    bubbleInd?: boolean;
    noSkins?: boolean;
    x16Sound?: boolean;
    non16Sound?: boolean;
    tripleSplitRange?: boolean;
    lbHideBots?: boolean;
    chatShowId?: boolean;
    [key: string]: unknown;
}
interface ProfileEntry {
    nick: string;
    clanTag?: string;
    skinURL: string;
    color?: string;
    fav?: unknown;
}
interface AppSaveObj {
    loadSettings(): void;
    saveSettings(v: unknown, key: string): void;
    /* the one pending save (app-settings-storage.js) */
    _lmSettingsSaveSoon(): void;
    _lmSettingsSaveFlush(): void;
    _lmSettingsSaveT?: number | null;
}
interface AppMenuObj extends AppSaveObj {
    setSettings(k: string, v: unknown): void;
    lmPresets: Record<string, { key: string; en: string; set: Record<string, unknown> }>;
    _lmPresetUndoSync(): void;
    _lmLoadOptSounds(): void;
    _lmChoiceSync(name: string): void;
    addSliderBox(sel: string, name: string, minOrCb?: number | string, max?: number, step?: number, cb?: string): void;
    escapeHTML?(s: unknown): string;
    setProfileCount(): void;
    _lmKnobSync?: boolean;
    _lmSliderKnob(name: string): void;
    setShowTop5(): void;
    setShowStats(): void;
    toggleAutoResp(): void;
    setShowSplitInd(): void;
    [key: string]: unknown;
}
interface ProfileAppObj {
    saveSettings: AppSaveObj['saveSettings'];
    setSkinPreview(): void;
    profiling(): void;
    setProfileboxShadow(): void;
    ensureMbSlots(): void;
    setProfile(): void;
    saveProfileFields(): void;
    _lmMbSlotsLoad(adopt?: boolean, stored?: unknown): unknown;
    loadProfiles(importMode?: boolean): void;
    setProfileCount(): void;
    _lmProfileBoxHtml(i: number): string;
    _lmProfileLabels(i?: number): void;
    selectProfile?: unknown;
    selectedProfile: number;
    selectedOldProfile: number;
    mbSlots: Array<number | null>;
    setProfileCalls?: number;
    savedFields?: number;
}
interface SettingsCtx extends vm.Context {
    window: SettingsCtx;
    localStorage: {
        getItem(k: string): string | null;
        setItem(k: string, v: string): void;
        removeItem(k: string): void;
        _map: Map<string, string>;
    };
    LMEvents: {
        listen: boolean;
        _has(n: string): boolean;
        emit(n: string, d: { key: string; value: unknown }): void;
    };
    LM_SETTINGS_DEFAULTS: SettingsMap;
    LM_SETTINGS_SCHEMA: Record<string, SchemaEntry>;
    lmSettingValue: (k: string, v: unknown) => unknown;
    defaultmapsettings: SettingsMap;
    defaultSettings: Record<string, string>;
    ogario: Record<string, unknown>;
    _onEmit?: ((d: { key: string; value: unknown }) => void) | null | undefined;
    _f?: Record<string, unknown>;
    _v?: unknown;
    toastr?: { info(t: string): void; warning(t: string): void; success?(): void } | undefined;
    lmT?: ((k: string, v?: unknown[]) => string) | undefined;
    _lmSettingsUnsaved?: boolean;
    hotkeys?: Record<string, string>;
    $?: ((x?: unknown) => unknown) | undefined;
    legendmod?: Record<string, unknown>;
    _lmG1tag?: () => string;
    /* lib-guard.js _lmHooks and mergetimer.js (EVT-LIFEHOOKS D below) */
    _lmHooks?: { emit(n: string, d: unknown): void; has(n: string): boolean };
    MergeTimerController?: unknown;
    document: {
        getElementById(id: string): unknown;
        addEventListener?: () => void;
        onkeydown?: (e: unknown) => void;
        onkeyup?: (e: unknown) => void;
    };
    LMNotifications?: {
        refresh?(): void;
        soundVolume?(c: string): number;
        duckPlayback?(a: unknown, c: string, pr: Promise<unknown>): void;
        videoVolume?(v: number): number;
    } | undefined;
    Settings?: { switchOnlineStatus(): void };
    textLanguage?: Record<string, string>;
    confirm?: () => boolean;
    application?: ProfileAppObj | AppMenuObj | Record<string, unknown>;
    box?: unknown;
    drawRender?: { resizeCanvas?(): void; _lmPixi?: { renderer: Record<string, unknown>; aa?: boolean; aaGot?: boolean } | null } | undefined;
    Event?: unknown;
    lmSoundVolume(k: string): number;
    _lmVideoVol(v: number): number;
    lmGlAAPending(): boolean;
    lmGlAAState(): string;
    Notification?: { permission: string; requestPermission(): { then(ok: (r: string) => void, bad: () => void): void } };
    navigator?: { userActivation: { isActive: boolean } };
    keyBlind?: Record<string, unknown>;
    hotkeysCommand?: Record<string, { keyDown(): void; keyUp?(): void }>;
    hotkeysSetup?: { inputClassName: string; getPressedKey(e: { k: string }): string };
    addEventListener?: ((type: string, fn: () => void) => void) | undefined;
    ogarcopythelb?: Record<string, unknown>;
    lmActiveUnit?: (() => { playing: boolean; mass: number } | null) | undefined;
    setTimeout: (f: () => void, ms?: number) => number;
    clearTimeout: (id: number) => void;
}

function makeStorage() {
    const m = new Map<string, string>();
    return {
        getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
        setItem: (k: string, v: string) => { m.set(k, String(v)); },
        removeItem: (k: string) => { m.delete(k); },
        _map: m
    };
}
const ctx = { console, JSON, Math, Date, Object, Array, Number, String, isFinite, setTimeout() { return 0; }, clearTimeout() { } } as unknown as SettingsCtx;
Object.assign(ctx, hostHelpers.hostHelpers());
ctx.window = ctx;
ctx.localStorage = makeStorage();
const events: Array<[string, string, unknown]> = [];
ctx.LMEvents = {
    listen: true,
    _has(n: string) { return this.listen && n === 'settingsChange'; },
    emit(n: string, d: { key: string; value: unknown }) { events.push([n, d.key, d.value]); if (ctx._onEmit) ctx._onEmit(d); }
};
vm.createContext(ctx);
/* lmSettingNames escapes with the engine's _lmG1e and the preset row translates with its _lmMhT
 * (stats/history-badges.js, which loads first; here without its owner module, with the same output) */
const _lmHistoryBadgesSrc = _lmReadSource('LMexpress/engine/core/stats/history-badges.js');
vm.runInContext((/^function _lmG1e\(s\) \{.*$/m.exec(_lmHistoryBadgesSrc) || [''])[0], ctx);
vm.runInContext((/^function _lmMhT\(k, en\) \{.*$/m.exec(_lmHistoryBadgesSrc) || [''])[0], ctx);
vm.runInContext(mainAst.span('readLocalStorageJSON'), ctx);
vm.runInContext(mainAst.span('themePresets', 'defaultSettings'), ctx);
vm.runInContext(mainAst.span('defaultSettings', 'cimg2'), ctx);
vm.runInContext(mainAst.span('defaultmapsettings', 'profiles'), ctx);
/* setting-writer.js (loaded just after map-settings.js): lmSettingSet, the one settings writer (STATE-11),
 * and the session override layer (STATE-10) */
vm.runInContext(mainAst.span('lmSettingSet', 'window._lmCore_setting_writer'), ctx);
/* render-backend-pref.js (loaded just after map-settings.js): the renderer setting's fold, page choice and Settings change */
vm.runInContext(mainAst.span('_lmRenderBackend', 'window._lmCore_render_backend_pref'), ctx);
vm.runInContext('var profiles = [];', ctx);
const D = ctx.LM_SETTINGS_DEFAULTS, SCH = ctx.LM_SETTINGS_SCHEMA, V = ctx.lmSettingValue;

// ── the Dying Light originals deleted on 2026-12-08: the one map of old addresses (theme-presets.js
//    lmAssetAddress, used by lmThemeValue, lmSettingValue and checkSkinURL) gives every address of them that
//    saved themes, settings and profiles hold (the old template wrote customBackground, menuBg, commandSound)
//    its optimised copy, a file that exists; the originals that stay keep their address
if (groups.on()) {
    const T = ctx as unknown as { lmAssetAddress?: (v: string) => string; LM_DL_ORIGINALS?: Record<string, string>; lmThemeValue?: (k: string, v: unknown) => unknown };
    const A = T.lmAssetAddress, DLO = T.LM_DL_ORIGINALS || {}, TV = T.lmThemeValue;
    const names = Object.keys(DLO);
    const missing = names.filter((n) => !fs.existsSync(path.join(root, 'LMexpress', 'assets', DLO[n])));
    check('Dying Light: 32 deleted originals, each mapped to an optimised copy that exists', typeof A === 'function' && names.length === 32 && missing.length === 0, missing.join(', '));
    if (typeof A === 'function' && typeof TV === 'function') {
        const forms = (n: string): string[] => ['https://jimboy3100.github.io/banners/' + n, 'https://www.legendmod.ml/LMexpress/assets/icons/' + n,
            'http://legendmod.ml/banners/' + n, '/LMexpress/assets/icons/' + n, 'banners/' + n];
        const bad = names.filter((n) => forms(n).some((f) => { const out = A(f); return out.indexOf('LMexpress/assets/' + DLO[n]) < 0 || out.indexOf('assets/icons/') >= 0; }));
        check('Dying Light: the banners/ and LMexpress/assets/icons/ addresses (full, root-relative, relative) of every original give its copy', bad.length === 0, bad.join(', '));
        check('Dying Light: a saved customBackground and menuBg of the old template show the optimised backgrounds',
            TV('customBackground', 'https://jimboy3100.github.io/banners/dyinglightback8.jpg') === 'https://jimboy3100.github.io/LMexpress/assets/dyinglight/backgrounds/back8-1800.webp' &&
            TV('menuBg', 'https://jimboy3100.github.io/banners/dyinglightbackhub.jpg') === 'https://jimboy3100.github.io/LMexpress/assets/dyinglight/backgrounds/backhub-1920.webp');
        check('Dying Light: a saved commandSound of the old template plays the optimised MP3',
            V('commandSound', 'https://jimboy3100.github.io/banners/dyinglingsong2.wav') === 'https://jimboy3100.github.io/LMexpress/assets/sounds/dyinglight/command.mp3' &&
            V('messageSound', 'https://www.legendmod.ml/LMexpress/assets/icons/dyinglingsong5.mp3') === 'https://www.legendmod.ml/LMexpress/assets/sounds/dyinglight/confirm.mp3');
        check('Dying Light: the originals that stay (back12, the skin video) keep their moved address; other addresses are unchanged',
            A('https://jimboy3100.github.io/banners/dyinglightback12.jpg') === 'https://jimboy3100.github.io/LMexpress/assets/icons/dyinglightback12.jpg' &&
            A('https://jimboy3100.github.io/banners/testvideodyinglight2.mp4') === 'https://jimboy3100.github.io/LMexpress/assets/icons/testvideodyinglight2.mp4' &&
            A('https://example.com/banners/dyinglightback0.jpg') === 'https://example.com/banners/dyinglightback0.jpg' &&
            V('commandSound', 'https://example.com/s.mp3') === 'https://example.com/s.mp3');
        /* every settings save of before the 2026-11-29 move holds the shipped sounds at sounds/ (removed from the
         * site root): they were requested there and stayed silent */
        const snd = (s: string): string => V('messageSound', s) as string;
        check('Old installs: the shipped chat, command and virus sounds saved at sounds/ play from LMexpress/assets/sounds/',
            snd('https://www.legendmod.ml/sounds/notification_01.mp3') === 'https://www.legendmod.ml/LMexpress/assets/sounds/notification_01.mp3' &&
            snd('https://legendmod.ml/sounds/chat-message.mp3') === 'https://legendmod.ml/LMexpress/assets/sounds/chat-message.mp3' &&
            V('virusSoundurl', 'https://jimboy3100.github.io/sounds/sound-gunshot.mp3') === 'https://jimboy3100.github.io/LMexpress/assets/sounds/sound-gunshot.mp3' &&
            snd('https://www.legendmod.ml/sounds/dyinglight/confirm.mp3') === 'https://www.legendmod.ml/LMexpress/assets/sounds/dyinglight/confirm.mp3' &&
            snd('https://example.com/sounds/a.mp3') === 'https://example.com/sounds/a.mp3' &&
            fs.existsSync(path.join(root, 'LMexpress', 'assets', 'sounds', 'notification_01.mp3')));
    }
    /* a stored or imported theme colour is at most 60 characters (the Theme Workshop's limit): one of any
     * length of letters ("x" x 100000) or of an rgba() was kept, saved and put into the CSS */
    if (typeof TV === 'function') {
        const long = 'rgba(' + '1,'.repeat(40) + '1)';
        check('theme colour: one longer than 60 characters is refused (the default stays), colours up to 60 are kept',
            TV('mainColor', 'x'.repeat(100000)) === undefined && TV('mainColor', long) === undefined && TV('mainColor', 'a'.repeat(61)) === undefined &&
            TV('mainColor', 'rgba(255, 255, 255, 0.30000000000000004)') === 'rgba(255, 255, 255, 0.30000000000000004)' &&
            TV('mainColor', 'lightgoldenrodyellow') === 'lightgoldenrodyellow' && TV('mainColor', '#01020304') === '#01020304');
    }
}

// ── #80 AY / BD1 the one JSON reader (agar-identity.js readLocalStorageJSON): a refused read is never
//    taken as missing or broken data, so it deletes nothing; only strict callers see the read error
if (groups.on()) {
    const savedLs = ctx.localStorage, savedConsole = ctx['console'];
    const removed: string[] = [];
    const readErr = new Error('SecurityError');
    const raw: Record<string, string> = { ok: '{"a":1}', nul: 'null', bad: '{nope' };
    ctx.localStorage = {
        getItem: (k: string) => { if (k === 'blocked') throw readErr; return Object.prototype.hasOwnProperty.call(raw, k) ? raw[k] : null; },
        setItem() { }, removeItem: (k: string) => { removed.push(k); }, _map: new Map<string, string>()
    };
    ctx['console'] = { warn() { }, log() { }, error() { } };
    const R = (ctx as unknown as { readLocalStorageJSON(k: string, fb: unknown, strict?: boolean): unknown }).readLocalStorageJSON;
    const fb = { fallback: true };
    let thrown: unknown = null;
    try { R('blocked', fb, true); } catch (e) { thrown = e; }
    check('AY reader: a refused read gives the fallback and deletes nothing (two-argument callers)', R('blocked', fb) === fb && removed.length === 0);
    check('AY reader: a strict caller gets the read error itself, nothing deleted', thrown === readErr && removed.length === 0);
    check('AY reader: strict is no schema check: missing and null still give the fallback, valid JSON is parsed',
        R('missing', fb, true) === fb && R('nul', fb, true) === fb && (R('ok', fb, true) as { a: number }).a === 1 && removed.length === 0);
    check('AY reader: malformed JSON that was read is still removed (the old cleanup), strict or not',
        R('bad', fb) === fb && R('bad', fb, true) === fb && removed.join() === 'bad,bad');
    ctx.localStorage = savedLs;
    ctx['console'] = savedConsole;
}

// ── S1 the schema
check('every default is a valid value (nothing a player has by default changes)', Object.keys(D).every((k) => V(k, D[k]) === D[k]));
const numKeys = Object.keys(D).filter((k) => typeof D[k] === 'number');
const hasRule = (k: string) => Object.prototype.hasOwnProperty.call(SCH, k) && (Array.isArray(SCH[k].range) || Array.isArray(SCH[k].choices));
check('every number setting has a range or a list of choices (also those without a slider)', numKeys.every(hasRule) || (console.log('   no rule: ' + numKeys.filter((k) => !hasRule(k)).join(', ')), false));
check('the schema names only real settings of the right type', Object.keys(SCH).every((k) => k in D && (Array.isArray(SCH[k].range) ? typeof D[k] === 'number' && SCH[k].range![0] <= SCH[k].range![1] : !SCH[k].choices || Array.isArray(SCH[k].choices))));
const offStep: string[] = [];
Object.keys(SCH).forEach((k) => {
    const r = SCH[k].range;
    if (!Array.isArray(r) || !(r[2] > 0)) return;
    const n = Math.floor((r[1] - r[0]) / r[2] + 1e-9);
    for (let i = 0; i <= n; i++) { const v = Number((r[0] + i * r[2]).toFixed(6)); if (V(k, v) !== v) offStep.push(k + '=' + v + '->' + V(k, v)); }
});
check('every value a slider can show is kept exactly (no float drift: 0.35, -0.13, 1.45)', offStep.length === 0 || (console.log('   ' + offStep.slice(0, 8).join(', ')), false));
check('macroFeeding -100 -> 1 (range)', V('macroFeeding', -100) === 1);
check('profileNumber 1000000 -> 54', V('profileNumber', 1000000) === 54);
check('fpsLimit -1 -> 0 (off), 0 stays 0', V('fpsLimit', -1) === 0 && V('fpsLimit', 0) === 0);
const GONE = ['hudMergeCountdown', 'menuFpsCap', 'adaptivePerfTarget', 'adaptivePerfToasts', 'adaptivePerfRes', 'hudCellPanel', 'killFeed', 'massLossAlert', 'massLossPct', 'a11yIndicators', 'hideEventBanner',
    'rainbowBorderSpeed', 'chatHideWords', 'splitPrediction', 'lineSplitDelay', 'lineSplitGuide', 'showStopwatch', 'performanceMode', 'adaptivePerf', 'recordReplays'];
check('x16Sound / non16Sound / tripleSplitRange / lbHideBots / chatShowId: settings again, off by default, true kept', ['x16Sound', 'non16Sound', 'tripleSplitRange', 'lbHideBots', 'chatShowId'].every((k) => D[k] === false && V(k, true) === true));
check('removed settings are no settings any more (a saved value is ignored)', GONE.every((k) => !(k in D) && !(k in SCH) && V(k, true) === undefined && V(k, 30) === undefined));
check('line split: 2-4 splits per press, a saved 1 is read as 2', V('lineSplitCount', 1) === 2 && V('lineSplitCount', 4) === 4 && V('lineSplitCount', 9) === 4 && SCH['lineSplitCount'].range![0] === 2);
check('gamepadMoveCurve 100 -> 3', V('gamepadMoveCurve', 100) === 3);
check('massFormat 1.7 -> 2 (a mode, not a fraction)', V('massFormat', 1.7) === 2);
check('fractional step values snap to the slider step', V('zoomSpeedValue2', -0.134) === -0.13 && V('volMaster', 0.123) === 0.12 && V('a11yTextScale', 1.12) === 1.1 && V('a11yHudTextScale', 1.12) === 1.1 && V('gamepadTrigger', 0.93) === 0.95);
check('the top of a range that is not a whole number of steps stays reachable (gamepadTrigger 0.95)', V('gamepadTrigger', 0.95) === 0.95 && V('gamepadTrigger', 5) === 0.95);
check('zero where the range allows it', V('lineSplitHold', 0) === 0 && V('zoomSpeedValue2', 0) === 0 && V('volMaster', 0) === 0);
check('#233 Camera smoothness: default 1 (today\'s glide), 0 (no glide) to 10, steps of 0.1, out of range fitted, text and NaN refused, a slider in the zoom group',
    D['cameraSmoothness'] === 1 && V('cameraSmoothness', 0) === 0 && V('cameraSmoothness', 10) === 10 && V('cameraSmoothness', 2.34) === 2.3 &&
    V('cameraSmoothness', -3) === 0 && V('cameraSmoothness', 50) === 10 && V('cameraSmoothness', NaN) === undefined && V('cameraSmoothness', 'smooth') === undefined &&
    main.includes('this.addSliderBox(".zoomGroup", "cameraSmoothness");'));
check('NaN, Infinity, -Infinity refused (the default stays)', [NaN, Infinity, -Infinity].every((x) => V('animation', x) === undefined && V('volMaster', x) === undefined));
check('numeric strings from old saves converted and fitted, other strings refused', V('fpsLimit', '60') === 60 && V('fpsLimit', ' 65 ') === 70 && V('fpsLimit', '') === undefined && V('fpsLimit', '6O') === undefined && V('fpsLimit', true) === undefined);
const SCAN_OLD = ['scanTrick', 'scanTrickRounded', 'scanTrickOnlyWhileLMB', 'scanTrickDirections', 'scanTrickDistance', 'scanTrickRoundedDistance', 'scanTrickStatus'];
check('no Scan Trick setting is left (default, schema, value)', SCAN_OLD.every((k) => !(k in D) && !(k in SCH) && V(k, D[k] === undefined ? 1 : D[k]) === undefined && V(k, true) === undefined) || (console.log('   left: ' + SCAN_OLD.filter((k) => k in D || k in SCH).join(', ')), false));
check('the old toast position (positionClass, no menu row) is no setting: the HUD editor places the popups', V('positionClass', 'toast-top-right') === undefined);
check('settings without a slider have a range too (domination rate)', V('dominationRate', 4 / 3) === 4 / 3 && V('dominationRate', 0) === 1 && V('dominationRate', 9) === 4 && V('dominatedRate', 0.6) === 0.6);
check('booleans: "true"/"false" converted, other values refused', V('showMass', 'false') === false && V('showMass', 1) === undefined && V('showMass', true) === true);
check('free text kept, unknown keys refused', V('messageSound', 'a,b') === 'a,b' && V('messageSound', 5) === undefined && V('noSuchSetting', 1) === undefined && V('__proto__', 1) === undefined);
/* #240 (owner 2026-12-14): as many slots as profiles, so the limit reaches 54 (used up to the profile count, lmMbCapacity) */
check('maximum Multibox players 2-54 (the players Add Player may open): an old 3, 4 or 6 stays as it was, 9 and 54 are valid, 60 is 54, 1 is 2', V('multiboxAmount', 3) === 3 && V('multiboxAmount', 4) === 4 && V('multiboxAmount', 6) === 6 && V('multiboxAmount', 9) === 9 && V('multiboxAmount', 54) === 54 && V('multiboxAmount', 60) === 54 && V('multiboxAmount', 1) === 2);
check('maximum Multibox players: shipped 2 (P1 + P2), the slider range 2-54 step 1', D.multiboxAmount === 2 && J(SCH['multiboxAmount'].range) === J([2, 54, 1]) &&
    main.includes('this.addSliderBox(".multiBox", "multiboxAmount");'));

// ── S1 the import path
const impLoop = mainAst.block('_impS');
const impFn = vm.runInContext('(function (importValue) {\n' + impLoop + '\n})', ctx) as (v: { ogarioSettings: Record<string, unknown> }) => void;
const imported = { ogarioSettings: { macroFeeding: -100, fpsLimit: 'x', massFormat: 1.7, showMass: 'false', positionClass: 'toast-middle', scanTrickDirections: 8, scanTrickDistance: 20000, scanTrickRounded: false, nope: 1, profileNumber: 30, animation: Infinity } };
impFn(imported);
check('import: values fitted, unusable ones dropped (their defaults apply)', J(imported.ogarioSettings) === J({ macroFeeding: 1, massFormat: 2, showMass: false, profileNumber: 30, shortMass: true }));
const importedV = { ogarioSettings: { videoSkinSoundLevel: 0.9, volVideo: 0.5 } };
impFn(importedV);
check('import: an old export with the second video volume keeps its loudness', J(importedV.ogarioSettings) === J({ videoSkinSoundLevel: 0.45 }));
const importedR = { ogarioSettings: { recordReplays: false, showMass: false } };
impFn(importedR);
check('import: an old recordReplays false is dropped quietly (every game is recorded)', J(importedR.ogarioSettings) === J({ showMass: false }));
const importedTs = { ogarioSettings: { textScaleMode: 0, showMass: true } };
impFn(importedTs);
check('import: obsolete textScaleMode is dropped quietly and removed from schema', J(importedTs.ogarioSettings) === J({ showMass: true }) && !('textScaleMode' in D) && !SCH['textScaleMode']);

// ── S1 loading (the real loadSettings)
const app = vm.runInContext('({\n' + mainAst.span('loadSettings', 'exportSettings') + '\n})', ctx) as AppSaveObj;
ctx.ogario = {};
const saved = Object.assign({}, D, { fpsLimit: 145, massFormat: 1.7, macroFeeding: 3, hudBlur: 3, showMass: !D.showMass, positionClass: 'toast-middle', scanTrickDirections: 8, scanTrickDistance: 20000, scanTrickRounded: false, messageSound: 'spam.mp3' });
ctx.localStorage.setItem('ogarioSettings', JSON.stringify(saved));
app.loadSettings();
const S = ctx.defaultmapsettings;
check('load: off-range/off-step values fitted, invalid choice keeps the default, valid values kept', S.fpsLimit === 150 && S.massFormat === 2 && S.macroFeeding === 3 && S.showMass === !D.showMass && S.positionClass === D.positionClass && S.messageSound === 'spam.mp3');
check('HUD background blur: off (0) by default, 0-8 px, a saved value is read again', D.hudBlur === 0 && J(SCH['hudBlur'].range) === J([0, 8, 1]) && S.hudBlur === 3 && V('hudBlur', 9) === 8);
if (groups.on()) {
    interface HbStyle { id: string; textContent: string; parentNode?: unknown }
    const hb = {
        head: {
            kids: [] as HbStyle[],
            appendChild(e: HbStyle) { this.kids.push(e); e.parentNode = this; },
            removeChild(e: HbStyle) { this.kids.splice(this.kids.indexOf(e), 1); }
        },
        getElementById: (id: string) => hb.head.kids.find((e) => e.id === id) || null,
        createElement: (): HbStyle => ({ id: '', textContent: '' })
    };
    const hctx = vm.createContext({ Math, Number, document: hb, defaultmapsettings: { hudBlur: 0 }, lmSetting: testHelpers.realSettingModel().lmSetting }) as vm.Context & { defaultmapsettings: { hudBlur: number } };
    const A = vm.runInContext('({\n' + mainAst.span('applyHudBlur') + '\n})', hctx) as { applyHudBlur(): void };
    A.applyHudBlur();
    const off = hb.head.kids.length === 0;
    hctx.defaultmapsettings.hudBlur = 4; A.applyHudBlur();
    const on = hb.head.kids.length === 1 && /blur\(4px\)/.test(hb.head.kids[0].textContent);
    hctx.defaultmapsettings.hudBlur = 0; A.applyHudBlur();
    check('HUD background blur: no style at 0, a 4 px backdrop blur at 4, gone again at 0', off && on && hb.head.kids.length === 0);
}
check('load: old saved Scan Trick settings are skipped quietly', SCAN_OLD.every((k) => !(k in S)) || (console.log('   kept: ' + SCAN_OLD.filter((k) => k in S).join(', ')), false));
check('volVideo is no setting any more (no second video volume)', !('volVideo' in D) && !('volVideo' in SCH) && V('volVideo', 0.5) === undefined);
const fold = (o: Record<string, unknown>) => { ctx._f = o; vm.runInContext('lmFoldVideoVolume(_f)', ctx); return ctx._f!; };
check('fold: level x old video volume, stepped', J(fold({ videoSkinSoundLevel: 0.8, volVideo: 0.5 })) === J({ videoSkinSoundLevel: 0.4 }));
check('fold: no level stored = the default level x old volume', J(fold({ volVideo: '0.25' })) === J({ videoSkinSoundLevel: 0.25 }));
check('fold: 1, invalid or missing old volume leaves the level', J(fold({ videoSkinSoundLevel: 0.7, volVideo: 1 })) === J({ videoSkinSoundLevel: 0.7 }) && J(fold({ videoSkinSoundLevel: 0.7, volVideo: 'x' })) === J({ videoSkinSoundLevel: 0.7 }) && J(fold({ videoSkinSoundLevel: 0.7 })) === J({ videoSkinSoundLevel: 0.7 }));
check('fold: 0 mutes, as before', J(fold({ videoSkinSoundLevel: 0.7, volVideo: 0 })) === J({ videoSkinSoundLevel: 0 }));
/* #114 AC: stored / imported settings are unknown values until a check reads them. The object
 * view only says "a non-null object" (arrays included; the callers refuse arrays where they must) */
const objView = (v: unknown) => { ctx._v = v; return vm.runInContext('lmStoredObjectView(_v)', ctx) as boolean; };
check('stored settings view: objects and arrays pass, null, false, 0, empty text, text and true do not',
    objView({}) && objView([]) && objView(Object.create(null)) && [null, undefined, false, 0, '', 'x', true, 1].every((v) => objView(v) === false));
check('fold: an old video volume of another type (true, null, empty or blank text, object, array) leaves the level and goes; other keys are kept',
    [true, null, '', ' ', {}, [0.5]].every((v) => J(fold({ videoSkinSoundLevel: 0.7, volVideo: v, keepMe: { a: 1 } })) === J({ videoSkinSoundLevel: 0.7, keepMe: { a: 1 } })) &&
    J(fold({ volVideo: ' 0.5 ', keepMe: false })) === J({ keepMe: false, videoSkinSoundLevel: 0.5 }));
ctx.localStorage.setItem('ogarioSettings', JSON.stringify(Object.assign({}, saved, { videoSkinSoundLevel: 0.6, volVideo: 0.5 })));
app.loadSettings();
const reSaved = JSON.parse(ctx.localStorage.getItem('ogarioSettings')!) as Record<string, unknown>;
check('load: the old video volume folded into the level and the save rewritten without it', S.videoSkinSoundLevel === 0.3 && !('volVideo' in S) && reSaved['videoSkinSoundLevel'] === 0.3 && !('volVideo' in reSaved));
app.loadSettings();
check('load: folded only once (the next load keeps 0.3)', S.videoSkinSoundLevel === 0.3);
if (groups.on()) {
    /* #114 AC: a stored root that is no object (an array, text, a number, false, null) loads
     * nothing: the settings stay, the stored text is not rewritten and the save is not paused */
    const roots = ['[{"showMass":' + J(!S.showMass) + '}]', '"x"', '0', '7', 'false', 'null', '[]'];
    const kept = roots.every((raw) => {
        ctx.localStorage.setItem('ogarioSettings', raw);
        const before = J(S);
        app.loadSettings();
        return J(S) === before && ctx.localStorage.getItem('ogarioSettings') === raw && !(app as unknown as { _lmSettingsReadBlocked?: boolean })._lmSettingsReadBlocked;
    });
    check('load: a stored root that is no object (array, text, number, false, null) loads nothing and rewrites nothing', kept);
    ctx.localStorage.setItem('ogarioSettings', JSON.stringify(Object.assign({}, saved, { videoSkinSoundLevel: 0.3 })));
    app.loadSettings();
}
if (groups.on()) {
    const keepMb = (v: unknown) => {
        const o = Object.assign({}, saved) as Record<string, unknown>;
        if (v === undefined) delete o['multiboxAmount']; else o['multiboxAmount'] = v;
        ctx.localStorage.setItem('ogarioSettings', JSON.stringify(o));
        S.multiboxAmount = D.multiboxAmount;
        app.loadSettings();
        return [S.multiboxAmount, (JSON.parse(ctx.localStorage.getItem('ogarioSettings')!) as Record<string, unknown>)['multiboxAmount']];
    };
    const m3 = keepMb(3), m6 = keepMb(6), m0 = keepMb(undefined), mBad = keepMb('x');
    check('load: a saved maximum of 3 or 6 Multibox players is kept (also in the save), none saved or an unusable one is the shipped 2',
        J(m3) === J([3, 3]) && J(m6) === J([6, 6]) && m0[0] === 2 && m0[1] === undefined && mBad[0] === 2, J([m3, m6, m0, mBad]));
    ctx.localStorage.setItem('ogarioSettings', JSON.stringify(saved));
    app.loadSettings();
}
ctx.localStorage.setItem('ogarioSettings', JSON.stringify(Object.assign({}, saved, { reverseTrick: true })));
app.loadSettings();
check('reverseTrick is no setting: refused, and a saved "on" is skipped on load', !('reverseTrick' in D) && V('reverseTrick', true) === undefined && !('reverseTrick' in S));
check('removed sound settings are no settings any more', ['virusPopSound', 'virusEatSound'].every((k) => !(k in D) && !(k in SCH) && V(k, true) === undefined));
check('the leaderboard pass toast is a setting again, off by default', D.lbPassToast === false && V('lbPassToast', true) === true);
const lfold = (o: Record<string, unknown>) => { ctx._f = o; vm.runInContext('lmFoldLegacySettings(_f)', ctx); return ctx._f!; };
check('fold: pop or eat sound on turns the virus sound on', lfold({ virusSound: false, virusPopSound: true })['virusSound'] === true && lfold({ virusEatSound: true })['virusSound'] === true);
check('fold: old saved "true" / "false" strings: "true" turns the virus sound on, "false" leaves it', lfold({ virusSound: false, virusPopSound: 'true' })['virusSound'] === true &&
    lfold({ virusEatSound: 'true' })['virusSound'] === true && J(lfold({ virusSound: false, virusPopSound: 'false', virusEatSound: 'false' })) === J({ virusSound: false }));
check('AgarTool team is always on (owner 2026-12-14): no agarToolTeam setting; an old saved or imported switch (on or off) is dropped quietly',
    !Object.prototype.hasOwnProperty.call(D, 'agarToolTeam') && J(lfold({ agarToolTeam: true, showMass: true })) === J({ showMass: true }) && J(lfold({ agarToolTeam: 'false' })) === J({}) &&
    vm.runInContext('lmFoldLegacySettings({ agarToolTeam: false })', ctx) === true);
check('Agarbot.ovh team is always on (owner 2026-12-14): no ovhTeam setting or schema entry; an old saved, imported or profile switch (on or off) is dropped quietly',
    !Object.prototype.hasOwnProperty.call(D, 'ovhTeam') && !Object.prototype.hasOwnProperty.call(SCH, 'ovhTeam') &&
    J(lfold({ ovhTeam: true, showMass: true })) === J({ showMass: true }) && J(lfold({ ovhTeam: 'false' })) === J({}) &&
    vm.runInContext('lmFoldLegacySettings({ ovhTeam: false })', ctx) === true);
check('fold: both off keep the virus sound as it was, the old keys go', J(lfold({ virusSound: false, virusPopSound: false, virusEatSound: false })) === J({ virusSound: false }) && J(lfold({ virusSound: true, virusPopSound: false })) === J({ virusSound: true }));
ctx.localStorage.setItem('ogarioSettings', JSON.stringify(Object.assign({}, saved, { virusSound: false, virusPopSound: true, audioDucking: true, volNotifications: 0.2, lbPassToast: true })));
app.loadSettings();
const reSaved2 = JSON.parse(ctx.localStorage.getItem('ogarioSettings')!) as Record<string, unknown>;
check('load: an old save with the pop sound on has the virus sound on, the old keys are not loaded, the pass toast is read', S.virusSound === true && !('virusPopSound' in reSaved2) && !('virusPopSound' in S) && S.lbPassToast === true);
S.lbPassToast = D.lbPassToast;
/* Accessory physics (#208): on by default since 2026-12-13; an older save's off (the old default) is turned on once
 * (lmFoldAccessoryOn, mark _accPhysOn), a later off of the player is kept */
check('Accessory physics: on by default, with its one-time mark', D['accessoryPhysics'] === true && D['_accPhysOn'] === true);
check('fold: an older set (no mark) with Accessory physics off ("false" too) gets it on and the mark; on, absent or marked is left',
    J(lfold({ accessoryPhysics: false })) === J({ accessoryPhysics: true, _accPhysOn: true }) && J(lfold({ accessoryPhysics: 'false' })) === J({ accessoryPhysics: true, _accPhysOn: true }) &&
    J(lfold({ accessoryPhysics: true })) === J({ accessoryPhysics: true }) && J(lfold({ showMass: true })) === J({ showMass: true }) &&
    J(lfold({ accessoryPhysics: false, _accPhysOn: true })) === J({ accessoryPhysics: false, _accPhysOn: true }));
if (groups.on()) {
    const old: Record<string, unknown> = Object.assign({}, saved, { accessoryPhysics: false });
    delete old['_accPhysOn'];
    ctx.localStorage.setItem('ogarioSettings', JSON.stringify(old));
    app.loadSettings();
    const accOn = S['accessoryPhysics'], accStored = JSON.parse(ctx.localStorage.getItem('ogarioSettings')!) as Record<string, unknown>;
    ctx.localStorage.setItem('ogarioSettings', JSON.stringify(Object.assign({}, saved, { accessoryPhysics: false })));
    app.loadSettings();
    const accKept = S['accessoryPhysics'];
    check('load: an older save with Accessory physics off loads it on once (saved with the mark); a marked save keeps the player\'s off',
        accOn === true && accStored['accessoryPhysics'] === true && accStored['_accPhysOn'] === true && accKept === false, J([accOn, accStored['accessoryPhysics'], accStored['_accPhysOn'], accKept]));
    ctx.localStorage.setItem('ogarioSettings', JSON.stringify(saved));
    app.loadSettings();
}
check('Inactive players: Keep moving by default (as the shipped switches: keep moving on, freeze off), choices target / move / stay only',
    D.mbInactive === 'move' && J(SCH['mbInactive'].choices) === J(['target', 'move', 'stay']) && V('mbInactive', 'stay') === 'stay' && V('mbInactive', 'target') === 'target' &&
    V('mbInactive', 'freeze') === undefined && V('mbInactive', true) === undefined && V('mbInactive', 'Target') === undefined);
check('Inactive players: the old switches are no settings any more (readable only by the fold)', ['multiKeepMoving', 'mbFreeze'].every((k) => !(k in D) && !(k in SCH) && V(k, true) === undefined));
check('Inactive players: one dropdown in Settings > MultiBox (Move to last target, Keep moving, Stay still), the old switches gone from it',
    main.includes('this.addChoiceBox(".multiBox", "mbInactive");') && J(SCH['mbInactive'].menu) === J({ target: 'settings.mbInactiveTarget', move: 'settings.mbInactiveMove', stay: 'settings.mbInactiveStay' }) &&
    !/addOptions\(\[[^\]]*"(multiKeepMoving|mbFreeze)"/.test(main));
/* #253 Workstream D: a dropdown's options are its setting's menu in the schema (one declaration): every offered value
 * is a valid value, every dropdown the menu builds has a menu, and lmSetting(key) is the one model (fit = lmSettingValue,
 * saved = the player's value, effective = the live one) */
if (groups.on()) {
    const menus = Object.keys(SCH).filter((k) => SCH[k]!.menu);
    const badVal = menus.filter((k) => Object.keys(SCH[k]!.menu!).some((v) => {
        const typed = typeof (D as Record<string, unknown>)[k] === 'number' ? Number(v) : v;
        return V(k, typed) !== typed;
    }));
    const badText = menus.filter((k) => Object.values(SCH[k]!.menu!).some((x) => !/^(settings|pkg)\.[\w.]+$/.test(x)));
    const calls = Array.from(main.matchAll(/addChoiceBox\("[^"]+", "(\w+)"([^)]*)\)/g), (m) => [m[1]!, m[2]!] as const);
    const noMenu = calls.filter((c) => menus.indexOf(c[0]) < 0 || c[1] !== '').map((c) => c[0]);
    const model = vm.runInContext('(function () { var s = lmSetting("massFormat"), n = lmSetting("noSuchSetting"); return [n === null, s === lmSetting("massFormat"), s.fit("2") === lmSettingValue("massFormat", "2"), s.fit(9), s.def === LM_SETTINGS_DEFAULTS.massFormat, JSON.stringify(s.range), s.saved() === lmSettingsUserView().massFormat, s.effective() === defaultmapsettings.massFormat, JSON.stringify(lmSetting("renderBackend").menuEntries().map(function (e) { return e[0]; })), s.orDefault("x") === s.def, lmSetting("hudBlur").orDefault(99), lmSetting("obsStatsBg").orDefault("url(x)")]; })()', ctx) as unknown[];
    check('#253 D: dropdowns from the schema menu (' + menus.length + ' settings, ' + calls.length + ' dropdowns): valid values, text keys, every dropdown declared; lmSetting is the one setting model',
        menus.length >= 12 && calls.length >= 12 && !badVal.length && !badText.length && !noMenu.length &&
        J(model) === J([true, true, true, 3, true, '[1,3,1]', true, true, '["auto","webgl","canvas"]', true, 8, 'green']), J([badVal, badText, noMenu, model]));
}
if (groups.on()) {
    const keep = S.mbInactive;
    const mode = (v: unknown) => { if (v === undefined) delete (S as Record<string, unknown>)['mbInactive']; else (S as Record<string, unknown>)['mbInactive'] = v; return vm.runInContext('lmMbInactiveMode() + "/" + lmMbInactiveMoves()', ctx); };
    const got = ['target', 'move', 'stay', 'freeze', undefined, true].map(mode);
    S.mbInactive = keep;
    check('Inactive players: lmMbInactiveMode reads target / move / stay, anything else is move; lmMbInactiveMoves is false only for stay',
        J(got) === J(['target/true', 'move/true', 'stay/false', 'move/true', 'move/true', 'move/true']), J(got));
}
if (groups.on()) {
    const mi = (o: Record<string, unknown>) => lfold(o)['mbInactive'];
    const rows: Array<[Record<string, unknown>, string]> = [
        [{ multiKeepMoving: true, mbFreeze: false }, 'move'], [{ multiKeepMoving: false, mbFreeze: false }, 'stay'],
        [{ multiKeepMoving: true, mbFreeze: true }, 'stay'], [{ multiKeepMoving: false, mbFreeze: true }, 'stay'],
        [{ multiKeepMoving: true }, 'move'], [{ multiKeepMoving: 'false' }, 'stay'], [{ mbFreeze: true }, 'stay'], [{ mbFreeze: 'false' }, 'move']
    ];
    const got = rows.map((r) => mi(Object.assign({}, r[0])));
    check('fold: keep moving only with Keep moving on and Freeze off; both on held (Stay still); a missing old key counts as its default',
        J(got) === J(rows.map((r) => r[1])) || (console.log('   ' + J(got)), false));
    check('fold: the old keys go, other keys stay', J(lfold({ multiKeepMoving: false, mbFreeze: true, showMass: true })) === J({ showMass: true, mbInactive: 'stay' }));
    check('fold: a valid mbInactive wins over stray old keys, an unusable one is replaced',
        J(lfold({ mbInactive: 'move', mbFreeze: true })) === J({ mbInactive: 'move' }) && J(lfold({ mbInactive: 'x', mbFreeze: true })) === J({ mbInactive: 'stay' }));
    check('fold: a set without the old keys is untouched', J(lfold({ mbInactive: 'stay' })) === J({ mbInactive: 'stay' }) && !('mbInactive' in lfold({ showMass: true })));
}
for (const [old, want] of [[{ multiKeepMoving: true, mbFreeze: true }, 'stay'], [{ multiKeepMoving: false, mbFreeze: false }, 'stay'], [{ multiKeepMoving: true, mbFreeze: false }, 'move']] as Array<[Record<string, boolean>, string]>) {
    const o = Object.assign({}, saved, old) as Record<string, unknown>;
    delete o['mbInactive'];
    ctx.localStorage.setItem('ogarioSettings', JSON.stringify(o));
    S.mbInactive = want === 'move' ? 'stay' : 'move';
    app.loadSettings();
    const re = JSON.parse(ctx.localStorage.getItem('ogarioSettings')!) as Record<string, unknown>;
    check('load: an old save with ' + J(old) + ' plays ' + want + ', the save rewritten without the old keys',
        S.mbInactive === want && re['mbInactive'] === want && !('multiKeepMoving' in re) && !('mbFreeze' in re) && !('multiKeepMoving' in S) && !('mbFreeze' in S));
}
if (groups.on()) {
    const o = Object.assign({}, saved) as Record<string, unknown>;
    delete o['mbInactive'];
    ctx.localStorage.setItem('ogarioSettings', JSON.stringify(o));
    S.mbInactive = D.mbInactive;
    app.loadSettings();
    check('load: a save from before without either old key keeps the default (Keep moving)', S.mbInactive === 'move' && !('mbInactive' in JSON.parse(ctx.localStorage.getItem('ogarioSettings')!)));
}
if (groups.on()) {
    const impOld = { ogarioSettings: { multiKeepMoving: true, mbFreeze: true, showMass: false } };
    impFn(impOld);
    const impNew = { ogarioSettings: { mbInactive: 'stay' } }, impBad = { ogarioSettings: { mbInactive: 'freeze' } };
    impFn(impNew);
    impFn(impBad);
    check('import: an old export with both switches on is Stay still, the old keys dropped; a new one is kept, an unusable choice dropped',
        J(impOld.ogarioSettings) === J({ showMass: false, mbInactive: 'stay' }) && J(impNew.ogarioSettings) === J({ mbInactive: 'stay' }) && J(impBad.ogarioSettings) === J({}));
}
ctx.localStorage.setItem('ogarioSettings', JSON.stringify(Object.assign({}, saved, { virusSound: false, virusPopSound: true, audioDucking: true, volNotifications: 0.2, lbPassToast: true })));
app.loadSettings();
S.lbPassToast = D.lbPassToast;
if (groups.on()) {
    const src = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
    const a = src.indexOf('            /* optional: toast when you move up 1-3 places while playing'), b = src.indexOf('            application.displayLeaderboard(teamText, text);', a);
    const toasts: string[] = [];
    const pctx = {
        defaultmapsettings: { lbPassToast: true }, window: { toastr: true }, toastr: { info: (m: string) => toasts.push(m) }, application: { escapeHTML: (s: string) => s },
        me: { leaderboard: [{ nick: 'A' }, { nick: 'B' }, { nick: 'C' }, { nick: 'D' }, { nick: 'E' }, { nick: 'F' }, { nick: 'G' }], playerPosition: 0, play: true, _connectSeq: 1 }
    } as unknown as vm.Context & { defaultmapsettings: { lbPassToast: boolean }; me: { leaderboard: Array<{ nick: string }>; playerPosition: number; play: boolean; _connectSeq?: number } };
    vm.createContext(pctx);
    const step = (pos: number, play?: boolean): void => { pctx.me.playerPosition = pos; pctx.me.play = play !== false; vm.runInContext('(function () { ' + src.slice(a, b) + ' }).call(me)', pctx); };
    step(6); step(5); step(5); step(1); step(3, false); step(2);
    check('pass toast: one toast per climb of 1-3 places while playing (not for a jump of 4, not right after not playing)', a > 0 && b > a && toasts.length === 1 && toasts[0] === '\u25B2 #5 (F)');
    step(8); pctx.me._connectSeq = 2; step(6); step(5);
    check('pass toast: no toast for the first board of a new connection (#8 before, #6 after), the next climb toasts', toasts.length === 2 && toasts[1] === '▲ #5 (F)');
    pctx.defaultmapsettings.lbPassToast = false; step(6); step(5);
    check('pass toast off: nothing', toasts.length === 2);
}
check('sound mixer: the notification sounds volume (1) and audio ducking (off) are settings again, a saved value is read', D.volNotifications === 1 && D.audioDucking === false && J(SCH['volNotifications'].range) === J([0, 1, 0.01]) && S.audioDucking === true && S.volNotifications === 0.2);
vm.runInContext(mainAst.span('_lmVol01', 'checkIfPlayerIsInView'), ctx);
S.volMaster = 0.5; S.volChat = 0.4; S.volGameplay = 1;
check('sound volume: own volume x master; other sounds the master only; video level x master', Math.abs(ctx.lmSoundVolume('volChat') - 0.2) < 1e-12 && ctx.lmSoundVolume('volGameplay') === 0.5 && ctx.lmSoundVolume('') === 0.5 && Math.abs(ctx._lmVideoVol(0.8) - 0.4) < 1e-12);
S.volMaster = 'x'; S.volChat = 7;
check('sound volume: a bad value counts as 1, kept inside 0..1', ctx.lmSoundVolume('volChat') === 1 && ctx._lmVideoVol(3) === 1 && ctx._lmVideoVol(NaN) === 0);
if (groups.on()) {
    const psAt = main.search(/\n {8}playSound\(audio\) \{\r?\n/) + 1, psEnd = main.indexOf('        /* ─── §4.20 Targeting', psAt);
    interface SoundObj { volume: number; currentTime: number; played?: boolean; pause(): void; play(): Promise<void> }
    interface SoundApp {
        messageSound: SoundObj; commandSound: SoundObj; virusSoundurl: SoundObj; _lmOptSoundCache: { x16: SoundObj };
        _lmSoundChannel(a: SoundObj): string;
        playSound(a: SoundObj): void;
    }
    const P = vm.runInContext('({\n' + main.slice(psAt, psEnd) + '\n})', ctx) as SoundApp;
    const au = (): SoundObj => ({ volume: 1, currentTime: 5, pause() { }, play() { this.played = true; return Promise.resolve(); } });
    P.messageSound = au(); P.commandSound = au(); P.virusSoundurl = au(); P._lmOptSoundCache = { x16: au() };
    const chans = [P.messageSound, P.commandSound, P.virusSoundurl, P._lmOptSoundCache.x16, au()].map((x) => P._lmSoundChannel(x));
    S.volMaster = 1; S.volChat = 0.5; S.volNotifications = 0.25;
    ctx.LMNotifications = undefined;
    const a1 = au(), a2 = P.messageSound;
    P.playSound(a1); P.playSound(a2);
    const noMod = a1.volume === 0.25 && a2.volume === 0.5 && a1.played && a1.currentTime === 0;
    const asked: string[] = [], ducked: Array<[string, boolean]> = [];
    ctx.LMNotifications = { soundVolume(c: string) { asked.push(c); return 0.7; }, duckPlayback(_a: unknown, c: string, pr: Promise<unknown>) { ducked.push([c, !!(pr && pr.then)]); }, videoVolume(v: number) { return v / 2; } };
    const a3 = P.commandSound; P.playSound(a3);
    const withMod = a3.volume === 0.7 && J(asked) === J(['commands']) && J(ducked) === J([['commands', true]]) && ctx._lmVideoVol(0.8) === 0.4;
    ctx.LMNotifications = undefined; S.volChat = 1; S.volNotifications = 1;
    check('sound mixer: channels chat / commands / gameplay / notifications; without the module the channel volume x master, with it the mixer and ducking', J(chans) === J(['chat', 'commands', 'gameplay', 'gameplay', 'notifications']) && noMod && withMod);
}
ctx.localStorage.setItem('ogarioSettings', JSON.stringify(Object.assign({}, saved, { timeFormat: 2 })));
app.loadSettings();
check('timeFormat is no setting: refused, and a saved value is skipped on load', !('timeFormat' in D) && V('timeFormat', 2) === undefined && !('timeFormat' in S));
if (groups.on()) {
    const csrc = mainAst.span('displayTime');
    const cctx = { defaultmapsettings: { showTime: true, timeFormat: 2 }, $() { return { hide() { } }; }, setInterval() { return 1; }, clearInterval() { }, Date: function () { return { toLocaleString: () => 'DATE+TIME', toLocaleTimeString: () => 'TIME', getHours: () => 1, getMinutes: () => 2, getSeconds: () => 3 }; } } as unknown as vm.Context;
    vm.createContext(cctx);
    const clock = vm.runInContext('({' + csrc.trim().replace(/,\s*$/, '') + '})', cctx) as { timeHUD: { textContent?: string }; _lmClockClear(): void; displayTime(): void };
    clock.timeHUD = {}; clock._lmClockClear = function () { };
    clock.displayTime();
    check('clock: one format, the browser date and time, also with an old saved format', clock.timeHUD.textContent === 'DATE+TIME');
    /* 115 G13: a hidden tab's tick writes nothing; a tick places the clock (a layout read) only on its
     * first show, without a size watch, when marked, when its base top or its inline place changed or a
     * HUD layout owns the leaderboard or the minimap; otherwise it only writes the time */
    const ticks: Array<() => void> = [], doc = { hidden: false }, win: Record<string, unknown> = { _lmClockTop: 40 };
    const cctx2 = Object.assign({}, cctx, { setInterval(f: () => void) { ticks.push(f); return 1; }, document: doc, window: win }) as unknown as vm.Context;
    vm.createContext(cctx2);
    type Clock2 = { timeHUD: { textContent?: string; style: { top: string; right: string } }; _lmClockClear(): void; displayTime(): void;
        _lmLbFitRo?: unknown; _lmClockDirty?: boolean; _lmClockBase?: unknown; _lmClockTopW?: string; _lmClockRightW?: string };
    const c2 = vm.runInContext('({' + csrc.trim().replace(/,\s*$/, '') + '})', cctx2) as Clock2;
    let places = 0;
    c2.timeHUD = { style: { top: '', right: '' } };
    c2._lmLbFitRo = {};
    c2._lmClockClear = function (this: Clock2) { places++; this.timeHUD.style.top = '12px'; this._lmClockDirty = false; this._lmClockBase = win['_lmClockTop']; this._lmClockTopW = '12px'; this._lmClockRightW = ''; };
    c2.displayTime();
    const tick = (): number => { const p0 = places; ticks[0]!(); return places - p0; };
    const seq = [tick(), tick()];
    doc.hidden = true; c2.timeHUD.textContent = 'old'; seq.push(tick()); const hiddenText = c2.timeHUD.textContent; doc.hidden = false;
    win['_lmClockTop'] = 50; seq.push(tick(), tick());
    c2.timeHUD.style.top = '7px'; seq.push(tick());
    c2._lmClockDirty = true; seq.push(tick());
    win['LMHudEditor'] = { owns: (id: string) => id === 'minimap' }; seq.push(tick(), tick()); delete win['LMHudEditor'];
    c2._lmLbFitRo = undefined; seq.push(tick(), tick());
    check('clock tick (115 G13): placed on the first show (' + places + ' placings), then only when needed; nothing while hidden (' + seq.join('') + ')',
        ticks.length === 1 && places === 8 && seq.join('') === '00010111111' && hiddenText === 'old' && c2.timeHUD.textContent === 'DATE+TIME', seq.join(''));
    /* the clock's place: in the gap below the leaderboard (with its Players / Bots line and action row),
     * above the minimap's rows; next to the minimap when the gap is too small; its own top without a
     * leaderboard above it */
    const rect = (l: number, t: number, w: number, h: number) => ({ left: l, top: t, right: l + w, bottom: t + h, width: w, height: h });
    const pl = { lb: rect(1000, 10, 200, 550) as ReturnType<typeof rect> | null };
    const clockEl = { style: { display: '', top: '', right: '' }, offsetHeight: 20, getClientRects: () => [1], getBoundingClientRect: () => rect(1000, 0, 200, 20) };
    const mmEl: { firstElementChild: unknown; getClientRects(): number[]; getBoundingClientRect(): ReturnType<typeof rect> } = { firstElementChild: null, getClientRects: () => [1], getBoundingClientRect: () => rect(1000, 600, 200, 200) };
    const lbEl = { getClientRects: () => (pl.lb ? [1] : []), getBoundingClientRect: () => pl.lb };
    const pwin: Record<string, unknown> = { _lmClockTop: 530, innerWidth: 1210 };
    const cctx3 = { window: pwin, document: { getElementById: (id: string) => (id === 'minimap-hud' ? mmEl : id === 'leaderboard-hud' ? lbEl : null) }, Math } as unknown as vm.Context;
    vm.createContext(cctx3);
    const c3 = vm.runInContext('({' + mainAst.span('_lmClockClear').trim().replace(/,\s*$/, '') + ',' + mainAst.span('_lmMmRowsTop').trim().replace(/,\s*$/, '') + '})', cctx3) as { timeHUD: typeof clockEl; _lmClockClear(): void };
    c3.timeHUD = clockEl;
    const place = (lb: ReturnType<typeof rect> | null, base: number): string => { pl.lb = lb; pwin['_lmClockTop'] = base; clockEl.style.right = ''; c3._lmClockClear(); return clockEl.style.top + '|' + clockEl.style.right; };
    const places3 = [place(rect(1000, 10, 200, 550), 530), place(rect(1000, 10, 200, 570), 530), place(null, 530), place(null, 590), place(rect(0, 10, 200, 580), 530)];
    /* a shortcut row wider than the minimap: the clock beside them goes left of the row too */
    mmEl.firstElementChild = { offsetTop: -24, nextElementSibling: null, getClientRects: () => [1], getBoundingClientRect: () => rect(900, 576, 300, 22) };
    places3.push(place(rect(1000, 10, 200, 550), 530), place(rect(1000, 10, 200, 530), 530));
    mmEl.firstElementChild = null;
    /* a HUD layout that places the clock (Edit HUD > Time moved or resized) keeps its place; a layout that
     * places only other boxes leaves the clock in the gap */
    clockEl.style.top = '77px';
    pwin['LMHudEditor'] = { owns: (id: string) => id === 'time' };
    const custom = place(rect(1000, 10, 200, 550), 530);
    pwin['LMHudEditor'] = { owns: (id: string) => id === 'minimap' };
    const other = place(rect(1000, 10, 200, 550), 530);
    delete pwin['LMHudEditor'];
    /* the editor frames the clock where its owner puts it (hudeditor-ui measure runs _lmClockClear first) */
    const heUi = fs.readFileSync(path.join(root, 'LMexpress/modules/hudeditor-ui.ts'), 'utf8');
    const framed = /if \(comp\.id === 'time'\) placeClock\(\);\s*var r = el\.getBoundingClientRect\(\)/.test(heUi) && /(visibility', 'hidden', 'important'\)|back\.push\(unhide\(el, [^\n]*\)\));\s*if \(comp\.id === 'time'\) placeClock\(\);/.test(heUi);
    check('clock place: below the leaderboard, beside the minimap without room, its own top without a leaderboard above it; a layout Time place wins; Edit HUD frames the default place (' + places3.join(' ') + ' ' + custom + ' ' + other + ')',
        J(places3) === J(['564px|', '600px|216px', '530px|', '576px|', '530px|', '600px|316px', '544px|']) && custom === '77px|' && other === '564px|' && framed, places3.join(' ') + ' ' + custom + ' ' + other + ' ' + framed);
}
ctx.localStorage.setItem('ogarioSettings', JSON.stringify(Object.assign({}, saved, { recordReplays: false })));
app.loadSettings();
check('recordReplays is no setting: a saved false is skipped on load', !('recordReplays' in D) && !('recordReplays' in S));
ctx.localStorage.setItem('ogarioSettings', JSON.stringify(Object.assign({}, saved, { personalBests: false })));
app.loadSettings();
check('personalBests is no setting: refused, and a saved value is skipped on load', !('personalBests' in D) && V('personalBests', true) === undefined && !('personalBests' in S));
ctx.localStorage.setItem('ogarioSettings', JSON.stringify(Object.assign({}, saved, { zoomSmooth: 40 })));
app.loadSettings();
check('zoomSmooth is no setting: refused, and a saved value is skipped on load', !('zoomSmooth' in D) && !('zoomSmooth' in SCH) && V('zoomSmooth', 40) === undefined && !('zoomSmooth' in S));
if (groups.on()) {
    const zsrc = mainAst.symbol('setScale');
    const zctx = { defaultmapsettings: { zoomSmooth: 40 }, LM: {} as { viewScale?: number } };
    vm.createContext(zctx);
    const cam = vm.runInContext('({' + zsrc + ',\n' + mainAst.symbol('_lmScaleCap') + '})', zctx) as { getTargetScale(): number; scale: number; _lmFrameF: number; setScale(a: number, b: number): void };
    cam.getTargetScale = () => 2; cam.scale = 1; cam._lmFrameF = 1;
    cam.setScale(0, 1);
    const at60 = cam.scale;
    cam.scale = 1; cam._lmFrameF = 0.5; cam.setScale(0, 1); cam.setScale(0, 1);
    check('zoom glide: (9*scale + target)/10 per 60 fps frame whatever an old save had, the same over two 120 fps frames', Math.abs(at60 - 1.1) < 1e-12 && Math.abs(cam.scale - 1.1) < 1e-12 && zctx.LM.viewScale === cam.scale);
}
/* #116 B3: Auto zoom moves only on finite positive numbers. Every valid own size, zoom, fit and frame
 * factor gives the zoom of the formula before (exact), an own size of 0, below 0, NaN or infinite keeps
 * the scale (it went to the closest zoom, or NaN for good) and is one fault of the ring per episode */
if (groups.on()) {
    const zc = { LM: { autoZoom: true, play: true, serverType: 'agario', scale: 0.3, viewScale: 0.7 }, multiboxPlayerEnabled: null, faults: [] as string[], z: 1 } as
        { LM: { autoZoom: boolean; play: boolean; serverType: string; scale: number; viewScale: number }; faults: string[]; z: number; window?: unknown };
    zc.window = zc;
    vm.createContext(zc);
    vm.runInContext('function lmFmFault(kind) { faults.push(kind); }', zc);
    const cam = vm.runInContext('({' + mainAst.symbol('getTargetScale') + ',\n' + mainAst.symbol('setScale') + ',\n' + mainAst.symbol('_lmScaleCap') + ',\ngetZoom() { return z; } })', zc) as
        { scale: number; _lmFrameF: number; getTargetScale(size: number, unit?: boolean): number; setScale(size: number, fit: number, unit?: boolean): void };
    let same = 0, n = 0;
    for (const size of [1, 64, 65, 100, 250, 500, 1000, 10000]) for (const zoom of [0.2, 1, 3]) for (const fit of [0.8, 0.95, 1]) for (const f of [0, 0.5, 1, 2, 6]) {
        zc.z = zoom; cam.scale = 0.7; cam._lmFrameF = f;
        const t = Math.pow(Math.min(64 / size, 1), 0.4) * zoom * fit, k = 1 - Math.pow(fit < 1 && t < 0.7 ? 1 / 3 : 0.9, f);
        cam.setScale(size, fit);
        n++;
        if (cam.getTargetScale(size) === Math.pow(Math.min(64 / size, 1), 0.4) * zoom && cam.scale === 0.7 + (t - 0.7) * k && zc.LM.viewScale === cam.scale) same++;
    }
    zc.z = 1; cam._lmFrameF = 1;
    let kept = 0;
    for (const bad of [0, -1, NaN, Infinity, -Infinity]) { cam.scale = 0.7; cam.setScale(bad, 1); if (cam.scale === 0.7 && zc.LM.viewScale === 0.7) kept++; }
    const episode = zc.faults.join();
    cam.setScale(100, 1);
    cam.scale = NaN; zc.LM.viewScale = 0.5; cam.setScale(100, 1);
    const restarted = cam.scale === 0.5 + (Math.pow(0.64, 0.4) - 0.5) * (1 - Math.pow(0.9, 1));
    check('#116 B3: Auto zoom exactly as before for ' + n + ' valid size / zoom / fit / frame inputs; an invalid own size keeps the scale (one fault per episode); a NaN scale restarts from the last valid one',
        same === n && kept === 5 && episode === 'camera-size-invalid' && restarted && zc.faults.join() === 'camera-size-invalid,camera-scale-invalid', same + '/' + n + ' ' + kept + ' ' + zc.faults.join());
    /* #116 B4: in the developer mode a valid target or scale that changes by more than 1.5 times in a
     * frame is one 'camera-jump' per episode with its camera; the zoom itself as with it off */
    vm.runInContext('var dev = false, snaps = []; function lmFmDevOn() { return dev; } lmFmFault = function (kind, s, g, r, a, b, c, d, cam) { faults.push(kind); if (cam) snaps.push(cam); };', zc);
    const jc = vm.runInContext('({' + mainAst.symbol('getTargetScale') + ',\n' + mainAst.symbol('setScale') + ',\n' + mainAst.symbol('_lmScaleCap') + ',\n' + mainAst.symbol('_lmCamJumpNote') +
        ',\ngetZoom() { return z; }, canvasWidth: 1920, canvasHeight: 1080, camX: 5, camY: 6, _lmPixi: null })', zc) as
        { scale: number; _lmFrameF: number; _lmCamJ?: unknown; setScale(size: number, fit: number): void };
    const zcx = zc as unknown as { dev: boolean; snaps: Record<string, number | string>[]; LM: { zoomValue?: number; playerMass?: number } };
    const run = (dev: boolean): string => {
        zcx.dev = dev; zc.faults.length = 0; zcx.snaps.length = 0; zc.z = 1; zcx.LM.zoomValue = 1; zcx.LM.playerMass = 2500; jc.scale = 0.7; jc._lmFrameF = 1; jc._lmCamJ = null;
        const out: number[] = [];
        /* a steady size, a sudden size drop (target x1.74: 500 -> 125), held, then the wheel (x2) */
        for (const size of [500, 500, 500, 125, 125, 125]) { jc.setScale(size, 1); out.push(jc.scale); }
        zc.z = 2; zcx.LM.zoomValue = 2; jc.setScale(125, 1); out.push(jc.scale);
        return out.join();
    };
    const off = run(false), offFaults = zc.faults.length + zcx.snaps.length, offRec = jc._lmCamJ;
    const on = run(true), s0 = zcx.snaps[0] || {}, onFaults = zc.faults.join(), onSnaps = zcx.snaps.length, w2 = (zcx.snaps[1] || {})['zoom1'];
    zcx.dev = false; jc.setScale(125, 1);
    check('#116 B4: developer mode: a sudden valid zoom change is one camera-jump per episode with its snapshot (sizes, mass, targets, scales, wheel, canvas, fit, centre, backend, pixel ratio); none and no record when off; the zoom unchanged',
        off === on && offFaults === 0 && offRec === null && jc._lmCamJ === null && onFaults === 'camera-jump,camera-jump' && onSnaps === 2 &&
        s0['size0'] === 500 && s0['size1'] === 125 && s0['mass'] === 2500 && s0['target1'] === Math.pow(64 / 125, 0.4) && s0['target0'] === Math.pow(64 / 500, 0.4) &&
        s0['zoom0'] === 1 && s0['zoom1'] === 1 && s0['fit'] === 1 && s0['camX'] === 5 && s0['w1'] === 1920 && s0['backend'] === 'canvas2d' && s0['dpr'] === 1 && w2 === 2,
        onFaults + ' ' + JSON.stringify(s0));
}
ctx.localStorage.setItem('ogarioSettings', JSON.stringify(Object.assign({}, saved, { a11yIndicators: true, hudRelativeMass: false, menuFpsCap: true, massLossAlert: true, massLossPct: 40, hudMoveDir: true, hudEdgeThreats: true, adaptivePerfTarget: 120, hudCellPanel: true, killFeed: true, hideEventBanner: true, showStopwatch: true })));
app.loadSettings();
const reSaved3 = JSON.parse(ctx.localStorage.getItem('ogarioSettings')!) as Record<string, unknown>;
check('load: an old save with the size symbols on keeps Relative mass off, removed settings ignored', S.hudRelativeMass === false && !('a11yIndicators' in S) && reSaved3['hudRelativeMass'] !== true && GONE.every((k) => !(k in S)));
S.hudRelativeMass = D.hudRelativeMass;
check('load: the HUD arrows are read again (off by default), the mass-loss alert is not', S.hudMoveDir === true && S.hudEdgeThreats === true &&
    D.hudMoveDir === false && D.hudEdgeTeammates === false && D.hudEdgeThreats === false && !('massLossAlert' in D) && !('massLossAlert' in S) && !('massLossPct' in S));
(['hudMoveDir', 'hudEdgeThreats'] as const).forEach((k) => { S[k] = D[k]; });
check('mergeTimer is a setting, off by default; optimizedMass is gone', D.mergeTimer === false && V('mergeTimer', true) === true && !('optimizedMass' in D));
check('fold: a saved optimizedMass becomes mergeTimer (off = timer on), a saved mergeTimer wins',
    J(lfold({ optimizedMass: false, mergeRings: false })) === J({ mergeRings: false, mergeTimer: true }) &&
    J(lfold({ optimizedMass: true })) === J({ mergeTimer: false }) &&
    J(lfold({ optimizedMass: 'false', mergeRings: false })) === J({ mergeRings: false, mergeTimer: true }) &&
    J(lfold({ optimizedMass: false, mergeTimer: false })) === J({ mergeTimer: false }));
check('fold: the timer on with the merge rings on (or not saved) turns the rings off; timer off leaves them',
    J(lfold({ mergeTimer: true, mergeRings: true })) === J({ mergeTimer: true, mergeRings: false }) &&
    J(lfold({ mergeTimer: true })) === J({ mergeTimer: true, mergeRings: false }) &&
    J(lfold({ optimizedMass: false })) === J({ mergeTimer: true, mergeRings: false }) &&
    J(lfold({ mergeTimer: false, mergeRings: true })) === J({ mergeTimer: false, mergeRings: true }) &&
    J(lfold({ mergeRings: true })) === J({ mergeRings: true }));
const oldSave = Object.assign({}, saved, { optimizedMass: false, mergeRings: true, hudMergeCountdown: true }) as Record<string, unknown>;
delete oldSave['mergeTimer'];
ctx.localStorage.setItem('ogarioSettings', JSON.stringify(oldSave));
app.loadSettings();
const reSavedMt = JSON.parse(ctx.localStorage.getItem('ogarioSettings')!) as Record<string, unknown>;
check('load: a saved optimizedMass off turns the merge timer on (the rings saved on go off), saved as mergeTimer, hudMergeCountdown ignored',
    S.mergeTimer === true && S.mergeRings === false && !('optimizedMass' in S) && !('hudMergeCountdown' in S) && reSavedMt['mergeTimer'] === true && !('optimizedMass' in reSavedMt));
S.mergeTimer = D.mergeTimer; S.mergeRings = D.mergeRings;
ctx.localStorage.setItem('ogarioSettings', JSON.stringify(saved));
app.loadSettings();

// ── S5 one change path
events.length = 0;
app.saveSettings(S, 'ogarioSettings');
check('a save with nothing changed sends no event', events.length === 0);
S.macroFeeding = 4; S.showMass = !S.showMass;
app.saveSettings(S, 'ogarioSettings');
check('one event per changed setting, with its new value', J(events) === J([['settingsChange', 'showMass', S.showMass], ['settingsChange', 'macroFeeding', 4]]));
events.length = 0;
app.saveSettings(S, 'ogarioSettings');
app.saveSettings(S, 'ogarioSettings');
check('saving again (a slider released after its debounced save) sends nothing', events.length === 0);
check('the save still writes the settings', (JSON.parse(ctx.localStorage.getItem('ogarioSettings')!) as Record<string, unknown>)['macroFeeding'] === 4);
app.saveSettings([{ nick: 'x' }], 'ogarioPlayerProfiles');
check('other storage keys are saved as before, without events', events.length === 0 && ctx.localStorage.getItem('ogarioPlayerProfiles') === '[{"nick":"x"}]');
S.macroFeeding = 1; S.macroFeeding = 2; S.macroFeeding = 3; S.macroFeeding = 2;
app.saveSettings(S, 'ogarioSettings');
check('a coalesced slider change is one event with the final value', J(events) === J([['settingsChange', 'macroFeeding', 2]]));
events.length = 0;
S.macroFeeding = 1; S.macroFeeding = 2;
app.saveSettings(S, 'ogarioSettings');
check('a change and back before the save is no change (no event)', events.length === 0);
events.length = 0;
ctx._onEmit = (d) => { if (d.key === 'showGrid') { ctx._onEmit = null; S.showTop5 = !S.showTop5; app.saveSettings(S, 'ogarioSettings'); } };
S.showGrid = !S.showGrid;
app.saveSettings(S, 'ogarioSettings');
check('a listener that changes a setting: each change announced once', J(events.map((e) => e[1])) === J(['showGrid', 'showTop5']));
events.length = 0;
ctx._onEmit = (d) => { if (d.key === 'showMass') { ctx._onEmit = null; S.macroFeeding = 3; app.saveSettings(S, 'ogarioSettings'); } };
S.showMass = !S.showMass; S.macroFeeding = 1;
app.saveSettings(S, 'ogarioSettings');
check('nested change of a setting the same save changed: its last event is its value now', J(events.map((e) => e[1] + '=' + e[2])) === J(['showMass=' + S.showMass, 'macroFeeding=3']) || (console.log('   ' + J(events)), false));
events.length = 0;
app.saveSettings(S, 'ogarioSettings');
check('...and nothing left to announce afterwards', events.length === 0);
events.length = 0;
ctx.LMEvents.listen = false;
S.macroFeeding = 5;
app.saveSettings(S, 'ogarioSettings');
ctx.LMEvents.listen = true;
app.saveSettings(S, 'ogarioSettings');
check('without listeners nothing is sent, and the change is not sent later either', events.length === 0);
if (groups.on()) {
    /* #80 BI7.2: before loadSettings reads the stored settings, a save would write the defaults over them */
    const storedNow = ctx.localStorage.getItem('ogarioSettings'), appPre = app as unknown as { _lmSettingsLoadPending?: boolean; saveSettings(v: unknown, k: string): unknown };
    appPre._lmSettingsLoadPending = true;
    S.macroFeeding = 7;
    const r = appPre.saveSettings(S, 'ogarioSettings');
    check('before the stored settings are read: the save is refused (false), nothing written or announced',
        r === false && ctx.localStorage.getItem('ogarioSettings') === storedNow && events.length === 0 && /_lmSettingsLoadPending: true,/.test(main));
    appPre._lmSettingsLoadPending = false;
    S.macroFeeding = 5;
    /* #80 permanent fault: the stored settings cannot be read at all (every read throws): the
     * gameplay saves stay refused for the session, the player is told once, the record is kept */
    const ls = ctx.localStorage, realGet = ls.getItem, oldToastr = ctx.toastr, oldLmT = ctx.lmT, warn = console.warn, pausedToasts: string[] = [];
    const appF = app as unknown as { _lmSettingsReadBlocked?: boolean; saveSettings(v: unknown, k: string): unknown };
    ls.getItem = (k: string) => { if (k === 'ogarioSettings') throw new Error('SecurityError'); return realGet(k); };
    ctx.toastr = { info() { }, warning(t: string) { pausedToasts.push(t); } };
    ctx.lmT = (k: string) => k;
    console.warn = () => { };
    let r1: unknown, r2: unknown;
    try {
        app.loadSettings();
        S.macroFeeding = 8; r1 = appF.saveSettings(S, 'ogarioSettings');
        S.macroFeeding = 9; r2 = appF.saveSettings(S, 'ogarioSettings');
    } finally {
        ls.getItem = realGet; ctx.toastr = oldToastr; ctx.lmT = oldLmT; console.warn = warn;
    }
    check('#80 permanent fault: unreadable settings: the read latch holds, every later save is refused (false), one warning, the record untouched',
        appF._lmSettingsReadBlocked === true && r1 === false && r2 === false && realGet('ogarioSettings') === storedNow &&
        J(pausedToasts) === J(['game1.storage.settingsPaused']), pausedToasts);
    /* a readable storage again (a reload): back to the stored settings */
    appF._lmSettingsReadBlocked = false; vm.runInContext("_lmSettingsUnsaved = false", ctx);
    app.loadSettings();
    S.macroFeeding = 5;
    app.saveSettings(S, 'ogarioSettings');
    events.length = 0;
}
const realSet = ctx.localStorage.setItem, toasts: string[] = [];
ctx.toastr = { info() { }, warning(t: string) { toasts.push(t); } };
ctx.lmT = (k: string) => k;
ctx.localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
S.macroFeeding = 6;
let threw = false;
try { app.saveSettings(S, 'ogarioSettings'); } catch (_e) { threw = true; }
check('a full storage: the error is thrown as before and the change still announced', threw && events.length === 1 && events[0][1] === 'macroFeeding' && events[0][2] === 6);
check('a full storage: the player is warned that it is not saved', toasts.length === 1 && ctx._lmSettingsUnsaved === true);
S.showGrid = !S.showGrid;
try { app.saveSettings(S, 'ogarioSettings'); } catch (_e) { }
check('still full: no second warning for the next save', toasts.length === 1);
ctx.localStorage.setItem = realSet;
S.macroFeeding = 5;
app.saveSettings(S, 'ogarioSettings');
const reS = JSON.parse(ctx.localStorage.getItem('ogarioSettings')!) as Record<string, unknown>;
check('storage works again: the next save stores every change, no longer unsaved', reS['macroFeeding'] === 5 && reS['showGrid'] === S.showGrid && ctx._lmSettingsUnsaved === false);
ctx.localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
S.macroFeeding = 6;
try { app.saveSettings(S, 'ogarioSettings'); } catch (_e) { }
ctx.localStorage.setItem = realSet;
check('full again later: warned again', toasts.length === 2);
ctx.localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
let threwOther = false;
try { app.saveSettings(3, 'ogarioSelectedProfile'); app.saveSettings(4, 'ogarioSelectedOldProfile'); app.saveSettings([], 'ogarioPlayerProfiles'); } catch (_e) { threwOther = true; }
ctx.localStorage.setItem = realSet;
check('a full storage, other keys: nothing thrown, warned once', !threwOther && toasts.length === 3);
delete ctx.toastr; delete ctx.lmT;
events.length = 0;
const long = 'x'.repeat(800);
S.messageSound = long;
app.saveSettings(S, 'ogarioSettings');
check('text values in events are cut at 500 characters, the save keeps the whole text', events.length === 1 && (events[0][2] as string).length === 500 && (JSON.parse(ctx.localStorage.getItem('ogarioSettings')!) as Record<string, unknown>)['messageSound'] === long);
S.messageSound = D.messageSound;

groups.at('controls');
// ── S10 session overrides (setting-writer.js lmSettingsOverride / lmSettingsClearOverrides, STATE-10)
if (groups.on()) {
    const run = (code: string) => vm.runInContext(code, ctx) as unknown;
    const stored = () => JSON.parse(ctx.localStorage.getItem('ogarioSettings')!) as Record<string, unknown>;
    S.showMass = false;
    app.saveSettings(S, 'ogarioSettings');
    events.length = 0;
    run("lmSettingsOverride('autoplay', { showMass: true })");
    check('override: readers see the forced value', (S.showMass as boolean) === true);
    check('override: the user view reports the player value', (run('lmSettingsUserView()') as Record<string, unknown>)['showMass'] === false && run('lmSettingsUserView()') !== S);
    S.macroFeeding = 7;
    app.saveSettings(S, 'ogarioSettings');
    check('override: a save stores the player value, no settingsChange for the forced key, one for another changed key',
        stored()['showMass'] === false && stored()['macroFeeding'] === 7 && J(events) === J([['settingsChange', 'macroFeeding', 7]]) || (console.log('   ' + J(events)), false));
    check('override: the export carries the player values (lmSettingsUserView)', /ogarioSettings:lmSettingsUserView\(\)/.test(mainAst.symbol('exportSettings').replace(/\s+/g, '')));
    run("lmSettingsOverride('autoplay', { showMass: true })");
    check('override: the same map again changes nothing', (S.showMass as boolean) === true && (run('lmSettingsUserView()') as Record<string, unknown>)['showMass'] === false);
    run("lmSettingsOverride('autoplay', { noSuchSetting: true, macroFeeding: 'x' })");
    check('override: an unknown key or a refused value is ignored', !('noSuchSetting' in S) && S.macroFeeding === 7);
    events.length = 0;
    run("lmSettingsClearOverrides('autoplay')");
    check('clear: the player value is back', S.showMass === false && run('lmSettingsUserView()') === S);
    app.saveSettings(S, 'ogarioSettings');
    check('clear: the next save announces nothing', events.length === 0 && stored()['showMass'] === false);
    /* a load of the stored settings during an override (the sync pull, loadSettings): a held key whose
     * stored value is still the player's keeps its forced value (it ended every override: autoplay's
     * Classic physics and skins off), a stored forced value or another value is the player's choice */
    {
        const physWas = S['cellPhysicsMode'];
        S.showMass = false; S['cellPhysicsMode'] = 'jelly'; S.jellyPhisycs = true; S.macroFeeding = 7;
        app.saveSettings(S, 'ogarioSettings');
        run("lmSettingsOverride('autoplay', { showMass: true, cellPhysicsMode: 'classic', macroFeeding: 3 })");
        const st0 = stored(); st0['macroFeeding'] = 3; ctx.localStorage.setItem('ogarioSettings', J(st0));
        app.loadSettings();
        const u = run('lmSettingsUserView()') as Record<string, unknown>;
        const kept = [S.showMass, S['cellPhysicsMode'], S.jellyPhisycs, u['showMass'], u['cellPhysicsMode'], u['jellyPhisycs'], u['macroFeeding']].join();
        const st1 = stored(); st1['showMass'] = true; st1['cellPhysicsMode'] = 'liquid'; st1['jellyPhisycs'] = false; ctx.localStorage.setItem('ogarioSettings', J(st1));
        app.loadSettings();
        const changed = [S.showMass, S['cellPhysicsMode'], S.jellyPhisycs].join();
        run("lmSettingsClearOverrides('autoplay')");
        check('override + load: an unchanged stored key keeps its forced value, a stored forced value or a new one is the player\'s (also after clear)',
            kept === 'true,classic,false,false,jelly,true,3' && changed === 'true,liquid,false' && [S.showMass, S['cellPhysicsMode'], S.macroFeeding].join() === 'true,liquid,3', [kept, changed, S.showMass, S['cellPhysicsMode'], S.macroFeeding]);
        S.showMass = false; S['cellPhysicsMode'] = physWas; S.jellyPhisycs = physWas === 'jelly'; S.macroFeeding = 7;
        app.saveSettings(S, 'ogarioSettings');
        events.length = 0;
    }
    run("lmSettingsOverride('autoplay', { macroFeeding: 3 })");
    const forcedMf = S.macroFeeding;
    S.macroFeeding = 5; /* the player's choice during the override */
    events.length = 0;
    app.saveSettings(S, 'ogarioSettings');
    run("lmSettingsClearOverrides('autoplay')");
    check('a held key the player changed during the override: saved, announced and kept after clear', forcedMf === 3 && S.macroFeeding === 5 && stored()['macroFeeding'] === 5 && J(events) === J([['settingsChange', 'macroFeeding', 5]]) || (console.log('   ' + J(events)), false));
    events.length = 0;
    app.saveSettings(S, 'ogarioSettings');
    const noLm5 = ['LMexpress/engine/autoplay.js', 'LMexpress/modules/server/auto-join.js'].filter((f) => {
        const src = _lmReadSource(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
        return /\b(?:legendmod5|lm5|defaultmapsettings)\s*(?:\.[\w$]+|\[[^\]]*\])\s*=(?!=)/.test(src);
    });
    check('autoplay.js and auto-join.js write no setting directly (the override layer does)', noLm5.length === 0 || (console.log('   ' + noLm5.join(', ')), false));
    /* #129 AP-07: autoplay reads the server's record of each cell, so switching it on forces no display;
     * switching it off still clears the 'autoplay' owner (the ?autoplayplayer= launch settings) */
    vm.runInContext(sourceAst.symbols(_lmReadSource('LMexpress/engine/core/boot/lib-guard.js'), 'lib-guard.js').symbol('lmSetAutoPlay'), ctx);
    S.showMass = false; S['noNames'] = true;
    run('window.autoPlay = false; lmSetAutoPlay(true)');
    check('lmSetAutoPlay(true): the display of the player stays (no forced mass or names)', S.showMass === false && S['noNames'] === true, J([S.showMass, S['noNames']]));
    run("lmSettingsOverride('autoplay', { macroFeeding: 3 }); lmSetAutoPlay(false)");
    check('lmSetAutoPlay(false): the launch settings of the autoplay owner are given back', S.macroFeeding === 5 && run('lmSettingsUserView()') === S, S.macroFeeding);
    S['noNames'] = D['noNames'] as boolean;
    app.saveSettings(S, 'ogarioSettings');
}

// ── S5 the real setSettings
const ss = mainAst.span('setSettings', 'profiling');
const app2 = vm.runInContext('({\n' + ss + mainAst.span('_lmChoiceSync') + '\n})', ctx) as AppMenuObj;
app2.saveSettings = app.saveSettings;
app2._lmLoadOptSounds = function () { };
ctx.hotkeys = {};
ctx.$ = () => ({ length: 0, prop() { }, val() { }, text() { }, css() { }, show() { }, hide() { }, toggle() { }, toggleClass() { }, addClass() { }, removeClass() { }, attr() { }, on() { }, off() { }, find() { return this; }, closest() { return this; }, each() { }, is() { return false; } });
ctx.toastr = { info() { }, warning() { }, success() { } };
ctx.legendmod = {};
ctx.lmT = (k: string) => k;
ctx._lmG1tag = () => '';
if (!ctx.document) ctx.document = { getElementById: () => null };
/* settingApplied (EVT-9): the reactions setSettings leaves to their owners run with those owners: the
 * _lmHooks of lib-guard.js, mergetimer.js (mergeTimer, mergeRings, hudMergeSound) and render-backend-pref.js
 * (renderBackend and its copies pixiRenderer / webgl2Acceleration, EVT-9b); legendmod5 is the
 * live settings object and window.application the host whose setSettings runs, as in the page */
if (groups.on()) {
    const lg = _lmReadSource('LMexpress/engine/core/boot/lib-guard.js');
    vm.runInContext(lg.slice(lg.indexOf('/* _lmHooks:'), lg.indexOf('/* lmStateCell:')), ctx);
    vm.runInContext(_lmReadSource('LMexpress/engine/mergetimer.js'), ctx);
    /* the renderer's owner (render-backend-pref.js, EVT-9b): its settingApplied listener, registered
     * now that _lmHooks is there (in the page lib-guard.js loads first) */
    const rbp = _lmReadSource('LMexpress/engine/core/settings/render-backend-pref.js');
    const rbpStart = rbp.indexOf('/* renderBackend, pixiRenderer or webgl2Acceleration applied'), rbpEnd = rbp.indexOf('/* Anti-aliasing (glAntialias)', rbpStart);
    if (rbpStart < 0 || rbpEnd < 0) throw new Error('render-backend-pref.js: the settingApplied listener was not found');
    vm.runInContext(rbp.slice(rbpStart, rbpEnd), ctx);
    ctx['legendmod5'] = S;
    ctx.application = app2;
}
/* EVT-LIFEHOOKS D: the core's merge timing steps reach window.MergeTimerController (looked up when each
 * comes, as the core's direct calls did) through the hooks mergetimer.js subscribes */
if (groups.on()) {
    const real = ctx.MergeTimerController, H = ctx._lmHooks!, calls: string[] = [], conn = {}, cells = [{}], cell = {};
    ctx.MergeTimerController = {
        onWorldCommit: (o: unknown, c: unknown, p: unknown) => { calls.push('commit' + (o === conn && c === cells ? '' : '?') + (p === true ? ':pop' : '')); },
        onSplitRequest: (o: unknown) => { calls.push('split' + (o === conn ? '' : '?')); },
        forgetCell: (c: unknown) => { calls.push('forget' + (c === cell ? '' : '?')); },
        reset: () => { calls.push('reset'); }
    };
    H.emit('worldCommitted', { conn, cells, pop: true }); H.emit('splitSent', { conn }); H.emit('ownCellForgotten', { cell });
    for (const n of ['ownCellsCleared', 'worldFlush', 'connectionClosed', 'lifeEnded', 'replayWorldReset']) H.emit(n, { conn });
    const listened = H.has('worldCommitted') && H.has('ownCellForgotten') && H.has('splitSent');
    ctx.MergeTimerController = real;
    /* #126 (owner decision): a confirmed own split gives its parent a very slight Liquid bulge toward
     * the piece (LM.liquidSplit); a split request the server refused (no piece, no mass lost) none,
     * nor a split while Liquid does not run (Classic, Jelly) */
    {
        const MT = real as { onWorldCommit(o: unknown, c: unknown[]): void; onSplitRequest(o: unknown): void };
        const keepLm = ctx.legendmod, keepRules = ctx['lmPhysicsRules'], keepPerf = ctx['performance'], got: unknown[][] = [];
        let tNow = 1000;
        ctx['performance'] = { now: () => (tNow += 50) };
        ctx['lmPhysicsRules'] = keepRules || { singleSplitReach: (r: number) => r + 760 };
        const lmStub = { _lmLqRt: {} as object | null, liquidSplit: (...a: unknown[]) => { got.push(a); } };
        ctx.legendmod = lmStub;
        const run3 = (owner: object): { refused: number; split: number; a: Record<string, unknown> } => {
            const a: Record<string, unknown> = { id: 1, targetSize: 200, targetX: 0, targetY: 0 };
            got.length = 0;
            MT.onWorldCommit(owner, [a]);
            MT.onSplitRequest(owner);
            a['targetX'] = 5;
            MT.onWorldCommit(owner, [a]);
            const refused = got.length;
            MT.onSplitRequest(owner);
            a['targetSize'] = 141.4;
            MT.onWorldCommit(owner, [a, { id: 2, targetSize: 141.4, targetX: 405, targetY: 0 }]);
            return { refused, split: got.length, a };
        };
        const on = run3({ _connectSeq: 1 });
        const hit = got[0] || [];
        lmStub._lmLqRt = null;
        const off = run3({ _connectSeq: 2 });
        ctx.legendmod = keepLm; ctx['lmPhysicsRules'] = keepRules; ctx['performance'] = keepPerf;
        check('#126: a confirmed own split bulges the parent toward its piece (LM.liquidSplit); a refused split request none; none while Liquid does not run',
            on.refused === 0 && on.split === 1 && hit[0] === on.a && (hit[1] as number) > 0 && hit[2] === 0 && off.split === 0, [on.refused, on.split, off.split]);
    }
    /* #266 FX-RENDER-23 / 24: the readers ask MergeTimerController.secondsOn (not the always-true
     * window.ExternalScripts); the legacy table window.playerCellsId and its historyMass have one
     * writer, mergetimer.js: one sample per accepted update (not per drawn frame), newest first, 10 at most */
    {
        const MT = real as { onWorldCommit(o: unknown, c: unknown[]): void; secondsOn?(): boolean };
        const keepLm = ctx.legendmod, keepPerf = ctx['performance'], keepTable = ctx['playerCellsId'], keepMt = S.mergeTimer;
        let tNow = 90000;
        ctx['performance'] = { now: () => (tNow += 40) };
        const cellA: Record<string, unknown> = { id: 5, targetSize: 100, targetX: 0, targetY: 0, isPlayerCell: true };
        const owner = { _connectSeq: 9, indexedCells: { 5: cellA } };
        ctx.legendmod = owner; ctx['playerCellsId'] = {};
        S.mergeTimer = true;
        for (let k = 0; k < 12; k++) { cellA['targetSize'] = 100 + k; MT.onWorldCommit(owner, [cellA]); }
        const ent = (ctx['playerCellsId'] as Record<string, { historyMass?: number[] }>)['5'];
        const hm = ent && ent.historyMass ? ent.historyMass : [];
        const sOn = typeof MT.secondsOn === 'function' && MT.secondsOn();
        S.mergeTimer = false;
        const sOff = typeof MT.secondsOn === 'function' && MT.secondsOn();
        S.mergeTimer = keepMt; ctx.legendmod = keepLm; ctx['performance'] = keepPerf; ctx['playerCellsId'] = keepTable;
        check('#266 FX-RENDER-23/24: playerCellsId historyMass written by mergetimer.js once per accepted update (newest first, 10 at most); secondsOn follows the Merge timer setting',
            hm.length === 10 && hm[0] === 111 * 111 / 100 && hm[9] === 102 * 102 / 100 && sOn && !sOff, [hm.length, hm[0], sOn, sOff]);
    }
    /* #126 A26 §5: a confirmed own pop (an own cell ate a virus in the update of the parent's loss and
     * the set adds up with the virus gained) goes to LM.liquidPop, not liquidSplit, and its piece to
     * LM.liquidPiece with the one parent, its launch from the parent's place before and its mass share;
     * an ordinary split's piece goes to liquidPiece as a split (pop false: it reacts only after a pop) */
    {
        const MT = real as { onWorldCommit(o: unknown, c: unknown[], pop?: boolean): void; onSplitRequest(o: unknown): void };
        const keepLm = ctx.legendmod, keepRules = ctx['lmPhysicsRules'], keepPerf = ctx['performance'];
        const split: unknown[][] = [], pops: unknown[][] = [], pieces: unknown[][] = [];
        let tNow = 50000;
        ctx['performance'] = { now: () => (tNow += 50) };
        ctx['lmPhysicsRules'] = keepRules || { singleSplitReach: (r: number) => r + 760 };
        ctx.legendmod = {
            _lmLqRt: {}, liquidSplit: (...a: unknown[]) => { split.push(a); },
            liquidPop: (...a: unknown[]) => { pops.push(a); }, liquidPiece: (...a: unknown[]) => { pieces.push(a); }
        };
        const owner = { _connectSeq: 7 };
        const a: Record<string, unknown> = { id: 1, targetSize: 200, targetX: 0, targetY: 0 };
        MT.onWorldCommit(owner, [a]);
        a['targetSize'] = 141.4;
        const piece = { id: 2, targetSize: 141.4, targetX: -405, targetY: 0 };
        MT.onWorldCommit(owner, [a, piece], true);
        const pop = pops[0] || [], pc = pieces[0] || [];
        const popOk = pops.length === 1 && split.length === 0 && pop[0] === a && (pop[1] as number) < 0 && pieces.length === 1 &&
            pc[0] === piece && pc[1] === a && (pc[2] as number) < 0 && Math.abs((pc[4] as number) - 1) < 1e-9 && pc[5] === true;
        pieces.length = 0;
        const owner2 = { _connectSeq: 8 };
        const b: Record<string, unknown> = { id: 1, targetSize: 200, targetX: 0, targetY: 0 };
        MT.onWorldCommit(owner2, [b]);
        MT.onSplitRequest(owner2);
        b['targetSize'] = 141.4;
        MT.onWorldCommit(owner2, [b, { id: 2, targetSize: 141.4, targetX: 405, targetY: 0 }]);
        const splitOk = split.length === 1 && pieces.length === 1 && (pieces[0] as unknown[])[5] === false;
        /* #146 LM-B31: as world-state.js uses them, the parent's popsplit reaction (liquidSplit) uses up the
         * pop that its pieces read (liquidPiece): the group's pieces go first, then the parents' reactions */
        const order: string[] = [];
        let popMark = true;
        ctx.legendmod = {
            _lmLqRt: {}, liquidSplit: () => { order.push('split'); popMark = false; },
            liquidPop: () => { order.push('pop'); }, liquidPiece: () => { order.push(popMark ? 'piece:popsplit' : 'piece:plain'); }
        };
        const owner3 = { _connectSeq: 9 };
        const c3: Record<string, unknown> = { id: 1, targetSize: 200, targetX: 0, targetY: 0 };
        MT.onWorldCommit(owner3, [c3]);
        MT.onSplitRequest(owner3);
        c3['targetSize'] = 141.4;
        MT.onWorldCommit(owner3, [c3, { id: 2, targetSize: 141.4, targetX: 405, targetY: 0 }]);
        ctx.legendmod = keepLm; ctx['lmPhysicsRules'] = keepRules; ctx['performance'] = keepPerf;
        check('#126 A26: a confirmed own pop goes to LM.liquidPop and its piece to LM.liquidPiece (one parent, launch, mass share); a split\'s piece as a split',
            popOk && splitOk, [pops.length, split.length, pieces.length]);
        check('#146 LM-B31: a split group\'s pieces reach liquidPiece before the parent\'s liquidSplit uses up its pop (' + order.join(',') + ')',
            order.join(',') === 'piece:popsplit,split');
    }
    /* #146 merge timing combinations, with the real mergetimer.js: Liquid observes the splits with every
     * merge indicator off (LM-COMBO-LIQUID-MERGE-GATE), a Rotate Map flip between two updates keeps the
     * split evidence in the cells' frame (LM-COMBO-MERGE-COORD), and Practice counts down the simulation's
     * own deadline on its clock, which stands still while the run is paused (LM-COMBO-PRACTICE-MERGE) */
    {
        type Mt = { onWorldCommit(o: unknown, c: unknown[], pop?: boolean): void; onSplitRequest(o: unknown): void; remaining(c: unknown, now?: number): number | null; progress(c: unknown, now?: number): number | null; settingsChanged(): void };
        const MT = real as Mt;
        const keepLm = ctx.legendmod, keepRules = ctx['lmPhysicsRules'], keepPerf = ctx['performance'], keepPr = ctx['LMPractice'];
        const St = S as unknown as Record<string, unknown>;
        const keepS = { mergeTimer: St['mergeTimer'], mergeRings: St['mergeRings'], hudMergeSound: St['hudMergeSound'], cellPhysicsMode: St['cellPhysicsMode'] };
        let tNow = 90000;
        ctx['performance'] = { now: () => (tNow += 50) };
        ctx['lmPhysicsRules'] = keepRules || { singleSplitReach: (r: number) => r + 760 };
        const split: unknown[][] = [], pieces: unknown[][] = [];
        const lq: Record<string, unknown> = { _lmLqRt: {}, liquidSplit: (...a: unknown[]) => { split.push(a); }, liquidPiece: (...a: unknown[]) => { pieces.push(a); } };
        ctx.legendmod = lq;
        const splitOnce = (owner: object, x0: number, flip?: () => void, x1?: number, px?: number): { a: Record<string, unknown>; piece: Record<string, unknown> } => {
            const a: Record<string, unknown> = { id: 1, targetSize: 200, targetX: x0, targetY: 0 };
            MT.onWorldCommit(owner, [a]);
            MT.onSplitRequest(owner);
            if (flip) { flip(); a['targetX'] = x1; }
            a['targetSize'] = 141.4;
            const piece = { id: 2, targetSize: 141.4, targetX: px === undefined ? x0 + 405 : px, targetY: 0 };
            MT.onWorldCommit(owner, [a, piece]);
            return { a, piece };
        };
        /* every merge indicator off: Liquid still gets the split; Classic: nothing observed */
        St['mergeTimer'] = false; St['mergeRings'] = false; St['hudMergeSound'] = false; St['cellPhysicsMode'] = 'liquid';
        MT.settingsChanged();
        splitOnce({ _connectSeq: 21 }, 0);
        const liquidOff = split.length;
        St['cellPhysicsMode'] = 'classic';
        MT.settingsChanged();
        splitOnce({ _connectSeq: 22 }, 0);
        const classicOff = split.length;
        check('#146 LM-COMBO-LIQUID-MERGE-GATE: Liquid reacts to a split with every merge indicator off; Classic observes nothing then',
            liquidOff === 1 && classicOff === 1, [liquidOff, classicOff]);
        Object.assign(St, keepS);
        MT.settingsChanged();
        /* Rotate Map: the parent at x 4000, flipped (x -> 1000 - x) before its piece comes: the piece is
         * matched and launched from the parent's flipped place (dx -405), not from its old place */
        split.length = 0; pieces.length = 0;
        lq['vector'] = [[0, 0], [1, 0]]; lq['vnr'] = 0; lq['translateX'] = (x: number): number => 1000 - x; lq['translateY'] = (y: number): number => -y;
        const rot = splitOnce(lq, 4000, () => { lq['vnr'] = 1; }, -3000, -3405);
        const pc = pieces[0] || [];
        check('#146 LM-COMBO-MERGE-COORD: a Rotate Map flip between the parent\'s update and its piece keeps the split evidence in the cells\' frame (matched, launch dx -405)',
            MT.remaining(rot.piece) !== null && pieces.length === 1 && pc[0] === rot.piece && pc[2] === -405, [MT.remaining(rot.piece), pieces.length, pc[2]]);
        /* RA-09-03: unit affine transform (shift + scale) between parent's loss and child's observation projects stored _lmRawX/_lmRawY via getX/getY */
        split.length = 0; pieces.length = 0;
        let shiftX = 0, scaleX = 1;
        const unitAf: Record<string, unknown> = {
            connectionGeneration: 55, mapOffsetFixed: true, _lmLife: 1,
            getX: (rx: number) => rx * scaleX + shiftX,
            getY: (ry: number) => ry
        };
        const uParent: Record<string, unknown> = { id: 10, targetSize: 200, _lmRawX: 100, _lmRawY: 50, targetX: 100, targetY: 50 };
        MT.onWorldCommit(unitAf, [uParent]);
        MT.onSplitRequest(unitAf);
        uParent['targetSize'] = 141.4;
        MT.onWorldCommit(unitAf, [uParent]);
        shiftX = 3500; scaleX = 2;
        uParent['targetX'] = (uParent['_lmRawX'] as number) * scaleX + shiftX;
        const uChild: Record<string, unknown> = { id: 11, targetSize: 141.4, _lmRawX: 300, _lmRawY: 150, targetX: 300 * scaleX + shiftX, targetY: 150 };
        MT.onWorldCommit(unitAf, [uParent, uChild]);
        const afPc = pieces[0] || [];
        const noRawUnit: Record<string, unknown> = {
            connectionGeneration: 56, mapOffsetFixed: true, _lmLife: 1,
            getX: (rx: number) => rx * scaleX + shiftX,
            getY: (ry: number) => ry
        };
        const noRawParent: Record<string, unknown> = { id: 12, targetSize: 200, targetX: 100, targetY: 50 };
        MT.onWorldCommit(noRawUnit, [noRawParent]);
        noRawParent['targetSize'] = 141.4;
        noRawUnit['getX'] = (rx: number) => rx + 3500;
        const noRawChild: Record<string, unknown> = { id: 13, targetSize: 141.4, targetX: 3900, targetY: 50 };
        MT.onWorldCommit(noRawUnit, [noRawParent, noRawChild]);
        check('#146 RA-09-03: unit affine transform reprojects _lmRawX/_lmRawY via getX/getY (dx 400, dy 100); missing raw refuses launch inference',
            MT.remaining(uChild) !== null && afPc[0] === uChild && afPc[2] === 400 && afPc[3] === 100 && MT.remaining(noRawChild) === null,
            JSON.stringify({ rem: MT.remaining(uChild), dx: afPc[2], dy: afPc[3], noRaw: MT.remaining(noRawChild) }));
        /* Practice: the simulation's deadline (6.56 s after the split) on its clock, which a paused run stops */
        ctx.legendmod = { _lmLqRt: null };
        let simMs = 1000;
        const sock = { _lmPractice: true }, owner = { _connectSeq: 41, socket: sock }, at: Record<number, number> = {};
        ctx['LMPractice'] = { liquidClockMs: (lm: unknown) => (lm === owner ? simMs : null), mergeAtMs: (lm: unknown, id: unknown) => (lm === owner && typeof id === 'number' && id in at ? at[id] : null) };
        const pa: Record<string, unknown> = { id: 1, targetSize: 200, targetX: 0, targetY: 0 };
        MT.onWorldCommit(owner, [pa]);
        MT.onSplitRequest(owner);
        simMs = 1040; at[1] = 1000; at[2] = 1040 + 6560;
        pa['targetSize'] = 141.4;
        const pp = { id: 2, targetSize: 141.4, targetX: 405, targetY: 0 };
        MT.onWorldCommit(owner, [pa, pp]);
        const r0 = MT.remaining(pp);
        tNow += 60000;
        const r1 = MT.remaining(pp);
        check('#146 LM-COMBO-PRACTICE-MERGE: Practice counts the simulation\'s deadline (6.56 s), stopped with its clock; merge seconds 0: merged at once',
            r0 !== null && Math.abs(r0 - 6.56) < 1e-9 && r1 === r0 && MT.remaining(pa) === 0 && MT.progress(pa) === 1, [r0, r1, MT.remaining(pa), MT.progress(pa)]);
        ctx.legendmod = keepLm; ctx['lmPhysicsRules'] = keepRules; ctx['performance'] = keepPerf; ctx['LMPractice'] = keepPr;
    }
    check('EVT-LIFEHOOKS D: worldCommitted, splitSent and ownCellForgotten drive MergeTimerController, the five lifecycle hooks reset it (' + calls.join(',') + ')', listened && calls.join(',') === 'commit:pop,split,forget,reset,reset,reset,reset,reset');
}
events.length = 0;
let setThrew: unknown = null;
try { app2.setSettings('massFormat', 1.7); app2.setSettings('macroFeeding', -100); app2.setSettings('positionClass', 'toast-middle'); } catch (e) { setThrew = e; }
check('setSettings from a script: a number put on its range and step, an invalid choice ignored', !setThrew && S.massFormat === 2 && S.macroFeeding === 1 && S.positionClass === D.positionClass || (console.log('   ' + (setThrew && (setThrew as { message?: string }).message)), false));
const evKeys = events.map((e) => e[1]);
check('setSettings: events for the values that changed only', evKeys.indexOf('positionClass') < 0 && evKeys.indexOf('macroFeeding') >= 0);
events.length = 0;
const before = S.showGrid;
app2.setSettings('showGrid', before);
check('setSettings with the current value: no event', events.length === 0);
app2.setSettings('showGrid', !before);
app2.setSettings('showGrid', before);
check('setSettings on and off: two events, the new value each time', J(events) === J([['settingsChange', 'showGrid', !before], ['settingsChange', 'showGrid', before]]));
if (groups.on()) {
    const mt = S.mergeTimer, mr = S.mergeRings;
    S.mergeTimer = false; S.mergeRings = true;
    app2.setSettings('mergeTimer', false);
    app2.setSettings('mergeTimer', true);
    const a = [S.mergeTimer, S.mergeRings];
    app2.setSettings('mergeRings', false);
    app2.setSettings('mergeRings', true);
    const b = [S.mergeTimer, S.mergeRings];
    app2.setSettings('mergeTimer', false);
    app2.setSettings('mergeRings', false);
    const c = [S.mergeTimer, S.mergeRings];
    check('merge timer on turns the merge rings off, the rings on turn the timer off, off leaves the other', J(a) === J([true, false]) && J(b) === J([false, true]) && J(c) === J([false, false]));
    S.mergeTimer = mt; S.mergeRings = mr;
}
if (groups.on()) {
    let n = 0; ctx.LMNotifications = { refresh() { n++; } };
    const was = S.notificationCentre; app2.saveSettings(S, 'ogarioSettings'); events.length = 0;
    app2.setSettings('notificationCentre', !was);
    check('Notification centre switch: one settingsChange (the module refreshes on it), no second direct refresh', n === 0 && J(events) === J([['settingsChange', 'notificationCentre', !was]]));
    app2.setSettings('notificationCentre', was); delete ctx.LMNotifications;
}
if (groups.on()) {
    const sent: boolean[] = []; const oldSet = ctx.Settings;
    ctx.Settings = { switchOnlineStatus() { sent.push(S.onlineStatus); } };
    const was = S.onlineStatus;
    app2.setSettings('onlineStatus', was);
    app2.setSettings('onlineStatus', !was);
    app2.setSettings('onlineStatus', was);
    check('online status: the status packet goes for each change only, with the new value', J(sent) === J([!was, was]));
    ctx.Settings = { switchOnlineStatus() { throw new Error('no core'); } };
    let threw2: unknown = null; try { app2.setSettings('onlineStatus', !was); } catch (e) { threw2 = e; }
    check('online status: no connection to send it on does not stop the setting', !threw2 && S.onlineStatus === !was);
    app2.setSettings('onlineStatus', was);
    if (oldSet === undefined) delete ctx.Settings; else ctx.Settings = oldSet;
    check('online status: no separate click handler of #onlineStatus (one path, setSettings)', main.indexOf('"#onlineStatus"') < 0 && main.indexOf("'#onlineStatus'") < 0);
}
// ── S08b / S15a the real preset row
if (groups.on()) {
    interface PresetEl {
        html: string;
        handlers: Array<(...a: unknown[]) => void>;
        shown: boolean | null;
        toggle(v: unknown): PresetEl;
        show(): PresetEl;
        hide(): PresetEl;
        on(...a: unknown[]): PresetEl;
        [k: string]: unknown;
    }
    const mk = (html: string): PresetEl => {
        const o: PresetEl = {
            html, handlers: [], shown: null,
            toggle: (v: unknown) => { o.shown = !!v; return o; },
            show: () => { o.shown = true; return o; },
            hide: () => { o.shown = false; return o; },
            on: function (...a: unknown[]) { o.handlers.push(a[a.length - 1] as (...x: unknown[]) => void); return o; }
        };
        /* filter, first, find, closest: the option text of a choice in a preset's confirmation (text() of nothing found: '') */
        ['append', 'appendTo', 'text', 'attr', 'filter', 'first', 'find', 'closest'].forEach((f) => {
            o[f] = function (...args: unknown[]) { return f === 'attr' && typeof args[0] === 'string' && args.length === 1 ? undefined : f === 'text' && !args.length ? '' : o; };
        });
        return o;
    };
    const made: PresetEl[] = [];
    const old$ = ctx.$, oldDoc = ctx.document;
    ctx.$ = (x?: unknown) => { if (x && (x as { _preset?: string })._preset) return { attr: () => (x as { _preset: string })._preset }; const o = mk(String(x)); made.push(o); return o; };
    ctx.document = { getElementById: () => ({}) };
    ctx.textLanguage = {};
    ctx.confirm = () => true;
    ctx.application = app2;
    ctx.box = mk('box');
    const pre = mainAst.through('presets', 'undoBtn.on(\'click\')');
    vm.runInContext('(function () {\n' + pre + '\n})();', ctx);
    const row = made.find((o) => o.html.indexOf('lm-presets-row') >= 0)!, undo = made.find((o) => o.html.indexOf('lm-preset-undo') >= 0)!;
    const g0 = S.showGrid, m0 = S.macroFeeding;
    app2.lmPresets['t'] = { key: 't', en: 'T', set: { showGrid: !g0, macroFeeding: m0 === 4 ? 5 : 4, massFormat: S.massFormat } };
    let saves = 0;
    const realSave = app2.saveSettings;
    app2.saveSettings = function (v: unknown, key: string) { saves++; return realSave.call(this, v, key); };
    ctx.localStorage.removeItem('lmPresetUndo');
    realSave.call(app2, S, 'ogarioSettings');
    events.length = 0;
    row.handlers[0].call({ _preset: 't' });
    check('preset: one save for all its keys, each changed key announced once', saves === 1 && J(events.map((e) => e[1]).sort()) === J(['macroFeeding', 'showGrid']) && S.showGrid === !g0 && undo.shown === true);
    saves = 0; events.length = 0;
    undo.handlers[0].call({});
    check('Undo preset: one save, the old values back, the copy and the button gone', saves === 1 && S.showGrid === g0 && S.macroFeeding === m0 && events.length === 2 && ctx.localStorage.getItem('lmPresetUndo') === null && undo.shown === false);
    row.handlers[0].call({ _preset: 't' });
    ctx.localStorage.setItem('lmPresetUndo', JSON.stringify({ showGrid: !g0 }));
    app2._lmPresetUndoSync();
    const mAfter = S.macroFeeding;
    undo.handlers[0].call({});
    check('Undo after an import: the imported copy is used (the values from before the import are not written)', S.showGrid === !g0 && S.macroFeeding === mAfter && undo.shown === false);
    ctx.localStorage.removeItem('lmPresetUndo');
    S.showGrid = g0; S.macroFeeding = m0; app2.saveSettings(S, 'ogarioSettings');
    row.handlers[0].call({ _preset: 't' });
    ctx.localStorage.removeItem('lmPresetUndo');
    app2._lmPresetUndoSync();
    const gNow = S.showGrid;
    undo.handlers[0].call({});
    check('an import without a copy: the Undo button hides and Undo changes nothing', undo.shown === false && S.showGrid === gNow);
    {
        const mt0 = S.mergeTimer, mr0 = S.mergeRings;
        const side = ['ffa', 'competitive'].map((p) => {
            S.mergeTimer = true; S.mergeRings = false;
            ctx.localStorage.removeItem('lmPresetUndo'); app2._lmPresetUndoSync();
            row.handlers[0].call({ _preset: p });
            const mid = [S.mergeTimer, S.mergeRings], copy = JSON.parse(ctx.localStorage.getItem('lmPresetUndo') || '{}') as Record<string, unknown>;
            undo.handlers[0].call({});
            return J([mid, copy['mergeTimer'], [S.mergeTimer, S.mergeRings]]);
        });
        check('Undo preset: a setting the preset changed on the side is in the copy and comes back (FFA, Competitive: the merge timer)',
            side.every((s) => s === J([[false, true], true, [true, false]])), side);
        S.mergeTimer = mt0; S.mergeRings = mr0;
    }
    {
        const pt: string[] = [], oldT = ctx.toastr, realSet2 = app2.setSettings, oldLmT = ctx.lmT;
        ctx.lmT = (k: string, v?: unknown[]) => k + ':' + (v || []).join(',');
        ctx.toastr = { warning: (t: string) => pt.push(t), info() { }, success() { } };
        ctx.textLanguage = { showGrid: 'Show <b>grid</b>' };
        S.showGrid = g0; S.macroFeeding = m0;
        ctx.localStorage.removeItem('lmPresetUndo'); app2._lmPresetUndoSync();
        app2.setSettings = function (id: string, val: unknown) { if (id === 'showGrid') throw new Error('x'); return realSet2.call(this, id, val); };
        let threw3 = false;
        try { row.handlers[0].call({ _preset: 't' }); } catch (_e) { threw3 = true; }
        check('preset: a key that throws does not drop the rest; Undo shown; the key named', !threw3 && S.macroFeeding !== m0 && undo.shown === true && pt.length === 1 && pt[0].indexOf('Show grid') >= 0 && pt[0].indexOf('<b>') < 0, pt);
        pt.length = 0; S.showGrid = !g0;
        undo.handlers[0].call({});
        check('Undo preset: a key that throws is named and kept for another Undo', S.macroFeeding === m0 && undo.shown === true && pt.length === 1 && pt[0].indexOf('Show grid') >= 0, pt);
        app2.setSettings = realSet2; ctx.toastr = oldT; ctx.textLanguage = {}; ctx.lmT = oldLmT;
        ctx.localStorage.removeItem('lmPresetUndo'); app2._lmPresetUndoSync();
    }
    {
        let rsz = 0;
        const keep: Record<string, unknown> = {};
        Object.keys(app2.lmPresets['battery'].set).forEach((k) => { keep[k] = S[k]; });
        ctx.drawRender = { resizeCanvas() { rsz++; } };
        S.highDPI = D.highDPI;
        ctx.localStorage.removeItem('lmPresetUndo'); app2._lmPresetUndoSync();
        row.handlers[0].call({ _preset: 'battery' });
        const mid = S.highDPI, rMid = rsz;
        undo.handlers[0].call({});
        check('Battery saver: High DPI (on by default) off with a canvas resize; Undo puts it on with another',
            D.highDPI === true && mid === false && rMid === 1 && S.highDPI === true && rsz === 2 && ctx.localStorage.getItem('lmPresetUndo') === null);
        Object.assign(S, keep);
        delete ctx.drawRender;
    }
    {
        /* #80 BD9.2: stored gameplay settings that could not be read: a preset and its Undo
         * work for the session, the stored Undo copy is neither created nor overwritten */
        const oldLmT = ctx.lmT;
        ctx.lmT = (k: string) => k;
        S.showGrid = g0; S.macroFeeding = m0;
        ctx.localStorage.removeItem('lmPresetUndo'); app2._lmPresetUndoSync();
        app2['_lmSettingsReadBlocked'] = true;
        row.handlers[0].call({ _preset: 't' });
        const created = ctx.localStorage.getItem('lmPresetUndo'), applied = S.showGrid === !g0 && undo.shown === true;
        undo.handlers[0].call({});
        const afterUndo = ctx.localStorage.getItem('lmPresetUndo'), undoLive = S.showGrid === g0 && undo.shown === true;
        const kept = JSON.stringify({ showGrid: g0, other: 1 });
        ctx.localStorage.setItem('lmPresetUndo', kept); app2._lmPresetUndoSync();
        row.handlers[0].call({ _preset: 't' });
        undo.handlers[0].call({});
        const overwritten = ctx.localStorage.getItem('lmPresetUndo');
        app2['_lmSettingsReadBlocked'] = false; ctx.lmT = oldLmT;
        check('preset with unreadable stored settings: applied for the session, no stored Undo copy created or overwritten (also by a refused Undo)',
            created === null && applied && afterUndo === null && undoLive && overwritten === kept, { created, afterUndo, overwritten });
        ctx.localStorage.removeItem('lmPresetUndo'); app2._lmPresetUndoSync();
    }
    S.showGrid = g0; S.macroFeeding = m0; app2.saveSettings = realSave; realSave.call(app2, S, 'ogarioSettings');
    ctx.$ = old$; ctx.document = oldDoc; delete app2.lmPresets['t'];
}

// ── S5b sliders (the real addSliderBox)
if (groups.on()) {
    interface RsState { updates: unknown[]; knob: number; round: boolean }
    interface SliderEl { id: string; value: string; text: string; h: Record<string, () => void>; rs?: RsState | null }
    const els: Record<string, SliderEl> = {};
    let lastHtml = '';
    const fakeQ = (x: unknown) => {
        const el = typeof x === 'string' && x.charAt(0) === '#' ? els[x.slice(1)] : (x && typeof x === 'object' ? (x as SliderEl) : null);
        const w = {
            length: el ? 1 : 0,
            append(html: unknown) { lastHtml = String(html); String(html).replace(/id="([^"]+)"/g, (_m, id: string) => { els[id] = { id, value: '', text: '', h: {} }; return ''; }); return w; },
            val(v?: unknown) { if (v === undefined) return el ? el.value : undefined; if (el) el.value = String(v); return w; },
            text(v?: unknown) { if (el && v !== undefined) el.text = String(v); return w; },
            on(ev: string, fn: () => void) { if (el) el.h[ev] = fn; return w; },
            trigger(ev: string) { if (el && el.h[ev]) el.h[ev].call(el); return w; },
            closest() { return { length: el ? 1 : 0 }; },
            data(k: string) { return el && k === 'plugin_rangeslider' ? el.rs : undefined; },
            rangeslider(cmd: string, attrs: unknown) {
                if (!el || !el.rs || cmd !== 'update') return w;
                el.rs.updates.push(attrs);
                el.rs.knob = el.rs.round ? Math.round(Number(el.value)) : Number(el.value);
                if (String(el.rs.knob) !== el.value) { el.value = String(el.rs.knob); w.trigger('input'); }
                return w;
            }
        };
        return w;
    };
    const slSrc = main.slice(main.indexOf('        /* addSliderBox(id, name[, callback]): the range and step'), main.indexOf('        setLang() {'));
    const A3 = vm.runInContext('({\n' + ss + slSrc + '\n})', ctx) as AppMenuObj;
    let saves = 0, feeds = 0, counts = 0, timer: (() => void) | null = null;
    A3.saveSettings = function (this: AppMenuObj, o: unknown, n: string) { saves++; return app.saveSettings.call(this, o, n); };
    A3._lmSettingsSaveSoon = app._lmSettingsSaveSoon; A3._lmSettingsSaveFlush = app._lmSettingsSaveFlush;
    A3['_lmTestFeedCb'] = () => { feeds++; };
    A3.setProfileCount = () => { counts++; };
    A3._lmLoadOptSounds = function () { };
    A3.escapeHTML = (s: unknown) => String(s == null ? '' : s);
    /* the real label lookup of the switches (app-menu-controls.js _lmMenuText) */
    const menuText = (vm.runInContext('({' + mainAst.symbol('_lmMenuText') + '})', ctx) as { _lmMenuText(k: string): string })._lmMenuText;
    A3['_lmMenuText'] = menuText;
    if (!ctx.textLanguage) ctx.textLanguage = {};
    const q0 = ctx.$, st0 = ctx.setTimeout, ael0 = ctx.addEventListener;
    const hide: Array<() => void> = [];
    ctx.$ = fakeQ; ctx.setTimeout = (f: () => void) => { timer = f; return 1; };
    ctx.addEventListener = (t: string, f: () => void) => { if (t === 'pagehide') hide.push(f); };
    try {
        S.macroFeeding = 5; S.profileNumber = 15;
        /* #233 DLM-12: a slider's name comes from the switches' lookup (_lmMenuText): a language without the
         * text shows the English one or the key, never "undefined" */
        {
            const tl = ctx.textLanguage as Record<string, unknown>, had = Object.prototype.hasOwnProperty.call(tl, 'leaderboardlimit'), keep = tl['leaderboardlimit'];
            delete tl['leaderboardlimit'];
            try { A3.addSliderBox('.boardGroup', 'leaderboardlimit', 10, 30, 5); } finally { if (had) tl['leaderboardlimit'] = keep; }
            const want = menuText.call(A3, 'leaderboardlimit');
            check('#233 a slider whose text the language lacks is named like a switch (English or the key, not "undefined")',
                lastHtml.indexOf('data-lm-key="leaderboardlimit">' + want + ': </span>') > 0 && !/undefined/.test(lastHtml) && !!want, lastHtml.slice(0, 160));
        }
        A3.addSliderBox('.macroGroup', 'macroFeeding', 1, 160, 1, '_lmTestFeedCb');
        /* #253 D: the menu's form (id, name, callback): the range from the schema, the callback still runs (the old form above stays for scripts) */
        A3.addSliderBox('.profiles', 'profileNumber', 'setProfileCount');
        const sl = fakeQ('#macroFeeding-slider');
        saves = 0;
        sl.val(4); sl.trigger('input');
        check('slider moved: value and label 4, its callback once, no save while it moves', S.macroFeeding === 4 && els['macroFeeding-value'].text === '4' && feeds === 1 && saves === 0 && typeof timer === 'function');
        sl.trigger('change');
        check('slider let go: saved once', saves === 1 && (JSON.parse(ctx.localStorage.getItem('ogarioSettings')!) as Record<string, unknown>)['macroFeeding'] === 4);
        sl.val(5); sl.trigger('input');
        hide.forEach((f) => f());
        const hideSaves = saves;
        hide.forEach((f) => f());
        check('a slider not let go: pagehide saves the pending value once', hide.length === 1 && hideSaves === 2 && saves === 2 && A3._lmSettingsSaveT === null &&
            (JSON.parse(ctx.localStorage.getItem('ogarioSettings')!) as Record<string, unknown>)['macroFeeding'] === 5);
        feeds = 0;
        A3.setSettings('macroFeeding', 6);
        A3.setSettings('profileNumber', 30);
        check('setSettings of a slider setting: the slider and its value show it, its callback runs once', els['macroFeeding-slider'].value === '6' && els['macroFeeding-value'].text === '6' && feeds === 1 &&
            els['profileNumber-slider'].value === '30' && els['profileNumber-value'].text === '30' && counts === 1);
        A3.setSettings('profileNumber', 15);
        const rs: RsState = els['macroFeeding-slider'].rs = { updates: [], knob: 6, round: false };
        A3.setSettings('macroFeeding', 9);
        check('setSettings from code moves the slider knob (rangeslider update)', rs.knob === 9 && rs.updates.length === 1 && rs.updates[0] === true);
        feeds = 0;
        sl.val(7); sl.trigger('input');
        check('a drag does not ask the plugin to move its knob again', rs.updates.length === 1 && S.macroFeeding === 7 && feeds === 1);
        rs.round = true; feeds = 0;
        A3._lmKnobSync = false;
        A3.setSettings('macroFeeding', 12);
        A3._lmSliderKnob('macroFeeding');
        check("the plugin's own 'input' while it moves the knob is no drag: the setting and the slider keep the value", S.macroFeeding === 12 && els['macroFeeding-slider'].value === '12' && feeds === 1 && !A3._lmKnobSync);
        els['profileNumber-slider'].rs = null;
        A3.setSettings('profileNumber', 20);
        check('a slider the plugin has not set up yet is left to it', els['profileNumber-slider'].value === '20');
        A3.setSettings('profileNumber', 15);
    } finally {
        ctx.$ = q0; ctx.setTimeout = st0; ctx.addEventListener = ael0;
        S.macroFeeding = D.macroFeeding; S.profileNumber = D.profileNumber;
    }
}

// ── #233 DLM-13: a setting's text box (the real addInputBox, through setSettings since #232 ARCH-01) run end to end:
// the typed text, the schema, the box, the setter and settingApplied (#232's check below reads the sources)
if (groups.on()) {
    const anchor = main.indexOf("customBgSectorsSymbol: 'settings.customBgSectorsSymbol'");
    const a = main.lastIndexOf('        addInputBox(', anchor), b = main.indexOf('        _lmAddInputReset(', anchor);
    check('#233 the Settings text box builder (addInputBox) found', anchor > 0 && a > 0 && b > a);
    interface BoxEl { id: string; tagName: string; type: string; value: string; h: Record<string, (this: BoxEl) => void> }
    const els: Record<string, BoxEl> = {};
    const fakeQ = (x: unknown) => {
        const el = typeof x === 'string' && x.charAt(0) === '#' ? els[x.slice(1)] : null;
        const w = {
            length: el ? 1 : 0,
            append(html: unknown) { String(html).replace(/<input id="([^"]+)"/g, (_m, id: string) => { els[id] = { id, tagName: 'INPUT', type: 'text', value: '', h: {} }; return ''; }); return w; },
            val(v?: unknown) { if (v === undefined) return el ? el.value : undefined; if (el) el.value = String(v); return w; },
            on(ev: string, fn: (this: BoxEl) => void) { if (el) el.h[ev] = fn; return w; }
        };
        return w;
    };
    const A4 = vm.runInContext('({\n' + ss + main.slice(a, b) + '\n})', ctx) as AppMenuObj;
    let saves = 0, sets = 0;
    const applied: string[] = [];
    A4.saveSettings = function (this: AppMenuObj, o: unknown, n: string) { saves++; return app.saveSettings.call(this, o, n); };
    A4._lmLoadOptSounds = function () { };
    A4.escapeHTML = (s: unknown) => String(s == null ? '' : s);
    A4['_lmAddInputReset'] = function () { };
    A4['setMessageSound'] = () => { sets++; };
    const keep = { $: ctx.$, doc: ctx.document, g1a: ctx['_lmG1a'], st: ctx.setTimeout, msg: S.messageSound };
    const H = ctx._lmHooks as unknown as { on(n: string, f: (d: { key: string }) => void): void; off(n: string, f: (d: { key: string }) => void): void };
    const onApplied = (d: { key: string }) => { if (d.key === 'messageSound') applied.push(d.key); };
    const addBox = A4['addInputBox'] as (id: string, name: string, holder: string, cb: string) => void;
    ctx.$ = fakeQ; ctx.document = { getElementById: (id: string) => els[id] || null }; ctx['_lmG1a'] = () => '';
    ctx.setTimeout = () => 1;
    H.on('settingApplied', onApplied);
    try {
        addBox.call(A4, '.soundsGroup', 'messageSound', 'game1.ph.soundUrl', 'setMessageSound');
        const box = els['messageSound'];
        check('#233 the box shows the setting', !!box && box.value === String(S.messageSound));
        /* an old sound address (the sounds/ folder before it moved under LMexpress/assets/): the schema puts it where it is served now */
        const old = 'https://www.legendmod.ml/sounds/chat-message.mp3', now = (ctx['lmAssetAddress'] as (v: string) => string)(old);
        saves = 0;
        box.value = old; box.h['change']!.call(box);
        check('#233 a typed old sound address is checked by the schema like an import (lmSettingValue): stored and shown where it is served now',
            now !== old && S.messageSound === now && box.value === now && saves === 1, String(S.messageSound) + ' | ' + box.value);
        check('#233 the box\'s change runs the setting\'s own setter once and sends settingApplied (it skipped the event before)', sets === 1 && applied.length === 1, sets + '/' + applied.length);
        box.h['change']!.call(box);
        check('#233 the same text again: the setter does not run a second time', sets === 1 && applied.length === 2);
        const def = String(D.messageSound);
        box.value = def; box.h['change']!.call(box);
        check('#233 the default back (the box\'s reset): stored, setter once more', S.messageSound === def && sets === 2);
    } finally {
        H.off('settingApplied', onApplied);
        ctx.$ = keep.$; ctx.document = keep.doc; ctx['_lmG1a'] = keep.g1a; ctx.setTimeout = keep.st; S.messageSound = keep.msg;
    }
}

// ── S5b2 the switches and sliders of a settings sub-panel are made when it is first shown (the real _lmLazyWidgets / _lmPanelWidgets)
if (groups.on()) {
    interface WEl {
        name: string; parent: WEl | null; panel: boolean; display: string; attrs: Record<string, string>;
        closest(s: string): WEl | null; setAttribute(k: string, v: string): void; getAttribute(k: string): string | null;
        removeAttribute(k: string): void; querySelectorAll(s: string): WEl[]; querySelector(s: string): WEl | null;
        classList: { contains(c: string): boolean };
    }
    type RoEntry = { target: WEl; contentRect: { width: number; height: number } };
    const all: WEl[] = [];
    const inside = (n: WEl, root: WEl): boolean => { for (let p = n.parent; p; p = p.parent) if (p === root) return true; return false; };
    const mk = (name: string, parent: WEl | null, panel: boolean, display?: string): WEl => {
        const e: WEl = {
            name, parent, panel, display: display || 'block', attrs: {},
            closest(s: string) { for (let n: WEl | null = e; n; n = n.parent) if (s === '.submenu-panel' && n.panel) return n; return null; },
            setAttribute(k: string, v: string) { e.attrs[k] = v; },
            getAttribute(k: string) { return k in e.attrs ? e.attrs[k] : null; },
            removeAttribute(k: string) { delete e.attrs[k]; },
            querySelectorAll() { return all.filter(n => 'data-lm-lazy' in n.attrs && inside(n, e)); },
            querySelector(s: string) { return e.querySelectorAll(s)[0] || null; },
            classList: { contains(c: string) { return c === 'submenu-panel' && e.panel; } }
        };
        all.push(e);
        return e;
    };
    const menu = mk('menu', null, false), shownP = mk('shown', menu, true), hiddenP = mk('hidden', menu, true, 'none');
    const a = mk('a', shownP, false), b = mk('b', hiddenP, false), out = mk('out', null, false);
    const made: string[] = [], observed = new Set<WEl>(), ro: { cb: ((l: RoEntry[]) => void) | null } = { cb: null };
    const ro0 = ctx['ResizeObserver'], gcs0 = ctx['getComputedStyle'];
    ctx['ResizeObserver'] = function (this: { observe(p: WEl): void; unobserve(p: WEl): void }, cb: (l: RoEntry[]) => void) {
        ro.cb = cb; this.observe = (p) => { observed.add(p); }; this.unobserve = (p) => { observed.delete(p); };
    };
    ctx['getComputedStyle'] = (e: WEl) => ({ display: e.display });
    interface LazyApp { _lmLazyWidgets(els: WEl[], kind: string, make: (el: WEl) => void): void; _lmPanelWidgets(root: WEl): void }
    const lazySrc = '({\n' + mainAst.through('_lmLazyWidgets', '_lmPanelWidgets') + '\n})';
    try {
        const LZ = vm.runInContext(lazySrc, ctx) as LazyApp;
        LZ._lmLazyWidgets([a, b, out], 'switch', (el) => { made.push(el.name); });
        check('lazy widgets: one outside the settings sub-panels is made at once, the others wait (marked, their panels observed)',
            J(made) === J(['out']) && a.attrs['data-lm-lazy'] === 'switch' && b.attrs['data-lm-lazy'] === 'switch' && observed.has(shownP) && observed.has(hiddenP) && observed.size === 2, J(made));
        LZ._lmPanelWidgets(menu);
        LZ._lmPanelWidgets(menu);
        check('lazy widgets: a shown menu panel makes those of its shown sub-panel, once; a hidden sub-panel keeps its widget waiting',
            J(made) === J(['out', 'a']) && !('data-lm-lazy' in a.attrs) && b.attrs['data-lm-lazy'] === 'switch' && !observed.has(shownP) && observed.has(hiddenP), J(made));
        hiddenP.display = 'block';
        if (ro.cb) ro.cb([{ target: hiddenP, contentRect: { width: 0, height: 0 } }]);
        const before = made.length;
        if (ro.cb) ro.cb([{ target: hiddenP, contentRect: { width: 300, height: 200 } }]);
        check('lazy widgets: a sub-panel shown another way (the observer, once it has a size) makes its widget; nothing is observed after',
            before === 2 && J(made) === J(['out', 'a', 'b']) && observed.size === 0, J(made));
        ctx['ResizeObserver'] = undefined;
        made.length = 0;
        (vm.runInContext(lazySrc, ctx) as LazyApp)._lmLazyWidgets([a, b, out], 'slider', (el) => { made.push(el.name); });
        check('lazy widgets: without a ResizeObserver every widget is made at once', J(made) === J(['a', 'b', 'out']) && !('data-lm-lazy' in b.attrs), J(made));
    } finally {
        ctx['ResizeObserver'] = ro0; ctx['getComputedStyle'] = gcs0;
    }
    /* #226: a section another Settings category hides (or the search) and a row the search hides keep their widgets
     * waiting; shown later (the category, the search cleared) they are made, once */
    {
        const cAll: WEl[] = [];
        const cmk = (name: string, parent: WEl | null, cls: string, display?: string): WEl => {
            const e: WEl = {
                name, parent, panel: cls === 'submenu-panel', display: display || 'block', attrs: {},
                closest(s: string) {
                    const want = s.replace(/^\./, '');
                    for (let n: WEl | null = e; n; n = n.parent) if ((n as WEl & { cls: string }).cls === want) return n;
                    return null;
                },
                setAttribute(k: string, v: string) { e.attrs[k] = v; },
                getAttribute(k: string) { return k in e.attrs ? e.attrs[k] : null; },
                removeAttribute(k: string) { delete e.attrs[k]; },
                querySelectorAll() { return cAll.filter(n => 'data-lm-lazy' in n.attrs && inside(n, e)); },
                querySelector(s: string) { return e.querySelectorAll(s)[0] || null; },
                classList: { contains(c: string) { return c === cls; } }
            };
            (e as WEl & { cls: string }).cls = cls;
            cAll.push(e);
            return e;
        };
        const tab = cmk('tab', null, 'menu-panel'), list = cmk('list', tab, 'submenu-panel');
        const gameplay = cmk('gameplay', list, 'options-box'), graphics = cmk('graphics', list, 'options-box', 'none');
        const row = cmk('row', gameplay, 'label'), hitRow = cmk('hitRow', gameplay, 'label');
        const w1 = cmk('w1', hitRow, 'input'), w2 = cmk('w2', row, 'input'), w3 = cmk('w3', graphics, 'input');
        (row as WEl & { cls: string }).cls = 'lm-ss-hide';
        const made: string[] = [];
        const gcs0 = ctx['getComputedStyle'], ro0 = ctx['ResizeObserver'];
        ctx['getComputedStyle'] = (e: WEl) => ({ display: e.display });
        ctx['ResizeObserver'] = function (this: { observe(p: WEl): void; unobserve(p: WEl): void }) { this.observe = () => { }; this.unobserve = () => { }; };
        try {
            const LZ = vm.runInContext('({\n' + mainAst.through('_lmLazyWidgets', '_lmPanelWidgets') + '\n})', ctx) as { _lmLazyWidgets(els: WEl[], kind: string, make: (el: WEl) => void): void; _lmPanelWidgets(root: WEl): void };
            LZ._lmLazyWidgets([w1, w2, w3], 'switch', (el) => { made.push(el.name); });
            LZ._lmPanelWidgets(tab);
            const first = J(made);
            (row as WEl & { cls: string }).cls = 'label'; graphics.display = 'block';
            LZ._lmPanelWidgets(list); LZ._lmPanelWidgets(list);
            check('#226 lazy widgets: only the shown category and the rows a search shows are made; the others when they show, once',
                first === J(['w1']) && J(made) === J(['w1', 'w2', 'w3']) && !('data-lm-lazy' in w3.attrs), J({ first, made }));
        } finally { ctx['getComputedStyle'] = gcs0; ctx['ResizeObserver'] = ro0; }
    }
}

// ── #226 Settings in six categories: every section in exactly one, every setting row once, the moved rows where the
// issue puts them, the category rules of the stylesheet, one tab handler (static: the builder's own source)
if (groups.on()) {
    const rd = (p: string) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
    /* the source without its line comments (old calls kept there as notes); the built script for the parts run here */
    const mb = rd('LMexpress/engine/core/app/app-menu-build.ts').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
    const mbJs = rd('LMexpress/engine/core/app/app-menu-build.js');
    const catsSrc = (/var CATS = (\[[\s\S]*?\n\s*\]);/.exec(mbJs) || [])[1] || '[]';
    const cats = vm.runInNewContext('(' + catsSrc + ')') as { id: string; key: string; icon: string; groups: string[] }[];
    /* the sections the builder makes (addOptions' second argument) and the two mounted later by their modules */
    const built = Array.from(mb.matchAll(/this\.addOptions\((?:\[[^\]]*\]|\[\][^,]*|\[[\s\S]*?\]\.filter\([\s\S]*?\)), "(\w+)"/g)).map((m) => m[1]!);
    const late = [['voiceGroup', 'LMexpress/modules/voice/voice-chat.ts', 'options-box voiceGroup'], ['mobileTouchGroup', 'LMmobile/LMmobile.ts', "'options-box mobileTouchGroup'"]]
        .filter((l) => rd(l[1]!).indexOf(l[2]!) >= 0).map((l) => l[0]!);
    const named = cats.flatMap((c) => c.groups);
    const once = named.every((g) => named.filter((x) => x === g).length === 1);
    const allNamed = built.concat(late).every((g) => named.indexOf(g) >= 0) && named.every((g) => built.indexOf(g) >= 0 || late.indexOf(g) >= 0);
    check('#226 six categories (Gameplay, Graphics, HUD, Chat & Audio, Multibox & Touch, General) with existing icons; each section in exactly one, every built or late section named',
        cats.map((c) => c.id).join() === 'gameplay,graphics,hud,chat,multibox,general' && once && allNamed && late.length === 2 &&
        cats.every((c) => /^ogicon-[a-z0-9-]+$/.test(c.icon) && new RegExp('\\.' + c.icon + ':before').test(rd('LMexpress/css/ogicomoon.css').replace(/\s/g, ''))),
        J({ cats: cats.map((c) => c.id), built, late, once, allNamed }));
    /* every setting row of the builder once, with its section (addOptions lists, addOptionTo / addChoiceBox / addSliderBox / addInputBox) */
    const rows: Record<string, string[]> = {};
    const add = (k: string, g: string) => { (rows[k] = rows[k] || []).push(g); };
    /* (Extras has two lists, agar.io's and the other servers': the second is the first without Block popups) */
    const elseExtras = '} else {\n                this.addOptions(["hideUserForms", "showDevConsole"], "extrasGroup");';
    const mbRows = mb.indexOf(elseExtras) > 0 && mb.indexOf('this.addOptions(["blockPopups", "hideUserForms", "showDevConsole"], "extrasGroup");') > 0 ? mb.replace(elseExtras, '} else {') : mb;
    for (const m of mbRows.matchAll(/this\.addOptions\((\[[^\]]*\])[^,]*, "(\w+)"/g)) (vm.runInNewContext('(' + m[1]! + ')') as string[]).forEach((k) => { add(k, m[2]!); });
    for (const m of mbRows.matchAll(/this\.add(?:OptionTo|ChoiceBox|SliderBox|InputBox)\(['"]\.(\w+)['"], ['"](\w+)['"]/g)) add(m[2]!, m[1]!);
    const twice = Object.keys(rows).filter((k) => rows[k]!.length > 1);
    const want: Record<string, string> = { settingsAutoSync: 'profiles', reducedMotion: 'accessibilityGroup', mobileVibration: 'vibrationGroup', notificationCentre: 'notifyGroup',
        clanTrophyReports: 'clanGroup', autobrewing: 'macroGroup', potionsDrinker: 'macroGroup', mergeTimer: 'mergeGroup', showDevConsole: 'extrasGroup' };
    const catOfGroup = (g: string) => (cats.find((c) => c.groups.indexOf(g) >= 0) || { id: '' }).id;
    const wantCat: Record<string, string> = { settingsAutoSync: 'general', reducedMotion: 'general', mobileVibration: 'multibox', notificationCentre: 'chat',
        clanTrophyReports: 'gameplay', autobrewing: 'gameplay', potionsDrinker: 'gameplay', mergeTimer: 'gameplay', showDevConsole: 'general' };
    const misplaced = Object.keys(want).filter((k) => J(rows[k]) !== J([want[k]]) || catOfGroup(want[k]!) !== wantCat[k]);
    check('#226 every setting row of the Settings builder once; the moved rows in their new section and category (not copied)',
        Object.keys(rows).length > 150 && !twice.length && !misplaced.length && /\$\('\.lm-presets-row'\)\.first\(\)\.appendTo\(\$\('#og-options > \.options-box\.profiles'\)\.first\(\)\);/.test(mb),
        J({ rows: Object.keys(rows).length, twice, misplaced: misplaced.map((k) => k + ':' + J(rows[k])) }));
    /* the stylesheet rules: a category hides every section of the others; General also hides none it does not know */
    const cssSrc = (/var catCss = (CATS\.map[\s\S]*?\n\s*\}\)\.join\(''\));/.exec(mbJs) || [])[1] || "''";
    const css = String(vm.runInNewContext(cssSrc, { CATS: cats }));
    const rules = css.split('}').filter(Boolean).map((r) => r.split('{')[0]!);
    const hides = (cid: string, g: string) => {
        const rule = rules.find((r) => r.indexOf('.lm-cat-' + cid + '>') >= 0) || '';
        return cid === 'general' ? rule.split(',').indexOf('#og-options.lm-cat-general>.options-box.' + g) >= 0 : rule.indexOf(':not(.' + g + ')') < 0;
    };
    const cssOk = rules.length === 6 && cats.every((c) => named.concat(['someLateGroup']).every((g) => hides(c.id, g) === (catOfGroup(g) !== c.id && !(c.id === 'general' && g === 'someLateGroup'))));
    /* one click handler: the .submenu-tabs handler of app-ui-bindings sends a category link to _lmSettingsCategory before switchMenuTabs */
    const ub = rd('LMexpress/engine/core/app/app-ui-bindings.ts');
    const oneHandler = /var cat = this\.getAttribute\('data-lm-cat'\);\s*if \(cat !== null\) \{ if \(typeof app\._lmSettingsCategory === 'function'\) app\._lmSettingsCategory\(cat\); return; \}\s*app\.switchMenuTabs\(\$\(this\), "submenu-panel"\);/.test(ub) &&
        (mb.match(/lm-set-cats/g) || []).length === 1 && !/\.on\('click', '\.lm-set-cats|lm-set-cats[^\n]*\.on\(/.test(mb);
    /* the jump to a setting chooses its category first (smalltools jumpSetting) and the Theme hint opens its Theme part */
    const st = rd('LMexpress/modules/smalltools.ts');
    const jumps = /app\._lmSettingsReveal\(id\);[\s\S]{0,400}tab\.click\(\);/.test(st) && /\$\('#theme > \.submenu-tabs a\[href="#' \+ sub \+ '"\]'\)\.first\(\)\.trigger\('click'\);/.test(mb);
    check('#226 the category stylesheet (each category hides the others\' sections, General also any section no category names), one tab click handler, jumps reveal their category',
        cssOk && oneHandler && jumps, J({ rules: rules.length, oneHandler, jumps }));
}

// ── S5b3 the colour pickers of the Theme sub-panels wait too (the real _lmAddThemeColorBox with the real
// _lmLazyWidgets / _lmPanelWidgets); a plugin call before then (an import, the Theme workshop) makes the picker first
if (groups.on()) {
    type Fn = (...a: unknown[]) => unknown;
    interface PEl {
        name: string; inPanel: PEl | null; isPanel: boolean; attrs: Record<string, string>; data: Record<string, unknown>;
        closest(s: string): PEl | null; setAttribute(k: string, v: string): void; getAttribute(k: string): string | null;
        hasAttribute(k: string): boolean; removeAttribute(k: string): void; querySelectorAll(s: string): PEl[]; querySelector(s: string): PEl | null;
    }
    const els: PEl[] = [], made: string[] = [], calls: string[] = [], bound: string[] = [];
    const mk = (name: string, inPanel: PEl | null, isPanel: boolean): PEl => {
        const e: PEl = {
            name, inPanel, isPanel, attrs: {}, data: {},
            closest(s: string) { return s !== '.submenu-panel' ? null : e.isPanel ? e : e.inPanel && e.inPanel.isPanel ? e.inPanel : null; },
            setAttribute(k: string, v: string) { e.attrs[k] = v; },
            getAttribute(k: string) { return k in e.attrs ? e.attrs[k] : null; },
            hasAttribute(k: string) { return k in e.attrs; },
            removeAttribute(k: string) { delete e.attrs[k]; },
            querySelectorAll() { return els.filter((n) => n.inPanel === e && 'data-lm-lazy' in n.attrs); },
            querySelector(s: string) { return e.querySelectorAll(s)[0] || null; }
        };
        els.push(e);
        return e;
    };
    const panel = mk('theme-main', null, true), loose = mk('loose', null, false);
    const pickers: Record<string, PEl> = { '#theme-main .bgColor-picker': mk('bgColor', panel, false), '#theme-main .hudColor-picker': mk('hudColor', panel, false), '#elsewhere .gridColor-picker': mk('gridColor', loose, false) };
    /* the vendor plugin's call: options make a picker unless one is there; a method name runs on the one there (none: TypeError) */
    interface PWrap {
        get(): PEl[]; each(fn: (this: PEl) => void): PWrap; on(ev: string): PWrap; val(): PWrap; append(): PWrap;
        data(k: string, v?: unknown): unknown; removeData(k: string): PWrap; colorpicker(o: unknown, ...rest: unknown[]): unknown;
    }
    const wrap = (list: PEl[]): PWrap => {
        const w: PWrap = {
            get: () => list,
            each(fn) { list.forEach((e) => fn.call(e)); return w; },
            on(ev) { list.forEach((e) => bound.push(e.name + ':' + ev)); return w; },
            val() { return w; }, append() { return w; },
            data(k, ...v) { if (v.length) { list.forEach((e) => { e.data[k] = v[0]; }); return w; } return list[0] ? list[0].data[k] : undefined; },
            removeData(k) { list.forEach((e) => { delete e.data[k]; }); return w; },
            colorpicker(o, ...rest) {
                let out: unknown = w;
                list.forEach((e) => {
                    const g = e.data['colorpicker'] as Record<string, Fn> | undefined;
                    if (typeof o === 'string') { out = (g as Record<string, Fn>)[o](...rest); return; }
                    if (g) return;
                    made.push(e.name + ':' + (o as { format: string }).format);
                    e.data['colorpicker'] = { setValue(v: unknown) { calls.push(e.name + '=' + String(v)); } };
                });
                return out;
            }
        };
        return w;
    };
    const roObserved = new Set<PEl>();
    const pctx = vm.createContext({
        Array, defaultSettings: {}, textLanguage: {}, ogario: {}, _lmG1e: (s: unknown) => String(s),
        ResizeObserver: function (this: { observe(p: PEl): void; unobserve(p: PEl): void }) { this.observe = (p) => { roObserved.add(p); }; this.unobserve = (p) => { roObserved.delete(p); }; },
        getComputedStyle: () => ({ display: 'block' }),
        $: (x: unknown) => (typeof x === 'string' ? wrap(pickers[x] ? [pickers[x]] : []) : wrap([x as PEl]))
    }) as vm.Context & { window?: unknown; application?: unknown; ResizeObserver?: unknown };
    pctx.window = pctx;
    interface LazyApp2 { _lmPanelWidgets(root: PEl): void }
    interface PickerOwner { _lmAddThemeColorBox(id: string, name: string, cb: string | undefined, format: string): void }
    const LZ2 = vm.runInContext('({\n' + mainAst.through('_lmLazyWidgets', '_lmPanelWidgets') + '\n})', pctx) as LazyApp2;
    pctx.application = LZ2;
    const PS = vm.runInContext('({\n' + mainAst.span('_lmAddThemeColorBox', 'addColorBox') + '\n})', pctx) as PickerOwner;
    PS._lmAddThemeColorBox('#theme-main', 'bgColor', undefined, 'hex');
    PS._lmAddThemeColorBox('#theme-main', 'hudColor', undefined, 'rgba');
    PS._lmAddThemeColorBox('#elsewhere', 'gridColor', undefined, 'hex');
    const bg = pickers['#theme-main .bgColor-picker'], hud = pickers['#theme-main .hudColor-picker'];
    check('colour pickers: one outside a Theme sub-panel is made at once, those inside wait (marked, a stand-in, the panel observed, the change handler bound)',
        J(made) === J(['gridColor:hex']) && bg.attrs['data-lm-lazy'] === 'colorpicker-hex' && hud.attrs['data-lm-lazy'] === 'colorpicker-rgba'
        && !!bg.data['colorpicker'] && roObserved.has(panel) && bound.length === 3, J(made));
    wrap([bg]).colorpicker('setValue', '#123456');
    check('colour pickers: a setValue call before the panel is shown makes that picker (its format) and runs on it, once',
        J(made) === J(['gridColor:hex', 'bgColor:hex']) && J(calls) === J(['bgColor=#123456']) && !('data-lm-lazy' in bg.attrs), J([made, calls]));
    wrap([bg]).colorpicker('setValue', '#654321');
    LZ2._lmPanelWidgets(panel);
    check('colour pickers: the panel shown makes the others with their format; the one made already is not made again',
        J(made) === J(['gridColor:hex', 'bgColor:hex', 'hudColor:rgba']) && J(calls) === J(['bgColor=#123456', 'bgColor=#654321']) && !roObserved.has(panel), J(made));
    made.length = 0;
    pctx.ResizeObserver = undefined;
    const late = mk('late', panel, false);
    pickers['#theme-main .late-picker'] = late;
    PS._lmAddThemeColorBox('#theme-main', 'late', undefined, 'hex');
    check('colour pickers: without a ResizeObserver a picker is made at once, no stand-in', J(made) === J(['late:hex']) && !('data-lm-lazy' in late.attrs), J(made));
}

// ── S5b4 HEX colour fields (owner order 2026-12-15): off by default (no field), the parse and its validation,
// the field <-> picker sync both ways, and the switch turned off and on without a reload (the real members of
// app-theme-controls with a small DOM and a vendor picker stand-in)
if (groups.on()) {
    type Ls = (e: HEv) => void;
    interface HEv { type: string; key?: string; stopped?: boolean; prevented?: boolean; relatedTarget?: unknown; stopPropagation(): void; preventDefault(): void }
    class HEl {
        tag: string; kids: HEl[] = []; parentNode: HEl | null = null; cls = new Set<string>(); attrs: Record<string, string> = {};
        style: Record<string, string> = {}; value = ''; type = ''; maxLength = 0; placeholder = ''; ls: Record<string, Ls[]> = {}; data: Record<string, unknown> = {};
        constructor(tag: string, cls?: string) { this.tag = tag.toUpperCase(); (cls || '').split(' ').filter(Boolean).forEach((c) => this.cls.add(c)); }
        get className() { return Array.from(this.cls).join(' '); }
        set className(v: string) { this.cls = new Set(v.split(' ').filter(Boolean)); }
        get classList() { const s = this.cls; return { contains: (c: string) => s.has(c), add: (c: string) => { s.add(c); }, remove: (c: string) => { s.delete(c); }, toggle: (c: string, on: boolean) => { if (on) s.add(c); else s.delete(c); } }; }
        get nextSibling(): HEl | null { const p = this.parentNode; return p ? p.kids[p.kids.indexOf(this) + 1] || null : null; }
        setAttribute(k: string, v: string) { this.attrs[k] = String(v); }
        getAttribute(k: string) { return k in this.attrs ? this.attrs[k]! : null; }
        removeAttribute(k: string) { delete this.attrs[k]; }
        addEventListener(t: string, f: Ls) { (this.ls[t] = this.ls[t] || []).push(f); }
        fire(type: string, extra?: Partial<HEv>): HEv {
            const e: HEv = Object.assign({ type, stopPropagation() { e.stopped = true; }, preventDefault() { e.prevented = true; } }, extra || {});
            (this.ls[type] || []).forEach((f) => f.call(this, e));
            return e;
        }
        all(): HEl[] { return this.kids.reduce((a: HEl[], k) => a.concat([k], k.all()), []); }
        match(sel: string) { const m = /^(\w+)?(?:\.([\w-]+))?$/.exec(sel); return !!m && (!m[1] || m[1].toUpperCase() === this.tag) && (!m[2] || this.cls.has(m[2])); }
        querySelector(sel: string) { return this.all().find((k) => k.match(sel)) || null; }
        querySelectorAll(sel: string) { return this.all().filter((k) => k.match(sel)); }
        appendChild(c: HEl) { return this.insertBefore(c, null); }
        insertBefore(c: HEl, ref: HEl | null) { c.parentNode = this; const i = ref ? this.kids.indexOf(ref) : -1; if (i < 0) this.kids.push(c); else this.kids.splice(i, 0, c); return c; }
        removeChild(c: HEl) { this.kids = this.kids.filter((k) => k !== c); c.parentNode = null; return c; }
        contains(n: HEl | null): boolean { return !!n && (n === this || this.kids.some((k) => k.contains(n))); }
    }
    const body = new HEl('body');
    const hexOf = (v: string) => { const m = /^#([0-9a-f]{6})$/i.exec(v); const r = /^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/.exec(v); return m ? { r: parseInt(m[1]!.slice(0, 2), 16), g: parseInt(m[1]!.slice(2, 4), 16), b: parseInt(m[1]!.slice(4, 6), 16), a: 1 } : r ? { r: +r[1]!, g: +r[2]!, b: +r[3]!, a: +r[4]! } : { r: 0, g: 0, b: 0, a: 1 }; };
    interface FakeCp { picker: HEl[]; element: HEl[]; color: { toRGB(): { r: number; g: number; b: number; a: number }; toHex(): string }; setValue(v: string): void; show(): void; hide(): void }
    const saved: string[] = [];
    let HS: Record<string, (...a: unknown[]) => unknown> = {};
    /* a vendor picker: its popup (saturation, hue, alpha, the selected-colour bar) in the body; setValue saves through the box's handler and fires changeColor */
    const picker = (name: string, alpha: boolean, start: string) => {
        const el = new HEl('div', 'input-group colorpicker-element ' + name);
        const box = new HEl('div', 'colorpicker dropdown-menu colorpicker-hidden' + (alpha ? ' colorpicker-with-alpha' : ''));
        ['colorpicker-saturation', 'colorpicker-hue', 'colorpicker-alpha', 'colorpicker-color', 'colorpicker-selectors'].forEach((c) => box.appendChild(new HEl('div', c)));
        body.appendChild(el); body.appendChild(box);
        let rgb = hexOf(start);
        const cp: FakeCp = {
            picker: [box], element: [el],
            color: { toRGB: () => rgb, toHex: () => '#' + [rgb.r, rgb.g, rgb.b].map((n) => ('0' + n.toString(16)).slice(-2)).join('') },
            setValue(v: string) { rgb = hexOf(v); saved.push(name + '=' + v); HS['_lmHexFieldEvent']!('changeColor', el); },
            show() { box.cls.delete('colorpicker-hidden'); box.cls.add('colorpicker-visible'); HS['_lmHexFieldEvent']!('showPicker', el); },
            hide() { box.cls.delete('colorpicker-visible'); box.cls.add('colorpicker-hidden'); }
        };
        el.data['colorpicker'] = cp;
        return { el, box, cp, drag(v: string) { rgb = hexOf(v); HS['_lmHexFieldEvent']!('changeColor', el); } };
    };
    const dms = { hexColorFields: false };
    const hdoc = { activeElement: null as HEl | null, createElement: (t: string) => new HEl(t), querySelectorAll: (s: string) => body.querySelectorAll(s) };
    const hctx = vm.createContext({ Array, Math, Number, String, parseInt, Node: HEl, document: hdoc, defaultmapsettings: dms, lmT: (k: string) => 'T:' + k, $: (e: HEl) => ({ data: (k: string) => e.data[k] }) });
    HS = vm.runInContext('({\n' + mainAst.span('_lmHexParse', 'addSliderBox') + '\n})', hctx) as Record<string, (...a: unknown[]) => unknown>;
    const P = (t: string, a: boolean) => HS['_lmHexParse']!(t, a);
    check('HEX colour fields: off by default (the schema names its owner and the files that use it)',
        D['hexColorFields'] === false && !!SCH['hexColorFields'] && J(SCH['hexColorFields']!.consumers) === J(['app-theme-controls', 'app-menu']), J(SCH['hexColorFields']));
    check('HEX colour fields: #RGB, #RRGGBB (# optional, any case) parse; #RRGGBBAA only with alpha; anything else is refused',
        P('#abc', false) === '#aabbcc' && P('ABCDEF', false) === '#abcdef' && P(' #A1b2C3 ', false) === '#a1b2c3' && P('#11223380', true) === 'rgba(17,34,51,0.5)'
        && P('#11223380', false) === null && P('#12', false) === null && P('#ggg', false) === null && P('', true) === null && P('#1234', true) === null && P('rgb(1,2,3)', false) === null,
        J([P('#abc', false), P('#11223380', true)]));
    check('HEX colour fields: a picker colour as text (#RRGGBB; AA only for a picker with alpha and a colour that is not opaque)',
        HS['_lmHexOf']!({ toRGB: () => ({ r: 255, g: 0, b: 15, a: 1 }) }, true) === '#FF000F' && HS['_lmHexOf']!({ toRGB: () => ({ r: 1, g: 2, b: 3, a: 0.5 }) }, true) === '#01020380'
        && HS['_lmHexOf']!({ toRGB: () => ({ r: 1, g: 2, b: 3, a: 0.5 }) }, false) === '#010203');
    const ring = picker('mbRingColorP1-picker', false, '#ff2fd6'), hud = picker('hudColor-picker', true, 'rgba(0,0,0,0.4)');
    const nodes0 = body.all().length;
    ring.cp.show(); ring.drag('#123456');
    check('HEX colour fields: while off, opening a picker and dragging make nothing (the popup as today)', body.all().length === nodes0 && !ring.box.querySelector('input.lm-cp-hex'));
    ring.cp.hide();
    dms.hexColorFields = true;
    ring.cp.show();
    const f = ring.box.querySelector('input.lm-cp-hex') as HEl;
    check('HEX colour fields: on, the opening picker gets one text field under its selected-colour bar, showing its colour',
        !!f && f.tag === 'INPUT' && ring.box.kids[ring.box.kids.indexOf(ring.box.querySelector('.colorpicker-color')!) + 1] === f && f.value === '#123456'
        && f.getAttribute('aria-label') === 'T:settings.hexColorField' && f.placeholder === '#RRGGBB', f && f.value);
    ring.cp.hide(); ring.cp.show();
    check('HEX colour fields: opening it again makes no second field', ring.box.querySelectorAll('input.lm-cp-hex').length === 1);
    ring.drag('#00ff7f');
    check('HEX colour fields: picker -> field (a drag shows at once)', f.value === '#00FF7F', f.value);
    const md = f.fire('mousedown'), ts = f.fire('touchstart');
    check('HEX colour fields: a press in the field (mouse or touch) reaches neither the picker nor the document, so it takes the focus', !!md.stopped && !!ts.stopped && !md.prevented);
    saved.length = 0;
    f.value = '#0f0';
    const ent = f.fire('keydown', { key: 'Enter' });
    check('HEX colour fields: field -> picker (Enter): set through the picker (the box saves it), the field shows it in full',
        J(saved) === J(['mbRingColorP1-picker=#00ff00']) && f.value === '#00FF00' && !!ent.prevented && f.getAttribute('aria-invalid') === null, J([saved, f.value]));
    saved.length = 0;
    f.value = '#12345';
    f.fire('input');
    const markedTyping = f.getAttribute('aria-invalid') === 'true' && f.classList.contains('lm-cp-hex-bad');
    f.fire('change');
    f.value = 'zzz'; f.fire('keydown', { key: 'Enter' });
    check('HEX colour fields: an invalid value is marked (while typing, on leaving and on Enter) and not applied',
        markedTyping && J(saved) === J([]) && f.getAttribute('aria-invalid') === 'true' && f.style['borderColor'] === '#e5484d', J(saved));
    f.value = 'ABCDEF'; f.fire('input');
    check('HEX colour fields: a valid value clears the mark', f.getAttribute('aria-invalid') === null && !f.classList.contains('lm-cp-hex-bad'));
    f.fire('change');
    hud.cp.show();
    const fa = hud.box.querySelector('input.lm-cp-hex') as HEl;
    saved.length = 0;
    fa.value = '#FF000080'; fa.fire('change');
    check('HEX colour fields: a picker with alpha takes #RRGGBBAA (as rgba) and shows it back; its field says so',
        J(saved) === J(['hudColor-picker=rgba(255,0,0,0.5)']) && fa.value === '#FF000080' && fa.placeholder === '#RRGGBBAA' && fa.getAttribute('data-lm-alpha') === '1', J([saved, fa.value]));
    hud.cp.hide();
    dms.hexColorFields = false;
    HS['_lmHexFieldsApply']!();
    const goneAll = body.querySelectorAll('input.lm-cp-hex').length === 0;
    ring.cp.hide(); ring.cp.show();
    check('HEX colour fields: turned off without a reload, every field goes at once and none comes back on opening', goneAll && !ring.box.querySelector('input.lm-cp-hex') && body.all().length === nodes0);
    dms.hexColorFields = true;
    HS['_lmHexFieldsApply']!();
    check('HEX colour fields: turned on again without a reload, the open picker gets its field now, the closed one when it opens',
        ring.box.querySelectorAll('input.lm-cp-hex').length === 1 && !hud.box.querySelector('input.lm-cp-hex') && (ring.box.querySelector('input.lm-cp-hex') as HEl).value === '#ABCDEF');
    /* the switch: Settings > Accessibility, and setSettings runs the apply for a change from anywhere (an import, a profile) */
    const hm = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-menu.ts'), 'utf8'), hb = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-menu-build.ts'), 'utf8');
    const ht = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-theme-controls.ts'), 'utf8');
    check('HEX colour fields: its switch in Accessibility, setSettings applies a change at once, one document binding of the pickers\' events',
        /addOptions\(\["reducedMotion", "hexColorFields"\], "accessibilityGroup"\)/.test(hb) && /case 'hexColorFields':\s*if \(window\.Settings && typeof window\.Settings\._lmHexFieldsApply === 'function'\) window\.Settings\._lmHexFieldsApply\(\);/.test(hm)
        && (ht.match(/'showPicker\.lmHexField changeColor\.lmHexField'/g) || []).length === 1 && !/LMexpress\/vendor/.test(ht));
}

// ── S5c one path for a value
if (groups.on()) {
    const H = vm.runInContext('({\n' + ss + mainAst.span('toggleSkins', 'boardText') + '\n})', ctx) as AppMenuObj;
    let hs = 0, pend: (() => void) | null = null;
    H.saveSettings = function (this: AppMenuObj, o: unknown, n: string) { hs++; return app.saveSettings.call(this, o, n); };
    H._lmSettingsSaveSoon = app._lmSettingsSaveSoon; H._lmSettingsSaveFlush = app._lmSettingsSaveFlush;
    const hHide: Array<() => void> = [], hSt0 = ctx.setTimeout, hAel0 = ctx.addEventListener;
    ctx.setTimeout = (f: () => void, ms?: number) => { if (ms === 400) pend = f; return 7; };
    ctx.addEventListener = (t: string, f: () => void) => { if (t === 'pagehide') hHide.push(f); };
    H._lmChoiceSync = app2._lmChoiceSync;
    const fx: string[] = [];
    ['setTop5', 'displayStats', 'setAutoResp', 'displayChatInfo', 'skinsModeMsg', '_lmLoadOptSounds'].forEach((n) => { H[n] = function () { fx.push(n); return ''; }; });
    /* the merge sound's owner (mergetimer.js, settingApplied) loads its sound through window.application */
    const appWas = ctx.application;
    ctx.application = H;
    interface BoxEl { type: string; checked: boolean; dispatchEvent(ev: { bubbles: boolean }): void }
    const els: Record<string, BoxEl> = {}, moved: string[] = [];
    const getWas = ctx.document.getElementById, evWas = ctx.Event;
    ctx.Event = function (this: { type: string; bubbles: boolean }, t: string, o?: { bubbles?: boolean }) { this.type = t; this.bubbles = !!(o && o.bubbles); };
    ctx.document.getElementById = (id: string) => els[id] || null;
    const box = (id: string) => (els[id] = { type: 'checkbox', checked: !!S[id], dispatchEvent(ev: { bubbles: boolean }) { moved.push(id); if (ev.bubbles) H.setSettings(id, this.checked); } });
    try {
        ['showTop5', 'showStats', 'autoResp'].forEach(box);
        /* the earlier blocks' values saved first: only the toggled keys are announced */
        app.saveSettings(S, 'ogarioSettings');
        events.length = 0;
        H.setShowTop5(); H.setShowStats(); H.toggleAutoResp();
        const hsNow = hs, evNow = events.length, pendNow = typeof pend === 'function';
        check('hotkeys: each effect once (was twice), the switches follow silently', J(fx) === J(['setTop5', 'displayStats', 'setAutoResp', 'displayChatInfo']) &&
            ['showTop5', 'showStats', 'autoResp'].every((k) => els[k].checked === S[k]) && J(moved) === J(['showTop5', 'showStats', 'autoResp']) || (console.log('   ' + J(fx) + ' ' + J(moved)), false));
        (pend as (() => void) | null)?.();
        check('hotkey toggles: in effect at once, saved once they rest (one save, one settingsChange per key)', hsNow === 0 && evNow === 0 && pendNow && hs === 1 &&
            J(events.map((e) => e[1]).sort()) === J(['autoResp', 'showStats', 'showTop5']) || (console.log('   ' + hsNow + ' ' + evNow + ' ' + hs + ' ' + J(events)), false));
        events.length = 0; hs = 0;
        const sr0 = S['splitRange'], or0 = S.oppRings;
        H.setShowSplitInd();
        const srNow = S['splitRange'], hsInd = hs;
        hHide.forEach((f) => f());
        check('split indicators hotkey: both keys at once, one save on pagehide (was two)', srNow === S.oppRings && hsInd === 0 && hs === 1 && hHide.length === 1 &&
            J(events.map((e) => e[1]).sort()) === J([sr0 !== srNow ? 'splitRange' : '', or0 !== srNow ? 'oppRings' : ''].filter(Boolean).sort()) || (console.log('   ' + J(events) + ' ' + hs), false));
        Object.assign(S, { splitRange: sr0, oppRings: or0 });
        let rs = 0;
        ctx.drawRender = { resizeCanvas() { rs++; } };
        ctx.ogario['highDPI'] = true; S.highDPI = true;
        H.setSettings('highDPI', false);
        check('High DPI off without its switch: canvas resized and the copy in ogario follows', rs === 1 && rd(S, 'highDPI') === false && rd(ctx.ogario, 'highDPI') === false);
        H.setSettings('highDPI', true);
        H.setSettings('highDPI', true);
        check('the same High DPI value again: no second canvas resize', S.highDPI === true && rs === 2);
        const jellyWas = S.jellyPhisycs;
        H.setSettings('performanceMode', true);
        check('setSettings("performanceMode") of an old script: no setting, the effects unchanged', !('performanceMode' in S) && S.highDPI === true && S.jellyPhisycs === jellyWas && rs === 2);
        const presetSet = vm.runInContext('(function (application) {' + mainAst.span('setOpt') + 'return setOpt; })', ctx) as (app: AppMenuObj) => (k: string, v: unknown) => void;
        presetSet(H)('highDPI', false);
        check('a preset without the menu: High DPI through setSettings (canvas resized, copy in ogario)', rd(S, 'highDPI') === false && rd(ctx.ogario, 'highDPI') === false && rs === 3);
        fx.length = 0; S.hudMergeSound = false;
        H.setSettings('hudMergeSound', 'true');
        check('an optional sound switched on with "true" (a script): stored as true and loaded', rd(S, 'hudMergeSound') === true && fx.indexOf('_lmLoadOptSounds') >= 0);
        S.massFormat = 3;
        [false, ' ', [], [0]].forEach((v) => H.setSettings('massFormat', v));
        check('mass format: false, " ", [] and [0] are refused (auto stays), not read as the old 0', S.massFormat === 3);
        H.setSettings('massFormat', 0);
        const mf0 = S.massFormat;
        S.massFormat = 1; H.setSettings('massFormat', '0');
        check('mass format 0 and "0" of older scripts still mean 12.3k or exact', mf0 === 2 && S.massFormat === 1);
    } finally {
        ctx.document.getElementById = getWas; ctx.Event = evWas; ctx.setTimeout = hSt0; ctx.addEventListener = hAel0;
        S.highDPI = D.highDPI; S.massFormat = D.massFormat; S.hudMergeSound = D.hudMergeSound; S.jellyPhisycs = D.jellyPhisycs;
        (['showTop5', 'showStats', 'autoResp'] as const).forEach((k) => { S[k] = D[k]; });
        delete ctx.drawRender;
        /* put back what was there (none when this scenario group runs alone) */
        if (appWas === undefined) delete ctx.application; else ctx.application = appWas;
    }
}

// ── S5d High DPI on by default
if (groups.on()) {
    check('High DPI is on by default (sharp cells and skins at 125-150 % screen scaling)', D.highDPI === true);
    const rc = main.indexOf('        resizeCanvas() {'), a = main.indexOf('var dpr =', rc), b = main.indexOf('var prevDpr', a);
    const dprOf = rc < 0 || a < 0 || b < 0 ? null : new Function('defaultmapsettings', 'window', main.slice(a, b) + '\nreturn dpr;') as (ms: SettingsMap, w: Record<string, unknown>) => number;
    const at = (ms: SettingsMap, w: Record<string, unknown>) => dprOf ? dprOf(ms, w) : NaN;
    const off = Object.assign({}, D, { highDPI: false });
    check('resizeCanvas: the default draws at the screen ratio, at most 2x',
        !!dprOf && at(D, { devicePixelRatio: 1.25 }) === 1.25 && at(D, { devicePixelRatio: 1.5 }) === 1.5 && at(D, { devicePixelRatio: 3.5 }) === 2 && at(D, {}) === 1);
    check('resizeCanvas: High DPI off draws CSS pixels on a computer; a phone keeps its ratio (at most 2x)',
        at(off, { devicePixelRatio: 1.5 }) === 1 && at(off, { devicePixelRatio: 3, LM_IS_MOBILE: true }) === 2);
    check('resizeCanvas: a quality scale below 1 still lowers the default ratio', at(D, { devicePixelRatio: 2, application: { canvasScale: 0.5 } }) === 1);
}

// ── S6 what a setting really does now
const sToasts: Array<[string, string]> = [];
ctx.toastr = { info: (t: string) => sToasts.push(['info', t]), warning: (t: string) => sToasts.push(['warning', t]), success() { } };
ctx.drawRender = { _lmPixi: { renderer: {}, aa: true } };
S.glAntialias = true;
app2.setSettings('glAntialias', false); app2.setSettings('glAntialias', true);
check('anti-aliasing off then on again: "reload" once (the context has it on), not twice', J(sToasts) === J([['info', 'game1.perf.aaReload']]));
check('anti-aliasing: a reload is pending while it differs from the context, or before any context', typeof ctx.lmGlAAPending === 'function' && ctx.lmGlAAPending() === false && (S.glAntialias = false, ctx.lmGlAAPending()) && (ctx.drawRender = { _lmPixi: null }, ctx.lmGlAAPending()));
ctx.drawRender = { _lmPixi: { renderer: {}, aa: true, aaGot: false } };
S.glAntialias = true; sToasts.length = 0;
const aaR = [ctx.lmGlAAState(), ctx.lmGlAAPending()];
app2.setSettings('glAntialias', false);
const aaOff = [ctx.lmGlAAState(), ctx.lmGlAAPending()];
app2.setSettings('glAntialias', true);
check('anti-aliasing refused by the GPU: on warns that it is not there (no reload), off needs nothing', J(aaR) === J(['refused', false]) && J(aaOff) === J(['', false]) && J(sToasts) === J([['warning', 'pkg.hor9w.aaRefused']]), { aaR, aaOff, sToasts });
ctx.drawRender = { _lmPixi: { renderer: {}, aa: false, aaGot: false } };
check('anti-aliasing asked off, then on: a reload is pending', ctx.lmGlAAState() === 'reload' && ctx.lmGlAAPending());
S.glAntialias = true;
let asked = 0, rejectHandled = false;
ctx.Notification = { permission: 'default', requestPermission() { asked++; return { then(ok, bad) { rejectHandled = typeof bad === 'function'; ok('denied'); } }; } };
ctx.navigator = { userActivation: { isActive: false } };
S.mentionNotify = false; sToasts.length = 0;
app2.setSettings('mentionNotify', true);
check('mention notifications switched on without a click (profile auto rule, script): the browser is not asked', asked === 0 && sToasts.length === 0);
S.mentionNotify = false; ctx.navigator.userActivation.isActive = true;
app2.setSettings('mentionNotify', true);
check('switched on by the player: asked once, a refusal is told, a failed request is handled', asked === 1 && rejectHandled && J(sToasts) === J([['warning', 'game1.notif.blocked']]));
check('mention notification: off by default', D.mentionNotify === false);
if (groups.on()) {
    const src = sourceAst.slice(mainAst.sf, mainAst.find('this._lmMentionNotifAt').parent.parent);
    const shown: Array<[string, string, string]> = [];
    interface NotifCtx extends vm.Context {
        document: { hidden: boolean };
        defaultmapsettings: { mentionNotify: boolean };
        Notification: { (t: string, o: { body: string; tag: string }): void; permission?: string };
    }
    const nctx = vm.createContext({ Date, String, window: {}, document: { hidden: true }, defaultmapsettings: { mentionNotify: true }, Notification: null, _lmStreamerOn: false }) as NotifCtx;
    nctx.Notification = function (t: string, o: { body: string; tag: string }) { shown.push([t, o.body, o.tag]); };
    nctx.Notification.permission = 'granted';
    const line = vm.runInContext('(function (_lmMention, rawNick, rawText) {\n' + src + '\n})', nctx) as (this: { _lmMentionNotifAt?: number }, m: boolean, nick: string, text: string) => void;
    const self: { _lmMentionNotifAt?: number } = {};
    line.call(self, true, 'Bob', 'hi Alice');
    line.call(self, true, 'Bob', 'again');
    const one = shown.length === 1 && J(shown[0]) === J(['Bob', 'hi Alice', 'lm-mention']);
    self._lmMentionNotifAt = 0; nctx.document.hidden = false; line.call(self, true, 'Bob', 'x');
    nctx.document.hidden = true; nctx.defaultmapsettings.mentionNotify = false; line.call(self, true, 'Bob', 'x');
    nctx.defaultmapsettings.mentionNotify = true; line.call(self, false, 'Bob', 'x');
    check('mention notification: shown for a mention in a hidden tab, once per 5 s, not with the tab shown, the switch off or no mention', one && shown.length === 1);
}
ctx.legendmod = ctx.ogario = { showFood: true, _lmFoodAutoHid: false, play: true };
const F = vm.runInContext('({\n' + mainAst.span('setShowFood') + mainAst.span('onPlay', 'join') + '\n})', ctx) as {
    play: () => void; hideMenu: () => void; onJoin: () => void; sendPlayerJoin: () => void;
    setShowFood(): void; onPlay(): void; onSpectate(): void;
};
F.play = F.hideMenu = F.onJoin = F.sendPlayerJoin = function () { };
/* the food drawn (drawFood): the player's choice showFood unless Auto hide food hides it (#266 FX-RENDER-18) */
const foodDrawn = () => rd(ctx.ogario, 'showFood') === true && rd(ctx.ogario, '_lmFoodAutoHid') !== true;
S.autoHideFood = true;
F.setShowFood(); F.onPlay();
check('auto hide food on, food hidden by the player, Play: it stays hidden', !foodDrawn());
F.onSpectate(); app2.setSettings('autoHideFood', false);
check('then spectating and auto hide food off: still hidden', !foodDrawn());
S.autoHideFood = true; F.setShowFood(); F.onSpectate();
const specIntent = rd(ctx.ogario, 'showFood') === true;
check('shown by the player, spectating hides it, Play shows it again; the player\'s choice showFood is never written (#266 FX-RENDER-18)', specIntent && !foodDrawn() && (F.onPlay(), foodDrawn()));
if (groups.on()) {
    /* #141 item 1: the mass of the player you control (lmActiveUnit), both ways, 950..1000 gap */
    const unit = { playing: true, mass: 500 };
    ctx.lmActiveUnit = () => unit;
    const AH = (vm.runInContext('(function (LM) { return {\n' + mainAst.span('_lmAutoHideFood', 'drawFood') + '\n}; })', ctx) as (lm: Record<string, unknown>) => { _lmAutoHideFood(): void })(ctx.ogario);
    const intents: unknown[] = [];
    const at = (m: number) => { unit.mass = m; AH._lmAutoHideFood(); intents.push(rd(ctx.ogario, 'showFood')); return foodDrawn(); };
    ctx.ogario['foodIsHidden'] = false;
    const seq = [at(500), at(1200), at(980), at(940), at(1100)];
    check('auto hide food: hidden over 1000, still hidden at 980, shown again below 950, hidden again; showFood (the player\'s choice) stays true (#266 FX-RENDER-18)',
        J(seq) === J([true, false, false, true, false]) && J(intents) === J([true, true, true, true, true]));
    F.setShowFood(); at(940); const manualOn = foodDrawn() && at(1300) === true;
    F.setShowFood(); const manualOff = at(500) === false;
    unit.playing = false; F.setShowFood(); F.onSpectate(); const spect = at(100) === false;
    check('auto hide food: the player\'s own toggle is never undone, and no player alive (spectating) changes nothing', manualOn && manualOff && spect);
    ctx.lmActiveUnit = undefined; ctx.ogario['foodIsHidden'] = false; ctx.ogario['showFood'] = true; ctx.ogario['_lmFoodAutoHid'] = false;
}
S.autoHideFood = false;
{
    /* #266 FX-RENDER-22: the teams pie is drawn by its owner when the view is sized (no per-frame redraw) */
    const p2d = { scale() { }, beginPath() { }, moveTo() { }, arc() { }, fill() { }, fillStyle: '' };
    const pwin = { innerWidth: 1000, innerHeight: 500, devicePixelRatio: 1 };
    const pctx = vm.createContext({ window: pwin, defaultmapsettings: {}, LM: { pieChart: [0.5, 0.5], cells: [] }, Number, Math,
        document: { createElement: () => ({ width: 0, height: 0, getContext: () => p2d }) } });
    const R = vm.runInContext('({\n' + mainAst.symbol('resizeCanvas') + ',\n' + mainAst.symbol('drawPieChart') + ',\npi2: 2 * Math.PI, canvas: { width: 0, height: 0, style: {} } })', pctx) as
        { resizeCanvas(): void; pieChart?: { width: number } };
    R.resizeCanvas();
    const pw1 = R.pieChart ? R.pieChart.width : -1;
    pwin.innerWidth = 400; R.resizeCanvas();
    check('teams pie: drawn by resizeCanvas, also when its opcode 50 came before the canvas had a size, and drawn again at the new size (#266 FX-RENDER-22)',
        pw1 === 200 && !!R.pieChart && R.pieChart.width === 120, pw1 + ',' + (R.pieChart && R.pieChart.width));
}
{
    /* #266 FX-RENDER-07: an Expanding Land map deformation without jelly draws the cell at its render
     * point by moving the context; the cell keeps its world x / y / targetX / targetY during the draw */
    const dctx = vm.createContext({ defaultmapsettings: { jellyPhisycs: false, cellPhysicsMode: 'classic' }, Number });
    const D = vm.runInContext('({\n' + mainAst.symbol('drawLegendWorldDeformedCanvasCell') + ',\n_elMapPointA: { x: 0, y: 0 },' +
        'isLegendWorldMapDeformationVisible() { return true; },' +
        'getLegendWorldMapRenderPoint(x, y, o) { o.x = x * 1.01; o.y = y * 1.01; return o; } })', dctx) as
        { drawLegendWorldDeformedCanvasCell(c: unknown, x: unknown, m?: boolean): unknown };
    const seen: string[] = [];
    const cell = { x: 1000, y: -500, targetX: 1010, targetY: -510, draw(this: { x: number; y: number; targetX: number; targetY: number }) { seen.push([this.x, this.y, this.targetX, this.targetY].join()); } };
    const moves: string[] = [];
    const ctx2 = { save() { moves.push('save'); }, restore() { moves.push('restore'); }, translate(x: number, y: number) { moves.push(x.toFixed(2) + ',' + y.toFixed(2)); } };
    D.drawLegendWorldDeformedCanvasCell(cell, ctx2);
    check('Expanding Land deformation (no jelly): the cell is drawn at its render point by moving the context, its world x / y / target unchanged (#266 FX-RENDER-07)',
        seen.join('|') === '1000,-500,1010,-510' && moves.join('|') === 'save|10.00,-5.00|restore', seen.join('|') + ' / ' + moves.join('|'));
}
ctx.keyBlind = {}; ctx.hotkeys = { Q: 'hk-scanTrick' };
const holds: string[] = [];
ctx.hotkeysCommand = { 'hk-scanTrick': { keyDown() { holds.push('down'); }, keyUp() { holds.push('up'); } }, 'hk-other': { keyDown() { }, keyUp() { holds.push('other up'); } } };
ctx.hotkeysSetup = { inputClassName: 'custom-key-in', getPressedKey: (e: { k: string }) => e.k };
ctx.application = { showMenu() { } };
ctx.addEventListener = function () { };
ctx.document.addEventListener = function () { };
vm.runInContext(mainAst.span('_lmHeldByCode', '_lmMouseCmd'), ctx);
const kev = (k: string) => ({ k, keyCode: k.charCodeAt(0), target: { tagName: 'CANVAS', className: '' }, preventDefault() { } });
ctx.document.onkeydown!(kev('Q')); ctx.hotkeys['Q'] = ''; ctx.document.onkeyup!(kev('Q'));
ctx.hotkeys['Q'] = 'hk-scanTrick'; ctx.document.onkeydown!(kev('Q')); ctx.hotkeys['Q'] = 'hk-other'; ctx.document.onkeyup!(kev('Q'));
check('scan trick key unbound or rebound while held: its keyup still ends the scan trick (not the new command)', J(holds) === J(['down', 'up', 'down', 'up']));
const combo: string[] = [];
ctx.keyBlind = {}; ctx.hotkeys = { Q: 'hk-doubleSplit', 'ALT+Q': 'hk-popSplit' };
ctx.hotkeysCommand = { 'hk-doubleSplit': { keyDown() { combo.push('double'); } }, 'hk-popSplit': { keyDown() { combo.push('pop'); } } };
const kc = (k: string, code: number, rep?: boolean) => ({ k, keyCode: code, repeat: !!rep, target: { tagName: 'CANVAS', className: '' }, preventDefault() { } });
const altQ = () => { ctx.document.onkeydown!(kc('ALT', 18)); ctx.document.onkeydown!(kc('ALT+Q', 81)); };
altQ(); ctx.document.onkeydown!(kc('ALT+Q', 81, true)); ctx.document.onkeyup!(kc('ALT', 18));
ctx.document.onkeydown!(kc('Q', 81, true)); ctx.document.onkeyup!(kc('Q', 81));
check('Alt let go before Q (Q auto-repeats): no double split, nothing left held', J(combo) === J(['pop']) && !Object.keys(ctx.keyBlind).some((k) => ctx.keyBlind![k]));
altQ(); ctx.document.onkeyup!(kc('ALT+Q', 81)); ctx.document.onkeyup!(kc('ALT', 18));
check('and the next Alt+Q pops again', J(combo) === J(['pop', 'pop']));
if (groups.on()) {
    /* a keyup whose name another key still holds releases nothing of that key: Alt let go while Ctrl
     * (bound to a hold) is down reads CTRL, the other '-' key (main / numpad) reads '-' */
    const hold: string[] = [];
    ctx.keyBlind = {}; ctx.hotkeys = { CTRL: 'hk-scanTrick', '-': 'hk-scanTrick' };
    ctx.hotkeysCommand = { 'hk-scanTrick': { keyDown() { hold.push('down'); }, keyUp() { hold.push('up'); } } };
    ctx.document.onkeydown!(kc('CTRL', 17)); ctx.document.onkeydown!(kc('CTRL', 18)); ctx.document.onkeyup!(kc('CTRL', 18));
    const ctrlKept = J(hold) === J(['down']) && ctx.keyBlind!['CTRL'] === true;
    ctx.document.onkeyup!(kc('CTRL', 17));
    ctx.document.onkeydown!(kc('-', 109)); ctx.document.onkeydown!(kc('-', 189)); ctx.document.onkeyup!(kc('-', 189));
    const minusKept = J(hold) === J(['down', 'up', 'down']) && ctx.keyBlind!['-'] === true;
    ctx.document.onkeyup!(kc('-', 109));
    check('a key let go whose name another held key has (Alt under Ctrl, the second - key) ends nothing; that key\'s own keyup does',
        ctrlKept && minusKept && J(hold) === J(['down', 'up', 'down', 'up']) && !Object.keys(ctx.keyBlind!).some((k) => ctx.keyBlind![k]), J(hold));
}

// ── S4 the profile count, live
const dom = { nick: true, skins: [] as string[], labels: {} as Record<string, string> };
const box = (sel: string) => {
    const o = {
        length: 0,
        append(_h: string) { },
        remove() { },
        closest: (): { remove(): void; attr?(k: string, v: string): void } => ({ remove() { } }),
        attr(_k: string, _v: string) { },
        val() { }, addClass() { }, removeClass() { }, colorpicker() { }, css() { }
    };
    if (sel === '#nick') o.length = dom.nick ? 1 : 0;
    if (sel === '#skins') { o.length = 1; o.append = (h: string) => { const m = /id="(profile-\d+)"/.exec(h); if (m) dom.skins.push(m[1]); }; }
    const pm = /^#(profile-\d+)$/.exec(sel);
    if (pm) {
        o.length = dom.skins.indexOf(pm[1]) >= 0 ? 1 : 0;
        o.attr = (k: string, v: string) => { dom.labels[pm[1] + ' ' + k] = v; };
        o.closest = () => ({ remove() { const i = dom.skins.indexOf(pm[1]); if (i >= 0) dom.skins.splice(i, 1); }, attr(k: string, v: string) { dom.labels[pm[1] + ' box ' + k] = v; } });
    }
    return o;
};
ctx.$ = box as unknown as (x?: unknown) => unknown;
ctx.ogarcopythelb = {};
const P = vm.runInContext('({\n' + mainAst.span('loadProfiles', 'setProfile') + '\n})', ctx) as ProfileAppObj;
P.saveSettings = app.saveSettings;
ctx.application = P;
P.setSkinPreview = function () { };
P.profiling = function () { };
P.setProfileboxShadow = function () { };
P.ensureMbSlots = function () { };
P.setProfile = function () { this.setProfileCalls = (this.setProfileCalls || 0) + 1; };
P.saveProfileFields = function () { this.savedFields = (this.savedFields || 0) + 1; };
P._lmMbSlotsLoad = (vm.runInContext('({\n' + mainAst.span('_lmMbSlotsLoad') + '\n})', ctx) as { _lmMbSlotsLoad: ProfileAppObj['_lmMbSlotsLoad'] })._lmMbSlotsLoad;
const named = (n: number): ProfileEntry[] => Array.from({ length: n }, (_, i) => ({ nick: 'P' + i, clanTag: 'T', skinURL: 'https://i.imgur.com/s' + i + '.png', color: '#00ff00' }));
const nicks = () => (vm.runInContext('profiles', ctx) as ProfileEntry[]).map((p) => p.nick);
const extraNicks = () => (JSON.parse(ctx.localStorage.getItem('ogarioPlayerProfilesExtra') || '[]') as ProfileEntry[]).map((p) => p.nick);
const range = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => 'P' + (a + i));
ctx.localStorage.removeItem('ogarioPlayerProfilesExtra');
ctx.localStorage.setItem('ogarioPlayerProfiles', JSON.stringify(named(15)));
ctx.localStorage.setItem('ogarioSelectedProfile', '12');
ctx.localStorage.setItem('ogarioSelectedOldProfile', '3');
S.profileNumber = 15;
P.loadProfiles();
dom.skins = nicks().map((_, i) => 'profile-' + i);
check('load: 15 profiles, profile 12 selected', nicks().length === 15 && P.selectedProfile === 12 && P.selectedOldProfile === 3);
check('load: no Multibox players\' profiles saved yet: P1 / P2 from the pair alone', J(P.mbSlots) === '[]');
ctx.localStorage.setItem('lmMbProfileSlots', J({ v: 1, slots: [12, 3, 7, 14, null, 99] }));
vm.runInContext('profiles = []', ctx);
P.loadProfiles();
check('load: the saved profiles of P1..P6 come back (P1 / P2 the pair), one not in the list is none', J(P.mbSlots) === '[12,3,7,14,null,null]' && P.selectedProfile === 12 && P.selectedOldProfile === 3);
ctx.localStorage.removeItem('lmMbProfileSlots');
vm.runInContext('profiles = []', ctx);
P.loadProfiles();
const setCount = (n: number) => { S.profileNumber = n; P.setProfileCount(); };
/* #254 BGI-R29: the count's own transaction stores the count and the list, so the sync is told by it (the gameplay
 * save after it found nothing changed and never told the other sites); a count that changes nothing tells none */
const r29Ctx = ctx as unknown as Record<string, unknown>;
const r29Was = r29Ctx['LM'];
let r29Pushes = 0;
/* #266 FX-SET-10: the transaction hands its stored record before and after to the history owner (the gameplay save after
 * it compares with the stored record, which has the new count already): one entry with the count change */
const r29Hist: Array<[string, unknown, unknown]> = [];
r29Ctx['LM'] = Object.assign({}, r29Was as object, { settings: { syncPushNow() { r29Pushes++; }, recordHistory(bag: string, cur: Record<string, unknown>, _c: boolean, base: Record<string, unknown>) { r29Hist.push([bag, base && base['profileNumber'], cur && cur['profileNumber']]); } } });
setCount(30);
setCount(30);
check('#254 BGI-R29: a profile count change tells the cross-domain sync once it is stored; the same count again tells nothing', r29Pushes === 1, J({ r29Pushes }));
check('#266 FX-SET-10: a count-only change is recorded in the settings history once, from the stored count before it to the new one',
    J(r29Hist) === J([['ogarioSettings', 15, 30]]), J(r29Hist));
if (r29Was === undefined) delete r29Ctx['LM']; else r29Ctx['LM'] = r29Was;
check('15 -> 30: 15 new default profiles, the list shows 30, the selection stays', nicks().length === 30 && J(nicks().slice(0, 15)) === J(range(0, 15)) && nicks()[29] === 'Profile #30' && dom.skins.length === 30 && P.selectedProfile === 12);
check('the typed nick/skin were kept before the change', (P.savedFields || 0) >= 1);
(vm.runInContext('profiles', ctx) as ProfileEntry[]).forEach((p, i) => { if (i >= 15) { p.nick = 'P' + i; p.skinURL = 'https://i.imgur.com/s' + i + '.png'; } });
P.selectedProfile = 25; P.selectedOldProfile = 3;
setCount(10);
check('30 -> 10: 10 profiles, the other 20 kept in order (not deleted)', J(nicks()) === J(range(0, 10)) && J(extraNicks()) === J(range(10, 30)) && dom.skins.length === 10);
check('the selected profile 25 is cut off: profile 0 is used meanwhile, player 2 (3) stays', P.selectedProfile === 0 && P.selectedOldProfile === 3);
check('the exported list has all 30 (profiles + kept ones, as exportSettings writes it)', J(nicks().concat(extraNicks())) === J(range(0, 30)));
setCount(30);
check('10 -> 30: the 20 come back in order with their skins, profile 25 selected again', J(nicks()) === J(range(0, 30)) && (vm.runInContext('profiles', ctx) as ProfileEntry[])[25].skinURL.indexOf('s25') > 0 && extraNicks().length === 0 && P.selectedProfile === 25 && P.selectedOldProfile === 3 && dom.skins.length === 30);
check('the list in storage follows', (JSON.parse(ctx.localStorage.getItem('ogarioPlayerProfiles')!) as ProfileEntry[]).length === 30);
setCount(10);
P.selectProfile = null;
P.selectedProfile = 5;
setCount(30);
check('a profile the player picked meanwhile stays selected', P.selectedProfile === 5);
setCount(54);
check('30 -> 54: new default profiles after the kept ones', nicks().length === 54 && nicks()[30] === 'Profile #31' && J(nicks().slice(0, 30)) === J(range(0, 30)));
if (groups.on()) {
    /* #233 DLM-04: one profile circle markup (the menu build, an import and the count made their own copies),
     * and each circle named by its profile's tag and nick (tooltip on the box, accessible name on the circle) */
    const plist = vm.runInContext('profiles', ctx) as ProfileEntry[];
    const html = P._lmProfileBoxHtml(7);
    const markup = html === '<div class="skin-box"><a href="#profile-7" id="profile-7" data-profile="7"></a></div>';
    const keep4 = Object.assign({}, plist[4]!), keep9 = Object.assign({}, plist[9]!);
    plist[4]!.nick = '<b>x</b>'; plist[4]!.clanTag = ' T ';
    plist[9]!.nick = '  '; plist[9]!.clanTag = '';
    dom.labels = {};
    P._lmProfileLabels();
    const all = dom.labels['profile-0 aria-label'] === '[T] P0' && dom.labels['profile-0 box title'] === '[T] P0' &&
        dom.labels['profile-4 aria-label'] === '[T] <b>x</b>' && dom.labels['profile-9 aria-label'] === '#10' && dom.labels['profile-53 box title'] === 'Profile #54';
    plist[4]!.nick = 'Renamed';
    dom.labels = {};
    P._lmProfileLabels(4);
    const one = J(Object.keys(dom.labels).sort()) === J(['profile-4 aria-label', 'profile-4 box title']) && dom.labels['profile-4 aria-label'] === '[T] Renamed';
    Object.assign(plist[4]!, keep4); Object.assign(plist[9]!, keep9);
    check('#233 profile circles: one markup, named by tag and nick as attributes (no markup), #N for an empty one, one circle on an edit', markup && all && one, J({ html, labels: dom.labels }));
}
const calls = P.setProfileCalls;
setCount(54);
S.profileNumber = 7; P.setProfileCount();
S.profileNumber = 12.5; P.setProfileCount();
check('same count or an impossible count: nothing happens', nicks().length === 54 && P.setProfileCalls === calls);
setCount(10);
const exported = nicks().concat(extraNicks());
ctx.localStorage.setItem('ogarioPlayerProfiles', JSON.stringify((vm.runInContext('profiles', ctx) as ProfileEntry[]).concat(JSON.parse(ctx.localStorage.getItem('ogarioPlayerProfilesExtra')!) as ProfileEntry[])));
ctx.localStorage.removeItem('ogarioPlayerProfilesExtra');
vm.runInContext('profiles = []', ctx);
P.loadProfiles();
dom.skins = nicks().map((_, i) => 'profile-' + i);
check('import + load at 10: 10 shown, the others kept', exported.length === 54 && nicks().length === 10 && extraNicks().length === 44);
setCount(54);
check('raised again after the import: every profile back in its place', J(nicks()) === J(exported));
setCount(10);
ctx.localStorage.setItem('lmSkinCollections', J({ v: 1, folders: ['Fun'], items: { 'https://i.imgur.com/s3.png': { f: '', t: [], s: true }, 'https://k.example/new.png': { f: 'Fun', t: [], s: false } } }));
vm.runInContext('profiles = []', ctx);
P.loadProfiles();
const allP = (): ProfileEntry[] => (vm.runInContext('profiles', ctx) as ProfileEntry[]).concat(JSON.parse(ctx.localStorage.getItem('ogarioPlayerProfilesExtra') || '[]') as ProfileEntry[]);
const stored = JSON.parse(ctx.localStorage.getItem('ogarioPlayerProfiles')!) as ProfileEntry[];
check('skin collections on load: the new link is a hidden profile, no fav field, the old key is gone',
    ctx.localStorage.getItem('lmSkinCollections') === null && allP().filter((p) => p.skinURL === 'https://k.example/new.png' && p.nick === 'Fun').length === 1 &&
    stored.every((p) => !('fav' in p)) && allP().length === 55);
P.loadProfiles();
check('skin collections on load: a second load adds nothing', allP().length === 55);
ctx.localStorage.setItem('lmSkinCollections', '{broken');
P.loadProfiles();
check('skin collections on load: a broken value is just removed', ctx.localStorage.getItem('lmSkinCollections') === null && allP().length === 55);
if (groups.on()) {
    const old = JSON.parse(ctx.localStorage.getItem('ogarioPlayerProfiles')!) as ProfileEntry[];
    old[0].fav = true; old[2].fav = 'x';
    ctx.localStorage.setItem('ogarioPlayerProfiles', J(old));
    vm.runInContext('profiles = []', ctx);
    let err: unknown = null;
    try { P.loadProfiles(); } catch (e) { err = e; }
    const again = JSON.parse(ctx.localStorage.getItem('ogarioPlayerProfiles')!) as ProfileEntry[];
    check('old fav field: loads without error, same profiles, field dropped on the save', !err && again.length === old.length && again.every((p) => !('fav' in p)) &&
        J(again.map((p) => p.skinURL)) === J(old.map((p) => p.skinURL)) && J(again.map((p) => p.nick)) === J(old.map((p) => p.nick)));
}
if (groups.on()) {
    /* #240 review 7707592464 PACC-R08 residual and PACC-R12: the ordinary load's skin-collection rewrite (the real
     * loadProfiles .. _lmCommitProfilePartition with the real spect/mb-login.js lmMbPaccLocalStep in its own vm, one
     * localStorage, synthetic bindings only): a profile given Guest or an account is never used for a link (no or
     * partial slot assignments), a binding at a place a new hidden profile takes goes in the same transaction; the
     * bindings unreadable, a newer version or their owner missing with bindings stored: nothing rewritten, retried
     * at the next load; a refused write rolls the profiles and the bindings back together; a reload and a new tab
     * find every binding on its own profile; the import of an older export's collections remaps nothing after it */
    const mlSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'spect', 'mb-login.js'), 'utf8');
    const deny = { get: false };
    type MlCtx = { lmMbPaccLocalStep: unknown; lmMbPaccGet(i: number, fresh?: boolean): { k: string; id?: string } | null };
    const mbLogin = (sess: Record<string, string>): MlCtx => {
        const c: Record<string, unknown> = {
            master: {}, console: { log() { }, warn() { }, error() { } }, JSON, Date, Math, Array, Number, Object, isFinite, String,
            setInterval() { return 0; }, setTimeout() { return 0; }, clearTimeout() { }, addEventListener() { },
            localStorage: {
                getItem: (k: string) => { if (deny.get && k === 'lmMbProfileAcc') throw new Error('refused'); return ctx.localStorage.getItem(k); },
                setItem: (k: string, v: string) => ctx.localStorage.setItem(k, v), removeItem: (k: string) => ctx.localStorage.removeItem(k)
            },
            sessionStorage: { getItem: (k: string) => (k in sess ? sess[k] : null), setItem(k: string, v: string) { sess[k] = v; }, removeItem(k: string) { delete sess[k]; } },
            document: { getElementById: () => null, addEventListener() { } }, lmT: (k: string) => k, _lmG1e: (s: string) => s, toastr: { warning() { }, info() { } },
            LM_MB_MAX_PLAYERS: 6, legendmod: {}, lmMbProfileIdx: () => -1, lmMbPlayers: { get: () => null, isCurrent: () => true }, application: {}
        };
        c['window'] = c;
        vm.createContext(c);
        vm.runInContext(mlSrc, c);
        return c as unknown as MlCtx;
    };
    const ls = ctx.localStorage;
    const PX = P as unknown as Record<string, unknown> & { loadProfiles(): unknown; _lmImportProfilesLive?: (a?: boolean, s?: boolean, f?: boolean) => unknown };
    const cx = ctx as unknown as Record<string, unknown>;
    const ten = (): ProfileEntry[] => Array.from({ length: 10 }, (_x, i) => (i < 2 ? { nick: 'N' + i, clanTag: '', skinURL: 'https://i.imgur.com/n' + i + '.png', color: '#00ff00' } : { nick: 'Profile #' + (i + 1), clanTag: '', skinURL: '', color: '#00ff00' }));
    const links = (n: number) => { const o: Record<string, unknown> = {}; for (let i = 0; i < n; i++) o['https://k.example/r' + i + '.png'] = { f: '', t: [], s: false }; return { v: 1, folders: [], items: o }; };
    const bind12 = { v: 1, b: { '2': { k: 'guest' }, '4': { k: 'acc', id: 'g:a' }, '10': { k: 'acc', id: 'g:a' } } };
    let owner: MlCtx | null = null;
    const prep = (bind: unknown, n: number, slots: unknown, sess?: Record<string, string>) => {
        S.profileNumber = 10;
        ls.setItem('ogarioPlayerProfiles', J(ten()));
        ls.removeItem('ogarioPlayerProfilesExtra');
        ls.setItem('ogarioSelectedProfile', '0');
        ls.setItem('ogarioSelectedOldProfile', '1');
        if (slots) ls.setItem('lmMbProfileSlots', J(slots)); else ls.removeItem('lmMbProfileSlots');
        if (bind) ls.setItem('lmMbProfileAcc', J(bind)); else ls.removeItem('lmMbProfileAcc');
        ls.setItem('lmSkinCollections', J(links(n)));
        vm.runInContext('profiles = []', ctx);
        delete PX['_lmProfileWriteBlocked'];
        owner = mbLogin(sess || {});
        cx['lmMbPaccLocalStep'] = owner.lmMbPaccLocalStep;
    };
    const vis = (): ProfileEntry[] => JSON.parse(ls.getItem('ogarioPlayerProfiles') || '[]') as ProfileEntry[];
    const hid = (): ProfileEntry[] => JSON.parse(ls.getItem('ogarioPlayerProfilesExtra') || '[]') as ProfileEntry[];
    const untouched = (l: ProfileEntry[], i: number) => !!l[i] && l[i]!.nick === 'Profile #' + (i + 1) && l[i]!.skinURL === '';
    /* A: ordinary load, a partial slot assignment (P3 = profile 7): bound 2 (Guest) and 4 (account) and slot 7 kept,
     * 5 links into 3, 5, 6, 8, 9, 3 hidden at places 10-12: the binding at 10 goes in the same commit */
    prep(bind12, 8, { v: 1, slots: [0, 1, 7] });
    PX.loadProfiles();
    const a = {
        kept: untouched(vis(), 2) && untouched(vis(), 4) && untouched(vis(), 7),
        used: [3, 5, 6, 8, 9].every((i) => /k\.example\/r\d\.png$/.test(vis()[i]!.skinURL)), hidden: hid().length,
        stored: ls.getItem('lmMbProfileAcc'), gone: ls.getItem('lmSkinCollections') === null, wait: PX['_lmSkinColWait'] === true,
        mem: J([owner!.lmMbPaccGet(2), owner!.lmMbPaccGet(4), owner!.lmMbPaccGet(10)])
    };
    const newTab = mbLogin({});
    const aTab = J([newTab.lmMbPaccGet(2), newTab.lmMbPaccGet(4), newTab.lmMbPaccGet(10)]);
    const okA = a.kept && a.used && a.hidden === 3 && a.stored === J({ v: 1, b: { '2': { k: 'guest' }, '4': { k: 'acc', id: 'g:a' } } }) && a.gone && !a.wait &&
        a.mem === J([{ k: 'guest' }, { k: 'acc', id: 'g:a' }, null]) && aTab === a.mem;
    /* no slot assignments at all (legacy): the bound places are still kept */
    prep(bind12, 3, null);
    PX.loadProfiles();
    const okLegacy = untouched(vis(), 2) && untouched(vis(), 4) && [3, 5, 6].every((i) => vis()[i]!.skinURL !== '') && hid().length === 0 &&
        ls.getItem('lmMbProfileAcc') === J(bind12) && ls.getItem('lmSkinCollections') === null;
    /* B: the bindings' read refused: nothing rewritten (the collections kept, said to an import), the next load does it */
    prep(bind12, 3, null);
    deny.get = true;
    PX.loadProfiles();
    deny.get = false;
    const bWait = PX['_lmSkinColWait'] === true && ls.getItem('lmSkinCollections') !== null && J(vis()) === J(ten());
    vm.runInContext('profiles = []', ctx);
    PX.loadProfiles();
    const okB = bWait && ls.getItem('lmSkinCollections') === null && untouched(vis(), 2) && untouched(vis(), 4) && vis()[3]!.skinURL !== '';
    /* C: the commit refused at the bindings' write: the hidden and visible lists rolled back with it, collections kept;
     * after a reload the rewrite and the bindings' write go through together */
    prep(bind12, 8, null);
    const realSet = ls.setItem;
    ls.setItem = (k: string, v: string) => { if (k === 'lmMbProfileAcc') throw new Error('QuotaExceededError'); realSet(k, v); };
    PX.loadProfiles();
    ls.setItem = realSet;
    const cRolled = J(vis()) === J(ten()) && hid().length === 0 && ls.getItem('lmMbProfileAcc') === J(bind12) && ls.getItem('lmSkinCollections') !== null;
    delete PX['_lmProfileWriteBlocked'];
    vm.runInContext('profiles = []', ctx);
    PX.loadProfiles();
    const okC = cRolled && untouched(vis(), 2) && untouched(vis(), 4) && hid().length === 2 && ls.getItem('lmSkinCollections') === null &&
        ls.getItem('lmMbProfileAcc') === J({ v: 1, b: { '2': { k: 'guest' }, '4': { k: 'acc', id: 'g:a' } } });
    /* D: a newer bindings version, or the owner not loaded with bindings stored: nothing rewritten; no bindings and
     * no owner: rewritten */
    prep({ v: 2, b: { '2': { k: 'guest' } } }, 3, null);
    PX.loadProfiles();
    const dNewer = PX['_lmSkinColWait'] === true && J(vis()) === J(ten()) && ls.getItem('lmSkinCollections') !== null;
    prep(bind12, 3, null);
    delete cx['lmMbPaccLocalStep'];
    PX.loadProfiles();
    const dNoOwner = PX['_lmSkinColWait'] === true && J(vis()) === J(ten());
    prep(null, 3, null);
    delete cx['lmMbPaccLocalStep'];
    PX.loadProfiles();
    const okD = dNewer && dNoOwner && ls.getItem('lmSkinCollections') === null && vis()[2]!.skinURL !== '';
    /* E: a record this tab detached from (it names an older list): emptied in the same commit; a new tab reads none */
    prep(bind12, 3, null, { lmMbProfileAccStale: 's:' + J(bind12) });
    PX.loadProfiles();
    const okE = ls.getItem('lmMbProfileAcc') === J({ v: 1, b: {} }) && vis()[2]!.skinURL !== '' && mbLogin({}).lmMbPaccGet(2) === null;
    /* F: the import of an older export's collections (this device's own rewrite) remaps nothing after it; an import or
     * a cloud pull (foreign) still does */
    const remaps: unknown[] = [];
    PX._lmImportProfilesLive = (vm.runInContext('({' + mainAst.symbol('_lmImportProfilesLive') + '})', ctx) as { _lmImportProfilesLive(a?: boolean, s?: boolean, f?: boolean): unknown })._lmImportProfilesLive;
    cx['lmMbPaccRemap'] = (_b: unknown, _a: unknown, f: unknown) => { remaps.push(f); return 0; };
    const was$ = cx['$'];
    cx['$'] = () => ({ length: 0 });
    prep(bind12, 3, null);
    PX._lmImportProfilesLive();
    const ownNone = remaps.length === 0 && untouched(vis(), 2);
    PX._lmImportProfilesLive(false, false, true);
    cx['$'] = was$;
    delete cx['lmMbPaccRemap'];
    delete cx['lmMbPaccLocalStep'];
    const okF = ownNone && J(remaps) === '[true]';
    check('#240 review 7707592464 PACC-R08 residual / PACC-R12: the load\'s skin-collection rewrite never uses a profile given Guest or an account (partial or no slot assignments), drops a binding a new hidden place would take in the same transaction, waits while the bindings cannot be read (refused, newer, owner missing) and retries at the next load, rolls back the profiles and the bindings together, and a reload and a new tab find each binding on its own profile; the import of an older export\'s collections remaps nothing after it',
        okA && okLegacy && okB && okC && okD && okE && okF, J({ a, aTab, okLegacy, okB, bWait, okC, cRolled, okD, dNewer, dNoOwner, okE, okF, remaps }));
    ls.removeItem('lmMbProfileAcc');
    ls.removeItem('lmMbProfileSlots');
}
if (groups.on()) {
    /* #265 CRIT-PROFILE-PERSIST: two tabs of the site (one storage, each tab its own list, baseline and selection; the
     * real loadProfiles, saveSettings, setProfileCount and _lmImportProfilesLive). A list another tab stored after this
     * tab read it is not written over: the write is refused, the player told once, and the stored profiles (with their
     * count) are loaded again; one tab saves as before; a refused read writes nothing (the profiles' write gate) */
    const ls = ctx.localStorage;
    const PX = P as unknown as Record<string, unknown> & ProfileAppObj;
    const cx = ctx as unknown as Record<string, unknown>;
    const seenAll = (): Record<string, unknown> => vm.runInContext('typeof _lmBagSeen === "object" ? _lmBagSeen : {}', ctx) as Record<string, unknown>;
    const FLAGS = ['_lmProfileWriteBlocked', '_lmProfilesReloadT', '_lmSettingsReadBlocked'];
    type Tab = { list: ProfileEntry[]; seen: unknown; sel: number; old: number; count: number; flags: unknown[] };
    const out = (): Tab => ({ list: vm.runInContext('profiles', ctx) as ProfileEntry[], seen: seenAll()['ogarioPlayerProfiles'], sel: PX.selectedProfile, old: PX.selectedOldProfile, count: S.profileNumber, flags: FLAGS.map((f) => PX[f]) });
    const into = (t: Tab) => {
        cx['__lmTabList'] = t.list; vm.runInContext('profiles = __lmTabList', ctx); delete cx['__lmTabList'];
        const s = seenAll();
        if (t.seen === undefined) delete s['ogarioPlayerProfiles']; else s['ogarioPlayerProfiles'] = t.seen;
        PX.selectedProfile = t.sel; PX.selectedOldProfile = t.old; S.profileNumber = t.count;
        FLAGS.forEach((f, i) => { if (t.flags[i] === undefined) delete PX[f]; else PX[f] = t.flags[i]; });
    };
    const start = out();
    const warns: string[] = [], timers: Array<() => void> = [];
    const keep = { toastr: cx['toastr'], setTimeout: cx['setTimeout'], $: cx['$'], knob: PX['_lmSliderKnob'] };
    cx['toastr'] = { warning: (m: string) => { warns.push(m); }, info() { }, success() { }, error() { } };
    cx['setTimeout'] = (f: () => void) => { timers.push(f); return timers.length; };
    cx['$'] = (sel: string) => Object.assign(box(sel), { text() { }, find: () => ({ remove() { } }) });
    PX['_lmSliderKnob'] = () => { };
    const flush = () => { while (timers.length) timers.shift()!(); };
    const vis = (): ProfileEntry[] => JSON.parse(ls.getItem('ogarioPlayerProfiles') || '[]') as ProfileEntry[];
    const hid = (): ProfileEntry[] => JSON.parse(ls.getItem('ogarioPlayerProfilesExtra') || '[]') as ProfileEntry[];
    const mem = (): ProfileEntry[] => vm.runInContext('profiles', ctx) as ProfileEntry[];
    const setup = () => {
        ls.setItem('ogarioPlayerProfiles', J(named(15))); ls.removeItem('ogarioPlayerProfilesExtra');
        ls.setItem('ogarioSelectedProfile', '0'); ls.setItem('ogarioSelectedOldProfile', '1'); ls.removeItem('lmMbProfileSlots');
        warns.length = 0; timers.length = 0;
    };
    /* a tab opened now: its own list read from the storage */
    const openTab = (): Tab => { into({ list: [], seen: undefined, sel: 0, old: 1, count: 15, flags: [] }); PX.loadProfiles(); return out(); };
    const edit = (i: number, nick: string) => { mem()[i]!.nick = nick; PX.saveSettings(mem(), 'ogarioPlayerProfiles'); };
    const nicksOf = (l: ProfileEntry[], a: number, b: number) => l.slice(a, b).map((p) => p.nick).join(',');
    /* 1: A edits profile 1, then B (opened before it) edits profile 2 */
    setup();
    const a1 = openTab(), b1 = openTab();
    into(a1); edit(1, 'A-new'); edit(1, 'A-new2');
    const oneTab = nicksOf(vis(), 1, 2) === 'A-new2' && warns.length === 0;
    into(b1); edit(2, 'B-new'); edit(2, 'B-newer');
    const s1 = { stored: nicksOf(vis(), 1, 3), warned: warns.length, timers: timers.length };
    flush();
    const s1Reload = nicksOf(mem(), 1, 3);
    edit(2, 'B-again');
    const s1After = nicksOf(vis(), 1, 3) + (PX['_lmProfileWriteBlocked'] ? ' blocked' : '');
    const ok1 = oneTab && s1.stored === 'A-new2,P2' && s1.warned === 1 && warns[0] === 'game1.storage.profilesConflict' && s1Reload === 'A-new2,P2' && s1After === 'A-new2,B-again';
    /* 2: A lowers the profile count to 10 (the real partition owner), then B with its older 15 edits profile 2 */
    setup();
    const a2 = openTab(), b2 = openTab();
    into(a2); S.profileNumber = 10; PX.setProfileCount(); edit(0, 'A-0');
    const aOwn = vis().length === 10 && hid().length === 5 && vis()[0]!.nick === 'A-0' && warns.length === 0;
    into(b2); edit(2, 'B-new');
    const dup = () => vis().filter((v) => hid().some((h) => h.nick === v.nick)).length;
    const s2 = { vis: vis().length, hid: hid().length, dup: dup(), warned: warns.length };
    flush();
    const s2Reload = { count: S.profileNumber, mem: mem().length, vis: vis().length, hid: hid().length, dup: dup(), first: mem()[0]!.nick };
    const ok2 = aOwn && s2.vis === 10 && s2.hid === 5 && s2.dup === 0 && s2.warned === 1 &&
        s2Reload.count === 10 && s2Reload.mem === 10 && s2Reload.vis === 10 && s2Reload.hid === 5 && s2Reload.dup === 0 && s2Reload.first === 'A-0';
    /* 3: the store's read refused on a save: nothing written (an unchecked list), the profiles' write gate closes */
    setup();
    openTab();
    edit(1, 'saved');
    const realGet = ls.getItem, realSet = ls.setItem;
    let sets = 0;
    ls.getItem = (k: string) => { if (k === 'ogarioPlayerProfiles') throw new Error('refused'); return realGet(k); };
    ls.setItem = (k: string, v: string) => { if (k === 'ogarioPlayerProfiles') sets++; realSet(k, v); };
    edit(2, 'unchecked');
    ls.getItem = realGet; ls.setItem = realSet;
    const s3 = { sets, blocked: PX['_lmProfileWriteBlocked'] === true, stored: nicksOf(vis(), 1, 3) };
    const ok3 = s3.sets === 0 && s3.blocked && s3.stored === 'saved,P2';
    check('#265 CRIT-PROFILE-PERSIST: a profile save whose stored list another tab changed since this tab read it is refused (the other tab\'s profiles stay), the player is told once and the stored list is loaded again (also after another tab\'s lower profile count: no hidden profile in both lists, its count taken); one tab saves as before; a refused read writes nothing and closes the profiles\' write gate',
        ok1 && ok2 && ok3, J({ oneTab, s1, s1Reload, s1After, aOwn, s2, s2Reload, s3 }));
    cx['toastr'] = keep.toastr; cx['setTimeout'] = keep.setTimeout; cx['$'] = keep.$;
    if (keep.knob === undefined) delete PX['_lmSliderKnob']; else PX['_lmSliderKnob'] = keep.knob;
    into(start);
    ls.removeItem('ogarioPlayerProfilesExtra'); ls.removeItem('ogarioSelectedProfile'); ls.removeItem('ogarioSelectedOldProfile');
}

/* ── Settings dimmed while they have no effect */
interface DepRow { cls: Set<string>; at: Record<string, string> }
interface DepWrapper {
    length: number;
    hasClass(c: string): boolean;
    addClass(c: string): DepWrapper;
    removeClass(c: string): DepWrapper;
    attr(k: string, v?: string): string | DepWrapper | undefined;
    removeAttr(k: string): DepWrapper;
}
const depSrc = mainAst.span('DEPS', 'app._lmDepRefresh');
const rows: Record<string, DepRow> = {};
const row = (k: string): DepRow => rows[k] || (rows[k] = { cls: new Set<string>(), at: {} });
const wrap = (it: DepRow): DepWrapper => ({
    length: 1,
    hasClass: (c: string) => it.cls.has(c),
    addClass(c: string) { it.cls.add(c); return this; },
    removeClass(c: string) { it.cls.delete(c); return this; },
    attr(k: string, v?: string) { if (v === undefined) return it.at[k]; it.at[k] = v; return this; },
    removeAttr(k: string) { delete it.at[k]; return this; }
});
const fake$ = (x: { _row?: DepRow }) => (x && x._row ? { closest: (s: string) => (s === '#og-options' ? { length: 1 } : wrap(x._row!)) } : { on() { }, length: 0 });
const fakeDoc = { getElementById: (id: string) => (id === 'lm-dep-style' ? {} : { _row: row(id.replace(/-slider$/, '')) }), createElement: () => ({}), head: { appendChild() { } } };
/* the real row lookup (app-menu-controls.js _lmOptionRow, the lookup of the "Needs: ..." dimming) on the fakes */
const depRowOf = (vm.runInContext('(function ($, document) { return ({' + mainAst.symbol('_lmOptionRow') + '}); })', ctx) as (q: unknown, d: unknown) => { _lmOptionRow(k: string): unknown })(fake$, fakeDoc);
const depRefresh = (vm.runInContext('(function (app, $, document, lmT) {' + depSrc + 'return refresh; })', ctx) as (a: unknown, q: unknown, d: unknown, t: (k: string, v?: string[]) => string) => () => void)(
    { _lmMenuText: (k: string) => (k === 'lmDepNeeds' ? 'Needs' : '<b>' + k + '</b>'), _lmOptionRow: (k: string) => depRowOf._lmOptionRow(k) }, fake$, fakeDoc, (k: string, v?: string[]) => (v ? k + ' ' + v.join(',') : k));
const dmsDep = vm.runInContext('defaultmapsettings', ctx) as SettingsMap;
const depWhy = (k: string): string => (rows[k] && rows[k].cls.has('lm-dep-off') ? rows[k].at['data-lm-why'] : '');
const depRun = (set: Partial<SettingsMap>): void => { Object.assign(dmsDep, D, set); depRefresh(); };
depRun({ showMapBorders: false, rainbowMapBorders: true });
check('Map borders off: rainbow borders are dimmed (only the border uses them)', depWhy('rainbowMapBorders') === 'Needs: showMapBorders');
depRun({ showMapBorders: true, rainbowMapBorders: false });
check('Map borders on: rainbow borders not dimmed', depWhy('rainbowMapBorders') === '');
depRun({ showMass: false });
check('Show mass off: the cell mass options are dimmed, Mass format is not (it still sets the HUD mass texts)',
    depWhy('autoHideMass') === 'Needs: showMass' && depWhy('massFormat') === '');
check('Multibox rings category removed: no ring setting left (the ring on the player you control has none)', !Object.keys(D).some((k) => /^mbRing/.test(k)));
if (groups.on()) {
    const fn = main.replace(/\r/g, ''), a = fn.indexOf('function lmRenameOldHotkeys(map) {'), b = fn.indexOf('\n}', a);
    const hk: Record<string, string> = { R: 'hk-mbRings', '': 'hk-mbRings', W: 'hk-feed' };
    vm.runInNewContext(fn.slice(a, b + 2) + '\nlmRenameOldHotkeys(hotkeys);', { hotkeys: hk });
    check('stored key on the removed multibox rings hotkey dropped', !('R' in hk) && !('' in hk) && hk['W'] === 'hk-feed');
}
depRun({ noSkins: true });
check('No skins on: custom, vanilla and own vanilla skins dimmed, naming No skins',
    ['customSkins', 'vanillaSkins', 'ownVanillaSkin'].every((k) => depWhy(k) === 'pkg.hor0w.depOffWhile noSkins') && depWhy('videoSkins') === '',
    ['customSkins', 'vanillaSkins', 'ownVanillaSkin'].map(depWhy).join('|'));
if (groups.on()) {
    const shown = vm.runInNewContext(mainAst.span('lmSkinsShown') + '\n[lmSkinsShown(), (window.legendmod.showCustomSkins = false, lmSkinsShown())]',
        { defaultmapsettings: { customSkins: true, vanillaSkins: true, ownVanillaSkin: true }, window: { legendmod: { showCustomSkins: true } } }) as boolean[];
    check('No skins on (LM.showCustomSkins false): no cell draws a skin whatever the three switches say', shown[0] === true && shown[1] === false);
}
depRun({ noSkins: false });
check('No skins off: the skin switches are not dimmed', ['customSkins', 'vanillaSkins', 'ownVanillaSkin'].every((k) => depWhy(k) === ''));
/* #233 DLM-02: the dependencies found in their readers (each child is read only while its parent is on, or
 * not at all while it is on); dimmed and explained, never changed or locked */
if (groups.on()) {
    const pairs: Array<[string, string]> = [['cursorTracking', 'mbMultiCursorTracking'], ['splitRange', 'mbMultiSplitRange'], ['showMapBorders', 'borderGlow'],
        ['showBgSectors', 'customBgSectorsSymbol'], ['showTop5', 'top5skins'], ['showTop5', 'teamboardlimit'], ['showTime', 'timeHudTemplate'],
        ['virusSound', 'virusSoundurl'], ['chatSounds', 'messageSound'], ['chatSounds', 'commandSound'], ['mbOffscreenArrows', 'mbOffscreenDistance']];
    const off: Record<string, boolean> = {}, on: Record<string, boolean> = {};
    pairs.forEach(([p]) => { off[p] = false; on[p] = true; });
    const want = Object.assign({}, D, off) as Record<string, unknown>;
    depRun(off);
    const dimOff = pairs.filter(([p, c]) => depWhy(c) !== 'Needs: ' + p);
    const unchanged = Object.keys(want).every((k) => J((dmsDep as Record<string, unknown>)[k]) === J(want[k]));
    depRun(on);
    const dimOn = pairs.filter(([, c]) => depWhy(c) !== '');
    check('#233 parent off: each child dimmed with "Needs: <parent>"; parent on: none dimmed; no setting changed',
        !dimOff.length && !dimOn.length && unchanged, J(dimOff) + ' | ' + J(dimOn));
    depRun({ middleMultiView: true, noNames: true });
    const onW = [depWhy('middleMultiViewWhenClose'), depWhy('hideMyName')];
    depRun({ middleMultiView: false, noNames: false });
    check('#233 "middle of all" on: "middle when close" dimmed; No names on: Hide my name dimmed (both off: neither)',
        onW[0] === 'pkg.hor0w.depOffWhile middleMultiView' && onW[1] === 'pkg.hor0w.depOffWhile noNames' && depWhy('middleMultiViewWhenClose') === '' && depWhy('hideMyName') === '', J(onW));
    /* the readers: what each child does is decided inside its parent's test (source checks of the real code) */
    const rf = _lmReadSource('LMexpress/engine/core/render/render-frame.js'), hh = _lmReadSource('LMexpress/modules/hudhelpers.js');
    check('#233 the readers: middle of all wins over middle when close; the distance only with the off-screen arrows',
        /defaultmapsettings\.middleMultiView \? 2 : defaultmapsettings\.middleMultiViewWhenClose \? 1 : 0/.test(rf) &&
        /if \(!s\.mbOffscreenArrows \|\| [^\n]*\)\s*return null;[\s\S]{0,300}?!!s\.mbOffscreenDistance/.test(hh));
    depRun({});
}
/* the note of a GPU-only option (glAntialias) on the Canvas 2D renderer comes from a translated text with
 * the renderer's name (an English-only text stayed English in every language: smoke zzzz-i18n) */
if (groups.on()) {
    const RB = (ctx as unknown as { _lmRenderBackend: { page: unknown } })._lmRenderBackend, keepPage = RB.page;
    RB.page = '';
    depRun({ renderBackend: 'canvas' });
    const onCanvas = depWhy('glAntialias');
    depRun({ renderBackend: 'auto' });
    const onAuto = depWhy('glAntialias');
    RB.page = keepPage;
    check('Canvas 2D renderer: anti-aliasing dimmed with the translated "No effect while {0} is on" naming the renderer; not dimmed on Automatic',
        onCanvas === 'pkg.hor0w.depOffWhile renderBackendCanvas' && onAuto === '', onCanvas + ' | ' + onAuto);
    /* every text a dimmed option's note is made of (lmT keys, the lmDep* labels) is translated in every language */
    const i18nDir = path.join(root, 'developers', 'i18n', 'src'), table: Record<string, Record<string, string>> = {};
    for (const f of fs.readdirSync(i18nDir)) if (f.endsWith('.json')) Object.assign(table, JSON.parse(fs.readFileSync(path.join(i18nDir, f), 'utf8')));
    const noteKeys = Array.from(new Set(Array.from(depSrc.matchAll(/lmT\s*\(\s*'([^']+)'/g), (m) => m[1])
        .concat(Array.from(depSrc.matchAll(/_lmMenuText\s*\(\s*'(lmDep[^']+)'\s*\)/g), (m) => 'settings.' + m[1]))));
    const langs = Object.keys(table['settings.lmDepNeeds'] || {}).filter((l) => /^[a-z]{2}$/.test(l));
    const untranslated = noteKeys.filter((k) => !table[k] || langs.some((l) => !table[k][l]));
    check('the dimmed options\' notes use only texts translated in all ' + langs.length + ' languages (' + noteKeys.length + ' texts)',
        noteKeys.length >= 4 && langs.length === 16 && noteKeys.indexOf('pkg.hor0w.depOffWhile') >= 0 && !untranslated.length, untranslated.join(', '));
}
depRun({});
check('defaults: none of these dimmed, and every switch of the list is a real setting',
    ['rainbowMapBorders'].every((k) => depWhy(k) === '') &&
    Object.keys(rows).every((k) => k in D) || (console.log('   not settings: ' + Object.keys(rows).filter((k) => !(k in D)).join(', ')), false));

/* what a dimmed option really draws */
if (groups.on()) {
    vm.runInContext(mainAst.span('_lmBorderColorNow'), ctx);
    const bm = /!_elMapMaterialHandled &&\s*defaultmapsettings\.showMapBorders[\s\S]*?(?=\n {8}\},)/.exec(main); /* the last block of renderFrame's _lmFrameMapLines */
    const border = bm ? 'if (' + bm[0] : '';
    check('the Canvas map border block found', border.indexOf('this.drawMapBorders(') > 0);
    const rings = mainAst.span('if(defaultmapsettings.oppRings)');
    const run = (src: string, set: Partial<SettingsMap>): Array<[string, string?]> => {
        Object.assign(dmsDep, D, set);
        const calls: Array<[string, string?]> = [];
        /* (#252: the 3D arena bevel before the border; 3D Graphics off here) */
        const r = { ctx: {}, scale: 1, _lmArena3dReady() { return false; }, drawMapBorders(...args: unknown[]) { calls.push(['border', args[6] as string]); }, drawOppRings() { calls.push(['rings']); }, drawBOppRings() { calls.push(['bubbles']); } };
        (vm.runInContext('(function (LM, _elMapMaterialHandled) {' + src + '})', ctx) as (lm: unknown, el: boolean) => void).call(r, { mapMinX: 0, mapMinY: 0, mapMaxX: 100, mapMaxY: 100 }, false);
        return calls;
    };
    const theme = ctx.defaultSettings['bordersColor'];
    const b1 = run(border, { showMapBorders: false, rainbowMapBorders: true }), b2 = run(border, { showMapBorders: true, rainbowMapBorders: true }), b3 = run(border, { showMapBorders: true, rainbowMapBorders: false });
    check('Map borders off: no border is drawn, so the rainbow colour has nothing to colour', b1.length === 0);
    check('Map borders on: the border is drawn, rainbow in a cycling colour, else the theme colour', b2.length === 1 && /^#[0-9a-f]{6}$/.test(b2[0][1]!) && b3.length === 1 && b3[0][1] === theme);
    const r1 = run(rings, { oppRings: false, bubbleInd: true }), r2 = run(rings, { oppRings: true, bubbleInd: true }), r3 = run(rings, { oppRings: true, bubbleInd: false });
    check('Opponent rings off: neither rings nor bubbles drawn (the bubble style needs the rings)', r1.length === 0);
    check('Opponent rings on: the bubble style replaces the rings, off gives the rings', J(r2) === J([['bubbles']]) && J(r3) === J([['rings']]));
    Object.assign(dmsDep, D);
}

// ── the renderer: one choice renderBackend (WP-S, owner decision D7), its fold, copies and page choice
if (groups.on()) {
    const X = ctx as unknown as Record<string, unknown> & { _lmRenderBackend: { page: unknown; note: boolean } };
    const S = ctx.defaultmapsettings, keepS = Object.assign({}, S);
    check('renderer: renderBackend auto by default, choices auto / webgl / webgpu / canvas, folded from pixiRenderer and webgl2Acceleration, owner graphics',
        D['renderBackend'] === 'auto' && J(SCH['renderBackend'].choices) === J(['auto', 'webgl', 'webgpu', 'canvas']) && J(SCH['renderBackend'].from) === J(['pixiRenderer', 'webgl2Acceleration']) &&
        SCH['renderBackend'].owner === 'graphics' && V('renderBackend', 'canvas') === 'canvas' && V('renderBackend', 'pixi') === undefined && V('renderBackend', true) === undefined);
    check('renderer: pixiRenderer and webgl2Acceleration stay as copies of it (alias) for scripts and older versions',
        SCH['pixiRenderer'].alias === 'renderBackend' && SCH['webgl2Acceleration'].alias === 'renderBackend' && D['pixiRenderer'] === true && D['webgl2Acceleration'] === true);
    const rb = (o: Record<string, unknown>): string => { X._lmRenderBackend.note = false; const f = lfold(o); return [f['renderBackend'], f['pixiRenderer'], f['webgl2Acceleration'], X._lmRenderBackend.note].join(); };
    check('renderer fold: "Renderer: PixiJS" on or absent: auto; off: auto with the one-time notice; acceleration off: canvas (no notice)',
        rb({ pixiRenderer: true }) === 'auto,true,true,false' && rb({ webgl2Acceleration: true }) === 'auto,true,true,false' &&
        rb({ pixiRenderer: false }) === 'auto,true,true,true' && rb({ pixiRenderer: 'false' }) === 'auto,true,true,true' &&
        rb({ webgl2Acceleration: false }) === 'canvas,true,false,false' && rb({ webgl2Acceleration: 'false', pixiRenderer: false }) === 'canvas,true,false,false',
        [rb({ pixiRenderer: false }), rb({ webgl2Acceleration: false })]);
    check('renderer fold: once (a set with a valid renderBackend keeps it, its copies written from it); without any of the keys nothing is added',
        rb({ renderBackend: 'webgl', pixiRenderer: true, webgl2Acceleration: false }) === 'webgl,false,true,false' && rb({ renderBackend: 'webgpu' }) === 'webgpu,true,true,false' &&
        rb({ renderBackend: 'canvas', pixiRenderer: false }) === 'canvas,true,false,false' && J(lfold({ showMass: true })) === J({ showMass: true }));
    /* the load: an old save with "Renderer: PixiJS" off is Automatic, re-saved with the choice, the notice once */
    const toasts: string[] = [], keepToastr = ctx.toastr, keepLmT = ctx.lmT;
    ctx.toastr = { info(t: string) { toasts.push(t); }, warning() { } };
    ctx.lmT = (k: string) => k;
    const plain = Object.assign({}, saved) as Record<string, unknown>;
    delete plain['renderBackend'];
    ctx.localStorage.setItem('ogarioSettings', JSON.stringify(Object.assign({}, plain, { pixiRenderer: false, webgl2Acceleration: true })));
    app.loadSettings();
    const reRb = JSON.parse(ctx.localStorage.getItem('ogarioSettings')!) as Record<string, unknown>;
    const first = [S['renderBackend'], S['pixiRenderer'], reRb['renderBackend'], reRb['pixiRenderer'], J(toasts)].join();
    app.loadSettings();
    check('renderer load: an old save with PixiJS off: Automatic, saved so (folded once), the notice once',
        first === 'auto,true,auto,true,["settings.renderBackendNote"]' && toasts.length === 1, [first, toasts]);
    ctx.localStorage.setItem('ogarioSettings', JSON.stringify(Object.assign({}, plain, { webgl2Acceleration: false })));
    app.loadSettings();
    check('renderer load: an old save with WebGL acceleration off: Canvas 2D, no notice', S['renderBackend'] === 'canvas' && S['webgl2Acceleration'] === false && toasts.length === 1);
    ctx.toastr = keepToastr; ctx.lmT = keepLmT;
    /* the page's choice (lmRenderBackendPref): ?renderer= for that page, an old localStorage.lmRenderer once, else the setting */
    const pref = (query: string, setting: string, old?: string): string => {
        X._lmRenderBackend.page = undefined;
        X['getParameterByName2'] = (n: string) => { const m = new RegExp('[?&]' + n + '=([^&#]*)').exec(query); return m ? m[1] : ''; };
        if (old !== undefined) ctx.localStorage.setItem('lmRenderer', old); else ctx.localStorage.removeItem('lmRenderer');
        S['renderBackend'] = setting as typeof S.renderBackend;
        return vm.runInContext('lmRenderBackendPref()', ctx) as string;
    };
    check('renderer page choice: ?renderer=pixi auto, =webgl, =canvas, =webgpu / =pixi-webgpu webgpu (any case), an unknown value or none: the setting',
        J(['?renderer=pixi', '?renderer=webgl', '?renderer=canvas', '?renderer=webgpu', '?renderer=Pixi-WebGPU', '?renderer=gpu', ''].map((q) => pref(q, 'webgl'))) ===
        J(['auto', 'webgl', 'canvas', 'webgpu', 'webgpu', 'webgl', 'webgl']) && pref('', 'canvas') === 'canvas' && pref('', 'nonsense') === 'auto');
    check('renderer page choice: an old localStorage.lmRenderer counts once, under no query, and is removed',
        pref('', 'auto', 'canvas') === 'canvas' && ctx.localStorage.getItem('lmRenderer') === null && pref('', 'auto') === 'auto' &&
        pref('?renderer=webgl', 'auto', 'canvas') === 'webgl' && ctx.localStorage.getItem('lmRenderer') === null && pref('?renderer=x', 'auto', 'pixi-webgpu') === 'webgpu');
    pref('?renderer=canvas', 'auto');
    S['renderBackend'] = 'webgl';
    const kept = vm.runInContext('lmRenderBackendPref()', ctx) as string, after = vm.runInContext('lmRenderBackendPref(true)', ctx) as string;
    S['renderBackend'] = 'auto';
    check('renderer page choice: never stored; a value written without a change on the page (the load) keeps it, the setting changed on the page decides from then on',
        kept === 'canvas' && after === 'webgl' && vm.runInContext('lmRenderBackendPref()', ctx) === 'auto' && ctx.localStorage.getItem('lmRenderer') === null);
    /* setSettings: renderBackend tells the renderer, the old switches are read-only copies (the
     * settingApplied listener of render-backend-pref.js, EVT-9b, syncs the choice of window.application:
     * the host whose setSettings runs, as in the page) */
    let told = 0;
    const keepDr = ctx.drawRender, keepApp = ctx.application;
    ctx.application = app2;
    ctx.drawRender = Object.assign({}, keepDr, { _lmPixiSettingChanged() { told++; } }) as typeof ctx.drawRender;
    S['renderBackend'] = 'auto'; S['pixiRenderer'] = true; S['webgl2Acceleration'] = true;
    pref('?renderer=canvas', 'auto');
    app2.setSettings('renderBackend', 'webgl');
    const a1 = [S['renderBackend'], S['pixiRenderer'], S['webgl2Acceleration'], told, vm.runInContext('lmRenderBackendPref()', ctx)].join();
    app2.setSettings('pixiRenderer', true);
    app2.setSettings('webgl2Acceleration', false);
    const a2 = [S['renderBackend'], S['pixiRenderer'], S['webgl2Acceleration'], told].join();
    app2.setSettings('renderBackend', 'webgl');
    app2.setSettings('renderBackend', 'pixi');
    check('renderer setSettings: the choice switches the renderer (no reload, over the page\'s ?renderer=) and writes its copies; setting a copy changes nothing; the same value or a wrong one: nothing',
        a1 === 'webgl,false,true,1,webgl' && a2 === 'webgl,false,true,1' && told === 1 && S['renderBackend'] === 'webgl', [a1, a2, told]);
    ctx.drawRender = keepDr;
    ctx.application = keepApp;
    X._lmRenderBackend.page = undefined;
    ctx.localStorage.removeItem('lmRenderer');
    Object.assign(S, keepS);
    app.saveSettings(S, 'ogarioSettings');
    events.length = 0;
}

// β”€β”€ the cell physics (#126): one choice cellPhysicsMode (classic, jelly, liquid), jellyPhisycs its copy
if (groups.on()) {
    const S = ctx.defaultmapsettings, keepS = Object.assign({}, S);
    const run = (code: string) => vm.runInContext(code, ctx) as unknown;
    const cp = (o: Record<string, unknown>): string => { const f = lfold(o); return [f['cellPhysicsMode'], f['jellyPhisycs']].join(); };
    check('cell physics: jelly by default, choices classic / jelly / liquid, folded from jellyPhisycs, which stays as its copy',
        D['cellPhysicsMode'] === 'jelly' && D.jellyPhisycs === true && J(SCH['cellPhysicsMode'].choices) === J(['classic', 'jelly', 'liquid']) &&
        J(SCH['cellPhysicsMode'].from) === J(['jellyPhisycs']) && SCH['jellyPhisycs'].alias === 'cellPhysicsMode' && V('cellPhysicsMode', 'Jelly') === undefined);
    check('cell physics fold: the old switch (also "true" / "false") gives Jelly or Classic; a valid choice wins over it; nothing usable: Jelly; without both keys nothing is added',
        cp({ jellyPhisycs: false }) === 'classic,false' && cp({ jellyPhisycs: 'true' }) === 'jelly,true' && cp({ jellyPhisycs: 'false' }) === 'classic,false' &&
        cp({ cellPhysicsMode: 'liquid', jellyPhisycs: true }) === 'liquid,false' && cp({ jellyPhisycs: false, cellPhysicsMode: 'liquid' }) === 'liquid,false' &&
        cp({ cellPhysicsMode: 'water', jellyPhisycs: false }) === 'classic,false' && cp({ cellPhysicsMode: 'water' }) === 'jelly,true' &&
        J(lfold({ showMass: true })) === J({ showMass: true }));
    const st = (): string => [S['cellPhysicsMode'], S.jellyPhisycs].join();
    app2.setSettings('cellPhysicsMode', 'liquid');
    const s1 = st();
    app2.setSettings('jellyPhisycs', false);
    const s2 = st();
    app2.setSettings('jellyPhisycs', true);
    const s3 = st();
    app2.setSettings('jellyPhisycs', 'false');
    const s4 = st();
    app2.setSettings('cellPhysicsMode', 'water');
    app2.setSettings('jellyPhisycs', 'x');
    check('cell physics setSettings: the choice writes its copy; the old switch from a script: true Jelly, false Classic only from Jelly (Liquid stays); a wrong value: nothing',
        s1 === 'liquid,false' && s2 === 'liquid,false' && s3 === 'jelly,true' && s4 === 'classic,false' && st() === 'classic,false', [s1, s2, s3, s4, st()]);
    app2.setSettings('cellPhysicsMode', 'liquid');
    app2.setSettings('jellyPhisycs', false);
    app2.setSettings('cellPhysicsMode', 'liquid');
    check('cell physics import order: a set with Liquid and its copy (false) in either order stays Liquid', st() === 'liquid,false');
    run("lmSettingSet('jellyPhisycs', true, 'test', false)");
    const w1 = st();
    run("lmSettingSet('cellPhysicsMode', 'liquid', 'test', false)");
    check('cell physics lmSettingSet: the old switch writes the choice, the choice its copy', w1 === 'jelly,true' && st() === 'liquid,false');
    /* #266 FX-SET-02/03: lmSettingWrite and the override layer are the one writer of the old copies, also of
     * their ogario copy: an override and its end leave both right (they stayed stale before), and a write of
     * a copy writes its choice without a second fold of the live settings */
    {
        const og = ctx.ogario as unknown as Record<string, unknown>, keepOg = Object.assign({}, og);
        const mf = (): string => [S['massFormat'], S['shortMass'], og['massFormat'], og['shortMass']].join();
        app2.setSettings('massFormat', 2);
        Object.assign(og, { massFormat: S['massFormat'], shortMass: S['shortMass'] });
        run("lmSettingsOverride('t266', { massFormat: 1 })");
        const held = mf();
        run("lmSettingsClearOverrides('t266')");
        const back = mf();
        app2.setSettings('shortMass', false);
        const sw = mf();
        app2.setSettings('virMassType', 2);
        const vt = [S['virMassType'], S['virMassShots']].join();
        app2.setSettings('virMassShots', false);
        const vs = [S['virMassType'], S['virMassShots']].join();
        Object.keys(og).forEach((k) => { delete og[k]; });
        Object.assign(og, keepOg);
        check('#266 FX-SET-03: an override and its end write the old copies and the ogario copy; a copy written gives its choice',
            held === '1,false,1,false' && back === '2,true,2,true' && sw === '1,false,1,false' && vt === '2,true' && vs === '1,false', [held, back, sw, vt, vs]);
    }
    run("lmSettingsOverride('t126', { jellyPhisycs: false })");
    const o1 = st(), u1 = (run('lmSettingsUserView()') as Record<string, unknown>);
    run("lmSettingsClearOverrides('t126')");
    const o2 = st();
    run("lmSettingsOverride('t126', { cellPhysicsMode: 'classic' })");
    app2.setSettings('cellPhysicsMode', 'classic');
    run("lmSettingsClearOverrides('t126')");
    check('cell physics override: an old switch off forces Classic (copy false), the player\'s Liquid stays in the user view and comes back; choosing the forced value keeps it',
        o1 === 'classic,false' && u1['cellPhysicsMode'] === 'liquid' && u1['jellyPhisycs'] === false && o2 === 'liquid,false' && st() === 'classic,false', [o1, o2, st()]);
    app2.setSettings('cellPhysicsMode', 'liquid');
    run("lmSettingsOverride('t126', { cellPhysicsMode: 'classic' })");
    run("lmSettingSet('cellPhysicsMode', 'classic', 'test', false)");
    run("lmSettingsClearOverrides('t126')");
    check('cell physics override: lmSettingSet (a preset, an Undo, a script) choosing the forced value keeps it too', st() === 'classic,false', st());
    /* the settings history rolled back over an entry from before the choice (only the old switch) */
    const rb = (diff: Record<string, unknown>, cur: Record<string, unknown>, del: Record<string, boolean>): string => {
        ctx['__rb'] = [diff, cur, del];
        run('lmCellPhysicsRollback(__rb[0], __rb[1], __rb[2])');
        delete ctx['__rb'];
        return [cur['cellPhysicsMode'], Object.keys(del).join('+')].join();
    };
    check('cell physics history rollback: an old entry with only the switch gives Classic or Jelly (not the default or Liquid); a newer entry is left alone',
        rb({ jellyPhisycs: [false, true] }, { cellPhysicsMode: 'liquid' }, { cellPhysicsMode: true }) === 'classic,' &&
        rb({ jellyPhisycs: ['true', false] }, { cellPhysicsMode: 'liquid' }, {}) === 'jelly,' &&
        rb({ jellyPhisycs: [true, false], cellPhysicsMode: ['jelly', 'liquid'] }, { cellPhysicsMode: 'jelly' }, {}) === 'jelly,' &&
        rb({ jellyPhisycs: [null, true] }, { cellPhysicsMode: 'liquid' }, { cellPhysicsMode: true }) === 'liquid,cellPhysicsMode');
    /* an export from before the choice (only the old switch) imported while Liquid is selected: its
     * switch literally (owner decision: off is Classic); a newer export keeps its choice */
    {
        const imp = (o: Record<string, unknown>): string => {
            app2.setSettings('cellPhysicsMode', 'liquid');
            /* as importSettings folds it once (lmFoldLegacySettings) and _lmImportLive applies it: each key
             * of the set through setSettings, in its order (#266 FX-SET-02: no second fold of the import) */
            const sv = lfold(o);
            Object.keys(sv).forEach((k) => app2.setSettings(k, sv[k]));
            return st();
        };
        const r1 = imp({ jellyPhisycs: false, showMass: true }), r2 = imp({ jellyPhisycs: true }), r3 = imp({ cellPhysicsMode: 'liquid', jellyPhisycs: false }), r4 = imp({ showMass: true });
        check('cell physics import: an old export (switch only) is followed literally, off Classic also from Liquid, on Jelly; a newer one keeps its choice',
            r1 === 'classic,false' && r2 === 'jelly,true' && r3 === 'liquid,false' && r4 === 'liquid,false', [r1, r2, r3, r4]);
    }
    const bat = (o: Record<string, unknown>): unknown => { const f = lfold(Object.assign({ highDPI: false, fpsLimit: 60, videoSkins: false, suckAnimation: false }, o)); return f['highDPI']; };
    check('cell physics and the one-time High DPI step: an older Battery saver set (Jelly physics off) is still recognised, a set with Jelly on is not',
        bat({ jellyPhisycs: false }) === false && bat({ jellyPhisycs: true, videoSkins: true }) === true, [bat({ jellyPhisycs: false }), bat({ jellyPhisycs: true, videoSkins: true })]);
    /* Liquid for every player (owner decision): the dropdown shows the choice with all three offered,
     * the frame runs it (lmCellPhysicsLive), with or without the developer mode; under an override
     * (autoplay forces Classic) it shows the player's choice (lmSettingsUserView) */
    {
        const sel = { tagName: 'SELECT', value: '' };
        const getWas = ctx.document.getElementById;
        ctx.document.getElementById = (id: string) => (id === 'cellPhysicsMode' ? sel : getWas.call(ctx.document, id));
        const live = (): unknown => run('lmCellPhysicsLive(defaultmapsettings)');
        try {
            app2.setSettings('showDevConsole', false);
            app2.setSettings('cellPhysicsMode', 'liquid');
            const liq = [S['cellPhysicsMode'], sel.value, live()].join(';');
            app2.setSettings('cellPhysicsMode', 'classic');
            const cl = [sel.value, live()].join(';');
            app2.setSettings('cellPhysicsMode', 'jelly');
            const je = [sel.value, live()].join(';');
            check('cell physics for every player: Liquid offered, chosen and run without the developer mode; Classic and Jelly as before',
                liq === 'liquid;liquid;liquid' && cl === 'classic;classic' && je === 'jelly;jelly', [liq, cl, je]);
            run("lmSettingsOverride('t126', { cellPhysicsMode: 'classic' })");
            app2._lmChoiceSync('cellPhysicsMode');
            const held = [S['cellPhysicsMode'], sel.value].join(';');
            app2.setSettings('cellPhysicsMode', 'liquid');
            const pickedL = [S['cellPhysicsMode'], sel.value].join(';');
            app2.setSettings('cellPhysicsMode', 'classic');
            const pickedC = [S['cellPhysicsMode'], sel.value].join(';');
            run("lmSettingsClearOverrides('t126')");
            app2._lmChoiceSync('cellPhysicsMode');
            const after = [S['cellPhysicsMode'], sel.value].join(';');
            check('cell physics dropdown under an override: it shows the player\'s choice, not the forced Classic; a choice during it (also the forced value) is shown and kept',
                held === 'classic;jelly' && pickedL === 'liquid;liquid' && pickedC === 'classic;classic' && after === 'classic;classic', [held, pickedL, pickedC, after]);
        } finally {
            run("lmSettingsClearOverrides('t126')");
            ctx.document.getElementById = getWas;
        }
    }
    /* the dropdown as the menu builds it (addChoiceBox): a select with the setting's id and one option
     * per choice, showing the player's choice from the start, also under an override (smoke settings-menu probe) */
    {
        interface FakeNode { tag: string; attrs: Record<string, string>; kids: FakeNode[]; value: string }
        const node = (html: string): FakeNode => ({ tag: ((/^<(\w+)/.exec(html) || [])[1] || 'div').toUpperCase(),
            attrs: Object.fromEntries(Array.from(html.replace(/>[\s\S]*$/, '').matchAll(/([\w-]+)="([^"]*)"/g), (m) => [m[1]!, m[2]!])), kids: [], value: '' });
        const all = (n: FakeNode, out: FakeNode[]): FakeNode[] => { out.push(n); n.kids.forEach((k) => all(k, out)); return out; };
        const page: FakeNode = { tag: 'DIV', attrs: {}, kids: [], value: '' };
        const wrap = (n: FakeNode): Record<string, unknown> => {
            const w: Record<string, unknown> = {
                attr(o: Record<string, string> | string, v?: string) { if (typeof o === 'string') n.attrs[o] = String(v); else Object.assign(n.attrs, o); return w; },
                text() { return w; }, on() { return w; },
                val(v: string) { n.value = v; return w; },
                appendTo(p: Record<string, unknown>) { (p['_n'] as FakeNode).kids.push(n); return w; },
                append(b: Record<string, unknown>) { n.kids.push(b['_n'] as FakeNode); return w; },
                _n: n
            };
            return w;
        };
        const old$ = ctx.$, getWas = ctx.document.getElementById;
        ctx.$ = ((x: string) => wrap(x.charAt(0) === '<' ? node(x) : page)) as unknown as typeof ctx.$;
        ctx.document.getElementById = (id: string) => {
            const f = all(page, []).find((x) => x.attrs['id'] === id);
            return f ? { tagName: f.tag, value: f.value } : null;
        };
        const build = (): string => {
            page.kids.length = 0;
            const builder = vm.runInContext('({\n' + mainAst.span('addChoiceBox') + mainAst.span('_lmChoiceSync') + '\n})', ctx) as { addChoiceBox(...a: unknown[]): void };
            builder.addChoiceBox('.animationGroup', 'cellPhysicsMode');
            const sel = all(page, []).find((x) => x.attrs['id'] === 'cellPhysicsMode');
            return !sel ? 'none' : sel.tag + ':' + sel.attrs['class'] + ':' + sel.kids.map((o) => o.tag + '=' + o.attrs['value']).join() + ':' + sel.value;
        };
        try {
            app2.setSettings('cellPhysicsMode', 'liquid');
            const plain = build();
            run("lmSettingsOverride('t126', { cellPhysicsMode: 'classic' })");
            const held = build() + ';' + String(S['cellPhysicsMode']);
            check('cell physics dropdown: built into its group as a select (form-control) with the three choices, it shows the setting; under an override the player\'s choice',
                plain === 'SELECT:form-control:OPTION=classic,OPTION=jelly,OPTION=liquid:liquid' && held === 'SELECT:form-control:OPTION=classic,OPTION=jelly,OPTION=liquid:liquid;classic', [plain, held]);            /* #253 RECHECK-253-01: the older four-argument form of scripts: its title key and pairs are used (a value the
             * setting refuses is left out), also for a setting without a schema menu */
            run("lmSettingsClearOverrides('t126')");
            const legacy = (name: string, label: string, pairs: unknown[]): string => {
                page.kids.length = 0;
                const builder = vm.runInContext('({\n' + mainAst.span('addChoiceBox') + mainAst.span('_lmChoiceSync') + '\n})', ctx) as { addChoiceBox(...a: unknown[]): void };
                builder.addChoiceBox('.animationGroup', name, label, pairs);
                const box = all(page, []).find((x) => x.attrs['class'] === 'input-box lm-choice-box');
                const sel = all(page, []).find((x) => x.attrs['id'] === name);
                return !box || !sel ? 'none' : all(box, []).filter((x) => x.attrs['data-i18n']).map((x) => (x.attrs['value'] !== undefined ? x.attrs['value'] + '=' : '') + x.attrs['data-i18n']).join();
            };
            const oldMenu = legacy('cellPhysicsMode', 'my.title', [['classic', 'my.a'], ['bogus', 'my.b'], ['liquid', 'my.c']]);
            const noMenu = legacy('fpsLimit', 'my.fps', [[0, 'my.off'], [60, 'my.60'], [-5, 'my.bad']]);
            check('#253 RECHECK-253-01 dropdown: the older addChoiceBox(id, name, label, choices) keeps its title and options (a refused value left out), also for a setting without a schema menu',
                oldMenu === 'my.title,classic=my.a,liquid=my.c' && noMenu === 'my.fps,0=my.off,60=my.60', [oldMenu, noMenu]);
        } finally {
            run("lmSettingsClearOverrides('t126')");
            ctx.$ = old$; ctx.document.getElementById = getWas;
        }
    }
    Object.assign(S, keepS);
    app.saveSettings(S, 'ogarioSettings');
    events.length = 0;
}

// ── imgurProxy: i.imgur.com skins through wsrv.nl first, only when the player turns it on (the real skinresolver.js)
if (groups.on()) {
    check('imgurProxy: off by default, a switch (boolean)', D['imgurProxy'] === false && V('imgurProxy', true) === true);
    const ms: Record<string, unknown> = { imgurProxy: false };
    const rctx: Record<string, unknown> = { console, URL, Map, Set, defaultmapsettings: ms, document: { currentScript: null } };
    rctx['window'] = rctx;
    vm.createContext(rctx);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'skinregistry.js'), 'utf8'), rctx);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'skinresolver.js'), 'utf8'), rctx);
    type Entry = { key: string; cands: string[]; kind: string } | null;
    const R = rctx['LMSkinResolver'] as { resolve(u: string): Entry; next(u: string, n: string): string };
    const img = 'https://i.imgur.com/AbC12xy.png', other = 'https://example.test/a.png', vid = 'https://i.imgur.com/AbC12xy.mp4';
    const pick = (u: string): string => { const r = R.resolve(u); return r ? J([r.key, r.cands]) : 'null'; };
    const offImg = pick(img), offOther = pick(other);
    check('imgurProxy off: an Imgur skin is tried at Imgur only', offImg === J([img, [img]]));
    ms['imgurProxy'] = true;
    const proxy = 'https://wsrv.nl/?url=' + encodeURIComponent(img) + '&n=-1';
    check('imgurProxy on: the proxy first, then Imgur, under the same key (kind proxy: the skin preview uses it only then)', pick(img) === J([img, [proxy, img]]) && R.next(img, proxy) === img && R.next(img, img) === '' && R.resolve(img)!.kind === 'proxy');
    check('imgurProxy on: http too; other hosts and Imgur videos unchanged',
        pick('http://i.imgur.com/x.gif') === J(['http://i.imgur.com/x.gif', ['https://wsrv.nl/?url=' + encodeURIComponent('http://i.imgur.com/x.gif') + '&n=-1', 'http://i.imgur.com/x.gif']]) &&
        pick(other) === offOther && pick(vid) === J([vid, [vid]]) && pick('https://imgur.com/AbC12xy') === J(['https://imgur.com/AbC12xy', ['https://imgur.com/AbC12xy']]));
    ms['imgurProxy'] = false;
    check('imgurProxy off again: the cached entry is not kept (Imgur only again)', pick(img) === offImg);
}

// ── S9 who owns a setting and who uses it (LM_SETTINGS_SCHEMA owner / consumers)
if (groups.on()) {
    const walk = (d: string, out: string[]): string[] => {
        for (const f of fs.readdirSync(path.join(root, d))) {
            const p = d + '/' + f;
            if (sourcePaths.isGeneratedCopy(p + '/')) continue;
            if (fs.statSync(path.join(root, p)).isDirectory()) { if (!/^(vendor|extension|node_modules)$/.test(f)) walk(p, out); }
            /* a day package's tests.js (LMexpress/challenges) is a node test, not runtime code: it reads no setting of the page */
            else if (/\.js$/.test(f) && !/sniff|\.user\.js$/.test(f) && !(f === 'tests.js' && /^LMexpress\/challenges\//.test(d))) out.push(p);
        }
        return out;
    };
    const files = walk('LMexpress', []).concat(['LMmobile/LMmobile.js']);
    const strip = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:\\'"`])\/\/[^\n]*/g, '$1')
        .replace(/'(?:[^'\\\n]|\\.)*'/g, (q) => (q.indexOf('":') >= 0 ? "''" : q));
    const toks: Record<string, Set<string>> = {}, srcMap: Record<string, string> = {}, byName: Record<string, string[]> = {};
    for (const f of files) {
        let s = strip(fs.readFileSync(path.join(root, f), 'latin1'));
        if (f.endsWith('map-settings.js')) s = s.slice(0, s.indexOf('var defaultmapsettings = {')) + s.slice(s.indexOf('function lmSchemaDecimals'));
        if (f.endsWith('app-menu-build.js')) s = s.replace(/this\.add(Options|SliderBox|InputBox)\([^\n]*/g, ' ');
        srcMap[f] = s;
        toks[f] = new Set(s.match(/[A-Za-z_$][\w$]*/g) || []);
        const b = f.split('/').pop()!.replace(/\.js$/, '');
        (byName[b] = byName[b] || []).push(f);
    }
    const fileOf = (c: string): string | null => (c.indexOf('/') >= 0 ? (files.includes('LMexpress/' + c + '.js') ? 'LMexpress/' + c + '.js' : null) : (byName[c] && byName[c].length === 1 ? byName[c][0] : null));
    const nameOf = (f: string): string => { const b = f.split('/').pop()!.replace(/\.js$/, ''); return byName[b].length === 1 ? b : f.replace(/^LMexpress\//, '').replace(/\.js$/, ''); };
    const keys = Object.keys(D);
    const noEntry = keys.filter((k) => !(SCH[k] && typeof SCH[k].owner === 'string' && SCH[k].owner && Array.isArray(SCH[k].consumers)));
    check('ownership: every setting has a schema entry with its owner and its consumers', noEntry.length === 0 || (console.log('   no entry: ' + noEntry.join(', ')), false));
    const own = keys.filter((k) => noEntry.indexOf(k) < 0);
    const dead = own.filter((k) => !files.some((f) => toks[f].has(k)));
    check('ownership: no dead setting (every setting is used by runtime code)', dead.length === 0 || (console.log('   nothing uses: ' + dead.join(', ')), false));
    const badFile: string[] = [], stale: string[] = [];
    own.forEach((k) => SCH[k].consumers!.forEach((c) => { const f = fileOf(c); if (!f) badFile.push(k + ':' + c); else if (!toks[f].has(k)) stale.push(k + ':' + c); }));
    check('ownership: every consumer is one runtime file', badFile.length === 0 || (console.log('   no such file: ' + badFile.join(', ')), false));
    check('ownership: every listed consumer still uses the setting', stale.length === 0 || (console.log('   no longer uses it: ' + stale.join(', ')), false));
    const READ = /\b(?:defaultmapsettings|legendmod5)\s*(?:\.\s*([A-Za-z_$][\w$]*)|\[\s*['"]([\w$]+)['"]\s*\])/g;
    const NOT_SETTINGS = ['debug'];
    const METHODS = ['hasOwnProperty'];
    const unlisted: string[] = [], missing: string[] = [];
    const ALIAS = /(?:\b(?:var|let|const)\s+|,\s*)([A-Za-z_$][\w$]*)\s*=\s*\(?\s*(?:window\s*\.\s*)?(?:defaultmapsettings|legendmod5)\b(?=\s*(?:\)|\|\||&&|[;,\n]|$))/g;
    const aliasReads = (s: string): RegExpExecArray[] => {
        const out: RegExpExecArray[] = [];
        const norm = s.replace(/\r\n/g, '\n');
        let fns: ReturnType<typeof jsscan.scan>['fns'] | null = null, a: RegExpExecArray | null;
        ALIAS.lastIndex = 0;
        while ((a = ALIAS.exec(norm))) {
            fns = fns || jsscan.scan(norm).fns;
            const at = a.index;
            let lo = 0, hi = norm.length;
            for (const fn of fns) if (fn.start < at && at < fn.end && fn.end - fn.start < hi - lo) { lo = fn.start; hi = fn.end; }
            void lo;
            const re = new RegExp('(?<![\\w$.])' + a[1].replace(/\$/g, '\\$') + '\\s*(?:\\.\\s*([A-Za-z_$][\\w$]*)|\\[\\s*[\'"]([\\w$]+)[\'"]\\s*\\])', 'g');
            const body = norm.slice(at + a[0].length, hi);
            let m: RegExpExecArray | null;
            while ((m = re.exec(body))) out.push(m);
        }
        return out;
    };
    files.forEach((f) => {
        let m: RegExpExecArray | null; READ.lastIndex = 0;
        const reads: RegExpExecArray[] = [];
        while ((m = READ.exec(srcMap[f]))) reads.push(m);
        for (const r of reads.concat(aliasReads(srcMap[f]))) {
            const k = r[1] || r[2];
            if (METHODS.indexOf(k) >= 0 || NOT_SETTINGS.indexOf(k) >= 0) continue;
            if (!(k in D)) { if (missing.indexOf(k + ' (' + nameOf(f) + ')') < 0) missing.push(k + ' (' + nameOf(f) + ')'); continue; }
            if (SCH[k] && Array.isArray(SCH[k].consumers) && SCH[k].consumers!.indexOf(nameOf(f)) < 0 && unlisted.indexOf(k + ':' + nameOf(f)) < 0) unlisted.push(k + ':' + nameOf(f));
        }
    });
    check('ownership: no setting is read in code without being in the schema', missing.length === 0 || (console.log('   read, not in the schema: ' + missing.join(', ')), false));
    check('ownership: every file that reads a setting is one of its consumers', unlisted.length === 0 || (console.log('   not listed: ' + unlisted.join(', ')), false));
    check('ownership: migration (from) and alias name other keys', own.every((k) => (!SCH[k].from || (Array.isArray(SCH[k].from) && SCH[k].from!.every((o) => typeof o === 'string' && o !== k))) && (!SCH[k].alias || SCH[k].alias! in D)));
    check('ownership: the retired settings without effect are gone (saved values are skipped on load)', ['spawnSpecialEffects', 'rotateMap', 'textStroke', 'mouseInvert', 'unlockedFPS'].every((k) => !(k in D) && !(k in SCH) && V(k, true) === undefined));
    const same: Record<string, string[]> = {};
    own.forEach((k) => { const id = typeof D[k] + ':' + SCH[k].consumers!.slice().sort().join(','); (same[id] = same[id] || []).push(k); });
    const groups = Object.keys(same).filter((id) => same[id].length > 1).map((id) => same[id]);
    console.log('     same type and consumers (' + groups.length + ' groups): ' + groups.map((g) => g.join(' = ')).join('; '));
}

// ── S10 #124 OBS statistics output (LMexpress/modules/obs-stats.js, run in a vm with fakes): its saved
//    settings say only how it looks (no setting starts it, an import of hostile values starts nothing),
//    nothing runs until Start, only allowlisted numbers reach the window, bounded updates, clean stop
if (groups.on()) {
    const obsKeys = Object.keys(D).filter((k) => /^obsStats/.test(k)).sort();
    check('obs: its settings are only the look and the fields (none starts the output)', J(obsKeys) === J(['obsStatsBg', 'obsStatsFields', 'obsStatsFontSize', 'obsStatsLayout', 'obsStatsOther']), J(obsKeys));
    check('obs: default fields mass, rank, cells, time; other contexts off', rd(D, 'obsStatsFields') === 'mass,rank,cells,time' && rd(D, 'obsStatsOther') === false);
    check('obs: an imported layout / background / size outside the schema is refused or fitted', V('obsStatsLayout', 'evil') === undefined && V('obsStatsBg', 'url(x)') === undefined && V('obsStatsFontSize', 500) === 96 && V('obsStatsOther', 'yes') !== 'yes');

    type FakeAnim = { currentTime: number; plays: number; cancelled: boolean; play(): void; cancel(): void };
    type FakeNode = {
        tag: string; style: Record<string, string>; textContent: string; children: FakeNode[]; attrs: Record<string, string>;
        readonly firstChild: FakeNode | null; ownerDocument: FakeDoc; anim?: FakeAnim;
        appendChild(c: FakeNode): FakeNode; removeChild(c: FakeNode): FakeNode;
        setAttribute(k: string, v: string): void; getAttribute(k: string): string | null;
        animate(): FakeAnim;
    };
    type FakeDoc = { title: string; body: FakeNode; documentElement: FakeNode; createElement(tag: string): FakeNode };
    const mkDoc = (): FakeDoc => {
        const doc = { title: '' } as FakeDoc;
        const node = (tag: string): FakeNode => {
            const n: FakeNode = {
                tag, style: {}, textContent: '', children: [], attrs: {}, ownerDocument: doc,
                get firstChild() { return n.children[0] || null; },
                appendChild(c) { n.children.push(c); return c; },
                removeChild(c) { n.children.splice(n.children.indexOf(c), 1); return c; },
                setAttribute(k, v) { n.attrs[k] = String(v); },
                getAttribute(k) { return Object.prototype.hasOwnProperty.call(n.attrs, k) ? n.attrs[k] : null; },
                animate() {
                    const a: FakeAnim = { currentTime: 0, plays: 1, cancelled: false, play() { a.plays++; }, cancel() { a.cancelled = true; } };
                    n.anim = a;
                    return a;
                }
            };
            return n;
        };
        doc.createElement = node;
        doc.documentElement = node('html');
        doc.body = doc.documentElement.appendChild(node('body'));
        return doc;
    };
    const text = (n: FakeNode): string => n.textContent + n.children.map(text).join(' ');
    /* the game as the owners show it, with a nick, server and token that must never be shown */
    const LMf = { play: true, playerMass: 1234.6, playerCells: [{}, {}], playerPosition: 3, nick: 'SECRET_NICK', ws: 'wss://10.0.0.1:443/?party=SECRET_PARTY&token=SECRET_TOKEN', open: true, isSocketOpen() { return LMf.open; } };
    const unit = { player: true, active: false, playerMass: 500, playerCellIDs: [1, 2, 3], nick: 'SECRET_UNIT', open: true, isSocketOpen() { return unit.open; } };
    const mbReg = { activeSlot: 1, get: (s: number) => (s === 1 ? LMf : s === 2 ? unit : null) };
    let ctxName = 'live', clock = 1000000, opens = 0, tid = 0;
    const listeners: Record<string, Array<() => void>> = {};
    const timers: Array<{ id: number; at: number; fn: () => void }> = [];
    const pageListeners: Record<string, Array<() => void>> = {};
    type FakeWin = { closed: boolean; document: FakeDoc };
    const W: { cur: FakeWin | null } = { cur: null };
    const nListeners = (): number => Object.keys(listeners).reduce((a, k) => a + listeners[k].length, 0);
    const g: Record<string, unknown> = {
        console, Math, JSON, Object, Array, String, Number, Promise,
        Date: { now: () => clock },
        setTimeout: (fn: () => void, ms: number) => { tid++; timers.push({ id: tid, at: clock + ms, fn }); return tid; },
        clearTimeout: (id: number) => { const i = timers.findIndex((x) => x.id === id); if (i >= 0) timers.splice(i, 1); },
        addEventListener: (n: string, fn: () => void) => { (pageListeners[n] = pageListeners[n] || []).push(fn); },
        removeEventListener: (n: string, fn: () => void) => { pageListeners[n] = (pageListeners[n] || []).filter((f) => f !== fn); },
        open: (url: string, name: string) => { opens++; if (url !== '' || name !== 'lm-obs-stats') return null; if (!W.cur || W.cur.closed) W.cur = { closed: false, document: mkDoc() }; return W.cur; },
        lmT: (k: string) => k,
        legendmod: LMf,
        /* a hostile import: unknown fields, a font out of range, a layout and background not in the lists */
        defaultmapsettings: { obsStatsFields: 'nick,mass,server,rank,cells,time,mass,token', obsStatsLayout: 'evil', obsStatsBg: 'url(x)', obsStatsFontSize: 9999, obsStatsOther: false },
        lmMbPlayers: mbReg,
        lmMbAlive: (p: { play?: boolean; player?: boolean; active?: boolean }) => (p === LMf ? !!LMf.play : p.player === true && p.active === true),
        lmMbLiving: () => (LMf.play ? 1 : 0) + (unit.active ? 1 : 0),
        lmTimeAlive: (p: unknown, n: number) => (Number.isNaN(n) ? (p === LMf ? 75000 : 12000) : -1),
        lmSessionType: () => 'menu',
        LMEvents: {
            on: (n: string, fn: () => void) => { (listeners[n] = listeners[n] || []).push(fn); },
            off: (n: string, fn: () => void) => { listeners[n] = (listeners[n] || []).filter((f) => f !== fn); },
            api: { getContext: () => ctxName, isPlaying: () => !!LMf.play }
        }
    };
    /* the real settings model (#253 Workstream D): the module reads its choices, ranges and defaults there */
    g['lmSetting'] = testHelpers.realSettingModel().lmSetting;
    g['window'] = g;
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/obs-stats.js'), 'utf8'), vm.createContext(g), { filename: 'obs-stats.js' });
    type ObsLine = { label: string; value: string };
    type ObsApi = {
        open(): void; start(): boolean; stop(why?: string): void; clear(): void; running(): boolean; status(): string;
        _pure: { parseFields(s: unknown): string[]; buildSnapshot(r: Record<string, unknown>): Record<string, unknown>; formatLines(s: Record<string, unknown>, f: string[], o: boolean): ObsLine[] };
        _test: { session(): { writes: number; timer: boolean; text: string } | null; events: string[] };
    };
    const O = g['LMObsStats'] as ObsApi;
    const run = (until: number): void => {
        for (let guard = 0; guard < 100; guard++) {
            timers.sort((a, b) => a.at - b.at);
            const nx = timers[0];
            if (!nx || nx.at > until) break;
            timers.shift();
            clock = Math.max(clock, nx.at);
            nx.fn();
        }
        clock = Math.max(clock, until);
    };
    const shown = (): string => (W.cur ? text(W.cur.document.body) : '');
    const writes = (): number => { const s = O._test.session(); return s ? s.writes : -1; };
    const rootAnim = (): FakeAnim | undefined => (W.cur && W.cur.document.body.children[0] ? W.cur.document.body.children[0].anim : undefined);
    check('obs: loaded with hostile saved settings: no window, listener, timer or page handler (zero idle work)', !!O && opens === 0 && nListeners() === 0 && timers.length === 0 && Object.keys(pageListeners).every((k) => pageListeners[k].length === 0));
    const P = O._pure;
    check('obs: the field list keeps only known fields, each once, in order; no text: the default', J(P.parseFields('nick,mass,server,rank,mass')) === J(['mass', 'rank']) && J(P.parseFields(null)) === J(['mass', 'rank', 'cells', 'time']) && J(P.parseFields('')) === J([]));
    const hostile = P.buildSnapshot({ context: 'live', state: 'playing', mass: 1e12, rank: 0, cells: -1, aliveMs: NaN, slot: 60, living: 2, nick: 'SECRET_NICK', ip: '10.0.0.1' });
    check('obs: the snapshot is built by allowlist (exactly its 8 fields, frozen), bad numbers are null, rank 0 is unlisted', J(Object.keys(hostile)) === J(['context', 'state', 'mass', 'rank', 'cells', 'aliveSeconds', 'activeSlot', 'livingPlayers']) && Object.isFrozen(hostile) &&
        hostile['mass'] === null && hostile['rank'] === null && hostile['cells'] === null && hostile['aliveSeconds'] === null && hostile['activeSlot'] === null && hostile['livingPlayers'] === 2, J(hostile));
    const menuSnap = P.buildSnapshot({ context: 'live', state: 'menu', mass: 50, rank: 2, cells: 1, aliveMs: 1000, slot: 1, living: 0 });
    check('obs: not playing: no numbers and a blank window', menuSnap['mass'] === null && menuSnap['rank'] === null && P.formatLines(menuSnap, ['mass'], true).length === 0);
    const pr = P.buildSnapshot({ context: 'practice', state: 'playing', mass: 50, rank: 2, cells: 1, aliveMs: 61000, slot: 1, living: 1 });
    const rp = P.buildSnapshot({ context: 'replay', state: 'playing', mass: 50, rank: 2, cells: 1, aliveMs: 61000, slot: 1, living: 1 });
    check('obs: Practice / Replay show nothing unless opted in, then with their tag first; a replay has no time alive', P.formatLines(pr, ['mass'], false).length === 0 && P.formatLines(rp, ['time'], false).length === 0 &&
        J(P.formatLines(pr, ['time'], true)) === J([{ label: '', value: 'pkg.obs.tagPractice' }, { label: 'pkg.obs.f.time', value: '1:01' }]) && P.formatLines(rp, ['time'], true)[1].value === '-');

    check('obs: Start opens the one named about:blank window once and shows the first numbers at once', O.start() === true && opens === 1 && O.running() && O.status() === 'running' && !!W.cur && W.cur.document.title === 'pkg.obs.winTitle');
    check('obs: running: one listener per documented event, one page handler, one pending timer', nListeners() === O._test.events.length && O._test.events.every((n) => listeners[n].length === 1) && pageListeners['pagehide'].length === 1 && timers.length === 1 && writes() === 1);
    check('obs: the window shows the controlled player\'s mass, rank, cells and time alive (known fields only, hostile layout fell back)', shown().indexOf('1234') >= 0 && shown().indexOf('#3') >= 0 && shown().indexOf('1:15') >= 0 && shown().indexOf('pkg.obs.f.cells') >= 0, shown());
    check('obs: no nick, server, address, party or token in the window (text or attributes)', !/SECRET|10\.0\.0\.1|wss:|token|party/.test(shown() + J(W.cur ? W.cur.document.body.children.map((c) => c.attrs) : null)));
    /* a burst of events: one timer, at most 2 writes a second */
    LMf.playerMass = 2000;
    for (let i = 0; i < 20; i++) listeners['massUpdate'][0]();
    check('obs: 20 events at once leave one pending timer (latest value only)', timers.length === 1);
    run(clock + 499);
    const w1 = writes();
    run(clock + 1);
    check('obs: the update comes 500 ms after the last write, once', w1 === 1 && writes() === 2 && shown().indexOf('2000') >= 0, w1 + ' ' + writes());
    run(clock + 1000);
    const w2 = writes(), a0 = rootAnim(), plays = a0 ? a0.plays : 0;
    run(clock + 3000);
    const a1 = rootAnim();
    check('obs: unchanged numbers are not written again; the heartbeat re-arms the window\'s fade-out each second', writes() === w2 && !!a1 && a1 === a0 && a1.plays >= plays + 3, writes() + ' ' + w2);
    /* #146 LM-OBS-THEME-REVISION: a theme change while running (same layout, background and size, same numbers)
     * repaints the labels at the next heartbeat; the look key held only layout|bg|font */
    {
        const label = (): string => { const r0 = W.cur ? W.cur.document.body.children[0] : null; const row = r0 ? r0.children[0] : null; const sp = row && row.children.length > 1 ? row.children[0] : null; return (r0 ? r0.getAttribute('data-lm-label') : '') + '/' + (sp ? sp.style['color'] : ''); };
        g['lmThemeEffective'] = () => ({ menuMainColor: '#123456', menuPanelColor: '#000011' });
        run(clock + 1000);
        const tl = label();
        delete g['lmThemeEffective'];
        run(clock + 1000);
        check('#146 LM-OBS-THEME-REVISION obs: a running window takes a new theme colour (and back) with unchanged numbers', tl === '#123456/#123456' && label() === '#01d9cc/#01d9cc', tl + ' ' + label());
    }
    /* multibox: the main player died, P2 lives and is controlled */
    LMf.play = false; unit.active = true; mbReg.activeSlot = 2;
    listeners['playerDied'][0]();
    run(clock + 600);
    check('obs: main dead while P2 lives and is controlled: still playing, P2\'s own mass and cells, no rank', shown().indexOf('500') >= 0 && shown().indexOf('#') < 0 && /pkg\.obs\.f\.cells 3/.test(shown()), shown());
    /* #179 A07-04 OBS: P1 disconnected while P2 alive & open keeps playing; P2 closed with stale active flag clears mass/time */
    LMf.open = false; unit.open = true; unit.playerMass = 321; unit.playerCellIDs = [1, 2];
    listeners['massUpdate'][0]();
    run(clock + 600);
    check('#179 A07-04 obs: P1 disconnected while P2 lives and is open shows P2 mass and cells',
        shown().indexOf('321') >= 0 && /pkg\.obs\.f\.cells 2/.test(shown()), shown());
    LMf.open = true; unit.open = false; unit.active = true;
    listeners['disconnect'][0]();
    run(clock + 600);
    check('#179 A07-04 obs: closed selected P2 with stale active flag does not emit stale mass or time',
        shown().indexOf('321') < 0 && shown().indexOf('0:12') < 0, shown());
    unit.open = false; unit.playerMass = 500; unit.playerCellIDs = [1, 2, 3];
    LMf.open = false;
    listeners['disconnect'][0]();
    run(clock + 600);
    check('obs: a lost connection blanks the window at the next update', shown().trim() === '', shown());
    unit.open = true;
    LMf.open = true; LMf.play = true; unit.active = false; mbReg.activeSlot = 1;
    ctxName = 'practice';
    listeners['connectionReady'][0]();
    run(clock + 600);
    check('obs: Practice without its option shows nothing', shown().trim() === '');
    ctxName = 'live';
    /* Stop: nothing stays; a stale timer callback of the old session writes nothing */
    listeners['spawn'][0]();
    const stale = timers[0] ? timers[0].fn : null;
    O.stop('stopped');
    if (stale) stale();
    const a2 = rootAnim();
    check('obs: Stop removes every listener, the timer and the page handler and blanks the window', !O.running() && nListeners() === 0 && timers.length === 0 && pageListeners['pagehide'].length === 0 && shown().trim() === '' && O.status() === 'stopped');
    check('obs: Stop cancels the fade-out; a stale timer of the stopped session writes nothing', (!a2 || a2.cancelled) && shown().trim() === '' && !!stale);
    O.start();
    check('obs: Start again takes the same named window (no second window) with one set of listeners', opens === 2 && nListeners() === O._test.events.length && shown().indexOf('2000') >= 0);
    pageListeners['pagehide'][0]();
    check('obs: leaving or reloading the page (pagehide) stops and blanks', !O.running() && nListeners() === 0 && timers.length === 0 && shown().trim() === '');
    O.start();
    if (W.cur) W.cur.closed = true;
    run(clock + 1100);
    check('obs: a closed capture window stops the output at its next tick', !O.running() && O.status() === 'closed' && nListeners() === 0 && timers.length === 0);
    const savedOpen = g['open'];
    g['open'] = () => null;
    check('obs: a blocked pop-up starts nothing and says so', O.start() === false && O.status() === 'blocked' && nListeners() === 0 && timers.length === 0);
    g['open'] = savedOpen;
    /* its settings window takes its elements from the one element builder, LM.ui.el (theme/ui-kit.js) */
    {
        const pdoc = mkDoc(), mkNode = pdoc.createElement;
        const elTags: string[] = [];
        pdoc.createElement = (tag: string) => Object.assign(mkNode(tag), { addEventListener() { }, remove() { } });
        g['document'] = Object.assign(pdoc, { createTextNode: (s: string) => Object.assign(mkNode('#text'), { textContent: s }), getElementById: () => null });
        g['LM'] = {
            ui: {
                createModalOverlay: () => pdoc.createElement('div'),
                el: (tag: string, css?: string | null, txt?: string | null) => { elTags.push(tag); const e = pdoc.createElement(tag); if (css) e.style['cssText'] = css; if (txt != null) e.textContent = txt; return e; }
            }
        };
        O.open();
        check('obs: the settings window is built with LM.ui.el (no copy of the element builder)', elTags[0] === 'p' && elTags.indexOf('select') > 0 && elTags.indexOf('details') > 0 && text(pdoc.body).indexOf('pkg.obs.intro') >= 0, J(elTags));
        delete g['document']; delete g['LM'];
    }
}

// ── S11 #243 Music FX (LMexpress/modules/musicfx.js, run in a vm with fakes and a synchronous promise): nothing
//    runs until a start; one element, one source node (application._lmMediaSource) and one analyser for every
//    start; the radio's address only from the station; bounded sampling (4 packets a second at most, 200 ms
//    apart); a blocked autoplay, a failing station and a silent analyser end cleanly; teammates validated,
//    capped, interpolated, faded and cleared; drawing from a bounded pool of ring points
if (groups.on()) {
    const mfxKeys = Object.keys(D).filter((k) => /^musicFx/.test(k)).sort();
    check('mfx: its settings, off by default (radio off, teammates shown)', J(mfxKeys) === J(['musicFx', 'musicFxColor', 'musicFxIntensity', 'musicFxMuted', 'musicFxShowOthers', 'musicFxStyle', 'musicFxVolume']) &&
        rd(D, 'musicFx') === false && rd(D, 'musicFxShowOthers') === true && V('musicFxStyle', 'evil') === undefined && V('musicFxIntensity', 9) === 1, J(mfxKeys));
    /* a promise that settles at once, so the fetch / play chains run inside this synchronous test; 'pend' (#243
     * MFX-R11): one the test settles later (sp.settle), its callbacks run then, in order */
    type SyncP = { st: 'ok' | 'err' | 'pend'; v: unknown; subs: Array<() => void>; then(f?: (v: unknown) => unknown, r?: (e: unknown) => unknown): SyncP; catch(r: (e: unknown) => unknown): SyncP };
    const isSP = (v: unknown): v is SyncP => !!v && typeof (v as SyncP).then === 'function' && 'st' in (v as object);
    const SP = {
        resolve(v?: unknown): SyncP { return isSP(v) ? v : mk('ok', v); },
        reject(e: unknown): SyncP { return mk('err', e); },
        pending(): SyncP { return mk('pend', undefined); },
        settle(p: SyncP, st: 'ok' | 'err', v: unknown): void {
            if (p.st !== 'pend') return;
            if (isSP(v)) { v.then((x) => { SP.settle(p, 'ok', x); }, (e) => { SP.settle(p, 'err', e); }); return; }
            p.st = st;
            p.v = v;
            for (const fn of p.subs.splice(0)) fn();
        }
    };
    function mk(st: 'ok' | 'err' | 'pend', v: unknown): SyncP {
        const p: SyncP = {
            st, v, subs: [],
            then(f, r) {
                const child = mk('pend', undefined);
                const run = (): void => {
                    try {
                        if (p.st === 'ok') SP.settle(child, 'ok', f ? f(p.v) : p.v);
                        else if (r) SP.settle(child, 'ok', r(p.v));
                        else SP.settle(child, 'err', p.v);
                    } catch (e) { SP.settle(child, 'err', e); }
                };
                if (p.st === 'pend') p.subs.push(run); else run();
                return child;
            },
            catch(r) { return p.then(undefined, r); }
        };
        return p;
    }
    let clock = 5000, tid = 0, fetches = 0, sources = 0, audios = 0, infos: string[] = [];
    let fetchMode: 'ok' | 'fail' | 'hostile' | 'defer' = 'ok', playMode: 'ok' | 'blocked' | 'pend' = 'ok', binLevel = 200, curSess = 'live';
    /* 'defer': the station requests the test answers later, in its own order */
    const deferredFetches: SyncP[] = [];
    /* #243 MFX-R15: set, the station answers this one track every time */
    let sameSlug = '';
    let visListeners = 0;
    /* the visibility listener the module added last (MFX-R13: a hidden / shown tab while a retry waits) */
    let visFn: (() => void) | null = null;
    const timers: Array<{ id: number; at: number; fn: () => void; every: number }> = [];
    const sent: Array<{ at: number; payload: string }> = [];
    const np = (slug: string) => ({
        station: 'Enzonic Radio', serverTime: clock,
        now: { type: 'song', slug, title: 'Song <b>' + slug, artist: { name: 'Artist\u0007X', channelUrl: 'https://www.youtube.com/@artist' }, durationMs: 180000, positionMs: 30000, endsAt: clock + 150000,
            streamUrl: 'https://radio.enzonic.com/audio/' + slug + '.m4a', permission: "Played with the artist's permission",
            sources: [{ type: 'audio/mp4', url: 'https://radio.enzonic.com/audio/' + slug + '.m4a?v=2' }] }
    });
    type FakeEl = { src: string; paused: boolean; readyState: number; t0: number; frozen: number; readonly currentTime: number; crossOrigin: string; preload: string; plays: number; ls: Record<string, () => void>; pause(): void; load(): void; removeAttribute(k: string): void; addEventListener(k: string, fn: () => void): void; canPlayType(): string; play(): unknown };
    const els: FakeEl[] = [];
    const ctxA: { state: string; destination: object; createAnalyser(): object; createGain(): object; createMediaElementSource(): object } = {
        state: 'running', destination: {},
        createAnalyser() {
            return {
                fftSize: 0, smoothingTimeConstant: 0, minDecibels: 0, maxDecibels: 0, frequencyBinCount: 128, context: ctxA,
                connect() { }, getByteFrequencyData(a: Uint8Array) { for (let i = 0; i < a.length; i++) a[i] = i < 12 ? binLevel : binLevel ? 40 : 0; }
            };
        },
        createGain() { return { gain: { value: 1 }, connect() { } }; },
        createMediaElementSource() { sources++; return { connect() { }, disconnect() { } }; }
    };
    const graphMap = new Map<unknown, Record<string, unknown>>();
    const owner7 = { id: 7, nick: 'Mate', mass: 100, alive: true };
    const team: Array<{ id: number; nick: string; mass: number; alive: boolean }> = [owner7, { id: 9, nick: 'Nine', mass: 100, alive: true }];
    const app = {
        teamPlayers: team,
        checkPlayerID: (id: number) => { const i = team.findIndex((t) => t.id === id); return i >= 0 ? i : null; },
        _lmCanUseSpecialEffect: (id: string) => id === 'MusicFX',
        _lmEnsureAudioCtx: () => ctxA,
        /* as app-audio.js's: one source node per element, made once */
        _lmMediaSource(el: unknown) {
            let e = graphMap.get(el);
            if (!e) { e = { ctx: ctxA, src: ctxA.createMediaElementSource(), gain: null, stereo: null, hrtf: null, mode: '' }; graphMap.set(el, e); }
            return e;
        },
        sendAgileCommand(c: number, p: string) { if (c !== 17) return false; sent.push({ at: clock, payload: p }); return true; },
        _lmTeamUnits: [{ _lmTeamOwner: 7, _lmTeamSlot: 2, nick: 'MateTwo', mass: 100 }, { _lmTeamOwner: 9, _lmTeamSlot: 2, nick: 'Other', mass: 100 }] as Array<{ _lmTeamOwner: number; _lmTeamSlot: number; nick: string; mass: number }>
    };
    const relay = { mode: 'agile', roomRev: 1, agileGen: 1 };
    /* our own multibox players (lmMbUnits): none until the nick checks */
    const mbUnits: Array<{ nick: string }> = [];
    const ownCell = { x: 0, y: 0, size: 100 };
    const LMf = { play: true, playerCells: [ownCell], _connectSeq: 1, cells: [] as Array<Record<string, unknown>> };
    const settingsCbs: Array<(d: { key: string }) => void> = [];
    const S0 = { musicFx: false, musicFxStyle: 'spectrum', musicFxColor: 'pink', musicFxIntensity: 0.7, musicFxVolume: 0.5, musicFxMuted: false, musicFxShowOthers: true, volMaster: 1, reducedMotion: false };
    const g: Record<string, unknown> = {
        console, Promise: SP, Date: { now: () => clock }, performance: { now: () => clock },
        setTimeout: (fn: () => void, ms: number) => { tid++; timers.push({ id: tid, at: clock + ms, fn, every: 0 }); return tid; },
        clearTimeout: (id: number) => { const i = timers.findIndex((x) => x.id === id); if (i >= 0) timers.splice(i, 1); },
        setInterval: (fn: () => void, ms: number) => { tid++; timers.push({ id: tid, at: clock + ms, fn, every: ms }); return tid; },
        clearInterval: (id: number) => { const i = timers.findIndex((x) => x.id === id); if (i >= 0) timers.splice(i, 1); },
        fetch: (url: string) => {
            fetches++;
            if (url !== 'https://radio.enzonic.com/api/now-playing' || fetchMode === 'fail') return SP.reject(new Error('offline'));
            if (fetchMode === 'defer') { const d = SP.pending(); deferredFetches.push(d); return d; }
            const body = fetchMode === 'hostile' ? { serverTime: clock, now: { slug: 'x', streamUrl: 'https://evil.example/a.m4a', sources: [{ url: 'http://radio.enzonic.com/audio/a.m4a' }] } } : np(sameSlug || 'track' + fetches);
            return SP.resolve({ ok: true, json: () => SP.resolve(body) });
        },
        Audio: function () {
            audios++;
            const el: FakeEl = {
                src: '', paused: true, readyState: 0, t0: 0, frozen: -1, crossOrigin: '', preload: '', plays: 0, ls: {},
                get currentTime() { return el.frozen >= 0 ? el.frozen : el.paused ? 0 : (clock - el.t0) / 1000; },
                pause() { el.paused = true; }, load() { }, removeAttribute(k: string) { if (k === 'src') el.src = ''; },
                addEventListener(k: string, fn: () => void) { el.ls[k] = fn; }, canPlayType: () => 'probably',
                play() {
                    el.plays++;
                    if (playMode === 'blocked') return SP.reject({ name: 'NotAllowedError' });
                    if (playMode === 'pend') return SP.pending();
                    el.paused = false; el.readyState = 4; el.t0 = clock; return SP.resolve();
                }
            };
            els.push(el);
            return el;
        },
        /* the page's visibility listener is counted (MFX-R10); the panel is not mounted */
        document: {
            hidden: false, head: { appendChild() { } }, getElementById: () => null,
            createElement: () => ({ canPlayType: () => 'probably' }),
            addEventListener: (k: string, fn?: () => void) => { if (k === 'visibilitychange') { visListeners++; if (fn) visFn = fn; } },
            removeEventListener: (k: string) => { if (k === 'visibilitychange') visListeners--; }
        },
        ogarcopythelb: { nick: 'Me', color: '#123456' },
        toastr: { info: (m: string) => { infos.push(m); }, warning: () => { } },
        LM: { utils: { escapeHtml: (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') } },
        lmT: (k: string) => k,
        lmSessionType: () => curSess,
        defaultmapsettings: Object.assign({}, S0),
        application: app, legendmod: LMf, ogarioWS: { getRelayState: () => relay },
        lmMbUnits: (out: unknown[]) => { out.length = 0; for (const u of mbUnits) out.push(u); return out; },
        LMEvents: { on: (n: string, fn: (d: { key: string }) => void) => { if (n === 'settingsChange') settingsCbs.push(fn); } }
    };
    /* the real settings model (#253 Workstream D): the module reads its choices, ranges and defaults there */
    g['lmSetting'] = testHelpers.realSettingModel().lmSetting;
    g['window'] = g;
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/musicfx.js'), 'utf8'), vm.createContext(g), { filename: 'musicfx.js' });
    type MfxApi = {
        active: boolean; draw(dr: unknown): void; receive(o: unknown, p: string, pid: number, gen: number, seq: number): boolean; start(): boolean; stop(): void; state(): string;
        stats(): { ownPoints: number; remotePoints: number; remotes: number; decoders: number; drawMs: { n: number }; drawStopped?: boolean };
        _pure: { encode(m: number, s: string, c: string, i: number, q: number, f: Uint8Array): string | null; decode(p: unknown): { stop: boolean; mask: number; style: string; color: string; frames: number[] } | null; trackOf(j: unknown): { url: string; channel: string; artist: string } | null; fadeOf(a: number): number; pointsOf(s: string, d: number): number };
        _test: { remote(pid: number): { lv: number[]; fade: number; nicks: string[]; style: string; color: string } | null; interp(pid: number, now: number): void; tick(): void; pool(): number; timers(): { tick: boolean; sampler: boolean; retry: boolean; next: boolean; listening: boolean } };
    };
    const M = g['LMMusicFx'] as MfxApi;
    const S = g['defaultmapsettings'] as Record<string, unknown>;
    const run = (ms: number): void => {
        const until = clock + ms;
        for (let guard = 0; guard < 2000; guard++) {
            timers.sort((a, b) => a.at - b.at);
            const nx = timers[0];
            if (!nx || nx.at > until) break;
            clock = Math.max(clock, nx.at);
            if (nx.every) nx.at += nx.every; else timers.shift();
            nx.fn();
        }
        clock = Math.max(clock, until);
    };
    const idle = (): boolean => timers.length === 0 && !M.active;
    check('mfx: loaded: no element, request, timer or source node, nothing active (zero idle work)', !!M && idle() && audios === 0 && fetches === 0 && sources === 0 && M.state() === 'off');
    check('mfx: no start while Music FX is off (a stored or imported value never starts it; the switch\'s click does)', M.start() === false && fetches === 0 && audios === 0);

    /* pure parts: the packet and the station's answer */
    const P = M._pure, fr = new Uint8Array(18);
    for (let i = 0; i < 9; i++) fr[i] = 15;
    const pk = P.encode(3, 'spectrum', 'ff4fd8', 0.7, 5, fr)!;
    const dk = P.decode(pk);
    check('mfx: a packet is 30 ASCII characters and decodes back (mask, style, colour, levels)', pk.length === 30 && /^[\x21-\x7e]+$/.test(pk) && !!dk && dk.mask === 3 && dk.style === 'spectrum' && dk.color === '#ff4fd8' && dk.frames[0] === 15 && dk.frames[9] === 0, pk);
    const badFr = new Uint8Array(18); badFr[0] = 16;
    check('mfx: out-of-range packets are refused both ways (mask 0 / 64, a level 16, a long or changed payload)', P.encode(0, 'spectrum', 'ff4fd8', 0.7, 0, fr) === null && P.encode(64, 'spectrum', 'ff4fd8', 0.7, 0, fr) === null &&
        P.encode(1, 'spectrum', 'ff4fd8', 0.7, 0, badFr) === null && P.decode(pk + '0') === null && P.decode('1' + '00' + pk.slice(3)) === null && P.decode(pk.toUpperCase()) === null &&
        P.decode(pk.replace('S', 'Q')) === null && P.decode(12) === null && !!P.decode('100') && P.decode('100')!.stop === true);
    const hostileT = P.trackOf({ now: { slug: 'x', streamUrl: 'https://evil.example/a.m4a', sources: [{ url: 'https://radio.enzonic.com.evil.example/audio/a.m4a' }, { url: 'http://radio.enzonic.com/audio/a.m4a' }] } });
    const jsLink = P.trackOf({ now: { slug: 'x', streamUrl: 'https://radio.enzonic.com/audio/x.m4a', artist: { name: 'A', channelUrl: 'javascript:alert(1)' } } });
    check('mfx: only an address under https://radio.enzonic.com/audio/ plays; an artist link that is not https is dropped', hostileT === null && !!jsLink && jsLink.url === 'https://radio.enzonic.com/audio/x.m4a' && jsLink.channel === '');
    check('mfx: the fade (1 up to 1 s after the last packet, 0 at 1.6 s) and the detail budget per cell', P.fadeOf(900) === 1 && Math.abs(P.fadeOf(1300) - 0.5) < 1e-9 && P.fadeOf(1700) === 0 && P.pointsOf('spectrum', 0) === 0 && P.pointsOf('spectrum', 3) === 128 && P.pointsOf('pulse', 3) === 2);

    /* a start: one request, one element, one source node, the credit shown */
    S['musicFx'] = true;
    const started = M.start();
    const el0 = els[0];
    check('mfx: a start asks the station once, plays its track from the station\'s position on one element with one source node', started && M.state() === 'playing' && fetches === 1 && audios === 1 && sources === 1 &&
        !!el0 && /^https:\/\/radio\.enzonic\.com\/audio\/track1\.m4a\?v=2#t=30\.00$/.test(el0.src) && el0.crossOrigin === 'anonymous' && M.active, J({ st: M.state(), fetches, audios, sources, src: el0 && el0.src, active: M.active }));
    check('mfx: the credit names the track, the artist (control characters dropped) with the channel link and the station, escaped', infos.length === 1 && infos[0]!.indexOf('Song &lt;b&gt;track1') >= 0 &&
        infos[0]!.indexOf('href="https://www.youtube.com/@artist"') >= 0 && infos[0]!.indexOf('ArtistX') >= 0 && infos[0]!.indexOf('radio.enzonic.com') >= 0 && infos[0]!.indexOf('<b>track1') < 0, infos[0]);
    /* sampling: 2 s of a playing radio, the main player alive */
    sent.length = 0;
    run(2000);
    const gaps = sent.slice(1).map((s, i) => s.at - sent[i]!.at);
    const d0 = sent.length ? P.decode(sent[0]!.payload) : null;
    check('mfx: 2 s of radio send 8 packets (4 a second, 250 ms apart, none closer than 200 ms), mask P1, the chosen look', sent.length === 8 && gaps.every((x) => x >= 200) && !!d0 && d0.mask === 1 && d0.style === 'spectrum' && d0.color === '#ff4fd8' && d0.frames[0]! > 0, J({ n: sent.length, gaps }));
    /* the main player dies: one stop, then nothing; alive again: samples again */
    LMf.play = false;
    sent.length = 0;
    run(1000);
    const stops = sent.filter((s) => s.payload === '100').length;
    LMf.play = true;
    run(500);
    check('mfx: no player alive sends one stop and nothing more; alive again it samples again', stops === 1 && sent.length >= 2 && sent[sent.length - 1]!.payload !== '100', J(sent.map((s) => s.payload.slice(0, 4))));
    /* Practice: the effect may show, nothing is sent */
    curSess = 'practice';
    sent.length = 0;
    run(1000);
    curSess = 'live';
    check('mfx: Practice sends no packet', sent.length === 0);

    /* drawing: own cell from pooled points, nothing grows once warm, bounded by the budget */
    const batches: number[] = [];
    const dr = { scale: 1, canvasWidth: 1000, canvasHeight: 800, camX: 0, camY: 0, _lmPixi: { rings: {} }, _lmPixiActive: () => true,
        drawPixiRingsBatch(list: Array<Record<string, number> | null>) { let n = 0; for (const p of list) { if (!p) break; if (!(p['lmW']! > 0) || !(p['lmA']! >= 0 && p['lmA']! <= 1)) return; n++; } batches.push(n); } };
    for (let i = 0; i < 5; i++) { clock += 16; M.draw(dr); }
    const pool1 = M._test.pool();
    for (let i = 0; i < 30; i++) { clock += 16; M.draw(dr); }
    check('mfx: own cell drawn from pooled ring points (width and alpha in range); the pool does not grow once warm', batches.length === 35 && batches.every((n) => n > 0 && n <= 72) && M._test.pool() === pool1 && M.stats().ownPoints > 0, J({ b: batches.slice(0, 4), pool1, pool: M._test.pool() }));
    const many: Array<{ x: number; y: number; size: number }> = [];
    for (let i = 0; i < 300; i++) many.push({ x: (i % 20) * 40 - 400, y: Math.floor(i / 20) * 40 - 300, size: 400 });
    LMf.playerCells = many;
    batches.length = 0;
    M.draw(dr);
    const gpuMax = batches[0] || 0;
    dr._lmPixiActive = () => false;
    batches.length = 0;
    M.draw(dr);
    const canvasMax = batches[0] || 0;
    dr._lmPixiActive = () => true;
    LMf.playerCells = [ownCell];
    check('mfx: 300 big cells stay within the frame budget (2400 points on PixiJS, 600 on the canvas fallback)', gpuMax > 600 && gpuMax <= 2400 && canvasMax > 0 && canvasMax <= 600 && M._test.pool() <= 2400, J({ gpuMax, canvasMax }));
    curSess = 'replay';
    batches.length = 0;
    M.draw(dr);
    curSess = 'live';
    check('mfx: a replay draws none of it', batches.length === 0);
    /* #243 MFX-R12: 3 failed frames in a row stop the drawing on that renderer only (reported); a restored or switched
     * renderer draws again, without a retry on every frame of the broken one */
    const okBatch = dr.drawPixiRingsBatch;
    let throws = 0;
    dr.drawPixiRingsBatch = () => { throws++; throw new Error('context lost'); };
    const warnOrig = console.warn;
    console.warn = () => { };
    for (let i = 0; i < 5; i++) { clock += 16; M.draw(dr); }
    console.warn = warnOrig;
    const stoppedAt3 = throws === 3 && M.stats().drawStopped === true;
    dr.drawPixiRingsBatch = okBatch;
    batches.length = 0;
    clock += 16;
    M.draw(dr);
    const staysStopped = batches.length === 0;
    dr._lmPixi = { rings: {} };
    clock += 16;
    M.draw(dr);
    check('mfx: 3 failed frames stop its drawing on that renderer (reported); a restored renderer draws it again (MFX-R12)',
        stoppedAt3 && staysStopped && batches.length === 1 && M.stats().drawStopped === false, J({ throws, staysStopped, b: batches.length }));

    /* stop, start again: still one element, one source node; the radio's state all gone */
    M.stop();
    const afterStop = M._test.timers();
    check('mfx: stop pauses and empties the element, ends sampler, retry and track timers', M.state() === 'off' && el0!.paused && el0!.src === '' && !afterStop.sampler && !afterStop.retry && !afterStop.next && timers.length === 0, J(afterStop));
    M.start();
    check('mfx: a new start reuses the element and its source node (one decoder for the station)', M.state() === 'playing' && audios === 1 && sources === 1 && M.stats().decoders === 1);
    /* the analyser stays silent while the element plays: the station's sound can no longer be read */
    binLevel = 0;
    run(7000);
    binLevel = 200;
    /* #243 MFX-R10: every terminal end (no analysis, an error, a refused play, stop) also removes the visibility listener */
    const noListener = (): boolean => !M._test.timers().listening && visListeners === 0;
    check('mfx: 6 s of silence from a playing element in a running context stop the radio and say so (no visibility listener left)', M.state() === 'nocors' && el0!.paused && !M._test.timers().sampler && timers.length === 0 && noListener(), J({ st: M.state(), visListeners }));
    /* a refused autoplay waits for Play, no retry */
    playMode = 'blocked';
    M.start();
    playMode = 'ok';
    check('mfx: a refused play waits for Play (no retry timer, no samples, no visibility listener)', M.state() === 'blocked' && !M._test.timers().retry && !M._test.timers().sampler && noListener(), J({ visListeners }));
    /* a failing station: retries with growing gaps, then gives up with nothing left running */
    fetchMode = 'fail';
    const f0 = fetches;
    M.start();
    const retrying = M.state() === 'retry' && M._test.timers().retry;
    run(200000);
    check('mfx: a failing station retries 6 times (2 s .. 60 s apart), then stops with no timer or visibility listener left', retrying && fetches - f0 === 7 && M.state() === 'error' && timers.length === 0 && noListener(), J({ n: fetches - f0, st: M.state(), visListeners }));
    fetchMode = 'hostile';
    M.start();
    run(200000);
    check('mfx: a station answer without a playable address never plays (retries end in error)', M.state() === 'error' && els[0]!.paused && timers.length === 0 && noListener());
    fetchMode = 'ok';
    M.stop();
    const lsSeen: number[] = [];
    for (let i = 0; i < 3; i++) { M.start(); lsSeen.push(visListeners); M.stop(); lsSeen.push(visListeners); }
    check('mfx: repeated start / stop keep one visibility listener while it plays and none after (MFX-R10)', J(lsSeen) === J([1, 0, 1, 0, 1, 0]) && noListener(), J(lsSeen));

    /* #243 MFX-R11: the track's steps with promises the test settles itself, in the order a slow network gives */
    const elR = els[0]!;
    M.start();
    const playsA = elR.plays, fxA = fetches;
    fetchMode = 'defer';
    elR.ls['ended']!();
    const askedNext = fetches === fxA + 1 && deferredFetches.length === 1;
    elR.ls['error']!();
    const failedMeanwhile = M.state() === 'retry';
    SP.settle(deferredFetches.shift()!, 'ok', { ok: true, json: () => SP.resolve(np('late')) });
    const lateIgnored = M.state() === 'retry' && elR.plays === playsA;
    fetchMode = 'ok';
    run(2100);
    check('mfx: a track request that answers after the playing track failed changes nothing; the retry asks once and plays (MFX-R11)',
        askedNext && failedMeanwhile && lateIgnored && M.state() === 'playing' && fetches === fxA + 2 && elR.plays === playsA + 1, J({ askedNext, failedMeanwhile, lateIgnored, st: M.state(), n: fetches - fxA }));
    /* a track whose media never starts counts as a failure; the old play's late refusal (its source replaced) changes nothing */
    M.stop();
    const pendPlays: SyncP[] = [];
    const realPlay = elR.play;
    elR.play = () => { if (playMode !== 'pend') return realPlay(); elR.plays++; const d = SP.pending(); pendPlays.push(d); return d; };
    playMode = 'pend';
    M.start();
    const loadingNow = M.state() === 'loading';
    run(14900);
    const stillLoading = M.state() === 'loading';
    run(200);
    const loadFailed = M.state() === 'retry';
    playMode = 'ok';
    run(2100);
    const playingAgain = M.state() === 'playing';
    SP.settle(pendPlays[0]!, 'err', { name: 'AbortError' });
    check('mfx: a track that does not start in 15 s is retried; the replaced play\'s late refusal changes nothing (MFX-R11)',
        loadingNow && stillLoading && loadFailed && playingAgain && M.state() === 'playing' && !M._test.timers().retry, J({ loadingNow, stillLoading, loadFailed, playingAgain, st: M.state() }));
    elR.play = realPlay;
    /* playback that stops moving for 20 s is a failure of the track, not silence */
    elR.frozen = elR.currentTime;
    run(19000);
    const notYet = M.state() === 'playing';
    run(1500);
    const stallFailed = M.state() === 'retry';
    elR.frozen = -1;
    for (let k = 0; k < 700 && M.state() === 'retry'; k++) run(100);
    check('mfx: playback stalled for 20 s is retried, then plays on (MFX-R11)', notYet && stallFailed && M.state() === 'playing', J({ notYet, stallFailed, st: M.state() }));
    /* playback that breaks right after every start ends after the 6 retries (the count is not reset by a start alone) */
    M.stop();
    M.start();
    let errorsFired = 0;
    for (let i = 0; i < 12 && M.state() === 'playing'; i++) {
        elR.ls['error']!();
        errorsFired++;
        /* until the retry plays again (at most 100 ms of playback each time) */
        for (let k = 0; k < 700 && M.state() !== 'playing' && M.state() !== 'error'; k++) run(100);
    }
    check('mfx: playback that fails right after each start stops after 6 retries, nothing left running (MFX-R11)', M.state() === 'error' && errorsFired === 7 && timers.length === 0 && noListener(), J({ st: M.state(), errorsFired, timers: timers.length }));
    /* #243 MFX-R13 (review 7701325343): a play() given up (its 15 s deadline, a media error, a stop) that settles
     * while the retry waits changes nothing: no sampling, no credit, no blocked state, one retry timer; the failed
     * media is paused and its source let go while it waits (a stalled stream that resumes is not heard); error
     * events then (the teardown, repeats) start no retry of their own; a hidden / shown tab starts no sampling; a
     * stop ends it all; the retry then plays once */
    {
        const pend13: SyncP[] = [];
        elR.play = () => { if (playMode !== 'pend') return realPlay(); elR.plays++; const d = SP.pending(); pend13.push(d); return d; };
        const T13 = () => M._test.timers();
        const last13 = (): SyncP => pend13[pend13.length - 1]!;
        const waiting = (): boolean => M.state() === 'retry' && T13().retry && !T13().sampler && timers.length === 1 && T13().listening;
        const res: Record<string, boolean> = {};
        /* playing: its sampler and its drawing tick, one of each */
        const playing13 = (): boolean => M.state() === 'playing' && T13().sampler && T13().tick && !T13().retry && timers.length === 2;
        /* A: the 15 s deadline, then the old play() resolves before the retry */
        M.stop(); playMode = 'pend'; M.start(); run(15100);
        res['aRetry'] = waiting() && elR.src === '';
        const infosA = infos.length;
        SP.settle(last13(), 'ok', undefined);
        res['aKept'] = waiting() && infos.length === infosA;
        playMode = 'ok'; run(2100);

        res['aPlays'] = playing13() && infos.length === infosA + 1;
        /* B: the deadline, then the old play() is refused (NotAllowedError) before the retry: no blocked state */
        M.stop(); playMode = 'pend'; M.start(); run(15100);
        SP.settle(last13(), 'err', { name: 'NotAllowedError' });
        res['bKept'] = waiting();
        playMode = 'ok'; run(2100);
        res['bPlays'] = playing13();
        /* C: a media error while the play() waits, then it resolves; D: errors while the retry waits (the
         * teardown's, repeats) add no retry: the first retry still comes after its first gap and asks once */
        M.stop(); playMode = 'pend'; M.start();
        const cWait = M.state() === 'loading';
        elR.ls['error']!();
        res['cRetry'] = cWait && waiting() && elR.src === '';
        SP.settle(last13(), 'ok', undefined);
        res['cKept'] = waiting();
        const fxD = fetches;
        for (let i = 0; i < 3; i++) elR.ls['error']!();
        res['dKept'] = waiting();
        playMode = 'ok'; run(2100);
        res['dPlays'] = playing13() && fetches === fxD + 1;
        /* E: playback stalled for 20 s: while the retry waits the element is paused with no source (a resumed
         * stream is not heard), no sampling; then it plays once */
        elR.frozen = elR.currentTime;
        run(20500);
        res['eRetry'] = waiting() && elR.paused && elR.src === '';
        elR.frozen = -1;
        for (let k = 0; k < 700 && M.state() === 'retry'; k++) run(100);
        res['ePlays'] = playing13() && !elR.paused;
        /* F: a hidden and shown tab while the retry waits starts no sampling; the old play() settles after: nothing */
        M.stop(); playMode = 'pend'; M.start(); run(15100);
        const doc = g['document'] as { hidden: boolean };
        /* (the listener is set from inside the module: read through a cast, not the narrowed local) */
        const vis = (): (() => void) | null => visFn as (() => void) | null;
        doc.hidden = true; vis()?.();
        doc.hidden = false; vis()?.();
        res['fVis'] = !!vis() && waiting();
        SP.settle(last13(), 'ok', undefined);
        res['fKept'] = waiting();
        /* G: a stop while the retry waits, then the old play() settles: nothing runs, no listener */
        playMode = 'pend'; run(2100);
        const gOld = last13();
        M.stop();
        SP.settle(gOld, 'ok', undefined);
        res['gStop'] = M.state() === 'off' && timers.length === 0 && noListener() && !T13().sampler;
        elR.play = realPlay;
        playMode = 'ok';
        check('mfx: a play() given up (15 s deadline, media error) that settles while the retry waits starts no sampling, credit or blocked state; one retry timer, the failed media paused and released, repeated errors and a hidden / shown tab add nothing, a stop ends it, the retry plays once (MFX-R13)',
            Object.keys(res).length === 14 && Object.values(res).every(Boolean), J(res));
    }
    /* #243 review 7707589970: MFX-R14 mute and volume reach the radio's gain at once, a hidden tab (no sampler) too;
     * MFX-R15 the first track that starts after a retry of the same track shows its credit once; MFX-R16 a refused
     * autoplay lets the media go, a late media error then starts nothing and Play recovers on the same graph */
    {
        const T14 = () => M._test.timers();
        const doc = g['document'] as { hidden: boolean };
        const vis = (): (() => void) | null => visFn as (() => void) | null;
        const gainOf = (): number => (graphMap.get(elR)!['gain'] as { gain: { value: number } }).gain.value;
        const change = (k: string, v: unknown): void => { S[k] = v; for (const fn of settingsCbs) fn({ key: k }); };
        const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;
        const r14: Record<string, boolean> = {};
        M.start();
        r14['start'] = M.state() === 'playing' && near(gainOf(), 0.5);
        doc.hidden = true; vis()?.();
        r14['hidden'] = !T14().sampler;
        change('musicFxMuted', true); r14['muteHidden'] = gainOf() === 0 && M.state() === 'playing';
        change('musicFxMuted', false); r14['unmuteHidden'] = near(gainOf(), 0.5);
        change('volMaster', 0); r14['masterHidden'] = gainOf() === 0;
        change('volMaster', 1); change('musicFxVolume', 0.2); r14['volumeHidden'] = near(gainOf(), 0.2) && !T14().sampler;
        doc.hidden = false; vis()?.();
        change('musicFxMuted', true); r14['muteShown'] = gainOf() === 0;
        change('musicFxMuted', false); change('musicFxVolume', 0.5); r14['shown'] = near(gainOf(), 0.5) && T14().sampler;
        M.stop();
        check('mfx: mute, unmute, master and radio volume change the radio\'s gain at once, with the tab hidden (no sampler) and shown (MFX-R14)',
            Object.keys(r14).length === 8 && Object.values(r14).every(Boolean), J(r14));
        const pend15: SyncP[] = [];
        elR.play = () => { if (playMode !== 'pend') return realPlay(); elR.plays++; const d = SP.pending(); pend15.push(d); return d; };
        const last15 = (): SyncP => pend15[pend15.length - 1]!;
        const r15: Record<string, boolean> = {};
        sameSlug = 'same';
        /* the 15 s deadline, the old play() resolves while the retry waits, the retry of the same track starts */
        const i15 = infos.length;
        playMode = 'pend'; M.start(); run(15100);
        r15['retry'] = M.state() === 'retry' && infos.length === i15;
        SP.settle(last15(), 'ok', undefined);
        playMode = 'ok'; run(2100);
        const note = infos[infos.length - 1] || '';
        r15['credit'] = M.state() === 'playing' && infos.length === i15 + 1 && note.indexOf('Song &lt;b&gt;same') >= 0 && note.indexOf('ArtistX') >= 0;
        /* a failure and retry of the track already shown: no second notice */
        elR.ls['error']!();
        for (let k = 0; k < 700 && M.state() !== 'playing'; k++) run(100);
        r15['noRepeat'] = M.state() === 'playing' && infos.length === i15 + 1;
        /* a media error while the first play() waits, the old play() is refused after: the retry shows it once */
        M.stop();
        const i15b = infos.length;
        playMode = 'pend'; M.start();
        elR.ls['error']!();
        SP.settle(last15(), 'err', { name: 'NotAllowedError' });
        playMode = 'ok'; run(2100);
        r15['errorRetry'] = M.state() === 'playing' && infos.length === i15b + 1;
        M.stop();
        check('mfx: the first start of a track after a retry of the same track shows its credit (artist) once; a later retry of it shows none (MFX-R15)',
            Object.keys(r15).length === 4 && Object.values(r15).every(Boolean), J(r15));
        const r16: Record<string, boolean> = {};
        const i16 = infos.length, fx16 = fetches;
        playMode = 'blocked'; M.start();
        r16['blocked'] = M.state() === 'blocked' && elR.paused && elR.src === '' && timers.length === 0 && noListener();
        elR.ls['error']!();
        r16['lateError'] = M.state() === 'blocked' && timers.length === 0 && fetches === fx16 + 1 && elR.src === '';
        playMode = 'ok'; M.start();
        r16['play'] = M.state() === 'playing' && fetches === fx16 + 2 && elR.src.indexOf('/audio/same.m4a') >= 0 && audios === 1 && sources === 1 && infos.length === i16 + 1;
        M.stop();
        sameSlug = '';
        elR.play = realPlay;
        check('mfx: a refused autoplay releases the media (no source while it waits for Play), a late media error starts nothing, Play plays on the same element and source node with its credit (MFX-R16)',
            Object.keys(r16).length === 3 && Object.values(r16).every(Boolean), J({ r16, src: elR.src }));
    }
    /* #243 review 7711092665 / 7710308678: MFX-R17 the stall check runs in a hidden tab too (the maintenance tick, no
     * analyser read, no packet); MFX-R18 the retry count starts again only after 30 s of media that really played,
     * not after the time since the start that a stall or a pause fills */
    {
        const T17 = () => M._test.timers();
        const doc = g['document'] as { hidden: boolean };
        const vis = (): (() => void) | null => visFn as (() => void) | null;
        const st17 = (): { reads: number; sent: number } => M.stats() as unknown as { reads: number; sent: number };
        const untilPlaying = (): void => { for (let k = 0; k < 900 && M.state() !== 'playing' && M.state() !== 'error'; k++) run(100); };
        const freeze = (): void => { elR.frozen = elR.currentTime; };
        /* the media goes on from where it stopped (a real element does not jump on) */
        const thaw = (): void => { if (elR.frozen >= 0) { elR.t0 = clock - elR.frozen * 1000; elR.frozen = -1; } };
        const r17: Record<string, boolean> = {};
        /* A: hidden, the media moving for 45 s: no retry, no sampler, no analyser read, no packet */
        M.start();
        run(1000);
        doc.hidden = true; vis()?.();
        const s0 = st17();
        run(45000);
        const s1 = st17();
        r17['hiddenMoving'] = M.state() === 'playing' && !T17().sampler && T17().tick && s1.reads === s0.reads && s1.sent === s0.sent;
        /* B: hidden, the media stuck for 20 s: the bounded retry, the media let go, still no sampler */
        freeze();
        run(19000);
        r17['hiddenNotYet'] = M.state() === 'playing';
        run(1500);
        r17['hiddenStall'] = M.state() === 'retry' && elR.src === '' && elR.paused && !T17().sampler && T17().retry;
        /* C: the retry plays on in the background (no sampler), then the tab shows: sampling again */
        elR.frozen = -1;
        untilPlaying();
        r17['hiddenRecovers'] = M.state() === 'playing' && !T17().sampler && T17().tick && st17().reads === s0.reads;
        doc.hidden = false; vis()?.();
        run(500);
        r17['shown'] = M.state() === 'playing' && T17().sampler && st17().reads > s0.reads;
        /* D: hidden, a track rollover whose play() waits (the media stuck meanwhile): no stall failure, only its own
         * 15 s deadline; a stop during the retry then ends everything */
        doc.hidden = true; vis()?.();
        const pend17: SyncP[] = [];
        elR.play = () => { if (playMode !== 'pend') return realPlay(); elR.plays++; const d = SP.pending(); pend17.push(d); return d; };
        playMode = 'pend';
        freeze();
        elR.ls['ended']!();
        run(14500);
        r17['pendNoStall'] = M.state() === 'playing' && pend17.length === 1;
        run(1000);
        r17['pendDeadline'] = M.state() === 'retry';
        M.stop();
        r17['stopInRetry'] = M.state() === 'off' && timers.length === 0 && noListener();
        elR.frozen = -1;
        playMode = 'ok';
        elR.play = realPlay;
        doc.hidden = false;
        check('mfx: a hidden tab still checks the radio\'s progress with no sampling: moving media plays on, a 20 s stall retries and lets the media go, the retry recovers in the background, the shown tab samples again; a waiting play() keeps its own deadline, a stop during the retry ends all (MFX-R17)',
            Object.keys(r17).length === 8 && Object.values(r17).every(Boolean), J(r17));
        /* MFX-R18: 15 s of playback then a 20 s stall, again and again: each is a failure of the 6 retries
         * (35 s since the start is not 30 s of playback), then the radio stops with nothing left running */
        const r18: Record<string, boolean> = {};
        M.start();
        let stalls = 0;
        for (let i = 0; i < 10 && M.state() === 'playing'; i++) {
            run(15000);
            freeze();
            run(20250);
            stalls++;
            elR.frozen = -1;
            untilPlaying();
        }
        r18['bounded'] = stalls === 7 && M.state() === 'error' && timers.length === 0 && noListener();
        /* a pause of 40 s (hidden) between short playback counts no playback either */
        M.start();
        elR.ls['error']!(); untilPlaying();
        elR.ls['error']!(); untilPlaying();
        doc.hidden = true; vis()?.();
        run(5000);
        freeze(); elR.paused = true;
        run(40000);
        elR.paused = false; thaw();
        run(5000);
        freeze();
        run(20250);
        /* the third failure: its gap is 15 s (not the 2 s of a fresh count) */
        run(2100);
        r18['pauseNoCredit'] = M.state() === 'retry';
        thaw();
        untilPlaying();
        doc.hidden = false; vis()?.();
        /* a positive control: 31 s that really played (here across a hidden and shown tab) starts the count again */
        elR.ls['error']!(); untilPlaying();
        run(10000);
        doc.hidden = true; vis()?.();
        run(11000);
        doc.hidden = false; vis()?.();
        run(10000);
        freeze();
        run(20250);
        r18['stableStall'] = M.state() === 'retry';
        elR.frozen = -1;
        run(2100);
        r18['stableResets'] = M.state() === 'playing';
        M.stop();
        r18['stopped'] = timers.length === 0 && noListener();
        check('mfx: the retry count starts again only after 30 s of media that really played: 15 s playing + a 20 s stall, repeated, ends after 6 retries; a 40 s pause is no playback; 31 s of playback (hidden part included) is (MFX-R18)',
            Object.keys(r18).length === 5 && Object.values(r18).every(Boolean), J({ r18, stalls, st: M.state() }));
        /* #243 review 7720648089 MFX-R19: a replay draws nothing (not active) but the radio plays on there, so its
         * playback is still watched (the tick, with the sampler off in a hidden tab), with no analyser read and no
         * packet; the return to a live game, hidden or shown, makes the own effect active and drawn again */
        const r19: Record<string, boolean> = {};
        const drawn = (): boolean => { batches.length = 0; clock += 16; M.draw(dr); return batches.length === 1 && batches[0]! > 0; };
        M.start();
        run(1000);
        r19['live'] = M.active && T17().tick && T17().sampler;
        /* live -> replay (shown): nothing active or drawn, the tick stays, the sampler reads nothing and sends nothing */
        curSess = 'replay';
        const q0 = st17();
        run(1000);
        const q1 = st17();
        r19['replayShown'] = M.state() === 'playing' && !M.active && T17().tick && q1.reads === q0.reads && q1.sent === q0.sent && !drawn();
        /* replay -> hidden: healthy media plays on for 45 s; frozen media is a stall: the bounded retry, which recovers */
        doc.hidden = true; vis()?.();
        run(45000);
        r19['replayHiddenHealthy'] = M.state() === 'playing' && !M.active && T17().tick && !T17().sampler && st17().reads === q0.reads;
        freeze();
        run(20500);
        r19['replayHiddenStall'] = M.state() === 'retry' && elR.src === '';
        elR.frozen = -1;
        untilPlaying();
        r19['replayHiddenRecovers'] = M.state() === 'playing' && !M.active && T17().tick && st17().reads === q0.reads && st17().sent === q0.sent;
        /* hidden exit to live: active again from the tick (no teammate packet, no restart); shown: sampled and drawn */
        curSess = 'live';
        run(300);
        r19['liveHidden'] = M.active && T17().tick && !T17().sampler;
        doc.hidden = false; vis()?.();
        run(500);
        r19['liveShown'] = M.active && T17().sampler && st17().reads > q0.reads && drawn();
        /* shown exit: replay and back with the tab shown */
        curSess = 'replay';
        run(500);
        const rd = st17().reads;
        r19['replayAgain'] = !M.active && !drawn();
        curSess = 'live';
        run(300);
        r19['shownExit'] = M.active && drawn() && st17().reads > rd;
        /* a stop during a hidden replay ends everything */
        curSess = 'replay';
        doc.hidden = true; vis()?.();
        run(500);
        M.stop();
        r19['stopInReplay'] = M.state() === 'off' && !M.active && timers.length === 0 && noListener();
        curSess = 'live';
        doc.hidden = false;
        check('mfx: a replay draws and samples none of it but still watches the playing radio (a hidden stall retries, healthy media plays on); back in a live game, hidden or shown, the own effect is active and drawn again; a stop in a replay ends all (MFX-R19)',
            Object.keys(r19).length === 10 && Object.values(r19).every(Boolean), J({ r19, st: M.state() }));
        /* #243 review 7730756430 MFX-R20: "no analysis" (silence for 6 s) only from reads with no gap: a silent read,
         * then time nobody read (a hidden tab, a replay) or a suspended context, then one more silent read is no
         * evidence; a short quiet part is not either; 7 s of silence read all along still ends it (control) */
        const r20: Record<string, boolean> = {};
        const quiet = (): void => { binLevel = 0; run(200); };
        M.start();
        run(1000);
        quiet();
        doc.hidden = true; vis()?.();
        binLevel = 200; run(10000); binLevel = 0;
        doc.hidden = false; vis()?.();
        run(400);
        r20['hiddenGap'] = M.state() === 'playing';
        binLevel = 200; run(500);
        quiet();
        curSess = 'replay'; run(10000);
        curSess = 'live'; run(400);
        r20['replayGap'] = M.state() === 'playing';
        binLevel = 200; run(500);
        quiet();
        ctxA.state = 'suspended'; run(10000);
        ctxA.state = 'running'; run(400);
        r20['suspendedGap'] = M.state() === 'playing';
        binLevel = 200; run(500);
        binLevel = 0; run(3000); binLevel = 200; run(500);
        binLevel = 0; run(3000); binLevel = 200; run(500);
        r20['shortQuiet'] = M.state() === 'playing';
        binLevel = 0; run(7000); binLevel = 200;
        r20['sustained'] = M.state() === 'nocors' && timers.length === 0 && noListener();
        check('mfx: "no analysis" needs 6 s of silence read without a gap: a hidden tab, a replay or a suspended context between two silent reads, or short quiet parts, keep the radio playing; 7 s of silence read all along still stops it (MFX-R20)',
            Object.keys(r20).length === 5 && Object.values(r20).every(Boolean), J({ r20, st: M.state() }));
        /* MFX-R21: a station request that never answers fails at its 8 s deadline by itself (no AbortController, or
         * one whose abort is never answered); its late answer plays nothing; a stop with a request out leaves no timer */
        const r21: Record<string, boolean> = {};
        fetchMode = 'defer';
        deferredFetches.length = 0;
        M.start();
        run(7900);
        r21['waits'] = M.state() === 'loading';
        run(200);
        r21['deadline'] = M.state() === 'retry' && T17().retry;
        const playsLate = elR.plays;
        /* the next request still out, if any (the old code made no retry) */
        const nextFetch = (st: 'ok' | 'err', v: unknown): void => { const d = deferredFetches.shift(); if (d) SP.settle(d, st, v); };
        nextFetch('ok', { ok: true, json: () => SP.resolve(np('late')) });
        r21['lateIgnored'] = M.state() === 'retry' && elR.plays === playsLate;
        run(2100);
        nextFetch('ok', { ok: true, json: () => SP.resolve(np('ontime')) });
        r21['retryPlays'] = M.state() === 'playing';
        run(9000);
        r21['noLateDeadline'] = M.state() === 'playing';
        M.stop();
        M.start();
        M.stop();
        r21['stopOwnsDeadline'] = M.state() === 'off' && timers.length === 0;
        let aborts = 0;
        g['AbortController'] = function (this: { signal: object; abort(): void }) { this.signal = {}; this.abort = () => { aborts++; }; };
        deferredFetches.length = 0;
        M.start();
        run(8100);
        const retries = timers.filter((x) => !x.every).length;
        nextFetch('err', new Error('aborted'));
        r21['abortOnce'] = aborts >= 1 && M.state() === 'retry' && timers.filter((x) => !x.every).length === retries;
        M.stop();
        delete g['AbortController'];
        deferredFetches.length = 0;
        fetchMode = 'ok';
        r21['stopped'] = M.state() === 'off' && timers.length === 0 && noListener();
        check('mfx: a station request that never answers fails at its 8 s deadline with or without an AbortController, its late answer or error changes nothing, the retry plays, and a stop with a request out leaves no timer (MFX-R21)',
            Object.keys(r21).length === 8 && Object.values(r21).every(Boolean), J({ r21, st: M.state(), aborts }));
    }
    /* stop while the station request is out: its answer plays nothing */
    fetchMode = 'defer';
    M.start();
    const fxB = fetches, playsB = elR.plays;
    M.stop();
    SP.settle(deferredFetches.shift()!, 'ok', { ok: true, json: () => SP.resolve(np('afterstop')) });
    fetchMode = 'ok';
    check('mfx: a stop during the station request: its late answer plays nothing and starts nothing (MFX-R11)', M.state() === 'off' && elR.plays === playsB && fetches === fxB && timers.length === 0 && noListener());
    /* a full track rollover: the next track plays on from the station, its credit shown */
    M.start();
    const infosC = infos.length, fxC = fetches;
    elR.ls['ended']!();
    check('mfx: at the end of a track the next one is asked once and plays, with its credit (MFX-R11 rollover)', M.state() === 'playing' && fetches === fxC + 1 && infos.length === infosC + 1 &&
        elR.src.indexOf('track' + fetches + '.m4a') >= 0 && M._test.timers().sampler, J({ st: M.state(), src: elR.src }));
    M.stop();

    /* teammates: validated, interpolated, faded, capped, cleared */
    const f2 = new Uint8Array(18);
    for (let i = 0; i < 9; i++) f2[i] = 15;
    const pkt = P.encode(3, 'pulse', '2ee6ff', 1, 1, f2)!;
    S['musicFx'] = false;
    check('mfx: a teammate\'s packet is shown without the radio (Music FX off, no audio opened)', M.receive(owner7, pkt, 501, 1, 1) === true && audios === 1 && sources === 1 && M.active && M._test.timers().tick);
    const r0 = M._test.remote(501);
    check('mfx: the sender\'s effect goes on its player\'s and its masked multibox players\' cells (by nick), not another owner\'s', !!r0 && J(r0.nicks) === J(['Mate', 'MateTwo']) && r0.style === 'pulse' && r0.color === '#2ee6ff', J(r0));
    const t0 = clock;
    M._test.interp(501, t0 + 125);
    const lvA = M._test.remote(501)!.lv[0];
    M._test.interp(501, t0 + 250);
    const lvB = M._test.remote(501)!.lv[0];
    check('mfx: the two samples of a packet are shown one after the other (interpolated, 125 ms each)', lvA === 1 && lvB === 0, J({ lvA, lvB }));
    check('mfx: invalid, too fast, Practice and Replay packets are dropped', M.receive(owner7, pkt.slice(1), 502, 1, 1) === false && M.receive(owner7, pkt, 501, 1, 1) === false &&
        ((curSess = 'practice'), M.receive(owner7, pkt, 503, 1, 1)) === false && ((curSess = 'replay'), M.receive(owner7, pkt, 503, 1, 1)) === false && ((curSess = 'live'), M._test.remote(503)) === null);
    /* #243 MFX-R09: entering Practice ends a teammate's effect already shown (the next frame, tick or packet), and
     * leaving it brings nothing back */
    LMf.cells = [{ x: 300, y: 0, size: 80, targetNick: 'Mate' }];
    clock += 50;
    const backLive = M.receive(owner7, pkt, 501, 1, 1);
    curSess = 'practice';
    batches.length = 0;
    clock += 16;
    M.draw(dr);
    const pracFrame = M._test.remote(501) === null && batches.length === 0;
    curSess = 'live';
    M.receive(owner7, pkt, 501, 1, 1);
    curSess = 'practice';
    run(300);
    const pracTick = M._test.remote(501) === null;
    curSess = 'live';
    batches.length = 0;
    run(300);
    clock += 16;
    M.draw(dr);
    check('mfx: entering Practice clears a teammate\'s effect shown before at once (frame or tick); leaving shows nothing old (MFX-R09)',
        backLive && pracFrame && pracTick && M._test.remote(501) === null && batches.length === 0, J({ backLive, pracFrame, pracTick, b: batches.length }));
    clock += 50;
    M.receive(owner7, pkt, 501, 1, 1);
    /* drawn on the teammate's visible cell, not on a food, virus or own cell of that nick */
    LMf.cells = [{ x: 300, y: 0, size: 80, targetNick: 'Mate' }, { x: 0, y: 200, size: 80, targetNick: 'Mate', isVirus: true }, { x: 0, y: 0, size: 80, targetNick: 'Mate', isPlayerCell: true }];
    batches.length = 0;
    clock += 16;
    M.draw(dr);
    check('mfx: a teammate\'s effect is drawn on its visible cell only', M.stats().remotePoints > 0 && M.stats().remotePoints <= 2 && batches.length === 1, J(M.stats()));

    /* #243 MFX-R07 / R08: which cells a sender's effect goes on. The points drawn for the teammates (Music FX itself is
     * off here, so every batch is a teammate's) after a tick has matched the nicks to the cells in view. */
    const shown = (cells: Array<Record<string, unknown>>): number => {
        LMf.cells = cells;
        M._test.tick();
        batches.length = 0;
        clock += 16;
        M.draw(dr);
        return batches.reduce((a, b) => a + b, 0);
    };
    const cellOf = (nick: string, size = 80, x = 300): Record<string, unknown> => ({ x, y: 0, size, targetNick: nick });
    const owner8 = { id: 8, nick: 'Eight', mass: 100, alive: true };
    team.push(owner8);
    const u8two = { _lmTeamOwner: 8, _lmTeamSlot: 2, nick: 'EightTwo', mass: 100 }, u8six = { _lmTeamOwner: 8, _lmTeamSlot: 6, nick: 'EightSix', mass: 100 };
    app._lmTeamUnits.push(u8two, u8six);
    clock += 50;
    M.receive(owner8, P.encode(2, 'spectrum', 'ffffff', 1, 1, f2)!, 701, 1, 1);
    const onlyP2 = J(M._test.remote(701)!.nicks) === J(['EightTwo']) && shown([cellOf('Eight')]) === 0 && shown([cellOf('EightTwo')]) > 0;
    clock += 50;
    M.receive(owner8, P.encode(32, 'spectrum', 'ffffff', 1, 1, f2)!, 701, 1, 1);
    const onlyP6 = J(M._test.remote(701)!.nicks) === J(['EightSix']) && shown([cellOf('EightTwo')]) === 0 && shown([cellOf('EightSix')]) > 0;
    check('mfx: the slot mask alone names the players: P2 only or P6 only never shows the sender\'s main nick (MFX-R08)', onlyP2 && onlyP6, J({ onlyP2, onlyP6, nicks: M._test.remote(701) && M._test.remote(701)!.nicks }));
    app._lmTeamUnits.splice(app._lmTeamUnits.indexOf(u8six), 1);
    clock += 1001;
    M.receive(owner8, P.encode(32, 'spectrum', 'ffffff', 1, 1, f2)!, 701, 1, 1);
    const unitGone = J(M._test.remote(701)!.nicks) === J([]) && shown([cellOf('EightSix')]) === 0;
    /* P2 controlled while P1 lives: P1 comes as a slot 1 record, P2 has none (its position is the main one) */
    const u8one = { _lmTeamOwner: 8, _lmTeamSlot: 1, nick: 'Eight', mass: 100 };
    app._lmTeamUnits.splice(app._lmTeamUnits.indexOf(u8two), 1);
    app._lmTeamUnits.push(u8one);
    clock += 50;
    M.receive(owner8, P.encode(3, 'spectrum', 'ffffff', 1, 1, f2)!, 701, 1, 1);
    const ctlP2 = J(M._test.remote(701)!.nicks) === J(['Eight']) && shown([cellOf('EightCtl')]) === 0 && shown([cellOf('Eight')]) > 0;
    check('mfx: a removed multibox player loses the effect; a controlled P2 with no record of its own gets none rather than a guess (MFX-R08)', unitGone && ctlP2, J({ unitGone, ctlP2, nicks: M._test.remote(701)!.nicks }));
    clock += 50;
    M.receive(owner8, '100', 701, 1, 1);
    app._lmTeamUnits.splice(app._lmTeamUnits.indexOf(u8one), 1);
    team.splice(team.indexOf(owner8), 1);
    /* the same nick for two senders, or for another living teammate: neither is drawn on it */
    clock += 50;
    M.receive(owner7, pkt, 501, 1, 1);
    const owner10 = { id: 10, nick: 'Mate', mass: 100, alive: true };
    team.push(owner10);
    M.receive(owner10, P.encode(1, 'spectrum', 'ffffff', 1, 1, f2)!, 901, 1, 1);
    const twoSenders = shown([cellOf('Mate')]) === 0;
    M.receive(owner10, '100', 901, 1, 1);
    const mateAlive = shown([cellOf('Mate')]) === 0;
    owner10.alive = false;
    const mateDead = shown([cellOf('Mate')]) > 0;
    team.splice(team.indexOf(owner10), 1);
    check('mfx: a nick of two senders, or of another living teammate, gets no effect; the sender\'s alone again it does (MFX-R07)', twoSenders && mateAlive && mateDead, J({ twoSenders, mateAlive, mateDead }));
    /* our own players' nicks */
    const me = g['ogarcopythelb'] as { nick: string };
    me.nick = 'Mate';
    const ownP1 = shown([cellOf('Mate')]) === 0;
    me.nick = 'Me';
    mbUnits.push({ nick: 'Mate' });
    const ownUnit = shown([cellOf('Mate')]) === 0;
    mbUnits.length = 0;
    /* an unrelated player of the same nick in view: more mass of that nick than the sender reports */
    const stranger = shown([cellOf('Mate'), cellOf('Mate', 150, 500)]) === 0;
    const alone = shown([cellOf('Mate')]) > 0;
    check('mfx: our own players\' nicks and a nick with more mass in view than the sender reports (another player of that name) get no effect (MFX-R07)', ownP1 && ownUnit && stranger && alone, J({ ownP1, ownUnit, stranger, alone }));
    /* an unnamed player and a nick change */
    owner7.nick = '';
    clock += 1001;
    M.receive(owner7, pkt, 501, 1, 1);
    const unnamed = J(M._test.remote(501)!.nicks) === J(['MateTwo']) && shown([cellOf('')]) === 0;
    owner7.nick = 'Mate2';
    clock += 1001;
    M.receive(owner7, pkt, 501, 1, 1);
    const renamed = shown([cellOf('Mate2')]) > 0 && shown([cellOf('Mate')]) === 0;
    owner7.nick = 'Mate';
    clock += 1001;
    M.receive(owner7, pkt, 501, 1, 1);
    check('mfx: an unnamed player gets no effect; a nick change moves it to the new nick (MFX-R07)', unnamed && renamed && shown([cellOf('Mate')]) > 0, J({ unnamed, renamed }));
    LMf.cells = [{ x: 300, y: 0, size: 80, targetNick: 'Mate' }];
    clock += 50;
    M.receive(owner7, pkt, 501, 1, 1);
    M._test.interp(501, clock + 1300);
    const half = M._test.remote(501)!.fade;
    run(2000);
    check('mfx: a silent sender fades (half at 1.3 s) and is gone by the next tick after 1.6 s; nothing left running', Math.abs(half - 0.5) < 0.05 && M._test.remote(501) === null && idle(), J({ half, left: M._test.remote(501), timers: timers.length, active: M.active, t: M._test.timers() }));
    for (let i = 0; i < 8; i++) M.receive(owner7, pkt, 601 + i, 1, 1);
    const capped = M.receive(owner7, pkt, 609, 1, 1) === false && M.stats().remotes === 8;
    run(1100);
    check('mfx: at most 8 senders; a ninth waits for a stale one', capped && M.receive(owner7, pkt, 609, 1, 1) === true && M.stats().remotes === 8);
    check('mfx: a stop packet removes its sender at once', M.receive(owner7, '100', 609, 1, 1) === true && M._test.remote(609) === null);
    relay.roomRev++;
    M.receive(owner7, pkt, 610, 1, 1);
    check('mfx: a new relay room clears every sender of the old one', M.stats().remotes === 1 && M._test.remote(610) !== null);
    check('mfx: a packet of an older registration (generation / room) replaces the sender\'s state', M.receive(owner7, pkt, 610, 2, 1) === true && M.stats().remotes === 1);
    S['musicFxShowOthers'] = false;
    settingsCbs.forEach((fn) => fn({ key: 'musicFxShowOthers' }));
    check('mfx: "Show teammates\' Music FX" off drops them all and refuses new ones; nothing left running', M.stats().remotes === 0 && M.receive(owner7, pkt, 611, 1, 1) === false && (run(300), idle()));
    S['musicFxShowOthers'] = true;
    /* #243 MFX-R07: a sender that left the relay list goes at the next tick (not 1.6 s later) */
    clock += 50;
    const got612 = M.receive(owner7, pkt, 612, 1, 1);
    const at7 = team.indexOf(owner7);
    team.splice(at7, 1);
    run(300);
    const left612 = M._test.remote(612) === null;
    team.splice(at7, 0, owner7);
    check('mfx: a sender that left the relay list is dropped at the next tick (MFX-R07)', got612 && left612 && (run(300), idle()), J({ got612, left612 }));
}

groups.at('sync');
// ── settings history Undo and the cross-site sync pull (the real modules/settings/settings-io.js)
if (groups.on()) {
    const g = ctx as unknown as Record<string, unknown>;
    ctx.localStorage = makeStorage();
    g['lmWinGet'] = (n: string) => g[n];
    g['lmWinSet'] = (n: string, v: unknown) => { g[n] = v; };
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/settings/settings-io.js'), 'utf8'), ctx, { filename: 'settings-io.js' });
    interface IoApi {
        rollbackHistory(id: string): boolean;
        previewRollback(id: string): { bag: string; key: string; from: unknown; to: unknown }[] | null;
        _syncHelpers: { applyPulledSync(p: Record<string, string>, at: number, o: string): void };
        importSet(key: string, value: unknown): void;
    }
    const io = (g['LM'] as { settings: IoApi }).settings;
    const T = ctx.defaultSettings as unknown as Record<string, unknown>;
    const TD = vm.runInContext('LM_THEME_DEFAULTS', ctx) as Record<string, unknown>;
    /* an entry of an older version (or compared with a stored theme the load had fitted): a border glow
     * above its range now, a damaged scale, a hotkey entry with a damaged binding */
    ctx.localStorage.setItem('ogarioThemeSettings', JSON.stringify(Object.assign({}, TD, { borderGlowSize: 10 })));
    ctx.localStorage.setItem('ogarioHotkeys', JSON.stringify({ Q: 'hk-split' }));
    ctx.hotkeys = { Q: 'hk-split' };
    const now = Date.now();
    ctx.localStorage.setItem('lmSettingsHistory', JSON.stringify([
        { id: 'h0', t: now, bag: 'ogarioHotkeys', diff: { Q: [{ bad: 1 }, 'hk-split'], W: ['hk-feed', null] } },
        { id: 'h1', t: now - 5000, bag: 'ogarioThemeSettings', diff: { borderGlowSize: [100, 10], hudScale: ['x', TD['hudScale']] } }
    ]));
    /* Restore's preview: every setting it would change with the value it gets (fitted, unbound, the
     * default), the unchanged ones left out; it writes nothing */
    const histBefore = ctx.localStorage.getItem('lmSettingsHistory');
    const pv = io.previewRollback('h1') || [];
    const pvKeys = pv.map((c) => c.bag + ':' + c.key + '=' + J(c.from) + '>' + J(c.to)).sort();
    check('history preview: the changes Restore would make (hotkey unbound / bound, border glow fitted 10 -> 40), nothing written',
        J(pvKeys) === J(['ogarioHotkeys:Q="hk-split">null', 'ogarioHotkeys:W=null>"hk-feed"', 'ogarioThemeSettings:borderGlowSize=10>40']) &&
        ctx.localStorage.getItem('lmSettingsHistory') === histBefore && ctx.localStorage.getItem('ogarioHotkeys') === J({ Q: 'hk-split' }) && io.previewRollback('nope') === null, J(pvKeys));
    const rolled = io.rollbackHistory('h1');
    const storedT = JSON.parse(ctx.localStorage.getItem('ogarioThemeSettings')!) as Record<string, unknown>;
    check('history Undo: a theme value is fitted to its range as the load does (border glow 100 -> 40), an unusable one is the default, live and stored',
        rolled && T['borderGlowSize'] === 40 && storedT['borderGlowSize'] === 40 && T['hudScale'] === TD['hudScale'] && !('hudScale' in storedT), J([T['borderGlowSize'], T['hudScale'], storedT['borderGlowSize']]));
    check('history Undo: a hotkey binding that is not a command name is left out, the others come back',
        J(ctx.hotkeys) === J({ W: 'hk-feed' }) && ctx.localStorage.getItem('ogarioHotkeys') === J({ W: 'hk-feed' }), J(ctx.hotkeys));
    /* a change of a stored history entry that is no [before, after] pair (null, a number: a damaged or
     * foreign store) made Restore and its preview throw for that entry and every older one: it is left out */
    {
        ctx.localStorage.setItem('lmSettingsHistory', J([
            { id: 'd0', t: now, bag: 'ogarioHotkeys', diff: { E: null, R: 5 } },
            { id: 'd1', t: now - 1000, bag: 'ogarioHotkeys', diff: { Q: ['hk-split', null] } }
        ]));
        let dErr = '', dPv: unknown = null, dRb: unknown = false;
        try { dPv = io.previewRollback('d1'); dRb = io.rollbackHistory('d1'); } catch (e) { dErr = String(e); }
        check('history: a damaged change (no [before, after] pair) is left out; Restore of an older entry previews and restores',
            !dErr && J(dPv) === J([{ bag: 'ogarioHotkeys', key: 'Q', from: null, to: 'hk-split' }]) && dRb === true &&
            ctx.localStorage.getItem('ogarioHotkeys') === J({ W: 'hk-feed', Q: 'hk-split' }), J([dErr, dPv, dRb, ctx.localStorage.getItem('ogarioHotkeys')]));
    }
    /* #212 review (finding 5): a save that merged another tab's rows (map-settings.js lmBagHistory) gives the stored copy it
     * went over: the entry's "before" is the stored value and the other tab's rows are no change; the next save without
     * one is counted from what was written */
    {
        const rh = (g['LM'] as { settings: { recordHistory(b: string, c: object, co?: boolean, base?: object): void } }).settings.recordHistory;
        ctx.localStorage.setItem('lmSettingsHistory', '[]');
        rh('ogarioThemeSettings', { mainColor: '#222222', other: 5 }, false, { mainColor: '#111111', other: 5 });
        rh('ogarioThemeSettings', { mainColor: '#222222', other: 6 }, false);
        const hl = JSON.parse(ctx.localStorage.getItem('lmSettingsHistory') || '[]') as { diff: Record<string, unknown> }[];
        check('#212 review: a merged save\'s history counts from the stored copy it went over, the next save from what was written',
            hl.length === 2 && J(hl[1]!.diff) === J({ mainColor: ['#111111', '#222222'] }) && J(hl[0]!.diff) === J({ other: [5, 6] }), J(hl));
    }
    /* an old stats position or chat corner with damaged text in lmHudAdopt: the strict fold (the load, the
     * import) threw, which paused the gameplay or theme save for the session and refused the import; the
     * place is written over it. A refused read still throws. */
    {
        const hg = ctx as unknown as Record<string, unknown>;
        ctx.localStorage.setItem('lmHudAdopt', '{broken');
        hg['_hs'] = { statsPosition: 'bottom', showMass: true };
        hg['_ht'] = { chatPos: 'topright' };
        let hErr = '';
        try { vm.runInContext('lmHudAdoptOld(_hs, false, true); lmHudAdoptOld(_ht, true, true)', ctx); } catch (e) { hErr = String(e); }
        const hAdopt = ctx.localStorage.getItem('lmHudAdopt');
        const savedLs = ctx.localStorage;
        ctx.localStorage = { getItem() { throw new Error('SecurityError'); }, setItem() { }, removeItem() { }, _map: new Map<string, string>() };
        hg['_hs'] = { statsPosition: 'bottom' };
        let hRead = '';
        try { vm.runInContext('lmHudAdoptOld(_hs, false, true)', ctx); } catch (e) { hRead = String(e); }
        ctx.localStorage = savedLs;
        ctx.localStorage.removeItem('lmHudAdopt');
        check('HUD adopt: damaged lmHudAdopt text is replaced by the old stats place and chat corner (no throw, old keys gone); a refused read still throws',
            !hErr && hAdopt === J({ stats: { h: 'l', x: 10, v: 'b', y: 10, s: 1 }, popups: { h: 'r', x: 12, v: 't', y: 12, s: 1 } }) &&
            J(hg['_ht']) === '{}' && /SecurityError/.test(hRead), J([hErr, hAdopt, hRead]));
    }
    /* the Legend Mod part of an import (legendSettings): the start counter that boot-state.js counts up
     * with ++ is taken only as a count; other text became NaN there at the next start, for good */
    {
        ctx.localStorage.setItem('timesopened', '7');
        const toBad = ['abc', '<b>x</b>', 'true', true, '-1', '1e3', ' 5', ''].map((x) => { io.importSet('timesopened', x); return ctx.localStorage.getItem('timesopened'); });
        io.importSet('timesopened', '42');
        const s42 = ctx.localStorage.getItem('timesopened');
        io.importSet('timesopened', 43);
        check('legendSettings import: a start counter that is not a count is not taken (the stored one stays), a count is',
            toBad.every((v) => v === '7') && s42 === '42' && ctx.localStorage.getItem('timesopened') === '43', J(toBad));
        ctx.localStorage.removeItem('timesopened');
    }
    T['borderGlowSize'] = TD['borderGlowSize'];
    /* a pull of newer settings from another Legend Mod site: each changed setting is announced
     * (settingsChange), so the add-ons that follow it (text size, notification centre) take it */
    const syncApp = Object.assign({}, app, app2, { _lmSettingsReadBlocked: false, _lmSettingsLoadPending: false, _lmBatchSave: false }) as unknown as AppMenuObj;
    ctx.application = syncApp;
    ctx.LMEvents.listen = true;
    ctx.localStorage.setItem('ogarioSettings', JSON.stringify(S));
    syncApp.loadSettings();
    const mf = S.macroFeeding === 5 ? 6 : 5, grid = !S.showGrid;
    events.length = 0;
    io._syncHelpers.applyPulledSync({ ogarioSettings: JSON.stringify(Object.assign({}, S, { macroFeeding: mf, showGrid: grid })) }, now, 'https://jimboy3100.github.io');
    check('sync pull: the changed settings are in effect and each is announced once (settingsChange), nothing else',
        S.macroFeeding === mf && S.showGrid === grid && J(events.map((e) => e[1]).sort()) === J(['macroFeeding', 'showGrid']), J(events));
    /* a pulled choice whose old switch comes first (virMassShots before virMassType): applying the
     * switch rewrote the choice, which must still end as pulled (Simple), not as the switch gives (Full) */
    S['virMassType'] = 2; S['virMassShots'] = true;
    ctx.localStorage.setItem('ogarioSettings', JSON.stringify(S));
    syncApp.loadSettings();
    io._syncHelpers.applyPulledSync({ ogarioSettings: JSON.stringify(Object.assign({}, S, { virMassType: 3, virMassShots: false })) }, now + 1, 'https://jimboy3100.github.io');
    const pulledVm = JSON.parse(ctx.localStorage.getItem('ogarioSettings')!) as Record<string, unknown>;
    check('sync pull: a pulled choice and its old switch end as pulled (virus mass Simple stays Simple, live and saved)',
        S['virMassType'] === 3 && S['virMassShots'] === false && pulledVm['virMassType'] === 3 && pulledVm['virMassShots'] === false, J([S['virMassType'], S['virMassShots'], pulledVm['virMassType']]));
    /* during a session override (autoplay: Classic physics, ...): a pull or a history Restore that changes
     * other settings leaves the held keys at their forced values (both wrote every stored value) */
    {
        const run = (code: string) => vm.runInContext(code, ctx) as unknown;
        const physWas = S['cellPhysicsMode'], massWas = S.showMass;
        S.showMass = false; S['cellPhysicsMode'] = 'jelly'; S.jellyPhisycs = true;
        syncApp.saveSettings(S, 'ogarioSettings');
        run("lmSettingsOverride('autoplay', { showMass: true, cellPhysicsMode: 'classic' })");
        const grid2 = !S.showGrid;
        io._syncHelpers.applyPulledSync({ ogarioSettings: JSON.stringify(Object.assign({}, run('lmSettingsUserView()'), { showGrid: grid2 })) }, now + 2, 'https://jimboy3100.github.io');
        const afterPull = [S.showGrid === grid2, S.showMass, S['cellPhysicsMode'], S.jellyPhisycs].join();
        const mfNow = S.macroFeeding as number, mfOld = mfNow === 5 ? 6 : 5;
        /* Restore applies every stored setting through setSettings: its setters that this test has no owner of */
        const sa = syncApp as unknown as Record<string, unknown>;
        for (const m of ss.match(/this\.\w+(?=\()/g) || []) { const n = m.slice(5); if (typeof sa[n] !== 'function') sa[n] = () => { }; }
        ctx.localStorage.setItem('lmSettingsHistory', J([{ id: 'g1', t: Date.now(), bag: 'ogarioSettings', diff: { macroFeeding: [mfOld, mfNow] } }]));
        const rolledG = io.rollbackHistory('g1');
        const afterRb = [rolledG, S.macroFeeding === mfOld, S.showMass, S['cellPhysicsMode'], S.jellyPhisycs].join();
        run("lmSettingsClearOverrides('autoplay')");
        check('override + sync pull / history Restore of other settings: the held keys stay forced, the player\'s values come back at clear',
            afterPull === 'true,true,classic,false' && afterRb === 'true,true,true,classic,false' && S.showMass === false && S['cellPhysicsMode'] === 'jelly', [afterPull, afterRb, S.showMass, S['cellPhysicsMode']]);
        S.showMass = massWas; S['cellPhysicsMode'] = physWas; S.jellyPhisycs = physWas === 'jelly';
        syncApp.saveSettings(S, 'ogarioSettings');
    }
}

/* #146 LM-ORG-02/03/04/06/10/13: the cross-site sync of the real settings-io.js in a page of its own
 * (www.legendmod.ml, auto-sync on), with a storage that can refuse a key, the peer frames of an
 * exchange and the messages they send */
if (groups.on()) {
    const st = makeStorage(), refuse = new Set<string>(), refuseRemove = new Set<string>();
    const store = {
        getItem: st.getItem, removeItem: (k: string) => { if (refuseRemove.has(k)) throw new Error('removal refused'); st.removeItem(k); },
        setItem: (k: string, v: string) => { if (refuse.has(k)) throw new Error('QuotaExceededError'); st.setItem(k, v); }
    };
    interface SyncFrame { src: string; removed: boolean; contentWindow: { posted: unknown[]; postMessage(m: unknown): void } }
    const frames: SyncFrame[] = [], onMsg: Array<(ev: unknown) => void> = [];
    const settles: Array<[string | null, boolean]> = [], countPending: unknown[] = [], livePending: unknown[] = [];
    const sctx: Record<string, unknown> = {
        console, JSON, Math, Date, Object, Array,
        localStorage: store,
        location: { origin: 'https://www.legendmod.ml' },
        setTimeout: () => 0, clearTimeout() { },
        addEventListener: (t: string, f: (ev: unknown) => void) => { if (t === 'message') onMsg.push(f); },
        removeEventListener: (t: string, f: (ev: unknown) => void) => { const i = onMsg.indexOf(f); if (t === 'message' && i >= 0) onMsg.splice(i, 1); },
        document: {
            readyState: 'loading', body: { appendChild() { } },
            createElement: () => {
                const fr: SyncFrame & Record<string, unknown> = {
                    src: '', removed: false, style: {}, tabIndex: 0, setAttribute() { }, addEventListener() { },
                    remove() { fr.removed = true; },
                    contentWindow: { posted: [], postMessage(m: unknown) { fr.contentWindow.posted.push(m); } }
                };
                frames.push(fr);
                return fr;
            }
        },
        defaultmapsettings: { settingsAutoSync: true, profileNumber: 10 } as Record<string, unknown>,
        hotkeys: { SPACE: 'hk-split', W: 'hk-feed' } as Record<string, unknown>,
        LMThemeWorkshop: { settle(gameplayReplaced?: boolean) { settles.push([store.getItem('ogarioThemeSettings'), !!gameplayReplaced]); return true; } }
    };
    sctx['window'] = sctx;
    sctx['lmWinGet'] = (n: string) => sctx[n];
    sctx['lmWinSet'] = (n: string, v: unknown) => { sctx[n] = v; };
    vm.createContext(sctx);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/settings/settings-io.js'), 'utf8'), sctx, { filename: 'settings-io.js' });
    const sio = (sctx['LM'] as { settings: { _syncHelpers: { applyPulledSync(p: Record<string, string>, at: number, o: string): void; runBridgeExchange(m: 'pull' | 'push'): void; stripSecretsFromSyncBag(r: Record<string, string>): Record<string, string> } } }).settings._syncHelpers;
    const rev = (): number => { const m = store.getItem('_lmSyncMeta'); return m ? (JSON.parse(m) as { updatedAt: number }).updatedAt : 0; };
    const from = 'https://jimboy3100.github.io';
    const hkOk = J({ SPACE: 'hk-split', W: 'hk-feed' });
    store.setItem('ogarioHotkeys', hkOk);
    store.setItem('_lmSyncMeta', J({ updatedAt: 5 }));

    /* LM-ORG-06: damaged or wrongly shaped bindings are not taken; the stored and live bindings stay */
    sio.applyPulledSync({ ogarioHotkeys: '{broken' }, 10, from);
    sio.applyPulledSync({ ogarioHotkeys: '[]' }, 10, from);
    sio.applyPulledSync({ ogarioHotkeys: J({ SPACE: 42 }), languagemod: 'el' }, 10, from);
    sio.applyPulledSync({ ogarioHotkeys: hkOk, ogarioHotkeysKnown: J([42]) }, 10, from);
    check('#146 RA-16-01: malformed known domains reject the entire snapshot without accepting a language or inventory',
        store.getItem('languagemod') === null && store.getItem('ogarioHotkeysKnown') === null && rev() === 5);
    const keptHk = J(sctx['hotkeys']) === hkOk && store.getItem('ogarioHotkeys') === hkOk && rev() === 5;
    sio.applyPulledSync({ ogarioHotkeys: J({ SPACE: 'hk-split' }), ogarioHotkeysKnown: J(['hk-split', 'hk-feed']) }, 10, from);
    check('#146 LM-ORG-06 sync: damaged (or array) bindings pulled change no stored or live binding and no revision; a valid map is taken',
        keptHk && J(sctx['hotkeys']) === J({ SPACE: 'hk-split' }) && rev() === 10, J([sctx['hotkeys'], store.getItem('ogarioHotkeys'), rev()]));
    /* LM-ORG-04: the command list travels with the bindings; bindings without one leave no unrelated list */
    const knownKept = store.getItem('ogarioHotkeysKnown') === J(['hk-split', 'hk-feed']);
    refuseRemove.add('ogarioHotkeysKnown');
    sio.applyPulledSync({ ogarioHotkeys: J({ Q: 'hk-split' }) }, 11, from);
    const retryNeeded = rev() === 10 && store.getItem('ogarioHotkeysKnown') !== null && store.getItem('ogarioHotkeys') === J({ Q: 'hk-split' });
    refuseRemove.clear();
    sio.applyPulledSync({ ogarioHotkeys: J({ Q: 'hk-split' }) }, 11, from);
    check('#146 RA-16-02: retry removes legacy inventory even if bindings already match',
        retryNeeded && rev() === 11 && store.getItem('ogarioHotkeysKnown') === null);
    check('#146 LM-ORG-04 sync: the pulled command list is stored with the bindings; bindings pulled without a list remove this device\'s list',
        knownKept && store.getItem('ogarioHotkeysKnown') === null && 'ogarioHotkeysKnown' in sio.stripSecretsFromSyncBag({ ogarioHotkeysKnown: '[]' }),
        J([knownKept, store.getItem('ogarioHotkeysKnown')]));

    /* LM-ORG-02: a key the storage refuses keeps the revision; the same snapshot again completes it */
    refuse.add('ogarioHotkeys');
    sio.applyPulledSync({ languagemod: 'el', ogarioHotkeys: J({ E: 'hk-feed' }) }, 20, from);
    const partial = store.getItem('languagemod') === 'el' && store.getItem('ogarioHotkeys') === J({ Q: 'hk-split' }) && rev() === 11;
    refuse.clear();
    sio.applyPulledSync({ languagemod: 'el', ogarioHotkeys: J({ E: 'hk-feed' }) }, 20, from);
    check('#146 LM-ORG-02 sync: a pulled key the storage refused keeps the old revision; the same snapshot retried completes and takes it',
        partial && store.getItem('ogarioHotkeys') === J({ E: 'hk-feed' }) && rev() === 20, J([partial, store.getItem('ogarioHotkeys'), rev()]));

    /* A05-2 (LM-ORG-04 residual): applyPulledSync treats (ogarioHotkeys, ogarioHotkeysKnown) atomically */
    store.setItem('ogarioHotkeys', J({ SPACE: 'hk-split' }));
    store.setItem('ogarioHotkeysKnown', J(['hk-split']));
    sctx['hotkeys'] = { SPACE: 'hk-split' };
    const pairedHkSnap = { ogarioHotkeys: J({ Q: 'hk-split' }), ogarioHotkeysKnown: J(['hk-split', 'hk-feed']) };
    refuse.add('ogarioHotkeys');
    sio.applyPulledSync(pairedHkSnap, 20.1, from);
    const rejHkOk = rev() === 20 && store.getItem('ogarioHotkeys') === J({ SPACE: 'hk-split' }) &&
        store.getItem('ogarioHotkeysKnown') === J(['hk-split']) && J(sctx['hotkeys']) === J({ SPACE: 'hk-split' });
    refuse.clear();
    refuse.add('ogarioHotkeysKnown');
    sio.applyPulledSync(pairedHkSnap, 20.1, from);
    const rejKnownOk = rev() === 20 && store.getItem('ogarioHotkeys') === J({ SPACE: 'hk-split' }) &&
        store.getItem('ogarioHotkeysKnown') === J(['hk-split']) && J(sctx['hotkeys']) === J({ SPACE: 'hk-split' });
    refuse.clear();
    sio.applyPulledSync(pairedHkSnap, 20.1, from);
    check('#146 LM-ORG-04 / A05-2 sync: rejecting either bindings or inventory rolls back both durable & live hotkeys and keeps revision',
        rejHkOk && rejKnownOk && rev() === 20.1 && store.getItem('ogarioHotkeys') === J({ Q: 'hk-split' }) &&
        store.getItem('ogarioHotkeysKnown') === J(['hk-split', 'hk-feed']),
        J({ rejHkOk, rejKnownOk, rev: rev(), hk: store.getItem('ogarioHotkeys'), known: store.getItem('ogarioHotkeysKnown') }));
    /* bindings pulled from an older version's device: the live ones get the stored hotkeys' load migrations
     * (the real lmRenameOldHotkeys and migrateBrowserSpecificHotkeys) */
    vm.runInContext(mainAst.symbol('lmRenameOldHotkeys') + '\nvar hotkeysCommand = {};\nvar hotkeysSetup = {' + mainAst.symbol('migrateBrowserSpecificHotkeys') + '};', sctx);
    sio.applyPulledSync({ ogarioHotkeys: J({ Q: 'hk-screenshotMode', p: 'hk-feed' }), ogarioHotkeysKnown: J(['hk-split', 'hk-feed']) }, 20.2, from);
    check('sync pull: the pulled bindings get the load migrations (a merged command\'s key moves, an old key name is renamed)',
        J(sctx['hotkeys']) === J({ Q: 'hk-showHUD', F1: 'hk-feed' }) && rev() === 20.2, J([sctx['hotkeys'], rev()]));
    store.setItem('_lmSyncMeta', J({ updatedAt: 20 }));

    /* LM-ORG-13 / RA-16-03: settlement follows a durable write, but precedes the live load. */
    store.setItem('ogarioThemeSettings', J({ mainColor: '#111111' }));
    sio.applyPulledSync({ languagemod: 'de' }, 21, from);
    const noSettle = settles.length === 0;
    refuse.add('ogarioThemeSettings');
    sio.applyPulledSync({ ogarioThemeSettings: J({ mainColor: '#222222' }) }, 22, from);
    check('#146 RA-16-03: refused theme write preserves preview and revision', settles.length === 0 &&
        store.getItem('ogarioThemeSettings') === J({ mainColor: '#111111' }) && rev() === 21);
    refuse.clear();
    sio.applyPulledSync({ ogarioThemeSettings: J({ mainColor: '#222222' }) }, 22, from);
    check('#146 LM-ORG-13 / RA-16-03: successful theme write settles before live load, unrelated pull does not',
        noSettle && J(settles) === J([[J({ mainColor: '#222222' }), false]]) && rev() === 22, J(settles));
    refuse.add('ogarioSettings');
    sio.applyPulledSync({ ogarioSettings: J({ profileNumber: 11 }) }, 23, from);
    check('#146 RA-16-03: refused gameplay write does not settle preview', settles.length === 1 && rev() === 22);
    refuse.clear();

    /* LM-ORG-10: pulled profiles with a new count: the count's setter is held off until the pulled list is loaded */
    const dms = sctx['defaultmapsettings'] as Record<string, unknown>;
    const sApp: Record<string, unknown> = {
        _lmImportProfilesPending: false, _lmBatchSave: false,
        loadSettings() { Object.assign(dms, JSON.parse(store.getItem('ogarioSettings')!)); },
        setSettings(k: string, v: unknown) { dms[k] = v; if (k === 'profileNumber') countPending.push(sApp['_lmImportProfilesPending']); },
        saveSettings() { },
        _lmImportProfilesLive(_a?: boolean, _s?: boolean, f?: boolean) { livePending.push(sApp['_lmImportProfilesPending']); liveForeign.push(!!f); }
    };
    const liveForeign: boolean[] = [];
    sctx['application'] = sApp;
    const remote12 = J(Array.from({ length: 12 }, (_, i) => ({ nick: 'remote' + i })));
    const oldList = J(Array.from({ length: 10 }, (_, i) => ({ nick: 'local' + i })));
    const oldSettings = J({ settingsAutoSync: true, profileNumber: 10 });
    store.setItem('ogarioPlayerProfiles', oldList);
    store.setItem('ogarioSettings', oldSettings);
    const paired = { ogarioSettings: J({ settingsAutoSync: true, profileNumber: 12 }), ogarioPlayerProfiles: remote12 };
    refuse.add('ogarioPlayerProfiles');
    sio.applyPulledSync(paired, 30, from);
    check('#146 RA-16-05: refused profile write holds paired count, durable bags, preview and revision',
        countPending.length === 0 && livePending.length === 0 && dms['profileNumber'] === 10 && settles.length === 1 &&
        store.getItem('ogarioSettings') === oldSettings && store.getItem('ogarioPlayerProfiles') === oldList && rev() === 22);
    refuse.clear();
    refuse.add('ogarioSettings');
    sio.applyPulledSync(paired, 30, from);
    check('#146 RA-16-05: refused paired settings write rolls list back without fitting it to old count',
        countPending.length === 0 && livePending.length === 0 && store.getItem('ogarioPlayerProfiles') === oldList &&
        store.getItem('ogarioSettings') === oldSettings && rev() === 22);
    refuse.clear();
    /* A byte-identical list still owns the count update, so the setter may not resize the old live list. */
    store.setItem('ogarioPlayerProfiles', remote12);
    sio.applyPulledSync(paired, 30, from);
    check('#146 RA-16-05: retry with already stored list holds count setter and applies authoritative list',
        J(countPending) === J([true]) && J(livePending) === J([false]) && dms['profileNumber'] === 12 &&
        store.getItem('ogarioPlayerProfiles') === remote12 && rev() === 30 && settles[1]?.[1] === true);
    /* #254 BGI-R25: the list was equal to this device's (only its count and other settings came): not a foreign list,
     * so the accounts given to this device's profiles stay (lmMbPaccRemap detached them) */
    check('#254 BGI-R25: a pull whose profile list equals the stored one loads it as this device\'s own (no foreign remap of the profile accounts)',
        J(liveForeign) === J([false]), J(liveForeign));
    sio.applyPulledSync({ ogarioSettings: J({ settingsAutoSync: true, profileNumber: 10 }) }, 31, from);
    check('#146 LM-ORG-10 sync: pulled profiles with a new count: the count setter runs held (it cannot write the old list over the pulled one), the pulled list loads after; a count-only pull is not held',
        J(countPending) === J([true, false]) && J(livePending) === J([false]) && sApp['_lmImportProfilesPending'] === false, J([countPending, livePending]));
    /* BGI-R25 control: a pulled list that differs is a foreign list (its remap stays) */
    sio.applyPulledSync({ ogarioSettings: J({ settingsAutoSync: true, profileNumber: 10 }), ogarioPlayerProfiles: oldList }, 31.5, from);
    check('#254 BGI-R25 control: a pulled profile list that differs from the stored one is loaded as a foreign list',
        J(liveForeign) === J([false, true]), J(liveForeign));
    store.setItem('_lmSyncMeta', J({ updatedAt: 31 }));

    /* LM-ORG-03: auto-sync switched off after an exchange began: the peer's answer writes nothing and ends it */
    sio.runBridgeExchange('pull');
    const peerReady = (i: number, origin: string, lang: string) => onMsg.slice().forEach((f) => f({
        origin, source: frames[i].contentWindow, data: { ns: 'lm-sync', type: 'ready', updatedAt: 99, payload: { languagemod: lang } }
    }));
    const listeners = onMsg.length;
    dms['settingsAutoSync'] = false;
    peerReady(0, 'https://legendmod.ml', 'xx');
    const offOk = store.getItem('languagemod') === 'de' && rev() === 31 && frames[0].removed && onMsg.length === listeners - 1;
    dms['settingsAutoSync'] = true;
    peerReady(1, 'https://jimboy3100.github.io', 'yy');
    check('#146 LM-ORG-03 sync: switched off after the exchange began, a peer\'s newer settings are not written and its frame is removed; switched on, a peer\'s are',
        frames.length === 3 && listeners === 3 && offOk && store.getItem('languagemod') === 'yy' && rev() === 99, J([frames.length, listeners, offOk, store.getItem('languagemod'), rev()]));

    /* #240 review 7701312596 PACC-R08: a pulled profile list changes the accounts given to this device's profiles
     * (spect/mb-login.js lmMbPaccForeignText: its step) before the list is stored; a refused step or an unreadable
     * store keeps the old list (taken again at the next pull); a list rolled back gets its accounts back */
    {
        const B = J({ v: 1, b: { '0': { k: 'acc', id: 'g:a' } } });
        const listA = J(Array.from({ length: 10 }, (_, i) => ({ nick: 'a' + i }))), listB = J(Array.from({ length: 12 }, (_, i) => ({ nick: 'b' + i })));
        const calls: unknown[] = [];
        let unreadable = false;
        sctx['lmMbPaccForeignText'] = (b: number, a: number, h: boolean) => {
            calls.push([b, a, h]);
            if (unreadable) return null;
            const cur = store.getItem('lmMbProfileAcc');
            return cur === null ? {} : { key: 'lmMbProfileAcc', prev: cur, next: null };
        };
        const reset = () => { store.setItem('ogarioPlayerProfiles', listA); store.setItem('lmMbProfileAcc', B); };
        reset();
        sio.applyPulledSync({ ogarioPlayerProfiles: listB }, 100, from);
        const okPulled = store.getItem('ogarioPlayerProfiles') === listB && store.getItem('lmMbProfileAcc') === null && J(calls) === J([[10, 12, true]]) && rev() === 100;
        reset();
        refuseRemove.add('lmMbProfileAcc');
        sio.applyPulledSync({ ogarioPlayerProfiles: listB }, 101, from);
        refuseRemove.clear();
        const okRefused = store.getItem('ogarioPlayerProfiles') === listA && store.getItem('lmMbProfileAcc') === B && rev() === 100;
        unreadable = true;
        sio.applyPulledSync({ ogarioPlayerProfiles: listB }, 102, from);
        unreadable = false;
        const okUnreadable = store.getItem('ogarioPlayerProfiles') === listA && store.getItem('lmMbProfileAcc') === B && rev() === 100;
        refuse.add('ogarioSettings');
        sio.applyPulledSync({ ogarioSettings: J({ settingsAutoSync: true, profileNumber: 12 }), ogarioPlayerProfiles: listB }, 103, from);
        refuse.clear();
        const okRolledBack = store.getItem('ogarioPlayerProfiles') === listA && store.getItem('lmMbProfileAcc') === B && rev() === 100;
        delete sctx['lmMbPaccForeignText'];
        check('#240 review 7701312596 PACC-R08: a pulled profile list removes the accounts given to the old list\'s profiles before it is stored; a refused removal or an unreadable store keeps the old list and its accounts (no revision taken); a paired pull rolled back gives them back',
            okPulled && okRefused && okUnreadable && okRolledBack, J({ okPulled, okRefused, okUnreadable, okRolledBack, calls, rev: rev() }));
    }
}

/* #146 LM-ORG-09: the real importSettings (app-menu.js) with a gameplay change still waiting for its
 * save (a slider, _lmSettingsSaveSoon): an import refused as damaged JSON keeps it (it is written
 * first); it was dropped and the change lost at the next load */
if (groups.on()) {
    const g = ctx as unknown as Record<string, unknown>;
    const imp = vm.runInContext('({\n' + mainAst.symbol('importSettings') + ',\n' + mainAst.symbol('_lmSettingsSaveFlush') + '\n})', ctx) as {
        importSettings(): void; _lmSettingsSaveFlush(): void; saveSettings(o: unknown, n: string): void; _lmSettingsSaveT: number | null;
    };
    const saved: unknown[] = [], errors: string[] = [];
    imp.saveSettings = function (_o: unknown, n: string) { saved.push(n); imp._lmSettingsSaveT = null; };
    imp._lmSettingsSaveT = 7;
    const was = { $: g['$'], toastr: g['toastr'], _lmG1tag: g['_lmG1tag'] };
    g['$'] = () => ({ blur() { }, val: () => '{broken' });
    g['toastr'] = { error(m: string) { errors.push(m); } };
    g['_lmG1tag'] = (_t: string, k: string) => k;
    try { imp.importSettings(); } finally { Object.assign(g, was); }
    check('#146 LM-ORG-09 import: damaged JSON is refused and a gameplay save still waiting is written (not dropped), once',
        J(errors) === J(['game1.import.badJson']) && J(saved) === J(['ogarioSettings']) && imp._lmSettingsSaveT === null, J([errors, saved, imp._lmSettingsSaveT]));
}

/* #146 LM-ORG-02/04: the real settings-sync-frame.js (the page another site opens): a pushed key the
 * storage refuses keeps the revision, so the same push is taken again; the command list is a synced key */
if (groups.on()) {
    const st = makeStorage(), refuse = new Set<string>();
    let onMsgF: ((ev: unknown) => void) | null = null;
    const fctx: Record<string, unknown> = {
        JSON, Object, Array,
        localStorage: { getItem: st.getItem, removeItem: st.removeItem, setItem: (k: string, v: string) => { if (refuse.has(k)) throw new Error('QuotaExceededError'); st.setItem(k, v); } },
        location: { origin: 'https://expanding.land' },
        addEventListener: (t: string, f: (ev: unknown) => void) => { if (t === 'message') onMsgF = f; }
    };
    fctx['window'] = fctx;
    fctx['parent'] = fctx;
    vm.createContext(fctx);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/settings/settings-sync-frame.js'), 'utf8'), fctx, { filename: 'settings-sync-frame.js' });
    const acks: unknown[] = [];
    const push = (at: number, payload: Record<string, string>) => { if (onMsgF) onMsgF({ origin: 'https://www.legendmod.ml', source: { postMessage(m: { updatedAt: unknown }) { acks.push(m.updatedAt); } }, data: { ns: 'lm-sync', type: 'push', updatedAt: at, payload } }); };
    const fRev = (): number => { const m = st.getItem('_lmSyncMeta'); return m ? (JSON.parse(m) as { updatedAt: number }).updatedAt : 0; };
    const body = { ogarioSettings: '{"theme":"dark"}', ogarioHotkeys: '{"hk-split":"SPACE"}', ogarioHotkeysKnown: '["hk-split"]' };
    refuse.add('ogarioHotkeys');
    push(10, body);
    const partial = fRev() === 0 && st.getItem('ogarioHotkeys') === null;
    refuse.clear();
    push(10, body);
    check('#146 LM-ORG-02/04 sync frame: a refused key keeps the revision (ack 0), the same push again completes (ack 10); the command list is written with the bindings',
        partial && fRev() === 10 && st.getItem('ogarioHotkeys') === '{"hk-split":"SPACE"}' && st.getItem('ogarioHotkeysKnown') === '["hk-split"]' && J(acks) === J([0, 10]), J([partial, fRev(), acks]));
    /* RA-16-01: malformed JSON, non-string dict value, __proto__ key, nonfinite revision, and unknown-only payload do not advance frame revision */
    const revBeforeBad = fRev();
    push(15, { ogarioHotkeys: '{bad' });
    push(16, { ogarioHotkeys: '{"SPACE":123}' });
    push(17, { ogarioSettings: JSON.parse('{"__proto__":{"polluted":1},"ok":true}') ? '{"__proto__":{"polluted":1}}' : '{}' });
    push(NaN, body);
    push(18, { unknownFutureKey: '"x"' });
    check('#146 RA-16-01 sync frame: malformed domains, reserved keys, nonfinite revision, and unknown-only payload preserve revision (' + fRev() + ')',
        fRev() === revBeforeBad, J({ revBeforeBad, revNow: fRev(), acks }));

    /* A05-1 (RA-16-05 / LM-ORG-02/10) & A05-2 (LM-ORG-04): paired domains roll back atomically in settings-sync-frame */
    st.setItem('ogarioSettings', J({ profileCount: 2 }));
    st.setItem('ogarioPlayerProfiles', J([{ n: 1 }, { n: 2 }]));
    st.setItem('ogarioHotkeys', J({ SPACE: 'hk-split' }));
    st.setItem('ogarioHotkeysKnown', J(['hk-split']));
    const baseRev = fRev();
    const profPair = { ogarioSettings: J({ profileCount: 3 }), ogarioPlayerProfiles: J([{ n: 1 }, { n: 2 }, { n: 3 }]) };
    refuse.add('ogarioSettings');
    push(baseRev + 1, profPair);
    const frameRefuseSetOk = fRev() === baseRev && st.getItem('ogarioPlayerProfiles') === J([{ n: 1 }, { n: 2 }]) && st.getItem('ogarioSettings') === J({ profileCount: 2 });
    refuse.clear();
    refuse.add('ogarioPlayerProfiles');
    push(baseRev + 1, profPair);
    const frameRefuseProfOk = fRev() === baseRev && st.getItem('ogarioPlayerProfiles') === J([{ n: 1 }, { n: 2 }]) && st.getItem('ogarioSettings') === J({ profileCount: 2 });
    refuse.clear();
    const hkPair = { ogarioHotkeys: J({ Q: 'hk-split' }), ogarioHotkeysKnown: J(['hk-split', 'hk-feed']) };
    refuse.add('ogarioHotkeys');
    push(baseRev + 1, hkPair);
    const frameRefuseHkOk = fRev() === baseRev && st.getItem('ogarioHotkeys') === J({ SPACE: 'hk-split' }) && st.getItem('ogarioHotkeysKnown') === J(['hk-split']);
    refuse.clear();
    refuse.add('ogarioHotkeysKnown');
    push(baseRev + 1, hkPair);
    const frameRefuseKnownOk = fRev() === baseRev && st.getItem('ogarioHotkeys') === J({ SPACE: 'hk-split' }) && st.getItem('ogarioHotkeysKnown') === J(['hk-split']);
    refuse.clear();
    push(baseRev + 1, Object.assign({}, profPair, hkPair));
    check('#146 A05-1/A05-2 sync frame: coupled profiles+settings and hotkeys+inventory roll back atomically on partial write failure',
        frameRefuseSetOk && frameRefuseProfOk && frameRefuseHkOk && frameRefuseKnownOk &&
        fRev() === baseRev + 1 && st.getItem('ogarioPlayerProfiles') === profPair.ogarioPlayerProfiles && st.getItem('ogarioHotkeysKnown') === hkPair.ogarioHotkeysKnown,
        J({ frameRefuseSetOk, frameRefuseProfOk, frameRefuseHkOk, frameRefuseKnownOk, rev: fRev() }));

    /* #265 CRIT-SYNC-03 (#240 PACC-R08): a pushed profile list is a foreign list in the frame too: this device's
     * account bindings change in the same transaction (no visible place keeps one; a hidden place keeps its own while
     * the count stays), so a new tab never finds the old Guest / account choice on another site's profile */
    {
        const PK = 'lmMbProfileAcc', two = J([{ n: 1 }, { n: 2 }]);
        const bind = J({ v: 1, b: { '0': { k: 'guest' }, '1': { k: 'acc', id: 'g:1' }, '2': { k: 'guest' } } });
        st.setItem('ogarioSettings', J({ profileCount: 2 }));
        st.setItem('ogarioPlayerProfiles', two);
        st.setItem(PK, bind);
        let rev = fRev();
        push(++rev, { ogarioPlayerProfiles: two });
        const sameKept = st.getItem(PK) === bind;
        push(++rev, { ogarioSettings: J({ profileCount: 2 }), ogarioPlayerProfiles: J([{ n: 7 }, { n: 8 }]) });
        const sameCount = st.getItem(PK) === J({ v: 1, b: { '2': { k: 'guest' } } }) && fRev() === rev;
        st.setItem(PK, bind);
        refuse.add('ogarioPlayerProfiles');
        push(rev + 1, { ogarioPlayerProfiles: J([{ n: 3 }, { n: 4 }]) });
        refuse.clear();
        const rolledBack = st.getItem(PK) === bind && fRev() === rev;
        push(++rev, { ogarioPlayerProfiles: J([{ n: 3 }, { n: 4 }, { n: 5 }]) });
        const countChanged = st.getItem(PK) === null && fRev() === rev;
        check('#265 CRIT-SYNC-03 sync frame: a pushed profile list drops this device\'s account bindings of the visible places with it (same list: kept; count changed: none; refused list: bindings back)',
            sameKept && sameCount && rolledBack && countChanged, J({ sameKept, sameCount, rolledBack, countChanged, now: st.getItem(PK) }));
    }

    /* #212: this site's own sync switched off: its frame gives nothing to another site and takes nothing;
     * damaged stored settings count as off; on again, both work as before */
    const offMsgs: Array<Record<string, unknown>> = [];
    const send = (type: string, at: number, payload?: Record<string, string>) => { if (onMsgF) onMsgF({ origin: 'https://www.legendmod.ml', source: { postMessage(m: Record<string, unknown>) { offMsgs.push(m); } }, data: { ns: 'lm-sync', type, updatedAt: at, payload } }); };
    const offSettings = J({ profileCount: 2, settingsAutoSync: false });
    st.setItem('ogarioSettings', offSettings);
    const revOff = fRev();
    send('push', revOff + 5, { ogarioSettings: J({ profileCount: 9 }), languagemod: '3' });
    send('pull', 0);
    const offPush = offMsgs[0] || {}, offPull = offMsgs[1] || {};
    const offOk = st.getItem('ogarioSettings') === offSettings && st.getItem('languagemod') === null && fRev() === revOff &&
        offPush['type'] === 'ack' && offPush['updatedAt'] === 0 && offPull['type'] === 'dump' && offPull['off'] === true &&
        offPull['updatedAt'] === 0 && J(offPull['payload']) === '{}';
    st.setItem('ogarioSettings', '{damaged');
    send('pull', 0);
    const damagedOk = (offMsgs[2] || {})['off'] === true && J((offMsgs[2] || {})['payload']) === '{}' && st.getItem('ogarioSettings') === '{damaged';
    st.setItem('ogarioSettings', J({ profileCount: 2, settingsAutoSync: true }));
    send('push', revOff + 5, { languagemod: '3' });
    send('pull', 0);
    const onOk = st.getItem('languagemod') === '3' && fRev() === revOff + 5 && (offMsgs[4] || {})['off'] === undefined &&
        ((offMsgs[4] || {})['payload'] as Record<string, string> | undefined || {})['languagemod'] === '3';
    check('#212 sync frame: with this site\'s sync off (or its settings damaged) nothing is given or taken; on again it syncs',
        offOk && damagedOk && onOk, J({ offOk, damagedOk, onOk, offMsgs }));
}

/* #146 INT-RUNTIME-04/05: exercise actual import ownership through public settings API. */
if (groups.on()) {
    const st = makeStorage(), stopped: number[] = [], errors: string[] = [];
    const scope: Record<string, unknown> = {
        console, localStorage: st, document: { readyState: 'loading' },
        addEventListener() { }, setTimeout: () => 0, clearTimeout() { },
        LMPlugins: { setEnabled(slot: number, on: boolean) { if (!on) stopped.push(slot); } },
        toastr: { error(m: string) { errors.push(m); } }, _lmG1tag: (_tag: string, key: string) => key
    };
    scope['window'] = scope;
    scope['lmWinGet'] = (n: string) => scope[n];
    scope['lmWinSet'] = (n: string, v: unknown) => { scope[n] = v; };
    vm.createContext(scope);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/settings/settings-io.js'), 'utf8'), scope);
    const io = (scope['LM'] as { settings: { saveLegendJSON(): boolean; importTx(rollback?: boolean): { off: number[] } | null; importSwitchOff(slots: number[]): void } }).settings;
    const stage = (values: Record<string, unknown>) => { scope['LegendJSON'] = { legendSettings: values }; return io.saveLegendJSON(); };
    st.setItem('UserscriptEnabled1', '0');
    check('#146 INT-RUNTIME-04: stage an explicitly Off slot even when storage is already Off', stage({ UserscriptEnabled1: '0' }));
    const off = io.importTx()!.off;
    io.importSwitchOff(off);
    st.setItem('UserscriptEnabled1', '1');
    io.importSwitchOff(off);
    check('#146 INT-RUNTIME-04: committed Off cleans up live owner; a later On is not disabled', J(off) === '[1]' && J(stopped) === '[1]');
    st.setItem('previousnickname', 'original');
    stage({ previousnickname: 'imported' });
    st.setItem('previousnickname', 'newer peer');
    io.importTx(true);
    check('#146 INT-RUNTIME-05: rollback retains a newer peer value and reports conflict',
        st.getItem('previousnickname') === 'newer peer' && errors.includes('game1.import.notRestored'));
    stage({ previousnickname: 'imported' });
    io.importTx(true);
    check('#146 INT-RUNTIME-05: uncontested rollback still restores old value', st.getItem('previousnickname') === 'newer peer');
    st.removeItem('previousnickname');
    stage({ previousnickname: 'imported' });
    io.importTx(true);
    check('#146 INT-RUNTIME-05: uncontested rollback removes an initially absent key', st.getItem('previousnickname') === null);
    /* The main import takes the actual first-stage handoff, writes commands, then hits a refused
     * hotkey write. Newer peer ownership must survive, while the independent command key rolls back. */
    const oldCommands = J({ '1': 'old' });
    st.setItem('ogarioCommands', oldCommands);
    st.setItem('previousnickname', 'original');
    stage({ previousnickname: 'imported' });
    st.setItem('previousnickname', 'peer during main stage');
    scope['localStorage'] = { getItem: st.getItem, removeItem: st.removeItem,
        setItem(k: string, v: string) { if (k === 'ogarioHotkeys') throw new Error('controlled refusal'); st.setItem(k, v); } };
    scope['$'] = () => ({ blur() { }, val: () => J({ ogarioCommands: { '1': 'new' }, ogarioHotkeys: { Q: 'hk-split' } }), prop: () => true });
    scope['lmStoredObjectView'] = (v: unknown) => !!v && typeof v === 'object';
    scope['_lmG1e'] = (v: unknown) => String(v);
    const imp = vm.runInContext('({' + mainAst.symbol('importSettings') + '})', scope) as { importSettings(): void };
    errors.length = 0;
    imp.importSettings();
    check('#146 INT-RUNTIME-05: main-stage failure restores its own write without overwriting peer-owned first-stage data',
        st.getItem('ogarioCommands') === oldCommands && st.getItem('previousnickname') === 'peer during main stage' &&
        errors.includes('game1.import.notRestored'), J([st.getItem('ogarioCommands'), st.getItem('previousnickname'), errors]));

    /* #240 review 7701312596 PACC-R08: an imported profile list removes the accounts given to this device's
     * profiles (spect/mb-login.js lmMbPaccForeignText) in the import's own transaction, before the list is
     * stored: a refused removal or an unreadable store rolls the whole import back (old list, old accounts),
     * and a later failed step gives the accounts back with the old list */
    const B = J({ v: 1, b: { '0': { k: 'acc', id: 'g:a' }, '11': { k: 'guest' } } });
    const oldList = J([{ nick: 'old' }]), newList = [{ nick: 'new' }];
    let refuseKey = '', unreadable = false;
    scope['localStorage'] = { getItem: st.getItem, setItem: st.setItem,
        removeItem(k: string) { if (k === refuseKey) throw new Error('controlled refusal'); st.removeItem(k); } };
    scope['$'] = () => ({ blur() { }, val: () => J({ ogarioPlayerProfiles: newList }), prop: () => true });
    scope['lmMbPaccForeignText'] = (b: number, a: number, h: boolean) => {
        if (unreadable) return null;
        const cur = st.getItem('lmMbProfileAcc');
        return cur === null || h || b !== 0 || a !== 0 ? {} : { key: 'lmMbProfileAcc', prev: cur, next: null };
    };
    const imp2 = vm.runInContext('({' + mainAst.symbol('importSettings') + '})', scope) as { importSettings(): void };
    Object.assign(imp2, { _lmImportLive: () => [], _lmImportDone() { }, _lmRenderBackendNotice() { } });
    const run = () => {
        st.setItem('ogarioPlayerProfiles', oldList); st.setItem('ogarioPlayerProfilesExtra', J([{ nick: 'hidden' }])); st.setItem('lmMbProfileAcc', B);
        errors.length = 0;
        imp2.importSettings();
        return { list: st.getItem('ogarioPlayerProfiles'), acc: st.getItem('lmMbProfileAcc'), extra: st.getItem('ogarioPlayerProfilesExtra'), err: errors.slice() };
    };
    const okImp = run();
    refuseKey = 'lmMbProfileAcc';
    const refusedImp = run();
    refuseKey = '';
    unreadable = true;
    const unreadImp = run();
    unreadable = false;
    refuseKey = 'ogarioPlayerProfilesExtra';
    const laterImp = run();
    refuseKey = '';
    check('#240 review 7701312596 PACC-R08: an import removes the old list\'s profile accounts in its own transaction before the list is stored; a refused removal, an unreadable store or a later failed step rolls the import back with the old list and its accounts',
        okImp.list === J(newList) && okImp.acc === null && okImp.extra === null && okImp.err.length === 0 &&
        [refusedImp, unreadImp, laterImp].every((r) => r.list === oldList && r.acc === B && r.extra === J([{ nick: 'hidden' }]) && r.err.includes('game1.import.fullRolledBack')),
        J({ okImp, refusedImp, unreadImp, laterImp }));
}

/* #146 RA-16-06 / INT-RUNTIME-06: notifications.js compacts exhausted MAX_SAFE_INTEGER IDs and preserves mutes on refused reload */
if (groups.on()) {
    const store = makeStorage();
    let refusePrefsRead = false;
    let now = 1000;
    const nCtx: Record<string, unknown> = {
        console, Date: { now: () => now },
        localStorage: {
            getItem: (k: string) => { if (refusePrefsRead && k === 'lmNotificationPrefs') throw new Error('EACCES'); return store.getItem(k); },
            setItem: store.setItem,
            removeItem: store.removeItem
        },
        defaultmapsettings: { audioDucking: false, volMaster: 1, notificationCentre: false },
        _lmVol01: () => 1,
        lmUtil: { pad2: (n: number) => (n < 10 ? '0' : '') + n },
        setTimeout: () => 0, clearTimeout() { }, setInterval: () => 0, clearInterval() { }
    };
    nCtx['window'] = nCtx;
    vm.createContext(nCtx);
    store.setItem('lmNotificationPrefs', JSON.stringify({ muted: { party: true }, readId: 0 }));
    store.setItem('lmNotifications', JSON.stringify({ items: [{ id: Number.MAX_SAFE_INTEGER - 1, t: 10, ty: 'info', c: 'other', m: 'first' }], nextId: Number.MAX_SAFE_INTEGER }));
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'modules', 'notifications.js'), 'utf8'), nCtx, { filename: 'notifications.js' });
    const NA = nCtx['LMNotifications'] as {
        isMuted(c: string): boolean; setMuted(c: string, on: boolean): void; reloadPrefs(): void;
        record(ty: string, m: unknown): void; items(): Array<{ id: number; text: string }>;
    };
    refusePrefsRead = true;
    let reloadThrew = false;
    try { NA.reloadPrefs(); } catch (_e) { reloadThrew = true; }
    const keptMuteOnRefusal = NA.isMuted('party') === true;
    NA.setMuted('chat', true);
    refusePrefsRead = false;
    NA.reloadPrefs();
    const preservedDirtyAndLoaded = NA.isMuted('party') === true && NA.isMuted('chat') === true;
    NA.record('info', 'second');
    NA.record('info', 'third');
    const items = NA.items();
    const compactOk = items.length === 3 && items.every((it) => Number.isSafeInteger(it.id) && it.id > 0) &&
        items[0].id < items[1].id && items[1].id < items[2].id;
    check('#146 RA-16-06 / INT-RUNTIME-06 notifications: refused reload preserves mutes & dirty edits; MAX_SAFE_INTEGER exhaustion compacts monotonic safe IDs',
        reloadThrew && keptMuteOnRefusal && preservedDirtyAndLoaded && compactOk,
        JSON.stringify({ reloadThrew, keptMuteOnRefusal, preservedDirtyAndLoaded, ids: items.map((i) => i.id) }));
}

/* #146 LM-ORG-01: the real cloud-settings.js: of two cloud downloads of the same login, only the later
 * one is imported; the earlier one's answer, arriving after it, imports nothing */
if (groups.on()) {
    const xhrs: Array<{ onload: () => void; status: number; response: string }> = [];
    let field = '';
    const clicks: string[] = [];
    const cctx3: Record<string, unknown> = {
        JSON, Object, String, encodeURIComponent, decodeURIComponent, unescape,
        master: { accessToken: 'tok', context: 'facebook' }, userid: 'u1',
        lmUtil: { lsGet: () => '' }, localStorage: makeStorage(),
        toastr: { warning() { }, error() { }, info() { } }, _lmxT: (k: string) => k, confirm: () => true,
        XMLHttpRequest: class { onload = () => { }; onerror = () => { }; status = 0; response = ''; open() { } setRequestHeader() { } send() { xhrs.push(this); } },
        $: (sel: string) => ({ val(v?: string) { if (v === undefined) return field; if (sel === '#import-settings') field = v; return this; }, click() { if (sel === '#import-settings-btn2') clicks.push(field); } })
    };
    cctx3['window'] = cctx3;
    cctx3['lmWinGet'] = (n: string) => cctx3[n];
    cctx3['lmWinSet'] = (n: string, v: unknown) => { cctx3[n] = v; };
    vm.createContext(cctx3);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/settings/cloud-settings.js'), 'utf8'), cctx3, { filename: 'cloud-settings.js' });
    const dl = cctx3['SNEZOgarDownload'] as () => void;
    dl(); dl();
    const answer = (i: number, note: string) => { xhrs[i].status = 200; xhrs[i].response = encodeURIComponent(J({ note })); xhrs[i].onload(); };
    answer(1, 'new');
    answer(0, 'old');
    check('#146 LM-ORG-01 cloud: two downloads answered newest first: the newer is imported once, the older one\'s late answer imports nothing',
        xhrs.length === 2 && J(clicks) === J([J({ note: 'new' })]) && field === J({ note: 'new' }), J([xhrs.length, clicks]));
}
/* the cloud upload and download on www.legendmod.ml with a full or blocked storage: the account number is
 * kept for the page only and a download's user scripts are compared with nothing stored (both threw, and
 * the upload sent nothing, the download imported nothing) */
if (groups.on()) {
    const xhrs: Array<{ onload: () => void; status: number; response: string }> = [];
    const fields: Record<string, string> = { '#UserProfileID2a': '42', '#export-settings': J({ ogarioSettings: {} }) };
    const clicks: string[] = [];
    const refuse = () => { throw new Error('SecurityError'); };
    const blocked = { getItem: refuse, setItem: refuse, removeItem: refuse };
    const cctx4: Record<string, unknown> = {
        JSON, Object, String, encodeURIComponent, decodeURIComponent, unescape,
        master: { accessToken: 'tok', context: 'facebook' }, userid: 'u1', _lmOnLegendWebsite: () => true,
        /* lmUtil (utils/_namespace.js) over a blocked storage: nothing read, nothing written */
        lmUtil: { lsGet: () => null, lsSet: () => false },
        localStorage: blocked,
        toastr: { warning() { }, error() { }, info() { } }, _lmxT: (k: string) => k, confirm: () => true,
        XMLHttpRequest: class { onload = () => { }; onerror = () => { }; status = 0; response = ''; open() { } setRequestHeader() { } send() { xhrs.push(this); } },
        $: (sel: string) => ({ val(v?: string) { if (v === undefined) return fields[sel] || ''; fields[sel] = v; return this; }, click() { if (sel === '#import-settings-btn2') clicks.push(fields['#import-settings']); } })
    };
    cctx4['window'] = cctx4;
    cctx4['lmWinGet'] = (n: string) => cctx4[n];
    cctx4['lmWinSet'] = (n: string, v: unknown) => { cctx4[n] = v; };
    vm.createContext(cctx4);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/settings/cloud-settings.js'), 'utf8'), cctx4, { filename: 'cloud-settings.js' });
    let threw = '';
    try { (cctx4['SNEZOgarUpload'] as () => void)(); } catch (e) { threw += 'upload '; }
    const sent = xhrs.length;
    try { (cctx4['SNEZOgarDownload'] as () => void)(); } catch (e) { threw += 'download '; }
    const body = J({ legendSettings: { Userscript1: 'x' } });
    try { const x = xhrs[xhrs.length - 1]; x.status = 200; x.response = encodeURIComponent(body); x.onload(); } catch (e) { threw += 'answer'; }
    check('cloud with a full or blocked storage: the upload is sent, the download imports (the account number kept for the page only)',
        !threw && sent === 1 && cctx4['userid'] === '42' && J(clicks) === J([body]), J([threw, sent, cctx4['userid'], clicks]));
}
/* #223 the Daily Challenges award copy (live-game.ts cloudSync) uses the same cloud request with a deadline:
 * the request gets the timeout, a timed-out request calls back null once (its late answer calls nothing); the
 * headers (lm-auth, lm-record) are sent as given. Without a deadline the settings buttons' request is unchanged. */
if (groups.on()) {
    type FakeXhr = { onload: () => void; onerror: () => void; ontimeout: (() => void) | null; timeout: number; status: number; headers: Record<string, string> };
    const xhrs: FakeXhr[] = [];
    const cctx5: Record<string, unknown> = {
        JSON, Object, String, encodeURIComponent, decodeURIComponent, unescape,
        master: { accessToken: 'tok', context: 'facebook' }, userid: 'u1', lmUtil: { lsGet: () => '' },
        toastr: { warning() { }, error() { }, info() { } }, _lmxT: (k: string) => k, confirm: () => true,
        XMLHttpRequest: class { onload = () => { }; onerror = () => { }; ontimeout = null; timeout = 0; status = 0; response = ''; headers: Record<string, string> = {}; open() { } setRequestHeader(k: string, v: string) { this.headers[k] = v; } send() { xhrs.push(this as unknown as FakeXhr); } },
        $: () => ({ val() { return ''; }, click() { } })
    };
    cctx5['window'] = cctx5;
    cctx5['lmWinGet'] = (n: string) => cctx5[n];
    cctx5['lmWinSet'] = (n: string, v: unknown) => { cctx5[n] = v; };
    vm.createContext(cctx5);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/settings/cloud-settings.js'), 'utf8'), cctx5, { filename: 'cloud-settings.js' });
    const req = (cctx5['_lmCloudRequest'] as (m: string, h: Record<string, string>, b: string | null, cb: (x: unknown) => void, t?: number) => void);
    const got: unknown[] = [];
    req('GET', { username: 'u1', 'lm-auth': 'facebook:tok', 'lm-record': 'daily-challenges' }, null, (x) => got.push(x), 15000);
    const x0 = xhrs[0] as FakeXhr;
    if (x0.ontimeout) x0.ontimeout();
    x0.status = 200; x0.onload();
    req('GET', { username: 'u1' }, null, (x) => got.push(x));
    const x1 = xhrs[1] as FakeXhr;
    /* #232 ARCH-04: a request of the settings buttons gets the default deadline (30 s) and ends once too */
    x1.status = 200;
    if (x1.ontimeout) x1.ontimeout();
    x1.onload();
    check('#223 cloud request with a deadline: timeout set, a timed-out request calls back null once (its late answer nothing), headers as given; #232 ARCH-04: without one the default 30 s deadline, one outcome',
        x0.timeout === 15000 && got.length === 2 && got[0] === null && got[1] === null && x0.headers['lm-record'] === 'daily-challenges' && x0.headers['lm-auth'] === 'facebook:tok' &&
        x1.timeout === 30000 && typeof x1.ontimeout === 'function', J([x0.timeout, got, x0.headers, x1.timeout]));
}
/* #232 ARCH-04: the real cloud-settings.js with fake requests and an import transaction (afterImport, as settings-ui.js
 * gives it): a download answered during an import waits for that import's end (no timer, no poll) and asks and
 * imports only then; the account is checked before the wait and again when it ends (a switch or a logout imports
 * and asks nothing); a newer download ends the older one's request and wait; the consent of the import in progress
 * is its own; a refused consent strips the scripts; every request has a deadline and one outcome (a late answer
 * after the deadline imports nothing); the upload clears the legacy copies through the same bounded request */
if (groups.on()) {
    type FX = {
        onload: () => void; onabort: (() => void) | null; ontimeout: (() => void) | null; timeout: number; status: number; response: string;
        headers: Record<string, string>; method: string; body: unknown; aborted: boolean;
    };
    const xhrs: FX[] = [], timers: unknown[] = [], imports: string[] = [], asked: string[] = [], toasts: string[] = [];
    let pending = false, consentAnswer = true, field = '';
    let waiters: Array<() => void> = [];
    const c6: Record<string, unknown> = {
        JSON, Object, String, encodeURIComponent, decodeURIComponent, unescape,
        setTimeout: (fn: unknown) => { timers.push(fn); return timers.length; },
        master: { accessToken: 'tok', context: 'facebook' }, userid: 'u1', lmUtil: { lsGet: () => '' },
        toastr: { warning(m: string) { toasts.push('w:' + m); }, error(m: string) { toasts.push('e:' + m); }, info(m: string) { toasts.push('i:' + m); } },
        _lmxT: (k: string) => k,
        confirm: (m: string) => { asked.push(m); return consentAnswer; },
        XMLHttpRequest: class {
            onload = () => { }; onerror = () => { }; onabort: (() => void) | null = null; ontimeout: (() => void) | null = null; timeout = 0; status = 0; response = '';
            headers: Record<string, string> = {}; method = ''; body: unknown = null; aborted = false;
            open(m: string) { this.method = m; } setRequestHeader(k: string, v: string) { this.headers[k] = v; }
            send(b: unknown) { this.body = b; xhrs.push(this as unknown as FX); } abort() { this.aborted = true; if (this.onabort) this.onabort(); }
        },
        document: { getElementById: () => null },
        $: (sel: string) => ({
            val(v?: string) { if (v === undefined) return sel === '#export-settings' ? J({ ogarioSettings: { a: 1 } }) : field; if (sel === '#import-settings') field = v; return this; },
            click() { }
        })
    };
    c6['LM'] = { settings: {
        isImportPending: () => pending,
        afterImport: (fn: () => void) => { if (!pending) { fn(); return () => { }; } waiters.push(fn); return () => { waiters = waiters.filter((f) => f !== fn); }; },
        importSettings: () => { imports.push(J([JSON.parse(field), c6['_lmCloudConfirmedScripts']])); }
    } };
    c6['window'] = c6;
    c6['lmWinGet'] = (n: string) => c6[n];
    c6['lmWinSet'] = (n: string, v: unknown) => { c6[n] = v; };
    vm.createContext(c6);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/settings/cloud-settings.js'), 'utf8'), c6, { filename: 'cloud-settings.js' });
    const dl = c6['SNEZOgarDownload'] as () => void;
    const last = (): FX => xhrs[xhrs.length - 1]!;
    const answer = (x: FX, note: string, script?: string) => {
        x.status = 200;
        x.response = encodeURIComponent(J(script ? { note, legendSettings: { Userscript1: script } } : { note }));
        x.onload();
    };
    const release = () => { pending = false; const w = waiters; waiters = []; w.forEach((f) => f()); };
    /* a delayed import: the answer waits (no timer), its consent is not asked while the import in progress holds its own */
    pending = true;
    c6['_lmCloudConfirmedScripts'] = { Userscript9: 'mine' };
    dl(); answer(last(), 'a', 'x');
    const waited = waiters.length === 1 && !timers.length && !asked.length && !imports.length && J(c6['_lmCloudConfirmedScripts']) === J({ Userscript9: 'mine' });
    c6['_lmCloudConfirmedScripts'] = {};
    release();
    const delayedOk = waited && asked.length === 1 && imports.length === 1 && imports[0] === J([{ note: 'a', legendSettings: { Userscript1: 'x' } }, { Userscript1: 'x' }]);
    /* an account switch, then a logout, during the wait: nothing asked or imported, the switch is told */
    pending = true; dl(); answer(last(), 'b', 'y');
    c6['master'] = { accessToken: 'tok2', context: 'facebook' };
    release();
    const switchOk = asked.length === 1 && imports.length === 1 && toasts.indexOf('w:lmx.ex.cloudLoginChanged') >= 0;
    c6['master'] = { accessToken: 'tok', context: 'facebook' };
    pending = true; dl(); answer(last(), 'c');
    c6['master'] = null;
    release();
    const logoutOk = imports.length === 1;
    c6['master'] = { accessToken: 'tok', context: 'facebook' };
    /* a newer download: the older one's wait and open request end; only the newest imports, a late answer of an ended request nothing */
    pending = true;
    dl(); answer(last(), 'd1');
    const oneWaiting = waiters.length === 1;
    dl();
    const x2 = last();
    const waitEnded = waiters.length === 0;
    dl();
    const x3 = last();
    answer(x2, 'd2');
    answer(x3, 'd3');
    release();
    const newerOk = oneWaiting && waitEnded && x2.aborted && !x3.aborted && imports.length === 2 && (JSON.parse(imports[1]!) as [{ note: string }])[0].note === 'd3';
    /* the deadline: 30 s, then the network error once; the late answer imports nothing */
    dl();
    const x4 = last();
    if (x4.ontimeout) x4.ontimeout();
    answer(x4, 'late');
    const timeoutOk = x4.timeout === 30000 && imports.length === 2 && toasts.filter((t) => t === 'e:lmx.ex.cloudLoadNetwork').length === 1;
    /* a refused consent: the scripts are taken out of the import, no consent kept */
    consentAnswer = false;
    dl(); answer(last(), 'e', 'z');
    const refusedImp = imports.length === 3 ? JSON.parse(imports[2]!) as [{ note: string; legendSettings: Record<string, unknown> }, Record<string, unknown>] : null;
    const refusedOk = !!refusedImp && refusedImp[0].note === 'e' && !('Userscript1' in refusedImp[0].legendSettings) && J(refusedImp[1]) === J({});
    consentAnswer = true;
    /* the upload: its legacy copy cleared through the same request, with the deadline */
    const nBefore = xhrs.length;
    (c6['SNEZOgarUpload'] as () => void)();
    const up = last();
    up.status = 200; up.onload();
    const clear = xhrs.length === nBefore + 2 ? last() : null;
    const uploadOk = up.method === 'POST' && up.headers['lm-auth'] === 'facebook:tok' && up.timeout === 30000 && !!clear && clear.method === 'POST' &&
        clear.headers['password'] === 'LMSettings' && clear.headers['username'] === 'u1' && clear.body === '{}' && clear.timeout === 30000 && toasts.indexOf('i:lmx.ex.cloudSaved') >= 0;
    check('#232 ARCH-04 cloud download: waits for the import (no poll), account checked before and after the wait, newer download ends the older, deadline and one outcome, consent isolated, refused consent strips scripts; upload clears legacy copies with a deadline',
        delayedOk && switchOk && logoutOk && newerOk && timeoutOk && refusedOk && uploadOk,
        J({ delayedOk, switchOk, logoutOk, newerOk, timeoutOk, refusedOk, uploadOk, imports, toasts }));
}
/* #232 ARCH-07: the real lmStateCell (lib-guard.js) and the identity cells (agar-identity.js): a set made while the
 * cell notifies is applied at once but told after the change in progress, so every listener and the event see the
 * changes in generation order; the same value and a refused step tell nothing; a listener removed during a change
 * still gets that one, not the next; a throwing listener stops nobody; a listener that keeps setting ends after
 * 32 changes (refused, counted); the window identity names (accessors over the cells) keep the order too */
if (groups.on()) {
    type Cell = { get(): unknown; set(v: unknown, why: string): boolean; onChange(fn: (v: unknown, p: unknown, w: string) => void): () => void; readonly generation: number };
    const counts: Record<string, number> = {}, evs: unknown[] = [];
    const c7: Record<string, unknown> = { console: { warn() { }, log() { } }, Date, Object, Array, String, Number, isFinite };
    c7['window'] = c7;
    c7['lmCounters'] = { inc(n: string) { counts[n] = (counts[n] || 0) + 1; } };
    c7['LMEvents'] = { _has: () => true, emit: (_n: string, d: { value: unknown; from: unknown; generation: number }) => { evs.push([d.value, d.from, d.generation]); } };
    vm.createContext(c7);
    vm.runInContext(sourcePaths.readStateTable() + '\nwindow.lmStateCell = lmStateCell;\n', c7);
    const mk = c7['lmStateCell'] as (n: string, init: unknown, o?: Record<string, unknown>) => Cell;
    /* nested set, ordering, the event, synchronous value inside the listener */
    const n = mk('t.nested', 0, { event: 'lmTestCell' });
    const a: unknown[] = [], cSeen: unknown[] = [];
    let inside: unknown = null;
    n.onChange((v, p) => { a.push([v, p]); });
    n.onChange((v) => { if (v === 1) { n.set(2, 'nested'); inside = [n.get(), n.generation]; } });
    n.onChange((v, p) => { cSeen.push([v, p, n.get()]); });
    const outer = n.set(1, 'outer');
    const nestedOk = outer && J(a) === J([[1, 0], [2, 1]]) && J(cSeen) === J([[1, 0, 2], [2, 1, 2]]) && J(evs) === J([[1, 0, 1], [2, 1, 2]]) &&
        J(inside) === J([2, 2]) && n.get() === 2 && n.generation === 2;
    /* the same value: no change, nothing told */
    const told = a.length;
    const sameOk = n.set(2, 'again') === false && a.length === told && n.generation === 2;
    /* a refused step (table) during a notification: false, counted, nothing told */
    const tb = mk('t.table', 'a', { table: [['a', 'go', 'b'], ['b', 'go', 'c']] });
    const tSeen: unknown[] = [];
    let refusedInner: unknown = null;
    tb.onChange((v) => { if (v === 'b') refusedInner = tb.set('z', 'bad'); });
    tb.onChange((v) => { tSeen.push(v); });
    const refusedBefore = counts['stateCellRefused'] || 0;
    tb.set('b', 'go');
    const rejectOk = refusedInner === false && J(tSeen) === J(['b']) && tb.get() === 'b' && (counts['stateCellRefused'] || 0) === refusedBefore + 1;
    /* a listener removed during a change still gets it, not the next; a throwing listener stops nobody */
    const r = mk('t.remove', 0);
    const rSeen: unknown[] = [], after: unknown[] = [];
    let offC: () => void = () => { };
    r.onChange((v) => { if (v === 1) { offC(); r.set(2, 'nested'); } });
    r.onChange(() => { throw new Error('listener'); });
    offC = r.onChange((v) => { rSeen.push(v); });
    r.onChange((v) => { after.push(v); });
    r.set(1, 'outer');
    const removeOk = J(rSeen) === J([1]) && J(after) === J([1, 2]) && r.get() === 2;
    /* bounded: a listener that always sets again ends after 32 changes; the cell works after it */
    const p = mk('t.pingpong', 0);
    let calls = 0;
    p.onChange((v) => { calls++; p.set((v as number) + 1, 'again'); });
    const refusedB = counts['stateCellRefused'] || 0;
    p.set(1, 'start');
    const boundOk = p.get() === 32 && calls === 32 && (counts['stateCellRefused'] || 0) === refusedB + 1;
    const fresh: unknown[] = [];
    const p2 = mk('t.after', 0);
    p2.onChange((v) => { fresh.push(v); });
    p2.set(7, 'x');
    /* the identity cells: a listener that writes the window name again (a consumer re-entering through the accessor) */
    vm.runInContext(sourcePaths.readIdentityOwner(), c7);
    const idSet = c7['lmIdentitySet'] as ((p: Record<string, unknown>, why: string) => string[]) & { store: Record<string, Cell> | null };
    const store = idSet.store;
    const idSeen: unknown[] = [];
    let idOk = false;
    if (store) {
        store['agarioUID']!.onChange((v) => { if (v === 'u3') c7['agarioUID'] = 'u4'; });
        store['agarioUID']!.onChange((v, prev) => { idSeen.push([v, prev]); });
        const changed = idSet({ agarioUID: 'u3', agarioEncodedUID: '' }, 'test');
        idOk = J(changed) === J(['agarioUID']) && c7['agarioUID'] === 'u4' && J(idSeen) === J([['u3', ''], ['u4', 'u3']]) &&
            (c7['agarioUID'] = null, c7['agarioUID'] === '');
    }
    check('#232 ARCH-07 lmStateCell re-entrant sets: told in generation order (listeners and event), same value and refused step tell nothing, removed/throwing listeners, bounded at 32, identity accessors keep the order',
        nestedOk && sameOk && rejectOk && removeOk && boundOk && J(fresh) === J([7]) && idOk,
        J({ nestedOk, sameOk, rejectOk, removeOk, boundOk, fresh, idOk, a, cSeen, evs, idSeen, counts }));
}

// ── #253 A2-V02: lmIdentitySet writes a multi-name identity (a new account: UID and encoded UID; a logout: four names)
//    name by name, so only a synchronous listener of one identity cell could see the other names not written yet.
//    No page script has one: the cells carry no LMEvents event, no registered source but agar-identity.ts reaches
//    their store, and once the call returns every name holds the new tuple
if (groups.on()) {
    const c8: Record<string, unknown> = { console: { warn() { }, log() { } }, Date, Object, Array, String, Number, isFinite };
    c8['window'] = c8;
    vm.createContext(c8);
    vm.runInContext(sourcePaths.readStateTable() + '\nwindow.lmStateCell = lmStateCell;\n', c8);
    type Mk = ((n: string, init: unknown, o?: { event?: string }) => unknown) & { _event?: unknown };
    const realMk = c8['lmStateCell'] as Mk, made: Array<[string, string | undefined]> = [];
    const wrapMk: Mk = (n, init, o) => { made.push([n, o && o.event]); return realMk(n, init, o); };
    wrapMk._event = realMk._event;
    c8['lmStateCell'] = wrapMk;
    Object.assign(c8, { agarioUID: 'OLDACCOUNT01', agarioEncodedUID: 'enc-old', agarioProfileName: 'Old', loggedIn: true });
    vm.runInContext(sourcePaths.readIdentityOwner(), c8);
    const idSet8 = c8['lmIdentitySet'] as (p: Record<string, unknown>, why: string) => string[];
    const tuple = () => J([c8['agarioUID'], c8['agarioEncodedUID'], c8['agarioProfileName'], c8['loggedIn']]);
    idSet8({ agarioUID: 'NEWACCOUNT02', agarioEncodedUID: '', loggedIn: false }, 'test');
    const afterSwitch = tuple();
    idSet8({ agarioUID: '', agarioEncodedUID: '', agarioProfileName: '', loggedIn: false }, 'logout');
    const afterLogout = tuple();
    const reg = (JSON.parse(fs.readFileSync(path.join(root, 'developers/typescript.sources.json'), 'utf8')) as { sources: Array<{ source: string }> }).sources;
    const texts = reg.map((e) => e.source).filter((s) => fs.existsSync(path.join(root, s))).map((s) => [s, fs.readFileSync(path.join(root, s), 'utf8')] as const);
    const reach = texts.filter(([s, t]) => !/agar-identity\.ts$/.test(s) &&
        /lmIdentitySet\.store|['"]identity\.(agarioUID|agarioEncodedUID|agarioID|agarioProfileName|expandingLandUID|loggedIn)['"]/.test(t)).map(([s]) => s);
    const idCells = made.filter((m) => m[0].indexOf('identity.') === 0);
    check('#253 A2-V02: the identity cells have no event and no page source but agar-identity.ts reaches their store (no listener can see a half-written account); after a switch and a logout every name holds the new tuple',
        idCells.length === 12 && idCells.every((m) => m[1] === undefined) && reach.length === 0 &&
        afterSwitch === J(['NEWACCOUNT02', '', 'Old', false]) && afterLogout === J(['', '', '', false]),
        J({ idCells, reach, afterSwitch, afterLogout }));
    /* #253 ROOT-A11-08: lmSettingsOverride / lmSettingsClearOverrides write the live value without lmSettingMirror (the
     * copy on window.ogario, the connection object). That copy is read by no page source for any gameplay setting
     * but autoZoom (the gamepad add-on), which no owner holds; so a held key's stale copy changes nothing */
    const keyRe = new RegExp('\\b(?:ogario|legendmod)\\.(' + Object.keys(D).join('|') + ')\\b(?!\\s*\\()', 'g');
    const mirrorUse: string[] = [];
    texts.forEach(([s, t]) => { let m: RegExpExecArray | null; keyRe.lastIndex = 0; while ((m = keyRe.exec(t))) mirrorUse.push(m[1] + '@' + s); });
    const heldSrc = texts.filter(([, t]) => /lmSettingsOverride\(/.test(t)).map(([, t]) => t).join('\n');
    check('#253 ROOT-A11-08: no page source reads a gameplay setting through window.ogario / legendmod but autoZoom, and no override owner holds autoZoom: the override layer skipping the ogario copy has no effect',
        mirrorUse.length > 0 && mirrorUse.every((u) => u.indexOf('autoZoom@') === 0) && !/autoZoom/.test(heldSrc) && /lmSettingsOverride\('autoplay'/.test(heldSrc),
        J({ mirrorUse }));
}

// ── the big minimap (settings-theme.js lmToggleBigMinimap) is temporary and no theme value (#253 ROOT-A11-03):
//    only the effective geometry (lmMiniMapW / lmMiniMapTop, what draws and sizes the minimap) is enlarged,
//    defaultSettings and its ogario mirror keep the chosen width and top; the theme applied again (setTheme ->
//    setMiniMap: a Theme workshop preset, a sync pull, an Undo) with that width keeps it, another width (a
//    preset, an import) or the width slider (setMiniMapWidth) ends it; turning it off gives the chosen width back
if (groups.on()) {
    const dsT: Record<string, unknown> = { miniMapWidth: 222, miniMapTop: 22 };
    const ogT: Record<string, unknown> = { miniMapWidth: 222 };
    const store: Record<string, string> = {};
    const boxes: Array<Record<string, unknown>> = [];
    const bctx = vm.createContext({
        defaultSettings: dsT, ogario: ogT, application: null,
        window: { innerWidth: 1600, innerHeight: 900, localStorage: { setItem(k: string, v: string) { store[k] = v; } } },
        $: Object.assign(() => ({ css(o: Record<string, unknown>) { boxes.push(o); } }), { extend: Object.assign }), document: { getElementById: () => null }
    });
    /* a member the source may lack (the old code had no effective geometry; the new one no _lmThemeKept): none */
    const optM = (n: string): string => { try { return mainAst.symbol(n) + ',\n'; } catch (e) { return ''; } };
    const BT = vm.runInContext('({\n' + optM('_lmThemeKept') + optM('lmMiniMapW') + optM('lmMiniMapTop') + optM('_lmMiniMapFit') +
        mainAst.symbol('saveThemeSettings') + ',\n' + mainAst.symbol('_lmHudKeep') + ',\n_lmHudKept: null,\n' + mainAst.symbol('lmToggleBigMinimap') + ',\n' +
        mainAst.symbol('Settings/setMiniMap') + ',\n' + mainAst.symbol('setMiniMapWidth') +
        ',\nsetMiniMapFont() { }, setGameFilter() { }, setMiniMapSectorsOpacity() { }, _lmThemeLoadPending: false })', bctx) as {
        saveThemeSettings(): void; lmToggleBigMinimap(): void; setMiniMap(): void; setMiniMapWidth(): void;
        lmMiniMapW?: () => number; lmMiniMapTop?: () => number; _lmMiniBigW?: number;
    };
    /* the drawn geometry: the effective accessors (the old code drew defaultSettings), and the minimap box */
    const geo = (): unknown[] => {
        const box = boxes[boxes.length - 1] || {};
        return [BT.lmMiniMapW ? BT.lmMiniMapW() : dsT['miniMapWidth'], BT.lmMiniMapTop ? BT.lmMiniMapTop() : dsT['miniMapTop'], box['width'], box['height'],
            dsT['miniMapWidth'], dsT['miniMapTop'], ogT['miniMapWidth']];
    };
    const savedW = (): unknown => { BT.saveThemeSettings(); const t = JSON.parse(store['ogarioThemeSettings']) as Record<string, unknown>; return [t['miniMapWidth'], t['miniMapTop']]; };
    BT.lmToggleBigMinimap();
    const on = geo();
    BT.setMiniMap();
    const reapplied = geo();
    const saved1 = savedW();
    BT.lmToggleBigMinimap();
    const off = geo();
    BT.lmToggleBigMinimap();
    dsT['miniMapWidth'] = 300;
    BT.setMiniMapWidth();
    const slid = geo();
    const saved2 = savedW();
    BT.lmToggleBigMinimap();
    const on2 = geo();
    dsT['miniMapWidth'] = 250;
    BT.setMiniMap();
    const preset = geo();
    check('#253 ROOT-A11-03 big minimap: only the effective geometry is enlarged (400/40 drawn, defaultSettings and ogario keep 222/22), the theme applied again keeps it, the save writes 222; off gives 222 back; the slider ends it (300); another theme width ends it',
        J(on) === J([400, 40, 400, 440, 222, 22, 222]) && J(reapplied) === J(on) && J(saved1) === J([222, 22]) &&
        J(off) === J([222, 22, 222, 244, 222, 22, 222]) && J(slid) === J([300, 30, 300, 330, 300, 30, 222]) && J(saved2) === J([300, 30]) &&
        J(on2) === J([540, 54, 540, 594, 300, 30, 222]) && J(preset) === J([250, 25, 250, 275, 250, 25, 222]) && !BT._lmMiniBigW,
        J({ on, reapplied, saved1, off, slid, saved2, on2, preset }));
}

// ── Settings > Voice (modules/voice/voice-chat.js, run as built): the prefix is kept within the 32
//    characters the settings export carries (LM_EXPORT_KEYS); a longer one made the export fail
if (groups.on()) {
    const vls = makeStorage();
    vls.setItem('prefix', 'p'.repeat(40));
    const vals: Record<string, unknown> = {}, on: Record<string, () => void> = {};
    const jq = (sel: unknown): Record<string, unknown> => {
        const o: Record<string, unknown> = { length: 1 };
        for (const m of ['append', 'mousedown', 'click', 'css', 'is', 'change']) o[m] = () => o;
        o['val'] = (v?: unknown) => { if (v === undefined) return vals[String(sel)]; vals[String(sel)] = v; return o; };
        o['blur'] = (f: () => void) => { on[String(sel)] = f; return o; };
        return o;
    };
    const vctx = vm.createContext({ localStorage: vls, $: jq, console, MutationObserver: class { observe() { } disconnect() { } }, setTimeout });
    vctx['window'] = vctx;
    vctx['document'] = { getElementById: (id: string) => (id === 'message-box' ? {} : null), body: null };
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/voice/voice-chat.js'), 'utf8'), vctx, { filename: 'voice-chat.js' });
    const atLoad = vls.getItem('prefix');
    vals['#voice-prefix'] = 'q'.repeat(50);
    vals['#voice-lang'] = 'en-US';
    if (on['#voice-prefix']) on['#voice-prefix']();
    const typed = vls.getItem('prefix');
    let exported = '';
    try { exported = String((vm.runInContext('lmExportExtras', ctx) as (s: unknown, strict: boolean) => Record<string, unknown>)(vls, true)['prefix']); } catch (e) { exported = 'threw'; }
    check('voice prefix: a stored or typed prefix over 32 characters is kept at 32, so the settings export carries it (it failed)',
        atLoad === 'p'.repeat(32) && typed === 'q'.repeat(32) && exported === 'q'.repeat(32), J([atLoad && atLoad.length, typed && typed.length, exported]));
}

// ── the Theme tab's auto-save (app-theme-controls.js setThemeMenu, run as built): a change still waiting
//    for it when the page is left or reloaded is saved (pagehide), as the Settings tab's and the Hotkeys window's
if (groups.on()) {
    const a = main.indexOf('var _lmThemeSaveT'), b = main.indexOf("$('#theme').append(", a);
    let saves = 0, onInput: (() => void) | null = null;
    const page: Array<() => void> = [], timers: Array<() => void> = [];
    const St: Record<string, unknown> = { saveThemeSettings() { saves++; } };
    const tctx = vm.createContext({
        Settings: St, document: {}, lmT: (k: string) => k,
        $: () => ({ on(_ev: string, _sel: string, fn: () => void) { onInput = fn; } }),
        setTimeout: (f: () => void) => timers.push(f), clearTimeout() { },
        window: { addEventListener(t: string, f: () => void) { if (t === 'pagehide') page.push(f); } }
    });
    if (a > 0 && b > a) vm.runInContext(main.slice(a, b), tctx);
    const input = () => { if (onInput) onInput(); };
    input();
    page.forEach((f) => f());
    check('theme tab: a change waiting for its auto-save is saved when the page is left or reloaded (pagehide), once', saves === 1 && page.length === 1, saves);
    page.forEach((f) => f());
    input();
    (St['_lmThemeSaveCancel'] as () => void)();
    page.forEach((f) => f());
    check('theme tab: nothing pending, or the wait cancelled (Restore theme): the page leaving saves nothing', saves === 1, saves);
}

/* #146 B58 (theme sync): the real theme-sync.js answers a Legend frame's 'lm-theme-ready' with the
 * theme. The ask limit is per 10 s window, not for the frame's whole life: a frame that reloaded
 * 51 times, or navigated to another Legend origin, is answered again and later sends go to its
 * current origin. A burst is still cut at 50. */
if (groups.on()) {
    let now = 1000;
    const onMsg: Array<(e: unknown) => void> = [];
    const tCtx: Record<string, unknown> = {
        console, URL, Date: { now: () => now },
        location: { href: 'https://www.legendmod.ml/play.html', origin: 'https://www.legendmod.ml', protocol: 'https:' },
        LM: { theme: { ORIGINS: ['https://www.legendmod.ml', 'https://jimboy3100.github.io'], themeData: () => ({ pc: '#fff' }), themeUrl: (u: string) => u } },
        document: { addEventListener() { }, documentElement: { style: { setProperty() { } } } },
        addEventListener: (t: string, f: (e: unknown) => void) => { if (t === 'message') onMsg.push(f); },
        setTimeout: () => 0, clearTimeout() { },
        lmWinGet: () => undefined, lmWinSet() { }
    };
    tCtx['window'] = tCtx;
    vm.createContext(tCtx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'modules', 'theme', 'theme-sync.js'), 'utf8'), tCtx, { filename: 'theme-sync.js' });
    const sent: string[] = [];
    const peer = { closed: false, postMessage: (_m: unknown, o: string) => { sent.push(o); } };
    const ask = (origin: string) => onMsg.forEach((f) => f({ data: { type: 'lm-theme-ready' }, source: peer, origin }));
    for (let i = 0; i < 50; i++) { now += 20000; ask('https://www.legendmod.ml'); }
    now += 20000; ask('https://jimboy3100.github.io');           /* the 51st, after a navigation */
    const answered51 = sent.length === 51 && sent[50] === 'https://jimboy3100.github.io';
    const iframe = { contentWindow: peer, src: '' };
    (tCtx['LM'] as { theme: { themeSend(f: unknown): void } }).theme.themeSend(iframe);
    const sendsToNew = sent[sent.length - 1] === 'https://jimboy3100.github.io';
    const burstStart = sent.length;
    now += 20000;
    for (let i = 0; i < 60; i++) ask('https://jimboy3100.github.io');
    const burst = sent.length - burstStart;
    check('#146 B58 (theme sync): the 51st theme ask of a frame (after a navigation) is answered and later sends go to its new origin; a burst is still cut at 50',
        answered51 && sendsToNew && burst === 50, JSON.stringify({ answered51, sendsToNew, burst, n: sent.length }));
}

/* #146 LM-MED-HUD-ESC: the real onKey of hudeditor-ui.js with a dirty draft: a held Esc (repeat) never
 * confirms the discard, a second press within 3 s does, and an edit after the warning warns again */
if (groups.on()) {
    const heSrc = fs.readFileSync(path.join(root, 'LMexpress', 'modules', 'hudeditor-ui.js'), 'utf8');
    const onKeySrc = sourceAst.symbols(heSrc, 'hudeditor-ui.js').symbol('onKey');
    const hCtx: Record<string, unknown> = { now: 10000, draftSig: 'A', warns: 0, closes: 0 };
    vm.createContext(hCtx);
    /* W: the page without the window stack (the close key is Escape, #233) */
    vm.runInContext('var escAt = 0, escSig = "", selected = "", W = {}, Date = { now: function () { return now; } };\n' +
        'function isOpen() { return true; } function inFront() { return false; } function sig() { return draftSig; }\n' +
        'function dirty() { return draftSig !== "base"; } function t(k) { return k; } function toast() { warns++; }\n' +
        'function close() { closes++; } function done() { } function nudge() { } function scaleBy() { }\n' + onKeySrc, hCtx, { filename: 'hudeditor-ui.js#onKey' });
    const esc = (at: number, repeat: boolean) => { hCtx['now'] = at; (hCtx['onKey'] as (e: unknown) => void)({ type: 'keydown', key: 'Escape', repeat, target: null, stopPropagation() { }, preventDefault() { } }); return hCtx['warns'] + '/' + hCtx['closes']; };
    const seq = [esc(10000, false), esc(10300, true), esc(10400, true)];
    hCtx['draftSig'] = 'B';                                        /* a new edit after the warning */
    seq.push(esc(10600, false), esc(11000, false));
    check('#146 LM-MED-HUD-ESC (hudeditor-ui onKey): a held Esc does not discard the draft, an edit after the warning warns again, a fresh second press discards',
        seq.join(',') === '1/0,1/0,1/0,2/0,2/1', seq.join(','));
}

/* #219 HUD layouts on a smaller screen: a box the screen keeps smaller than its saved size (clampEntry, a layout made on
 * a bigger screen) is resized from the size it is drawn at (the real scaleBy / startDrag of hudeditor-ui.js): from the
 * saved size a smaller step showed nothing and computed a rect too big (the box jumped). A boosted box (phone minimap
 * tap) still starts from its saved size, and a move keeps the saved size */
if (groups.on()) {
    const hs = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress', 'modules', 'hudeditor-ui.js'), 'utf8'), 'hudeditor-ui.js');
    const sCtx: Record<string, unknown> = {};
    vm.createContext(sCtx);
    vm.runInContext('var core = { S_MIN: 0.3, S_MAX: 3 }, cur = null, got = [], drag = null, panel = { style: {} }, M = null;\n' +
        'function byId(id) { return { id: id }; } function measure() { return M; } function entry() { return cur; }\n' +
        'function positioned(id, r, s) { return { r: r, s: s }; } function setEntry(id, e) { got.push(e); } function update() { }\n' +
        'function select() { } function otherRects() { return []; } function heUiNeed(v) { return v; }\n' +
        ['baseScale', 'scaleBy', 'startDrag'].map((n) => hs.symbol(n)).join('\n'), sCtx, { filename: 'hudeditor-ui.js#scaleBy' });
    const box = { left: 100, top: 50, width: 80, height: 160 };
    const run = (drawn: number, saved: number, how: string): { s: number; w: number } => {
        sCtx['M'] = { main: box, union: box, scale: drawn }; sCtx['cur'] = { h: 'r', x: 10, v: 't', y: 10, s: saved }; sCtx['got'] = [];
        if (how === 'smaller') { vm.runInContext('scaleBy("leaderboard", 1 / 1.1)', sCtx); const g = (sCtx['got'] as Array<{ s: number; r: { width: number } }>)[0]!; return { s: g.s, w: Math.round(g.r.width) }; }
        vm.runInContext('startDrag({ button: 0, pointerId: 1, clientX: 0, clientY: 0, preventDefault() { }, stopPropagation() { }, currentTarget: { setPointerCapture() { }, classList: { contains() { return false; } } } }, { id: "leaderboard" }, ' + J(how) + ')', sCtx);
        return { s: vm.runInContext('drag.s0', sCtx) as number, w: 0 };
    };
    const r = { clamped: run(0.8, 1.5, 'smaller'), boosted: run(3, 1.5, 'smaller'), sizeDrag: run(0.8, 1.5, 'size'), moveDrag: run(0.8, 1.5, 'move') };
    check('#219 HUD editor: a box drawn smaller than its saved size (smaller screen) is resized from its drawn size (- and the corner drag); a boosted box from its saved size; a move keeps the saved size',
        r.clamped.s === 0.73 && r.clamped.w === 73 && r.boosted.s === 1.36 && r.sizeDrag.s === 0.8 && r.moveDrag.s === 1.5, J(r));
}

/* a resize or rotation during a box drag of the HUD editor (the real onResize / endDrag of hudeditor-ui.js) ends the drag:
 * its start (drag.m) was measured in the old viewport, and the next move placed the box from it (the touch editor's #79) */
if (groups.on()) {
    const hs = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress', 'modules', 'hudeditor-ui.js'), 'utf8'), 'hudeditor-ui.js');
    const rCtx: Record<string, unknown> = {};
    vm.createContext(rCtx);
    vm.runInContext('var drag = { comp: { id: "leaderboard" }, id: 1, m: {} }, frames = {}, panel = { style: { opacity: ".55" } }, refreshed = 0;\n' +
        'var HE = { refreshNow: function () { refreshed++; } };\n' +
        'function isOpen() { return true; } function placeFrames() { } function renderList() { } function clampPanel() { } function dockPanel() { }\n' +
        'function guides() { } function update() { } function heUiNeed(v) { return v; }\n' +
        ['endDrag', 'onResize'].map((n) => hs.symbol(n)).join('\n') + '\nonResize();', rCtx, { filename: 'hudeditor-ui.js#onResize' });
    const got = vm.runInContext('[drag === null, panel.style.opacity, refreshed].join(",")', rCtx) as string;
    check('HUD editor: a resize or rotation mid-drag ends the box drag (its start was measured in the old viewport)', got === 'true,,1', got);
}

/* the touch controls editor's Save (the real close of LMmobile-editor.js): a refused write keeps the editor open with the
 * edits (it closed and the edits were gone), and a named layout loaded in the dialog becomes the active one with the Save
 * (#77 deferred it from the Load to the Save, which never recorded it: the dialog kept the old one's check mark and its
 * name in the Save as field, so Save as overwrote that layout); Cancel records nothing */
if (groups.on()) {
    const edJs2 = fs.readFileSync(path.join(root, 'LMmobile', 'LMmobile-editor.js'), 'utf8');
    const es = sourceAst.symbols(edJs2, 'LMmobile-editor.js');
    const L = { controls: { split: { cx: 0.5, cy: 0.5, s: 1 } } }, N = { landscape: null, portrait: null };
    type EdClose = { active: unknown; current: string; open: boolean; removed: number; work: boolean; loaded: unknown };
    const closeRun = (keep: boolean, saveOk: boolean): EdClose => {
        const c: Record<string, unknown> = {};
        vm.createContext(c);
        vm.runInContext('var editing = true, ORIENTS = ["landscape", "portrait"], orient = "landscape", loadedName = "B", saveOk = ' + saveOk + ', removed = 0;\n' +
            'var store = { current: { landscape: null, portrait: null }, named: { A: ' + J(N) + ', B: ' + J(N) + ' }, active: "A" }, work = { landscape: ' + J(L) + ', portrait: null };\n' +
            'var ov = { parentNode: { removeChild: function () { removed++; } } }, bar = {}, layDlg = null, px = {}, sel = null, drag = null;\n' +
            'function cleanLayout(l) { return l ? JSON.parse(JSON.stringify(l)) : null; } function edNeed(v) { return v; } function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }\n' +
            'function save() { return saveOk; } function toast() { } function T(k) { return k; } function clearDragState() { } function onResize() { } function syncHook() { }\n' +
            'var W = { removeEventListener: function () { } }, D = { removeEventListener: function () { }, body: { classList: { remove: function () { } } } };\n' +
            'var H = { controls: function () { return {}; }, syncMultibox: function () { }, reposition: function () { } };\n' + es.symbol('/close') +
            '\nclose(' + keep + ');', c, { filename: 'LMmobile-editor.js#close' });
        return vm.runInContext('({ active: store.active, current: JSON.stringify(store.current.landscape), open: editing, removed: removed, work: !!work, loaded: loadedName })', c) as EdClose;
    };
    const r = { saved: closeRun(true, true), refused: closeRun(true, false), cancel: closeRun(false, true) };
    const loadSets = /loadedName = n;/.test(es.symbol('/showLayouts'));
    check('touch controls editor Save: a refused write keeps the editor open with the edits and the stored layouts as they were; a named layout loaded in the dialog is the active one after the Save, not after a Cancel',
        r.saved.active === 'B' && r.saved.current === J(L) && r.saved.open === false && r.saved.loaded === null &&
        r.refused.active === 'A' && r.refused.current === 'null' && r.refused.open === true && r.refused.removed === 0 && r.refused.work === true &&
        r.cancel.active === 'A' && r.cancel.open === false && r.cancel.loaded === null && loadSets, J({ r, loadSets }));
}

/* #146 LM-ORG-05: an explicit user choice equal to a forced override updates held.user and survives override clear */
if (groups.on()) {
    const run = (code: string) => vm.runInContext(code, ctx) as unknown;
    const stored = () => JSON.parse(ctx.localStorage.getItem('ogarioSettings')!) as Record<string, unknown>;
    const origCustomSkins = S['customSkins'];
    const setSettingsApp = vm.runInContext('({\n' + ss + '\n saveSettings: application.saveSettings, _lmChoiceSync: application._lmChoiceSync || function () {}, _lmOptionUi() {}, _lmSliderCb: {} })', ctx) as AppMenuObj;
    S['customSkins'] = true;
    app.saveSettings(S, 'ogarioSettings');
    run("lmSettingsOverride('autoplay', { customSkins: false })");
    run("lmSettingSet('customSkins', false, 'user')");
    const savedViaSetter = stored()['customSkins'];
    run("lmSettingsClearOverrides('autoplay')");
    const afterViaSetter = S['customSkins'];

    S['customSkins'] = true;
    app.saveSettings(S, 'ogarioSettings');
    run("lmSettingsOverride('autoplay', { customSkins: false })");
    setSettingsApp.setSettings('customSkins', false);
    const savedViaApp = stored()['customSkins'];
    run("lmSettingsClearOverrides('autoplay')");
    const afterViaApp = S['customSkins'];

    S['customSkins'] = origCustomSkins;
    app.saveSettings(S, 'ogarioSettings');
    check('#146 LM-ORG-05: explicit lmSettingSet or setSettings matching a forced override persists and survives clear',
        savedViaSetter === false && afterViaSetter === false && savedViaApp === false && afterViaApp === false,
        J([savedViaSetter, afterViaSetter, savedViaApp, afterViaApp]));
}

/* #222 Legend 3D: one setting, 3D Graphics (graphics3d), off by default, owned by the graphics
 * section and read by the renderer; written by lmSettingSet, saved with the others, loaded back, a
 * wrong value refused (the choice stays) */
if (groups.on()) {
    const run = (code: string) => vm.runInContext(code, ctx) as unknown;
    const stored = () => JSON.parse(ctx.localStorage.getItem('ogarioSettings')!) as Record<string, unknown>;
    const keep = S['graphics3d'];
    const reg = D['graphics3d'] === false && !!SCH['graphics3d'] && SCH['graphics3d'].owner === 'graphics' &&
        (SCH['graphics3d'].consumers || []).indexOf('render-pixi-cells') >= 0 && V('graphics3d', true) === true && V('graphics3d', 'yes') === undefined;
    const set = run("lmSettingSet('graphics3d', true, 'user')") === true && S['graphics3d'] === true;
    const saved = stored()['graphics3d'] === true;
    S['graphics3d'] = false;
    app.loadSettings();
    const loaded = S['graphics3d'] === true;
    const refused = run("lmSettingSet('graphics3d', 'yes', 'test', false)") === false && S['graphics3d'] === true;
    S['graphics3d'] = keep;
    app.saveSettings(S, 'ogarioSettings');
    check('#222 3D Graphics: one setting (graphics3d), off by default, owner graphics; lmSettingSet writes and saves it, a load brings it back, a wrong value is refused',
        reg && set && saved && loaded && refused, J({ reg, set, saved, loaded, refused }));
}

/* #146 LM-ORG-07: rollbackHistory is transactional across domains and history store failure */
if (groups.on()) {
    const backing = new Map<string, string>();
    let failSetKey = '';
    let failRemoveKey = '';
    const ls: Storage = {
        get length() { return backing.size; },
        key(i: number) { return Array.from(backing.keys())[i] ?? null; },
        clear() { backing.clear(); },
        getItem(k: string) { return backing.has(k) ? backing.get(k)! : null; },
        setItem(k: string, v: string) { if (k === failSetKey) throw new Error('QuotaExceededError'); backing.set(k, String(v)); },
        removeItem(k: string) { if (k === failRemoveKey) throw new Error('SecurityError'); backing.delete(k); }
    };
    const rCtx: Record<string, unknown> = {
        localStorage: ls,
        defaultmapsettings: { showGrid: true },
        defaultSettings: { borderGlowSize: 20 },
        hotkeys: { Q: 'hk-split' },
        LM_SETTINGS_DEFAULTS: { showGrid: true },
        LM_THEME_DEFAULTS: { borderGlowSize: 10 },
        lmThemeValue: (_k: string, v: unknown) => v,
        location: { origin: 'https://www.legendmod.ml' },
        console, JSON, Object, Array, Math, Date, Number, String, Boolean, RegExp, Error, setTimeout, clearTimeout
    };
    rCtx['window'] = rCtx;
    rCtx['lmWinGet'] = (n: string) => rCtx[n];
    rCtx['lmWinSet'] = (n: string, v: unknown) => { rCtx[n] = v; };
    vm.createContext(rCtx);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/settings/settings-io.js'), 'utf8'), rCtx, { filename: 'settings-io.js' });
    const io = (rCtx['LM'] as { settings: { rollbackHistory(id: string): boolean } }).settings;
    const seed = () => {
        ls.setItem('ogarioSettings', J({ showGrid: true }));
        ls.setItem('ogarioThemeSettings', J({ borderGlowSize: 20 }));
        ls.setItem('ogarioHotkeys', J({ Q: 'hk-split' }));
        ls.setItem('lmSettingsHistory', J([
            { id: 'r1', t: Date.now(), bag: 'ogarioHotkeys', diff: { Q: ['hk-feed', 'hk-split'] } },
            { id: 'r2', t: Date.now() - 1000, bag: 'ogarioSettings', diff: { showGrid: [false, true] } }
        ]));
        (rCtx['defaultmapsettings'] as Record<string, unknown>)['showGrid'] = true;
        rCtx['hotkeys'] = { Q: 'hk-split' };
    };
    seed();
    failSetKey = 'ogarioHotkeys';
    const resKeyFail = io.rollbackHistory('r2');
    failSetKey = '';
    const keyFailClean = !resKeyFail &&
        (JSON.parse(ls.getItem('ogarioSettings')!) as Record<string, unknown>)['showGrid'] === true &&
        (rCtx['defaultmapsettings'] as Record<string, unknown>)['showGrid'] === true &&
        (JSON.parse(ls.getItem('lmSettingsHistory')!) as unknown[]).length === 2;

    seed();
    failRemoveKey = 'lmSettingsHistory';
    const resHistFail = io.rollbackHistory('r2');
    failRemoveKey = '';
    const histFailClean = !resHistFail &&
        (JSON.parse(ls.getItem('ogarioSettings')!) as Record<string, unknown>)['showGrid'] === true &&
        (JSON.parse(ls.getItem('ogarioHotkeys')!) as Record<string, unknown>)['Q'] === 'hk-split' &&
        (rCtx['defaultmapsettings'] as Record<string, unknown>)['showGrid'] === true &&
        (JSON.parse(ls.getItem('lmSettingsHistory')!) as unknown[]).length === 2;

    seed();
    const resOk = io.rollbackHistory('r2');
    const okClean = resOk &&
        (JSON.parse(ls.getItem('ogarioSettings')!) as Record<string, unknown>)['showGrid'] === false &&
        (JSON.parse(ls.getItem('ogarioHotkeys')!) as Record<string, unknown>)['Q'] === 'hk-feed' &&
        ls.getItem('lmSettingsHistory') === null;

    check('#146 LM-ORG-07: rollbackHistory rolls back all domains on storage or history write failure',
        keyFailClean && histFailClean && okClean, J({ keyFailClean, histFailClean, okClean }));

    /* a restored entry of an older version: the live bindings get the stored hotkeys' load migrations
     * (the real lmRenameOldHotkeys and migrateBrowserSpecificHotkeys), once more changing nothing */
    vm.runInContext(mainAst.symbol('lmRenameOldHotkeys') + '\nvar hotkeysCommand = {};\nvar legendmod6 = {' + mainAst.symbol('migrateBrowserSpecificHotkeys') + '};', rCtx);
    seed();
    ls.setItem('lmSettingsHistory', J([{ id: 'm1', t: Date.now(), bag: 'ogarioHotkeys', diff: { Q: ['hk-screenshotMode', 'hk-split'], p: ['hk-feed', null] } }]));
    const resMig = io.rollbackHistory('m1');
    const migHk = J(rCtx['hotkeys']);
    vm.runInContext('lmRenameOldHotkeys(hotkeys); legendmod6.migrateBrowserSpecificHotkeys();', rCtx);
    check('history restore: the restored bindings get the load migrations (a merged command\'s key moves, an old key name is renamed), idempotently',
        resMig && migHk === J({ Q: 'hk-showHUD', F1: 'hk-feed' }) && J(rCtx['hotkeys']) === migHk, J({ resMig, migHk }));

    /* A05-3 (LM-ORG-07 peer-owned rollback) & A05-4 (LM-ORG-07 / STATE-10 held.user restore) */
    const peerBacking = new Map<string, string>();
    let injectPeerOnHotkeys = false;
    const peerLs: Storage = {
        get length() { return peerBacking.size; },
        key(i: number) { return Array.from(peerBacking.keys())[i] ?? null; },
        clear() { peerBacking.clear(); },
        getItem(k: string) { return peerBacking.has(k) ? peerBacking.get(k)! : null; },
        setItem(k: string, v: string) {
            if (injectPeerOnHotkeys && k === 'ogarioHotkeys') {
                peerBacking.set('ogarioSettings', J({ showStats: false, peerMark: 1 }));
                throw new Error('QuotaExceededError');
            }
            peerBacking.set(k, String(v));
        },
        removeItem(k: string) { peerBacking.delete(k); }
    };
    const pCtx: Record<string, unknown> = {
        localStorage: peerLs,
        defaultmapsettings: { showStats: true, customSkins: true },
        defaultSettings: {},
        hotkeys: { Q: 'hk-split' },
        LM_SETTINGS_DEFAULTS: { showStats: true, customSkins: true },
        LM_THEME_DEFAULTS: {},
        lmSettingValue: (_k: string, v: unknown) => v,
        lmSchemaBoolean: (v: unknown) => (typeof v === 'boolean' ? v : undefined),
        lmSettingsUserView: () => (pCtx['lmSettingsOverrideView'] as () => Record<string, unknown>)(),
        application: {
            saveSettings: () => false,
            setSettings(k: string, v: unknown) { (pCtx['lmSettingSet'] as (k: string, v: unknown, w: string, s: boolean) => void)(k, v, 'menu', false); }
        },
        location: { origin: 'https://www.legendmod.ml' },
        console, JSON, Object, Array, Math, Date, Number, String, Boolean, RegExp, Error, setTimeout, clearTimeout
    };
    pCtx['window'] = pCtx;
    pCtx['lmWinGet'] = (n: string) => pCtx[n];
    pCtx['lmWinSet'] = (n: string, v: unknown) => { pCtx[n] = v; };
    vm.createContext(pCtx);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/engine/core/settings/setting-writer.js'), 'utf8'), pCtx, { filename: 'setting-writer.js' });
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/settings/settings-io.js'), 'utf8'), pCtx, { filename: 'settings-io.js' });
    const pIo = (pCtx['LM'] as { settings: { rollbackHistory(id: string): boolean } }).settings;
    peerLs.setItem('ogarioSettings', J({ showStats: true }));
    peerLs.setItem('ogarioHotkeys', J({ Q: 'hk-split' }));
    peerLs.setItem('lmSettingsHistory', J([
        { id: 'h1', t: Date.now(), bag: 'ogarioHotkeys', diff: { Q: ['hk-feed', 'hk-split'] } },
        { id: 'h2', t: Date.now() - 1000, bag: 'ogarioSettings', diff: { showStats: [false, true] } }
    ]));
    injectPeerOnHotkeys = true;
    const peerRes = pIo.rollbackHistory('h2');
    injectPeerOnHotkeys = false;
    const peerParsed = JSON.parse(peerLs.getItem('ogarioSettings')!) as Record<string, unknown>;
    const peerKept = !peerRes && peerParsed['showStats'] === false && peerParsed['peerMark'] === 1;

    /* A05-4: customSkins=true under autoplay forced false; rollback targets false but saveSettings returns false */
    const heldOverride = pCtx['lmSettingsOverride'] as (o: string, m: Record<string, unknown>) => void;
    const heldClear = pCtx['lmSettingsClearOverrides'] as (o: string) => void;
    const heldView = pCtx['lmSettingsOverrideView'] as () => Record<string, unknown>;
    (pCtx['defaultmapsettings'] as Record<string, unknown>)['customSkins'] = true;
    peerLs.setItem('ogarioSettings', J({ customSkins: true }));
    peerLs.setItem('lmSettingsHistory', J([{ id: 'h3', t: Date.now(), bag: 'ogarioSettings', diff: { customSkins: [false, true] } }]));
    heldOverride('autoplay', { customSkins: false });
    const heldFailRes = pIo.rollbackHistory('h3');
    const viewDuringOverride = heldView()['customSkins'] === true;
    heldClear('autoplay');
    const restoredAfterClear = (pCtx['defaultmapsettings'] as Record<string, unknown>)['customSkins'] === true;
    check('#146 A05-3/A05-4: failed rollbackHistory preserves peer-written bags and restores held.user under session override',
        peerKept && !heldFailRes && viewDuringOverride && restoredAfterClear,
        J({ peerKept, heldFailRes, viewDuringOverride, restoredAfterClear }));

    /* #179 A05: coherent single-snapshot rollbackHistory resists transient read errors, malformed JSON, and peer races */
    {
        const runHistCase = (mode: 'transientRead' | 'malformed' | 'peerGameplay' | 'peerHistory' | 'peerThemeMidWrite') => {
            const backing = new Map<string, string>();
            const origG = J({ showGrid: true, showStats: true });
            const origT = J({ mainColor: '#111111' });
            const hist = J([
                { id: 'c2', t: Date.now(), bag: 'ogarioThemeSettings', diff: { mainColor: ['#000000', '#111111'] } },
                { id: 'c1', t: Date.now() - 1000, bag: 'ogarioSettings', diff: { showGrid: [false, true] } }
            ]);
            backing.set('ogarioSettings', mode === 'malformed' ? '{broken' : origG);
            backing.set('ogarioThemeSettings', origT);
            backing.set('lmSettingsHistory', mode === 'peerHistory' || mode === 'peerThemeMidWrite' ? hist : J([
                { id: 'c1', t: Date.now() - 1000, bag: 'ogarioSettings', diff: { showGrid: [false, true] } }
            ]));
            let activeTest = false, reads = 0, writes = 0, throwsLeft = mode === 'transientRead' ? 1 : 0;
            const ls: Storage = {
                get length() { return backing.size; },
                key(i: number) { return Array.from(backing.keys())[i] ?? null; },
                clear() { backing.clear(); },
                getItem(k: string) {
                    if (activeTest) reads++;
                    if (activeTest && k === 'ogarioSettings' && throwsLeft > 0) { throwsLeft--; throw new Error('EIO'); }
                    const val = backing.has(k) ? backing.get(k)! : null;
                    if (activeTest && mode === 'peerGameplay' && k === 'ogarioSettings' && reads === 2) backing.set('ogarioSettings', J({ showStats: false, peer: 1 }));
                    if (activeTest && mode === 'peerHistory' && k === 'lmSettingsHistory' && reads === 1) backing.set('lmSettingsHistory', J([{ id: 'newer', t: Date.now(), bag: 'ogarioSettings', diff: { showGrid: [true, false] } }]));
                    return val;
                },
                setItem(k: string, v: string) {
                    if (activeTest) writes++;
                    backing.set(k, String(v));
                    if (activeTest && mode === 'peerThemeMidWrite' && k === 'ogarioSettings') backing.set('ogarioThemeSettings', J({ mainColor: '#222222', peerTheme: 1 }));
                },
                removeItem(k: string) { backing.delete(k); }
            };
            const hCtx: Record<string, unknown> = {
                localStorage: ls, defaultmapsettings: { showGrid: true, showStats: true }, defaultSettings: { mainColor: '#111111' }, hotkeys: {},
                LM_SETTINGS_DEFAULTS: { showGrid: true, showStats: true }, LM_THEME_DEFAULTS: { mainColor: '#111111' },
                lmSettingValue: (_k: string, v: unknown) => v, lmThemeValue: (_k: string, v: unknown) => v,
                lmSchemaBoolean: (v: unknown) => typeof v === 'boolean' ? v : undefined,
                lmSettingsUserView: () => (hCtx['defaultmapsettings'] as Record<string, unknown>),
                application: { saveSettings: () => true, setSettings() { } },
                location: { origin: 'https://www.legendmod.ml' },
                console, JSON, Object, Array, Math, Date, Number, String, Boolean, RegExp, Error, setTimeout, clearTimeout
            };
            hCtx['window'] = hCtx;
            hCtx['lmWinGet'] = (n: string) => hCtx[n];
            hCtx['lmWinSet'] = (n: string, v: unknown) => { hCtx[n] = v; };
            vm.createContext(hCtx);
            vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/settings/settings-io.js'), 'utf8'), hCtx, { filename: 'settings-io.js' });
            activeTest = true;
            const res = (hCtx['LM'] as { settings: { rollbackHistory(id: string): boolean } }).settings.rollbackHistory('c1');
            return { res, writes, g: backing.get('ogarioSettings'), t: backing.get('ogarioThemeSettings'), h: backing.get('lmSettingsHistory') };
        };
        const tr = runHistCase('transientRead'), mf = runHistCase('malformed'), pg = runHistCase('peerGameplay'), ph = runHistCase('peerHistory'), pt = runHistCase('peerThemeMidWrite');
        check('#179 A05: coherent snapshot rollbackHistory prevents partial clobbers on read error, malformed JSON, and peer races',
            !tr.res && tr.writes === 0 && tr.g === J({ showGrid: true, showStats: true }) &&
            !mf.res && mf.writes === 0 && mf.g === '{broken' &&
            !pg.res && pg.writes === 0 && pg.g === J({ showStats: false, peer: 1 }) &&
            !ph.res && ph.writes === 0 && (ph.h || '').indexOf('newer') >= 0 &&
            !pt.res && pt.g === J({ showGrid: true, showStats: true }) && pt.t === J({ mainColor: '#222222', peerTheme: 1 }),
            J({ tr, mf, pg, ph, pt }));
    }
}

/* #146 LM-ORG-08: non-history synced keys (profiles, commands, scale, language) advance _lmSyncMeta revision */
if (groups.on()) {
    const st = makeStorage();
    st.setItem('_lmSyncMeta', J({ updatedAt: 10, origin: 'https://www.legendmod.ml' }));
    st.setItem('ogarioPlayerProfiles', J([{ nick: 'original' }]));
    const peers: Array<{ src: string; contentWindow: { postMessage(m: unknown, o: string): void } }> = [];
    const listeners: Record<string, Array<(e: unknown) => void>> = {};
    const timers: Array<() => void> = [];
    const sCtx: Record<string, unknown> = {
        localStorage: st,
        location: { origin: 'https://www.legendmod.ml' },
        document: {
            readyState: 'complete',
            body: { appendChild(el: { src: string; contentWindow: { postMessage(m: unknown, o: string): void } }) { peers.push(el); } },
            createElement() { return { style: {}, setAttribute() { }, addEventListener() { }, remove() { }, contentWindow: { postMessage() { } } }; }
        },
        addEventListener(t: string, f: (e: unknown) => void) { (listeners[t] = listeners[t] || []).push(f); },
        removeEventListener() { },
        setTimeout(fn: () => void) { timers.push(fn); return timers.length; },
        clearTimeout() { },
        console, JSON, Object, Array, Math, Date, Number, String, Boolean, RegExp, Error,
        _lmMergeDescriptors: (t: Record<string, unknown>, s: Record<string, unknown>) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
        defaultmapsettings: Object.assign({}, D),
        LM_SETTINGS_DEFAULTS: D, LM_THEME_DEFAULTS: {}, ogario: {},
        lmSettingValue: (_k: string, v: unknown) => v,
        lmSettingsUserView: () => (sCtx['defaultmapsettings'] as Record<string, unknown>),
        lmSettingsCommit() { }, readLocalStorageJSON: () => null,
        lmEndPerfMode: () => false, lmFoldLegacySettings: () => false, lmHudAdoptOld: () => false,
        lmRenderBackendNote: () => false, lmExportExtras: () => ({}),
        profiles: [{ nick: 'original' }], chatCommand: { a: 'hi' }, hotkeys: {}, hotkeysCommand: {},
        defaultSettings: {}, Settings: { _lmThemeReadBlocked: false },
        $: () => ({ each() { return this; }, val() { return ''; }, prop() { return false; } })
    };
    sCtx['window'] = sCtx;
    sCtx['application'] = {};
    sCtx['lmWinGet'] = (n: string) => sCtx[n];
    sCtx['lmWinSet'] = (n: string, v: unknown) => { sCtx[n] = v; };
    vm.createContext(sCtx);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/settings/settings-io.js'), 'utf8'), sCtx, { filename: 'settings-io.js' });
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-settings-storage.js'), 'utf8'), sCtx, { filename: 'app-settings-storage.js' });
    const appS = sCtx['application'] as { saveSettings(opt: unknown, name: string): unknown };
    /* a save before the start's pull is held (#210 SET-R13: not stamped before that pull), kept over the peer's
     * older copy and then stamped after it */
    appS.saveSettings([{ nick: 'new local' }], 'ogarioPlayerProfiles');
    const heldBeforePull = (JSON.parse(st.getItem('_lmSyncMeta')!) as { updatedAt: number }).updatedAt === 10;
    const pullFn = timers.shift();
    if (pullFn) pullFn();
    const frameEnds = timers.splice(0);
    const elPeer = peers[peers.length - 1];
    (listeners['message'] || []).forEach((f) => f({
        origin: 'https://expanding.land',
        source: elPeer && elPeer.contentWindow,
        data: { ns: 'lm-sync', type: 'ready', updatedAt: 20, payload: { ogarioPlayerProfiles: J([{ nick: 'remote old' }]) } }
    }));
    const keptLocal = (JSON.parse(st.getItem('ogarioPlayerProfiles')!) as Array<{ nick: string }>)[0].nick === 'new local';
    frameEnds.forEach((f) => f());
    const pushed = timers.length;
    const revAfterProf = (JSON.parse(st.getItem('_lmSyncMeta')!) as { updatedAt: number }).updatedAt;
    appS.saveSettings(0.75, 'scale_setting');
    const revAfterScale = (JSON.parse(st.getItem('_lmSyncMeta')!) as { updatedAt: number }).updatedAt;
    appS.saveSettings({ a: 'yo' }, 'ogarioCommands');
    const revAfterCmd = (JSON.parse(st.getItem('_lmSyncMeta')!) as { updatedAt: number }).updatedAt;
    const hsAst = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/input/hotkeys-setup.js'), 'utf8'), 'hotkeys-setup.js');
    const hsObj = vm.runInContext('({\n' + hsAst.members('saveCommands') + ',\n defineChatCommand() {}, _lmCommandsReadBlocked: false, _lmHotkeysLoadPending: false })', Object.assign(sCtx, { defineChatCommand() { } })) as { saveCommands(): void };
    sCtx['chatCommand'] = { a: 'updated-via-hotkeys-setup' };
    hsObj.saveCommands();
    const revAfterHsCmd = (JSON.parse(st.getItem('_lmSyncMeta')!) as { updatedAt: number }).updatedAt;
    const i18nCtx: Record<string, unknown> = {
        localStorage: st,
        location: { origin: 'https://www.legendmod.ml', pathname: '/', search: '', hash: '' },
        navigator: { languages: ['en'], language: 'en' },
        document: {
            readyState: 'complete',
            documentElement: { lang: 'en', dir: 'ltr', setAttribute() { } },
            head: { appendChild() { } },
            body: null,
            createElement: () => ({ style: {}, setAttribute() { }, addEventListener() { } }),
            querySelectorAll: () => []
        },
        LM: sCtx['LM'],
        LMi18n: undefined,
        console, JSON, Object, Array, Math, Date, Number, String, Boolean, RegExp, Error, setTimeout, clearTimeout,
        addEventListener() { }, removeEventListener() { }, parent: null, opener: null
    };
    i18nCtx['window'] = i18nCtx;
    i18nCtx['parent'] = i18nCtx;
    vm.createContext(i18nCtx);
    vm.runInContext(fs.readFileSync(path.join(root, 'languages/lm-i18n.js'), 'utf8'), i18nCtx, { filename: 'lm-i18n.js' });
    (i18nCtx['LMi18n'] as { setLang(x: unknown): boolean }).setLang('el');
    const revAfterLang = (JSON.parse(st.getItem('_lmSyncMeta')!) as { updatedAt: number }).updatedAt;
    check('#146 LM-ORG-08: profile, scale, command and language saves advance sync revision and resist stale remote ready overwrite',
        heldBeforePull && revAfterProf > 20 && keptLocal && pushed === 1 && revAfterScale > revAfterProf && revAfterCmd > revAfterScale && revAfterHsCmd > revAfterCmd && revAfterLang > revAfterHsCmd,
        J({ heldBeforePull, revAfterProf, keptLocal, pushed, revAfterScale, revAfterCmd, revAfterHsCmd, revAfterLang }));
}

/* #146 LM-ORG-12: active Theme Workshop preview does not leak into gameplay save or settings export */
if (groups.on()) {
    const st = makeStorage();
    const sLive: Record<string, unknown> = Object.assign({}, D, { messageSound: 'https://example.com/confirmed.mp3', showGrid: false });
    const tLive: Record<string, unknown> = { mainColor: '#111111' };
    st.setItem('ogarioSettings', J(sLive));
    st.setItem('ogarioThemeSettings', J(tLive));
    const els: Record<string, unknown> = {};
    const mkEl = (tag: string): Record<string, unknown> => ({
        tagName: tag.toUpperCase(), style: {}, className: '', children: [],
        setAttribute() { }, getAttribute() { return ''; }, appendChild(c: unknown) { (this['children'] as unknown[]).push(c); return c; },
        addEventListener() { }, removeEventListener() { }, get parentNode() { return { removeChild() { } }; }
    });
    const jqVals: Record<string, string> = {};
    const jqFn = (sel: unknown): Record<string, unknown> => ({
        0: mkEl('div'),
        length: typeof sel === 'string' && sel === '#theme-main' ? 1 : 0,
        text() { return this; }, html() { return this; }, css() { return this; }, append() { return this; },
        appendTo() { return this; }, remove() { return this; }, empty() { return this; }, first() { return this; },
        attr() { return this; }, prop() { return true; },
        on() { return this; }, off() { return this; }, addClass() { return this; }, removeClass() { return this; },
        closest() { return { length: 0 }; }, trigger() { return this; },
        val(v?: unknown) { if (v === undefined) return jqVals[String(sel)] ?? ''; jqVals[String(sel)] = String(v); return this; }
    });
    Object.assign(jqFn, { extend: Object.assign });
    const twCtx: Record<string, unknown> = {
        localStorage: st,
        $: jqFn, jQuery: jqFn,
        document: {
            getElementById(id: string) { return els[id] || null; },
            querySelector() { return null; },
            createElement: mkEl,
            head: mkEl('head'),
            body: mkEl('body')
        },
        _lmMergeDescriptors: (t: Record<string, unknown>, s: Record<string, unknown>) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
        defaultSettings: tLive,
        defaultmapsettings: sLive,
        LM_SETTINGS_DEFAULTS: D,
        LM_THEME_DEFAULTS: { mainColor: '#01d9cc' },
        LM_THEME_SCHEMA: { mainColor: { color: true } },
        lmThemeValue: (_k: string, v: unknown) => v,
        lmThemeValueEqual: (a: unknown, b: unknown) => a === b,
        /* the real session override layer (setting-writer.js, run below): the preview's sounds are held there */
        lmSettingsUserView: () => (twCtx['lmSettingsOverrideView'] as () => Record<string, unknown>)(),
        lmSettingValue: (_k: string, v: unknown) => v, lmSchemaBoolean: (v: unknown) => v === true,
        lmCellPhysicsFromJelly: () => undefined,
        lmSettingsCommit() { }, lmStoredObjectView: (v: unknown) => !!v && typeof v === 'object',
        readLocalStorageJSON: () => null, lmEndPerfMode: () => false, lmFoldLegacySettings: () => false,
        lmHudAdoptOld: () => false, lmRenderBackendNote: () => false, lmExportExtras: () => ({}),
        lmUtil: { lsGet: (k: string) => st.getItem(k), lsSet: (k: string, v: string) => { st.setItem(k, v); return true; } },
        profiles: [], chatCommand: {}, hotkeys: {}, hotkeysCommand: {}, ogario: {},
        Settings: {
            _lmThemeReadBlocked: false, _lmMiniBigOrig: 0, _lmMiniBigW: 0,
            setTheme() { },
            saveThemeSettings() { st.setItem('ogarioThemeSettings', J(tLive)); }
        },
        LM: {
            i18n: { t: (k: string) => k },
            theme: { presetKeys: ['mainColor'] }
        },
        addEventListener() { }, removeEventListener() { },
        setTimeout, clearTimeout, setInterval, clearInterval,
        console, JSON, Object, Array, Math, Date, Number, String, Boolean, RegExp, Error,
        application: {}
    };
    twCtx['window'] = twCtx;
    twCtx['lmWinGet'] = (n: string) => twCtx[n];
    twCtx['lmWinSet'] = (n: string, v: unknown) => { twCtx[n] = v; };
    (twCtx['application'] as Record<string, unknown>)['setMessageSound'] = () => { };
    (twCtx['application'] as Record<string, unknown>)['setCommandSound'] = () => { };
    (twCtx['application'] as Record<string, unknown>)['setvirusSound'] = () => { };
    vm.createContext(twCtx);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/engine/core/settings/setting-writer.js'), 'utf8'), twCtx, { filename: 'setting-writer.js' });
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-settings-storage.js'), 'utf8'), twCtx, { filename: 'app-settings-storage.js' });
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/themeworkshop.js'), 'utf8'), twCtx, { filename: 'themeworkshop.js' });
    const appTw = twCtx['application'] as { saveSettings(o: unknown, k: string): unknown; exportSettings(): void };
    const twApi = twCtx['LMThemeWorkshop'] as {
        preview(b: unknown, n: string, ms?: number): boolean;
        keep(): void;
        previewing(): boolean;
    };
    const started = twApi.preview({ theme: { mainColor: '#222222' }, sounds: { messageSound: 'https://example.com/preview.mp3' } }, 'PvTest', 15000);
    const liveDuringPv = sLive['messageSound'] === 'https://example.com/preview.mp3' && tLive['mainColor'] === '#222222';
    const heldOf = (): string => Object.entries((twCtx['lmSettingsHeldSnapshot'] as () => Record<string, { owner: string }>)()).map(([k, h]) => k + ':' + h.owner).join();
    const heldDuring = heldOf();
    sLive['showGrid'] = true;
    appTw.saveSettings(sLive, 'ogarioSettings');
    const storedSoundDuringPv = (JSON.parse(st.getItem('ogarioSettings')!) as Record<string, unknown>)['messageSound'];
    const storedGridDuringPv = (JSON.parse(st.getItem('ogarioSettings')!) as Record<string, unknown>)['showGrid'];
    appTw.exportSettings();
    const expDuringPv = JSON.parse(jqVals['#export-settings'] || '{}') as { ogarioSettings?: Record<string, unknown>; ogarioThemeSettings?: Record<string, unknown> };
    const expClean = expDuringPv.ogarioSettings?.['messageSound'] === 'https://example.com/confirmed.mp3' && expDuringPv.ogarioThemeSettings?.['mainColor'] === '#111111';
    twApi.keep();
    const storedAfterKeep = (JSON.parse(st.getItem('ogarioSettings')!) as Record<string, unknown>)['messageSound'];
    const themeAfterKeep = (JSON.parse(st.getItem('ogarioThemeSettings')!) as Record<string, unknown>)['mainColor'];
    const heldAfterKeep = heldOf();
    /* #253 Workstream D: Revert gives the player's sound back through the same layer, nothing stored changes */
    (twCtx['LMThemeWorkshop'] as { revert(): void }).revert();
    twApi.preview({ theme: { mainColor: '#333333' }, sounds: { messageSound: 'https://example.com/other.mp3' } }, 'PvTest2', 15000);
    const liveDuringPv2 = sLive['messageSound'];
    (twCtx['LMThemeWorkshop'] as { revert(): void }).revert();
    const afterRevert = [sLive['messageSound'], (JSON.parse(st.getItem('ogarioSettings')!) as Record<string, unknown>)['messageSound'], heldOf()];
    check('#146 LM-ORG-12: active Theme Workshop preview does not leak unconfirmed sounds or theme into saveSettings or exportSettings',
        started && liveDuringPv && storedSoundDuringPv === 'https://example.com/confirmed.mp3' && storedGridDuringPv === true && expClean && storedAfterKeep === 'https://example.com/preview.mp3' && themeAfterKeep === '#222222' &&
        /* #253 D: the preview's sound is an override of the shared layer (owner themeworkshop), Keep and Revert end it */
        heldDuring === 'messageSound:themeworkshop' && heldAfterKeep === '' && liveDuringPv2 === 'https://example.com/other.mp3' &&
        J(afterRevert) === J(['https://example.com/preview.mp3', 'https://example.com/preview.mp3', '']),
        J({ started, liveDuringPv, storedSoundDuringPv, storedGridDuringPv, expClean, storedAfterKeep, themeAfterKeep, heldDuring, heldAfterKeep, liveDuringPv2, afterRevert }));
    /* #253 RC-10/11 (ROOT-A11-03): with the big minimap on (temporary, only the effective geometry: settings-theme.js
     * lmMiniMapW) the Theme Workshop's capture of the current theme (its package, a saved preset, a share) and the
     * settings export carry the chosen width the theme keeps, as the save does; they read the theme (a chosen 400: 400) */
    {
        const twS = twCtx['Settings'] as { _lmMiniBigOrig: number; _lmMiniBigW: number };
        /* the minimap width as a theme value of this fixture's schema (the core's: a number) */
        const twDefs = twCtx['LM_THEME_DEFAULTS'] as Record<string, unknown>, twRules = twCtx['LM_THEME_SCHEMA'] as Record<string, unknown>;
        twDefs['miniMapWidth'] = 200; twRules['miniMapWidth'] = { min: 100, max: 600 };
        const wasW = tLive['miniMapWidth'], wasTop = tLive['miniMapTop'];
        tLive['miniMapWidth'] = 222; tLive['miniMapTop'] = 22; twS._lmMiniBigOrig = 222; twS._lmMiniBigW = 400;
        const pkg = (twApi as typeof twApi & { exportPackage(id?: string): unknown }).exportPackage();
        const pkgText = typeof pkg === 'string' ? pkg : J(pkg);
        appTw.exportSettings();
        const expBig = (JSON.parse(jqVals['#export-settings'] || '{}') as { ogarioThemeSettings?: Record<string, unknown> }).ogarioThemeSettings || {};
        twS._lmMiniBigOrig = 0; twS._lmMiniBigW = 0;
        tLive['miniMapWidth'] = 400; tLive['miniMapTop'] = 40;
        const pkgNormal = (twApi as typeof twApi & { exportPackage(id?: string): unknown }).exportPackage();
        tLive['miniMapWidth'] = wasW; tLive['miniMapTop'] = wasTop;
        if (wasW === undefined) delete tLive['miniMapWidth'];
        if (wasTop === undefined) delete tLive['miniMapTop'];
        delete twDefs['miniMapWidth']; delete twRules['miniMapWidth'];
        check('#253 RC-10/11: the Theme Workshop capture and the settings export carry the chosen minimap width while the big minimap is on; they read the theme',
            /"miniMapWidth":222/.test(pkgText) && !/"miniMapWidth":400/.test(pkgText) && expBig['miniMapWidth'] === 222 && expBig['miniMapTop'] === 22 &&
            /"miniMapWidth":400/.test(typeof pkgNormal === 'string' ? pkgNormal : J(pkgNormal)),
            J({ pkgText: pkgText.slice(0, 300), exp: [expBig['miniMapWidth'], expBig['miniMapTop']] }));
    }
    /* #211 item 3 (blocked storage, found by the offline browser probe 211s): Keep with a refused theme save names the
     * Theme tab's reason. The stored theme unread at the start (Settings._lmThemeReadBlocked: nothing is saved this
     * visit) said "browser storage full"; a save refused otherwise keeps the storage-full text. */
    {
        const twSt = twCtx['Settings'] as { _lmThemeReadBlocked: boolean; saveThemeSettings(): void };
        const saveOk = twSt.saveThemeSettings, warned: string[] = [];
        twCtx['toastr'] = { warning(m: string) { warned.push(m); }, success() { }, info() { }, error() { } };
        twCtx['lmT'] = (k: string) => k;
        twSt.saveThemeSettings = () => { throw new Error('refused'); };
        const keepWarn = (blocked: boolean): string => {
            twSt._lmThemeReadBlocked = blocked; warned.length = 0;
            twApi.preview({ theme: { mainColor: blocked ? '#333333' : '#444444' } }, 'PvSave', 15000); twApi.keep();
            return warned.join(' | ');
        };
        const wBlocked = keepWarn(true), wFull = keepWarn(false);
        twSt._lmThemeReadBlocked = false; twSt.saveThemeSettings = saveOk;
        delete twCtx['toastr']; delete twCtx['lmT'];
        check('#211 item 3: Theme Workshop Keep with blocked storage (the stored theme unread) gives the Theme tab\'s reason, not "storage full"; another refused save keeps the storage-full text',
            /game1\.storage\.themePaused/.test(wBlocked) && !/saveFailed/.test(wBlocked) && /modules\.themeworkshop\.saveFailed/.test(wFull) && !/themePaused/.test(wFull), J({ wBlocked, wFull }));
    }

    /* a theme's hudLayout goes through the real HUD layout owner (hudeditor.js over the same storage). #211 TH-R05:
     * the preview only shows it (the stored active layout stays, a reload shows the player's); Keep chooses and
     * stores it; Revert, the timer and a newer preview end the showing; a layout the player chose during the preview
     * stays (Revert and Keep leave it); a theme without one, or naming a layout the player does not have, leaves
     * the layout; a refused save on Keep stores nothing, ends the showing and is told */
    const HEK = 'lmHudLayouts';
    const heStore = (active: string) => st.setItem(HEK, J({ v: 1, active, list: [{ name: 'Mine', c: { leaderboard: { lock: true } } }, { name: 'Wide', c: { minimap: { hide: true } } }], prefs: { snap: true, grid: 0 } }));
    const heActiveStored = () => (JSON.parse(st.getItem(HEK)!) as { active: string }).active;
    type HeReal = { active(): string; shownLayout(): string; applyLayout(n: string, q?: boolean): boolean; _internal: { reset(): void; load(): unknown } };
    heStore('Mine');
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/hudeditor.js'), 'utf8'), twCtx, { filename: 'hudeditor.js' });
    const heR = twCtx['LMHudEditor'] as HeReal;
    /* a reload: the owner reads the store again */
    const reloadActive = () => { heR._internal.reset(); return heR.active(); };
    const twL = twApi as typeof twApi & { revert(): void };
    const rl: Record<string, unknown> = {};
    twL.preview({ theme: { mainColor: '#333333' }, hudLayout: 'Wide' }, 'L1', 15000);
    rl['shownNotStored'] = heR.shownLayout() === 'Wide' && heR.active() === 'Mine' && heActiveStored() === 'Mine';
    /* a reload before Keep: the player's layout */
    rl['reloadBeforeKeep'] = reloadActive() === 'Mine' && heActiveStored() === 'Mine';
    twL.revert();
    rl['revert'] = heR.shownLayout() === '' && heR.active() === 'Mine' && heActiveStored() === 'Mine';
    twL.preview({ theme: { mainColor: '#444444' }, hudLayout: 'Wide' }, 'L2', 15000);
    twL.keep();
    rl['keep'] = heR.shownLayout() === '' && heR.active() === 'Wide' && heActiveStored() === 'Wide' && reloadActive() === 'Wide';
    heR.applyLayout('Mine', true);
    /* a newer preview ends the earlier one's showing; the timer too */
    twL.preview({ theme: { mainColor: '#454545' }, hudLayout: 'Wide' }, 'L2b', 15000);
    twL.preview({ theme: { mainColor: '#464646' } }, 'L2c', 15000);
    rl['newerPreview'] = heR.shownLayout() === '' && heActiveStored() === 'Mine';
    twL.revert();
    /* the preview's timer (its setInterval callback, run with the clock past the deadline) */
    const ticks: (() => void)[] = [];
    const setInterval0 = twCtx['setInterval'], Date0 = twCtx['Date'];
    twCtx['setInterval'] = (f: () => void) => { ticks.push(f); return 1; };
    twL.preview({ theme: { mainColor: '#474747' }, hudLayout: 'Wide' }, 'L2d', 1000);
    twCtx['setInterval'] = setInterval0;
    const shownBeforeTimer = heR.shownLayout() === 'Wide';
    twCtx['Date'] = { now: () => Date.now() + 60000 };
    ticks.forEach((f) => f());
    twCtx['Date'] = Date0;
    rl['timer'] = shownBeforeTimer && ticks.length === 1 && !twApi.previewing() && heR.shownLayout() === '' && heActiveStored() === 'Mine';
    /* the player chooses a layout during the preview: that choice stays on Revert and on Keep */
    heStore('Mine'); heR._internal.reset();
    twL.preview({ theme: { mainColor: '#484848' }, hudLayout: 'Wide' }, 'L2e', 15000);
    heR.applyLayout('', true);
    twL.revert();
    const choiceOnRevert = heR.active() === '' && heActiveStored() === '' && heR.shownLayout() === '';
    twL.preview({ theme: { mainColor: '#494949' }, hudLayout: 'Wide' }, 'L2f', 15000);
    heR.applyLayout('Mine', true);
    twL.keep();
    rl['newerChoice'] = choiceOnRevert && heR.active() === 'Mine' && heActiveStored() === 'Mine';
    /* no hudLayout, or one the player does not have: nothing shown, nothing stored */
    const before = st.getItem(HEK);
    twL.preview({ theme: { mainColor: '#555555' } }, 'L3', 15000);
    const noneShown = heR.shownLayout() === '';
    twL.revert();
    twL.preview({ theme: { mainColor: '#666666' }, hudLayout: 'Missing' }, 'L4', 15000);
    rl['untouched'] = noneShown && heR.shownLayout() === '' && st.getItem(HEK) === before;
    twL.revert();
    /* a refused save on Keep: the stored layout stays, the showing ends, the Keep is told as failed */
    twL.preview({ theme: { mainColor: '#777777' }, hudLayout: 'Wide' }, 'L5', 15000);
    const setItem = st.setItem.bind(st);
    st.setItem = (k: string, v: string) => { if (k === HEK) throw new Error('QuotaExceededError'); setItem(k, v); };
    const twToasts: string[] = [];
    const toastr0 = twCtx['toastr'];
    twCtx['toastr'] = { success: () => twToasts.push('success'), warning: () => twToasts.push('warning'), info: () => twToasts.push('info'), error: () => twToasts.push('error') };
    twL.keep();
    st.setItem = setItem;
    twCtx['toastr'] = toastr0;
    rl['refused'] = heActiveStored() === 'Mine' && heR.active() === 'Mine' && heR.shownLayout() === '' && reloadActive() === 'Mine' && J(twToasts) === J(['warning']);
    /* #211 TH-R06: the phone minimap's enlargement (the owner's temporary boost of a layout-owned minimap) is the
     * player's: a preview naming the active layout is no showing at all; a preview of another layout, its Revert, its
     * timer and a newer preview leave the enlargement; a tap during the preview (a newer adjustment) stays; Keep (a
     * layout chosen) ends it as applyLayout always did */
    type HeMore = HeReal & { boost(id: string, f: number): void; boosted(id: string): boolean; deleteLayout(n: string): boolean; saveLayout(n: string, c: unknown): string;
        setPreview(p: unknown): void; showLayout(n: string): boolean };
    const he6 = heR as HeMore;
    heStore('Mine'); heR._internal.reset();
    he6.boost('minimap', 2);
    const r6: Record<string, boolean> = { boostSet: he6.boosted('minimap') };
    twL.preview({ theme: { mainColor: '#808080' }, hudLayout: 'Mine' }, 'B1', 15000);
    r6['sameIsNoop'] = heR.shownLayout() === '' && he6.boosted('minimap') && heActiveStored() === 'Mine';
    twL.revert();
    twL.preview({ theme: { mainColor: '#818181' }, hudLayout: 'Wide' }, 'B2', 15000);
    r6['shownKeepsBoost'] = heR.shownLayout() === 'Wide' && he6.boosted('minimap');
    twL.revert();
    r6['revertKeepsBoost'] = heR.shownLayout() === '' && he6.boosted('minimap') && heR.active() === 'Mine';
    twL.preview({ theme: { mainColor: '#828282' }, hudLayout: 'Wide' }, 'B3', 15000);
    twL.preview({ theme: { mainColor: '#838383' }, hudLayout: 'Mine' }, 'B4', 15000);
    r6['replacedKeepsBoost'] = heR.shownLayout() === '' && he6.boosted('minimap');
    twL.revert();
    const ticks6: (() => void)[] = [];
    twCtx['setInterval'] = (f: () => void) => { ticks6.push(f); return 1; };
    twL.preview({ theme: { mainColor: '#848484' }, hudLayout: 'Wide' }, 'B5', 1000);
    twCtx['setInterval'] = setInterval0;
    twCtx['Date'] = { now: () => Date.now() + 60000 };
    ticks6.forEach((f) => f());
    twCtx['Date'] = Date0;
    r6['timerKeepsBoost'] = ticks6.length === 1 && !twApi.previewing() && heR.shownLayout() === '' && he6.boosted('minimap');
    twL.preview({ theme: { mainColor: '#858585' }, hudLayout: 'Wide' }, 'B6', 15000);
    he6.boost('minimap', 0);
    twL.revert();
    r6['newerTapStays'] = !he6.boosted('minimap') && heR.shownLayout() === '';
    he6.boost('minimap', 2);
    twL.preview({ theme: { mainColor: '#868686' }, hudLayout: 'Wide' }, 'B7', 15000);
    twL.keep();
    r6['keepEndsBoost'] = heR.active() === 'Wide' && !he6.boosted('minimap') && !st.getItem(HEK)!.includes('boost');
    check('Theme Workshop (#211 TH-R06): a preview of the active HUD layout changes nothing; the minimap enlargement stays through a preview of another layout, its Revert, the timer and a newer preview; a tap during the preview stays; Keep (a layout chosen) ends it; nothing of it is stored',
        Object.values(r6).every(Boolean), J(r6));
    /* #211 TH-R07: a deletion of the active layout during a preview is a newer choice: Keep and Revert leave the normal
     * HUD; a deletion of the shown layout ends the showing (Keep then chooses nothing, also after the name is saved
     * again); a refused deletion and an unrelated one leave the preview, whose Keep still chooses it; the editor's own
     * draft (setPreview) does not touch the showing */
    const heStore3 = (active: string) => st.setItem(HEK, J({ v: 1, active, list: [{ name: 'Mine', c: { leaderboard: { lock: true } } }, { name: 'Wide', c: { minimap: { hide: true } } },
        { name: 'Other', c: { minimap: { lock: true } } }], prefs: { snap: true, grid: 0 } }));
    const r7: Record<string, boolean> = {};
    const fresh7 = () => { heStore3('Mine'); heR._internal.reset(); };
    fresh7();
    twL.preview({ theme: { mainColor: '#909090' }, hudLayout: 'Wide' }, 'D1', 15000);
    const del1 = he6.deleteLayout('Mine');
    r7['activeDeletedEndsShowing'] = del1 && heR.shownLayout() === '' && heR.active() === '' && heActiveStored() === '';
    twL.keep();
    r7['activeDeletedKeep'] = heR.active() === '' && heActiveStored() === '' && reloadActive() === '';
    fresh7();
    twL.preview({ theme: { mainColor: '#919191' }, hudLayout: 'Wide' }, 'D2', 15000);
    he6.deleteLayout('Mine');
    twL.revert();
    r7['activeDeletedRevert'] = heR.active() === '' && heActiveStored() === '' && heR.shownLayout() === '';
    fresh7();
    twL.preview({ theme: { mainColor: '#929292' }, hudLayout: 'Wide' }, 'D3', 15000);
    he6.deleteLayout('Wide');
    r7['shownDeleted'] = heR.shownLayout() === '';
    he6.saveLayout('Wide', { minimap: { lock: true } });
    twL.keep();
    r7['shownDeletedRecreatedKeep'] = heR.active() === 'Mine' && heActiveStored() === 'Mine';
    fresh7();
    twL.preview({ theme: { mainColor: '#939393' }, hudLayout: 'Wide' }, 'D4', 15000);
    st.setItem = (k: string, v: string) => { if (k === HEK) throw new Error('QuotaExceededError'); setItem(k, v); };
    const del4 = he6.deleteLayout('Mine');
    st.setItem = setItem;
    r7['failedDeletionLeavesPreview'] = !del4 && heR.shownLayout() === 'Wide' && heR.active() === 'Mine';
    twL.keep();
    r7['failedDeletionKeep'] = heR.active() === 'Wide' && heActiveStored() === 'Wide';
    fresh7();
    twL.preview({ theme: { mainColor: '#949494' }, hudLayout: 'Wide' }, 'D5', 15000);
    he6.deleteLayout('Other');
    r7['unrelatedDeletion'] = heR.shownLayout() === 'Wide';
    he6.setPreview({ c: { minimap: { lock: true } }, editing: true });
    he6.setPreview(null);
    r7['editorDraftLeavesShowing'] = heR.shownLayout() === 'Wide';
    twL.keep();
    r7['unrelatedKeep'] = heR.active() === 'Wide' && heActiveStored() === 'Wide';
    check('Theme Workshop (#211 TH-R07): deleting the active HUD layout during a preview ends the showing (Keep and Revert leave the normal HUD); deleting the shown one ends it (Keep chooses nothing, also once the name is saved again); a refused or unrelated deletion and the editor\'s own draft leave the preview',
        Object.values(r7).every(Boolean), J(r7));
    check('Theme Workshop (#211 TH-R05): a theme\'s HUD layout is only shown during the preview (not stored: a reload keeps the player\'s), Keep chooses and stores it, Revert / a newer preview / the timer end the showing, a layout chosen during the preview stays, no or an unknown hudLayout changes nothing, a refused save on Keep stores nothing',
        Object.keys(rl).every((k) => rl[k] === true), J(rl));
}

// #184 SOCK-13: retired relayDeltaV7 removed from defaults, schema, storage loader & UI; old saved/imported true/false discarded cleanly
if (groups.on()) {
    const g = ctx as unknown as Record<string, unknown>;
    const defs = g['defaultmapsettings'] as Record<string, unknown>;
    const schema = g['LM_SETTINGS_SCHEMA'] as Record<string, unknown>;
    const fold = g['lmFoldLegacySettings'] as (s: Record<string, unknown>) => boolean;
    const noDefaultOrSchema = !('relayDeltaV7' in defs) && !('relayDeltaV7' in schema);
    const oldTrue: Record<string, unknown> = { showGrid: true, relayDeltaV7: true };
    const oldFalse: Record<string, unknown> = { showGrid: false, relayDeltaV7: false };
    const foldedTrue = fold(oldTrue) === true && !('relayDeltaV7' in oldTrue) && oldTrue['showGrid'] === true;
    const foldedFalse = fold(oldFalse) === true && !('relayDeltaV7' in oldFalse) && oldFalse['showGrid'] === false;
    const io = (g['LM'] as { settings: { importSet(k: string, v: unknown): void } }).settings;
    const lsImp = ctx.localStorage = makeStorage();
    lsImp.setItem('ogarioSettings', JSON.stringify({ relayDeltaV7: true, showGrid: false }));
    vm.runInContext('application.loadSettings()', ctx);
    io.importSet('relayDeltaV7', true);
    const loadedClean = !('relayDeltaV7' in defs) && (JSON.parse(lsImp.getItem('ogarioSettings') || '{}') as Record<string, unknown>)['relayDeltaV7'] === undefined;
    const menuSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-menu-build.js'), 'utf8');
    const noUiOption = menuSrc.indexOf('relayDeltaV7') < 0;
    check('#184 SOCK-13: relayDeltaV7 retired from defaults, schema, UI and stripped from loaded/imported settings',
        noDefaultOrSchema && foldedTrue && foldedFalse && loadedClean && noUiOption,
        J({ noDefaultOrSchema, foldedTrue, foldedFalse, loadedClean, noUiOption }));
}

// settings-ui openHistoryModal + cloud-settings IdfromLegendmod / _lmCloudLogin / concurrent SNEZOgarDownload + unchecked _lmCloudConfirmedScripts
if (groups.on()) {
    /* 1. openHistoryModal replaces existing backdrop via close() so keydown listener never leaks on document */
    let docKeyListeners = 0;
    let backdropNode: { id: string; parentNode: unknown; remove(): void; addEventListener(): void; appendChild(): void } | null = null;
    const mkNode = () => {
        const n: { id: string; className: string; type: string; textContent: string; title: string; style: Record<string, string>;
            parentNode: unknown; children: unknown[]; readonly isConnected: boolean; addEventListener(): void; setAttribute(): void; appendChild(c: unknown): unknown; remove(): void;
            querySelector(): null; focus(): void } = {
            id: '', className: '', type: '', textContent: '', title: '', style: {}, parentNode: null, children: [],
            get isConnected() { return this.parentNode !== null; },
            querySelector: () => null, focus() { },
            addEventListener() { },
            setAttribute() { },
            appendChild(c: unknown) { this.children.push(c); return c; },
            remove() { if (backdropNode === (this as unknown)) backdropNode = null; this.parentNode = null; }
        };
        return n;
    };
    let closeBtns: Array<{ onclick?: () => void; clicks: Array<() => void> }> = [];
    const uiLs = makeStorage();
    const uiDoc: Record<string, unknown> = {
        head: { appendChild() { } },
        body: { appendChild(el: { id?: string; parentNode?: unknown }) { el.parentNode = uiDoc; if (el.id === 'lm-history-backdrop') backdropNode = el as typeof backdropNode; } },
        querySelector: () => null,
        getElementById: (id: string) => id === 'lm-history-backdrop' ? backdropNode : id === 'import-settings' ? importTa : id === 'import-settings-btn' ? { nodeType: 1 } : null,
        createElement: (tag: string) => {
            const n = mkNode();
            if (tag === 'button') {
                const cbs: Array<() => void> = [];
                (n as { addEventListener(e: string, fn: () => void): void }).addEventListener = (_e: string, fn: () => void) => cbs.push(fn);
                closeBtns.push({ clicks: cbs });
            }
            return n;
        },
        addEventListener: (ev: string) => { if (ev === 'keydown') docKeyListeners++; },
        removeEventListener: (ev: string) => { if (ev === 'keydown') docKeyListeners--; }
    };
    const importTa = { value: JSON.stringify({ legendSettings: { Userscript1: 'https://example.com/a.js' } }) };
    const uiTimers: Array<() => void> = [];
    let mainImpClicks = 0;
    let histBtnClick: (() => void) | null = null;
    /* #200 review UI200-R04: its Esc is on window in the capture phase */
    let winKeys: Array<(e: unknown) => void> = [];
    let trapsMade = 0, trapsLive = 0;
    const uiCtx: Record<string, unknown> = {
        JSON, Object, String, RegExp, Date, console, Math, Array,
        addEventListener: (ev: string, fn: (e: unknown) => void, cap?: boolean) => { if (ev === 'keydown' && cap === true) winKeys.push(fn); else if (ev === 'keydown') docKeyListeners++; },
        removeEventListener: (ev: string, fn: (e: unknown) => void, cap?: boolean) => { if (ev === 'keydown' && cap === true) winKeys = winKeys.filter((f) => f !== fn); else if (ev === 'keydown') docKeyListeners--; },
        document: uiDoc,
        localStorage: uiLs,
        setTimeout: (fn: () => void) => { uiTimers.push(fn); return uiTimers.length; },
        clearTimeout() { },
        toastr: { error() { }, warning() { }, info() { }, success() { } },
        _lmxT: (k: string) => k, _lmxE: (k: string) => k,
        /* #200 follow-up: the shared modal trap (modal-chrome.js), made per open and released on each close */
        LM: { settings: { getHistory: () => [], importTx: () => null }, ui: { trapFocus: () => { trapsMade++; trapsLive++; let on = true; return () => { if (on) { on = false; trapsLive--; } }; } } },
        $: (sel: string) => {
            const chain: Record<string, unknown> = {
                before() { return chain; }, click() { if (sel === '#import-settings-btn') mainImpClicks++; return chain; },
                clone() { return chain; }, insertAfter() { return chain; }, insertBefore() { return chain; },
                on(ev: string, fn: () => void) { if (ev === 'click' && String(sel).includes('lm-settings-history-btn')) histBtnClick = fn; return chain; },
                attr() { return chain; }, hide() { return chain; }, next() { return { css() { } }; },
                val() { return ''; }, trigger() { return chain; }
            };
            return chain;
        }
    };
    uiCtx['window'] = uiCtx;
    vm.createContext(uiCtx);
    /* the shared window controller (the real modal-chrome.js LmWindowControl): the history window's close key (#266 FX-UI-19) */
    vm.runInContext(sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/modules/theme/modal-chrome.js'), 'utf8'), 'modal-chrome.js').symbol('LmWindowControl') +
        '\nLM.ui.windowControl = function (o) { return new LmWindowControl(o); };', uiCtx);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/settings/settings-ui.js'), 'utf8'), uiCtx, { filename: 'settings-ui.js' });
    const lms = (uiCtx['LM'] as { settings: { initUI(): void; importSettings(sw: unknown): void; isImportPending(): boolean } }).settings;
    lms.initUI();
    (histBtnClick as unknown as () => void)();
    (histBtnClick as unknown as () => void)();
    closeBtns[closeBtns.length - 2]?.clicks[0]?.(); /* close button on second modal (earlier one was before foot/clear) */
    let histNoLeak = docKeyListeners === 0 && backdropNode === null && !winKeys.length;
    /* Esc closes it (prevented and kept from the game's handler) and takes its listener off */
    (histBtnClick as unknown as () => void)();
    let escStopped = false;
    const opened = !!backdropNode && winKeys.length === 1;
    winKeys.slice().forEach((f) => f({ key: 'Escape', keyCode: 27, preventDefault() { }, stopPropagation() { escStopped = true; } }));
    histNoLeak = histNoLeak && opened && escStopped && backdropNode === null && !winKeys.length && docKeyListeners === 0 && trapsMade === 3 && trapsLive === 0;
    uiCtx['_lmCloudConfirmedScripts'] = { Userscript1: 'x' };
    lms.importSettings({ isChecked: () => false });
    const clearedUnchecked = Object.keys(uiCtx['_lmCloudConfirmedScripts'] as Record<string, unknown>).length === 0 && mainImpClicks === 1;
    /* #232 ARCH-04: the import's transaction tells its end (afterImport): at once while none waits; else once its
     * timer ran (imported or rolled back), after its consent was cleared, in order, and a waiter taken off is not told */
    const lmsA = lms as unknown as { afterImport(fn: () => void): () => void; isImportPending(): boolean };
    const toldA: string[] = [];
    lmsA.afterImport(() => toldA.push('now'));
    lms.importSettings({ isChecked: () => true });
    const impTimer = uiTimers[uiTimers.length - 1];
    const pendingA = lmsA.isImportPending();
    lmsA.afterImport(() => toldA.push('w1:' + String(lmsA.isImportPending()) + ':' + Object.keys(uiCtx['_lmCloudConfirmedScripts'] as Record<string, unknown>).length));
    const offA = lmsA.afterImport(() => toldA.push('gone'));
    lmsA.afterImport(() => toldA.push('w3'));
    uiCtx['_lmCloudConfirmedScripts'] = { Userscript1: 'x' };
    offA();
    const beforeEnd = J(toldA);
    if (impTimer) impTimer();
    const afterImportOk = pendingA && beforeEnd === J(['now']) && J(toldA) === J(['now', 'w1:false:0', 'w3']) && mainImpClicks === 2 && !lmsA.isImportPending();

    /* 2. cloud-settings IdfromLegendmod missing element + _lmCloudLogin without bare userid + concurrent SNEZOgarDownload */
    const clXhrs: Array<{ onload: () => void; status: number; response: string }> = [];
    const clTimers: Array<() => void> = [];
    let clPending = true;
    const clWaiters: Array<() => void> = [];
    let clField = '';
    const clLs = makeStorage();
    clLs.setItem('userid', 'orig-uid');
    const clCtx: Record<string, unknown> = {
        JSON, Object, String, encodeURIComponent, decodeURIComponent, unescape,
        setTimeout: (fn: () => void) => { clTimers.push(fn); return clTimers.length; },
        _lmOnLegendWebsite: () => true,
        master: { accessToken: 'fb-tok', context: 'facebook' },
        lmUtil: { lsGet: (k: string) => clLs.getItem(k), lsSet: (k: string, v: string) => { clLs.setItem(k, v); return true; } },
        localStorage: clLs,
        toastr: { warning() { }, error() { }, info() { } }, _lmxT: (k: string) => k, confirm: () => true,
        XMLHttpRequest: class { onload = () => { }; onerror = () => { }; status = 0; response = ''; open() { } setRequestHeader() { } send() { clXhrs.push(this); } },
        document: { getElementById: (id: string) => id === 'import-settings-btn2' ? { id } : null },
        LM: { settings: { isImportPending: () => clPending, afterImport: (fn: () => void) => { if (!clPending) { fn(); return () => { }; } clWaiters.push(fn); return () => { const i = clWaiters.indexOf(fn); if (i >= 0) clWaiters.splice(i, 1); }; } } },
        $: (sel: string) => ({ val(v?: string) { if (v === undefined) return sel === '#UserProfileID2a' ? undefined : clField; if (sel === '#import-settings') clField = v; return this; }, click() { } })
    };
    clCtx['window'] = clCtx;
    clCtx['lmWinGet'] = (n: string) => clCtx[n];
    clCtx['lmWinSet'] = (n: string, v: unknown) => { clCtx[n] = v; };
    vm.createContext(clCtx);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/settings/cloud-settings.js'), 'utf8'), clCtx, { filename: 'cloud-settings.js' });
    (clCtx['IdfromLegendmod'] as () => void)();
    const keptMissingUid = clLs.getItem('userid') === 'orig-uid' && clCtx['userid'] === undefined;
    clCtx['userid'] = 'fb-user';
    (clCtx['SNEZOgarDownload'] as () => void)();
    clXhrs[0]!.status = 200; clXhrs[0]!.response = encodeURIComponent(J({ note: 'deferred' }));
    clXhrs[0]!.onload(); /* while isImportPending() === true -> must defer instead of clobbering */
    /* #232 ARCH-04: it waits for the import's end (afterImport), no 30 ms poll */
    const deferredBefore = clField === '' && clTimers.length === 0 && clWaiters.length === 1;
    clPending = false;
    clWaiters.splice(0).forEach((f) => f());
    const appliedAfterClear = clField === J({ note: 'deferred' });
    check('settings-ui & cloud-settings lifecycle: openHistoryModal cleans old keydown listener, unchecked import clears confirmed scripts, missing #UserProfileID2a preserves uid & pending import defers download',
        histNoLeak && clearedUnchecked && keptMissingUid && deferredBefore && appliedAfterClear,
        J({ histNoLeak, docKeyListeners, trapsMade, trapsLive, clearedUnchecked, keptMissingUid, deferredBefore, appliedAfterClear }));
    check('#232 ARCH-04 settings-ui afterImport: at once without an import; else told in order after its transaction ended (consent cleared, nothing pending), a waiter taken off is not told',
        afterImportOk, J({ toldA, pendingA, mainImpClicks }));

    /* #232 ARCH-R02: the real cloud-settings.js on the page of the real settings-ui.js. A cloud download's import runs
     * 100 ms later (settings-ui's timer); it is bound to its download: a logout, another account or a newer download
     * between the schedule and the timer imports nothing (the transaction ends, consent cleared, a waiting download
     * told), and the newer download imports with its own consent; an import already committed and a local import
     * (no download) are not touched by a logout */
    {
        type RX = { onload: () => void; onabort: (() => void) | null; status: number; response: string; aborted: boolean };
        const rXhrs: RX[] = [];
        const saved: Array<[{ note?: string }, Record<string, unknown>]> = [];
        const rToasts: string[] = [];
        const lmS = (uiCtx['LM'] as { settings: { isImportPending(): boolean; importSettings(sw: unknown): void } }).settings;
        const prev$ = uiCtx['$'] as (sel: string) => unknown;
        const acctA = { accessToken: 'tokA', context: 'facebook' };
        Object.assign(uiCtx, {
            encodeURIComponent, decodeURIComponent, unescape,
            master: acctA, userid: 'uA', lmUtil: { lsGet: () => '' }, confirm: () => true,
            toastr: { error(m: string) { rToasts.push('e:' + m); }, warning(m: string) { rToasts.push('w:' + m); }, info() { }, success() { } },
            switcheryLegendSwitch2: { isChecked: () => true },
            /* the Legend Mod part of the import (settings-io.js): what it would write, with the consent it reads */
            saveLegendJSONAPI: () => { saved.push([uiCtx['LegendJSON'] as { note?: string }, { ...(uiCtx['_lmCloudConfirmedScripts'] as Record<string, unknown>) }]); return true; },
            XMLHttpRequest: class {
                onload = () => { }; onerror = () => { }; onabort: (() => void) | null = null; ontimeout = null; timeout = 0; status = 0; response = ''; aborted = false;
                open() { } setRequestHeader() { } send() { rXhrs.push(this as unknown as RX); } abort() { this.aborted = true; if (this.onabort) this.onabort(); }
            },
            $: (sel: string) => sel === '#import-settings'
                ? { val(v?: string) { if (v === undefined) return importTa.value; importTa.value = v; return this; } }
                : prev$(sel),
            lmWinGet: (n: string) => uiCtx[n], lmWinSet: (n: string, v: unknown) => { uiCtx[n] = v; }
        });
        vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/settings/cloud-settings.js'), 'utf8'), uiCtx, { filename: 'cloud-settings.js' });
        const dl = uiCtx['SNEZOgarDownload'] as () => void;
        const answer = (x: RX, note: string, script: string) => {
            x.status = 200; x.response = encodeURIComponent(J({ note, legendSettings: { Userscript1: script } })); x.onload();
        };
        uiTimers.length = 0;
        const runTimers = () => { uiTimers.splice(0).forEach((f) => f()); };
        const consent = () => J(uiCtx['_lmCloudConfirmedScripts']);
        const notes = () => saved.map((s) => s[0].note).join();
        /* a download committed (its timer ran), then a logout: the committed import stays as it is */
        const clicks0 = mainImpClicks;
        dl(); answer(rXhrs[rXhrs.length - 1]!, 'a', 'https://a.example/1.js');
        const scheduled = lmS.isImportPending() && uiTimers.length === 1;
        runTimers();
        uiCtx['master'] = null;
        runTimers();
        const committed = { scheduled, notes: notes(), consent: J(saved[0] ? saved[0][1] : null), clicks: mainImpClicks - clicks0 };
        /* a logout between the schedule and the timer: nothing imported, the transaction ended, consent cleared */
        uiCtx['master'] = acctA;
        dl(); answer(rXhrs[rXhrs.length - 1]!, 'b', 'https://a.example/2.js');
        const consentHeld = consent() === J({ Userscript1: 'https://a.example/2.js' });
        uiCtx['master'] = null;
        runTimers();
        const loggedOut = { consentHeld, notes: notes(), consent: consent(), pending: lmS.isImportPending(), clicks: mainImpClicks - clicks0,
            told: rToasts.indexOf('w:lmx.ex.cloudLoginChanged') >= 0 };
        /* another account between the schedule and the timer: the same */
        uiCtx['master'] = acctA;
        dl(); answer(rXhrs[rXhrs.length - 1]!, 'c', 'https://a.example/3.js');
        uiCtx['master'] = { accessToken: 'tokB', context: 'facebook' };
        runTimers();
        const switched = { notes: notes(), consent: consent(), pending: lmS.isImportPending(), clicks: mainImpClicks - clicks0 };
        /* a newer download between the schedule and the timer: the older one imports nothing, the newer one (it waited
         * for the older one's transaction) imports with its own consent */
        uiCtx['master'] = acctA;
        dl(); answer(rXhrs[rXhrs.length - 1]!, 'd1', 'https://a.example/d1.js');
        dl(); answer(rXhrs[rXhrs.length - 1]!, 'd2', 'https://a.example/d2.js');
        runTimers();
        const afterOld = notes();
        runTimers();
        const newer = { afterOld, notes: notes(), consent: J(saved[saved.length - 1]![1]), pending: lmS.isImportPending(), clicks: mainImpClicks - clicks0 };
        /* #232 ARCH-R04: the session, not only the credentials. A logout (agar-auth.ts: the logout generation and the
         * account reset epoch advance, the login is cleared) and the same account and token back before the timer:
         * nothing imported. A token refresh or status callback (master.authGeneration only): imported. A crossing
         * between account domains (the reset epoch only) with the login kept: nothing imported */
        const lmMain = { _lmAccountResponseEpoch: 0 };
        uiCtx['legendmod'] = lmMain;
        uiCtx['master'] = acctA;
        dl(); answer(rXhrs[rXhrs.length - 1]!, 'e', 'https://a.example/e.js');
        uiCtx['_lwLoginRetryGeneration'] = (Number(uiCtx['_lwLoginRetryGeneration']) || 0) + 1;
        lmMain._lmAccountResponseEpoch++;
        uiCtx['master'] = null;
        uiCtx['master'] = acctA;
        runTimers();
        const relogin = { notes: notes(), consent: consent(), pending: lmS.isImportPending(), clicks: mainImpClicks - clicks0 };
        const acctR = { accessToken: 'tokA', context: 'facebook', authGeneration: 1 };
        uiCtx['master'] = acctR;
        dl(); answer(rXhrs[rXhrs.length - 1]!, 'f', 'https://a.example/f.js');
        acctR.authGeneration++;
        runTimers();
        const refreshed = { notes: notes(), pending: lmS.isImportPending(), clicks: mainImpClicks - clicks0 };
        dl(); answer(rXhrs[rXhrs.length - 1]!, 'g', 'https://a.example/g.js');
        lmMain._lmAccountResponseEpoch++;
        runTimers();
        const domainReset = { notes: notes(), consent: consent(), pending: lmS.isImportPending(), clicks: mainImpClicks - clicks0 };
        /* a local import (no download) after a logout: imported */
        uiCtx['master'] = null;
        importTa.value = J({ note: 'local' });
        lmS.importSettings({ isChecked: () => true });
        runTimers();
        const local = { notes: notes(), clicks: mainImpClicks - clicks0 };
        const r02 = { committed, loggedOut, switched, newer, relogin, refreshed, domainReset, local };
        check('#232 ARCH-R02 cloud import bound to its download: a logout, another account or a newer download after the import was scheduled imports nothing (consent cleared, transaction ended); the newer download imports with its own consent; a committed import and a local import are not touched; ARCH-R04: a logout with the same account back, or an account domain reset, imports nothing, a token refresh imports',
            J(r02) === J({
                committed: { scheduled: true, notes: 'a', consent: J({ Userscript1: 'https://a.example/1.js' }), clicks: 1 },
                loggedOut: { consentHeld: true, notes: 'a', consent: '{}', pending: false, clicks: 1, told: true },
                switched: { notes: 'a', consent: '{}', pending: false, clicks: 1 },
                newer: { afterOld: 'a', notes: 'a,d2', consent: J({ Userscript1: 'https://a.example/d2.js' }), pending: false, clicks: 2 },
                relogin: { notes: 'a,d2', consent: '{}', pending: false, clicks: 2 },
                refreshed: { notes: 'a,d2,f', pending: false, clicks: 3 },
                domainReset: { notes: 'a,d2,f', consent: '{}', pending: false, clicks: 3 },
                local: { notes: 'a,d2,f,local', clicks: 4 }
            }), J(r02));
    }
}
if (groups.on()) {
    /* #264 DCE-08a/d/e: the real settings-ui.js (its Export copy, the history window's Clear and Apply) with a recording
     * page, and the real settings-io.js clearHistory: a copy the browser refused, a history removal the storage refused
     * and a restore the history owner refused are told (they were silent: no message, the rows redrawn as before);
     * the success cases keep their own message and a refused one shows no success */
    class N8 {
        textContent = ''; className = ''; id = ''; type = ''; title = ''; style: Record<string, string> = {}; children: N8[] = []; parentNode: unknown = null;
        listeners: Record<string, Array<(e?: unknown) => void>> = {};
        get isConnected() { return true; }
        setAttribute() { } addEventListener(t: string, f: (e?: unknown) => void) { (this.listeners[t] = this.listeners[t] || []).push(f); }
        appendChild(c: N8) { this.children.push(c); c.parentNode = this; return c; }
        remove() { this.parentNode = null; } querySelector() { return null; } contains() { return false; } focus() { }
    }
    const made: N8[] = [];
    const exportTa = { value: '{"ogarioSettings":{"showMass":true}}' };
    const doc8 = {
        head: { appendChild() { } }, body: { appendChild(n: N8) { n.parentNode = doc8.body; } }, activeElement: null,
        querySelector: () => null, getElementById: (id: string) => (id === 'export-settings' ? exportTa : null),
        createElement: () => { const n = new N8(); made.push(n); return n; }, createTextNode: (t: string) => { const n = new N8(); n.textContent = t; return n; },
        addEventListener() { }, removeEventListener() { }
    };
    const toasts8: string[] = [], timers8: Array<() => void> = [];
    const ans = { copy: true, clear: true, rollback: true };
    let exportClick: (() => void) | null = null, histOpen: (() => void) | null = null;
    const app8 = { _lmExportGen: 0 };
    const c8: Record<string, unknown> = {
        JSON, Object, String, RegExp, Date, console: { log() { }, warn() { } }, Math, Array,
        addEventListener() { }, removeEventListener() { }, document: doc8, localStorage: makeStorage(),
        setTimeout: (fn: () => void) => { timers8.push(fn); return timers8.length; }, clearTimeout() { },
        toastr: { success: (m: string) => { toasts8.push('success:' + m); }, warning: (m: string) => { toasts8.push('warning:' + m); }, info() { }, error() { } },
        _lmxT: (k: string) => k, _lmxE: (k: string) => k, copy: () => ans.copy, application: app8,
        LM: {
            settings: {
                getHistory: () => [{ id: 'h1', bag: 'ogarioSettings', t: 1, diff: { showMass: [true, false] } }],
                clearHistory: () => ans.clear, rollbackHistory: () => ans.rollback, importTx: () => null,
                previewRollback: () => [{ bag: 'ogarioSettings', key: 'showMass', from: true, to: false }]
            }, ui: {}
        },
        $: (sel: string) => {
            const chain: Record<string, unknown> = {
                before() { return chain; }, clone() { return chain; }, insertAfter() { return chain; }, insertBefore() { return chain; },
                attr() { return chain; }, hide() { return chain; }, next() { return { css() { } }; }, trigger() { return chain; },
                click(fn?: () => void) { if (fn && sel === '#export-settings-btn') exportClick = fn; return chain; },
                on(ev: string, fn: () => void) { if (ev === 'click' && String(sel).includes('lm-settings-history-btn')) histOpen = fn; return chain; },
                val() { return sel === '#export-settings' ? exportTa.value : ''; }
            };
            return chain;
        }
    };
    c8['window'] = c8;
    vm.createContext(c8);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/settings/settings-ui.js'), 'utf8'), c8, { filename: 'settings-ui.js' });
    (c8['LM'] as { settings: { initUI(): void } }).settings.initUI();
    /* Export: the core's attempt (application._lmExportGen) counted, then the copy */
    const exportRun = (copied: boolean) => { ans.copy = copied; toasts8.length = 0; timers8.length = 0; exportClick!(); app8._lmExportGen++; timers8.splice(0).forEach((f) => f()); return J(toasts8); };
    const exp = { ok: exportRun(true), refused: exportRun(false) };
    /* the history window: its Clear (the last button made with that text) and a row's Restore, then Apply */
    const lastBtn = (text: string) => made.filter((n) => n.textContent === text).pop();
    const press = (n: N8 | undefined) => { (n && n.listeners['click'] || []).forEach((f) => f({ target: n })); };
    const hist = (clear: boolean, rollback: boolean) => {
        ans.clear = clear; ans.rollback = rollback; toasts8.length = 0;
        histOpen!();
        press(lastBtn('lmx.ex.historyClear'));
        const afterClear = J(toasts8);
        toasts8.length = 0;
        press(lastBtn('lmx.ex.historyRestore'));
        press(lastBtn('lmx.ex.historyApply'));
        return { clear: afterClear, apply: J(toasts8) };
    };
    const histOk = hist(true, true), histRefused = hist(false, false);
    /* the history owner (settings-io.js clearHistory): false when the storage refused the removal, true when it is gone */
    const ioSrc = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/modules/settings/settings-io.js'), 'utf8'), 'settings-io.js');
    const ioLs = makeStorage();
    const io8: Record<string, unknown> = { localStorage: ioLs, HISTORY_KEY: 'lmSettingsHistory' };
    vm.createContext(io8);
    const clearH = vm.runInContext('(' + ioSrc.symbol('clearHistory') + ')', io8) as () => unknown;
    ioLs.setItem('lmSettingsHistory', '[1,2,3]');
    const realRemove = ioLs.removeItem;
    ioLs.removeItem = () => { throw new Error('refused'); };
    const ioRefused = clearH();
    const ioKept = ioLs.getItem('lmSettingsHistory') === '[1,2,3]';
    ioLs.removeItem = realRemove;
    const ioOk = clearH();
    const ok8 = exp.ok === J(['success:lmx.ex.settingsCopied']) && exp.refused === J(['warning:game2.copyFailed']) &&
        histOk.clear === '[]' && histOk.apply === J(['success:lmx.ex.historyRestored']) &&
        histRefused.clear === J(['warning:lmx.ex.historyNotCleared']) && histRefused.apply === J(['warning:lmx.ex.historyNotRestored']) &&
        ioRefused === false && ioKept && ioOk === true && ioLs.getItem('lmSettingsHistory') === null;
    check('#264 DCE-08a/d/e: a settings export copy the browser refused, a history Clear the storage refused (clearHistory says false, the rows stay) and an Apply the history owner refused are told; the successes keep their own message',
        ok8, J({ exp, histOk, histRefused, ioRefused, ioKept, ioOk }));
}

groups.at('menus');
/* #197: Hotkeys and API/Tools are native menu tabs: six tabs in one order, one panel each, one shared
 * switch path (only one panel shown, also when switching fast); the Hotkeys tab is built once into its
 * panel (no window, title, Close or footer), keeps the exact key field class, clear, Restore with its
 * confirmation and autosave, and a key field leaves no focus or held modifier behind when the tab is left */
if (groups.on()) {
    const rd = (p: string) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
    const mb = rd('LMexpress/engine/core/app/app-menu-build.js');
    const at = mb.indexOf("'<div id=\"main-menu\"");
    const end = mb.indexOf("</div></div>');", at);
    const menuHtml = at > 0 && end > at ? String(vm.runInNewContext(mb.slice(at, end + "</div></div>'".length), {
        _lmG1a: (a: string, k: string) => ' data-i18n-' + a + '="' + k + '" ' + a + '="t"'
    })) : '';
    const tabs = Array.from(menuHtml.matchAll(/<li class="([\w-]+)[^"]*"[^>]*><a href="([^"]*)"/g)).map((m) => m[1] + ' ' + m[2]);
    const tabOrder = tabs.join() === 'start-tab #main-panel,settings-tab #og-settings,legend-tab #legend,theme-tab #theme,hotkeys-tab #hotkeys,profile-tab #profile';
    const panelsOnce = ['main-panel', 'og-settings', 'legend', 'theme', 'hotkeys', 'profile'].every((id) =>
        menuHtml.split('<div id="' + id + '" class="menu-panel">').length === 2 && menuHtml.split('id="' + id + '"').length === 2);
    const toolsTab = /<li class="legend-tab" data-toggle="tooltip" data-i18n-data-original-title="pack.tools" data-original-title="t" data-placement="top"><a href="#legend" class="fa fa-puzzle-piece fa-lg"/.test(menuHtml);
    const noInlineWidths = !/<li[^>]*style=/.test(menuHtml) && /\.menu-tabs li,\.submenu-tabs li\{\s*width:16\.666%/.test(rd('LMexpress/css/ogario.v3.css'));
    const ds = rd('LMexpress/modules/boot/dom-setup.js');
    const noLateTab = ds.indexOf('16.66') < 0 && ds.indexOf('legend-tab') < 0 && ds.indexOf(':nth-child(2)') < 0 &&
        ds.indexOf('id="legend"') < 0 && ds.indexOf("$('#legend').append(") > 0;
    /* switchMenuTabs with a small model of the menu: tabs (li > a) and panels with their display */
    const panelShow: Record<string, string> = {};
    ['#main-panel', '#og-settings', '#legend', '#theme', '#hotkeys', '#profile', '#stats'].forEach((h) => { panelShow[h] = 'none'; });
    panelShow['#main-panel'] = 'block';
    const liCls: Record<string, string> = { '#main-panel': 'start-tab', '#og-settings': 'settings-tab', '#legend': 'legend-tab', '#theme': 'theme-tab', '#hotkeys': 'hotkeys-tab', '#profile': 'profile-tab' };
    const active: Record<string, boolean> = {};
    let blockPopups = 0, widgets = 0;
    type Fq = { [k: string]: (...a: unknown[]) => unknown };
    const panelsQ = (sel: string, except: string): Fq => {
        const q: Fq = {
            not: (o) => panelsQ(sel, String(o)),
            stop: () => q,
            css: (_k, v) => { Object.keys(panelShow).forEach((h) => { if (h !== except) panelShow[h] = String(v); }); return q; },
            fadeIn: () => { panelShow[sel] = 'block'; return q; },
            get: () => ({ id: sel }),
            perfectScrollbar: () => q,
            parent: () => ({ attr: () => 'x' })
        };
        return q;
    };
    const tabQ = (href: string): Fq => {
        const li: Fq = {
            hasClass: (c) => liCls[href] === c,
            addClass: () => { active[href] = true; return li; },
            siblings: () => ({ removeClass: () => { Object.keys(active).forEach((h) => { if (h !== href) active[h] = false; }); }, find: () => ({ removeClass() { } }) })
        };
        const a: Fq = { parent: () => li, hasClass: (c) => c === 'hotkeys-link' && href === '#hotkeys', addClass: () => a, attr: () => href };
        return a;
    };
    const swCtx: Record<string, unknown> = {
        $: (sel: string) => sel === '.menu-panel' ? panelsQ('', '') : sel === '.submenu-panel' ? panelsQ('', '') : panelsQ(sel, ''),
        ogarhusettings() { },
        /* the Profile tab makes the Daily Challenges entry when it opens (window._lmLiveTrophiesProfile, owner 12-13) */
        window: {}
    };
    const swApp = vm.runInNewContext('({\n' + sourceAst.symbols(mb.length ? rd('LMexpress/engine/core/app/app-menu-panels.js') : '', 'app-menu-panels.js').members('switchMenuTabs') +
        ',\n setBlockPopups() { this.blocks++; }, _lmPanelWidgets() { this.widgets++; }, blocks: 0, widgets: 0 })', swCtx) as { switchMenuTabs(t: unknown, e: string): void; blocks: number; widgets: number };
    const shownNow = () => Object.keys(panelShow).filter((h) => panelShow[h] !== 'none');
    let onePanel = true;
    const seq = ['#hotkeys', '#legend', '#hotkeys', '#theme', '#legend', '#profile', '#og-settings', '#hotkeys', '#main-panel', '#hotkeys'];
    seq.forEach((h) => {
        swApp.switchMenuTabs(tabQ(h), 'menu-panel');
        const s = shownNow();
        if (s.length !== 1 || s[0] !== h || !active[h] || Object.keys(active).some((x) => x !== h && active[x])) onePanel = false;
    });
    blockPopups = swApp.blocks; widgets = swApp.widgets;
    check('#197: six native menu tabs Home | Settings | API/Tools | Themes | Hotkeys | Profiles, one panel each, no late Tools injection or inline widths, one shared switch path showing one panel at a time',
        tabOrder && panelsOnce && toolsTab && noInlineWidths && noLateTab && onePanel && blockPopups === 1 && widgets === seq.length,
        J({ tabs, panelsOnce, toolsTab, noInlineWidths, noLateTab, onePanel, blockPopups, widgets }));

    /* setHotkeysMenu with a recording jQuery: built once into #hotkeys, listeners once */
    const hsSrc = sourceAst.symbols(rd('LMexpress/engine/core/input/hotkeys-setup.js'), 'hotkeys-setup.js');
    const appended: string[] = [], attrs: [string, unknown][] = [], ons: [string, string, (this: unknown, ev?: unknown) => void][] = [];
    let built = false, pagehides = 0, resets = 0, blurs = 0, i18nSubs = 0, scrollbars = 0;
    const focusField = { id: 'hk-feed', blur() { blurs++; } };
    /* the two headings: the tip is made once each (tabindex), shown on hover, focus and a tap; leaving hides it */
    const HEADS = '#hotkeys-cfg .lm-hk-head[data-lm-sec]';
    type Head = { ti: string | null; getAttribute(k: string): string | null };
    const heads: Head[] = [0, 1].map(() => ({ ti: null, getAttribute(k: string) { return k === 'tabindex' ? this.ti : null; } }));
    const tips: [unknown, unknown][] = [];
    let i18nFn: (() => void) | null = null;
    const hooks: Record<string, (d: { visible: boolean }) => void> = {};
    const doc: Record<string, unknown> = { body: {}, activeElement: focusField, getElementById: (id: string) => id === 'hotkeys-cfg' && built ? {} : null };
    const jq = (sel: unknown): Fq => {
        const q: Fq = {};
        const self = new Proxy(q, { get: (_t, k: string) => k === 'length' ? (sel === '#hotkeys' || sel === focusField || sel === HEADS ? 1 : 0) : q[k] || (() => self) }) as Fq;
        q['append'] = (h) => { if (sel === '#hotkeys') built = true; appended.push(typeof h === 'string' ? h : '[jq]'); return self; };
        q['attr'] = (k, v) => { if (heads.indexOf(sel as Head) >= 0 && k === 'tabindex') (sel as Head).ti = String(v); attrs.push([String(sel), v === undefined ? k : [k, v]]); return self; };
        q['tooltip'] = (o) => { tips.push([sel === HEADS ? HEADS : heads.indexOf(sel as Head), o]); return self; };
        q['on'] = (ev, s, fn) => { if (sel === doc) ons.push([String(ev), String(s), fn as (this: unknown, ev?: unknown) => void]); return self; };
        q['hasClass'] = (c) => !!(sel && (sel as { cls?: string }).cls === c);
        q['closest'] = (s) => jq((s === '#hotkeys' || s === '#hotkeys-cfg') && sel === focusField ? focusField : null);
        q['perfectScrollbar'] = () => { scrollbars++; return self; };
        q['each'] = (fn) => { if (sel === HEADS) heads.forEach((h) => (fn as (this: Head) => void).call(h)); return self; };
        return self;
    };
    const hkCtx: Record<string, unknown> = {
        $: jq, document: doc, hotkeysCommand: { 'hk-feed': { label: 'Feed', defaultKey: 'W' }, 'hk-doubleSplit': { label: 'Double split', defaultKey: 'Q' }, 'hk-comm1': { label: 'c', defaultKey: '', type: 'command' } },
        chatCommand: { comm1: 'Hi "there"' }, hotkeys: { W: 'hk-feed' }, lmT: (k: string) => 'T:' + k, _lmTH: (k: string) => 'H:' + k, _lmG1e: (s: unknown) => String(s).replace(/"/g, '&quot;'),
        LMi18n: { onChange: (fn: () => void) => { i18nSubs++; i18nFn = fn; return () => { }; } }, application: { buildHotkeysControls() { } }, Settings: { setMenuBg() { } },
        window: null as unknown, defaultmapsettings: {}, confirm: (): boolean => false, resetonkeydown() { resets++; }
    };
    hkCtx['addEventListener'] = (ev: string) => { if (ev === 'pagehide') pagehides++; };
    hkCtx['_lmHooks'] = { on(name: string, fn: (d: { visible: boolean }) => void) { hooks[name] = fn; } };
    hkCtx['window'] = hkCtx;
    vm.createContext(hkCtx);
    const hs = vm.runInContext('({\n' + hsSrc.through('_lmHkCats', '_lmHkReveal') + ',\n' + hsSrc.members('setHotkeysMenu') + ',\n' + hsSrc.members('leaveHotkeys') + ',\n' + hsSrc.through('mouseKeys', 'keysOf') + ',\n' + hsSrc.members('setHotkey') + ',\n' + hsSrc.members('syncMessageKey') + ',\n' + hsSrc.members('resetHotkeys') + ',\n' + hsSrc.members('loadDefaultHotkeys') +
        ",\n inputClassName: 'custom-key-in form-control input-sm', defaultFreeSpectateKey: 'Q', defaultMessageKey: 'ENTER', lastPressedKey: '', lastKeyId: '', _lmShiftPending: 'hk-feed', saves: 0, flushes: 0, shown: 0," +
        ' keysText(id) { return this.keysOf(id).join(" / "); }, showKeys() { this.shown++; }, showAllKeys() { this.shown++; }, pad() { return null; }, queueSave() { this.saves++; }, flushSave() { this.flushes++; } })', hkCtx) as {
        setHotkeysMenu(): void; setHotkey(k: string, id: string): void; resetHotkeys(): void; keysOf(id: string): string[];
        inputClassName: string; _lmShiftPending: string; saves: number; flushes: number;
        _lmHkCats: { id: string; key: string; icon: string; ids: string[] }[]; _lmHkCat: string; _lmHkCatOf(id: string): string; _lmHkCategory(c: string): void;
    };
    hs.setHotkeysMenu(); hs.setHotkeysMenu();
    const html = appended.join('\n');
    const builtOnce = appended.filter((h) => h.indexOf('id="hotkeys-cfg"') >= 0).length === 1 && ons.length === 2 && pagehides === 1 && i18nSubs === 1 && scrollbars === 1;
    const noWindowParts = !/hotkeys-inst|close-hotkeys|lm-hk-title|hotkeys-menu/.test(html) && /^<div class="submenu-panel"><div id="hotkeys-cfg"><\/div><\/div><div class="restore-settings"><a href="#" id="reset-hotkeys" data-i18n="pkg.hksave.restore">/.test(appended[0] || '');
    const exactClass = (html.match(/class="custom-key-in form-control input-sm"/g) || []).length === 4 && html.indexOf('value="Hi &quot;there&quot;"') > 0 && hs.inputClassName === 'custom-key-in form-control input-sm';
    const help = attrs.some((a) => /lmHkKeyboard/.test(a[0]) && J(a[1]).indexOf('"id":"hotkeys-help"') >= 0 && J(a[1]).indexOf('T:pkg.mb.hkInstMouse') >= 0) &&
        attrs.some((a) => /lmHkGamepad/.test(a[0]) && J(a[1]).indexOf('T:pkg.rm3w.hkInstPad') >= 0);
    const on = (ev: string, s: string) => (ons.find((o) => o[0] === ev && o[1] === s) || [])[2];
    /* #253 ROOT-A12-05: the Hotkeys tab is entered and left on the one tab transition's menuTab hook (no tab click listener) */
    const tabHook = hooks['menuTab'] as unknown as ((d: { panel: string }) => void) | undefined, resetClick = on('click', '#reset-hotkeys'), cmdInput = on('input', '#hotkeys .command-in');
    const tabClick = tabHook ? { call(c: { cls: string }) { tabHook({ panel: c.cls === 'hotkeys-link' ? '#hotkeys' : '#og-settings' }); } } : null;
    let leave = false, open = false, autosave = false, restore = false, clear = false;
    if (tabClick && resetClick && cmdInput) {
        tabClick.call({ cls: 'hotkeys-link' });
        open = resets === 1 && blurs === 0 && hs.flushes === 0;
        tabClick.call({ cls: '' });
        leave = blurs === 1 && hs._lmShiftPending === '' && hs.flushes === 1 && resets === 1;
        doc['activeElement'] = doc['body']; tabClick.call({ cls: '' });
        leave = leave && blurs === 1 && hs.flushes === 2;
        const s0 = hs.saves; cmdInput(); autosave = hs.saves === s0 + 1;
        hs.setHotkey('E', 'hk-feed');
        const boundE = hs.keysOf('hk-feed').join() === 'E' && hs.saves === s0 + 2;
        hs.setHotkey('DEL', 'hk-feed');
        clear = boundE && hs.keysOf('hk-feed').length === 0 && hs.saves === s0 + 3;
        let prevented = 0; const ev = { preventDefault() { prevented++; } };
        hs.setHotkey('E', 'hk-feed');
        resetClick(ev);
        const keptOnNo = hs.keysOf('hk-feed').join() === 'E';
        hkCtx['confirm'] = () => true;
        resetClick(ev);
        restore = keptOnNo && prevented === 2 && hs.keysOf('hk-feed').join() === 'W' && hs.flushes === 3;
    }
    /* P1 (review 2026-12-12): the menu hidden on any path leaves the tab as a tab click does (one cleanup,
     * leaveHotkeys); the menu shown does nothing; a second hide finds nothing left to do but stays safe */
    let menuHide = false;
    const hide = hooks['menuVisibility'];
    if (hide) {
        const b0 = blurs, f0 = hs.flushes, t0 = tips.length;
        doc['activeElement'] = focusField; hs._lmShiftPending = 'hk-feed';
        hide({ visible: true });
        const shownNothing = blurs === b0 && hs.flushes === f0 && hs._lmShiftPending === 'hk-feed';
        hide({ visible: false });
        menuHide = shownNothing && blurs === b0 + 1 && hs._lmShiftPending === '' && hs.flushes === f0 + 1 && tips.length === t0 + 1 && J(tips[tips.length - 1]) === J([HEADS, 'hide']);
    }
    /* P2: the headings' help is a tip shown by hover, keyboard focus and a tap/click, made once per heading
     * (a language change runs showHelp again and makes none) */
    /* #197 review R08: one state of its own (manual trigger), R07: a language change gives each made tip its new title (fixTitle) */
    /* (-1: the category tabs' hover tips, #248) */
    const made = () => tips.filter((t) => typeof t[0] === 'number' && t[0] >= 0 && typeof t[1] === 'object');
    const tipOnce = made().length === 2 && heads.every((h) => h.ti === '0') && made().every((t) => J(t[1]).indexOf('"trigger":"manual"') >= 0 && J(t[1]).indexOf('lm-hk-tip') >= 0);
    if (i18nFn) (i18nFn as () => void)();
    const fixed = J(tips.filter((t) => t[1] === 'fixTitle').map((t) => t[0])) === J([0, 1]);
    const helpTip = tipOnce && fixed && made().length === 2 && /\.lm-hk-tip \.tooltip-inner\{[^}]*white-space:pre-line/.test(rd('LMexpress/css/ogario.v3.css'));
    /* P2/P3: Restore has its own text in every language and no old by-id write over it; the search says tab */
    const i18nSrc = (a: string) => JSON.parse(fs.readFileSync(path.join(root, 'developers/i18n/src/' + a + '.json'), 'utf8')) as Record<string, Record<string, string>>;
    const restoreRow = i18nSrc('pkg-hksave')['pkg.hksave.restore'] || {}, hintRow = i18nSrc('pkg-hk')['pkg.hk.searchHint'] || {};
    const texts = Object.keys(restoreRow).length === 16 && Object.keys(restoreRow).every((c) => !!restoreRow[c]) && hintRow['en'] === 'In the Hotkeys tab:' && Object.keys(hintRow).every((c) => !!hintRow[c]) &&
        !/#reset-hotkeys/.test(rd('LMexpress/utils/LanguagePackHandler.js').split('\n').filter((l) => !/^\s*\/[*\/]/.test(l)).join('\n'));
    check('#197 review: hiding the menu on any path leaves the Hotkeys tab (blur, modifier, save, tip) through one cleanup; heading help shows on tap, click and keyboard focus; Restore and the search hint have their own texts in every language',
        menuHide && helpTip && texts, J({ menuHide, helpTip, tipOnce, fixed, tips: tips.length, texts }));
    /* #266 FX-OTHER-18: the language pack (the real LanguagePackHandler.js, run on a stand-in jQuery) starts no late
     * timer and writes no old global over the data-i18n texts of the user scripts window (before: 4 s and 1.5 s
     * timers, #Backtomenu written twice); #block-warn carries its data-i18n texts */
    {
        const lphSrc = rd('LMexpress/utils/LanguagePackHandler.js');
        const lphTimers: number[] = [], lphTexts: string[] = [];
        const lphQ = (sel: unknown): unknown => {
            const q: unknown = new Proxy(function () { }, {
                get(_t, k) {
                    if (k === 'length') return 1;
                    if (typeof k === 'string' && /^\d+$/.test(k)) return undefined;
                    if (k === 'text') return (v?: unknown) => { if (v !== undefined) lphTexts.push(String(sel)); return v === undefined ? '' : q; };
                    if (k === 'val' || k === 'attr' || k === 'html' || k === 'css') return (...a: unknown[]) => a.length > 1 || (a.length === 1 && typeof a[0] === 'object') ? q : '';
                    if (k === 'is') return () => false;
                    return () => q;
                },
                apply() { return q; }
            });
            return q;
        };
        const lphCtx: Record<string, unknown> = {
            console, timesopened: 0, $: lphQ,
            setTimeout: (_f: unknown, ms: number) => { lphTimers.push(ms); return 1; }, clearTimeout() { },
            document: new Proxy({}, { get(_t, k) { return k === 'getElementById' ? () => null : () => lphQ('doc'); } })
        };
        for (const id of new Set(lphSrc.match(/\b(?:[A-Z][A-Za-z]*letter\w*|translator)\b/g))) lphCtx[id] = 'x';
        lphCtx['window'] = lphCtx;
        let lphErr = '';
        try { vm.runInNewContext(lphSrc, lphCtx); } catch (e) { lphErr = String(e); }
        const lphWrites = lphTexts.filter((s) => /^#(Backtomenu|userscripter1|userscriptpages|EraseScripter)$/.test(s));
        const blockWarn = /id="block-warn"><span data-i18n="settings\.blockWarn">[^]*?data-i18n="settings\.unblockPopups"/.test(rd('LMexpress/engine/core/app/app-menu-build.js'));
        check('#266 FX-OTHER-18: the language pack starts no late timer and writes no old text over the data-i18n texts of the user scripts window; the popup warning has data-i18n texts',
            !lphErr && lphTimers.length === 0 && lphWrites.length === 0 && blockWarn, J({ lphErr, lphTimers, lphWrites, blockWarn }));
    }
    /* #197 follow-up (review 7650730377): the menu's effective visibility (the real app-menu-visibility.js, its one
     * detector and predicate). MC's hideMenu hides only the menu inside (#helloContainer, .ogario-menu) and leaves
     * #overlays laid out: that is a dismissal (menuVisibility false, so leaveHotkeys runs: blur, modifier, save);
     * a hide and show in one task is no change, a hide-show-hide is one; a direct jQuery hide of either element, a
     * Play / Spectate hideMenu (the overlay still fading out) and its showMenu each send one event */
    let mcDismiss = false, mvInfo = '', mobileR09 = false, mobileInfo = '';
    if (hide) {
        type MvEl = { style: { display: string }; parent: MvEl | null; readonly offsetParent: object | null; readonly offsetHeight: number; getClientRects(): { length: number } };
        const up = (e: MvEl | null): boolean => { for (let x = e; x; x = x.parent) if (x.style.display === 'none') return false; return true; };
        const mkEl = (parent: MvEl | null): MvEl => ({ style: { display: '' }, parent,
            get offsetParent() { return up(this) ? {} : null; }, get offsetHeight() { return up(this) ? 600 : 0; }, getClientRects() { return { length: up(this) ? 1 : 0 }; } });
        const mvOv = mkEl(null), mvHc = mkEl(mvOv), mvMenus = [mkEl(mvHc), mkEl(mvHc)];
        let mvPending = false, mvCb: (() => void) | null = null;
        const mvEvents: boolean[] = [];
        /* the observer sees #overlays and #helloContainer; its callback runs once per task (flush) */
        const mvFlush = () => { const p = mvPending; mvPending = false; if (p && mvCb) mvCb(); };
        const mvSel = (sel: string): MvEl[] => sel === '#overlays' ? [mvOv] : sel === '#helloContainer' ? [mvHc] : sel === '.ogario-menu' ? mvMenus : [];
        type MvQ = { show(): MvQ; hide(): MvQ; fadeIn(): MvQ; fadeOut(): MvQ; is(): boolean };
        const mvJq = (sel: string): MvQ => {
            const els = mvSel(sel);
            const set = (d: string | null) => () => { els.forEach((e) => { if (d !== null) e.style.display = d; if (e === mvOv || e === mvHc) mvPending = true; }); return q; };
            /* a fade out in progress changes only the opacity: the overlay stays displayed until it ends */
            const q: MvQ = { show: set('block'), hide: set('none'), fadeIn: set('block'), fadeOut: set(null), is: () => false };
            return q;
        };
        const mvApp: Record<string, unknown> = { agarStatsAfterDeath: () => false };
        const mvCtx: Record<string, unknown> = {
            console: { log() { } }, Date, Number, Map, setTimeout: () => 0, clearTimeout() { },
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            application: mvApp, ogario: { play: false }, defaultmapsettings: { autoResp: false }, legendmod: {}, _isExpandingLandClient: () => false, $: mvJq,
            MutationObserver: class { constructor(cb: () => void) { mvCb = cb; } observe() { } },
            document: { getElementById: (id: string) => id === 'overlays' ? mvOv : id === 'helloContainer' ? mvHc : null, addEventListener() { }, visibilityState: 'visible' },
            _lmHooks: { emit(name: string, d: { visible: boolean }) { if (name === 'menuVisibility') { mvEvents.push(d.visible); hide(d); } } }
        };
        mvCtx['window'] = mvCtx;
        const mc = { showNickDialog() { mvJq('#helloContainer').fadeIn(); } };
        mvCtx['MC'] = mc;
        vm.createContext(mvCtx);
        vm.runInContext(rd('LMexpress/engine/core/app/app-menu-visibility.js'), mvCtx, { filename: 'app-menu-visibility.js' });
        const A = mvApp as { showMenu(v?: number): void; hideMenu(v?: number): void; _lmMenuVisibleNow(): boolean };
        const step = (f: () => void): string => { mvEvents.length = 0; f(); mvFlush(); return mvEvents.join(); };
        doc['activeElement'] = focusField; hs._lmShiftPending = 'hk-feed';
        const b0 = blurs, f0 = hs.flushes;
        const mcHide = step(() => A.hideMenu());
        const childOnly = mvOv.style.display !== 'none' && mvHc.style.display === 'none' && mvMenus.every((m) => m.style.display === 'none') && !A._lmMenuVisibleNow();
        const left = blurs === b0 + 1 && hs._lmShiftPending === '' && hs.flushes === f0 + 1;
        const mcShow = step(() => A.showMenu());
        const rapidSame = step(() => { A.hideMenu(); A.showMenu(); });
        const rapidHide = step(() => { A.hideMenu(); A.showMenu(); A.hideMenu(); });
        step(() => A.showMenu());
        const directHc = step(() => mvJq('#helloContainer').hide()) + '|' + step(() => mvJq('#helloContainer').show());
        const directOv = step(() => mvJq('#overlays').hide()) + '|' + step(() => mvJq('#overlays').show());
        /* without MC: Play / Spectate (app-play-controls, the phone's menu button) call hideMenu(value): hidden at once,
         * while the overlay still fades out; the fade's end sends nothing more */
        delete mvCtx['MC'];
        const plainHide = step(() => A.hideMenu(300));
        const fadeEnd = step(() => { mvOv.style.display = 'none'; mvPending = true; });
        const plainShow = step(() => A.showMenu(300));
        mcDismiss = mcHide === 'false' && childOnly && left && mcShow === 'true' && rapidSame === '' && rapidHide === 'false' &&
            directHc === 'false|true' && directOv === 'false|true' && plainHide === 'false' && fadeEnd === '' && plainShow === 'true' && A._lmMenuVisibleNow();
        mvInfo = J({ mcHide, childOnly, left, mcShow, rapidSame, rapidHide, directHc, directOv, plainHide, fadeEnd, plainShow });
        /* #197 R09 (review 7657293077): LMmobile's isMenuVisible and its menuVisibility consumer (_syncMenuState with the
         * event's state) follow the core's effective visibility: an MC dismissal and the start of a Play fade (the menu
         * inside hidden, #overlays still laid out) are "hidden" on the phone too (lm-menu off, lm-mobile-playing on, one
         * fullscreen), the fade's end changes nothing, showing it again puts lm-menu back and releases held input; before
         * the core is there the phone's own test also reads #helloContainer */
        const mobSrc = sourceAst.symbols(rd('LMmobile/LMmobile.js'), 'LMmobile.js');
        const bodyCls = new Set<string>(), htmlCls = new Set<string>();
        const clsOf = (set: Set<string>) => ({ toggle(c: string, on?: boolean) { if (on === undefined ? !set.has(c) : on) set.add(c); else set.delete(c); } });
        let mobReleased = 0, mobFull = 0;
        const mobWin: Record<string, unknown> = { application: mvApp };
        const mobCtx: Record<string, unknown> = {
            window: mobWin, chatOn: false, _lmmTouchOnly: true, _prevMenuVisible: true,
            document: { getElementById: (id: string) => id === 'overlays' ? mvOv : id === 'helloContainer' ? mvHc : null, body: { classList: clsOf(bodyCls) }, documentElement: { classList: clsOf(htmlCls) } },
            hudTaps() { }, checkOrientation() { }, chatClose() { }, goFullscreenLandscape() { mobFull++; }, releaseHeld() { mobReleased++; }
        };
        vm.createContext(mobCtx);
        vm.runInContext(mobSrc.symbol('isMenuVisible') + '\n' + mobSrc.symbol('_syncMenuState') + '\nthis.__mob = { isMenuVisible: isMenuVisible, sync: _syncMenuState };', mobCtx);
        const mob = mobCtx['__mob'] as { isMenuVisible(): boolean; sync(shown?: boolean): void };
        /* the phone's menuVisibility listener: each event's state into _syncMenuState */
        const mobStep = (f: () => void): string => { const ev = step(f); ev.split(',').filter(Boolean).forEach((v) => mob.sync(v === 'true')); return ev; };
        const mobState = () => J({ vis: mob.isMenuVisible(), menu: bodyCls.has('lm-menu'), playing: htmlCls.has('lm-mobile-playing') });
        mob.sync();
        mvCtx['MC'] = mc;
        const r9McHide = mobStep(() => A.hideMenu()) + mobState();
        const r9McShow = mobStep(() => A.showMenu()) + mobState();
        delete mvCtx['MC'];
        const r9Play = mobStep(() => A.hideMenu(300)) + mobState();
        const r9FadeEnd = mobStep(() => { mvOv.style.display = 'none'; mvPending = true; }) + mobState();
        const r9Back = mobStep(() => A.showMenu(300)) + mobState();
        /* before the core: the phone's own test, with #helloContainer */
        mobWin['application'] = {};
        mvHc.style.display = 'none';
        const r9Fallback = mob.isMenuVisible() === false;
        mvHc.style.display = 'block';
        mobWin['application'] = mvApp;
        const hidden9 = J({ vis: false, menu: false, playing: true }), shown9 = J({ vis: true, menu: true, playing: false });
        const listenerUsesEvent = /_lmHooks\.on\('menuVisibility', function \(d\) \{ var shown = d && typeof d\.visible === 'boolean' \? d\.visible : isMenuVisible\(\); mountMobileSettings\(\); _syncMenuState\(shown\);/.test(rd('LMmobile/LMmobile.js'));
        mobileR09 = r9McHide === 'false' + hidden9 && r9McShow === 'true' + shown9 && r9Play === 'false' + hidden9 && r9FadeEnd === hidden9 &&
            r9Back === 'true' + shown9 && r9Fallback && mobFull === 2 && mobReleased === 2 && listenerUsesEvent;
        mobileInfo = J({ r9McHide, r9McShow, r9Play, r9FadeEnd, r9Back, r9Fallback, mobFull, mobReleased, listenerUsesEvent });
    }
    check('#197 follow-up: the menu\'s effective visibility counts the menu inside #overlays: an MC dismissal (only #helloContainer / .ogario-menu hidden) sends menuVisibility false and leaves the Hotkeys tab; rapid hide/show, direct hides and Play / Spectate hides each send what changed',
        mcDismiss, mvInfo);
    check('#197 R09: LMmobile reads the core\'s effective menu visibility (isMenuVisible through application._lmMenuVisibleNow, its menuVisibility listener with the event\'s state): MC dismissal and a Play fade are hidden on the phone at once (lm-menu off, lm-mobile-playing on, one fullscreen), the fade end sends nothing, showing again releases held input',
        mobileR09, mobileInfo);
    check('#197: the Hotkeys tab is built once into its panel (no window, title, Close or footer; help in the heading tooltips), keeps the exact key field class, clear, autosave and Restore with confirmation; opening it puts back the free spectate key, leaving it blurs a key field, drops a waiting modifier and saves now',
        builtOnce && noWindowParts && exactClass && help && open && leave && autosave && clear && restore,
        J({ builtOnce, ons: ons.map((o) => o[0] + ' ' + o[1]), pagehides, i18nSubs, scrollbars, noWindowParts, exactClass, help, open, leave, autosave, clear, restore }));

    /* the settings search reaches the Hotkeys tab: mouse buttons go to its Keyboard heading (the footer is
     * gone), SmallTools opens the tab through the shared tab path; no window-only code is left */
    const st = rd('LMexpress/modules/smalltools.js');
    const searchTarget = mb.indexOf("hits.push(['hotkeys-help', mLab])") > 0 && mb.indexOf('hotkeys-inst') < 0 && st.indexOf(".closest('#hotkeys')") > 0 && st.indexOf("D.querySelector('.hotkeys-link')") > 0;
    const leftovers = ['LMexpress/engine/core/input/hotkeys-setup.js', 'LMexpress/engine/core/app/app-theme-apply.js', 'LMexpress/engine/core/app/app-menu-panels.js', 'LMexpress/utils/LanguagePackHandler.js', 'LMmobile/LMmobile.js', 'LMexpress/modules/winstack.js', 'LMexpress/modules/accessibility.js', 'LMexpress/css/ogario.v3.css']
        .filter((p) => /hotkeys-inst|close-hotkeys|fitHotkeysList|lm-hk-title|#hotkeys-menu|\$\('body'\)\.append\('<div id=\\?"hotkeys|hasClass\('hotkeys-link'\)\) return|o\.id === 'hotkeys'/.test(rd(p)));
    check('#197: the settings search and SmallTools jumps reach the Hotkeys tab; no popup-only code or CSS is left',
        searchTarget && leftovers.length === 0, J({ searchTarget, leftovers }));

    /* #248: the Hotkeys tab in seven categories over the one list: every command of the real registry (and the free
     * spectate row, the gamepad block) in exactly one category by its id, the 31 chat commands in Commands; the rows
     * carry it; a category switch ends the list's capture (blur, modifier, save) but keeps a focus outside the list;
     * the one .submenu-tabs handler sends it; a jump reveals the row's category; the typography of Settings / Theme */
    const hcCtx248 = vm.createContext({ window: {}, chatCommand: {}, textLanguage: {}, keyBlind: {}, hotkeys: {}, hotkeysCommand: {}, application: null, lmT: (k: string) => k, $: () => ({}) });
    vm.runInContext(rd('LMexpress/engine/hotkeysCommand.js'), hcCtx248);
    const reg248 = vm.runInContext('hotkeysCommand', hcCtx248) as Record<string, { type: string }>;
    hkCtx['hotkeysCommand'] = reg248;
    const cats248 = hs._lmHkCats, catIds = cats248.map((c) => c.id);
    const listed = ([] as string[]).concat(...cats248.map((c) => c.ids));
    const regIds = Object.keys(reg248);
    const dupListed = listed.filter((v, i) => listed.indexOf(v) !== i);
    const unknownListed = listed.filter((v) => v !== 'spec-freeSpectate' && v !== 'lm-hk-controls' && !reg248[v]);
    const cmdIds = regIds.filter((id) => reg248[id]!.type === 'command');
    /* a command no list names (one added later) is in Gameplay; listed in the details */
    const unlisted = regIds.filter((id) => reg248[id]!.type !== 'command' && listed.indexOf(id) < 0);
    const perCat: Record<string, number> = {};
    regIds.concat(['spec-freeSpectate', 'lm-hk-controls']).forEach((id) => { const c = hs._lmHkCatOf(id); perCat[c] = (perCat[c] || 0) + 1; });
    const cssV3 = rd('LMexpress/css/ogario.v3.css');
    const i18nHk = i18nSrc('pkg-hk'), i18nSet = i18nSrc('settings');
    const catsOk = J(catIds) === J(['gameplay', 'multibox', 'graphics', 'chat', 'commands', 'bots', 'tools']) && hs._lmHkCat === 'gameplay' &&
        cats248.every((c) => rd('LMexpress/css/ogicomoon.css').indexOf('.' + c.icon + ':before') >= 0 && !!((i18nHk[c.key] || i18nSet[c.key] || {})['en'])) &&
        !dupListed.length && !unknownListed.length && unlisted.every((id) => hs._lmHkCatOf(id) === 'gameplay') && cmdIds.length === 31 && cmdIds.every((id) => hs._lmHkCatOf(id) === 'commands') &&
        hs._lmHkCatOf('spec-freeSpectate') === 'multibox' && hs._lmHkCatOf('lm-hk-controls') === 'tools' && hs._lmHkCatOf('hk-someNewCommand') === 'gameplay';
    /* the rows built above (hk-feed, the free spectate row, hk-comm1) name their category */
    const rowCats = /data-lm-hk-cat="gameplay"><div class="key-label">Feed/.test(html) && /data-lm-hk-cat="multibox"><div class="key-label" data-i18n="settings.hk-freeSpectate"/.test(html) &&
        /data-lm-hk-cat="commands"><div class="key-label"><input id="comm1"/.test(html) && attrs.some((a) => a[0] === '#lm-hk-controls' && J(a[1]) === J(['data-lm-hk-cat', 'tools']));
    /* a switch: a focused key field let go, the waiting modifier dropped, a save now; a focus outside the list (the tab link) stays */
    doc['activeElement'] = focusField; hs._lmShiftPending = 'hk-feed';
    const b248 = blurs, f248 = hs.flushes;
    hs._lmHkCategory('bots');
    const switched = hs._lmHkCat === 'bots' && blurs === b248 + 1 && hs._lmShiftPending === '' && hs.flushes === f248 + 1;
    doc['activeElement'] = { id: 'tab-link' };
    hs._lmHkCategory('no-such-category');
    const keptFocus = blurs === b248 + 1 && hs._lmHkCat === 'gameplay' && hs.flushes === f248 + 2;
    const ub248 = rd('LMexpress/engine/core/app/app-ui-bindings.ts');
    const handler = /var hkCat = this\.getAttribute\('data-lm-hk-cat'\), hs = window\.hotkeysSetup;\s*if \(hkCat !== null\) \{ if \(hs && typeof hs\._lmHkCategory === 'function'\) hs\._lmHkCategory\(hkCat\); return; \}\s*\/\*[^*]*\*\/\s*var cat = this\.getAttribute\('data-lm-cat'\);/.test(ub248);
    const reveal = /function jumpHotkey\(cmd: string\) \{[\s\S]{0,300}hs\._lmHkReveal\(cmd\)/.test(rd('LMexpress/modules/smalltools.ts'));
    /* typography: the names and default keys 12px and normal weight (no bold list), the binding fields bold as .btn, the
     * headings the menu's h5 (no size of their own), seven tabs in the row, the list as high as the other tabs' */
    const typo = /#hotkeys-cfg \.key-label,#hotkeys-cfg \.default-key\{\s*font-size:12px;\s*font-weight:400/.test(cssV3) && !/#hotkeys-cfg\{\s*font-weight:700/.test(cssV3) &&
        /#hotkeys-cfg \.custom-key-in\{[^}]*font-weight:700/.test(cssV3) && /#hotkeys \.submenu-tabs\.lm-hk-cats li\{\s*width:14\.285%/.test(cssV3) &&
        !/#hotkeys \.submenu-panel\{[^}]*max-height/.test(cssV3) && /#hotkeys-cfg \.lm-hk-out\{\s*display:none!important/.test(cssV3) &&
        /'#hotkeys-cfg \.lm-hk-head\{display:block;margin:0\}'/.test(rd('LMexpress/engine/core/app/app-menu-controls.ts')) &&
        /'#hotkeys \.key-label', '#hotkeys \.default-key', '#hotkeys \.lm-hk-head'/.test(rd('LMexpress/modules/accessibility.ts'));
    check('#248: the Hotkeys tab in seven category tabs (every registry command in one category by its id, the 31 chat commands in Commands, rows tagged), a switch ends the list\'s capture and keeps the tab focus, one submenu handler, jumps reveal the category, the Settings / Theme typography',
        catsOk && rowCats && switched && keptFocus && handler && reveal && typo,
        J({ catsOk, perCat, dupListed, unknownListed, unlisted, cmds: cmdIds.length, rowCats, switched, keptFocus, handler, reveal, typo }));
    /* #248 review HK248-R01: the category tabs by the keyboard (the real generated app-ui-bindings.js handlers): Left /
     * Right the previous / next (wrapping), Home / End the first / last, each focused and opened through the one click
     * handler; Space opens the focused one; Enter (the link's own click), Up / Down and a modified key are left alone;
     * the menu hidden nothing moves. A keyboard focus shows the category's name, a mouse focus keeps the hover tip */
    const ubJs = rd('LMexpress/engine/core/app/app-ui-bindings.js');
    const navStart = ubJs.indexOf('var TAB_SEL'), navEnd = ubJs.indexOf('/* the three quick HUD buttons', navStart);
    type NavTab = { id: string; fv: boolean; focus(): void; matches(s: string): boolean };
    const navOns: Record<string, (this: NavTab, ev: Record<string, unknown>) => void> = {};
    const navClicks: string[] = [], navFocus: string[] = [], navTips: string[] = [];
    const navTabs: NavTab[] = catIds.map((id) => ({ id, fv: true, focus() { navFocus.push(id); }, matches(s: string) { return s === ':focus-visible' && this.fv; } }));
    const navList = Object.assign(navTabs.slice(), { index: (el: NavTab) => navTabs.indexOf(el) });
    const navJq = (x: unknown) => ({
        on(ev: string, sel: string, fn: (this: NavTab, ev: Record<string, unknown>) => void) { navOns[ev] = fn; void sel; },
        closest() { return { find() { return navList; } }; },
        trigger(e: string) { navClicks.push(e + ':' + (x as NavTab).id); },
        data(k: string) { return k === 'bs.tooltip' ? {} : undefined; },
        tooltip(a: string) { navTips.push(a + ':' + (x as NavTab).id); }
    });
    let navShown = true, navPrevented = 0;
    if (navStart > 0 && navEnd > navStart) vm.runInContext(ubJs.slice(navStart, navEnd), vm.createContext({ $: navJq, document: {}, app: { _lmMenuVisibleNow: () => navShown } }));
    const navKd = navOns['keydown'], navFoc = navOns['focusin focusout'];
    const press = (i: number, key: string, mods?: Record<string, boolean>) => { if (navKd) navKd.call(navTabs[i]!, Object.assign({ key, type: 'keydown', preventDefault() { navPrevented++; } }, mods || {})); };
    press(0, 'ArrowLeft'); press(6, 'ArrowRight'); press(5, 'ArrowRight'); press(5, 'Home'); press(1, 'End'); press(3, ' ');
    const navMoved = J(navFocus) === J(['tools', 'gameplay', 'tools', 'gameplay', 'tools']) &&
        J(navClicks) === J(['click:tools', 'click:gameplay', 'click:tools', 'click:gameplay', 'click:tools', 'click:chat']) && navPrevented === 6;
    press(3, 'Enter'); press(3, 'ArrowUp'); press(3, 'ArrowDown'); press(3, 'ArrowRight', { ctrlKey: true }); press(3, 'ArrowLeft', { shiftKey: true });
    navShown = false; press(3, 'ArrowRight'); press(3, ' ');
    const navLeft = navFocus.length === 5 && navClicks.length === 6 && navPrevented === 6;
    if (navFoc) { navFoc.call(navTabs[2]!, { type: 'focusin' }); navTabs[4]!.fv = false; navFoc.call(navTabs[4]!, { type: 'focusin' }); navFoc.call(navTabs[2]!, { type: 'focusout' }); }
    const navTip = J(navTips) === J(['show:graphics', 'hide:graphics']);
    const navCss = /\.submenu-tabs\[role=tablist\] a:focus-visible\{\s*outline:2px solid var\(--lm-mc,#01d9cc\);\s*outline-offset:-2px/.test(cssV3);
    check('#248 review HK248-R01: the category tabs by the keyboard: Left / Right wrap, Home / End, each focused and opened through the one click handler, Space opens; Enter, Up / Down, modified keys and the hidden menu left alone; a keyboard focus shows the name, a visible focus ring',
        typeof navKd === 'function' && navMoved && navLeft && navTip && navCss, J({ navStart, navMoved, navLeft, navTip, navCss, navFocus, navClicks, navPrevented, navTips }));
    /* #248 review HK248-R02: the real generated app.._lmTabsMark of both category rows: the selected tab the row's one
     * Tab stop (the others -1, the arrows still reach them), each tab controlling the one list, the list the tabpanel
     * named by the selected tab; ids stable across switches; Settings and Hotkeys both mark through it, nothing else */
    const markSrc = (/\n {8}(_lmTabsMark\(nav, attr, value, panel\) \{[\s\S]*?\n {8}\}),\n/.exec(ubJs) || ['', ''])[1]!;
    type MkEl = { id: string; at: Record<string, string>; cls: Set<string>; parentElement: { classList: { toggle(c: string, on: boolean): void }; cls: Set<string> } | null;
        getAttribute(k: string): string | null; setAttribute(k: string, v: string): void; classList: { toggle(c: string, on: boolean): void } };
    const mkEl = (at: Record<string, string>, withParent: boolean): MkEl => {
        const cls = new Set<string>(), pcls = new Set<string>();
        const tog = (s: Set<string>) => ({ toggle(c: string, on: boolean) { if (on) s.add(c); else s.delete(c); } });
        return { id: '', at, cls, parentElement: withParent ? Object.assign(tog(pcls), { classList: tog(pcls), cls: pcls }) : null,
            getAttribute(k: string) { return k in this.at ? this.at[k]! : null; }, setAttribute(k: string, v: string) { this.at[k] = v; }, classList: tog(cls) };
    };
    const mkTabs = catIds.map((id) => mkEl({ 'data-lm-hk-cat': id, role: 'tab' }, true));
    const mkNav = { querySelectorAll: (s: string) => s === "a[role='tab']" ? mkTabs : [] };
    const mkPanel = Object.assign(mkEl({}, false), { id: 'hotkeys-cfg' });
    type MarkFn = (nav: unknown, attr: string, value: string, panel: unknown) => void;
    const markFn: MarkFn | null = markSrc ? (vm.runInContext('({' + markSrc + '})', vm.createContext({})) as { _lmTabsMark: MarkFn })._lmTabsMark : null;
    const markState = (sel: string) => {
        const stops = mkTabs.filter((t) => t.at['tabindex'] === '0');
        const selTab = mkTabs.find((t) => t.at['data-lm-hk-cat'] === sel)!;
        return stops.length === 1 && stops[0] === selTab && mkTabs.every((t) => (t === selTab) === (t.at['aria-selected'] === 'true') && (t === selTab ? true : t.at['tabindex'] === '-1') &&
            t.cls.has('active') === (t === selTab) && t.parentElement!.cls.has('active') === (t === selTab) && t.at['aria-controls'] === 'hotkeys-cfg' && !!t.id) &&
            mkPanel.at['role'] === 'tabpanel' && mkPanel.at['aria-labelledby'] === selTab.id;
    };
    let markOk = false, idsStable = false;
    if (markFn) {
        markFn(mkNav, 'data-lm-hk-cat', 'bots', mkPanel);
        const first = markState('bots'), ids = mkTabs.map((t) => t.id);
        markFn(mkNav, 'data-lm-hk-cat', 'tools', mkPanel);
        markOk = first && markState('tools');
        idsStable = J(ids) === J(mkTabs.map((t) => t.id)) && new Set(ids).size === ids.length && ids[0] === 'lm-tab-hotkeys-cfg-gameplay';
        markFn(null, 'data-lm-hk-cat', 'tools', mkPanel);
    }
    const hsJs = rd('LMexpress/engine/core/input/hotkeys-setup.js'), mbJs = rd('LMexpress/engine/core/app/app-menu-build.js');
    const markCalls = /application\._lmTabsMark\(\$\('#hotkeys > \.lm-hk-cats'\)\[0\], 'data-lm-hk-cat', c, document\.getElementById\('hotkeys-cfg'\)\)/.test(hsJs) &&
        (mbJs.match(/application\._lmTabsMark\(nav\[0\], 'data-lm-cat', (?:c|cat), document\.getElementById\('og-options'\)\)/g) || []).length === 2 &&
        !/aria-selected', String\(on\)/.test(hsJs) && !/attr\('aria-selected', String\(on\)\)/.test(mbJs);
    check('#248 review HK248-R02: both category rows (Settings, Hotkeys) through one tablist marker: the selected tab the row\'s one Tab stop (the others -1), each tab controlling the one list, the list the tabpanel named by the selected tab, stable ids, no other marker',
        !!markFn && markOk && idsStable && markCalls, J({ found: !!markFn, markOk, idsStable, markCalls, tabs: mkTabs.map((t) => [t.id, t.at['tabindex'], t.at['aria-selected']]), panel: mkPanel.at }));
    /* #248 review HK248-R03: a long factory default (BACKSPACE; CTRL+Q / CTRL+M at a larger text scale) stays in the
     * Default column: the real generated cell (hotkeys-setup.js defaultCell) holds the whole escaped name as its text
     * and title, breakable after each +; every Default cell of setHotkeysMenu comes from it (the rows built above too);
     * ogario.v3.css wraps it inside its column, with no nowrap, clipping, ellipsis or hiding (the probe hotkeys.js
     * measures the text against the Assigned column in the page) */
    const cellSrc = (/\n\s*var defaultCell = (function \(key\) \{[\s\S]*?\n\s*\});\n/.exec(hsJs) || ['', ''])[1]!;
    const cellFn = cellSrc ? vm.runInContext('(' + cellSrc + ')', vm.createContext({ _lmG1e: hkCtx['_lmG1e'], String })) as (k: string) => string : null;
    const cells = cellFn ? ['BACKSPACE', 'CTRL+Q', 'CTRL+M', '', 'A"B'].map(cellFn) : [];
    const cellOk = J(cells) === J(['<div class="default-key" title="BACKSPACE">BACKSPACE</div>', '<div class="default-key" title="CTRL+Q">CTRL+<wbr>Q</div>',
        '<div class="default-key" title="CTRL+M">CTRL+<wbr>M</div>', '<div class="default-key"></div>', '<div class="default-key" title="A&quot;B">A&quot;B</div>']);
    const builtCells = /<div class="default-key" title="W">W<\/div><div class="custom-key">/.test(html) && /<div class="default-key" title="Q">Q<\/div><div class="custom-key">/.test(html) &&
        /<div class="default-key"><\/div><div class="custom-key"><input id="hk-comm1"/.test(html) && !/default-key">'/.test(hsJs) && (hsJs.match(/defaultCell\(/g) || []).length === 3;
    const wrapCss = /#hotkeys-cfg \.default-key\{\s*white-space:normal;\s*word-break:break-word;\s*overflow-wrap:anywhere;\s*min-width:0\s*\}/.test(cssV3) &&
        !/\.default-key[^{}]*\{[^}]*(?:white-space:nowrap|text-overflow|overflow:hidden|display:none|visibility:hidden)/.test(cssV3);
    check('#248 review HK248-R03: a long factory default stays in the Default column: the whole name as text and title, breakable after +, every Default cell from the one cell builder, wrapped inside its column (nothing cut or hidden)',
        cellOk && builtCells && wrapCss, J({ cellOk, cells, builtCells, wrapCss }));
}

/* #198 the phone settings are a section of the Settings tab (Settings > Mobile / Touch): the gear button and its
 * floating panel are gone; the same controls, storage key, defaults, slider ranges, save, reset, export / import
 * and the touch controls editor stay (the real LMmobile.js functions) */
if (groups.on()) {
    const mobJs = fs.readFileSync(path.join(root, 'LMmobile', 'LMmobile.js'), 'utf8');
    const mbJs = fs.readFileSync(path.join(root, 'LMmobile', 'LMmobile-mb.js'), 'utf8');
    const edJs = fs.readFileSync(path.join(root, 'LMmobile', 'LMmobile-editor.js'), 'utf8');
    const mob = sourceAst.symbols(mobJs, 'LMmobile.js');
    /* the source as written (the declarations' code of lib/source-ast is compacted) */
    const boot = fs.readFileSync(path.join(root, 'LMmobile', 'LMmobile.ts'), 'utf8');
    /* every feature on (a touch-only phone browser with vibration, share, tilt, shake, pen, speech) */
    const ctx: Record<string, unknown> = {
        _lmmTouchOnly: true, browserFeedback: true, JSON, Math, Number, String, Object,
        window: { DeviceOrientationEvent: function () { }, DeviceMotionEvent: function () { }, PointerEvent: function () { },
            SpeechRecognition: function () { }, SpeechSynthesisUtterance: function () { }, speechSynthesis: {} },
        navigator: { vibrate() { return true; }, share() { return Promise.resolve(); } }
    };
    vm.createContext(ctx);
    vm.runInContext([mob.symbol('/boot/T'), mob.symbol('/boot/escH'), mob.symbol('/boot/canVibrate'), mob.symbol('/boot/feedbackOptions'), mob.symbol('/boot/prefs'),
        'for (const [key, , value] of feedbackOptions) prefs[key] = value; prefs.hapticDuration = "normal";',
        mob.symbol('/boot/buildSettingsHtml')].join('\n'), ctx);
    const prefs = vm.runInContext('prefs', ctx) as Record<string, unknown>;
    const html = vm.runInContext('buildSettingsHtml()', ctx) as string;
    const ids = (html.match(/\bid="[^"]+"/g) || []).map((m) => m.slice(4, -1));
    const once = (id: string): boolean => ids.filter((x) => x === id).length === 1;
    /* each former control of the gear panel, once (ranges, switches, lists, presets, share, editor) */
    const want = ['lm-js', 'lm-op', 'lm-bs', 'lm-hf', 'lm-jss', 'lm-jso', 'lm-sw', 'lm-mbswipe', 'lm-tiltaim', 'lm-shakezoom', 'lm-novib',
        'lm-stoprel', 'lm-taphap', 'lm-haptic-duration', 'lm-qcmd', 'lm-pingbtn', 'lm-tactical-radial', 'lm-touch-ripple', 'lm-pen-aim',
        'lm-voice-tactical', 'lm-read-team', 'lm-tdir', 'lm-fixjs', 'lm-lbc', 'lm-jrc', 'lm-zoombtn', 'lm-freespec', 'lm-respbtn', 'lm-ps',
        'lm-preset-std', 'lm-preset-cmp', 'lm-preset-pro', 'lm-share-exp', 'lm-share-native', 'lm-share-imp', 'lm-share-box',
        'lm-ed-open', 'lm-left-preset'].concat((vm.runInContext('feedbackOptions.map(function (o) { return "lm-" + o[0]; })', ctx) as string[]));
    const missing = want.filter((id) => !once(id));
    check('#198 Settings > Mobile / Touch: every phone setting of the old gear panel once (' + want.length + ' controls), under its heading',
        missing.length === 0 && /^<h5 class="menu-main-color" data-i18n="misc\.mobile\.section">/.test(html), 'missing or twice: ' + missing.join(', '));
    /* the native apps (#202, owner 2026-12-12: the phone features are the general mobile code's): the Android app's WebView
     * (its bridges present) shows the same rows; the iOS app's WebKit (no navigator.vibrate) offers the vibration switches
     * through its haptic bridge, enabled, where a browser without vibration says it is not supported */
    const win = ctx['window'] as Record<string, unknown>, nav = ctx['navigator'] as Record<string, unknown>;
    win['lmxNative'] = { platform: 'android', haptic() { }, getDeviceState() { return {}; } }; win['__lmxAndroid'] = {};
    const appHtml = vm.runInContext('buildSettingsHtml()', ctx) as string;
    const vib = nav['vibrate']; delete nav['vibrate']; win['lmxNative'] = { platform: 'ios', haptic() { }, getDeviceState() { return {}; } }; delete win['__lmxAndroid'];
    const iosHtml = vm.runInContext('buildSettingsHtml()', ctx) as string;
    delete win['lmxNative'];
    const noVibHtml = vm.runInContext('buildSettingsHtml()', ctx) as string;
    nav['vibrate'] = vib;
    const appSame = { android: appHtml === html, ios: iosHtml === html, noVib: /misc\.mobile\.feedback\.unsupported/.test(noVibHtml) && /id="lm-hapticDeath"[^>]* disabled/.test(noVibHtml) };
    check('#202 Mobile / Touch in the native apps: the Android app shows every row a phone browser shows; the iOS app keeps the vibration switches through its haptic bridge',
        Object.values(appSame).every(Boolean), J(appSame));
    /* the stored key and the defaults the controls start from, and the slider ranges readPrefs checks */
    const defaults = { jsSensitivity: 300, btnOpacity: 0.65, btnScale: 1.0, hudFade: 0.35, targetMode: false, swipeSplit: false, muteVibration: false, tapHaptic: false, quickCmds: false, mbMode: 'auto', mbSwipe: false, tacticalRadial: false, penAim: false, touchRipple: false, voiceTactical: false, stopOnRelease: false, pingBtn: false, fixedJoystick: false, lbCompact: false, jsResponseCurve: 'linear', zoomBtns: false, freeSpecBtn: false, jsSize: 1, jsOpacity: 1, respawnBtn: false, powerSaver: 'auto' };
    const defOk = Object.keys(defaults).every((k) => prefs[k] === (defaults as Record<string, unknown>)[k]);
    const range = (id: string): string => { const m = new RegExp('id="' + id + '" min="(\\d+)" max="(\\d+)" step="(\\d+)" value="(\\d+)"').exec(html); return m ? m.slice(1).join(',') : ''; };
    const ranges = { 'lm-js': '100,600,25,300', 'lm-op': '20,100,5,65', 'lm-bs': '50,150,5,100', 'lm-hf': '0,100,5,35', 'lm-jss': '50,200,10,100', 'lm-jso': '20,100,5,100' };
    const badRange = Object.keys(ranges).filter((id) => range(id) !== (ranges as Record<string, string>)[id]);
    check('#198 Mobile / Touch: same storage key (lm-mobile-prefs), defaults and slider ranges as the gear panel',
        /var PREF_KEY = 'lm-mobile-prefs';/.test(boot) && defOk && badRange.length === 0, J({ defOk, badRange }));
    /* the section is the first options-box of #og-options, once; its changes never reach application.setSettings */
    const inserted: unknown[] = [];
    const opts = { firstChild: 'first', insertBefore(n: unknown, ref: unknown) { inserted.push([n, ref]); (n as { parentNode: unknown }).parentNode = opts; } };
    const spEl: { parentNode: unknown } = { parentNode: null };
    let built = false;
    const mctx: Record<string, unknown> = { sp: spEl, document: { getElementById: (id: string) => (built && id === 'og-options' ? opts : null) } };
    vm.createContext(mctx);
    vm.runInContext(mob.symbol('/boot/mountMobileSettings'), mctx);
    const before = vm.runInContext('mountMobileSettings()', mctx) === false && inserted.length === 0;
    built = true;
    const mounted = vm.runInContext('mountMobileSettings()', mctx) === true && vm.runInContext('mountMobileSettings()', mctx) === true;
    check('#198 Mobile / Touch: mounted once as the first section of #og-options (waits for the menu: bounded retry and menuVisibility), changes stopped before the Settings listeners',
        before && mounted && inserted.length === 1 && (inserted[0] as unknown[])[1] === 'first',
        J({ before, mounted, inserted: inserted.length }));
    check('#198 Mobile / Touch: an options-box section; a change in it is stopped (not a gameplay setting); bounded mount retry',
        /sp\.className\s*=\s*'options-box mobileTouchGroup'/.test(boot) && /sp\.addEventListener\('change',\s*function \(e\) \{ e\.stopPropagation\(\); \}\)/.test(boot) &&
        /\+\+spMountTries >= 240\) clearInterval\(spMountTimer\)/.test(boot) && /'menuVisibility', function \(d\) \{ var shown = [^;]+; mountMobileSettings\(\);/.test(boot));
    /* no gear button, floating panel or its state left anywhere */
    const gearLeft = [/setSettingsOpen|positionSettingsPanel|lm-sp-close|settingsOpen|lm-keepmenu|mkd\('⚙'\)/.test(mobJs),
        /settingsOpen/.test(mbJs), /id: 'gear'|ctlGear/.test(edJs),
        /#lm-sp\b/.test(fs.readFileSync(path.join(root, 'LMexpress/modules/director.js'), 'utf8')),
        /settingsOpen/.test(fs.readFileSync(path.join(root, 'developers/types/mobile.d.ts'), 'utf8')),
        /ctlGear/.test(fs.readFileSync(path.join(root, 'developers/i18n/src/misc.json'), 'utf8'))];
    check('#198 the gear button, its floating panel and their references are gone (LMmobile, multibox, editor, director, types, texts)',
        gearLeft.every((x) => !x), J(gearLeft));
    /* phone vibration (#202, owner 2026-12-12: "there is no vibration"): the real canVibrate, prefs, browserFeedback,
     * readPrefs, vibrate and the feedback section (browserPulse, its LMEvents hooks, the touch laptop's death fallback)
     * with a fake navigator.vibrate. A phone whose S Pen or mouse makes any-pointer: fine (not _lmmTouchOnly) vibrates;
     * a touch laptop does not take the phone path. The native apps (owner 2026-12-12: "we don't want the vibrations and
     * stuff to be there but on general for mobiles code") take the same path, settings, cooldowns and events: the
     * Android app's WebView calls navigator.vibrate, the iOS app's WebKit (no navigator.vibrate) its haptic bridge. */
    {
        const vFrom = mobJs.indexOf('let feedbackBusyUntil'), vTo = mobJs.indexOf('/* New chat message');
        const vibSrc = [mob.symbol('/boot/canVibrate'), mob.symbol('/boot/prefs'), mob.symbol('/boot/feedbackOptions'),
            mob.symbol('/boot/browserFeedback'),
            'if (browserFeedback) { for (const [key, , value] of feedbackOptions) prefs[key] = value; prefs.hapticDuration = "normal"; }',
            'var PREF_KEY = "lm-mobile-prefs", PREF_DEFAULTS = JSON.parse(JSON.stringify(prefs)), prefsUnread = false;', mob.symbol('/boot/readPrefs'),
            'readPrefs();', mob.symbol('/boot/vibrate'), mob.symbol('/boot/laptopVibrate'), mobJs.slice(vFrom, vTo), 'this.__bf = browserFeedback; this.__prefs = prefs;'].join('\n');
        type VibRun = { bf: boolean, prefs: Record<string, unknown>, buzz: unknown[], haptic: unknown[], emit: (n: string, d: Record<string, unknown>) => void, hook: ((k: string) => void) | undefined, at: (t: number) => void,
            ctx: Record<string, unknown>, timers: Map<number, () => void>, runTimers: () => void };
        const vibRun = (o: { touchOnly: boolean, coarse: boolean, fine: boolean, active?: boolean, setting?: boolean, native?: 'android' | 'ios', context?: string, saved?: Record<string, unknown>, heldTimers?: boolean }): VibRun => {
            const buzz: unknown[] = [], haptic: unknown[] = [], L: Record<string, ((d: unknown) => void)[]> = {};
            let now = 1000;
            /* heldTimers: a timer waits for runTimers (#202 review R06), else it runs at once */
            const timers = new Map<number, () => void>();
            let timerId = 0;
            const mm = (q: string) => ({ matches: q === '(pointer: coarse)' ? o.coarse : q === '(any-pointer: fine)' ? o.fine : false });
            const win: Record<string, unknown> = {
                matchMedia: mm, addEventListener() { },
                lmUtil: { lsRead: () => ({ ok: true, value: o.saved ? JSON.stringify(o.saved) : null }) },
                LMEvents: { on(n: string, f: (d: unknown) => void) { (L[n] || (L[n] = [])).push(f); }, api: { getContext: () => o.context || 'live', isPlaying: () => true } }
            };
            /* the apps' bridges as MainActivity.java / WebViewController.swift inject them */
            if (o.native) win['lmxNative'] = { platform: o.native, haptic(k: string) { haptic.push(k); }, getDeviceState() { return {}; } };
            if (o.native === 'android') win['__lmxAndroid'] = { nativeHaptic() { } };
            const nav: Record<string, unknown> = { userActivation: { hasBeenActive: o.active !== false } };
            if (o.native !== 'ios') nav['vibrate'] = function (p: unknown) { buzz.push(p); return true; };
            const vctx: Record<string, unknown> = {
                _lmmTouchOnly: o.touchOnly, window: win, matchMedia: mm, JSON, Math, Object, Array,
                setTimeout(f: () => void) { if (!o.heldTimers) { f(); return 0; } timers.set(++timerId, f); return timerId; },
                clearTimeout(id: number) { timers.delete(id); },
                performance: { now: () => now },
                document: { hidden: false, addEventListener() { }, getElementById() { return null; } },
                navigator: nav,
                defaultmapsettings: { mobileVibration: o.setting !== false }
            };
            vm.createContext(vctx);
            vm.runInContext(vibSrc, vctx);
            return {
                bf: vctx['__bf'] === true, prefs: vctx['__prefs'] as Record<string, unknown>, buzz, haptic, hook: win['_lmMobileBrowserFeedback'] as ((k: string) => void) | undefined,
                emit: (n, d) => { (L[n] || []).forEach((f) => f(Object.assign({ context: o.context || 'live' }, d))); },
                at: (t) => { now = t; },
                ctx: vctx, timers,
                runTimers: () => { const due = Array.from(timers.values()); timers.clear(); due.forEach((f) => f()); }
            };
        };
        /* a phone with an S Pen (any-pointer: fine): death, kill (the world's hook), spawn; split stays opt-in */
        const pen = vibRun({ touchOnly: false, coarse: true, fine: true });
        pen.emit('playerDied', { active: true });
        pen.at(2000); if (pen.hook) pen.hook('kill');
        pen.at(3000); pen.emit('playerSpawned', { active: true });
        pen.at(4000); pen.emit('split', { count: 1 });
        const penOk = pen.bf && J(pen.buzz) === J([[80, 60, 100], [40], [30]]);
        const phone = vibRun({ touchOnly: true, coarse: true, fine: false });
        phone.emit('playerDied', { active: true });
        const phoneOk = phone.bf && J(phone.buzz) === J([[80, 60, 100]]);
        /* the Settings > Sounds switch off, no tap on the page (or the game's frame) yet, a replay: no call */
        const quiet = [vibRun({ touchOnly: true, coarse: true, fine: false, setting: false }), vibRun({ touchOnly: false, coarse: true, fine: true, active: false }),
            vibRun({ touchOnly: true, coarse: true, fine: false, context: 'replay' })].map((r) => { r.emit('playerDied', { active: true }); if (r.hook) r.hook('kill'); return r.buzz.length; });
        /* a touch laptop (trackpad primary): no phone feedback; its death fallback obeys the switch */
        const lap = vibRun({ touchOnly: false, coarse: false, fine: true }), lapOff = vibRun({ touchOnly: false, coarse: false, fine: true, setting: false });
        lap.emit('playerDied', { active: true }); lapOff.emit('playerDied', { active: true });
        const lapOk = !lap.bf && J(lap.buzz) === J([[100, 50, 100]]) && lapOff.buzz.length === 0;
        /* the Android app: the phone path through navigator.vibrate, never its haptic bridge; the death cooldown, a
         * per-event switch (Kill off), Settings > Sounds > Mobile vibration and the userActivation gate apply as in Chrome */
        const and = vibRun({ touchOnly: true, coarse: true, fine: false, native: 'android', saved: { hapticKill: false } });
        and.emit('playerDied', { active: true });
        and.at(1200); and.emit('playerDied', { active: true });
        and.at(2000); if (and.hook) and.hook('kill');
        and.at(3000); if (and.hook) and.hook('virus');
        const andQuiet = [vibRun({ touchOnly: true, coarse: true, fine: false, native: 'android', setting: false }),
            vibRun({ touchOnly: true, coarse: true, fine: false, native: 'android', active: false })].map((r) => { r.emit('playerDied', { active: true }); return r.buzz.length + r.haptic.length; });
        const andOk = and.bf && J(and.buzz) === J([[80, 60, 100], [30, 30, 30, 30, 30]]) && and.haptic.length === 0 && andQuiet.every((n) => n === 0);
        /* the iOS app (no navigator.vibrate): the same events through lmxNative.haptic (a death: two heavy pulses, a kill: medium) */
        const ios = vibRun({ touchOnly: true, coarse: true, fine: false, native: 'ios' });
        ios.emit('playerDied', { active: true });
        ios.at(2000); if (ios.hook) ios.hook('kill');
        const iosOff = vibRun({ touchOnly: true, coarse: true, fine: false, native: 'ios', setting: false });
        iosOff.emit('playerDied', { active: true });
        const iosOk = ios.bf && J(ios.haptic) === J(['heavy', 'heavy', 'medium']) && iosOff.haptic.length === 0;
        /* "No vibration" chosen on the old path (the apps until now) keeps the events silent; Split / Feed follow Tap vibration */
        const muted = vibRun({ touchOnly: true, coarse: true, fine: false, native: 'android', saved: { muteVibration: true, tapHaptic: true } });
        muted.emit('playerDied', { active: true });
        const mutedOk = muted.buzz.length === 0 && muted.prefs['hapticDeath'] === false && muted.prefs['hapticSplit'] === true &&
            vibRun({ touchOnly: true, coarse: true, fine: false, saved: { muteVibration: true, hapticDeath: true } }).prefs['hapticDeath'] === true;
        /* #202 review R06: the iOS bridge's delayed second pulse is one pending timer; Mobile vibration off, the event's own
         * switch off, a server change, a replay, a hidden page or a higher-priority pulse in between: no stale pulse */
        const iosCase = (between: (r: VibRun) => void) => {
            const r = vibRun({ touchOnly: true, coarse: true, fine: false, native: 'ios', heldTimers: true });
            r.emit('playerDied', { active: true });
            const pending = r.timers.size;
            between(r);
            r.runTimers();
            return { haptic: r.haptic, pending, left: r.timers.size };
        };
        const r06 = {
            plain: iosCase(() => { }),
            off: iosCase((r) => { (r.ctx['defaultmapsettings'] as Record<string, unknown>)['mobileVibration'] = false; r.emit('settingsChange', { key: 'mobileVibration', value: false }); }),
            offNoEvent: iosCase((r) => { (r.ctx['defaultmapsettings'] as Record<string, unknown>)['mobileVibration'] = false; }),
            eventOff: iosCase((r) => { r.prefs['hapticDeath'] = false; }),
            server: iosCase((r) => { r.emit('serverChange', {}); }),
            replay: iosCase((r) => { r.emit('replayStart', {}); }),
            hidden: iosCase((r) => { (r.ctx['document'] as Record<string, unknown>)['hidden'] = true; }),
            replaced: iosCase((r) => { r.at(1050); r.emit('disconnect', {}); })
        };
        const r06Ok = J(r06.plain.haptic) === J(['heavy', 'heavy']) && r06.plain.pending === 1 &&
            ['off', 'offNoEvent', 'eventOff', 'server', 'replay', 'hidden'].every((k) => J(r06[k as keyof typeof r06].haptic) === J(['heavy']) && r06[k as keyof typeof r06].left === 0) &&
            /* the disconnect (priority 6) cancels the death's pending pulse and keeps only its own: heavy, heavy, heavy */
            J(r06.replaced.haptic) === J(['heavy', 'heavy', 'heavy']) && r06.replaced.left === 0;
        check('#202 review R06: the iOS haptic bridge\'s delayed second pulse is one pending timer, cancelled by Mobile vibration off, the event\'s switch off, a server change, a replay, a hidden page and a newer pulse (only that one\'s second pulse follows)',
            r06Ok, J(r06));
        check('#202 phone vibration: a phone vibrates on death, kill and spawn also with an S Pen or mouse (any-pointer: fine); none with Settings > Sounds > Mobile vibration off, before a tap or in a replay; a touch laptop keeps the old path; the Android app takes the same path, settings and cooldowns through navigator.vibrate, the iOS app through its haptic bridge; a stored No vibration stays silent',
            penOk && phoneOk && quiet.every((n) => n === 0) && lapOk && andOk && iosOk && mutedOk,
            J({ pen: [pen.bf, pen.buzz], phone: [phone.bf, phone.buzz], quiet, lap: [lap.bf, lap.buzz, lapOff.buzz], and: [and.bf, and.buzz, and.haptic, andQuiet], ios: [ios.bf, ios.haptic, iosOff.haptic], muted: [muted.buzz, muted.prefs['hapticDeath'], muted.prefs['hapticSplit']] }));
    }
    /* save (each control saves lm-mobile-prefs; #212: another tab's changes stay, lmBagText), reset (Settings reset link), export / import (LM_EXPORT_KEYS and the
     * import's live reload), the editor (Edit controls, the left-handed preset) */
    const appMenu = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-menu.js'), 'utf8');
    const mapSet = fs.readFileSync(path.join(root, 'LMexpress/engine/core/settings/map-settings.js'), 'utf8');
    const saves = (boot.match(/savePrefs\(\)/g) || []).length;
    const keep = {
        save: saves >= 25 && /function savePrefs\(\): boolean \{\s*var saved = false;\s*try \{\s*if \(prefsUnread\) \{[^\n]*\}[^]*?lmBagText\(PREF_KEY, [^]*?localStorage\.setItem\(PREF_KEY, JSON\.stringify\(prefs\)\);/.test(boot),
        reset: /_lmResetStoredSettings\(\[[^\]]*'lm-mobile-prefs'\][,)]/.test(appMenu),
        exp: /\{ key: 'lm-mobile-prefs', type: 'o' \}/.test(mapSet) && /\{ key: 'lm-mobile-layouts', type: 'o'(?:, entries: lmTouchLayoutsFit)? \}/.test(mapSet),
        imp: /changed\('lm-mobile-prefs'\) && MH/.test(appMenu) && /MH\.reloadPrefs\(\)/.test(appMenu),
        editor: /var edOpenBtn = mmNeed\(sp\.querySelector\('#lm-ed-open'\)\);\s*edOpenBtn\.addEventListener\('click', function \(\) \{\s*settingsEditor\(function \(\) \{ if \(window\.LMMobileEditor && window\.LMMobileEditor\.open\) window\.LMMobileEditor\.open\(\); \}, edOpenBtn\);/.test(boot) && /function openEditor\(\) \{\s*loadEditor\(function \(\) \{ if \(window\.LMMobileEditor && window\.LMMobileEditor\.open\) window\.LMMobileEditor\.open\(\); \}(?:, function \(\) \{ shareToast\('warning', 'misc\.mobile\.editorLoadFailed'\); \})?\);/.test(boot) &&
            /ed\.openPreset\('left'\)/.test(boot)
    };
    check('#198 Mobile / Touch keeps save, the Settings reset, export / import with live reload and the touch controls editor',
        Object.values(keep).every(Boolean), J(keep));
    /* the windows take the main menu panel's theme (#198 owner, 2026-12-12): Themes' menu picture over the panel
     * colour as the menu panels lay it out (ui-kit --lm-w-bg: the Gamepad window and every ui-kit window), and the
     * shared modal container (stores, leagues, profile) over its inline plain panel colour */
    const kit = fs.readFileSync(path.join(root, 'LMexpress/modules/theme/ui-kit.ts'), 'utf8');
    const chrome = fs.readFileSync(path.join(root, 'LMexpress/modules/theme/modal-chrome.ts'), 'utf8');
    const gp = fs.readFileSync(path.join(root, 'LMexpress/modules/gamepad-ui.ts'), 'utf8');
    const apply = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-theme-apply.ts'), 'utf8');
    const themed = {
        menuVar: /'menuBgVarCSS', ':root\{--lm-menu-bg:' \+ bgUrl \+ '\}'/.test(apply) && /background-size:100vw 100vh!important;background-attachment:fixed!important/.test(apply),
        kit: /'--lm-w-bg:var\(--lm-menu-bg, none\) center\/100vw 100vh no-repeat fixed,linear-gradient\(' \+ s1 \+ ',' \+ s1 \+ '\);'/.test(kit),
        head: /'--lm-w-head:linear-gradient\(180deg,' \+ s2 \+ ' 0%,' \+ s2 \+ ' 70%,transparent 100%\);'/.test(kit),
        chrome: /\.lm-modal-overlay \.lm-modal-container\{[^}]*background:var\(--lm-w-bg,var\(--lm-pc,#00243e\)\) !important;/.test(chrome.replace(/' \+\s*\/\*[\s\S]*?\*\/\s*'|'\s*\+\s*'/g, '')),
        gamepad: /background:var\(--lm-w-bg,' \+ c\.pc \+ '\)/.test(gp) && /modal\.classList\.add\('lm-modal-container', 'lm-w'\)/.test(gp) && !/'rgba\(255,255,255,0\.05\)'/.test(gp)
    };
    check('#198 windows follow the main menu theme: menu picture over the panel colour (ui-kit, Gamepad window, shared modal container)',
        Object.values(themed).every(Boolean), J(themed));
    /* #200: the windows #198 left with their own plain box take --lm-w-bg too (each calls ui-kit first, so the
     * variable exists), and no window title bar is an opaque panel-colour gradient any more (--lm-w-head, with
     * the old gradient only as its fallback) */
    const own: Record<string, string> = {
        'LMexpress/engine/core/rooms/private-rooms.ts': "background:var(--lm-w-bg,' + pc + ')",
        'LMexpress/engine/core/ui/match-results.ts': "'background:var(--lm-w-bg,' + vpc + ')",
        'LMexpress/modules/admin/ban-system.ts': 'background:var(--lm-w-bg,transparent)',
        'LMexpress/modules/shop/shop-modal.ts': "background: var(--lm-w-bg, ' + t.pc + ') !important",
        'LMexpress/modules/shop/shop-payment.ts': "'background:var(--lm-w-bg,' + t.pc + ');'",
        'LMexpress/modules/ui/promo.ts': '.modal-content{background:var(--lm-w-bg,var(--lm-pc,#00243e))',
        'LMexpress/modules/settings/settings-ui.ts': "'#lm-history-box{width:min(620px,96vw);max-height:82vh;display:flex;flex-direction:column;background:var(--lm-w-bg,var(--lm-pc,#00243e));"
    };
    const ownBad = Object.keys(own).filter(p => {
        const s = fs.readFileSync(path.join(root, p), 'utf8');
        return s.indexOf(own[p]) < 0 || s.indexOf("window.lmUiKit === 'function') window.lmUiKit()") < 0;
    });
    const heads = ['LMexpress/engine/core/rooms/private-rooms.ts', 'LMexpress/engine/core/ui/match-results.ts', 'LMexpress/modules/shop/shop-modal.ts',
        'LMexpress/modules/ui/promo.ts', 'LMexpress/modules/store/shop-hub.ts', 'LMexpress/modules/theme/modal-chrome.ts'];
    const headBad = heads.filter(p => {
        const s = fs.readFileSync(path.join(root, p), 'utf8').replace(/var\(--lm-w-head,\s*linear-gradient\((?:[^()]|\([^()]*\))*\)\)/g, '');
        return /linear-gradient\(180deg,\s*(?:' \+ (?:t\.)?pc2 \+ '|var\(--lm-pc2,#002f52\)) 0%,\s*(?:' \+ (?:t\.)?pc \+ '|var\(--lm-pc,#00243e\)) 100%\)/.test(s);
    });
    /* the Settings History window had fixed GitHub-like colours; the game over card's buttons were emoji */
    const hist = fs.readFileSync(path.join(root, 'LMexpress/modules/settings/settings-ui.ts'), 'utf8');
    const go = fs.readFileSync(path.join(root, 'LMexpress/engine/core/ui/match-results.ts'), 'utf8');
    const fixedLook = {
        history: !/#161b22|#79c0ff|--lm-bg-panel|--lm-text\b/.test(hist) && hist.indexOf("closeBtn.className = 'lm-hist-x';") >= 0,
        /* compact Settings / Themes rows with a mouse only; touch screens keep the larger rows */
        compact: /@media \(hover:hover\) and \(pointer:fine\)\{\r?\n#og-options label\{padding:4px 12px\}/.test(fs.readFileSync(path.join(root, 'LMexpress/css/ogario.v3.css'), 'utf8')),
        /* the chat toolbar's close and voice buttons, the friends' refresh: icons, not text or emoji */
        chatIcons: ((v: string) => v.indexOf('<i class="fa fa-times" aria-hidden="true"></i></a>') > 0 && v.indexOf('<i class="fa fa-microphone" aria-hidden="true"></i></a>') > 0 &&
            !/>X<\/a>|>🎤<\/a>/.test(v))(fs.readFileSync(path.join(root, 'LMexpress/modules/voice/voice-chat.ts'), 'utf8')) &&
            fs.readFileSync(path.join(root, 'LMexpress/modules/social/friends.ts'), 'utf8').indexOf("refreshIcon.className = 'fa fa-refresh';") > 0,
        /* the right-click team menus: the window look over the vendor's white menu, one icon per item */
        contextMenu: /\nmenu\.context-menu-default\{width:auto;[^}]*background:var\(--lm-w-bg,var\(--lm-pc,#00243e\)\)/.test(fs.readFileSync(path.join(root, 'LMexpress/css/ogario.v3.css'), 'utf8')) &&
            fs.readFileSync(path.join(root, 'LMexpress/engine/core/ui/gui-context-chat.ts'), 'utf8').indexOf("get name() { return lmT(key).replace(/^[\\u2190-\\u21FF\\u2600-\\u27BF]\\s*/, ''); },") > 0,
        gameOverIcons: ['fa-clipboard', 'fa-link', 'fa-camera'].every(c => go.indexOf('<i class="fa ' + c + '" aria-hidden="true"></i>') >= 0) && !/>(?:📋|📸|\\ud83d\\udd17)<\/div>/.test(go)
    };
    check('#200 the windows #198 left out follow the main menu theme (room, game over, ban notice, skins shop, payment warning, promo, Settings History) and title bars use --lm-w-head; game over buttons are Font Awesome icons',
        !ownBad.length && !headBad.length && Object.values(fixedLook).every(Boolean), J({ ownBad, headBad, fixedLook }));
    /* #200 review 7644341383 */
    {
        const rdJs = (p: string): string => fs.readFileSync(path.join(root, p), 'utf8');
        /* UI200-R01: the game over card's styles are the live theme variables (no snapshot value in its markup or
         * stylesheet: the canvas drawings keep the values); the skins shop restyles on a theme change and on reopen */
        const goLines = go.split(/\r?\n/).filter((l) => !/\b(?:gx|ctx|g)\.|addColorStop|LMDeathRecap|var (?:mc|pc|pc2|tc|tc2) = /.test(l));
        const goSnap = goLines.filter((l) => /' \+ (?:mc|pc|pc2|tc|tc2) \+ '|[=?:] (?:mc|tc2|tc)(?: :|;)/.test(l));
        const shopModal = rdJs('LMexpress/modules/shop/shop-modal.ts');
        const sync = rdJs('LMexpress/modules/theme/theme-sync.js');
        /* the real theme-sync.js: three quick theme changes, one themeChange once it settles (also with no frame peers) */
        const timers: Array<() => void> = [];
        const emitted: string[] = [];
        const sCtx: Record<string, unknown> = {
            console, URL, location: { href: 'https://www.legendmod.ml/play.html', origin: 'https://www.legendmod.ml', protocol: 'https:' },
            document: { addEventListener() { }, documentElement: { style: { setProperty() { } } } },
            addEventListener() { },
            setTimeout: (f: () => void) => { timers.push(f); return timers.length; },
            clearTimeout: (id: number) => { if (id > 0 && id <= timers.length) timers[id - 1] = () => { }; },
            _lmHooks: { has: (n: string) => n === 'themeChange', emit: (n: string) => { emitted.push(n); } },
            lmThemeData: () => ({})
        };
        sCtx['window'] = sCtx;
        sCtx['lmWinGet'] = (n: string) => sCtx[n];
        sCtx['lmWinSet'] = (n: string, v: unknown) => { sCtx[n] = v; };
        vm.createContext(sCtx);
        vm.runInContext(sync, sCtx, { filename: 'theme-sync.js' });
        const tcApi = (sCtx['LM'] as { theme: { themeChanged(): void } }).theme;
        tcApi.themeChanged(); tcApi.themeChanged(); tcApi.themeChanged();
        timers.slice().forEach((f) => f());
        const r01 = {
            goLive: !goSnap.length && go.indexOf("var V = function (n: string, v: string): string { return 'var(--lm-' + n + ',' + v + ')'; };") > 0,
            hookOnce: J(emitted) === J(['themeChange']),
            shopRestyle: /_lmHooks\.on\('themeChange', function \(\) \{\s*if \(document\.getElementById\('skinShopStyles'\)\) injectShopStyles\(_theme\(\)\);/.test(shopModal) &&
                /injectShopStyles\(_theme\(\)\);\s*\$\('#specialShopModal'\)\.show\(\)/.test(shopModal)
        };
        /* UI200-R03: the real vendor menu and the real lmCtxFresh: an open after a language change shows the new words */
        const gcc = rdJs('LMexpress/engine/core/ui/gui-context-chat.js');
        const freshSrc = (gcc.match(/function lmCtxFresh\([\s\S]*?\n\}/) || [''])[0];
        type CmEl = { tag: string; cls: string[]; children: CmEl[]; textContent: string; style: Record<string, string> };
        const mkCm = (tag: string): CmEl & Record<string, unknown> => {
            const e = { tag, cls: [] as string[], children: [] as CmEl[], textContent: '', style: {} as Record<string, string> } as CmEl & Record<string, unknown>;
            e['classList'] = { add: (c: string) => { e.cls.push(c); }, remove() { }, contains: (c: string) => e.cls.includes(c) };
            e['appendChild'] = (c: CmEl) => { e.children.push(c); return c; };
            e['addEventListener'] = () => { };
            e['querySelectorAll'] = (sel: string) => {
                const out: CmEl[] = [];
                const walk = (x: CmEl): void => { for (const c of x.children) { if (c.cls.includes(sel.slice(1))) out.push(c); walk(c); } };
                walk(e);
                return out;
            };
            return e;
        };
        let lang = 'en';
        const cmCtx: Record<string, unknown> = { document: { createElement: mkCm, body: mkCm('body') }, window: { innerWidth: 1000, innerHeight: 800 } };
        vm.createContext(cmCtx);
        vm.runInContext(rdJs('LMexpress/vendor/context-menu.min.js') + '\n;this.ContextMenu = ContextMenu;\n' + freshSrc + '\n;this.lmCtxFresh = typeof lmCtxFresh === "function" ? lmCtxFresh : null;', cmCtx);
        const items = [{ icon: 'bomb', get name() { return lang === 'en' ? 'Virus here' : 'Ιός εδώ'; }, action() { } }];
        const CM = cmCtx['ContextMenu'] as new (o: unknown) => { menu: CmEl };
        const cm = new CM({ theme: 'default', items });
        const txt = (): string => (cm.menu as unknown as { querySelectorAll(s: string): CmEl[] }).querySelectorAll('.context-menu-default-text').map((x) => x.textContent).join();
        const before = txt();
        lang = 'el';
        const freshFn = cmCtx['lmCtxFresh'] as ((m: unknown, i: unknown) => void) | null;
        if (freshFn) freshFn(cm, items);
        const r03 = {
            fresh: before === 'Virus here' && txt() === 'Ιός εδώ',
            everyOpen: (gcc.match(/\.show\(evt\.pageX, evt\.pageY\)/g) || []).length === 2 &&
                /lmCtxFresh\(menuLeft, menuLeftItems\);\s*menuLeft\.show\(/.test(gcc) && /lmCtxFresh\(menuLeft4, menuLeft4Items\);\s*menuLeft4\.show\(/.test(gcc)
        };
        /* UI200-R04: the Settings History window is a dialog, Esc for the window in front first (preview, then the
         * window; on window in capture, no document listener), keys kept from the game, focus in and back, the words
         * follow a language change, the close button has the touch control height */
        const r04 = {
            dialog: hist.indexOf("box.setAttribute('role', 'dialog');") > 0 && hist.indexOf("box.setAttribute('aria-labelledby', 'lm-history-title');") > 0,
            /* the shared window controller (modal-chrome.js LM.ui.windowControl: window capture, the stack's escFor) */
            esc: /lmUi\.windowControl\(\{\s*root: function \(\) \{ return backdrop; \}/.test(hist) && hist.indexOf('if (ctl) ctl.listen();') > 0 && hist.indexOf("document.addEventListener('keydown', onKey)") < 0 &&
                /if \(pvOpen\) closePreview\(pvOpen\);\s*else close\(\);/.test(hist) &&
                /* a window of the window stack (#209 browser check: untracked, one Esc over the Shop closed the Shop and left it open) */
                hist.indexOf("box.className = 'lm-w lm-modal-container';") > 0,
            keys: hist.indexOf("box.addEventListener('keydown', function (ev) { if (ev.key !== 'Escape') ev.stopPropagation(); });") > 0,
            focus: hist.indexOf('closeBtn.focus({ preventScroll: true })') > 0 && /back\.isConnected && typeof back\.focus === 'function'/.test(hist),
            lang: /offLang = window\.LMi18n\.onChange\(function \(\) \{[\s\S]{0,200}title\.textContent = xT\('lmx\.ex\.historyTitle'\);/.test(hist) && hist.indexOf('if (offLang) { offLang(); offLang = null; }') > 0,
            touch: hist.indexOf('.lm-hist-x{min-width:var(--lm-w-x,36px);min-height:var(--lm-w-ctl,28px);') > 0
        };
        /* UI200-R06: icon-only controls have a name: the voice to text anchor (a toggle), the game over buttons (native buttons) */
        const vc = rdJs('LMexpress/modules/voice/voice-chat.ts');
        const r06 = {
            voice: /class="voice-start icon-mic"[^>]*role="button"[^>]*aria-pressed="false"[^>]*aria-label="' \+ _lmvoE\('settings\.hk-voiceChat'\) \+ '" data-i18n-aria-label="settings\.hk-voiceChat"/.test(vc),
            goButtons: ['lm-go-close', 'lm-go-copy', 'lm-go-share', 'lm-go-dlcard'].every((id) => new RegExp('<button type="button" id="' + id + '" class="lm-go-btn"[^>]*data-i18n-aria-label="[^"]+" aria-label="').test(go)) &&
                !/<div id="lm-go-(?:close|copy|share|dlcard)"/.test(go) && !/onmouseover="this\.style\.color/.test(go)
        };
        check('#200 review UI200-R01/R03/R04/R06: live theme variables in the game over card, the skins shop restyles on a theme change (one themeChange per settled change), team menus in the language of now, Settings History dialog / Esc / keys / focus / language / touch size, named icon controls',
            Object.values(r01).every(Boolean) && Object.values(r03).every(Boolean) && Object.values(r04).every(Boolean) && Object.values(r06).every(Boolean),
            J({ r01, goSnap: goSnap.slice(0, 3), r03, r04, r06 }));
        /* #200 follow-up (review 7650729459). UI200-R04: the shared modal trap (the real modal-chrome.js LM.ui.trapFocus):
         * Tab on the last control goes to the first, Shift+Tab on the first to the last, a Tab with the focus outside
         * goes in; the Tab it moves is taken (prevented, not passed on to the game); hidden and tabindex=-1 controls
         * are skipped; a control added later (the Restore preview) counts; a window not in front, another key or a
         * released / removed window does nothing. Settings History uses it, releases it on close and hands the focus
         * back to its own controls when the preview or the rows it held go */
        type TEl = { name: string; tabIndex: number; shown: boolean; getClientRects(): { length: number }; focus(): void };
        const tDoc = { activeElement: null as TEl | { name: string } | null, body: { name: 'body' }, ls: [] as ((e: unknown) => void)[],
            addEventListener(t: string, fn: (e: unknown) => void, cap?: boolean) { if (t === 'keydown' && cap === true) this.ls.push(fn); },
            removeEventListener(t: string, fn: (e: unknown) => void, cap?: boolean) { if (t === 'keydown' && cap === true) this.ls = this.ls.filter((f) => f !== fn); } };
        const mkT = (name: string, tabIndex = 0): TEl => ({ name, tabIndex, shown: true, getClientRects() { return { length: this.shown ? 1 : 0 }; }, focus() { tDoc.activeElement = this; } });
        const tClose = mkT('close'), tRestore = mkT('restore'), tHidden = mkT('hidden'), tMinus = mkT('minus', -1), tClear = mkT('clear'), tApply = mkT('apply');
        tHidden.shown = false;
        let tStops: TEl[] = [tClose, tRestore, tHidden, tClear, tMinus];
        const tBox = { isConnected: true, querySelectorAll: () => tStops, contains: (x: unknown) => tStops.indexOf(x as TEl) >= 0, focus() { tDoc.activeElement = tBox as unknown as TEl; }, name: 'box' };
        let tFront = true;
        const tCtx: Record<string, unknown> = { console, Date, setInterval, clearInterval, document: tDoc, LMWinStack: { escFor: () => tFront } };
        tCtx['window'] = tCtx;
        vm.createContext(tCtx);
        vm.runInContext(rdJs('LMexpress/modules/theme/modal-chrome.js'), tCtx, { filename: 'modal-chrome.js' });
        const trapFn = ((tCtx['LM'] as { ui?: { trapFocus?: (b: unknown, w?: unknown) => () => void } }).ui || {}).trapFocus;
        const key = (at: TEl | { name: string }, shift = false, k = 'Tab'): string => {
            tDoc.activeElement = at;
            let p = '', s = '';
            const ev = { key: k, keyCode: k === 'Tab' ? 9 : 65, shiftKey: shift, preventDefault() { p = 'P'; }, stopPropagation() { s = 'S'; } };
            tDoc.ls.slice().forEach((f) => f(ev));
            return p + s + ':' + (tDoc.activeElement ? tDoc.activeElement.name : 'none');
        };
        let trap: Record<string, unknown> = { made: typeof trapFn === 'function' };
        if (typeof trapFn === 'function') {
            const untrap = trapFn(tBox, { name: 'backdrop' });
            trap = {
                wrapEnd: key(tClear) === 'PS:close', wrapStart: key(tClose, true) === 'PS:clear', middle: key(tRestore) === ':restore',
                fromOutside: key(tDoc.body) === 'PS:close' && key(tDoc.body, true) === 'PS:clear', otherKey: key(tClear, false, 'a') === ':clear'
            };
            tStops = [tClose, tRestore, tHidden, tClear, tMinus, tApply];
            trap['later'] = key(tClear) === ':clear' && key(tApply) === 'PS:close';
            tFront = false;
            trap['notFront'] = key(tApply) === ':apply';
            tFront = true;
            untrap(); untrap();
            trap['released'] = tDoc.ls.length === 0 && key(tApply) === ':apply';
            trapFn(tBox);
            tBox.isConnected = false;
            trap['removed'] = key(tApply) === ':apply' && tDoc.ls.length === 0;
        }
        const histFocus = hist.indexOf('LM.ui.trapFocus(box, backdrop)') > 0 && /if \(untrap\) \{ untrap\(\); untrap = null; \}/.test(hist) &&
            /if \(pvOpen\) closePreview\(pvOpen\);\s*else close\(\);/.test(hist) && hist.indexOf("cancel.addEventListener('click', function () { closePreview(pv); });") > 0 &&
            /if \(hadFocus\) focusIn\(pvBack\);/.test(hist) && /renderRows\(\);\s*focusIn\(\);\s*\}\);/.test(hist) && (hist.match(/focusIn\(\);/g) || []).length >= 4;
        /* UI200-R06: the game over header buttons take the shared control size on a touch screen, in their own row (no
         * overlap with the title); the card has no referral link any more and Share shares the plain site address */
        const goTouch = go.indexOf('@media (pointer:coarse){.lm-go-head{display:flex;flex-wrap:wrap;') > 0 &&
            go.indexOf('.lm-go-head .lm-go-btn{position:static;width:var(--lm-w-ctl,36px);height:var(--lm-w-ctl,36px)') > 0 &&
            go.indexOf('.lm-go-head #lm-go-close{order:1;margin-left:auto}.lm-go-head .lm-go-title{order:2;flex:1 0 100%}') > 0 &&
            go.indexOf('<div class="lm-go-head" style="') > 0 && go.indexOf('<div class="lm-go-title" style="') > 0;
        const goNoRef = go.indexOf('lm-go-reflink') < 0 && go.indexOf('lm-go-refurl') < 0 && go.indexOf('?ref=') < 0 &&
            go.indexOf("var url = 'https://www.legendmod.ml/';") > 0;
        /* UI200-R02: a text field's backing is panel colour 2 (the menu's own fields), not 22-25% black over the picture */
        const kit = rdJs('LMexpress/modules/theme/ui-kit.ts'), room = rdJs('LMexpress/engine/core/rooms/private-rooms.ts');
        const fieldBacking = kit.indexOf("'--lm-w-field:' + s2 + '}'") > 0 && kit.indexOf('--lm-w-field:rgba(0,0,0') < 0 &&
            room.indexOf("background:var(--lm-w-field,' + pc2 + ')") > 0 && room.indexOf('background:rgba(0,0,0,0.25)') < 0;
        /* UI200-R02, the rest: the title bars keep panel colour 2 under the title (to 70%) and fade only below it; the
         * Settings History rows and the Premium Potions cards are backed by the field colour, not a 6% shade or a 12%
         * tier tint straight over the menu picture */
        const pot = rdJs('LMexpress/modules/store/potions-store.ts');
        const restBacking = kit.indexOf("'--lm-w-head:linear-gradient(180deg,' + s2 + ' 0%,' + s2 + ' 70%,transparent 100%);'") > 0 &&
            kit.indexOf("' 0%,transparent 100%);'") < 0 &&
            /'\.lm-hist-row\{[^}']*background:var\(--lm-w-field,var\(--lm-pc2,#002f52\)\);/.test(hist) && hist.indexOf('background:var(--lm-w-btn,rgba(255,255,255,.04))') < 0 &&
            pot.indexOf("background:linear-gradient(' + colors.bg + ',' + colors.bg + '),var(--lm-w-field,' + t.pc2 + ');") > 0 &&
            pot.indexOf(";background:' + colors.bg + ';") < 0 &&
            /* the preview's Cancel (btn-default) is not white on white (headless Chrome: contrast 1:1) */
            hist.indexOf("'.lm-hist-pbtns .btn-default{background:var(--lm-w-btn,rgba(255,255,255,.06));") > 0;
        check('#200 follow-up UI200-R02/R04/R06: the shared modal Tab trap (wraps both ways, takes the Tab from the game, live controls, front window only, released), Settings History uses it and keeps the focus in it, touch-size game over header buttons in their own row, no referral link on the game over card (Share: the plain site address), fields, title bars, Settings History rows and potion cards backed by panel colour 2',
            Object.values(trap).every(Boolean) && Object.keys(trap).length === 9 && histFocus && goTouch && goNoRef && fieldBacking && restBacking,
            J({ trap, histFocus, goTouch, goNoRef, fieldBacking, restBacking }));
    }
    /* #200 review 7657309104 */
    {
        const rdJs = (p: string): string => fs.readFileSync(path.join(root, p), 'utf8');
        /* UI200-R01/R02 follow-up: the potion windows and the shared store header take their text and boxes from the
         * live theme variables (the snapshot only as the fallback), like their live backing, so an open window follows a
         * dark to light change and back. The real potions-store.js: catalogue and detail built on a dark snapshot, then
         * every theme colour it wrote must resolve through var(--lm-...), the snapshot only inside the fallback */
        const potJs = rdJs('LMexpress/modules/store/potions-store.js'), chromeJs = rdJs('LMexpress/modules/theme/modal-chrome.js');
        const dark = { mc: '#01d9cc', pc: '#00243e', pc2: '#002f52', tc: '#fafafb', tc1: '#fafafb', tc2: '#8096a7', bg: '#00243e', panelBg: '#002f52', cardBg: '#00243e', border: 'rgba(255,255,255,0.12)', b1: '#018cf6', b1h: '#0176ce', b2: '#00b9e8', b3: '#8d5fe6', b4: '#bf00aa', b4h: '#a80096', btc: '#ffffff' };
        type PEl = { tagName: string; style: { cssText: string }; children: PEl[]; innerHTML: string; textContent: string; [k: string]: unknown };
        const made: PEl[] = [];
        const mkP = (tag: string): PEl => {
            const e: PEl = { tagName: tag.toUpperCase(), style: { cssText: '' }, children: [], innerHTML: '', textContent: '' };
            e['appendChild'] = (c: PEl) => { e.children.push(c); return c; };
            e['addEventListener'] = () => { };
            e['setAttribute'] = () => { };
            e['querySelector'] = () => null;
            e['querySelectorAll'] = () => [];
            e['remove'] = () => { };
            e['closest'] = () => null;
            made.push(e);
            return e;
        };
        const pCtx: Record<string, unknown> = {
            console, document: { createElement: mkP, body: mkP('body'), addEventListener() { }, getElementById: () => null, querySelector: () => null },
            addEventListener() { }, setTimeout: () => 0, clearTimeout() { }
        };
        pCtx['window'] = pCtx;
        const potInfo = { productId: 'potion_superior', purchaseId: 'p1', price: 100, currency: 'coins', coinText: '100', skinPieces: 2, minSpecialPieces: 3 };
        pCtx['getAgarPremiumPotionCatalog'] = () => [potInfo];
        pCtx['getAgarPremiumPotionInfo'] = () => potInfo;
        pCtx['LM'] = {
            theme: { getModalTheme: () => Object.assign({}, dark), formatPrice: (v: unknown) => String(v) },
            ui: { createModalOverlay: () => mkP('div'), createStoreHeader: () => mkP('header') },
            utils: {}
        };
        vm.createContext(pCtx);
        let potRan = true;
        try {
            vm.runInContext(potJs, pCtx, { filename: 'potions-store.js' });
            const store = (pCtx['LM'] as { store: { showPremiumPotionsModal(): unknown; showPotionDetailModal(t: string): unknown } }).store;
            store.showPremiumPotionsModal();
            potRan = store.showPotionDetailModal('potion_superior') === true;
        } catch (e) { potRan = false; }
        const styles = made.map((e) => e.style.cssText + ' ' + e.innerHTML).join('\n');
        const snapHex = new Set([dark.tc, dark.tc2, dark.mc, dark.pc, dark.pc2]);
        /* a snapshot colour is allowed only as a var(--lm-x, fallback) */
        const bare = (styles.replace(/var\(--lm-[a-z0-9-]+,\s*(#[0-9a-f]{3,8})\)/gi, '').match(/#[0-9a-f]{6}\b/gi) || []).filter((h) => snapHex.has(h.toLowerCase()));
        const potLive = { ran: potRan && made.length > 5, noBare: bare.length === 0, nameLive: styles.indexOf('color:var(--lm-tc,' + dark.tc + ')') >= 0 };
        /* the shared store header (boost and potion stores): the title and the close button follow the live title bar */
        const header = /heading\.style\.cssText = 'font-size:22px;font-weight:900;color:var\(--lm-tc,' \+ t\.tc1 \+ '\);';/.test(chromeJs) &&
            /color:var\(--lm-tc2,' \+ t\.tc2 \+ '\);' \+/.test(chromeJs) && !/color:' \+ t\.tc[12]? \+ '/.test(chromeJs);
        /* UI200-R03: the real lmCtxPlace (gui-context-chat.js) after the real vendor show(): the reviewer's cases on a
         * 320 x 360 screen stay inside it with the 8 px margin; a box taller than the screen scrolls inside; a scrolled
         * page places in page coordinates; a centred click keeps its point */
        const gcc = rdJs('LMexpress/engine/core/ui/gui-context-chat.js');
        const placeSrc = (gcc.match(/function lmCtxPlace\([\s\S]*?\n\}/) || [''])[0];
        const place = (vw: number, vh: number, sx: number, sy: number, mw: number, mh: number, x: number, y: number): { l: number; t: number; mh: string; ov: string } => {
            const el = { style: {} as Record<string, string>, offsetWidth: mw, get offsetHeight() { return el.style['maxHeight'] ? Math.min(mh, parseFloat(el.style['maxHeight'])) : mh; } };
            const c: Record<string, unknown> = { window: { innerWidth: vw, innerHeight: vh, pageXOffset: sx, pageYOffset: sy }, parseFloat, Math };
            vm.createContext(c);
            vm.runInContext(placeSrc + '\n;this.lmCtxPlace = typeof lmCtxPlace === "function" ? lmCtxPlace : null;', c);
            const f = c['lmCtxPlace'] as ((m: unknown, x: number, y: number) => void) | null;
            /* the vendor's own placement first (show), then LM's */
            el.style['left'] = (x + mw > vw ? x - mw : x) + 'px';
            el.style['top'] = (y + mh > vh ? y - mh : y) + 'px';
            if (f) f({ menu: el }, x, y);
            return { l: parseFloat(el.style['left'] || '0'), t: parseFloat(el.style['top'] || '0'), mh: el.style['maxHeight'] || '', ov: el.style['overflowY'] || '' };
        };
        const inside = (r: { l: number; t: number }, vw: number, vh: number, sx: number, sy: number, mw: number, mh: number): boolean =>
            r.l >= sx + 8 && r.l + mw <= sx + vw - 8 && r.t >= sy + 8 && r.t + mh <= sy + vh - 8;
        const a = place(320, 360, 0, 0, 180, 120, 150, 50), b = place(320, 360, 0, 0, 304, 120, 100, 50), c2 = place(320, 360, 0, 0, 180, 250, 60, 180);
        const tall = place(320, 360, 0, 0, 200, 600, 40, 40), scrolled = place(320, 360, 0, 900, 180, 120, 300, 1200), mid = place(1000, 800, 0, 0, 180, 120, 400, 300);
        const r03 = {
            w180: inside(a, 320, 360, 0, 0, 180, 120), w304: inside(b, 320, 360, 0, 0, 304, 120), h250: inside(c2, 320, 360, 0, 0, 180, 250),
            tall: tall.mh === '344px' && tall.ov === 'auto' && tall.t === 8, scrolled: inside(scrolled, 320, 360, 0, 900, 180, 120), centre: mid.l === 400 && mid.t === 300,
            bothMenus: /menuLeft\.show\(evt\.pageX, evt\.pageY\);\s*lmCtxPlace\(menuLeft, evt\.pageX, evt\.pageY\);/.test(gcc) &&
                /menuLeft4\.show\(evt\.pageX, evt\.pageY\);\s*lmCtxPlace\(menuLeft4, evt\.pageX, evt\.pageY\);/.test(gcc),
            wraps: /menu\.context-menu-default \.context-menu-default-item,menu\.context-menu-default \.context-menu-default-btn\{white-space:normal;overflow-wrap:anywhere\}/.test(rdJs('LMexpress/css/ogario.v3.css'))
        };
        /* the game over graph: drawn in the live --lm-mc / --lm-tc2 and drawn again on a theme change while its card is
         * open; one redraw hooked at a time (the previous card's goes), it unhooks once its canvas left the page */
        const goJs = rdJs('LMexpress/engine/core/ui/match-results.ts');
        const graph = /getPropertyValue\('--lm-mc'\)/.test(goJs) && /getPropertyValue\('--lm-tc2'\)/.test(goJs) &&
            /hooks\.off\('themeChange', self\._lmGoGraphRedraw\)/.test(goJs) && /hooks\.on\('themeChange', drawGraph\);\s*self\._lmGoGraphRedraw = drawGraph;/.test(goJs) &&
            /if \(!gc \|\| !gc\.isConnected\) \{\s*if \(hooks\) hooks\.off\('themeChange', drawGraph\);/.test(goJs);
        check('#200 review 7657309104: potion windows and the store header follow a live theme change (no bare snapshot colour), the context menu stays on a 320 px screen (8 px margin, scrolls when too tall, page coordinates, both menus), the game over graph redraws on a theme change',
            Object.values(potLive).every(Boolean) && header && Object.values(r03).every(Boolean) && graph,
            J({ potLive, bare, header, r03, a, b, c2, tall, scrolled, mid, graph }));
    }
    /* UI198-R01: the settings search filters each direct child of the section by its own text; the textless share-code
     * box is in the same child as its Export / Share / Import buttons, so a search for them never hides the box alone */
    const voidTag = /^(input|br|img|hr|meta|link)$/;
    const topChildren: string[] = [];
    {
        let depth = 0, start = -1;
        const re = /<(\/?)([a-z0-9]+)[^>]*>/gi;
        let m: RegExpExecArray | null;
        while ((m = re.exec(html))) {
            const closing = m[1] === '/', tag = m[2].toLowerCase();
            if (!closing && voidTag.test(tag)) { if (depth === 0) topChildren.push(m[0]); continue; }
            if (!closing) { if (depth === 0) start = m.index; depth++; }
            else if (--depth === 0) topChildren.push(html.slice(start, re.lastIndex));
        }
    }
    const shareChild = topChildren.filter((c) => c.indexOf('id="lm-share-box"') >= 0);
    const grouped = shareChild.length === 1 && ['lm-share-exp', 'lm-share-native', 'lm-share-imp'].every((id) => shareChild[0].indexOf('id="' + id + '"') >= 0) &&
        /^<div class="lm-sp-share">/.test(shareChild[0]);
    check('UI198-R01 the share-code box and its Export / Share / Import buttons are one searchable row of the section',
        grouped, J({ children: topChildren.length, shareChild: shareChild.map((c) => c.slice(0, 40)) }));
    /* UI198-R02/R03: a section left in a replaced #og-options is moved into the current one (the same node, once); a
     * mount while the search filters the tab refreshes the filter through the search box's input */
    class FakeInput { value = ''; events: string[] = []; dispatchEvent(e: { type: string }) { this.events.push(e.type); return true; } }
    const mkOpts = (name: string) => { const o = { name, firstChild: name + '-first', ins: 0, insertBefore(n: unknown, ref: unknown) { o.ins++; void ref; (n as { parentNode: unknown }).parentNode = o; } }; return o; };
    const optsA = mkOpts('A'), optsB = mkOpts('B');
    const ssInp = new FakeInput();
    let curOpts: unknown = optsA;
    const rctx: Record<string, unknown> = { sp: { parentNode: null }, HTMLInputElement: FakeInput, Event: class { type: string; constructor(t: string) { this.type = t; } },
        document: { getElementById: (id: string) => (id === 'og-options' ? curOpts : id === 'lm-settings-search' ? ssInp : null) } };
    vm.createContext(rctx);
    vm.runInContext(mob.symbol('/boot/mountMobileSettings'), rctx);
    const mount = (): boolean => vm.runInContext('mountMobileSettings()', rctx) as boolean;
    const r = { first: mount(), noFilterEvent: ssInp.events.length === 0, again: mount() && optsA.ins === 1 };
    curOpts = optsB;
    ssInp.value = 'import';
    const moved = mount() && optsB.ins === 1 && (rctx['sp'] as { parentNode: unknown }).parentNode === optsB && ssInp.events.join() === 'input';
    const steady = mount() && optsB.ins === 1 && ssInp.events.length === 1;
    curOpts = optsA; ssInp.value = '';
    const noQueryNoRefresh = mount() && optsA.ins === 2 && ssInp.events.length === 1;
    curOpts = null;
    const gone = mount() === false;
    check('UI198-R02/R03 Mobile / Touch is moved into a replaced #og-options once (same node), and a late mount re-runs an active search (not an empty one)',
        r.first && r.noFilterEvent && r.again && moved && steady && noQueryNoRefresh && gone, J({ r, moved, steady, noQueryNoRefresh, gone }));
    /* UI198-R04: a failed native share shows and focuses the code box only while the section is on screen */
    const gctx: Record<string, unknown> = { document: { hidden: false }, menu: true, rects: 1, rowRects: 1,
        sp: { isConnected: true, getClientRects() { return { length: gctx['rects'] }; },
            querySelector: (sel: string) => (sel === '.lm-sp-share' ? { getClientRects: () => ({ length: (gctx['rects'] as number) && (gctx['rowRects'] as number) }) } : null) } };
    gctx['isMenuVisible'] = () => gctx['menu'];
    vm.createContext(gctx);
    vm.runInContext(mob.symbol('/boot/shareSectionShown'), gctx);
    const shown = (): boolean => vm.runInContext('shareSectionShown()', gctx) as boolean;
    const g = { visible: shown() };
    gctx['rects'] = 0; const tabLeft = !shown(); gctx['rects'] = 1;
    gctx['menu'] = false; const menuClosed = !shown(); gctx['menu'] = true;
    (gctx['document'] as { hidden: boolean }).hidden = true; const pageHidden = !shown(); (gctx['document'] as { hidden: boolean }).hidden = false;
    (gctx['sp'] as { isConnected: boolean }).isConnected = false; const detached = !shown();
    const wired = /&& shareSectionShown\(\)\) showShareCode\(code\);/.test(boot) && !/isMenuVisible\(\)\) showShareCode/.test(boot);
    check('UI198-R04 the native share fallback needs the Mobile / Touch section on screen (tab, menu, page, attached)',
        g.visible && tabLeft && menuClosed && pageHidden && detached && wired, J({ g, tabLeft, menuClosed, pageHidden, detached, wired }));
    /* #198 review 7644363711 UI198-R13: the share row itself (a search can hide it while the section stays), and the
     * late answer of a share only for the newest share request (a new share, export, import or the menu closing) */
    const r13 = {
        rowHidden: (() => { gctx['rowRects'] = 0; const v = !shown(); gctx['rowRects'] = 1; return v; })(),
        genGuard: /shareStale\(\);\s*var gen = shareGen;/.test(boot) && /if \(gen === shareGen && shareSectionShown\(\)\) showShareCode\(code\);/.test(boot) &&
            /if \(!shown\) \{ shareStale\(\); edStale\(\); \}/.test(boot) && (boot.match(/shareStale\(\);/g) || []).length >= 4,
        copyFail: /shareToast\(ok \? 'success' : 'warning', ok \? 'misc\.mobile\.shareCopied' : 'game2\.copyFailed'\)/.test(boot),
        /* UI198-R13 follow-up (7650744896): the pending share watches its row; hidden once (another tab, a search), even
         * if shown again, its answer is stale; the watch is let go when the share settles */
        rowWatched: /var myOff = watchHidden\(sp\.querySelector\('\.lm-sp-share'\), function \(\) \{ return gen === shareGen; \}, function \(\) \{ shareGen\+\+; \}\);/.test(boot) &&
            /pend\.then\(function \(\) \{ settle\(\); \}, function \(err: unknown\) \{\s*settle\(\);/.test(boot)
    };
    /* UI198-R14: the real importFromBox: preferences and layouts are stored together or not at all */
    /* #212: the code's layouts by the settings import's own rule (map-settings.js lmTouchLayoutsFit, the real one) */
    const mapAst = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/settings/map-settings.js'), 'utf8'), 'map-settings.js');
    /* hook: storage fault injection (UI198-R14 follow-up): readFail refuses every read; onSet runs before a write and
     * throws to refuse it (n: the number of writes so far) */
    const impRun = (failKey: string | null, code: Record<string, unknown> = { neuL: 2 }, storedL = '{"oldL":1}',
        hook: { readFail?: boolean, bare?: boolean, onSet?: (k: string, v: string, n: number, store: Record<string, string>) => void } = {}) => {
        const store: Record<string, string> = { 'lm-mobile-prefs': '{"old":1}', 'lm-mobile-layouts': storedL };
        const toasts: string[] = [];
        let sets = 0;
        const ictx: Record<string, unknown> = {
            JSON, PREF_KEY: 'lm-mobile-prefs', shareGen: 0, shareOff: function () { },
            shareBox: { value: 'CODE', style: { display: 'block' }, focus() { } },
            decodeShareCode: () => ({ p: { neu: 2 }, l: code }),
            localStorage: {
                getItem: (k: string) => { if (hook.readFail) throw new Error('blocked'); return k in store ? store[k] : null; },
                setItem: (k: string, v: string) => { const n = sets++; if (hook.onSet) hook.onSet(k, v, n, store); if (k === failKey) throw new Error('quota'); store[k] = v; },
                removeItem: (k: string) => { delete store[k]; }
            },
            shareToast: (kind: string, key: string, vars?: unknown) => { toasts.push(kind + ':' + key + (vars === undefined ? '' : ':' + J(vars))); },
            reloads: 0, saves: 0, psSel: { value: '' }, prefs: { powerSaver: 'off' }, syncPowerSaver() { },
            window: { LMMobileEditor: { reload() { } } }, loadEditor() { }
        };
        ictx['reloadPrefs'] = () => { (ictx['reloads'] as number)++; };
        ictx['savePrefs'] = () => { (ictx['saves'] as number)++; };
        vm.createContext(ictx);
        /* bare (#212 F06): a page without map-settings.js' rules */
        vm.runInContext((hook.bare ? '' : ['lmIsRec', 'LM_TOUCH_CONTROL_IDS', 'lmTouchNum', 'lmTouchLayoutFits', 'LM_TOUCH_MAX_NAMED', 'lmTouchLayoutName', 'lmTouchLayoutsFit', 'lmTouchNamedKept'].map((n) => mapAst.symbol(n)).join('\n')) + '\n' + mob.symbol('/boot/mergeShareLayouts') + '\n' +
            mob.symbol('/boot/shareStale') + '\n' + mob.symbol('/boot/importFromBox') + '\nimportFromBox();', ictx);
        return { store, toasts, box: (ictx['shareBox'] as { value: string }).value, reloads: ictx['reloads'] as number, gen: ictx['shareGen'] as number };
    };
    const layFail = impRun('lm-mobile-layouts'), prefFail = impRun('lm-mobile-prefs'), impOk = impRun(null);
    const r14 = {
        layoutFail: layFail.store['lm-mobile-prefs'] === '{"old":1}' && layFail.store['lm-mobile-layouts'] === '{"oldL":1}' && layFail.box === 'CODE' &&
            layFail.reloads === 0 && J(layFail.toasts) === J(['warning:misc.mobile.shareImportFailed']),
        prefFail: prefFail.store['lm-mobile-prefs'] === '{"old":1}' && prefFail.store['lm-mobile-layouts'] === '{"oldL":1}' && prefFail.box === 'CODE' &&
            J(prefFail.toasts) === J(['warning:misc.mobile.shareImportFailed']),
        ok: impOk.store['lm-mobile-prefs'] === '{"neu":2}' && impOk.store['lm-mobile-layouts'] === '{"neuL":2}' && impOk.box === '' && impOk.reloads === 1 &&
            J(impOk.toasts) === J(['success:misc.mobile.shareImported']),
        /* UI198-R14 follow-up (7650744896): a refused read writes nothing (it cannot be told from a missing key); the
         * layouts refused and the preferences not put back either: the stored part applies, the player is told only a
         * part was saved, the code stays; another tab's preferences written meanwhile are not overwritten by the put-back */
        ...(() => {
            const readFail = impRun(null, { neuL: 2 }, '{"oldL":1}', { readFail: true });
            const noBack = impRun(null, { neuL: 2 }, '{"oldL":1}', { onSet: (k, _v, n) => { if (k === 'lm-mobile-layouts' || n >= 2) throw new Error('quota'); } });
            const cross = impRun(null, { neuL: 2 }, '{"oldL":1}', { onSet: (k, _v, _n, st) => { if (k === 'lm-mobile-layouts') { st['lm-mobile-prefs'] = '{"other":3}'; throw new Error('quota'); } } });
            return {
                readFail: readFail.store['lm-mobile-prefs'] === '{"old":1}' && readFail.store['lm-mobile-layouts'] === '{"oldL":1}' && readFail.box === 'CODE' &&
                    readFail.reloads === 0 && J(readFail.toasts) === J(['warning:misc.mobile.shareImportFailed']),
                partialTold: noBack.store['lm-mobile-prefs'] === '{"neu":2}' && noBack.store['lm-mobile-layouts'] === '{"oldL":1}' && noBack.box === 'CODE' &&
                    noBack.reloads === 1 && J(noBack.toasts) === J(['warning:misc.mobile.shareImportPartial']),
                otherTabKept: cross.store['lm-mobile-prefs'] === '{"other":3}' && cross.store['lm-mobile-layouts'] === '{"oldL":1}' && cross.box === 'CODE' &&
                    cross.reloads === 0 && J(cross.toasts) === J(['warning:misc.mobile.shareImportFailed']),
                /* UI198-R13 follow-up: an Import tap that only opens the empty box also makes a pending share stale */
                importTapStale: impRun(null).gen === 1 && /function importFromBox\(\) \{\s*\/\*[^*]*\*\/\s*shareStale\(\);\s*if \(shareBox\.style\.display === 'none'/.test(boot)
            };
        })(),
        /* #212: a code from a device without named layouts (an empty set) or from an older version (none) keeps this
         * device's named layouts; the code's current layout and active name apply; the code's named ones are added first
         * and win a name both have; a named layout the editor drops refuses the whole code, nothing written */
        ...(() => {
            const pair = (cx: number) => ({ landscape: { controls: { split: { cx, cy: 0.5, s: 1 } } }, portrait: null });
            const dev = J({ v: 1, current: pair(0.1), named: { Mine: pair(0.2), Both: pair(0.3) }, active: 'Mine', snap: true });
            const lay = (r: { store: Record<string, string> }) => JSON.parse(r.store['lm-mobile-layouts'] || 'null') as Record<string, unknown>;
            const empty = impRun(null, { v: 1, current: pair(0.5), named: {}, active: null, snap: false }, dev);
            const older = impRun(null, { v: 1, current: pair(0.6) }, dev);
            const both = impRun(null, { v: 1, current: pair(0.7), named: { Theirs: pair(0.8), Both: pair(0.9) }, active: 'Theirs' }, dev);
            const bad = impRun(null, { v: 1, current: pair(0.7), named: { Two: 5 } }, dev);
            /* #212 F03: a valid code whose named layouts and this device's are more than the editor keeps (12) is refused
             * with the editor's own message, nothing written, the code kept; exactly 12 (a shared name counted once) goes in */
            const full: Record<string, unknown> = {};
            for (let i = 0; i < 12; i++) full['Local' + i] = pair(i / 20);
            const devFull = J({ v: 1, current: pair(0.1), named: full, active: 'Local0', snap: true });
            const over = impRun(null, { v: 1, current: pair(0.7), named: { Theirs: pair(0.8) }, active: 'Theirs' }, devFull);
            const fits = impRun(null, { v: 1, current: pair(0.7), named: { Local11: pair(0.9), ' Local3 ': pair(0.95) }, active: 'Local11' }, devFull);
            const e = lay(empty), o = lay(older), b = lay(both);
            /* #212 F06: a malformed current layout (an orientation the editor drops, or no object) refuses the code, this
             * device's current layout and the code stay; both orientations null (the default controls) go in; a page
             * without the rules refuses the layouts too */
            const refused = (r: ReturnType<typeof impRun>, stored: string) => r.store['lm-mobile-layouts'] === stored && r.store['lm-mobile-prefs'] === '{"old":1}' &&
                r.box === 'CODE' && r.reloads === 0 && J(r.toasts) === J(['warning:misc.mobile.shareInvalid']);
            const curBad = impRun(null, { v: 1, current: { landscape: { controls: { split: { cx: 'bad', cy: 0.5 } } }, portrait: null }, named: {} }, dev);
            const curNum = impRun(null, { v: 1, current: 5, named: {} }, dev);
            const curNull = impRun(null, { v: 1, current: { landscape: null, portrait: null }, named: {} }, dev);
            const bare = impRun(null, { v: 1, current: pair(0.5), named: {} }, dev, { bare: true });
            const n0 = lay(curNull);
            return {
                shareCurBadRefused: refused(curBad, dev) && refused(curNum, dev),
                shareCurNullIn: J(n0['current']) === J({ landscape: null, portrait: null }) && J(n0['named']) === J({ Mine: pair(0.2), Both: pair(0.3) }) && curNull.box === '' &&
                    J(curNull.toasts) === J(['success:misc.mobile.shareImported']),
                shareNoRulesRefused: refused(bare, dev),
                shareEmptyKeeps: J(e['named']) === J({ Mine: pair(0.2), Both: pair(0.3) }) && J(e['current']) === J(pair(0.5)) && e['active'] === null && e['snap'] === false,
                shareOlderKeeps: J(o['named']) === J({ Mine: pair(0.2), Both: pair(0.3) }) && J(o['current']) === J(pair(0.6)),
                shareAddsFirst: J(b['named']) === J({ Theirs: pair(0.8), Both: pair(0.9), Mine: pair(0.2) }) && b['active'] === 'Theirs',
                shareBadRefused: bad.store['lm-mobile-layouts'] === dev && bad.store['lm-mobile-prefs'] === '{"old":1}' && bad.box === 'CODE' &&
                    J(bad.toasts) === J(['warning:misc.mobile.shareInvalid']),
                shareOverRefused: over.store['lm-mobile-layouts'] === devFull && over.store['lm-mobile-prefs'] === '{"old":1}' && over.box === 'CODE' &&
                    over.reloads === 0 && J(over.toasts) === J(['warning:misc.editor.maxNamed:[12]']),
                shareTwelveIn: Object.keys(lay(fits)['named'] as Record<string, unknown>).length === 13 && fits.box === '' &&
                    J(fits.toasts) === J(['success:misc.mobile.shareImported'])
            };
        })()
    };
    /* UI198-R15: the real loadEditor and settingsEditor: two quick taps open once, a menu closed while it loads opens
     * nothing, a failed download is told and the next tap loads again */
    const scripts: Array<Record<string, unknown>> = [];
    const edToasts: string[] = [];
    /* a ResizeObserver stand-in: fire() calls every observer of an element (what the browser does when its box changes) */
    const roList: Array<{ cb: () => void, el: unknown, on: boolean }> = [];
    class FakeRO { e: { cb: () => void, el: unknown, on: boolean }; constructor(cb: () => void) { this.e = { cb, el: null, on: false }; roList.push(this.e); }
        observe(el: unknown) { this.e.el = el; this.e.on = true; } disconnect() { this.e.on = false; } }
    const fire = (el: unknown) => { roList.filter((o) => o.on && o.el === el).forEach((o) => o.cb()); };
    const ectx: Record<string, unknown> = {
        ResizeObserver: FakeRO, edOff: function () { },
        window: { OgVer: '1' }, _lmmSrc: '', edLoading: false, edDirect: false, edTimer: 0, edWait: [], edAsk: 0, menuOpen: true, setTimeout: () => 0, clearTimeout: () => { },
        mk: () => { const s: Record<string, unknown> = { parentNode: null }; return s; },
        document: { head: { appendChild: (s: Record<string, unknown>) => { s['parentNode'] = { removeChild: () => { s['parentNode'] = null; } }; scripts.push(s); } } },
        shareToast: (kind: string, key: string) => { edToasts.push(kind + ':' + key); }
    };
    ectx['isMenuVisible'] = () => ectx['menuOpen'];
    vm.createContext(ectx);
    vm.runInContext(mob.symbol('/boot/loadEditor') + '\n' + mob.symbol('/boot/watchHidden') + '\n' + mob.symbol('/boot/edStale') + '\n' + mob.symbol('/boot/settingsEditor'), ectx);
    const runs: string[] = [];
    const se = (n: string): void => { (ectx['settingsEditor'] as (f: () => void) => void)(() => { runs.push(n); }); };
    se('a'); se('b');
    const oneScript = scripts.length === 1;
    (ectx['window'] as Record<string, unknown>)['LMMobileEditor'] = { ready: true };
    (scripts[0]!['onload'] as () => void)();
    const dupOnce = J(runs) === J(['b']);
    (ectx['window'] as Record<string, unknown>)['LMMobileEditor'] = undefined;
    se('c'); ectx['menuOpen'] = false;
    (ectx['window'] as Record<string, unknown>)['LMMobileEditor'] = { ready: true };
    (scripts[1]!['onload'] as () => void)();
    const closedNothing = J(runs) === J(['b']);
    ectx['menuOpen'] = true;
    (ectx['window'] as Record<string, unknown>)['LMMobileEditor'] = undefined;
    se('d');
    (scripts[2]!['onerror'] as () => void)();
    const failTold = J(edToasts) === J(['warning:misc.mobile.editorLoadFailed']) && scripts[2]!['parentNode'] === null;
    se('e');
    const retried = scripts.length === 4;
    /* UI198-R15 follow-up (7650744896): a request from a Settings control opens the editor only while that control is on
     * screen and was not hidden since (another Settings tab, a search): hidden and shown again before the load ends, or
     * hidden at the end, opens nothing; a control on screen the whole time opens it, and its watch is let go */
    const ctlEl = { isConnected: true, rects: 1, getClientRects() { return { length: this.rects }; } };
    const seFrom = (n: string): void => { (ectx['settingsEditor'] as (f: () => void, from: unknown) => void)(() => { runs.push(n); }, ctlEl); };
    const loadNow = () => { (ectx['window'] as Record<string, unknown>)['LMMobileEditor'] = { ready: true }; const sc = scripts[scripts.length - 1]!; (sc['onload'] as () => void)(); (ectx['window'] as Record<string, unknown>)['LMMobileEditor'] = undefined; };
    (ectx['window'] as Record<string, unknown>)['LMMobileEditor'] = undefined;
    (scripts[3]!['onload'] as () => void)();
    runs.length = 0;
    seFrom('tabAway'); fire(ctlEl);
    ctlEl.rects = 0; fire(ctlEl); ctlEl.rects = 1; fire(ctlEl);
    loadNow();
    const tabAwayBack = runs.length === 0;
    seFrom('hiddenAtEnd'); ctlEl.rects = 0; loadNow(); ctlEl.rects = 1;
    const hiddenAtEnd = runs.length === 0;
    seFrom('shown'); fire(ctlEl); loadNow();
    const shownOpens = J(runs) === J(['shown']) && roList.every((o) => !o.on);
    const r15 = { oneScript, dupOnce, closedNothing, failTold, retried, tabAwayBack, hiddenAtEnd, shownOpens };
    /* #198 UI198-R18 (review 7657294655): the real shareNative, shareStale, settingsEditor and edStale with deferred
     * answers and the ResizeObserver stand-in, and no resize notification at all: a share or editor request made stale
     * (an Import / Export tap, a newer request, the menu closed: menuVisibility runs shareStale and edStale) lets its
     * watch go at once; every request lets its own watch go when it settles (resolved, rejected, cancelled), never a
     * newer one's; the observers come back to zero; a stale answer shows nothing, the newest failed one shows the code */
    const onRo = () => roList.filter((o) => o.on).length;
    const shownCodes: string[] = [];
    const defs: Array<{ ok?: () => void; fail?: (e: unknown) => void }> = [];
    class FakeDomEx extends Error { constructor(n: string) { super(n); this.name = n; } }
    const shRow = { isConnected: true, getClientRects: () => ({ length: 1 }) };
    const sctx: Record<string, unknown> = {
        ResizeObserver: FakeRO, DOMException: FakeDomEx, shareGen: 0, shareOff: function () { }, prefs: {},
        readSavedLayout: () => null, encodeShareCode: () => 'CODE',
        sp: { querySelector: (q: string) => (q === '.lm-sp-share' ? shRow : null) },
        navigator: { share: () => { const d: { ok?: () => void; fail?: (e: unknown) => void } = {}; defs.push(d); return { then(ok: () => void, fail: (e: unknown) => void) { d.ok = ok; d.fail = fail; } }; } },
        shareSectionShown: () => true, showShareCode: (c: string) => { shownCodes.push(c); }
    };
    vm.createContext(sctx);
    vm.runInContext(mob.symbol('/boot/watchHidden') + '\n' + mob.symbol('/boot/shareStale') + '\n' + mob.symbol('/boot/shareNative'), sctx);
    const shareNow = () => { vm.runInContext('shareNative()', sctx); }, shareStaleNow = () => { vm.runInContext('shareStale()', sctx); };
    const roBase = onRo();
    shareNow();
    const oneWatch = onRo() === roBase + 1;
    shareStaleNow();
    const staleReleased = onRo() === roBase;
    defs[0]!.ok!();
    const staleResolved = onRo() === roBase && shownCodes.length === 0;
    shareNow(); shareNow();
    const overlap = onRo() === roBase + 1;
    defs[1]!.fail!(new Error('old'));
    const oldSettles = onRo() === roBase + 1 && shownCodes.length === 0;
    defs[2]!.fail!(new Error('denied'));
    const newestFails = onRo() === roBase && J(shownCodes) === J(['CODE']);
    shareNow(); defs[3]!.fail!(new FakeDomEx('AbortError'));
    const cancelled = onRo() === roBase && shownCodes.length === 1;
    shareNow(); shareStaleNow(); defs[4]!.fail!(new Error('late'));
    const lateReject = onRo() === roBase && shownCodes.length === 1;
    (ectx['window'] as Record<string, unknown>)['LMMobileEditor'] = undefined;
    runs.length = 0;
    seFrom('menuClosed');
    const edWatch = onRo() === roBase + 1;
    vm.runInContext('edStale()', ectx);
    const edReleased = onRo() === roBase;
    loadNow();
    const edNothing = runs.length === 0 && onRo() === roBase;
    seFrom('A'); seFrom('B');
    const edOverlap = onRo() === roBase + 1;
    loadNow();
    const edNewest = J(runs) === J(['B']) && onRo() === roBase;
    const r18 = { oneWatch, staleReleased, staleResolved, overlap, oldSettles, newestFails, cancelled, lateReject, edWatch, edReleased, edNothing, edOverlap, edNewest };
    check('#198 UI198-R18: a pending share or Settings editor request lets its ResizeObserver go at once when made stale (Import / Export, a newer request, the menu closed) and always when it settles, never a newer one\'s; the observers come back to zero without any resize',
        Object.values(r18).every(Boolean), J(r18));
    check('#198 review UI198-R13/R14/R15: the share fallback needs the share row and the newest request, a failed copy is told; a share import stores both parts or nothing (restored, told, code kept); a Settings editor request opens once, not after the menu closed, a failed load is told and retried; #212 share code layouts are checked per entry by the settings import rule and keep the named layouts of the device (an empty or missing set erased them); F03: more named layouts together than the editor keeps refuse the code with its message, nothing written',
        Object.values(r13).every(Boolean) && Object.values(r14).every(Boolean) && Object.values(r15).every(Boolean), J({ r13, r14, r15 }));
    /* #253 A3-04: the real loadEditor is bounded: 200 requests while it loads are one script and at most 8 waiting
     * callers; a script that ran without the editor's export fails them (it called the success ones); no answer in 20 s
     * fails them with no second script while the first is on its way; with the shared feature loader it is one
     * _lmLoader.load('mobileEditor') (the old code added its own script) */
    const a304 = (() => {
        const sc: Array<Record<string, unknown>> = [], timers: Array<{ f: () => void; ms: number; on: boolean }> = [];
        const okRuns: number[] = [], failRuns: number[] = [], loads: string[] = [];
        const win: Record<string, unknown> = { OgVer: '1' };
        const c: Record<string, unknown> = {
            window: win, _lmmSrc: '', edLoading: false, edDirect: false, edTimer: 0, edWait: [],
            mk: () => ({ parentNode: null }),
            document: { head: { appendChild: (s: Record<string, unknown>) => { s['parentNode'] = { removeChild: () => { s['parentNode'] = null; } }; sc.push(s); } } },
            setTimeout: (f: () => void, ms: number) => { timers.push({ f, ms, on: true }); return timers.length; },
            clearTimeout: (id: number) => { const t = timers[id - 1]; if (t) t.on = false; }
        };
        vm.createContext(c);
        vm.runInContext(mob.symbol('/boot/loadEditor'), c);
        const load = (i: number): void => { (c['loadEditor'] as (ok: () => void, fail: () => void) => void)(() => { okRuns.push(i); }, () => { failRuns.push(i); }); };
        for (let i = 0; i < 200; i++) load(i);
        const bounded = sc.length === 1 && (c['edWait'] as unknown[]).length <= 8;
        (sc[0]!['onload'] as () => void)();
        const noExport = okRuns.length === 0 && failRuns.length >= 1 && failRuns.length <= 8 && failRuns[failRuns.length - 1] === 199;
        failRuns.length = 0;
        load(300);
        const dl = timers.filter((t) => t.on && t.ms === 20000);
        if (dl.length === 1) dl[0]!.f();
        const timedOut = sc.length === 2 && J(failRuns) === J([300]);
        load(301);
        const noSecond = sc.length === 2;
        win['LMMobileEditor'] = { ready: true };
        if (sc[1]) (sc[1]['onload'] as () => void)();
        const lateServes = J(okRuns) === J([301]);
        win['LMMobileEditor'] = undefined;
        let pend: { ok: () => void; fail: () => void } | null = null;
        win['_lmLoader'] = { load: (id: string) => { loads.push(id); return { then(ok: () => void, fail: () => void) { pend = { ok, fail }; } }; } };
        okRuns.length = failRuns.length = 0;
        load(400); load(401);
        const viaLoader = J(loads) === J(['mobileEditor']) && sc.length === 2 && !!pend;
        win['LMMobileEditor'] = { ready: true };
        if (pend) (pend as { ok: () => void }).ok();
        const loaderOk = J(okRuns) === J([400, 401]) && !failRuns.length;
        win['LMMobileEditor'] = undefined;
        load(402);
        if (pend) (pend as { fail: () => void }).fail();
        const loaderFail = J(failRuns) === J([402]) && J(loads) === J(['mobileEditor', 'mobileEditor']);
        /* ROOT-REVIEW-03 (review 7720726168): the direct script never answers. The first request fails at its deadline;
         * a later one gets a deadline of its own and fails at it (no second script); a late load serves only a request
         * still waiting (never an expired one) and clears its deadline; a late error after a deadline fails the waiting
         * one and lets the next request add a new script; 9 requests keep the newest 8, each success and failure together */
        delete win['_lmLoader'];
        win['LMMobileEditor'] = undefined;
        okRuns.length = failRuns.length = 0;
        /* (the deadline fired above by hand is spent) */
        for (const t of timers) t.on = false;
        const live = (): number => timers.filter((t) => t.on && t.ms === 20000).length;
        const fire = (): void => { const t = timers.filter((x) => x.on && x.ms === 20000); for (const x of t) { x.on = false; x.f(); } };
        const sc0 = sc.length;
        load(500);
        fire();
        load(501);
        const second = live() === 1 && sc.length === sc0 + 1;
        fire();
        const secondFails = J(failRuns) === J([500, 501]) && sc.length === sc0 + 1 && live() === 0;
        load(502);
        win['LMMobileEditor'] = { ready: true };
        (sc[sc0]!['onload'] as () => void)();
        const lateCurrent = J(okRuns) === J([502]) && J(failRuns) === J([500, 501]) && live() === 0;
        win['LMMobileEditor'] = undefined;
        okRuns.length = failRuns.length = 0;
        load(600);
        fire();
        load(601);
        (sc[sc0 + 1]!['onerror'] as () => void)();
        const lateError = J(failRuns) === J([600, 601]) && live() === 0 && !okRuns.length;
        load(602);
        const retried = sc.length === sc0 + 3;
        failRuns.length = 0;
        for (let i = 701; i <= 708; i++) load(i);
        (sc[sc0 + 2]!['onerror'] as () => void)();
        const pairs = J(failRuns) === J([701, 702, 703, 704, 705, 706, 707, 708]) && !okRuns.length;
        return { bounded, noExport, timedOut, noSecond, lateServes, viaLoader, loaderOk, loaderFail, second, secondFails, lateCurrent, lateError, retried, pairs };
    })();
    check('#253 A3-04 / ROOT-REVIEW-03: the touch controls editor loads once through the shared loader, with at most 8 waiting requests (each success and failure together), a 20 s deadline for every waiting request (also one made after an earlier deadline while the direct script is on its way: no second script, a late load serves only current requests) and its export checked',
        Object.values(a304).every(Boolean), J(a304));
    /* UI198-R05: the section's buttons, lists and code box use the theme (menu text colour, ui-kit button / field
     * colours), not the fixed dark blue and white */
    const spCss = boot.slice(boot.indexOf("'#lm-sp{display:flex"), boot.indexOf("'.lm-jo{"));
    const fixed = /rgba\(0,24,44|color:#fff[;}]/.test(spCss);
    const themedCtl = spCss.length > 0 && spCss.indexOf('var(--lm-w-btn,') > 0 && spCss.indexOf('#lm-sp select{background:var(--lm-w-field,') >= 0 &&
        spCss.indexOf('color:var(--lm-tc,#fff)') > 0 && /#lm-sp button:focus-visible,#lm-sp select:focus-visible/.test(spCss);
    check('UI198-R05 Mobile / Touch buttons, lists and the share box follow the theme (no fixed dark blue / white), with a visible focus',
        !fixed && themedCtl, J({ fixed, themedCtl }));
}

/* #210 SET-R01: every stats line value is computed with only its own switch on (no helper, no STE):
 * the smallest / biggest cell and the cell count of the main player (player-metrics.js) and of a
 * multibox unit (spect/unit-own.js), with the shared thresholds (lmApplyMassThresholds) */
if (groups.on()) {
    const rd = (p: string): string => fs.readFileSync(path.join(root, p), 'utf8');
    const pm = sourceAst.symbols(rd('LMexpress/engine/core/world/player-metrics.js'), 'player-metrics.js');
    const uo = sourceAst.symbols(rd('LMexpress/engine/spect/unit-own.js'), 'unit-own.js');
    const rg = sourceAst.symbols(rd('LMexpress/engine/core/boot/runtime-globals.js'), 'runtime-globals.js');
    const offAll: Record<string, unknown> = { virColors: false, splitRange: false, oppColors: false, oppRings: false, showStatsSTE: false, tripleSplitRange: false,
        dominatedRate: D['dominatedRate'], dominationRate: D['dominationRate'] };
    const sctx: Record<string, unknown> = { Math, Number, defaultmapsettings: offAll, multiboxPlayerEnabled: 0, getActiveSpect: () => null, legendmod: { selectBiggestCell: false } };
    sctx['window'] = sctx;
    vm.createContext(sctx);
    vm.runInContext(rg.symbol('lmApplyMassThresholds'), sctx);
    type StatUnit = Record<string, unknown> & { recalculatePlayerMass(c?: unknown[]): void };
    const p1 = vm.runInContext('({' + pm.symbol('recalculatePlayerMass') + '})', sctx) as StatUnit;
    const unit = vm.runInContext('({' + uo.symbol('recalculatePlayerMass') + '})', sctx) as StatUnit;
    const dom = Number(D['dominationRate']), domd = Number(D['dominatedRate']);
    const want = (m: number) => ({ BSTE: Math.ceil(m * dom * 2), BMTE: Math.ceil(m * dom), MTE: Math.floor(m * domd),
        STE: Math.floor(m * domd / 2), TTE: Math.ceil(m / 6), PTE: Math.floor(m * 0.66) });
    const got = (u: StatUnit) => ({ BSTE: u['BSTE'], BMTE: u['BMTE'], MTE: u['MTE'], STE: u['STE'], TTE: u['TTE'], PTE: u['PTE'] });
    /* main player: three valid cells (100, 200, 400 mass; one removed cell still listed), smallest selected */
    Object.assign(p1, { playerScore: 0, playerMass: 700, _playerMinSize: 100, _playerMaxSize: 200, _playerValidCells: 3, playerCells: [{}, {}, {}, { removed: true }], selectBiggestCell: false });
    p1.recalculatePlayerMass();
    const p1First = J(got(p1)) === J(want(100)) && p1['playerMinMass'] === 100 && p1['playerMaxMass'] === 400 && p1['playerSplitCells'] === 3;
    /* a merge (two cells, the smallest now 300) and the biggest cell selected */
    Object.assign(p1, { _playerMinSize: Math.sqrt(30000), _playerValidCells: 2, selectBiggestCell: true });
    p1.recalculatePlayerMass();
    check('#210 SET-R01 main player: with every helper and STE off, BSTE / BMTE / MTE / TTE / PTE and the cell count (valid cells only) follow the cells (split, merge, smallest / biggest)',
        p1First && J(got(p1)) === J(want(400)) && p1['playerMinMass'] === 300 && p1['playerSplitCells'] === 2, J([p1First, got(p1), p1['playerMinMass'], p1['playerSplitCells']]));
    /* a multibox unit: its own cells (one removed, one broken), smallest then biggest selected, then dead (no cells) */
    Object.assign(unit, { playerScore: 0, playerMass: 500 });
    const cells = [{ size: 100 }, { size: Math.sqrt(40000) }, { size: 50, removed: true }, { size: NaN }];
    unit.recalculatePlayerMass(cells);
    const uFirst = J(got(unit)) === J(want(100)) && unit['playerSplitCells'] === 2 && unit['playerMaxMass'] === 400;
    (sctx['legendmod'] as Record<string, unknown>)['selectBiggestCell'] = true;
    unit.recalculatePlayerMass(cells);
    const uBig = J(got(unit)) === J(want(400));
    unit.recalculatePlayerMass([]);
    check('#210 SET-R01 multibox unit: with every helper and STE off, each threshold and the cell count follow its own valid cells; none left: 0',
        uFirst && uBig && unit['playerSplitCells'] === 0 && unit['BSTE'] === 0 && unit['PTE'] === 0, J([uFirst, uBig, got(unit), unit['playerSplitCells']]));
}

/* #210 SET-R03 / R04: the stats line names the main connection's ping and packet rate while a unit
 * without its own is controlled (P1), and marks an inferred piece limit (n/~16); a unit with its own
 * ping shows it as it is; nothing of a dead unit */
if (groups.on()) {
    const hud = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-hud.js'), 'utf8'), 'app-hud.js');
    const on: Record<string, unknown> = { showStats: true, showStatsMass: true, showStatsN16: true, showStatsPING: true, showStatsPPS: true, showStatsFPS: false };
    const unitP2: Record<string, unknown> = { playerMass: 0, playerSplitCells: 0, ping: null, active: true };
    const hctx: Record<string, unknown> = {
        Math, Number, String, Date, defaultmapsettings: on, multiboxPlayerEnabled: 2, spects: [], document: { hidden: false, querySelector: () => null },
        performance: { now: () => 20000 }, drawRender: { ping: 42, pingApprox: false, pingAt: 19000, fps: 60, averageRenderTime: '1' },
        LM: { pps: 25, ws: 'wss://example.invalid', isLegendWorld: false }, ogario: { play: true, playerMass: 900, playerSplitCells: 4 },
        legendmod: { multiBoxPlayerExists: false }, Languageletter49: 'Mass', Languageletter366: 'Score', lmIsReplayConn: () => false,
        lmMultiboxControlledPlayer: () => 2, lmMbSlotColor: () => '#fff', lmMbUnits: () => [], _lmMbList: [], lmT: (k: string) => k
    };
    hctx['getActiveSpect'] = (n: number) => (n === 2 ? unitP2 : null);
    hctx['window'] = hctx;
    vm.createContext(hctx);
    vm.runInContext(hud.symbol('_lmStatsAdd'), hctx);
    const app = vm.runInContext('({' + hud.symbol('displayStats') + '})', hctx) as Record<string, unknown> & { displayStats(): void };
    Object.assign(app, { _displayStatsInterval: 1, statsHUD: { innerHTML: '', style: { getPropertyValue: () => 'block' } }, lmMaxPlayerCells: () => 16,
        lmMaxPlayerCellsKnown: () => false, _lmAliveText: () => '', _lmMbRosterPaint() { } });
    const line = (): string => { app.displayStats(); return String((app['statsHUD'] as { innerHTML: string }).innerHTML); };
    const dead = line();
    Object.assign(unitP2, { playerMass: 300, playerSplitCells: 3 });
    const alive = line();
    /* #210 SET-R03 (review 7657327246): a unit's ping is its own only as a measurement of its open connection (pingAt
     * after _openedAt, at most 9000 ms old); without pingAt (unknown freshness), from before a reconnect, silent for
     * longer or with the socket closed: the main one's, named P1 */
    unitP2['ping'] = 77;
    const unknown = line();
    let open = true;
    Object.assign(unitP2, { pingAt: 18000, _openedAt: 15000, isSocketOpen: () => open });
    const own = line();
    unitP2['_openedAt'] = 18500;
    const reconnected = line();
    Object.assign(unitP2, { _openedAt: 15000, pingAt: 10000 });
    const silent = line();
    unitP2['pingAt'] = 18000; open = false;
    const closed = line();
    hctx['multiboxPlayerEnabled'] = 0;
    (hctx['drawRender'] as Record<string, unknown>)['pingAt'] = 1000;
    const main = line();
    app['lmMaxPlayerCellsKnown'] = () => true;
    const known = line();
    check('#210 SET-R03/R04 stats line: a controlled unit without its own ping shows PING P1 / PPS P1 (never as its own), its own ping plainly, no value of a dead unit; P1 alone: PING / PPS with the stale mark; inferred limit n/~16',
        !/Mass|\/~?16/.test(dead) && /PING P1: 42/.test(dead) && /PPS P1: /.test(dead) &&
        /Mass: 300/.test(alive) && /3\/~16/.test(alive) && /PING P1: 42(?!\?)/.test(alive) &&
        /PING: 77/.test(own) && !/PING P1/.test(own) && [unknown, reconnected, silent, closed].every((l) => /PING P1: 42/.test(l) && !/77/.test(l)) &&
        /Mass: 900/.test(main) && /4\/~16/.test(main) && /PING: 42\?/.test(main) && /PPS: /.test(main) && !/P1/.test(main) && /4\/16/.test(known),
        J([dead, alive, own, unknown, reconnected, silent, closed, main, known]));
}

/* #210 SET-R07: Copy debug info is privacy-safe by construction: without the redaction (missing,
 * throwing or returning nothing) only the fixed-field report goes out; synthetic private values only */
if (groups.on()) {
    const pr = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/rooms/private-rooms.js'), 'utf8'), 'private-rooms.js');
    const secret = ['SyntheticNick42', 'ROOMSECRET9', 'tok_SYNTH_123', 'clanSYNTH'];
    const dctx: Record<string, unknown> = {
        Math, Number, String, JSON, Object, navigator: { userAgent: 'TestAgent/1.0' }, location: { hostname: 'www.legendmod.ml' },
        innerWidth: 800, innerHeight: 600, devicePixelRatio: 1, OgVer: '3.999', LMVersion: '2.0', document: { querySelector: () => null },
        legendmod: { ws: 'wss://example.invalid/private/ROOMSECRET9?token=tok_SYNTH_123', serverType: 'private' },
        _lmRecentErrors: ['12:00:00 failed to load https://example.invalid/skins/SyntheticNick42.png', '12:00:01 [clanSYNTH] nick SyntheticNick42'],
        lmCounters: { report: () => ({ counters: { invalidPackets: 2, note: 'SyntheticNick42' }, sinceMs: 5, connection: { lastPacketReceivedMsAgo: 10, state: { room: 'ROOMSECRET9' } } }) }
    };
    dctx['window'] = dctx;
    vm.createContext(dctx);
    vm.runInContext(pr.symbol('lmDebugReport') + '\n' + pr.symbol('lmDebugReportMinimal'), dctx);
    const report = (): string => String(vm.runInContext('lmDebugReport()', dctx));
    const leaks = (t: string) => secret.filter((s) => t.indexOf(s) >= 0);
    const missing = report();
    dctx['LMSmallTools'] = { redactReport() { throw new Error('broken'); } };
    const thrown = report();
    dctx['LMSmallTools'] = { redactReport() { return ''; } };
    const empty = report();
    dctx['LMSmallTools'] = { redactReport(t: string) { return 'REDACTED:' + t.length; } };
    const redacted = report();
    check('#210 SET-R07 debug report: missing, throwing or empty redaction gives the fixed-field report (build, page host, screen, server type, numeric counters, error count) with no private value; a working redaction is used',
        [missing, thrown, empty].every((t) => leaks(t).length === 0 && /build 3\.999/.test(t) && /Server type: private/.test(t) && /"counters\.invalidPackets":2/.test(t) &&
            /"connection\.lastPacketReceivedMsAgo":10/.test(t) && /Last errors: 2 /.test(t)) && /^REDACTED:\d+$/.test(redacted),
        J([leaks(missing), leaks(thrown), leaks(empty), missing.slice(0, 300), redacted]));
}

/* #210 SET-R05 / R06: cross-site sync switched off and on again in the same page pulls first (the newer copy
 * wins) and holds the pushes until that pull ended; switched off during it, nothing more is written; a reset
 * is stamped as the newest change only while sync is on */
if (groups.on()) {
    const st = makeStorage();
    interface RFrame { src: string; removed: boolean; contentWindow: { posted: Array<Record<string, unknown>>; postMessage(m: Record<string, unknown>): void } }
    const frames: RFrame[] = [], onMsg: Array<(ev: unknown) => void> = [];
    const timers: Array<() => void> = [];
    const S: Record<string, unknown> = { settingsAutoSync: true };
    const rctx: Record<string, unknown> = {
        console, JSON, Math, Date, Object, Array, localStorage: st, location: { origin: 'https://www.legendmod.ml' },
        setTimeout: (f: () => void) => { timers.push(f); return timers.length; }, clearTimeout() { },
        addEventListener: (t: string, f: (ev: unknown) => void) => { if (t === 'message') onMsg.push(f); },
        removeEventListener: (t: string, f: (ev: unknown) => void) => { const i = onMsg.indexOf(f); if (t === 'message' && i >= 0) onMsg.splice(i, 1); },
        document: {
            readyState: 'complete', body: { appendChild() { } },
            createElement: () => {
                const fr: RFrame & Record<string, unknown> = { src: '', removed: false, style: {}, tabIndex: 0, setAttribute() { }, addEventListener() { },
                    remove() { fr.removed = true; }, contentWindow: { posted: [], postMessage(m: Record<string, unknown>) { fr.contentWindow.posted.push(m); } } };
                frames.push(fr);
                return fr;
            }
        },
        defaultmapsettings: S
    };
    rctx['window'] = rctx;
    rctx['lmWinGet'] = (n: string) => rctx[n];
    rctx['lmWinSet'] = (n: string, v: unknown) => { rctx[n] = v; };
    vm.createContext(rctx);
    st.setItem('_lmSyncMeta', J({ updatedAt: 50 }));
    /* the stored settings a copy needs (#210 SET-R16: none and none to store: nothing is sent) */
    st.setItem('ogarioSettings', J({ showGrid: true }));
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/settings/settings-io.js'), 'utf8'), rctx, { filename: 'settings-io.js' });
    const ls = (rctx['LM'] as { settings: { initAutoSync(): void; syncPushNow(i?: boolean): void; syncNoteReset(): void } }).settings;
    const rev = (): number => (JSON.parse(st.getItem('_lmSyncMeta') || '{"updatedAt":0}') as { updatedAt: number }).updatedAt;
    const live = (): RFrame[] => frames.filter((f) => !f.removed);
    const say = (f: RFrame, msg: Record<string, unknown>) => {
        const origin = f.src.replace(/^(https:\/\/[^/]+).*$/, '$1');
        onMsg.slice().forEach((h) => h({ origin, source: f.contentWindow, data: Object.assign({ ns: 'lm-sync' }, msg) }));
    };
    /* the start: one pull after load (scheduled), as before */
    timers.splice(0).forEach((f) => f());
    const startPull = live().length === 3;
    live().forEach((f) => say(f, { type: 'ready', updatedAt: 50 }));
    S['settingsAutoSync'] = false;
    ls.syncPushNow(false);
    const offQuiet = rev() === 50 && live().length === 0;
    /* on again: a pull at once; the switch's own save is held (no stamp) */
    S['settingsAutoSync'] = true;
    ls.initAutoSync();
    const resumed = live().length === 3;
    ls.syncPushNow(false);
    const held = rev() === 50;
    ls.initAutoSync();
    const single = live().length === 3;
    /* one peer has a newer copy: taken; the others older: they are sent this site's */
    const peers = live();
    say(peers[0], { type: 'ready', updatedAt: 60, payload: { languagemod: '2' } });
    say(peers[1], { type: 'ready', updatedAt: 10 });
    say(peers[2], { type: 'ready', updatedAt: 10 });
    const pulledNewer = st.getItem('languagemod') === '2' && rev() === 60;
    const stillHeld = rev() === 60;
    say(peers[1], { type: 'ack' });
    say(peers[2], { type: 'ack' });
    /* every peer ended: the held push is stamped after the pulled revision */
    const pushedAfter = rev() > 60 && live().length === 0;
    check('#210 SET-R05 sync off -> on in one page: a pull at once (one at a time), the pushes held until it ended, the newer copy taken, then the held push stamped after it; nothing while off',
        startPull && offQuiet && resumed && held && single && pulledNewer && stillHeld && pushedAfter, J({ startPull, offQuiet, resumed, held, single, pulledNewer, stillHeld, pushedAfter, rev: rev() }));
    /* switched off during the resumed pull: it ends with nothing written or sent; on again starts a new one */
    const r0 = rev();
    S['settingsAutoSync'] = false;
    S['settingsAutoSync'] = true;
    ls.initAutoSync();
    ls.syncPushNow(false);
    S['settingsAutoSync'] = false;
    live().forEach((f) => say(f, { type: 'ready', updatedAt: r0 + 100, payload: { languagemod: '3' } }));
    const offEnded = live().length === 0 && st.getItem('languagemod') === '2' && rev() === r0;
    S['settingsAutoSync'] = true;
    ls.initAutoSync();
    const again = live().length === 3;
    live().forEach((f) => say(f, { type: 'ready', updatedAt: 0 }));
    live().forEach((f) => say(f, { type: 'ack' }));
    /* reset: stamped only while sync is on */
    const r1 = rev();
    S['settingsAutoSync'] = false;
    ls.syncNoteReset();
    const resetOff = rev() === r1;
    S['settingsAutoSync'] = true;
    ls.syncNoteReset();
    check('#210 SET-R05/R06 sync switched off during the resumed pull writes nothing and a new pull starts when on again; Restore defaults is stamped as the newest change only with sync on',
        offEnded && again && resetOff && rev() > r1, J({ offEnded, again, resetOff, r1, rev: rev() }));
    /* pass 3: switched on while the page has no body (its frames need one): no endless start-again (the
     * exchange ended at once as interrupted and initAutoSync started it again, until the stack overflowed);
     * while the page loads, one start at DOMContentLoaded, however often it was asked */
    {
        const doc = rctx['document'] as { body: unknown; readyState: string; addEventListener?: (t: string, f: () => void) => void };
        const body = doc.body, dcl: Array<() => void> = [];
        doc.addEventListener = (t: string, f: () => void) => { if (t === 'DOMContentLoaded') dcl.push(f); };
        doc.body = null;
        let threw = '';
        try { ls.initAutoSync(); } catch (e) { threw = String(e); }
        const noBodyDone = !threw && live().length === 0 && dcl.length === 0;
        doc.readyState = 'loading';
        try { ls.initAutoSync(); ls.initAutoSync(); } catch (e) { threw = String(e); }
        const waitsOnce = !threw && live().length === 0 && dcl.length === 1;
        doc.body = body; doc.readyState = 'interactive';
        dcl.splice(0).forEach((f) => f());
        const startedAtDcl = live().length === 3;
        live().forEach((f) => say(f, { type: 'ready', updatedAt: 0 }));
        live().forEach((f) => say(f, { type: 'ack' }));
        doc.readyState = 'complete';
        delete doc.addEventListener;
        check('#210 SET-R05 sync switched on without a page body: no endless restart (bounded, nothing sent); while the page loads one pull at DOMContentLoaded',
            noBodyDone && waitsOnce && startedAtDcl && live().length === 0, J({ threw, noBodyDone, waitsOnce, startedAtDcl }));
    }
    /* review 7644312395: SET-R11 off -> on before the peers answered: the old exchange ends at once (frames,
     * listeners), a late answer of an old frame is not taken, the new exchange has new frames; SET-R12 a value
     * saved here during the pull is kept over the peer's older copy (conflicting and independent rows, the
     * profile list with its count), then sent on; SET-R06 a reset with sync off keeps the opt-out, a reset with
     * sync on stores the defaults before the first copy is sent */
    {
        const rs0 = rev();
        S['settingsAutoSync'] = true;
        ls.initAutoSync();
        const oldFrames = live();
        S['settingsAutoSync'] = false;
        ls.initAutoSync();
        const oldGone = oldFrames.length === 3 && oldFrames.every((f) => f.removed) && onMsg.length === 0;
        S['settingsAutoSync'] = true;
        ls.initAutoSync();
        const fresh = live();
        const newFrames = fresh.length === 3 && fresh.every((f) => oldFrames.indexOf(f) < 0);
        say(oldFrames[0]!, { type: 'ready', updatedAt: rs0 + 500, payload: { languagemod: '9' } });
        const lateIgnored = st.getItem('languagemod') !== '9' && rev() === rs0;
        fresh.forEach((f) => say(f, { type: 'ready', updatedAt: 0 }));
        fresh.forEach((f) => say(f, { type: 'ack' }));
        check('#210 SET-R11 sync off -> on before the peers answered: the old frames and listeners end at once, a late old answer is not taken, the new pull has new frames',
            oldGone && newFrames && lateIgnored && live().length === 0, J({ oldGone, newFrames, lateIgnored, live: live().length, listeners: onMsg.length }));
        /* SET-R12 */
        st.setItem('ogarioSettings', J({ settingsAutoSync: true, a: 1, b: 1, profileNumber: 2 }));
        st.setItem('ogarioPlayerProfiles', J([{ nick: 'p1' }, { nick: 'p2' }]));
        st.setItem('languagemod', '2');
        const rs1 = rev();
        S['settingsAutoSync'] = false; ls.initAutoSync();
        S['settingsAutoSync'] = true; ls.initAutoSync();
        /* saved here during the pull: the language, setting a, a third profile and its count */
        st.setItem('languagemod', '5');
        st.setItem('ogarioSettings', J({ settingsAutoSync: true, a: 2, b: 1, profileNumber: 3 }));
        st.setItem('ogarioPlayerProfiles', J([{ nick: 'p1' }, { nick: 'p2' }, { nick: 'p3' }]));
        ls.syncPushNow(false);
        const p12 = live();
        say(p12[0]!, { type: 'ready', updatedAt: rs1 + 100, payload: {
            languagemod: '3', ogarioSettings: J({ settingsAutoSync: true, a: 1, b: 3, profileNumber: 2 }), ogarioPlayerProfiles: J([{ nick: 'r1' }, { nick: 'r2' }]) } });
        const os = JSON.parse(st.getItem('ogarioSettings') || '{}') as Record<string, unknown>;
        const prof = JSON.parse(st.getItem('ogarioPlayerProfiles') || '[]') as Array<{ nick: string }>;
        const keptLang = st.getItem('languagemod') === '5';
        const rows = os['a'] === 2 && os['b'] === 3 && os['profileNumber'] === 3;
        const pair = prof.length === 3 && prof[2]!.nick === 'p3';
        const atPeer = rev() === rs1 + 100;
        say(p12[1]!, { type: 'ready', updatedAt: 0 });
        say(p12[2]!, { type: 'ready', updatedAt: 0 });
        say(p12[1]!, { type: 'ack' });
        say(p12[2]!, { type: 'ack' });
        const sentOn = rev() > rs1 + 100;
        check('#210 SET-R12 values saved here during a held pull are kept over the peer\'s older copy (the language, a changed setting beside the peer\'s other one, the profile list with its count), then stamped and sent on',
            keptLang && rows && pair && atPeer && sentOn, J({ keptLang, os, prof, atPeer, sentOn, rev: rev() }));
        /* SET-R06 reset */
        st.setItem('ogarioSettings', J({ settingsAutoSync: false, a: 4 }));
        st.removeItem('ogarioSettings');
        const rs2 = rev();
        S['settingsAutoSync'] = false;
        ls.syncNoteReset();
        const optOut = st.getItem('ogarioSettings') === J({ settingsAutoSync: false }) && rev() === rs2;
        st.removeItem('ogarioSettings');
        S['settingsAutoSync'] = true;
        ls.syncNoteReset();
        const stamped = rev() > rs2;
        let saves = 0;
        rctx['application'] = { saveSettings(o: unknown, n: string) { saves++; st.setItem(n, J({ settingsAutoSync: true, a: 0 })); return o === S ? undefined : false; } };
        ls.syncPushNow(true);
        const pr = live();
        pr.forEach((f) => say(f, { type: 'ready', updatedAt: 0 }));
        const sentDefaults = pr.length === 3 && pr.every((f) => f.contentWindow.posted.some((m) => {
            const pl = m['payload'] as Record<string, string> | undefined;
            return m['type'] === 'push' && !!pl && pl['ogarioSettings'] === J({ settingsAutoSync: true, a: 0 });
        }));
        pr.forEach((f) => say(f, { type: 'ack' }));
        delete rctx['application'];
        check('#210 SET-R06 reset with sync off keeps the opt-out (only settingsAutoSync:false stored, nothing stamped); with sync on it is stamped and the first copy sent stores and carries the default settings',
            optOut && stamped && saves === 1 && sentDefaults, J({ optOut, stamped, saves, sentDefaults }));
    }
    /* sync off at load, switched on in this page for the first time: also a pull at once with the switch's own
     * save held (it was the start's pull 1.5 s later, after that save was stamped and pushed over a newer copy) */
    {
        const st2 = makeStorage(), frames2: RFrame[] = [], onMsg2: Array<(ev: unknown) => void> = [], timers2: Array<() => void> = [];
        const S2: Record<string, unknown> = { settingsAutoSync: false };
        const c2: Record<string, unknown> = Object.assign({}, rctx, {
            localStorage: st2, defaultmapsettings: S2,
            setTimeout: (f: () => void) => { timers2.push(f); return timers2.length; },
            addEventListener: (t: string, f: (ev: unknown) => void) => { if (t === 'message') onMsg2.push(f); },
            removeEventListener: (t: string, f: (ev: unknown) => void) => { const i = onMsg2.indexOf(f); if (t === 'message' && i >= 0) onMsg2.splice(i, 1); },
            document: Object.assign({}, rctx['document'] as object, { createElement: () => {
                const fr: RFrame & Record<string, unknown> = { src: '', removed: false, style: {}, tabIndex: 0, setAttribute() { }, addEventListener() { },
                    remove() { fr.removed = true; }, contentWindow: { posted: [], postMessage(m: Record<string, unknown>) { fr.contentWindow.posted.push(m); } } };
                frames2.push(fr);
                return fr;
            } })
        });
        delete c2['LM']; delete c2['_lmSettingsIOLoaded']; /* a fresh load of the file */
        c2['window'] = c2; c2['lmWinGet'] = (n: string) => c2[n]; c2['lmWinSet'] = (n: string, v: unknown) => { c2[n] = v; };
        vm.createContext(c2);
        st2.setItem('_lmSyncMeta', J({ updatedAt: 50 }));
        st2.setItem('ogarioSettings', J({ showGrid: true }));
        vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/settings/settings-io.js'), 'utf8'), c2, { filename: 'settings-io.js' });
        const ls2 = (c2['LM'] as { settings: { initAutoSync(): void; syncPushNow(i?: boolean): void } }).settings;
        const rev2 = (): number => (JSON.parse(st2.getItem('_lmSyncMeta') || '{"updatedAt":0}') as { updatedAt: number }).updatedAt;
        const live2 = (): RFrame[] => frames2.filter((f) => !f.removed);
        const say2 = (f: RFrame, msg: Record<string, unknown>) => {
            const origin = f.src.replace(/^(https:\/\/[^/]+).*$/, '$1');
            onMsg2.slice().forEach((h) => h({ origin, source: f.contentWindow, data: Object.assign({ ns: 'lm-sync' }, msg) }));
        };
        const offAtLoad = timers2.length === 0 && live2().length === 0;
        S2['settingsAutoSync'] = true;
        ls2.initAutoSync();
        const pullNow = live2().length === 3;
        ls2.syncPushNow(false);
        const heldFirst = rev2() === 50;
        const p2 = live2();
        say2(p2[0]!, { type: 'ready', updatedAt: 70, payload: { languagemod: '4' } });
        say2(p2[1]!, { type: 'ready', updatedAt: 10 });
        say2(p2[2]!, { type: 'ready', updatedAt: 10 });
        const takenFirst = st2.getItem('languagemod') === '4' && rev2() === 70;
        say2(p2[1]!, { type: 'ack' });
        say2(p2[2]!, { type: 'ack' });
        const pushedFirst = rev2() > 70;
        check('#210 SET-R05 sync off at load, switched on in the page: a pull at once, the switch\'s save held until it ended, the newer copy of another site kept',
            offAtLoad && pullNow && heldFirst && takenFirst && pushedFirst, J({ offAtLoad, pullNow, heldFirst, takenFirst, pushedFirst, rev: rev2() }));
    }
    /* review 7650898827: SET-R13 the start's pull is the held, single, cancellable pull of a switch-on; SET-R14 a pulled
     * copy the storage refused is never followed by a newer stamp or push, and a later pull stores it with the values
     * saved here meanwhile; SET-R15 a refused reset stamp or opt-out takes the reset back (below) */
    const failSet = new Set<string>(), rv210: Record<string, boolean> = {};
    const freshIo = (S3: Record<string, unknown>, readyState: string) => {
        const base = makeStorage();
        const st3 = { getItem: base.getItem, removeItem: base.removeItem, _map: base._map,
            setItem: (k: string, v: string) => { if (failSet.has(k)) throw new Error('quota'); base.setItem(k, v); } };
        const frames3: RFrame[] = [], onMsg3: Array<(ev: unknown) => void> = [], timers3: Array<() => void> = [], loads: Array<() => void> = [];
        const c3: Record<string, unknown> = Object.assign({}, rctx, {
            localStorage: st3, defaultmapsettings: S3,
            setTimeout: (f: () => void) => { timers3.push(f); return timers3.length; },
            addEventListener: (t: string, f: (ev: unknown) => void) => { if (t === 'message') onMsg3.push(f); if (t === 'load') loads.push(f as () => void); },
            removeEventListener: (t: string, f: (ev: unknown) => void) => {
                const l = t === 'message' ? onMsg3 : t === 'load' ? (loads as Array<(ev: unknown) => void>) : [], i = l.indexOf(f);
                if (i >= 0) l.splice(i, 1);
            },
            document: Object.assign({}, rctx['document'] as object, { readyState, createElement: () => {
                const fr: RFrame & Record<string, unknown> = { src: '', removed: false, style: {}, tabIndex: 0, setAttribute() { }, addEventListener() { },
                    remove() { fr.removed = true; }, contentWindow: { posted: [], postMessage(m: Record<string, unknown>) { fr.contentWindow.posted.push(m); } } };
                frames3.push(fr);
                return fr;
            } })
        });
        delete c3['LM']; delete c3['_lmSettingsIOLoaded'];
        c3['window'] = c3; c3['lmWinGet'] = (n: string) => c3[n]; c3['lmWinSet'] = (n: string, v: unknown) => { c3[n] = v; };
        vm.createContext(c3);
        st3.setItem('_lmSyncMeta', J({ updatedAt: 50 }));
        st3.setItem('languagemod', '1');
        st3.setItem('ogarioThemeSettings', J({ a: 1 }));
        vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/settings/settings-io.js'), 'utf8'), c3, { filename: 'settings-io.js' });
        const io = (c3['LM'] as { settings: { initAutoSync(): void; syncPushNow(i?: boolean): void; syncNoteReset(): boolean } }).settings;
        return {
            io, st: st3, timers: timers3, loads, c: c3,
            rev: (): number => (JSON.parse(st3.getItem('_lmSyncMeta') || '{"updatedAt":0}') as { updatedAt: number }).updatedAt,
            live: (): RFrame[] => frames3.filter((f) => !f.removed), all: frames3,
            say: (f: RFrame, msg: Record<string, unknown>) => {
                const origin = f.src.replace(/^(https:\/\/[^/]+).*$/, '$1');
                onMsg3.slice().forEach((h) => h({ origin, source: f.contentWindow, data: Object.assign({ ns: 'lm-sync' }, msg) }));
            }
        };
    };
    {
        /* SET-R13 a save before the start's pull: not stamped or sent before it; kept over the peer's newer copy, then sent */
        const a = freshIo({ settingsAutoSync: true }, 'complete');
        const bootTimer = a.timers.length === 1 && a.live().length === 0;
        a.st.setItem('languagemod', '7');
        a.io.syncPushNow(false);
        const saveHeld = a.rev() === 50 && a.timers.length === 1 && a.live().length === 0;
        a.timers.shift()!();
        const pullStarted = a.live().length === 3;
        const ends = a.timers.splice(0);
        const pa = a.live();
        a.say(pa[0]!, { type: 'ready', updatedAt: 60, payload: { languagemod: '3', ogarioThemeSettings: J({ a: 2 }) } });
        const keptSave = a.st.getItem('languagemod') === '7' && a.st.getItem('ogarioThemeSettings') === J({ a: 2 }) && a.rev() === 60;
        ends.forEach((f) => f());
        const sentAfter = a.rev() > 60 && a.timers.length === 1;
        /* SET-R13 off -> on before the load: the start's wait is cancelled, the switch-on's pull is the only one; a late load or timer starts nothing */
        const b = freshIo({ settingsAutoSync: true }, 'loading');
        const lateLoad = b.loads[0];
        const waitsLoad = b.loads.length === 1 && b.timers.length === 0;
        (b.c['defaultmapsettings'] as Record<string, unknown>)['settingsAutoSync'] = false;
        b.io.initAutoSync();
        const loadGone = b.loads.length === 0;
        (b.c['defaultmapsettings'] as Record<string, unknown>)['settingsAutoSync'] = true;
        b.io.initAutoSync();
        const onePull = b.live().length === 3;
        if (lateLoad) lateLoad();
        const lateLoadQuiet = b.timers.length === 3 && b.live().length === 3 && b.all.length === 3;
        /* SET-R13 off -> on before the 1.5 s: the old timer, run late while the switch-on's pull is running, starts no second pull */
        const c = freshIo({ settingsAutoSync: true }, 'complete');
        const oldTimer = c.timers.shift()!;
        (c.c['defaultmapsettings'] as Record<string, unknown>)['settingsAutoSync'] = false;
        c.io.initAutoSync();
        (c.c['defaultmapsettings'] as Record<string, unknown>)['settingsAutoSync'] = true;
        c.io.initAutoSync();
        const resumed = c.live().length === 3;
        oldTimer();
        const lateTimerQuiet = c.live().length === 3 && c.all.length === 3;
        c.io.syncPushNow(false);
        const stillHeld = c.rev() === 50;
        /* the first settings copy stored here (none at load: a new player's first change) asks for its push too: held
         * before the start's pull, its changed rows (from the defaults) kept over the peer's newer copy and the peer's
         * other values taken (the pull took the whole copy, the change was lost) */
        const e = freshIo({ settingsAutoSync: true }, 'complete');
        e.c['LM_SETTINGS_DEFAULTS'] = { x: 1, y: 1 };
        e.st.setItem('ogarioSettings', J({ x: 1, y: 2 }));
        (e.io as unknown as { recordHistory(b: string, v: object, c?: boolean): void }).recordHistory('ogarioSettings', { x: 1, y: 2 }, true);
        e.timers.shift()!();
        const eEnds = e.timers.splice(0);
        e.say(e.live()[0]!, { type: 'ready', updatedAt: 60, payload: { ogarioSettings: J({ x: 3, y: 1 }) } });
        eEnds.forEach((f) => f());
        const firstKept = e.st.getItem('ogarioSettings') === J({ x: 3, y: 2 }) && e.rev() > 60;
        check('#210 SET-R13 the start\'s pull is the held pull of a switch-on: a save before it is not stamped or sent before it, is kept over the peer\'s newer copy and sent after it; also the first settings copy stored here; sync off -> on before the load or the 1.5 s cancels the start\'s pull (a late load or timer starts no second pull)',
            bootTimer && saveHeld && pullStarted && keptSave && sentAfter && waitsLoad && loadGone && onePull && lateLoadQuiet && resumed && lateTimerQuiet && stillHeld && firstKept,
            J({ bootTimer, saveHeld, pullStarted, keptSave, sentAfter, waitsLoad, loadGone, onePull, lateLoadQuiet, resumed, lateTimerQuiet, stillHeld, firstKept }));
    }
    {
        /* SET-R14 two peers with newer copies whose theme the storage refuses, a language saved here during the pull */
        const d = freshIo({ settingsAutoSync: true }, 'complete');
        d.timers.shift()!();
        const ends = d.timers.splice(0);
        d.st.setItem('languagemod', '5');
        d.io.syncPushNow(false);
        failSet.add('ogarioThemeSettings');
        const pd = d.live();
        d.say(pd[0]!, { type: 'ready', updatedAt: 100, payload: { languagemod: '3', ogarioThemeSettings: J({ a: 2 }) } });
        d.say(pd[1]!, { type: 'ready', updatedAt: 90, payload: { languagemod: '2', ogarioThemeSettings: J({ a: 3 }) } });
        d.say(pd[2]!, { type: 'ready', updatedAt: 10 });
        ends.forEach((f) => f());
        const notPromoted = d.rev() === 50 && d.st.getItem('languagemod') === '5' && d.st.getItem('ogarioThemeSettings') === J({ a: 1 }) &&
            d.timers.length === 0 && d.live().length === 0 && !d.all.some((f) => f.contentWindow.posted.some((m) => m['type'] === 'push'));
        /* a later save while the copy waits: a pull first (nothing stamped), the storage refuses again: still nothing sent */
        d.st.setItem('languagemod', '6');
        d.io.syncPushNow(false);
        const pullFirst = d.rev() === 50 && d.live().length === 3 && d.timers.length === 3;
        const ends2 = d.timers.splice(0);
        d.live().forEach((f) => d.say(f, { type: 'ready', updatedAt: 100, payload: { languagemod: '3', ogarioThemeSettings: J({ a: 2 }) } }));
        ends2.forEach((f) => f());
        const stillWaiting = d.rev() === 50 && d.st.getItem('languagemod') === '6' && d.timers.length === 0;
        /* the storage recovers: the next save's pull stores the copy, the values saved here stay, then the push follows */
        failSet.clear();
        d.st.setItem('languagemod', '8');
        d.io.syncPushNow(false);
        const ends3 = d.timers.splice(0);
        const p3 = d.live();
        d.say(p3[0]!, { type: 'ready', updatedAt: 100, payload: { languagemod: '3', ogarioThemeSettings: J({ a: 2 }) } });
        const stored = d.st.getItem('ogarioThemeSettings') === J({ a: 2 }) && d.st.getItem('languagemod') === '8' && d.rev() === 100;
        d.say(p3[1]!, { type: 'ready', updatedAt: 10 });
        d.say(p3[2]!, { type: 'ready', updatedAt: 10 });
        ends3.forEach((f) => f());
        const sentAfter = d.rev() > 100 && d.timers.length === 1;
        check('#210 SET-R14 a pulled copy the storage refused (two newer peers) is not stamped, sent or followed by a push; a later save pulls first; once the storage takes it, the values saved here meanwhile stay and the push follows',
            notPromoted && pullFirst && stillWaiting && stored && sentAfter, J({ notPromoted, pullFirst, stillWaiting, stored, sentAfter, rev: d.rev(), lang: d.st.getItem('languagemod') }));
        /* SET-R15 the reset's sync part refused: syncNoteReset says so (opt-out with sync off, revision with sync on) */
        const e = freshIo({ settingsAutoSync: false }, 'complete');
        failSet.add('ogarioSettings');
        const optOutRefused = e.io.syncNoteReset() === false;
        failSet.clear();
        const optOutOk = e.io.syncNoteReset() === true && e.st.getItem('ogarioSettings') === J({ settingsAutoSync: false });
        (e.c['defaultmapsettings'] as Record<string, unknown>)['settingsAutoSync'] = true;
        failSet.add('_lmSyncMeta');
        const stampRefused = e.io.syncNoteReset() === false && e.rev() === 50;
        failSet.clear();
        rv210['r15io'] = optOutRefused && optOutOk && stampRefused;
    }
    /* review 7657327246: SET-R16 a copy without the settings a reset needs is never sent (a push, the copy a pull sends an
     * older peer) and goes once they can be stored; a refused stamp sends nothing. SET-R17 an ack below the revision sent
     * is a refusing peer (one with sync off is not); a peer told an older revision before a newer copy came from another
     * is sent the stored newest copy once (no new revision), and no exchange follows that one */
    {
        type SyncH = { runBridgeExchange(m: 'pull' | 'push', d?: (i: boolean) => void): void; refusals(): { stamp: number; peer: number } };
        const helpers = (c: Record<string, unknown>) => (c['LM'] as { settings: { _syncHelpers: SyncH } }).settings._syncHelpers;
        const posts = (f: RFrame) => f.contentWindow.posted.filter((m) => m['type'] === 'push');
        const r16: Record<string, boolean> = {};
        /* the reset: no stored settings, their save refused */
        const g = freshIo({ settingsAutoSync: true }, 'complete'), gh = helpers(g.c);
        let saves = 0, refuse = true;
        g.c['application'] = { saveSettings(o: unknown, n: string) { saves++; if (refuse) throw new Error('quota'); g.st.setItem(n, J({ settingsAutoSync: true, d: 1 })); return o ? undefined : false; } };
        gh.runBridgeExchange('push');
        r16['pushNotSent'] = g.all.length === 0 && saves === 1 && g.rev() === 50;
        gh.runBridgeExchange('pull');
        const gp = g.live();
        gp.forEach((f) => g.say(f, { type: 'ready', updatedAt: 10 }));
        r16['pullSendsNothing'] = gp.length === 3 && gp.every((f) => posts(f).length === 0 && f.removed) && g.rev() === 50;
        refuse = false;
        gh.runBridgeExchange('push');
        const gq = g.live();
        gq.forEach((f) => g.say(f, { type: 'ready', updatedAt: 10 }));
        r16['recovered'] = gq.length === 3 && gq.every((f) => posts(f).length === 1 && posts(f)[0]!['updatedAt'] === 50 &&
            (posts(f)[0]!['payload'] as Record<string, string>)['ogarioSettings'] === J({ settingsAutoSync: true, d: 1 }));
        gq.forEach((f) => g.say(f, { type: 'ack', updatedAt: 50 }));
        /* a refused stamp: nothing planned or sent; the next save stamps and sends */
        const h = freshIo({ settingsAutoSync: true }, 'complete'), hh = helpers(h.c);
        h.st.setItem('ogarioSettings', J({ showGrid: true }));
        h.timers.shift()!();
        h.timers.splice(0);
        h.live().forEach((f) => h.say(f, { type: 'ready', updatedAt: 50 }));
        failSet.add('_lmSyncMeta');
        h.io.syncPushNow(true);
        r16['stampRefused'] = h.live().length === 0 && h.timers.length === 0 && h.rev() === 50 && hh.refusals().stamp === 1;
        failSet.clear();
        h.io.syncPushNow(true);
        r16['stampAgain'] = h.live().length === 3 && h.rev() > 50;
        check('#210 SET-R16 a copy without the settings a reset needs is not sent (push, or the copy a pull sends an older peer); once the defaults can be stored it goes with them; a refused stamp sends nothing and the next save stamps and sends',
            Object.values(r16).every(Boolean), J(r16));
        const r17: Record<string, boolean> = {};
        /* acks: below the revision sent (refused), with sync off, at it */
        const k = freshIo({ settingsAutoSync: true }, 'complete'), kh = helpers(k.c);
        k.st.setItem('ogarioSettings', J({ showGrid: true }));
        kh.runBridgeExchange('push');
        const kp = k.live();
        kp.forEach((f) => k.say(f, { type: 'ready', updatedAt: 10 }));
        k.say(kp[0]!, { type: 'ack', updatedAt: 10 });
        k.say(kp[1]!, { type: 'ack', updatedAt: 0, off: true });
        k.say(kp[2]!, { type: 'ack', updatedAt: 50 });
        r17['ackRefusal'] = kh.refusals().peer === 1 && k.live().length === 0;
        /* three peers: A older answers first (sent this site's 50, stores it), B has a newer copy (90, taken), C has it too */
        const m = freshIo({ settingsAutoSync: true }, 'complete'), mh = helpers(m.c);
        m.st.setItem('ogarioSettings', J({ showGrid: true }));
        mh.runBridgeExchange('pull');
        const mp = m.live();
        m.say(mp[0]!, { type: 'ready', updatedAt: 10 });
        r17['olderSentFirst'] = posts(mp[0]!).length === 1 && posts(mp[0]!)[0]!['updatedAt'] === 50;
        m.say(mp[0]!, { type: 'ack', updatedAt: 50 });
        m.say(mp[1]!, { type: 'ready', updatedAt: 90, payload: { languagemod: '9', ogarioSettings: J({ showGrid: false }) } });
        m.say(mp[2]!, { type: 'ready', updatedAt: 90, payload: { languagemod: '9', ogarioSettings: J({ showGrid: false }) } });
        const fan = m.live();
        r17['fanOutOnce'] = m.rev() === 90 && fan.length === 3 && m.all.length === 6;
        fan.forEach((f) => m.say(f, { type: 'ready', updatedAt: f === fan[0] ? 50 : 90 }));
        r17['newestToAll'] = fan.every((f) => posts(f).length === 1 && posts(f)[0]!['updatedAt'] === 90 &&
            (posts(f)[0]!['payload'] as Record<string, string>)['languagemod'] === '9') && m.rev() === 90;
        /* A cannot store it: told, no further exchange (A takes it at its own next pull) */
        m.say(fan[0]!, { type: 'ack', updatedAt: 50 });
        m.say(fan[1]!, { type: 'ack', updatedAt: 90 });
        m.say(fan[2]!, { type: 'ack', updatedAt: 90 });
        r17['refusedNoLoop'] = mh.refusals().peer === 1 && m.live().length === 0 && m.all.length === 6;
        /* every peer already at the newest copy: no fan-out */
        const n = freshIo({ settingsAutoSync: true }, 'complete'), nh = helpers(n.c);
        n.st.setItem('ogarioSettings', J({ showGrid: true }));
        nh.runBridgeExchange('pull');
        n.live().forEach((f) => n.say(f, { type: 'ready', updatedAt: 90, payload: { languagemod: '9' } }));
        r17['noFanOutWhenEqual'] = n.rev() === 90 && n.live().length === 0 && n.all.length === 3;
        check('#210 SET-R17 an ack below the revision sent counts as a refusing peer (sync off does not); a peer told an older revision before another peer\'s newer copy was taken gets the stored newest copy once (no new revision, the others ignore it); a refusal then starts nothing more; no fan-out when every peer has it',
            Object.values(r17).every(Boolean), J(r17));
    }
    const appMenuSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-menu.js'), 'utf8');
    const rs = vm.runInContext('({' + sourceAst.symbols(appMenuSrc, 'app-menu.js').symbol('_lmResetStoredSettings') + '})', (() => {
        const c: Record<string, unknown> = { console, Object, toastr: { warning() { } }, lmT: (k: string) => k, location: { reload() { c['reloaded'] = true; } } };
        c['window'] = c; c['localStorage'] = makeStorage(); vm.createContext(c); rctx['resetCtx'] = c; return c;
    })()) as { _lmResetStoredSettings(k: string[], h?: () => void): boolean };
    const rc = rctx['resetCtx'] as Record<string, unknown> & { localStorage: ReturnType<typeof makeStorage> };
    let hooked = 0;
    const noneRemoved = rs._lmResetStoredSettings(['ogarioSettings'], () => { hooked++; });
    rc.localStorage.setItem('ogarioSettings', '{}');
    const done = rs._lmResetStoredSettings(['ogarioSettings'], () => { hooked += rc.localStorage.getItem('ogarioSettings') === null && !rc['reloaded'] ? 10 : 100; });
    check('#210 SET-R06 reset: the sync stamp hook runs once the stored settings are removed and before the reload, never when nothing was removed',
        noneRemoved === false && done === true && hooked === 10 && rc['reloaded'] === true, J([noneRemoved, done, hooked]));
    /* SET-R15: the hook's part refused (false or a throw): every removed key comes back, a warning, no reload */
    {
        const warned: string[] = [];
        rc['toastr'] = { warning(m: string) { warned.push(m); } };
        rc['reloaded'] = false;
        rc.localStorage.setItem('ogarioSettings', J({ settingsAutoSync: false, a: 1 }));
        rc.localStorage.setItem('lmPresetUndo', 'u');
        const refused = rs._lmResetStoredSettings(['ogarioSettings', 'lmPresetUndo'], () => false);
        const back = rc.localStorage.getItem('ogarioSettings') === J({ settingsAutoSync: false, a: 1 }) && rc.localStorage.getItem('lmPresetUndo') === 'u';
        const thrown = rs._lmResetStoredSettings(['ogarioSettings'], () => { throw new Error('x'); });
        const back2 = rc.localStorage.getItem('ogarioSettings') === J({ settingsAutoSync: false, a: 1 });
        const wired = /_lmResetStoredSettings\(\[[^\]]*\], function \(\) \{\s*var ls = [^;]+;\s*return ls && typeof ls\.syncNoteReset === 'function' \? ls\.syncNoteReset\(\) : true;/.test(appMenuSrc);
        check('#210 SET-R15 a reset whose sync stamp or opt-out the storage refused is taken back: the removed settings return, a warning, no reload (sync never switched on by it); restoreSettings passes syncNoteReset\'s answer',
            refused === false && back && thrown === false && back2 && warned.length === 2 && rc['reloaded'] === false && wired && rv210['r15io'] === true,
            J({ refused, back, thrown, back2, warned: warned.length, reloaded: rc['reloaded'], wired, r15io: rv210['r15io'] }));
    }
}

groups.at('storage');
/* #211 Theme audit: zero values that the Theme sliders allow are kept, and a whole theme applied live
 * refreshes the cached teammate indicators */
if (groups.on()) {
    /* TH-R01: Border Glow Size 0 turns the blur off on Canvas2D and in the PixiJS preflight; only a
     * missing or invalid value takes the fallback 15 (the real render-2d-borders-food.js) */
    const ds: Record<string, unknown> = { bordersColor: '#ff0000', bordersWidth: 20, borderGlowColor: '#00d0ff' };
    const bw: Record<string, unknown> = { defaultSettings: ds, defaultmapsettings: { borderGlow: true }, Math, Number, String };
    bw['window'] = bw;
    bw['legendmod'] = {}; bw['ogario'] = {}; bw['drawRender'] = {};
    /* the settings' number reader (the real map-settings.js), loaded before the renderer */
    bw['lmSchemaNumber'] = vm.runInContext('lmSchemaNumber', ctx);
    bw['_lmMergeDescriptors'] = (o: object, f: object) => Object.assign(o, f);
    vm.createContext(bw);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/engine/core/render/render-2d-borders-food.js'), 'utf8'), bw, { filename: 'render-2d-borders-food.js' });
    const R = bw['drawRender'] as { scale: number; _lmBorderGlowBlur(): number; drawMapBorders(...a: unknown[]): void };
    R.scale = 1;
    const blurAt = (v: unknown): number[] => {
        ds['borderGlowSize'] = v;
        const seen: number[] = [];
        const c: Record<string, unknown> = { lineWidth: 1, shadowBlur: 0 };
        ['beginPath', 'moveTo', 'lineTo', 'closePath', 'arc'].forEach((m) => { c[m] = () => {}; });
        c['stroke'] = () => { seen.push(c['shadowBlur'] as number); };
        R.drawMapBorders(c, true, -7000, -7000, 7000, 7000, '#ff0000', 20);
        seen.push(c['shadowBlur'] as number);
        return seen;
    };
    const r01 = { zero: blurAt(0), ten: blurAt(10), max: blurAt(40), none: blurAt(undefined), bad: blurAt('x'), neg: blurAt(-3),
        /* #211 review: null, '', blanks, false and true are invalid too (Number() made them 0 or 1); a numeric string is kept */
        nul: blurAt(null), empty: blurAt(''), blank: blurAt('  '), no: blurAt(false), yes: blurAt(true), str: blurAt('12') };
    const pxPath = fs.readFileSync(path.join(root, 'LMexpress/engine/core/render/render-2d-pixi-path.js'), 'utf8');
    check('#211 TH-R01 Border Glow Size 0 draws the plain border (Canvas2D; PixiJS map layer as with the glow off), sizes kept, only missing / invalid values use 15, the PixiJS preflight reads the same value',
        J(r01) === J({ zero: [0, 0], ten: [10, 0], max: [40, 0], none: [15, 0], bad: [15, 0], neg: [15, 0], nul: [15, 0], empty: [15, 0], blank: [15, 0], no: [15, 0], yes: [15, 0], str: [12, 0] }) && /if \(blur === 0\)\s*return P \? this\._lmPixiCtxFor\(1\) : null;/.test(pxPath) &&
        /var blur = this\._lmBorderGlowBlur\(\);/.test(pxPath) && !/borderGlowSize \|\| 15/.test(pxPath), J(r01));

    /* TH-R03: setTheme (import, Theme Workshop preset, Undo, start) makes the teammate indicators again
     * in teammatesIndColor; before, only the colour picker did (the real settings-theme.js) */
    const calls: string[] = [];
    const St: Record<string, unknown> = {};
    ['setFonts', 'setBgColor', 'setCustomBackground', 'setCustomCursor', 'setMenu', 'setHud', 'setChat', 'setMiniMap', 'setIndicatorColor']
        .forEach((m) => { St[m] = () => { calls.push(m); }; });
    const tw: Record<string, unknown> = { Settings: St, ogario: {}, defaultmapsettings: {}, defaultSettings: {}, console };
    tw['window'] = tw;
    tw['_lmMergeDescriptors'] = (o: object, f: object) => {
        const d = Object.getOwnPropertyDescriptors(f);
        Object.keys(d).forEach((k) => { if (k === 'setTheme' || !(k in o)) Object.defineProperty(o, k, d[k]!); });
        return o;
    };
    vm.createContext(tw);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/engine/core/settings/settings-theme.js'), 'utf8'), tw, { filename: 'settings-theme.js' });
    (St['setTheme'] as () => void)();
    const io = fs.readFileSync(path.join(root, 'LMexpress/modules/settings/settings-io.js'), 'utf8');
    const ws = fs.readFileSync(path.join(root, 'LMexpress/modules/themeworkshop.js'), 'utf8');
    check('#211 TH-R03 a theme applied live (setTheme) refreshes the teammate indicators once; import / Undo / Theme Workshop rely on it',
        calls.filter((c) => c === 'setIndicatorColor').length === 1 && calls.includes('setMiniMap') &&
        !/st\.setIndicatorColor\(\)/.test(io) && !/'setIndicatorColor'\]/.test(ws), J(calls));
    /* #211 review (TH-R03): the optional indicator pictures never stop setTheme (the start, an import and its save).
     * Without a 2D context the real preDrawIndicator (render-2d-overlays.js) keeps the three pictures there are and
     * throws nothing; a failing one is only logged by the real setIndicatorColor (app-theme-apply.js) */
    {
        const merge = (o: object, f: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(f));
        const warns: unknown[] = [];
        const quiet = { warn: (...a: unknown[]) => { warns.push(a.length); } };
        const oldPic = { old: 1 };
        const dr: Record<string, unknown> = { indicator: oldPic, heartIndicator: oldPic, smileIndicator: oldPic };
        const ow: Record<string, unknown> = { drawRender: dr, application: {}, legendmod: {}, _lmMergeDescriptors: merge, console: quiet,
            defaultSettings: { teammatesIndColor: '#ff0044' }, document: { createElement: () => ({ width: 0, height: 0, getContext: () => null }) } };
        ow['window'] = ow;
        vm.createContext(ow);
        vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/engine/core/render/render-2d-overlays.js'), 'utf8'), ow, { filename: 'render-2d-overlays.js' });
        let noCtx = '';
        try { (dr['preDrawIndicator'] as () => void).call(dr); } catch (e) { noCtx = String(e); }
        const kept = dr['indicator'] === oldPic && dr['heartIndicator'] === oldPic && dr['smileIndicator'] === oldPic;
        const S2: Record<string, unknown> = {};
        const aw: Record<string, unknown> = { Settings: S2, application: {}, _lmMergeDescriptors: merge, console: quiet,
            drawRender: { preDrawIndicator() { throw new TypeError('no 2D context'); } } };
        aw['window'] = aw;
        vm.createContext(aw);
        vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-theme-apply.js'), 'utf8'), aw, { filename: 'app-theme-apply.js' });
        let thrown = '';
        try { (S2['setIndicatorColor'] as () => void).call(S2); } catch (e) { thrown = String(e); }
        check('#211 review TH-R03 an unavailable 2D context keeps the indicator pictures and a failing preparation is only logged: setTheme (start, import, save) goes on',
            noCtx === '' && kept && thrown === '' && warns.length === 1, J({ noCtx, kept, thrown, warns }));
    }

    /* TH-R04: Minimap "my cell stroke" 0 draws no outline on the friend arrow marker too (Canvas2D ignores
     * lineWidth 0 and kept the last width) */
    const mm = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-minimap.js'), 'utf8');
    const unguarded = mm.split('\n').filter((l, i, a) => /lineWidth = defaultSettings\.miniMapMyCellStrokeSize;/.test(l) && !/miniMapMyCellStrokeSize > 0/.test(a[i - 1] || ''));
    check('#211 TH-R04 minimap stroke size 0: every own / friend dot outline is guarded', unguarded.length === 0, J(unguarded));

    /* TH-R02 (owner decision 2026-12-12): Food glow is removed. No control, default, schema rule or reader is
     * left; a stored or imported theme that still holds foodGlowSize loads as before without it (lmThemeValue
     * refuses the key, so the import, the Theme Workshop and the load leave it out); the food never gets a
     * shadow on Canvas2D (the real drawCachedFood, both colour modes, with a leftover value 6 in the theme)
     * and the PixiJS food gate has no glow condition, so food always takes the fast path */
    const TV = (ctx as unknown as { lmThemeValue(k: string, v: unknown): unknown }).lmThemeValue;
    const inDefs = vm.runInContext('[Object.prototype.hasOwnProperty.call(LM_THEME_DEFAULTS, "foodGlowSize"), Object.prototype.hasOwnProperty.call(LM_THEME_SCHEMA, "foodGlowSize"), Object.prototype.hasOwnProperty.call(defaultSettings, "foodGlowSize")]', ctx) as boolean[];
    const glowReaders = ['LMexpress/engine/core/app/app-theme-controls.js', 'LMexpress/engine/core/render/render-2d-borders-food.js', 'LMexpress/engine/core/render/render-pixi-land-pack.js',
        'LMexpress/engine/core/settings/theme-presets.js', 'LMexpress/modules/themeworkshop.js'].filter((f) => /foodGlowSize/.test(fs.readFileSync(path.join(root, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
            /* the list of retired keys (#212 review: the next save drops them) is no reader */
            .replace(/var LM_THEME_RETIRED = \['foodGlowSize'\];/, '')));
    ds['foodGlowSize'] = 6; ds['foodColor'] = '#33cc66'; ds['foodSize'] = 1;
    bw['LM'] = { viewX: 0, viewY: 0 };
    const FR = bw['drawRender'] as { canvasWidth: number; canvasHeight: number; camX: number; camY: number; drawCachedFood(c: unknown, f: unknown[], s: number): void };
    FR.canvasWidth = 800; FR.canvasHeight = 600; FR.camX = 0; FR.camY = 0;
    const shadows: string[] = [];
    const foodCtx = (): Record<string, unknown> => {
        const c: Record<string, unknown> = {};
        ['save', 'restore', 'beginPath', 'moveTo', 'lineTo', 'arc', 'stroke', 'fill'].forEach((m) => { c[m] = () => {}; });
        Object.defineProperty(c, 'shadowBlur', { set(v: unknown) { shadows.push('blur ' + String(v)); }, get() { return 0; } });
        Object.defineProperty(c, 'shadowColor', { set(v: unknown) { shadows.push('color ' + String(v)); }, get() { return ''; } });
        return c;
    };
    const pellets = [{ x: 10, y: 10, size: 10, color: '#ff0000' }, { x: -40, y: 30, size: 10, color: '#00ff00' }];
    for (const rainbow of [false, true]) {
        bw['defaultmapsettings'] = { rainbowFood: rainbow };
        FR.drawCachedFood(foodCtx(), pellets.slice(), 1);
    }
    const landPack = fs.readFileSync(path.join(root, 'LMexpress/engine/core/render/render-pixi-land-pack.js'), 'utf8');
    const gate = (/_lmFoodGpuOk\(\) \{[\s\S]*?\n {8}\},/.exec(landPack) || [''])[0];
    check('#211 TH-R02 Food glow is removed: no control, default or reader; a stored / imported foodGlowSize is left out; food never gets a shadow and the PixiJS food gate has no glow condition',
        J(inDefs) === J([false, false, false]) && TV('foodGlowSize', 6) === undefined && TV('foodGlowSize', 0) === undefined && glowReaders.length === 0 &&
        shadows.length === 0 && /^_lmFoodGpuOk\(\) \{\s*var s = this\.scale;/.test(gate) && !/foodGlow/i.test(gate), J({ inDefs, glowReaders, shadows, gate: gate.slice(0, 80) }));
}

/* #236 item 4: the opponent that can triple-split you (8x your mass and more) and the equal one have theme colours
 * of their own. Defaults keep the look (x8 = the x4 colour, equal = the old fixed yellow), a theme stored, imported or
 * kept in the Theme Workshop before the key existed takes its x4 colour (lmThemeInherit), a theme that names both
 * keeps both; the real setCellOppColor puts each class on its boundary and the inline per-frame copy uses the same
 * colours; both are Theme tab colour boxes with English labels */
if (groups.on()) {
    const run = (code: string) => vm.runInContext(code, ctx) as unknown;
    const defs = run('LM_THEME_DEFAULTS') as Record<string, unknown>;
    const schema = run('LM_THEME_SCHEMA') as Record<string, { color?: boolean }>;
    const presets = run('themePresets') as Record<string, Record<string, unknown>>;
    const inherit = (ctx as unknown as { lmThemeInherit(s: unknown, d: Record<string, unknown>): string[] }).lmThemeInherit;
    const old: Record<string, unknown> = { enemyBSTEDColor: '#123456' };
    const oldSet = inherit(old, old);
    const both: Record<string, unknown> = { enemyBSTEDColor: '#123456', enemyBTSTEColor: '#abcdef' };
    const bothSet = inherit(both, both);
    const none: Record<string, unknown> = { mainColor: '#111111' };
    const noneSet = inherit(none, none);
    const bad: Record<string, unknown> = { enemyBSTEDColor: 'url(x)' };
    const badSet = inherit(bad, bad);
    const defsOk = defs['enemyBTSTEColor'] === defs['enemyBSTEDColor'] && defs['enemyEqualColor'] === '#FFDC00' &&
        !!(schema['enemyBTSTEColor'] && schema['enemyBTSTEColor'].color) && !!(schema['enemyEqualColor'] && schema['enemyEqualColor'].color);
    const presetsBad = Object.keys(presets).filter((k) => 'enemyBSTEDColor' in presets[k] &&
        (presets[k]['enemyBTSTEColor'] !== presets[k]['enemyBSTEDColor'] || presets[k]['enemyEqualColor'] !== '#FFDC00'));
    /* the real classifier (player-metrics.js), dominationRate 1.3, dominatedRate 0.77 */
    const LMo: Record<string, unknown> = {};
    const pw: Record<string, unknown> = { legendmod: LMo, console,
        _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d)),
        defaultmapsettings: { dominationRate: 1.3, dominatedRate: 0.77 },
        defaultSettings: { enemyBTSTEColor: 'x8', enemyBSTEDColor: 'x4', enemyBSTEColor: 'x2', enemyBColor: 'x1', enemyEqualColor: 'eq',
            enemySColor: 's', enemySSTEColor: 's2', enemySSTEDColor: 's4' } };
    pw['window'] = pw;
    vm.createContext(pw);
    const pmSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/world/player-metrics.js'), 'utf8');
    vm.runInContext(pmSrc, pw, { filename: 'player-metrics.js' });
    const col = (m: number) => (LMo['setCellOppColor'] as (p: boolean, m: number) => string)(false, m);
    const got = [10.4, 10.39, 5.2, 5.19, 2.6, 1.3, 1.29, 0.77, 0.76, 0.385, 0.384].map(col);
    pw['defaultSettings'] = { enemyBSTEDColor: 'x4' };
    const fallback = [col(10.4), col(1)];
    const inline = /cell\.oppColor = fixMass >= _thr8 \? _cBTSTE :\s*fixMass >= _thr4 \? _cBSTED :/.test(pmSrc) && /fixMass >= _thrD \? _cEq :/.test(pmSrc) &&
        /var _cBTSTE = defaultSettings\.enemyBTSTEColor \|\| _cBSTED, _cEq = defaultSettings\.enemyEqualColor \|\| '#FFDC00';/.test(pmSrc);
    const tc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-theme-controls.js'), 'utf8');
    const en = fs.readFileSync(path.join(root, 'languages/lm-en.js'), 'utf8');
    const ui = /addColorBox\('#theme-main', 'enemyBTSTEColor'\)/.test(tc) && /addColorBox\('#theme-main', 'enemyEqualColor'\)/.test(tc) &&
        /"settings\.enemyBTSTEColor": "/.test(en) && /"settings\.enemyEqualColor": "/.test(en);
    check('#236 item 4 x8 and equal-size opponent colours: own theme keys, defaults and presets keep the look, an older theme inherits its x4 colour, the classifier boundaries (x8 >= 8, x4 >= 4, equal from dominatedRate to dominationRate), the inline copy, colour boxes and labels',
        defsOk && presetsBad.length === 0 && J(oldSet) === J(['enemyBTSTEColor']) && old['enemyBTSTEColor'] === '#123456' &&
        J(bothSet) === '[]' && both['enemyBTSTEColor'] === '#abcdef' && J(noneSet) === '[]' && !('enemyBTSTEColor' in none) &&
        J(badSet) === '[]' && !('enemyBTSTEColor' in bad) &&
        J(got) === J(['x8', 'x4', 'x4', 'x2', 'x2', 'x1', 'eq', 'eq', 's', 's', 's2']) && J(fallback) === J(['x4', '#FFDC00']) && inline && ui,
        J({ defsOk, presetsBad, oldSet, old, bothSet, noneSet, badSet, got, fallback, inline, ui }));
}

/* #217: the Settings search's Modified only filter (#206) is gone: no toggle, per-setting reset, its state,
 * listeners, helpers or texts; the plain search keeps its empty note */
if (groups.on()) {
    const run = (code: string) => vm.runInContext(code, ctx) as unknown;
    const rd = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
    const mb = rd('LMexpress/engine/core/app/app-menu-build.ts');
    const gone = {
        menu: !/lm-ss-modified|lm-ss-reset|lm-ss-mod\b|modOnly|lmSettingIsModified|ssModified|ssResetOne|ssResetAlso|ssNoModified/.test(mb),
        searchNote: /data-i18n="settings\.ssNoMatch"/.test(mb) && /empty\.toggle\(shown === 0 && !!q && !crossHits\)/.test(mb),
        helpers: !/lmSettingIsModified/.test(rd('LMexpress/engine/core/settings/map-settings.ts')) && !/_lmOptionKey/.test(rd('LMexpress/engine/core/app/app-menu-controls.ts')) &&
            !/prefRow|PREF_CTL|lm-ss-modified/.test(rd('LMmobile/LMmobile.ts')),
        texts: !/"settings\.ss(ModifiedOnly|ModifiedTip|NoModified|NoModifiedMatch|ResetOne|ResetAlso)"/.test(rd('developers/i18n/src/settings.json'))
    };
    check('#217 Modified only is removed: no toggle, reset, state or listener in the menu, no lmSettingIsModified / _lmOptionKey / prefRow helper, no texts; the search keeps its empty note',
        Object.values(gone).every(Boolean), J(gone));
    /* #217 browser check 2: with a query typed, a language change matches it again against the renamed rows (the rows of
     * the old language stayed shown, the Greek labels never matched) */
    /* #217 browser check 6a: a text box's own reset button sits clear of the tab's 15 px scroll rail (at right:3px the rail,
     * shown over the boxes while the pointer is in the panel, took the click) */
    {
        const resetRight = Number((/\.lm-input-reset\{position:absolute;right:(\d+)px/.exec(rd('LMexpress/engine/core/app/app-menu-controls.ts')) || ['', '0'])[1]);
        check('#217 the input reset button is clear of the scroll rail (right >= 16 px)', resetRight >= 16, resetRight);
    }
    /* #218 browser check 4: the menu's Mod Info control is reached with Tab and opened with Enter (an <a> with no href
     * is not focusable: the keyboard could not open Mod Info from the menu) */
    check('#218 the Mod Info menu control is keyboard focusable (href and role button)', /<a id="ModInfoQuick" href="#" role="button"[^>]*onclick="openhelper\(\);return false;"/.test(mb), '');
    /* #233 DLM-15: the icon-only menu tabs, quick buttons and side links had no accessible name (title="" and a
     * Bootstrap data-original-title only): each has a translated aria-label that follows a language change */
    {
        const unnamed = ['href="#main-panel" class="active ogicon-home"', 'href="#og-settings" class="ogicon-cog"', 'href="#legend" class="fa fa-puzzle-piece fa-lg"', 'href="#theme" class="ogicon-droplet"',
            'href="#hotkeys" class="hotkeys-link ogicon-keyboard"', 'href="#profile" class="ogicon-user"', 'quick quick-menu ogicon-menu', 'quick quick-bots ogicon-trophy', 'quick quick-br ogicon-target',
            'quick quick-replay ogicon-file-play', 'quick quick-skins ogicon-images', 'quick quick-purchase ogicon-cart', 'id="themesBtn"', 'id="ModInfoQuick"', 'id="PrivacyLink"']
            .filter((m) => { const i = mb.indexOf(m), e = i < 0 ? -1 : mb.indexOf('</a>', i); return i < 0 || e < 0 || mb.slice(i, e).indexOf("_lmG1a('aria-label', '") < 0; });
        check('#233 DLM-15 the icon-only menu tabs, quick buttons and side links carry a translated aria-label', unnamed.length === 0, unnamed.join(', '));
        /* the Switchery switches (role switch, Tab stops) had no name and no state: every maker names each by its label and
         * keeps aria-checked with its box (one capture listener: a value set from code sends a non-bubbling change) */
        const ub = rd('LMexpress/engine/core/app/app-ui-bindings.ts'), mp = rd('LMexpress/engine/core/app/app-menu-panels.ts'), su = rd('LMexpress/modules/settings/settings-ui.ts');
        const a11y = (/_lmSwitchA11y\(el\) \{([\s\S]*?)\n {8}\},/.exec(ub) || ['', ''])[1];
        check('#233 DLM-15 every Switchery switch is focusable, a named switch (aria-labelledby its label) with aria-checked kept by one capture change listener',
            /setAttribute\('role', 'switch'\)/.test(a11y) && /setAttribute\('aria-checked'/.test(a11y) && /setAttribute\('aria-labelledby', lab\.id\)/.test(a11y) && /setAttribute\('tabindex', '0'\)/.test(a11y) &&
            /new Switchery\(el, \{[^}]*\}\);\s*app\._lmSwitchA11y\(el\);/.test(ub) && /new Switchery\(el, \{[^}]*\}\);\s*swApp\._lmSwitchA11y\(el\);/.test(mp) &&
            (su.match(/_lmSwitchA11y\(elemLegendSwitch2?\)/g) || []).length === 2 &&
            /document\.addEventListener\('change', function \(ev\) \{[\s\S]{0,400}?setAttribute\('aria-checked', String\(!!box!\.checked\)\);\s*\}, true\);/.test(ub), '');
    }
    check('#217 a language change during a query refilters the Settings search (LMi18n.onChange re-runs the filter while a query is typed)',
        /LMi18n\.onChange\(function \(\) \{\s*if \(!norm\(inp\.val\(\)\)\.trim\(\)\) return;\s*clearTimeout\(timer\); timer = setTimeout\(apply, 120\);/.test(mb), '');
    /* review 7644314661 MOD-R01: the presets' setter (setOpt, the one the presets and Undo use) skipped the setter
     * when the value in effect already was the asked one, so under a session override (Cinematic's FPS limit,
     * autoplay) a preset or Undo left the player's own value; the real setOpt of app-menu-build.js */
    {
        const amb = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-menu-build.js'), 'utf8');
        const s0 = amb.indexOf('var setOpt = function');
        let depth = 0, e0 = -1;
        for (let i = amb.indexOf('{', s0); i < amb.length; i++) {
            if (amb[i] === '{') depth++;
            else if (amb[i] === '}' && --depth === 0) { e0 = i + 1; break; }
        }
        const calls: Array<[string, unknown]> = [];
        (ctx as unknown as Record<string, unknown>)['_t206app'] = { setSettings(k: string, v: unknown) { calls.push([k, v]); run('lmSettingsHeldChoice(' + J(k) + ', ' + J(v) + ')'); } };
        const setOpt = run('(function (application) { ' + amb.slice(s0, e0) + '; return setOpt; })(_t206app)') as (k: string, v: unknown) => void;
        const dms = (ctx as unknown as { defaultmapsettings: Record<string, unknown> }).defaultmapsettings;
        const was = dms['showGrid'];
        dms['showGrid'] = !D.showGrid;
        run("lmSettingsOverride('autoplay', { showGrid: " + J(D.showGrid) + " })");
        const liveIsDefault = dms['showGrid'] === D.showGrid && (run('lmSettingsUserView()') as Record<string, unknown>)['showGrid'] === !D.showGrid;
        setOpt('showGrid', D.showGrid);
        const called = calls.length === 1 && calls[0]![0] === 'showGrid';
        const userReset = (run('lmSettingsUserView()') as Record<string, unknown>)['showGrid'] === D.showGrid;
        run("lmSettingsClearOverrides('autoplay')");
        const afterClear = dms['showGrid'] === D.showGrid;
        calls.length = 0;
        setOpt('showGrid', D.showGrid);
        const noRepeat = calls.length === 0;
        dms['showGrid'] = was;
        delete (ctx as unknown as Record<string, unknown>)['_t206app'];
        check('#206 MOD-R01 preset setter under a session override: the setter runs when the player\'s value differs although the value in effect is the default; the player\'s value becomes the default and stays after the override ends; nothing when both are the default',
            liveIsDefault && called && userReset && afterClear && noRepeat, J({ liveIsDefault, called, userReset, afterClear, noRepeat, calls }));
    }
}

/* #203 Settings > HUD Show Shortcuts and Show Everything (the Tools tab buttons before): both on by default; a save
 * without the setting and a stored old button value (SHOSHOBtn "true" / "false") gets the row shown once, on load
 * and on import (owner decision 2026-12-12: the old loader's double click left "false" for players who never chose
 * it); no stored value keeps the default; a save that has the setting keeps it, so a later switch-off stays */
if (groups.on()) {
    const F = (ctx as unknown as { lmFoldShortcutsRow(s: unknown, legacy: unknown): boolean }).lmFoldShortcutsRow;
    const fold = (s: Record<string, unknown>, legacy: unknown) => ({ changed: F(s, legacy), v: s['showShortcuts'] });
    const cases = {
        defaults: D['showShortcuts'] === true && D['showEverything'] === true,
        none: J(fold({}, null)) === J({ changed: false, v: undefined }),
        junk: J(fold({}, 'yes')) === J({ changed: false, v: undefined }),
        off: J(fold({}, 'false')) === J({ changed: true, v: true }),
        on: J(fold({}, 'true')) === J({ changed: true, v: true }),
        kept: J(fold({ showShortcuts: true }, 'false')) === J({ changed: false, v: true }),
        keptOff: J(fold({ showShortcuts: false }, 'false')) === J({ changed: false, v: false }) && J(fold({ showShortcuts: false }, 'true')) === J({ changed: false, v: false }),
        notObject: F(null, 'false') === false
    };
    const st = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-settings-storage.ts'), 'utf8');
    const am = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-menu.ts'), 'utf8');
    const mb = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-menu-build.ts'), 'utf8');
    const ds = fs.readFileSync(path.join(root, 'LMexpress/modules/boot/dom-setup.ts'), 'utf8');
    const eb = fs.readFileSync(path.join(root, 'LMexpress/modules/boot/event-bindings.ts'), 'utf8');
    const wiring = {
        load: /lmFoldShortcutsRow\(settings, _lmOldRow\)/.test(st) && /getItem\('SHOSHOBtn'\)/.test(st),
        importFold: /lmFoldShortcutsRow\(_impS, /.test(am),
        setters: /case 'showShortcuts':\s*this\.setShortcutsRow\(\);/.test(am) && /case 'showEverything':\s*this\.setShowEverything\(\);/.test(am),
        hudGroup: /addOptions\(\["showShortcuts", "showEverything", [^\]]*\]\.filter\(function \(k\) \{ return k !== "showShortcuts" \|\| window\.isMobile !== true; \}\), "hudGroup"\)/.test(mb),
        /* phones never show the row, its switch or its reminder (owner decision 2026-12-12) */
        phoneRow: /if \(on && window\.isMobile !== true\) \{\s*\$\('#shortcuts-hud'\)\.show\(\)/.test(fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-visibility.ts'), 'utf8')),
        phoneToast: /rowOff && window\.isMobile !== true && window\.toastr/.test(fs.readFileSync(path.join(root, 'LMexpress/modules/boot/boot-state.ts'), 'utf8')),
        toolsGone: !/id="SHOSHOBtn"|id="HideAllBthn"/.test(ds) && !/\$\('#(SHOSHOBtn|HideAllBthn)'\)/.test(eb)
    };
    check('#203 Show Shortcuts / Show Everything: on by default, an old button value ("false" too) shows the row once (load and import), a saved switch-off stays, no value keeps the default, Settings > HUD rows, Tools buttons gone, phones never show the row, its switch or its reminder',
        Object.values(cases).every(Boolean) && Object.values(wiring).every(Boolean), J(Object.assign({}, cases, wiring)));
}

/* #203 acceptance 1 in node (the headless browser profile kept no storage between two runs): the four Show Shortcuts /
 * Show Everything combinations through the real saveSettings and loadSettings (a reload starts from the defaults), the
 * real exportSettings and importSettings (app-menu.js; only its live apply and notices are left out), and an older
 * partial export: no switches and the old button value (legendSettings SHOSHOBtn) shows the row once and leaves Show
 * Everything as the export or the default has it; a switch the export or the save has is never overruled by it */
if (groups.on()) {
    const g = ctx as unknown as Record<string, unknown>;
    const ls = ctx.localStorage;
    const io = vm.runInContext('({\n' + mainAst.symbol('exportSettings') + ',\n' + mainAst.symbol('importSettings') + '\n})', ctx) as {
        exportSettings(): void; importSettings(): void; _lmImportLive(): string[]; _lmImportDone(): void; _lmRenderBackendNotice(): void; _lmSettingsSaveT: number | null;
    };
    io._lmImportLive = () => []; io._lmImportDone = () => { }; io._lmRenderBackendNotice = () => { }; io._lmSettingsSaveT = null;
    const vals: Record<string, string> = {}, errs: string[] = [];
    const names = ['$', 'Settings', 'chatCommand', 'hotkeys', 'hotkeysCommand', 'toastr', '_lmG1tag', '_lmG1e', 'LM', 'LMThemeWorkshop', 'legendmod6'];
    const had = names.filter((n) => Object.prototype.hasOwnProperty.call(g, n)), was: Record<string, unknown> = {};
    had.forEach((n) => { was[n] = g[n]; });
    g['$'] = (sel: unknown) => ({
        blur() { },
        val(v?: string) { if (v === undefined) return vals[String(sel)] || ''; vals[String(sel)] = v; return undefined; },
        prop: () => sel === '#export-ogarioSettings' || sel === '#import-ogarioSettings'
    });
    if (!had.includes('Settings')) g['Settings'] = { _lmThemeReadBlocked: false };
    ['chatCommand', 'hotkeys', 'hotkeysCommand'].forEach((n) => { if (!had.includes(n)) g[n] = {}; });
    g['toastr'] = { error(m: string) { errs.push(m); }, warning(m: string) { errs.push(m); }, info() { } };
    g['_lmG1tag'] = (_t: string, k: string) => k; g['_lmG1e'] = (v: unknown) => String(v);
    g['LM'] = undefined; g['LMThemeWorkshop'] = undefined; g['legendmod6'] = undefined;
    const keepS = { sc: S['showShortcuts'], se: S['showEverything'] }, keepRaw = ls.getItem('ogarioSettings'), keepOld = ls.getItem('SHOSHOBtn');
    /* a new page: the shipped values, then the real load */
    const reload = () => { S['showShortcuts'] = D['showShortcuts']; S['showEverything'] = D['showEverything']; app.loadSettings(); return [S['showShortcuts'], S['showEverything']]; };
    const doImport = (text: string) => { vals['#import-settings'] = text; io.importSettings(); return reload(); };
    const combos: Array<[boolean, boolean]> = [[true, true], [true, false], [false, true], [false, false]];
    const res: Record<string, unknown> = {};
    let ok = true;
    for (const [sc, se] of combos) {
        /* an old button value that says the opposite stays in storage (the old key is kept): it never overrules a saved switch */
        ls.setItem('SHOSHOBtn', sc ? 'false' : 'true');
        S['showShortcuts'] = sc; S['showEverything'] = se;
        app.saveSettings(S, 'ogarioSettings');
        const afterReload = reload();
        io.exportSettings();
        const text = vals['#export-settings'] || '';
        const exp = ((JSON.parse(text || '{}') as { ogarioSettings?: Record<string, unknown> }).ogarioSettings) || {};
        /* the other values are saved before the import */
        S['showShortcuts'] = !sc; S['showEverything'] = !se;
        app.saveSettings(S, 'ogarioSettings');
        const afterImport = doImport(text);
        const r = { afterReload, exported: [exp['showShortcuts'], exp['showEverything']], afterImport };
        res[String(sc) + '/' + String(se)] = r;
        ok = ok && J(afterReload) === J([sc, se]) && J(r.exported) === J([sc, se]) && J(afterImport) === J([sc, se]);
    }
    /* an older partial export: its settings have neither switch and its Legend Mod part has the old button value */
    const older = (s: Record<string, unknown>, old: string) => doImport(J({ ogarioSettings: s, legendSettings: { SHOSHOBtn: old } }));
    S['showShortcuts'] = false; S['showEverything'] = false; app.saveSettings(S, 'ogarioSettings');
    const partial = {
        /* "false" too: the old loader left it for players who never chose (owner decision 2026-12-12) */
        oldFalse: older({ showMass: true }, 'false'),
        oldTrue: older({ showMass: true }, 'true'),
        /* Show Everything of the export stays, the old row value folds into Show Shortcuts only */
        everythingOff: older({ showMass: true, showEverything: false }, 'false'),
        /* an explicit switch in the export wins over the old button value */
        explicitOff: older({ showMass: true, showShortcuts: false }, 'true'),
        explicitOn: older({ showMass: true, showShortcuts: true, showEverything: false }, 'false')
    };
    const partialOk = J(partial.oldFalse) === J([true, true]) && J(partial.oldTrue) === J([true, true]) && J(partial.everythingOff) === J([true, false]) &&
        J(partial.explicitOff) === J([false, true]) && J(partial.explicitOn) === J([true, false]);
    /* a modern save with Show Shortcuts off and a Legend Mod part that wrote the old key "true" (an import of that part only) */
    S['showShortcuts'] = false; S['showEverything'] = true; app.saveSettings(S, 'ogarioSettings');
    ls.setItem('SHOSHOBtn', 'true');
    const legendOnly = reload();
    const legendOnlyOk = J(legendOnly) === J([false, true]);
    /* back as before */
    had.forEach((n) => { g[n] = was[n]; });
    names.filter((n) => !had.includes(n)).forEach((n) => { delete g[n]; });
    if (keepRaw === null) ls.removeItem('ogarioSettings'); else ls.setItem('ogarioSettings', keepRaw);
    if (keepOld === null) ls.removeItem('SHOSHOBtn'); else ls.setItem('SHOSHOBtn', keepOld);
    app.loadSettings();
    S['showShortcuts'] = keepS.sc; S['showEverything'] = keepS.se;
    check('#203 acceptance 1: the four Show Shortcuts / Show Everything combinations survive a reload (real saveSettings, loadSettings) and the export / import round trip (real exportSettings, importSettings) with an opposite old button value stored; an older partial export (no switches, legendSettings SHOSHOBtn) shows the row once and keeps Show Everything, an explicit switch wins; a modern save keeps its switch over the old key',
        ok && partialOk && legendOnlyOk && errs.length === 0, J({ res, partial, legendOnly, errs }));
}

/* Backspace opens the server search as a key of the Hotkeys window (hk-serverSearch, default BACKSPACE):
 * the real command runs the search button, getPressedKey names the key, a saved hotkey map without the
 * command gets its default, and event-bindings.js has no listener of its own any more */
if (groups.on()) {
    const clicks: string[] = [];
    const hcCtx = vm.createContext({ window: {}, chatCommand: {}, textLanguage: {}, keyBlind: {}, hotkeys: {}, hotkeysCommand: {}, application: null, lmT: (k: string) => k,
        $: (sel: string) => ({ click() { clicks.push(sel); } }) });
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/engine/hotkeysCommand.js'), 'utf8'), hcCtx);
    const cmd = vm.runInContext('hotkeysCommand["hk-serverSearch"]', hcCtx) as { label: string; defaultKey: string; keyDown(): void; type: string } | undefined;
    if (cmd) cmd.keyDown();
    const command = !!cmd && cmd.defaultKey === 'BACKSPACE' && cmd.type === 'normal' && cmd.label === 'settings.hk-serverSearch' && J(clicks) === J(['#searchShortcut']);
    const hsAst2 = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/input/hotkeys-setup.js'), 'utf8'), 'hotkeys-setup.js');
    const hsCtx = vm.createContext({ hotkeys: { W: 'hk-feed' } as Record<string, string>, hotkeysCommand: vm.runInContext('hotkeysCommand', hcCtx), window: { localStorage: { setItem() { } } } });
    const hs2 = vm.runInContext('({\n' + hsAst2.members('getPressedKey') + ',\n' + hsAst2.members('addMissingDefaultHotkeys') + ', _lmHotkeysReadBlocked: false })', hsCtx) as {
        getPressedKey(e: Record<string, unknown>): string; addMissingDefaultHotkeys(known: unknown): void;
    };
    const keyName = hs2.getPressedKey({ keyCode: 8, key: 'Backspace', code: 'Backspace' });
    /* a map saved before the command existed (its known list lacks it): it gets Backspace; one that knew it and left it unbound keeps it unbound */
    const knownBefore = (Object.keys(vm.runInContext('hotkeysCommand', hcCtx) as object)).filter((k) => k !== 'hk-serverSearch');
    hs2.addMissingDefaultHotkeys(knownBefore);
    const added = (vm.runInContext('hotkeys', hsCtx) as Record<string, string>)['BACKSPACE'] === 'hk-serverSearch';
    vm.runInContext('hotkeys = { W: "hk-feed" }', hsCtx);
    hs2.addMissingDefaultHotkeys(knownBefore.concat(['hk-serverSearch']));
    const keptUnbound = !('BACKSPACE' in (vm.runInContext('hotkeys', hsCtx) as Record<string, string>));
    const eb = fs.readFileSync(path.join(root, 'LMexpress/modules/boot/event-bindings.ts'), 'utf8');
    const noListener = !/which === 8|keyCode === 8/.test(eb) && (eb.match(/\$\('#searchShortcut'\)\.click\(\)/g) || []).length === 0;
    check('Server search hotkey: hk-serverSearch (default BACKSPACE) clicks the search button, Backspace is named BACKSPACE, an older saved map gets the default, an unbound one stays unbound, no own Backspace listener in event-bindings',
        command && keyName === 'BACKSPACE' && added && keptUnbound && noListener, J({ command, clicks, keyName, added, keptUnbound, noListener }));
}

/* #212: a read that failed (the storage threw) never lets a later save replace the data that was not
 * read. The real load / save code of each owner (Practice configuration and bests, the gamepad button
 * map, the Theme Workshop collection, the touch control preferences and layouts) runs over one storage:
 * an older version's save, a load that fails, a save (refused: the old data stays), a load, a save, a
 * reload (the data survives); with nothing stored, the save after a failed read is written. */
if (groups.on()) {
    const mem: Record<string, string> = {};
    /* blocked: every call throws; readBlocked: only the reads (a transient refusal) */
    let blocked = false, readBlocked = false;
    const ls = {
        getItem(k: string): string | null { if (blocked || readBlocked) throw new Error('SecurityError'); return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
        setItem(k: string, v: string): void { if (blocked) throw new Error('SecurityError'); mem[k] = String(v); },
        removeItem(k: string): void { if (blocked) throw new Error('SecurityError'); delete mem[k]; }
    };
    const uctx: Record<string, unknown> = { localStorage: ls, Intl, Reflect, Object, JSON, Math, Number, String, TypeError };
    uctx['window'] = uctx;
    vm.createContext(uctx);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/utils/_namespace.js'), 'utf8'), uctx, { filename: '_namespace.js' });
    const U = uctx['lmUtil'] as { lsRead(k: string): { ok: boolean; value: string | null }; lsWritable(k: string): boolean };
    blocked = true;
    const blockedRead = J(U.lsRead('x')) === J({ ok: false, value: null }) && U.lsWritable('x') === false;
    blocked = false;
    const helperOk = blockedRead && J(U.lsRead('x')) === J({ ok: true, value: null }) && U.lsWritable('x') === true;
    const syms = (f: string) => sourceAst.symbols(fs.readFileSync(path.join(root, f), 'utf8'), path.basename(f));
    /* one owner: its code with stubs, the stored key, an old value, its load and save, and its runtime value */
    const survive = (key: string, oldText: string, run: (tag: string) => { load(): void; save(): unknown; value(): unknown; set(v: unknown): void }): Record<string, boolean> => {
        Object.keys(mem).forEach((k) => delete mem[k]);
        mem[key] = oldText;
        const o = run('a');
        blocked = true; o.load(); blocked = false;
        o.set('session change');
        o.save();
        const kept = mem[key] === oldText;
        const o2 = run('b');
        o2.load();
        const old = JSON.parse(oldText) as unknown;
        const loaded = J(o2.value()) === J(old && !Array.isArray(old) && (old as { map?: unknown }).map ? (old as { map: unknown }).map : old);
        o2.save();
        const o3 = run('c');
        o3.load();
        const reloaded = J(o3.value()) === J(o2.value()) && J(JSON.parse(mem[key])) === J(JSON.parse(oldText));
        delete mem[key];
        const o4 = run('d');
        blocked = true; o4.load(); blocked = false;
        o4.set('fresh');
        o4.save();
        const freshWritten = typeof mem[key] === 'string';
        return { kept, loaded, reloaded, freshWritten };
    };
    const results: Record<string, Record<string, boolean>> = {};
    /* Practice: loadCfg / saveCfg and loadStore / saveStore */
    {
        const pr = syms('LMexpress/modules/practice.js');
        const code = pr.symbol('KEY_CFG') + '\nvar cfgUnread = false, storeUnread = false;\n' + pr.through('loadCfg', 'saveStore');
        const mk = () => {
            const c: Record<string, unknown> = { window: uctx, localStorage: ls, JSON, Object,
                S: { sanitizeConfig: (v: unknown) => (v && typeof v === 'object' ? v : { bots: 3 }), validateStore: (v: unknown) => (v && typeof v === 'object' ? v : { bests: [] }), emptyStore: () => ({ bests: [] }) } };
            vm.createContext(c);
            vm.runInContext(code + '\nvar __cfg = null;', c);
            return c as Record<string, unknown> & { loadCfg(): unknown; saveCfg(v: unknown): void; loadStore(): unknown; saveStore(v: unknown): void; __cfg: unknown };
        };
        results['practiceCfg'] = survive('lmPracticeCfg', J({ bots: 7, speed: 0 }), () => {
            const c = mk();
            return { load() { c.__cfg = c.loadCfg(); }, save() { c.saveCfg(c.__cfg); }, value() { return c.__cfg; }, set(v) { c.__cfg = { bots: v }; } };
        });
        results['practiceStore'] = survive('lmPracticeStore', J({ bests: [{ score: 12 }] }), () => {
            const c = mk();
            let cur: unknown = null;
            return { load() { cur = c.loadStore(); }, save() { c.saveStore(cur); }, value() { return cur; }, set(v) { cur = { bests: [v] }; } };
        });
    }
    /* the gamepad button map: load / save */
    {
        const gp = syms('LMexpress/engine/gamepad.js');
        const code = gp.symbol('STORE_KEY') + '\nvar mapUnread = false;\n' + gp.through('load', 'save');
        results['gamepad'] = survive('lmGamepad', J({ v: 1, map: { 0: 'hk-split', 3: '' } }), () => {
            const c: Record<string, unknown> = { window: uctx, JSON, Object, map: null,
                cleanConfig: (v: unknown) => ({ v: 1, map: v && typeof v === 'object' && (v as { map?: unknown }).map ? (v as { map: unknown }).map : { 0: 'default' } }),
                storage: () => ls };
            vm.createContext(c);
            vm.runInContext(code, c);
            const g = c as Record<string, unknown> & { load(): void; save(): boolean };
            return { load: g.load, save: g.save, value() { return c['map']; }, set(v) { c['map'] = { 1: v }; } };
        });
    }
    /* the Theme Workshop collection: loadStore / saveStore ('' saved, else the reason) */
    {
        const tw = syms('LMexpress/modules/themeworkshop.js');
        const code = 'var KEY_STORE = \'lmThemeWorkshop\';\nvar storeUnread = false;\n' + tw.through('/loadStore', 'saveStore');
        const reasons: string[] = [];
        results['themeWorkshop'] = survive('lmThemeWorkshop', J({ v: 1, themes: [{ id: 't1', name: 'Mine' }] }), () => {
            const c: Record<string, unknown> = { W: uctx, JSON, MAX_STORE_CHARS: 1e6,
                cleanStore: (v: unknown) => (v && typeof v === 'object' ? v : { v: 1, themes: [] }), fitStore: () => true,
                writeText: (k: string, t: string) => { try { ls.setItem(k, t); return true; } catch (e) { return false; } } };
            vm.createContext(c);
            vm.runInContext(code, c);
            const t = c as Record<string, unknown> & { loadStore(): unknown; saveStore(v: unknown): string };
            let cur: unknown = null;
            return { load() { cur = t.loadStore(); }, save() { reasons.push(t.saveStore(cur)); }, value() { return cur; }, set(v) { cur = { v: 1, themes: [{ id: 't2', name: v }] }; } };
        });
        results['themeWorkshop']['reason'] = J(reasons) === J(['storageUnread', '', '']);
    }
    /* the touch controls: lm-mobile-prefs (readPrefs / savePrefs) and lm-mobile-layouts (editor load / save) */
    {
        const mob = syms('LMmobile/LMmobile.js');
        const code = 'var prefsUnread = false;\n' + mob.through('readPrefs', 'savePrefs');
        /* #198 review UI198-R17: a save that was not stored is told (once until a save works again) */
        const mobToasts: string[] = [];
        results['mobilePrefs'] = survive('lm-mobile-prefs', J({ jsSensitivity: 450, targetMode: true, quickCmds: false }), () => {
            const prefs: Record<string, unknown> = { jsSensitivity: 300, targetMode: false, quickCmds: false };
            const c: Record<string, unknown> = { window: uctx, localStorage: ls, JSON, Object, Math, Number, isFinite, prefs,
                PREF_KEY: 'lm-mobile-prefs', PREF_DEFAULTS: JSON.parse(J(prefs)), browserFeedback: false, feedbackOptions: [],
                shareToast: (kind: string, key: string) => { mobToasts.push(kind + ':' + key); } };
            vm.createContext(c);

            vm.runInContext(code, c);
            const m = c as Record<string, unknown> & { readPrefs(): void; savePrefs(): void };
            return { load: m.readPrefs, save: m.savePrefs, value() { return prefs; }, set(v) { prefs['jsSensitivity'] = v === 'fresh' ? 200 : 500; } };
        });
        const ed = syms('LMmobile/LMmobile-editor.js');
        const edCode = 'var storeUnread = false;\n' + ed.through('load', 'save');
        const toasts: string[] = [];
        results['mobileLayouts'] = survive('lm-mobile-layouts', J({ v: 1, portrait: { split: [10, 20] } }), () => {
            const c: Record<string, unknown> = { W: uctx, JSON, KEY: 'lm-mobile-layouts',
                cleanStore: (raw: unknown) => (typeof raw === 'string' ? JSON.parse(raw) : { v: 1 }), toast: (_k: string, t: string) => { toasts.push(t); }, T: (k: string) => k };
            vm.createContext(c);
            vm.runInContext(edCode, c);
            const e = c as Record<string, unknown> & { load(): unknown; save(): boolean; store: unknown };
            return { load() { c['store'] = e.load(); }, save: e.save, value() { return c['store']; }, set(v) { c['store'] = { v: 1, landscape: { split: [v] } }; } };
        });
        results['mobileLayouts']['toast'] = toasts.length === 1 && toasts[0] === 'misc.editor.saveFailed';
        results['mobilePrefs']['toast'] = J(mobToasts) === J(['warning:modules.smalltools.storageFull']);
    }
    /* the Director: its read / write of lm-director, lm-director-bookmarks and lm-director-watch */
    {
        const dr = syms('LMexpress/modules/director.js');
        const code = 'var unread = {};\n' + dr.symbol('/read') + '\n' + dr.symbol('/write');
        results['director'] = survive('lm-director-bookmarks', J([{ name: 'Mid', x: 10, y: 20 }]), () => {
            const c: Record<string, unknown> = { W: uctx, JSON };
            vm.createContext(c);
            vm.runInContext(code, c);
            const d = c as Record<string, unknown> & { read(k: string): string | null; write(k: string, v: unknown): boolean };
            let cur: unknown = null;
            return { load() { const r = d.read('lm-director-bookmarks'); cur = r ? JSON.parse(r) : []; }, save() { d.write('lm-director-bookmarks', cur); }, value() { return cur; }, set(v) { cur = [{ name: v }]; } };
        });
    }
    /* analytics: the games list (loadGames, then lsSetList of the stored games and the new ones) and the
     * objectives (loadGoals / saveGoals) */
    {
        const an = syms('LMexpress/modules/analytics.js');
        const code = 'var unread = {}, unsavedGames = [];\n' + an.symbol('/readOwn') + '\n' + an.symbol('/writable') + '\n' + an.symbol('/lsSetList') + '\n' + an.symbol('/keepBroken') + '\n' +
            an.symbol('/loadGames') + '\n' + an.symbol('/loadGoals') + '\n' + an.symbol('/saveGoals');
        const mk = () => {
            const c: Record<string, unknown> = { U: uctx['lmUtil'], JSON, Array, Object, SCHEMA: 1, MAX_GAMES: 500, MAX_CUSTOM: 10, KEY_GAMES: 'lmAnalyticsGames', KEY_GOALS: 'lmAnalyticsGoals',
                flushPending() { }, sanitizeGoal: (g: unknown) => g, sanitizeGame: (g: unknown) => g,
                parseStore: (raw: string | null, f: string) => { try { const o = JSON.parse(raw || 'null') as Record<string, unknown> | null; return o && Array.isArray(o[f]) ? o[f] : []; } catch (e) { return []; } } };
            vm.createContext(c);
            vm.runInContext(code, c);
            return c as Record<string, unknown> & { loadGames(): unknown[]; lsSetList(k: string, f: string, l: unknown[]): boolean; loadGoals(): Record<string, unknown>; saveGoals(s: unknown): void };
        };
        results['analyticsGames'] = survive('lmAnalyticsGames', J({ v: 1, games: [{ m: 1200 }] }), () => {
            const c = mk();
            let cur: unknown[] = [];
            return { load() { cur = c.loadGames(); }, save() { c.lsSetList('lmAnalyticsGames', 'games', cur); }, value() { return { v: 1, games: cur }; }, set(v) { cur = cur.concat([{ m: v }]); } };
        });
        results['analyticsGoals'] = survive('lmAnalyticsGoals', J({ v: 1, day: '2026-12-01', daily: [], custom: [{ type: 'mass', target: 5000 }], done: {} }), () => {
            const c = mk();
            let cur: Record<string, unknown> = {};
            return { load() { cur = c.loadGoals(); }, save() { c.saveGoals(cur); }, value() { return cur; }, set(v) { cur = Object.assign({}, cur, { custom: [{ type: 'games', target: v }] }); } };
        });
    }
    /* the small tools: the screenshot options (saveShotOpts reads the key again and changes its shot
     * field: that second read does not clear the mark, the options shown were the defaults) */
    {
        const st = syms('LMexpress/modules/smalltools.js');
        const code = 'var unread = {};\nvar SHOT_KEY = \'lmSmallTools\';\n' + st.symbol('/lsGet') + '\n' + st.symbol('/lsSet') + '\n' + st.symbol('/saveShotOpts');
        results['smallTools'] = survive('lmSmallTools', J({ shot: { fmt: 'png', hud: false } }), () => {
            const c: Record<string, unknown> = { W: uctx, JSON, cleanShotOpts: (o: unknown) => o, isObj: (o: unknown) => !!o && typeof o === 'object' && !Array.isArray(o) };
            vm.createContext(c);
            vm.runInContext(code, c);
            const t = c as Record<string, unknown> & { lsGet(k: string): unknown; saveShotOpts(o: unknown): void };
            let cur: unknown = null;
            return { load() { cur = t.lsGet('lmSmallTools'); }, save() { t.saveShotOpts((cur as { shot?: unknown } | null)?.shot); }, value() { return cur; }, set(v) { cur = { shot: { fmt: v } }; } };
        });
    }
    /* reads and writes in one call (history-badges.js): a refused read leaves the stored value alone */
    {
        const hb = syms('LMexpress/engine/core/stats/history-badges.js');
        const c: Record<string, unknown> = { window: uctx, localStorage: ls, sessionStorage: ls, JSON, Math, Array, Object, String, document: undefined, lmT: (k: string) => k };
        vm.createContext(c);
        vm.runInContext(['_lmHbKeepBroken', '_lmPersonalBests', '_lmMatchHistory', '_lmSessionStats'].map((n) => hb.symbol(n)).join('\n'), c);
        const h = c as Record<string, unknown> & { _lmPersonalBests(u?: unknown): unknown; _lmMatchHistory(a?: unknown): unknown; _lmSessionStats(u?: unknown): string };
        const one = (key: string, oldText: string, run: () => void): Record<string, boolean> => {
            Object.keys(mem).forEach((k) => delete mem[k]);
            mem[key] = oldText;
            readBlocked = true; run(); readBlocked = false;
            const kept = mem[key] === oldText;
            run();
            const updated = mem[key] !== oldText;
            delete mem[key];
            readBlocked = true; run(); readBlocked = false;
            return { kept, updated, freshKept: mem[key] === undefined };
        };
        results['personalBests'] = one('lmPersonalBests', J({ m: 90000, t: 600000, g: 40 }), () => { h._lmPersonalBests({ best: 500, ms: 1000 }); });
        results['matchHistory'] = one('lmMatchHistory', J([{ m: 1 }, { m: 2 }]), () => { h._lmMatchHistory({ m: 3 }); });
        results['sessionStats'] = one('lmSessionStats', J({ g: 4, b: 900, t: 60000 }), () => { h._lmSessionStats({ best: 10, ms: 1000 }); });
    }
    /* the notification list (notifications.js saveNow merges the stored list with this tab's new items):
     * after a refused load the stored items stay and the new one is added; a store that refuses the read
     * at save time is not written */
    {
        const mkN = () => {
            const c: Record<string, unknown> = { console, defaultmapsettings: { notificationCentre: false }, lmUtil: { pad2: (n: number) => String(n).padStart(2, '0') },
                localStorage: ls, setTimeout: () => 1, clearTimeout() { }, setInterval: () => 1, clearInterval() { } };
            c['window'] = c;
            vm.createContext(c);
            vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/notifications.js'), 'utf8'), c);
            return c['LMNotifications'] as { record(t: string, m: string): void; items(): Array<{ text: string }>; _core: { saveNow(): void } };
        };
        Object.keys(mem).forEach((k) => delete mem[k]);
        const seed = mkN(); seed.record('info', 'old one'); seed._core.saveNow();
        const oldText = mem['lmNotifications'];
        const n1 = mkN();
        readBlocked = true; n1.items(); n1.record('info', 'new one'); n1._core.saveNow();
        const refusedKept = mem['lmNotifications'] === oldText;
        readBlocked = false; n1._core.saveNow();
        const merged = mkN().items().map((x) => x.text).join() === 'old one,new one';
        results['notifications'] = { refusedKept, merged };
    }
    /* the blur-written fields: HUD pictures and titles (hud-bg.js), chat media slots (chat-media.js), and
     * notes (dom-setup.js); boot/init.js and dom-setup.js mark a field whose read was refused */
    {
        const attrs: Record<string, Record<string, string>> = {}, vals: Record<string, string> = {};
        const jq = (sel: string) => {
            const id = sel.replace(/^#/, ''), a = attrs[id] || (attrs[id] = {});
            return { length: 1, val: () => vals[id] || '', attr: (n: string) => a[n], removeAttr: (n: string) => { delete a[n]; }, text() { }, css() { return this; } };
        };
        const c: Record<string, unknown> = { console, JSON, String, Object, RegExp, document: { getElementById: () => null }, lmUtil: uctx['lmUtil'], toastr: null, lmT: (k: string) => k };
        c['window'] = c; c['$'] = c['jQuery'] = jq;
        c['lmWinGet'] = (k: string) => c['_w_' + k]; c['lmWinSet'] = (k: string, v: unknown) => { c['_w_' + k] = v; };
        vm.createContext(c);
        vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/theme/hud-bg.js'), 'utf8'), c);
        vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/chat/chat-media.js'), 'utf8'), c);
        const field = (id: string, key: string, setter: string, typed: string): Record<string, boolean> => {
            Object.keys(mem).forEach((k) => delete mem[k]);
            mem[key] = 'stored value';
            attrs[id] = { 'data-lm-unread': '1' }; vals[id] = typed;
            (c[('_w_' + setter)] as () => void)();
            const kept = mem[key] === 'stored value' && attrs[id]['data-lm-unread'] === '1';
            delete mem[key];
            (c[('_w_' + setter)] as () => void)();
            const freshWritten = mem[key] === typed && !attrs[id]['data-lm-unread'];
            return { kept, freshWritten };
        };
        results['hudPicture'] = field('minimapPicture', 'minimapbckimg', 'setminbgname', '');
        results['hudTitle'] = field('leadbtext', 'leadbtext', 'setleadbtext', '');
        /* a title the storage refuses: the player is told (a reload showed the old title, with no word) */
        {
            const warned: string[] = [];
            c['toastr'] = { warning: (m: string) => { warned.push(m); } };
            Object.keys(mem).forEach((k) => delete mem[k]);
            attrs['leadbtext'] = {}; vals['leadbtext'] = 'New title';
            blocked = true; (c['_w_setleadbtext'] as () => void)(); blocked = false;
            const refusedTold = warned.length === 1 && warned[0] === 'modules.smalltools.storageFull' && mem['leadbtext'] === undefined;
            warned.length = 0;
            (c['_w_setleadbtext'] as () => void)();
            const savedQuiet = warned.length === 0 && mem['leadbtext'] === 'New title';
            c['toastr'] = null;
            results['hudTitleRefused'] = { refusedTold, savedQuiet };
        }
        /* #264 DCE-10b: a title field cleared shows the heading's own text, as the reload (init.js runs no setter for
         * an empty field) and a theme without a title (hudApply) do; it showed an empty heading until the reload */
        {
            let heading = 'Leaderboard';
            const hAttr: Record<string, string> = {};
            const jqT = (sel: string) => sel === '#leaderboard-hud > h5'
                ? { length: 1, attr: (n: string, v?: string) => (v === undefined ? hAttr[n] : (hAttr[n] = v)), text: (v?: string) => (v === undefined ? heading : (heading = v)) }
                : jq(sel);
            const c2: Record<string, unknown> = { console, JSON, String, Object, RegExp, document: { getElementById: () => null }, lmUtil: uctx['lmUtil'], toastr: null, lmT: (k: string) => k };
            c2['window'] = c2; c2['$'] = c2['jQuery'] = jqT;
            c2['lmWinGet'] = (k: string) => c2['_w_' + k]; c2['lmWinSet'] = (k: string, v: unknown) => { c2['_w_' + k] = v; };
            vm.createContext(c2);
            vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/theme/hud-bg.js'), 'utf8'), c2);
            attrs['leadbtext'] = {}; vals['leadbtext'] = 'Custom';
            (c2['_w_setleadbtext'] as () => void)();
            const custom = heading;
            vals['leadbtext'] = '';
            (c2['_w_setleadbtext'] as () => void)();
            const cleared = heading;
            ((c2['LM'] as { theme: { hudApply(k: string, v: string): void } }).theme).hudApply('leadbtext', 'Theme');
            ((c2['LM'] as { theme: { hudApply(k: string, v: string): void } }).theme).hudApply('leadbtext', '');
            results['hudTitleCleared'] = { custom: custom === 'Custom', cleared: cleared === 'Leaderboard', theme: heading === 'Leaderboard' };
        }
        results['chatPicData'] = field('pic1data', 'pic1dataimg', 'setpic1data', '');
        results['chatYtData'] = field('yt2data', 'yt2dataimg', 'setyt2data', 'Song');
        const initSrc = fs.readFileSync(path.join(root, 'LMexpress/modules/boot/init.ts'), 'utf8');
        const domSrc = fs.readFileSync(path.join(root, 'LMexpress/modules/boot/dom-setup.ts'), 'utf8');
        results['marks'] = {
            init: /var storedRd = window\.lmUtil\.lsRead\(item\[1\]\)/.test(initSrc) && /if \(!storedRd\.ok\) el\.setAttribute\('data-lm-unread', '1'\)/.test(initSrc),
            notes: /lsRead\('note' \+ n\)/.test(domSrc) && /attr\('data-lm-unread', noteRd\.ok \? null : '1'\)/.test(domSrc) &&
                /hasAttribute\('data-lm-unread'\)\) \{ if \(!window\.lmUtil\.lsWritable\(el\.id\)\) return;/.test(domSrc)
        };
    }
    const allOk = Object.keys(results).every((k) => Object.values(results[k]).every(Boolean));
    check('#212 failed reads: Practice, gamepad, Theme Workshop, touch prefs and layouts, Director, analytics, small tools, notifications, history-badges, HUD pictures, chat media and notes keep the stored data after a failed read (old save, failed load, refused save, load, save, reload), and write once nothing is stored',
        helperOk && allOk, J({ helperOk, results }));
}

/* #212 two tabs of the site: the real loadSettings / saveSettings, loadThemeSettings / saveThemeSettings and
 * loadHotkeys / _lmCommitBindings of two tabs (two contexts) over one storage. A tab writes only what it
 * changed since it last read or wrote the store: changes of different keys both stay, the same key changed in
 * both tabs is the last tab's, and the first tab's later save of another key leaves it; a refused read or write
 * at any step loses nothing and writes no part of an object; an older version's whole-object save, then this
 * one, keeps both; a Restore in another tab stays; one tab alone writes the same bytes as before. */
if (groups.on()) {
    const mem = new Map<string, string>();
    let failGet = false, failSet = false;
    const store = {
        getItem: (k: string): string | null => { if (failGet) throw new Error('SecurityError'); return mem.has(k) ? mem.get(k)! : null; },
        setItem: (k: string, v: string): void => { if (failSet) throw new Error('QuotaExceededError'); mem.set(k, String(v)); },
        removeItem: (k: string): void => { mem.delete(k); }
    };
    type Bag = Record<string, unknown>;
    interface TabCtx extends vm.Context { defaultmapsettings: Bag; defaultSettings: Bag; hotkeys: Record<string, string>; chatCommand: Bag; lmThemeValue(k: string, v: unknown): unknown; }
    const HK_CMDS = { 'hk-split': { defaultKey: 'SPACE' }, 'hk-feed': { defaultKey: 'W' }, 'hk-chatMessage': { defaultKey: 'ENTER' }, 'hk-new': { defaultKey: 'N' } };
    const CMD0 = { comm1: 'Feed me!', comm2: 'Split into me!', comm3: 'Need backup!', comm4: 'Enemy spotted!' };
    /* a member the source may lack (the old save code of the mutation check): none */
    const opt = (n: string): string => { try { return mainAst.symbol(n) + ',\n'; } catch (e) { return ''; } };
    const tab = () => {
        const t = { console: { warn() { }, log() { }, error() { } }, JSON, Math, Date, Object, Array, Number, String, isFinite, setTimeout() { return 0; }, clearTimeout() { } } as unknown as TabCtx;
        Object.assign(t, hostHelpers.hostHelpers());
        t['window'] = t; t['localStorage'] = store; t['ogario'] = {};
        vm.createContext(t);
        [(/^function _lmG1e\(s\) \{.*$/m.exec(_lmHistoryBadgesSrc) || [''])[0], (/^function _lmMhT\(k, en\) \{.*$/m.exec(_lmHistoryBadgesSrc) || [''])[0],
            mainAst.span('readLocalStorageJSON'), mainAst.span('themePresets', 'defaultSettings'), mainAst.span('defaultSettings', 'cimg2'),
            mainAst.span('defaultmapsettings', 'profiles'), mainAst.span('lmSettingSet', 'window._lmCore_setting_writer'),
            mainAst.span('_lmRenderBackend', 'window._lmCore_render_backend_pref'),
            'var profiles = [], chatCommand = ' + J(CMD0) + ', hotkeys = {}, hotkeysCommand = ' + J(HK_CMDS) + ';\nfunction defineChatCommand() { }\nfunction $() { return { each: function () { } }; }'].forEach((code) => vm.runInContext(code, t));
        const app = vm.runInContext('({\n' + mainAst.span('loadSettings', 'exportSettings') + '\n})', t) as { loadSettings(): void; saveSettings(v: unknown, k: string): unknown };
        /* #212 the HUD pictures and titles in the theme: their fold and write-back run with the real lmUtil */
        if (!t['lmUtil']) t['lmUtil'] = testHelpers.realLmUtil(store);
        const theme = vm.runInContext('({\n' + mainAst.symbol('loadThemeSettings') + ',\n' + mainAst.symbol('saveThemeSettings') + ',\n' + opt('_lmHudFold') + opt('_lmHudKeep') +
            '_lmHudKept: null, _lmHudUnread: null, _lmHudShown: null,\n_lmThemeLoadPending: true })', t) as { loadThemeSettings(): void; saveThemeSettings(): void };
        const hk = vm.runInContext('({\n' + mainAst.symbol('loadHotkeys') + ',\n' + mainAst.symbol('_lmCommitBindings') + ',\n' + opt('_lmHotkeyRows') + opt('_lmHotkeyMerge') + opt('_lmCommandsMerge') +
            mainAst.symbol('saveCommands') + ',\n' + mainAst.symbol('syncMessageKey') + ',\n' + mainAst.symbol('isMouseKey') + ',\n' + mainAst.symbol('loadDefaultHotkeys') + ',\n' + opt('resetHotkeys') +
            'pad() { return null; }, showAllKeys() { }, queueSave() { }, flushSave() { this._lmCommitBindings(); },\n' +
            'migrateBrowserSpecificHotkeys() { }, addMissingDefaultHotkeys() { }, migrateMouseControls() { return 0; }, defaultMessageKey: "ENTER", defaultFreeSpectateKey: "Q", _lmHotkeysLoadPending: true })', t) as { loadHotkeys(): void; _lmCommitBindings(): boolean; saveCommands(): void; resetHotkeys?: () => void };
        return {
            t, S: t.defaultmapsettings, T: t.defaultSettings,
            load() { app.loadSettings(); theme.loadThemeSettings(); hk.loadHotkeys(); return this; },
            /* a refused save throws to its caller (the change stays in effect) */
            save() { try { return app.saveSettings(t.defaultmapsettings, 'ogarioSettings'); } catch (e) { return false; } },
            saveTheme() { try { theme.saveThemeSettings(); return true; } catch (e) { return false; } },
            saveHk() { return hk._lmCommitBindings(); },
            /* the Hotkeys window's Reset (its save runs at once) */
            resetHk() { if (hk.resetHotkeys) hk.resetHotkeys(); },
            /* a refused save throws to its caller (saveHotkeys) */
            saveCmd() { try { hk.saveCommands(); return true; } catch (e) { return false; } }
        };
    };
    const D0 = tab(), D = JSON.parse(J(D0.S)) as Bag, T0 = JSON.parse(J(D0.T)) as Bag;
    const HK0 = { SPACE: 'hk-split', W: 'hk-feed', ENTER: 'hk-chatMessage', N: 'hk-new', 'spec-messageKey': 'ENTER', 'spec-freeSpectate': 'Q' };
    const reset = () => {
        mem.clear(); failGet = failSet = false;
        mem.set('ogarioSettings', J(D)); mem.set('ogarioThemeSettings', J(T0));
        mem.set('ogarioHotkeys', J(HK0)); mem.set('ogarioHotkeysKnown', J(Object.keys(HK_CMDS)));
    };
    const got = (k: string): Bag => JSON.parse(mem.get(k) || 'null') as Bag;
    /* the same entries (a merged map's order is the stored one's) */
    const sameMap = (a: Bag, b: Bag): boolean => J(Object.keys(a).sort().map((k) => [k, a[k]])) === J(Object.keys(b).sort().map((k) => [k, b[k]]));
    /* two theme switches and a theme colour that take the values used here */
    const tBool = Object.keys(T0).filter((k) => typeof T0[k] === 'boolean' && D0.t.lmThemeValue(k, !T0[k]) === !T0[k]);
    const tCol = Object.keys(T0).filter((k) => typeof T0[k] === 'string' && /^#[0-9a-f]{6}$/i.test(String(T0[k])) && D0.t.lmThemeValue(k, '#123456') === '#123456' && D0.t.lmThemeValue(k, '#654321') === '#654321')[0];
    const [t1, t2] = tBool;
    const r: Record<string, Record<string, boolean>> = {};
    /* different keys in each tab: both stay, also after a later save of the first tab and in a new tab */
    {
        reset();
        const A = tab().load(), B = tab().load();
        A.S['showMass'] = !D['showMass']; A.save();
        B.S['showGrid'] = !D['showGrid']; B.save();
        A.S['macroFeeding'] = 5; A.save();
        const s = got('ogarioSettings'), C = tab().load();
        A.T[t1] = !T0[t1]; A.saveTheme(); B.T[t2] = !T0[t2]; B.saveTheme();
        const th = got('ogarioThemeSettings');
        delete A.t.hotkeys['SPACE']; A.t.hotkeys['E'] = 'hk-split'; delete A.t.hotkeys['ENTER']; A.t.hotkeys['T'] = 'hk-chatMessage'; A.t.hotkeys['spec-messageKey'] = 'T'; A.saveHk();
        delete B.t.hotkeys['W']; B.t.hotkeys['F'] = 'hk-feed'; B.saveHk();
        const h = got('ogarioHotkeys');
        r['differentKeys'] = {
            settings: s['showMass'] === !D['showMass'] && s['showGrid'] === !D['showGrid'] && s['macroFeeding'] === 5 && C.S['showMass'] === !D['showMass'] && C.S['showGrid'] === !D['showGrid'] && C.S['macroFeeding'] === 5,
            theme: !!t1 && !!t2 && th[t1] === !T0[t1] && th[t2] === !T0[t2],
            hotkeys: sameMap(h, { N: 'hk-new', 'spec-freeSpectate': 'Q', E: 'hk-split', T: 'hk-chatMessage', F: 'hk-feed', 'spec-messageKey': 'T' })
        };
    }
    /* the same key in both tabs: the last tab's; the first tab's later save of another key keeps it */
    {
        reset();
        const A = tab().load(), B = tab().load();
        A.S['fpsLimit'] = 60; A.save();
        B.S['fpsLimit'] = 90; B.save();
        const last = got('ogarioSettings')['fpsLimit'] === 90;
        A.S['showMass'] = !D['showMass']; A.save();
        const s = got('ogarioSettings');
        A.T[tCol] = '#123456'; A.saveTheme(); B.T[tCol] = '#654321'; B.saveTheme();
        A.T[t1] = !T0[t1]; A.saveTheme();
        const th = got('ogarioThemeSettings');
        delete A.t.hotkeys['SPACE']; A.t.hotkeys['R'] = 'hk-split'; A.saveHk();
        delete B.t.hotkeys['W']; B.t.hotkeys['R'] = 'hk-feed'; B.saveHk();
        A.t.hotkeys['spec-freeSpectate'] = 'V'; A.saveHk();
        const h = got('ogarioHotkeys');
        r['sameKey'] = {
            settings: last && s['fpsLimit'] === 90 && s['showMass'] === !D['showMass'],
            theme: !!tCol && th[tCol] === '#654321' && th[t1] === !T0[t1],
            hotkeys: sameMap(h, { ENTER: 'hk-chatMessage', N: 'hk-new', 'spec-freeSpectate': 'V', R: 'hk-feed', 'spec-messageKey': 'ENTER' })
        };
    }
    /* a refused read or write at each step: the store keeps its text exactly (no part of an object); the next
     * save writes this tab's changes and keeps the other tab's */
    {
        reset();
        const A = tab().load(), B = tab().load();
        B.S['showGrid'] = !D['showGrid']; B.save();
        B.T[t2] = !T0[t2]; B.saveTheme();
        delete B.t.hotkeys['W']; B.t.hotkeys['F'] = 'hk-feed'; B.saveHk();
        const before = ['ogarioSettings', 'ogarioThemeSettings', 'ogarioHotkeys'].map((k) => mem.get(k)).join('\n');
        const same = () => ['ogarioSettings', 'ogarioThemeSettings', 'ogarioHotkeys'].map((k) => mem.get(k)).join('\n') === before;
        A.S['showMass'] = !D['showMass']; A.T[t1] = !T0[t1]; delete A.t.hotkeys['SPACE']; A.t.hotkeys['E'] = 'hk-split';
        failSet = true; A.save(); const thW = A.saveTheme(), hkW = A.saveHk(); failSet = false;
        const writeKept = same() && !thW && !hkW;
        /* B refused too */
        B.S['macroFeeding'] = 5; failSet = true; B.save(); failSet = false;
        const bKept = same();
        const hkOk = A.saveHk(), h = got('ogarioHotkeys');
        /* a refused read: nothing written (the hotkeys pause until a reload, as after a refused load) */
        const before2 = ['ogarioSettings', 'ogarioThemeSettings', 'ogarioHotkeys'].map((k) => mem.get(k)).join('\n');
        A.t.hotkeys['J'] = 'hk-new';
        failGet = true; A.save(); const thR = A.saveTheme(), hkR = A.saveHk(); failGet = false;
        const readKept = ['ogarioSettings', 'ogarioThemeSettings', 'ogarioHotkeys'].map((k) => mem.get(k)).join('\n') === before2 && !thR && !hkR && !A.saveHk();
        A.save(); B.save();
        const thOk = A.saveTheme();
        const s = got('ogarioSettings'), th = got('ogarioThemeSettings');
        r['refused'] = {
            readKept, writeKept, bKept,
            settings: s['showMass'] === !D['showMass'] && s['showGrid'] === !D['showGrid'] && s['macroFeeding'] === 5 && Object.keys(s).length === Object.keys(D).length,
            theme: thOk && th[t1] === !T0[t1] && th[t2] === !T0[t2] && Object.keys(th).length === Object.keys(T0).length,
            hotkeys: hkOk && h['E'] === 'hk-split' && h['F'] === 'hk-feed' && !('SPACE' in h) && !('W' in h)
        };
    }
    /* stores of mixed versions: an older version's whole-object save (it lacks a newer key and binds no newer
     * command), then this one: the older save's changes stay, and so do this tab's values of what it lacks */
    {
        reset();
        const A = tab().load();
        A.S['hudBlur'] = 3; A.save();
        const older = JSON.parse(J(D)) as Bag;
        delete older['hudBlur']; older['showGrid'] = !D['showGrid'];
        mem.set('ogarioSettings', J(older));
        A.S['showMass'] = !D['showMass']; A.save();
        const s = got('ogarioSettings');
        mem.set('ogarioHotkeys', J({ SPACE: 'hk-split', G: 'hk-feed', ENTER: 'hk-chatMessage', 'spec-messageKey': 'ENTER' }));
        mem.set('ogarioHotkeysKnown', J(['hk-split', 'hk-feed', 'hk-chatMessage']));
        delete A.t.hotkeys['SPACE']; A.t.hotkeys['H'] = 'hk-split'; A.saveHk();
        const h = got('ogarioHotkeys');
        r['mixedVersions'] = {
            settings: s['showGrid'] === !D['showGrid'] && s['hudBlur'] === 3 && s['showMass'] === !D['showMass'],
            hotkeys: h['G'] === 'hk-feed' && h['H'] === 'hk-split' && h['N'] === 'hk-new' && !('W' in h) && !('SPACE' in h)
        };
    }
    /* a Restore in another tab (its stored copy removed) stays: this tab writes only what it changes after it */
    {
        reset();
        const A = tab().load();
        mem.delete('ogarioSettings'); mem.delete('ogarioThemeSettings');
        A.S['showGrid'] = !D['showGrid']; A.save();
        A.S['showMass'] = !D['showMass']; A.save();
        A.T[t1] = !T0[t1]; A.saveTheme();
        const C = tab().load();
        r['restoreElsewhere'] = {
            settings: J(got('ogarioSettings')) === J({ showMass: !D['showMass'], showGrid: !D['showGrid'] }) && C.S['fpsLimit'] === D['fpsLimit'] && C.S['showGrid'] === !D['showGrid'],
            theme: J(got('ogarioThemeSettings')) === J({ [t1]: !T0[t1] })
        };
    }
    /* one tab: the same bytes as the whole-object save (JSON.stringify of its values, in their order) */
    {
        reset();
        const A = tab().load();
        let same = true;
        for (const [k, v] of [['showMass', !D['showMass']], ['fpsLimit', 60], ['showMass', D['showMass']]] as [string, unknown][]) {
            A.S[k] = v; A.save(); same = same && mem.get('ogarioSettings') === J(A.S);
        }
        A.T[t1] = !T0[t1]; A.saveTheme(); same = same && mem.get('ogarioThemeSettings') === J(A.T);
        delete A.t.hotkeys['SPACE']; A.t.hotkeys['E'] = 'hk-split'; A.saveHk(); same = same && mem.get('ogarioHotkeys') === J(A.t.hotkeys);
        r['oneTab'] = { same };
    }
    /* the other whole-object stores of one owner each: the chat commands (loadHotkeys / saveCommands), the gamepad
     * buttons (gamepad.js load / save, per button) and the touch preferences (LMmobile.js readPrefs / savePrefs),
     * each in two tabs: different keys both stay, the same key is the last tab's, a refused write or read keeps the
     * stored text and the next save writes both tabs' changes, an older version's whole save (it lacks a key) then
     * this one keeps both, a Restore elsewhere stays (the gamepad: this tab's whole map, as before), one tab writes
     * the same bytes as before */
    {
        type BagTab = { load(): void; save(): void; set(k: string, v: unknown): void; whole(): string };
        const lsStub = { lsRead(k: string) { try { return { ok: true, value: store.getItem(k) }; } catch (e) { return { ok: false, value: null }; } },
            lsWritable(k: string) { const rd = lsStub.lsRead(k); return rd.ok && rd.value === null; } };
        const bagRun = (key: string, init: Bag, mk: () => BagTab, inner: (o: Bag) => Bag, ks: [string, string, string], v: [unknown, unknown, unknown, unknown], restored: (s: Bag, A: BagTab) => boolean): Record<string, boolean> => {
            const [k1, k2, k3] = ks;
            const fresh = (): BagTab => { const x = mk(); x.load(); return x; };
            const start = () => { reset(); mem.set(key, J(init)); };
            const s = (): Bag => inner(got(key));
            const res: Record<string, boolean> = {};
            start();
            { const A = fresh(), B = fresh(); A.set(k1, v[0]); A.save(); B.set(k2, v[1]); B.save(); A.set(k3, v[2]); A.save();
                const o = s(); res['differentKeys'] = o[k1] === v[0] && o[k2] === v[1] && o[k3] === v[2]; }
            start();
            { const A = fresh(), B = fresh(); A.set(k1, v[0]); A.save(); B.set(k1, v[3]); B.save(); A.set(k2, v[1]); A.save();
                const o = s(); res['sameKey'] = o[k1] === v[3] && o[k2] === v[1]; }
            start();
            { const A = fresh(), B = fresh(); B.set(k2, v[1]); B.save(); const before = mem.get(key);
                A.set(k1, v[0]); failSet = true; A.save(); failSet = false; const writeKept = mem.get(key) === before;
                failGet = true; A.save(); failGet = false; const readKept = mem.get(key) === before;
                A.save(); const o = s();
                res['refused'] = writeKept && readKept && o[k1] === v[0] && o[k2] === v[1] && Object.keys(o).length === Object.keys(inner(init)).length; }
            start();
            { const A = fresh(); A.set(k3, v[2]); A.save();
                const older = JSON.parse(J(init)) as Bag, oi = inner(older); delete oi[k3]; oi[k2] = v[1]; mem.set(key, J(older));
                A.set(k1, v[0]); A.save(); const o = s(); res['mixedVersions'] = o[k1] === v[0] && o[k2] === v[1] && o[k3] === v[2]; }
            start();
            { const A = fresh(); mem.delete(key); A.set(k1, v[0]); A.save(); res['restoreElsewhere'] = restored(got(key), A); }
            start();
            { const A = fresh(); let same = true;
                for (const [k, x] of [[k1, v[0]], [k2, v[1]], [k1, inner(init)[k1]]] as [string, unknown][]) { A.set(k, x); A.save(); same = same && mem.get(key) === A.whole(); }
                res['oneTab'] = same; }
            return res;
        };
        r['commands'] = bagRun('ogarioCommands', CMD0, () => {
            const x = tab();
            return { load() { x.load(); }, save() { x.saveCmd(); }, set(k, v) { x.t.chatCommand[k] = v; }, whole() { return J(x.t.chatCommand); } };
        }, (o) => o, ['comm1', 'comm2', 'comm3'], ['Go left', 'Go right', 'Wait', 'Go up'], (o) => J(o) === J({ comm1: 'Go left' }));
        const gp = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/gamepad.js'), 'utf8'), 'gamepad.js');
        const gpCode = '(function (window) {\nvar BUTTON_COUNT = 4, map = null, mapUnread = false;\nvar hasOwn = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };\nfunction storage() { return localStorage; }\n' +
            ['STORE_KEY', 'START', 'DEFAULT_MAP', 'OLD_ACTIONS'].map((n) => gp.symbol(n)).join('\n') + '\n' + gp.through('cleanAction', 'cleanMap') + '\n' + gp.symbol('cleanConfig') + '\n' +
            gp.through('load', 'save') + '\nreturn { load: load, save: save, map: function () { return map; } };\n})';
        const PAD0 = { v: 1, map: { 0: 'hk-split', 1: 'hk-feed', 2: 'none', 3: 'menu' } };
        r['gamepad'] = bagRun('lmGamepad', PAD0, () => {
            const x = tab();
            const pad = (vm.runInContext(gpCode, x.t) as (w: unknown) => { load(): void; save(): boolean; map(): Bag })({ lmUtil: lsStub });
            return { load() { pad.load(); }, save() { pad.save(); }, set(k, v) { pad.map()[k] = v; }, whole() { return J({ v: 1, map: pad.map() }); } };
        }, (o) => o['map'] as Bag, ['0', '1', '2'], ['hk-new', 'hk-chatMessage', 'hk-feed', 'menu'], (o, A) => J(o) === A.whole());
        const mob = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMmobile/LMmobile.js'), 'utf8'), 'LMmobile.js');
        const P0 = { jsSensitivity: 300, targetMode: false, quickCmds: false, pingBtn: false };
        const mobCode = '(function (window) {\nvar prefs = ' + J(P0) + ', PREF_KEY = \'lm-mobile-prefs\', PREF_DEFAULTS = JSON.parse(JSON.stringify(prefs)), browserFeedback = false, feedbackOptions = [], prefsUnread = false, shareToast = function () { };\n' +
            mob.through('readPrefs', 'savePrefs') + '\nreturn { load: readPrefs, save: savePrefs, prefs: prefs };\n})';
        r['mobilePrefs'] = bagRun('lm-mobile-prefs', P0, () => {
            const x = tab();
            const m = (vm.runInContext(mobCode, x.t) as (w: unknown) => { load(): void; save(): void; prefs: Bag })({ lmUtil: lsStub });
            return { load() { m.load(); }, save() { m.save(); }, set(k, v) { m.prefs[k] = v; }, whole() { return J(m.prefs); } };
        }, (o) => o, ['jsSensitivity', 'targetMode', 'quickCmds'], [200, true, true, 500], (o) => J(o) === J({ jsSensitivity: 200 }));
        /* the Practice configuration (practice.js loadCfg / saveCfg; the player's name and colour are not stored) */
        const prS = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/modules/practice.js'), 'utf8'), 'practice.js');
        const CFG0 = { exercise: 'split', splitMode: 'normal', rounds: 3, duration: 60 };
        const prCode = '(function (window, S) {\n' + prS.symbol('KEY_CFG') + '\nvar cfgUnread = false, storeUnread = false, cfg = null;\n' + prS.through('loadCfg', 'saveCfg') +
            '\nreturn { load: function () { cfg = loadCfg(); }, save: function () { saveCfg(cfg); }, cfg: function () { return cfg; } };\n})';
        const prSan = { sanitizeConfig: (v: unknown): Bag => { const o = JSON.parse(J(v && typeof v === 'object' && !Array.isArray(v) ? v : CFG0)) as Bag; o['name'] = 'me'; o['color'] = [1, 2, 3]; return o; } };
        r['practiceCfg'] = bagRun('lmPracticeCfg', CFG0, () => {
            const x = tab();
            const p = (vm.runInContext(prCode, x.t) as (w: unknown, s: unknown) => { load(): void; save(): void; cfg(): Bag })({ lmUtil: lsStub }, prSan);
            return { load() { p.load(); }, save() { p.save(); }, set(k, v) { p.cfg()[k] = v; },
                whole() { const c = Object.assign({}, p.cfg()); delete c['name']; delete c['color']; return J(c); } };
        }, (o) => o, ['rounds', 'duration', 'splitMode'], [5, 90, 'fast', 7], (o) => J(o) === J({ rounds: 5 }));
    }
    /* the screenshot options (smalltools.js lmSmallTools { shot: { lb, map } }): a change in the window is put over the
     * options stored now (setShotOpt), not over those the window read when it opened; the old code (no setShotOpt)
     * is driven as its window did: the options read at the open, changed and saved whole */
    {
        const stS = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/modules/smalltools.js'), 'utf8'), 'smalltools.js');
        let hasSet = true;
        try { stS.symbol('/setShotOpt'); } catch (e) { hasSet = false; }
        const stCode = '(function (W) {\nvar unread = {};\nvar SHOT_KEY = \'lmSmallTools\';\n' + ['/isObj', '/cleanShotOpts', '/lsGet', '/lsSet', '/shotOpts', '/saveShotOpts'].concat(hasSet ? ['/setShotOpt'] : []).map((n) => stS.symbol(n)).join('\n') +
            '\nvar o = null;\nreturn { open: function () { o = shotOpts(); }, set: function (k, v) { ' + (hasSet ? 'setShotOpt(k, v);' : 'o[k] = v; saveShotOpts(o);') + ' } };\n})';
        const stU = { lsRead(k: string) { try { return { ok: true, value: store.getItem(k) }; } catch (e) { return { ok: false, value: null }; } },
            lsWritable(k: string) { const rd = stU.lsRead(k); return rd.ok && rd.value === null; },
            lsSetJson(k: string, v: unknown) { try { store.setItem(k, J(v)); return true; } catch (e) { return false; } } };
        const shotTab = () => { const x = tab(); const s = (vm.runInContext(stCode, x.t) as (w: unknown) => { open(): void; set(k: string, v: boolean): void })({ lmUtil: stU }); s.open(); return s; };
        const SHOT0 = J({ shot: { lb: false, map: false } });
        const shot = (): Bag => (got('lmSmallTools')['shot'] || {}) as Bag;
        const sr: Record<string, boolean> = {};
        reset(); mem.set('lmSmallTools', SHOT0);
        { const A = shotTab(), B = shotTab(); A.set('lb', true); B.set('map', true); const o = shot(); sr['differentKeys'] = o['lb'] === true && o['map'] === true; }
        reset(); mem.set('lmSmallTools', SHOT0);
        { const A = shotTab(), B = shotTab(); A.set('lb', true); B.set('lb', false); A.set('map', true); const o = shot(); sr['sameKey'] = o['lb'] === false && o['map'] === true; }
        reset(); mem.set('lmSmallTools', SHOT0);
        { const A = shotTab(), B = shotTab(); B.set('map', true); const before = mem.get('lmSmallTools');
            failSet = true; A.set('lb', true); failSet = false; const writeKept = mem.get('lmSmallTools') === before;
            A.set('lb', true); const o = shot(); sr['refusedWrite'] = writeKept && o['lb'] === true && o['map'] === true; }
        reset(); mem.set('lmSmallTools', SHOT0);
        { const A = shotTab(); let same = true;
            for (const [k, v] of [['lb', true], ['map', true], ['lb', false]] as [string, boolean][]) {
                const want = JSON.parse(mem.get('lmSmallTools')!) as { shot: Bag }; want.shot[k] = v; A.set(k, v); same = same && mem.get('lmSmallTools') === J(want); }
            sr['oneTab'] = same; }
        r['smallTools'] = sr;
    }
    /* the named collections, per layout: the HUD layouts (the whole hudeditor.js without a page: its API over the store)
     * and the touch control layouts (LMmobile-editor.js load / save / deleteNamed / saveNamed; the old code deletes in
     * the dialog as deleteNamed does). Different layouts edited in each tab both stay; the same layout is the last
     * tab's; a layout deleted in one tab stays deleted while the other edits another one, also after an older
     * version's whole save brings it back unchanged (the session's tombstone), but one created there again stays; an
     * active name whose layout the other tab deleted falls back to none; an explicit Save of a layout wins it also
     * with the content the tab had (after the other tab changed it); a refused write or read keeps the stored
     * text and the next save writes both tabs' changes; one tab writes the same bytes as before */
    {
        const lsU = { lsRead(k: string) { try { return { ok: true, value: store.getItem(k) }; } catch (e) { return { ok: false, value: null }; } },
            lsWritable(k: string) { const rd = lsU.lsRead(k); return rd.ok && rd.value === null; } };
        const HK = 'lmHudLayouts', MK = 'lm-mobile-layouts';
        /* the HUD layouts */
        type HeT = { saveLayout(n: string, c: unknown): string; deleteLayout(n: string): boolean; applyLayout(n: string, quiet?: boolean): boolean;
            setPrefs(p: unknown): boolean; _internal: { load(): unknown } };
        const heJs = fs.readFileSync(path.join(root, 'LMexpress/modules/hudeditor.js'), 'utf8');
        const heTab = (): HeT => { const x = tab(); vm.runInContext(heJs, x.t); const he = x.t['LMHudEditor'] as HeT; he._internal.load(); return he; };
        const HE0 = { v: 1, active: 'A', list: [{ name: 'A', c: { leaderboard: { lock: true } } }, { name: 'B', c: { minimap: { hide: true } } }, { name: 'C', c: {} }], prefs: { snap: true, grid: 0 } };
        const X1 = { team: { lock: true } }, X2 = { time: { hide: true } }, X3 = { stats: { h: 'l', x: 10, v: 't', y: 20, s: 1 } };
        const hs = (): { active: string; names: string[]; c: Record<string, string>; grid: unknown } => {
            const o = got(HK) as { active: string; list: { name: string; c: unknown }[]; prefs: { grid: unknown } }, c: Record<string, string> = {};
            o.list.forEach((l) => { c[l.name] = J(l.c); });
            return { active: o.active, names: o.list.map((l) => l.name), c, grid: o.prefs.grid };
        };
        const heStart = () => { reset(); mem.set(HK, J(HE0)); };
        /* #253 A6-03: a close made while the editor UI is still loading cancels the opens queued before it
         * (the latest intent wins); an open after that close opens once when the load ends */
        {
            const x = tab(); let loaded: (() => void) | null = null, loads = 0; const ui: string[] = [];
            x.t['_lmLoader'] = { load: () => { loads++; return { then(ok: () => void) { loaded = ok; } }; } };
            vm.runInContext(heJs, x.t);
            const he = x.t['LMHudEditor'] as { open(): void; close(): void };
            he.open(); he.open(); he.close();
            x.t['LMHudEditorUI'] = { open() { ui.push('open'); }, close() { ui.push('close'); }, isOpen: () => false };
            const done1 = loaded as (() => void) | null; loaded = null;
            if (done1) done1();
            const afterClose = ui.join();
            delete x.t['LMHudEditorUI'];
            he.open(); he.close(); he.open();
            x.t['LMHudEditorUI'] = { open() { ui.push('open'); }, close() { ui.push('close'); }, isOpen: () => false };
            const done2 = loaded as (() => void) | null;
            if (done2) done2();
            check('#253 A6-03 HUD editor: a close while its UI loads cancels the queued opens (open, open, close: nothing opens); open, close, open opens once',
                afterClose === '' && ui.join() === 'open' && loads === 2, { loads, afterClose, ui });
        }
        const hr: Record<string, boolean> = {};
        heStart();
        { const A = heTab(), B = heTab(); A.saveLayout('A', X1); B.saveLayout('B', X2); A.saveLayout('C', X3);
            const o = hs(); hr['differentLayouts'] = o.c['A'] === J(X1) && o.c['B'] === J(X2) && o.c['C'] === J(X3); }
        heStart();
        { const A = heTab(), B = heTab(); A.saveLayout('A', X1); B.saveLayout('A', X2); A.saveLayout('B', X3);
            const o = hs(); hr['sameLayout'] = o.c['A'] === J(X2) && o.c['B'] === J(X3) && o.names.length === 3; }
        heStart();
        { const A = heTab(), B = heTab(); A.deleteLayout('B'); B.saveLayout('C', X1); const o1 = hs(); B.setPrefs({ grid: 16 }); const o2 = hs();
            /* an older version's whole save brings B back as A deleted it; then B made again elsewhere stays */
            mem.set(HK, J(HE0)); A.setPrefs({ grid: 8 }); const o3 = hs();
            const Cn = heTab(); Cn.saveLayout('B', X2); A.setPrefs({ grid: 32 }); const o4 = hs();
            hr['deleteVsEdit'] = J(o1.names) === J(['A', 'C']) && o1.c['C'] === J(X1) && J(o2.names) === J(['A', 'C']) && o2.grid === 16 &&
                o3.names.indexOf('B') < 0 && o3.grid === 8 && o4.c['B'] === J(X2) && o4.grid === 32; }
        heStart();
        { const A = heTab(), B = heTab(); B.deleteLayout('B'); A.applyLayout('B', true); const o = hs();
            hr['activeGone'] = o.active === '' && o.names.indexOf('B') < 0; }
        heStart();
        { const A = heTab(), B = heTab(); B.saveLayout('A', X1); A.saveLayout('A', HE0.list[0]!.c); const o = hs();
            hr['explicitSave'] = o.c['A'] === J(HE0.list[0]!.c); }
        heStart();
        { const A = heTab(), B = heTab(); B.saveLayout('B', X2); const before = mem.get(HK);
            failSet = true; const w1 = A.saveLayout('A', X1); failSet = false; const writeKept = mem.get(HK) === before && w1 === '';
            failGet = true; const w2 = A.saveLayout('A', X1); failGet = false; const readKept = mem.get(HK) === before && w2 === '';
            A.saveLayout('A', X1); const o = hs();
            hr['refused'] = writeKept && readKept && o.c['A'] === J(X1) && o.c['B'] === J(X2) && o.names.length === 3; }
        heStart();
        { const A = heTab(); let same = true;
            for (const f of [() => A.saveLayout('A', X1), () => A.saveLayout('New', X2), () => A.applyLayout('New', true), () => A.deleteLayout('B'), () => A.setPrefs({ snap: false, grid: 8 })]) {
                f(); same = same && mem.get(HK) === J(A._internal.load()); }
            hr['oneTab'] = same; }
        r['hudLayouts'] = hr;
        /* the touch control layouts */
        const edS = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMmobile/LMmobile-editor.js'), 'utf8'), 'LMmobile-editor.js');
        let hasDel = true;
        try { edS.symbol('/deleteNamed'); } catch (e) { hasDel = false; }
        const edCode = '(function (W) {\nfunction edNeed(v) { return v; }\nfunction toast() { }\nfunction T(k) { return k; }\nvar work = null, loadedName = null;\n' + edS.through('/KEY', 'cleanStore') + '\n' +
            edS.through('/storeUnread', 'save') + '\n' + (hasDel ? edS.symbol('/deleteNamed') : 'function deleteNamed(n) { delete store.named[n]; if (store.active === n) store.active = null; save(); }') + '\n' + edS.symbol('/saveNamed') +
            '\nreturn { saveNamed: function (n, p) { work = JSON.parse(JSON.stringify(p)); return saveNamed(n); }, del: deleteNamed, snap: function (v) { store.snap = v; return save(); },' +
            ' current: function (o, l) { store.current[o] = l; return save(); }, whole: function () { return JSON.stringify(store); } };\n})';
        type EdT = { saveNamed(n: string, p: unknown): string | null; del(n: string): void; snap(v: boolean): boolean; current(o: string, l: unknown): boolean; whole(): string };
        const edTab = (): EdT => { const x = tab(); return (vm.runInContext(edCode, x.t) as (w: unknown) => EdT)({ lmUtil: lsU, localStorage: store }); };
        const L1 = { controls: { split: { cx: 0.5, cy: 0.5, s: 1 } } }, L2 = { controls: { feed: { cx: 0.2, cy: 0.3, s: 1.2 } } }, L3 = { controls: { x4: { cx: 0.7, cy: 0.1, s: 0.9 } } };
        const P = (l: unknown, q: unknown = null) => ({ landscape: l, portrait: q });
        const MB0 = { v: 1, current: P(null), named: { One: P(L1), Two: P(L2), Three: P(null, L1) }, active: 'One', snap: true, barBottom: false };
        const ms = (): { named: Record<string, string>; active: unknown; snap: unknown; current: string } => {
            const o = got(MK) as { named: Record<string, unknown>; active: unknown; snap: unknown; current: unknown }, n: Record<string, string> = {};
            Object.keys(o.named).forEach((k) => { n[k] = J(o.named[k]); });
            return { named: n, active: o.active, snap: o.snap, current: J(o.current) };
        };
        const mbStart = () => { reset(); mem.set(MK, J(MB0)); };
        const mr: Record<string, boolean> = {};
        mbStart();
        { const A = edTab(), B = edTab(); A.saveNamed('One', P(L2)); B.saveNamed('Two', P(L3)); A.saveNamed('Three', P(L1, L3));
            const o = ms(); mr['differentLayouts'] = o.named['One'] === J(P(L2)) && o.named['Two'] === J(P(L3)) && o.named['Three'] === J(P(L1, L3)); }
        mbStart();
        { const A = edTab(), B = edTab(); A.saveNamed('One', P(L2)); B.saveNamed('One', P(L3)); A.snap(false);
            const o = ms(); mr['sameLayout'] = o.named['One'] === J(P(L3)) && o.snap === false && Object.keys(o.named).length === 3; }
        mbStart();
        { const A = edTab(), B = edTab(); A.del('Two'); B.saveNamed('Three', P(L3)); const o1 = ms(); B.current('landscape', L2); const o2 = ms();
            mem.set(MK, J(MB0)); A.snap(false); const o3 = ms();
            const Cn = edTab(); Cn.saveNamed('Two', P(L3)); A.snap(true); const o4 = ms();
            mr['deleteVsEdit'] = J(Object.keys(o1.named)) === J(['One', 'Three']) && o1.named['Three'] === J(P(L3)) && J(Object.keys(o2.named)) === J(['One', 'Three']) &&
                o2.current === J(P(L2)) && !('Two' in o3.named) && o3.snap === false && o4.named['Two'] === J(P(L3)) && o4.snap === true; }
        mbStart();
        { const A = edTab(), B = edTab(); B.saveNamed('Two', P(L3)); A.del('Two'); const o = ms();
            mr['activeGone'] = o.active === null && !('Two' in o.named); }
        mbStart();
        { const A = edTab(), B = edTab(); B.saveNamed('One', P(L3)); A.saveNamed('One', P(L1)); const o = ms();
            mr['explicitSave'] = o.named['One'] === J(P(L1)) && o.active === 'One'; }
        mbStart();
        { const A = edTab(), B = edTab(); B.saveNamed('Two', P(L3)); const before = mem.get(MK);
            failSet = true; const w1 = A.saveNamed('One', P(L2)); failSet = false; const writeKept = mem.get(MK) === before && w1 === null;
            failGet = true; const w2 = A.saveNamed('One', P(L2)); failGet = false; const readKept = mem.get(MK) === before && w2 === null;
            A.saveNamed('One', P(L2)); const o = ms();
            mr['refused'] = writeKept && readKept && o.named['One'] === J(P(L2)) && o.named['Two'] === J(P(L3)) && Object.keys(o.named).length === 3; }
        mbStart();
        { const A = edTab(); let same = true;
            for (const f of [() => A.saveNamed('One', P(L2)), () => A.saveNamed('New', P(L3)), () => A.del('Two'), () => A.current('portrait', L1), () => A.snap(false)]) {
                f(); same = same && mem.get(MK) === A.whole(); }
            mr['oneTab'] = same; }
        r['mobileLayouts'] = mr;
    }
    /* #212 review (comment 7644243892, findings 1 and 3 to 6), the same real load / save code in two tabs over one storage:
     * 1. a stored key this version does not know (a newer version's) stays through a one-tab save and a merge, the
     *    retired ones (a fold's relayDeltaV7, the theme's foodGlowSize) go; one tab writes its values with the unknown
     *    ones after them;
     * 3. the baseline is the text the load read: another tab's write that lands after the read (the old second read
     *    took it for this tab's) stays; a refused second write of the hotkeys puts back only this save's own text;
     * 4. an explicit replacement (the Hotkeys Reset, the gamepad Reset, a preset) writes every row it set, also one
     *    equal to what the tab read, so another tab's newer row goes;
     * 5. a save that merged another tab's rows records its history from the stored copy it went over;
     * 6. the Theme Workshop per theme (an action that waited for a confirmation keeps the themes another tab saved or
     *    deleted meanwhile), the Practice records (a finished run goes over the bests stored now), the Director's
     *    configuration, watch list and bookmarks per field / nick / bookmark; one tab writes the same bytes */
    {
        const rv: Record<string, Record<string, boolean>> = {};
        const lsR = { lsRead(k: string) { try { return { ok: true, value: store.getItem(k) }; } catch (e) { return { ok: false, value: null }; } },
            lsWritable(k: string) { const rd = lsR.lsRead(k); return rd.ok && rd.value === null; },
            lsSetJson(k: string, v: unknown) { try { store.setItem(k, J(v)); return true; } catch (e) { return false; } } };
        const fn = <F>(x: { t: TabCtx }, n: string): F => x.t[n] as F;
        /* 1. unknown keys */
        {
            reset();
            const s0 = JSON.parse(J(D)) as Bag, th0 = JSON.parse(J(T0)) as Bag;
            s0['futurePref'] = { a: 1 }; s0['relayDeltaV7'] = true; th0['futureTheme'] = '#abcdef'; th0['foodGlowSize'] = 6;
            mem.set('ogarioSettings', J(s0)); mem.set('ogarioThemeSettings', J(th0)); mem.set('ogarioCommands', J(Object.assign({}, CMD0, { comm99: 'Future' })));
            const A = tab().load();
            A.S['showMass'] = !D['showMass']; A.save();
            const fastBytes = mem.get('ogarioSettings') === J(Object.assign(JSON.parse(J(A.S)) as Bag, { futurePref: { a: 1 } }));
            A.T[t1] = !T0[t1]; A.saveTheme(); A.t.chatCommand['comm1'] = 'Go'; A.saveCmd();
            const s = got('ogarioSettings'), th = got('ogarioThemeSettings'), c = got('ogarioCommands');
            const fast = fastBytes && J(s['futurePref']) === J({ a: 1 }) && !('relayDeltaV7' in s) && s['showMass'] === !D['showMass'] &&
                th['futureTheme'] === '#abcdef' && !('foodGlowSize' in th) && th[t1] === !T0[t1] && c['comm99'] === 'Future' && c['comm1'] === 'Go';
            /* another tab of a newer version (a key this one lacks) or an older one (the retired foodGlowSize) wrote since */
            const nv = got('ogarioSettings'); nv['otherFuture'] = 7; nv['showGrid'] = !D['showGrid']; mem.set('ogarioSettings', J(nv));
            const tv = got('ogarioThemeSettings'); tv['foodGlowSize'] = 3; tv['futureTheme2'] = 1; tv[t2] = !T0[t2]; mem.set('ogarioThemeSettings', J(tv));
            const cv = got('ogarioCommands'); cv['comm98'] = 'Newer'; mem.set('ogarioCommands', J(cv));
            A.S['fpsLimit'] = 60; A.save(); A.T[tCol] = '#123456'; A.saveTheme(); A.t.chatCommand['comm2'] = 'Up'; A.saveCmd();
            const s2 = got('ogarioSettings'), th2 = got('ogarioThemeSettings'), c2 = got('ogarioCommands');
            const merged = s2['otherFuture'] === 7 && J(s2['futurePref']) === J({ a: 1 }) && s2['showGrid'] === !D['showGrid'] && s2['fpsLimit'] === 60 &&
                th2['futureTheme2'] === 1 && th2['futureTheme'] === '#abcdef' && !('foodGlowSize' in th2) && th2[t2] === !T0[t2] && th2[tCol] === '#123456' &&
                c2['comm98'] === 'Newer' && c2['comm99'] === 'Future' && c2['comm2'] === 'Up';
            A.S['fpsLimit'] = 90; A.save();
            const s3 = got('ogarioSettings'), C = tab().load();
            const later = s3['otherFuture'] === 7 && J(s3['futurePref']) === J({ a: 1 }) && s3['fpsLimit'] === 90 && C.S['fpsLimit'] === 90 && !('otherFuture' in C.S);
            rv['unknownKeys'] = { fast, merged, later };
        }
        /* 2. the owners' entry rules at the import boundary (LM_EXPORT_KEYS entries): each agrees with its owner's real cleaner
         * (an entry it refuses is one the owner drops when it reads the store); an import with such an entry is refused for
         * that key alone (nothing written for it, the other keys go in), empty collections and an older version's entries
         * (the gamepad's own action names, a bookmark without zoom, an unchosen player) go in; the export is unchanged */
        {
            const xc = ctx as unknown as { LM_EXPORT_KEYS: Array<{ key: string; entries?: (v: unknown) => boolean }>; lmExportExtras(ls: { getItem(k: string): string | null }, strict?: boolean): Record<string, unknown>;
                lmImportExtras(src: Record<string, unknown>, set: (k: string, t: string) => void, remove: (k: string) => void, step?: (k: string) => void, get?: (k: string) => string | null): void };
            const rule = (k: string): ((v: unknown) => boolean) => { const e = xc.LM_EXPORT_KEYS.filter((x) => x.key === k)[0]; return e && e.entries ? e.entries : () => true; };
            const he = tab();
            vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/hudeditor.js'), 'utf8'), he.t);
            const heI = (he.t['LMHudEditor'] as { _internal: { reset(): void; load(): { list: unknown[] } } })._internal;
            const edS2 = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMmobile/LMmobile-editor.js'), 'utf8'), 'LMmobile-editor.js');
            const edOwn = vm.runInContext('(function (W) {\n' + edS2.through('/KEY', 'cleanStore') + '\nreturn { cleanStore: cleanStore, ids: CONTROLS.map(function (c) { return c.id + (c.zone ? 1 : 0); }).join() };\n})({})', tab().t) as
                { cleanStore(raw: unknown): { named: Record<string, { landscape: unknown; portrait: unknown }> }; ids: string };
            const edClean = edOwn.cleanStore;
            /* #212 F04: the import rule's control list is the editor's, and an entry fits only when the editor keeps it with every orientation it sets */
            const ctlIds = Object.entries((ctx as unknown as Bag)['LM_TOUCH_CONTROL_IDS'] as Record<string, number>).map(([id, z]) => id + (z ? 1 : 0)).join();
            /* #212 F06: and the current layout, none or every orientation it sets kept */
            const keptWhole = (v: unknown): boolean => {
                const nm = (v as { named: Bag }).named, kept = edClean(v).named, cur = (v as Bag)['current'], kc = (edClean(v) as unknown as { current: Bag }).current;
                if (cur !== undefined && cur !== null && (typeof cur !== 'object' || Array.isArray(cur) ||
                    !['landscape', 'portrait'].every((o) => (cur as Bag)[o] === null || (cur as Bag)[o] === undefined || kc[o] !== null))) return false;
                if (nm === undefined) return true;
                return Object.keys(kept).length === Object.keys(nm).length && Object.keys(nm).every((k) => {
                    const e = nm[k] as Bag, c = kept[k.trim()];
                    return !!c && ['landscape', 'portrait'].every((o) => e[o] === null || e[o] === undefined || (c as Bag)[o] !== null);
                });
            };
            const T1 = { controls: { split: { cx: 0.5, cy: '0.25' } } }, many: Bag = {};
            for (let i = 0; i < 13; i++) many['L' + i] = { landscape: T1 };
            const stS2 = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/modules/smalltools.js'), 'utf8'), 'smalltools.js');
            const radClean = vm.runInContext('(function () {\nvar own = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };\n' +
                ['/isObj', '/HK_RE', '/RADIAL_MAX', '/RADIAL_SKIP', '/cleanRadial'].map((n) => stS2.symbol(n)).join('\n') + '\nreturn cleanRadial;\n})()', tab().t) as (raw: unknown) => string[];
            const gp3 = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/gamepad.js'), 'utf8'), 'gamepad.js');
            const padAction = vm.runInContext('(function () {\nvar hasOwn = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };\n' + gp3.symbol('OLD_ACTIONS') + '\n' + gp3.symbol('cleanAction') +
                '\nreturn cleanAction;\n})()', tab().t) as (a: unknown) => string | null;
            const contract: [string, unknown[], (v: unknown) => boolean][] = [
                ['lmHudLayouts', [{ v: 1, list: [{ name: 'A', c: {} }, { name: 'B' }] }, { v: 1, list: [null] }, { v: 1, list: [{ name: '  <>' }] }, { v: 1, list: [[1]] }, { v: 1, list: [{ name: 5 }] }, { v: 1, list: [] }],
                    (v) => { mem.set('lmHudLayouts', J(v)); heI.reset(); return heI.load().list.length === (v as { list: unknown[] }).list.length; }],
                ['lm-mobile-layouts', [{ v: 1, named: { One: { landscape: null } } }, { v: 1, named: { '': {} } }, { v: 1, named: { ['x'.repeat(30)]: {} } }, { v: 1, named: { Two: 5 } }, { v: 1, named: { constructor: {} } }, { v: 1, named: {} },
                    { v: 1, named: { Bad: { landscape: { controls: { split: { cx: 'bad', cy: 0.5 } } } } } }, { v: 1, named: { Good: { landscape: T1, portrait: null } } },
                    { v: 1, named: { Joy: { portrait: { controls: { joystick: { cx: 0.2, cy: 0.8 } } } } } }, { v: 1, named: { Joy: { portrait: { controls: { joystick: { cx: 0.2, cy: 0.8, w: 0.3, h: '0.4' } } } } } },
                    { v: 1, named: { Old: { landscape: { controls: { gone: { cx: 0.1, cy: 0.1 } } } } } }, { v: 1, named: { Mixed: { landscape: { controls: { gone: { cx: 0.1, cy: 0.1 }, feed: { cx: 0.9, cy: 0.9 } } } } } },
                    { v: 1, named: { A: { landscape: T1 }, ' A ': { portrait: T1 } } }, { v: 1, named: many }, { v: 1, named: { Arr: { landscape: [T1] } } },
                    { v: 1, current: { landscape: { controls: { split: { cx: 'bad', cy: 0.5 } } }, portrait: null }, named: {} }, { v: 1, current: { landscape: null, portrait: null }, named: {} },
                    { v: 1, current: { landscape: T1, portrait: { controls: { gone: { cx: 0.1, cy: 0.1 } } } } }, { v: 1, current: { portrait: T1 } }, { v: 1, current: 5, named: {} }, { v: 1, current: [T1] }],
                    keptWhole],
                ['lmRadialMenu', [{ v: 1, items: ['hk-split', 'hk-feed'] }, { v: 1, items: ['hk-radialMenu'] }, { v: 1, items: [5] }, { v: 1, items: ['split'] }, { v: 1, items: [] }],
                    (v) => radClean(v).length === (v as { items: unknown[] }).items.length],
                ['lmGamepad', [{ v: 1, map: { 0: 'hk-split', 1: 'split', 2: 'none', 3: 'menu' } }, { v: 1, map: { 0: 'boom' } }, { v: 1, map: { 0: 5 } }, { v: 1, map: {} }],
                    (v) => Object.values((v as { map: Bag }).map).every((a) => padAction(a) !== null)]
            ];
            const agree = contract.map(([k, cases, keeps]) => cases.map((v) => rule(k)(v) === keeps(v)).join(''));
            const tw = rule('lmThemeWorkshop'), bm = rule('lm-director-bookmarks'), mb = rule('lmMbProfileSlots');
            const TH = (id: string, theme: Bag): Bag => ({ v: 1, themes: [{ id, name: 'x', body: { theme } }] });
            const fixtures = [!tw({ v: 1, themes: [null] }), !tw(TH('BAD!', { mainColor: '#111111' })), !tw(TH('t1', {})), !tw(TH('t1', { nope: 1 })), tw(TH('t1', { mainColor: '#111111' })), tw({ v: 1, themes: [] }),
                !bm([{ x: 'a', y: 1 }]), !bm([{ x: 1, y: 2, zoom: 99 }]), !bm([{ x: 1, y: 2, vnr: 7 }]), bm([{ x: 1, y: 2 }]), bm([{ name: 'M', x: 1, y: 2, zoom: 0.5, vnr: 2 }]),
                !mb({ v: 1, slots: [1.5] }), !mb({ v: 1, slots: ['1'] }), mb({ v: 1, slots: [0, null, 2] })];
            const setK: string[] = [];
            xc.lmImportExtras({ lmThemeWorkshop: { v: 1, themes: [null] }, lmHudLayouts: { v: 1, list: [{ name: ' ' }] }, 'lm-mobile-layouts': { v: 1, named: { Bad: { landscape: { controls: { split: { cx: 'bad', cy: 0.5 } } } } } }, lmRadialMenu: { v: 1, items: ['hk-radialMenu'] },
                lmGamepad: { v: 1, map: { 0: 'boom' } }, 'lm-director-bookmarks': [{ x: 'a', y: 1 }], lmMbProfileSlots: { v: 1, slots: [1.5] }, lmSmallTools: { shot: { lb: true } } }, (k) => { setK.push(k); }, () => { }, undefined, () => null);
            const okIn: string[] = [];
            xc.lmImportExtras({ lmThemeWorkshop: { v: 1, themes: [] }, lmHudLayouts: { v: 1, list: [] }, 'lm-mobile-layouts': { v: 1, named: { Good: { landscape: T1, portrait: null } } }, lmRadialMenu: { v: 1, items: [] }, lmGamepad: { v: 1, map: { 0: 'split' } },
                'lm-director-bookmarks': [{ x: 1, y: 2 }], lmMbProfileSlots: { v: 1, slots: [null, 0] } }, (k) => { okIn.push(k); }, () => { }, undefined, () => null);
            let exported: Record<string, unknown> = {};
            try { exported = xc.lmExportExtras({ getItem: (k: string) => (k === 'lmThemeWorkshop' ? J({ v: 1, themes: [null] }) : null) }, true); } catch (e) { exported = {}; }
            rv['importEntries'] = {
                agree: agree.every((a) => !/false/.test(a)), fixtures: fixtures.every(Boolean), refusedAlone: J(setK) === J(['lmSmallTools']), emptyAndOlderIn: okIn.length === 7,
                exportUnchanged: J(exported['lmThemeWorkshop']) === J({ v: 1, themes: [null] }), touchControlsSame: ctlIds === edOwn.ids,
                /* #212 F03: the share code's count of kept named layouts is the real cleanStore's (up to its limit) on every
                 * touch case, and its limit is the editor's */
                touchKeptSame: (contract.filter(([k]) => k === 'lm-mobile-layouts')[0]![1] as Array<{ named: unknown }>).concat([{ named: { A: { landscape: T1 }, ' A ': {}, B: 5, C: {} } }])
                    .every((v) => Math.min((ctx as unknown as { lmTouchNamedKept(n: unknown): number }).lmTouchNamedKept(v.named), 12) === Object.keys(edClean(v).named).length) &&
                    (ctx as unknown as Bag)['LM_TOUCH_MAX_NAMED'] === 12 && Object.keys(edClean({ v: 1, named: many }).named).length === 12,
                touchRefused: !rule('lm-mobile-layouts')({ v: 1, named: { Bad: { landscape: { controls: { split: { cx: 'bad', cy: 0.5 } } } } } }) &&
                    !rule('lm-mobile-layouts')({ v: 1, named: many }) && !rule('lm-mobile-layouts')({ v: 1, named: { A: { landscape: T1 }, ' A ': { portrait: T1 } } }) &&
                    rule('lm-mobile-layouts')({ v: 1, named: { Good: { landscape: T1, portrait: null } } })
            };
            if (!rv['importEntries']['agree']) rv['importEntries']['agreeDetail_' + contract.map(([k], i) => k + ':' + agree[i]).join('|')] = false;
        }
        /* 3. the baseline is the text the load read; the hotkeys' rollback */
        {
            reset();
            mem.set('ogarioCommands', J(CMD0));
            const peer: Record<string, (o: Bag) => void> = {
                ogarioSettings: (o) => { o['showGrid'] = !D['showGrid']; },
                ogarioThemeSettings: (o) => { o[t2] = !T0[t2]; },
                ogarioHotkeys: (o) => { delete o['W']; o['F'] = 'hk-feed'; },
                ogarioCommands: (o) => { o['comm3'] = 'Peer'; }
            };
            const done: Record<string, boolean> = {}, get0 = store.getItem;
            /* the other tab writes right after this tab's load read each store */
            store.getItem = (k: string): string | null => {
                const v = get0(k), p = peer[k];
                if (p && !done[k] && v !== null) { done[k] = true; const o = JSON.parse(v) as Bag; p(o); mem.set(k, J(o)); }
                return v;
            };
            let A: ReturnType<typeof tab>;
            try { A = tab().load(); } finally { store.getItem = get0; }
            A.S['showMass'] = !D['showMass']; A.save(); A.T[t1] = !T0[t1]; A.saveTheme();
            delete A.t.hotkeys['N']; A.t.hotkeys['M'] = 'hk-new'; A.saveHk(); A.t.chatCommand['comm1'] = 'Mine'; A.saveCmd();
            const s = got('ogarioSettings'), th = got('ogarioThemeSettings'), h = got('ogarioHotkeys'), c = got('ogarioCommands');
            const baseline = s['showGrid'] === !D['showGrid'] && s['showMass'] === !D['showMass'] && th[t2] === !T0[t2] && th[t1] === !T0[t1] &&
                h['F'] === 'hk-feed' && !('W' in h) && h['M'] === 'hk-new' && c['comm3'] === 'Peer' && c['comm1'] === 'Mine';
            /* the binding commit's second write (the known commands) fails right after another tab wrote the bindings */
            reset();
            mem.set('ogarioHotkeysKnown', J(['hk-split']));
            const B = tab().load(), set0 = store.setItem, peerHk = J({ SPACE: 'hk-split', P: 'hk-feed', ENTER: 'hk-chatMessage', 'spec-messageKey': 'ENTER' });
            store.setItem = (k: string, v: string): void => { if (k === 'ogarioHotkeysKnown') { mem.set('ogarioHotkeys', peerHk); throw new Error('QuotaExceededError'); } set0(k, v); };
            delete B.t.hotkeys['N']; B.t.hotkeys['M'] = 'hk-new';
            let wrote = true;
            try { wrote = B.saveHk(); } finally { store.setItem = set0; }
            rv['baseline'] = { baseline, rollbackKeepsPeer: !wrote && mem.get('ogarioHotkeys') === peerHk };
        }
        /* 4. explicit replacements */
        {
            reset();
            const A = tab().load(), B = tab().load();
            delete B.t.hotkeys['W']; B.t.hotkeys['F'] = 'hk-feed'; B.saveHk();
            A.resetHk();
            const hotkeysReset = sameMap(got('ogarioHotkeys'), HK0);
            B.S['fpsLimit'] = 90; B.save();
            /* a preset (app-menu-build.js) sets fpsLimit to the value this tab has */
            fn<(n: string, k?: string[]) => void>(A, 'lmBagTouch')('ogarioSettings', ['fpsLimit']); A.S['showMass'] = !D['showMass']; A.save();
            const s = got('ogarioSettings');
            const gp2 = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/gamepad.js'), 'utf8'), 'gamepad.js');
            const gpC = '(function (window) {\nvar BUTTON_COUNT = 4, map = null, mapUnread = false;\nvar hasOwn = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };\nfunction storage() { return localStorage; }\n' +
                ['STORE_KEY', 'START', 'DEFAULT_MAP', 'OLD_ACTIONS'].map((n) => gp2.symbol(n)).join('\n') + '\n' + gp2.through('cleanAction', 'cleanMap') + '\n' + gp2.symbol('cleanConfig') + '\n' +
                gp2.through('load', 'save') + '\nreturn { load: load, save: save, map: function () { return map; }, set: function (i, a) { map[i] = a; },' +
                ' reset: function () { map = cleanMap(null); if (typeof lmBagTouch === "function") lmBagTouch(STORE_KEY); save(); } };\n})';
            type PadT = { load(): void; save(): boolean; map(): Bag; set(i: number, a: string): void; reset(): void };
            const padTab = (): PadT => (vm.runInContext(gpC, tab().t) as (w: unknown) => PadT)({ lmUtil: lsR });
            mem.set('lmGamepad', J({ v: 1, map: { 0: 'hk-split', 1: 'hk-feed', 2: 'none', 3: 'menu' } }));
            const PA = padTab(), PB = padTab(); PA.load(); PB.load();
            PB.set(0, 'hk-new'); PB.save(); PA.reset();
            const padReset = J(got('lmGamepad')) === J({ v: 1, map: PA.map() }) && got('lmGamepad')['map'] !== undefined && (got('lmGamepad')['map'] as Bag)['0'] !== 'hk-new' &&
                /resetMap: function \(temp\) \{\s*cancelHolds\(\);\s*map = cleanMap\(null\);[^}]*lmBagTouch\(STORE_KEY\)/.test(fs.readFileSync(path.join(root, 'LMexpress/engine/gamepad.js'), 'utf8'));
            const menuB = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-menu-build.js'), 'utf8'), twJs = fs.readFileSync(path.join(root, 'LMexpress/modules/themeworkshop.js'), 'utf8');
            const wired = /lmBagTouch\('ogarioSettings', keys\);\s*try \{\s*application\.saveSettings/.test(menuB) && /lmBagTouch\('ogarioSettings', Object\.keys\(snap\)\)/.test(menuB) &&
                /lmBagTouch\('ogarioThemeSettings', Object\.keys\(target\)\)/.test(twJs) && /lmBagTouch\('ogarioThemeSettings', p\.keys\)/.test(twJs);
            rv['explicit'] = { hotkeysReset, preset: s['fpsLimit'] === D['fpsLimit'] && s['showMass'] === !D['showMass'], padReset, wired };
        }
        /* 5. the history of a merged save */
        {
            reset();
            const calls: { bag: string; cur: Bag; base: Bag | null }[] = [];
            const A = tab(), B = tab();
            A.t['LM'] = { settings: { recordHistory(bag: string, cur: object, _c?: boolean, base?: object) { calls.push({ bag, cur: JSON.parse(J(cur)) as Bag, base: base ? JSON.parse(J(base)) as Bag : null }); } } };
            A.load(); B.load();
            B.S['fpsLimit'] = 90; B.save(); B.T[tCol] = '#654321'; B.saveTheme();
            A.S['showMass'] = !D['showMass']; A.save(); A.T[t1] = !T0[t1]; A.saveTheme();
            const last = (bag: string) => calls.filter((c) => c.bag === bag).pop();
            const diff = (c: { cur: Bag; base: Bag | null } | undefined): string[] | null => c && c.base ? Object.keys(c.cur).filter((k) => J(c.cur[k]) !== J(c.base![k])) : null;
            const sc = last('ogarioSettings'), tc = last('ogarioThemeSettings');
            rv['history'] = {
                settings: J(diff(sc)) === J(['showMass']) && !!sc && sc.cur['fpsLimit'] === 90,
                theme: J(diff(tc)) === J([t1]) && !!tc && tc.cur[tCol] === '#654321'
            };
        }
        /* 6. the Theme Workshop, the Practice records and the Director */
        {
            const twS = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/modules/themeworkshop.js'), 'utf8'), 'themeworkshop.js');
            const twCode = '(function (W) {\nvar own = Object.prototype.hasOwnProperty, KEY_STORE = \'lmThemeWorkshop\', MAX_STORE_CHARS = 1e6, MAX_THEMES = 30, storeUnread = false;\n' +
                'function cleanStore(raw) { var l = raw && Array.isArray(raw.themes) ? raw.themes : []; return { v: 1, themes: l.filter(function (e) { return e && typeof e.id === "string"; }) }; }\nfunction fitStore() { return true; }\n' +
                'function store() { return W.localStorage; }\nfunction writeText(k, t) { try { W.localStorage.setItem(k, t); return true; } catch (e) { return false; } }\n' +
                twS.through('/loadStore', 'saveStore') + '\nreturn { load: loadStore, save: saveStore };\n})';
            type TwSt = { v: number; themes: Bag[] };
            type TwT = { load(): TwSt; save(st: TwSt): string };
            const twTab = (): TwT => (vm.runInContext(twCode, tab().t) as (w: unknown) => TwT)({ lmUtil: lsR, localStorage: store });
            const E = (id: string, name: string): Bag => ({ id, name, body: { theme: { mainColor: '#111111' } } });
            const ids = (): string => (got('lmThemeWorkshop') as unknown as TwSt).themes.map((e) => String(e['id']) + ':' + String(e['name'])).join(',');
            reset(); mem.set('lmThemeWorkshop', J({ v: 1, themes: [E('t1', 'One'), E('t2', 'Two')] }));
            const A = twTab(), B = twTab();
            /* an action read the store and waits for a confirmation; the other tab saves a theme meanwhile */
            const stA = A.load(), stB = B.load();
            stB.themes.unshift(E('t3', 'Three')); B.save(stB);
            stA.themes[0]!['name'] = 'One!'; A.save(stA);
            const kept = ids() === 't3:Three,t1:One!,t2:Two';
            const stA2 = A.load(), stB2 = B.load();
            stB2.themes.unshift(E('t4', 'Four')); B.save(stB2);
            stA2.themes = stA2.themes.filter((e) => e['id'] !== 't2'); A.save(stA2);
            const deleted = ids() === 't4:Four,t3:Three,t1:One!';
            const st = A.load(); st.themes.unshift(E('t5', 'Five')); A.save(st);
            rv['themeWorkshop'] = { kept, deleted, oneTab: mem.get('lmThemeWorkshop') === J(st) };
            /* the Practice records: a finished run is recorded over the store read again (finished: loadStore(true)) */
            const prS2 = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/modules/practice.js'), 'utf8'), 'practice.js');
            const prJs = fs.readFileSync(path.join(root, 'LMexpress/modules/practice.js'), 'utf8');
            const prCode = '(function (window, S) {\nvar KEY_CFG = \'lmPracticeCfg\', KEY_STORE = \'lmPracticeStore\', cfgUnread = false, storeUnread = false;\n' + prS2.through('loadCfg', 'saveStore') + '\nreturn { load: loadStore, save: saveStore };\n})';
            type PrSt = { v: number; best: Record<string, { s: number }>; hist: Bag[] };
            const prSim = { validateStore: (o: unknown): PrSt => (o && typeof o === 'object' && (o as Bag)['v'] === 1 ? JSON.parse(J(o)) as PrSt : { v: 1, best: {}, hist: [] }), emptyStore: (): PrSt => ({ v: 1, best: {}, hist: [] }) };
            const fresh = /S\.recordRun\(loadStore\(true\)/.test(prJs);
            const prTab = () => (vm.runInContext(prCode, tab().t) as (w: unknown, s: unknown) => { load(f?: boolean): PrSt; save(st: PrSt): boolean })({ lmUtil: lsR }, prSim);
            /* a run as finished() records it (S.recordRun over the store it is given) */
            const run = (p: ReturnType<typeof prTab>, k: string, sc: number) => { const st = prSim.validateStore(p.load(fresh)); if (!st.best[k] || sc > st.best[k]!.s) st.best[k] = { s: sc }; st.hist.push({ k, s: sc }); return p.save(st); };
            reset();
            const PA = prTab(), PB = prTab(); PA.load(); PB.load();
            run(PB, 'ffa|1|1', 50); const savedA = run(PA, 'ffa|2|2', 70); run(PB, 'ffa|1|1', 40);
            const pr = got('lmPracticeStore') as unknown as PrSt;
            rv['practice'] = { records: savedA && pr.best['ffa|1|1']?.s === 50 && pr.best['ffa|2|2']?.s === 70 && pr.hist.length === 3, fresh,
                told: /if \(!saveStore\(res\.store\)/.test(prJs) };
            /* the Director: its read / write of the configuration (per field), the watch list (per nick) and the bookmarks (per bookmark) */
            const drS = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/modules/director.js'), 'utf8'), 'director.js');
            let drMerge = true;
            try { drS.symbol('/listMerge'); } catch (e) { drMerge = false; }
            const drCode = '(function (W) {\nvar unread = {}, KEY_CFG = \'lm-director\', KEY_MARKS = \'lm-director-bookmarks\', KEY_WATCH = \'lm-director-watch\';\n' +
                'function isRec(v) { return !!v && typeof v === "object"; }\nfunction parseJSON(r) { if (typeof r !== "string" || !r) return null; try { return JSON.parse(r); } catch (e) { return null; } }\n' +
                'function parseWatch(v) { return Array.isArray(v) ? v.filter(function (n) { return typeof n === "string" && n; }) : []; }\nfunction parseBookmarks(v) { return Array.isArray(v) ? v.filter(isRec) : []; }\n' +
                ['/read', '/write'].concat(drMerge ? ['/listMap', '/listRows', '/rowsOf', '/listMerge', '/noteRead'] : []).map((n) => drS.symbol(n)).join('\n') +
                '\nfunction note(k) { var r = read(k), v = parseJSON(r); if (k === KEY_WATCH) v = parseWatch(v); else if (k === KEY_MARKS) v = parseBookmarks(v); else v = isRec(v) ? v : {};' +
                (drMerge ? ' noteRead(k, r, v);' : '') + ' return v; }\nreturn { note: note, write: write };\n})';
            type DrT = { note(k: string): unknown; write(k: string, v: unknown): boolean };
            const drTab = (): DrT => (vm.runInContext(drCode, tab().t) as (w: unknown) => DrT)({ lmUtil: lsR, localStorage: store });
            reset();
            mem.set('lm-director', J({ dwellSec: 6, followMs: 250, hide: { bell: false } })); mem.set('lm-director-watch', J(['Ann', 'Bob'])); mem.set('lm-director-bookmarks', J([{ name: 'M', x: 1, y: 2, zoom: 0 }]));
            const DA = drTab(), DB = drTab();
            const ca = DA.note('lm-director') as Bag, cb = DB.note('lm-director') as Bag, wa = DA.note('lm-director-watch') as string[], wb = DB.note('lm-director-watch') as string[];
            const ma = DA.note('lm-director-bookmarks') as Bag[], mb = DB.note('lm-director-bookmarks') as Bag[];
            cb['followMs'] = 500; DB.write('lm-director', cb); ca['dwellSec'] = 9; DA.write('lm-director', ca);
            wb.push('Cid'); DB.write('lm-director-watch', wb); wa.splice(wa.indexOf('Bob'), 1); wa.push('Dee'); DA.write('lm-director-watch', wa);
            mb.push({ name: 'B', x: 5, y: 5, zoom: 0 }); DB.write('lm-director-bookmarks', mb); ma.push({ name: 'A', x: 9, y: 9, zoom: 0 }); DA.write('lm-director-bookmarks', ma);
            const dc = got('lm-director'), dw = JSON.parse(mem.get('lm-director-watch') || '[]') as string[], dm = JSON.parse(mem.get('lm-director-bookmarks') || '[]') as Bag[];
            const DC = drTab(); DC.note('lm-director'); const one = DC.note('lm-director-watch') as string[]; one.push('Eve'); DC.write('lm-director-watch', one);
            rv['director'] = {
                cfg: dc['followMs'] === 500 && dc['dwellSec'] === 9,
                watch: J(dw.slice().sort()) === J(['Ann', 'Cid', 'Dee']),
                marks: J(dm.map((b) => b['name']).sort()) === J(['A', 'B', 'M']),
                oneTab: mem.get('lm-director-watch') === J(one)
            };
        }
        check('#212 review: unknown keys stay (one tab and merged; retired ones go), the baseline is the text the load read, the hotkeys rollback keeps another tab\'s write, an explicit Reset / preset writes every row it set, a merged save records its history from the stored copy, and the Theme Workshop, the Practice records and the Director merge per theme / record / field / nick / bookmark',
            Object.keys(rv).every((k) => Object.values(rv[k]!).every(Boolean)), J(rv));
    }
    check('#212 two tabs: settings, theme and hotkeys changed in two tabs both stay, the same key is the last tab\'s, a refused read or write at any step loses nothing and writes no part, an older version\'s whole save then this one keeps both, a Restore elsewhere stays, one tab writes the same bytes; the same for the chat commands, the gamepad buttons, the touch preferences and the Practice configuration; the screenshot options per option; the HUD and touch control layouts per layout (a deletion stays, an active name whose layout is gone falls back to none)',
        Object.keys(r).every((k) => Object.values(r[k]).every(Boolean)), J(r));
    /* #212 fixture matrix (review 7650921217, developers/audit/storage.json fixtures): the effective state of the
     * settings, theme and hotkeys stores, run on the real load and save code. A fresh install reads the defaults;
     * an older version's store keeps its values (a legacy key folded, explicit false / 0 / '' kept, a removed and
     * a future key kept in the store); a load of a current store writes nothing, and a second load and save
     * change no byte (no duplication, no default over a stored value, no needless write). */
    {
        const fx: Record<string, unknown> = {};
        const snap = (): string => J(Array.from(mem.keys()).sort().map((k) => [k, mem.get(k)]));
        /* a fresh install: nothing stored */
        mem.clear(); failGet = failSet = false;
        const F = tab().load();
        const freshKeys = Array.from(mem.keys()).sort();
        const sKeys = Object.keys(D);
        fx['freshSettings'] = sKeys.every((k) => J(F.S[k]) === J(D[k]));
        fx['freshTheme'] = Object.keys(T0).every((k) => J(F.T[k]) === J(T0[k]));
        fx['freshWrites'] = freshKeys.indexOf('ogarioSettings') < 0 && freshKeys.indexOf('ogarioThemeSettings') < 0;
        /* an older version's store */
        const vol = Object.keys(D).filter((k) => k === 'volMaster')[0];
        const tStr = Object.keys(T0).filter((k) => typeof T0[k] === 'string' && T0[k] !== '' && F.t.lmThemeValue(k, '') === '')[0];
        const tBool = Object.keys(T0).filter((k) => typeof T0[k] === 'boolean' && F.t.lmThemeValue(k, !T0[k]) === !T0[k])[0];
        mem.clear();
        const oldS: Bag = { jellyPhisycs: false, showGrid: false, showMass: !D['showMass'], cameraSpeed: 3, lmFutureSetting: 'kept' };
        if (vol) oldS[vol] = 0;
        mem.set('ogarioSettings', J(oldS));
        const oldT: Bag = { lmFutureTheme: 7 };
        if (tStr) oldT[tStr] = '';
        if (tBool) oldT[tBool] = !T0[tBool];
        mem.set('ogarioThemeSettings', J(oldT));
        mem.set('ogarioHotkeys', J(HK0)); mem.set('ogarioHotkeysKnown', J(Object.keys(HK_CMDS)));
        const O = tab().load();
        fx['olderEffective'] = O.S['cellPhysicsMode'] === 'classic' && O.S['showGrid'] === false && O.S['showMass'] === !D['showMass'] &&
            (!vol || O.S[vol] === 0) && (!tStr || O.T[tStr] === '') && (!tBool || O.T[tBool] === !T0[tBool]) && O.t.hotkeys['SPACE'] === 'hk-split';
        O.S['showBgSectors'] = !D['showBgSectors']; O.save(); O.saveTheme();
        const s1 = got('ogarioSettings'), t1 = got('ogarioThemeSettings');
        fx['olderSaved'] = s1['showGrid'] === false && s1['cellPhysicsMode'] === 'classic' && (!vol || s1[vol] === 0) && s1['showBgSectors'] === !D['showBgSectors'] &&
            s1['lmFutureSetting'] === 'kept' && s1['cameraSpeed'] === 3 && t1['lmFutureTheme'] === 7 && (!tStr || t1[tStr] === '') && (!tBool || t1[tBool] === !T0[tBool]);
        /* repeated loads: a load of the current store writes nothing; a second load and save change no byte */
        const before = snap();
        const R = tab().load();
        fx['loadNoWrite'] = snap() === before;
        R.save(); R.saveTheme(); R.saveHk();
        fx['resaveSameBytes'] = snap() === before;
        const R2 = tab().load();
        fx['reloadSame'] = sKeys.every((k) => J(R2.S[k]) === J(R.S[k])) && Object.keys(T0).every((k) => J(R2.T[k]) === J(R.T[k])) && snap() === before;
        check('#212 fixture matrix: a fresh install reads the defaults and writes no settings or theme; an older version\'s store keeps its values (a legacy key folded, explicit false / 0 / \'\', a removed and a future key kept in the store); a load of a current store writes nothing and a second load and save change no byte',
            Object.values(fx).every((v) => v === true), J(Object.assign({ freshKeys, vol, tStr, tBool }, fx)));
    }
}

/* S10 #212: the persistence catalogue (developers/audit/storage.json) names every key, key family and
 * IndexedDB database the first-party sources use, with its one owner and its export / sync / sensitive
 * policy. A storage call whose key is a literal (or a key constant of its file) must name a listed key
 * or family; a file with storage calls on a computed key must be listed in dynamicAccess with the reason.
 * The policies agree with the trust boundaries: export "extras" is exactly LM_EXPORT_KEYS, "legend" the
 * legendSettings registry, sync both sync allowlists, and a sensitive entry is never exported or synced. */
if (groups.on()) {
    interface StorageEntry { key: string; owner: string; domain: string; export: string; sync?: boolean; sensitive?: boolean; status?: string; note?: string }
    interface StorageFamily { pattern: string; sample: string; owner: string; domain: string; export: string }
    const cat = JSON.parse(fs.readFileSync(path.join(root, 'developers/audit/storage.json'), 'utf8')) as { keys: StorageEntry[]; families: StorageFamily[]; dynamicAccess: Record<string, string> };
    const byKey = new Map(cat.keys.map((e) => [e.key, e]));
    const fams = cat.families.map((f) => ({ f, re: new RegExp(f.pattern) }));
    const listed = (k: string): boolean => byKey.has(k) || fams.some((x) => x.re.test(k));
    const tracked = childProcess.execSync('git ls-files', { cwd: root }).toString().split('\n').filter(Boolean);
    const trackedSet = new Set(tracked);
    /* first-party sources: TypeScript (not its generated .js), hand-written scripts and pages; not vendor
     * or vanilla Agar.io code, the native-app copies of the extension, mirrors, tools or tests */
    const EXCLUDE = /^(developers\/|LMexpress\/vendor\/|lib\/|agario\/|apps\/|ExampleScripts\/|graphify-out\/|quarantine\/|knowledge\/)|\.min\.js$/;
    const sources = tracked.filter((f) => !EXCLUDE.test(f) && !sourcePaths.isGeneratedCopy(f) && ((/\.ts$/.test(f) && !/\.d\.ts$/.test(f)) || (/\.js$/.test(f) && !trackedSet.has(f.replace(/\.js$/, '.ts'))) || /\.html?$/.test(f)));
    const CALL = /\b(getItem|setItem|removeItem|lsGet|lsSet|lsGetJson|lsSetJson|lsRead|lsWritable|readText)\s*\(\s*([^,)]+)/g;
    const CONST = /(?:\b(?:var|let|const)\s+|,\s*)([A-Za-z_$][\w$]*)\s*(?::\s*string\s*)?=\s*(['"])([^'"\n]{1,80})\2/g;
    const unlisted: string[] = [], dynUnlisted: string[] = [], used = new Set<string>(), dynSeen = new Set<string>();
    for (const f of sources) {
        const t = fs.readFileSync(path.join(root, f), 'utf8');
        if (!/Storage|lsGet|lsSet|lsRead|indexedDB/.test(t)) continue;
        const consts: Record<string, string> = {};
        let m: RegExpExecArray | null;
        CONST.lastIndex = 0;
        while ((m = CONST.exec(t))) if ((/key/i.test(m[1]) || /^[A-Z][A-Z0-9_]+$/.test(m[1])) && !(m[1] in consts)) consts[m[1]] = m[3];
        const found: string[] = [];
        CALL.lastIndex = 0;
        while ((m = CALL.exec(t))) {
            const a = m[2].trim(), lit = /^(['"`])([^'"`$]*)\1$/.exec(a);
            if (lit) found.push(lit[2]);
            else if (/^[A-Za-z_$][\w$]*$/.test(a) && consts[a] !== undefined) found.push(consts[a]);
            else { dynSeen.add(f); if (!Object.prototype.hasOwnProperty.call(cat.dynamicAccess, f) && dynUnlisted.indexOf(f) < 0) dynUnlisted.push(f); }
        }
        const BR = /\b(?:localStorage|sessionStorage)\s*\[\s*(['"])([^'"]+)\1\s*\]/g;
        while ((m = BR.exec(t))) found.push(m[2]);
        const PROP = /\b(?:localStorage|sessionStorage)\.(?!getItem|setItem|removeItem|clear|length|key\b)([A-Za-z_$][\w$]*)/g;
        while ((m = PROP.exec(t))) found.push(m[1]);
        const IDB = /indexedDB\.open\(\s*(?:[A-Za-z_$][\w$]*\s*\|\|\s*)?(['"])([^'"]+)\1/g;
        while ((m = IDB.exec(t))) found.push('idb:' + m[2]);
        for (const k of found) { used.add(k); if (!listed(k) && unlisted.indexOf(k + ' (' + f + ')') < 0) unlisted.push(k + ' (' + f + ')'); }
    }
    check('S10 storage: every literal storage key of the first-party sources is in developers/audit/storage.json (key or family)',
        unlisted.length === 0, J(unlisted));
    check('S10 storage: every file that reaches storage through a computed key is a reviewed entry of dynamicAccess',
        dynUnlisted.length === 0, J(dynUnlisted));
    const staleDyn = Object.keys(cat.dynamicAccess).filter((f) => !dynSeen.has(f));
    /* each entry's owner exists and still names it (a removed key leaves no stale entry) */
    const badOwner = cat.keys.filter((e) => !trackedSet.has(e.owner) || fs.readFileSync(path.join(root, e.owner), 'utf8').indexOf(e.key.replace(/^idb:/, '')) < 0).map((e) => e.key + ' (' + e.owner + ')')
        .concat(cat.families.filter((x) => !trackedSet.has(x.owner) || fs.readFileSync(path.join(root, x.owner), 'utf8').indexOf(x.sample) < 0).map((x) => x.pattern));
    check('S10 storage: each entry\'s owner is a tracked source that still names it; no dynamicAccess entry is stale',
        badOwner.length === 0 && staleDyn.length === 0, J({ badOwner, staleDyn }));
    const ioSrc = fs.readFileSync(path.join(root, 'LMexpress/modules/settings/settings-io.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ');
    const frameSrc = fs.readFileSync(path.join(root, 'LMexpress/modules/settings/settings-sync-frame.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ');
    const arr = (src: string, name: string): string[] => {
        const a = new RegExp('var ' + name + '\\s*=\\s*\\[([\\s\\S]*?)\\];').exec(src);
        return a ? (a[1].match(/'[^']*'/g) || []).map((q) => q.slice(1, -1)) : ['<' + name + ' not found>'];
    };
    const sortJ = (a: string[]): string => J(a.slice().sort());
    const syncCat = cat.keys.filter((e) => e.sync).map((e) => e.key);
    const syncIo = arr(ioSrc, 'SYNC_ALLOW_KEYS'), syncFrame = arr(frameSrc, 'SYNC_KEYS');
    const exportKeys = (ctx as unknown as { LM_EXPORT_KEYS: Array<{ key: string }> }).LM_EXPORT_KEYS.map((e) => e.key);
    const extrasCat = cat.keys.filter((e) => e.export === 'extras').map((e) => e.key);
    const mapped = (/var MAPPED_KEYS\s*=\s*\[([\s\S]*?)\];/.exec(ioSrc) || ['', ''])[1].match(/ls:\s*'[^']*'/g) || [];
    const legendIo = arr(ioSrc, 'SIMPLE_KEYS').concat(mapped.map((q) => q.replace(/^ls:\s*'|'$/g, '')));
    const legendCat = cat.keys.filter((e) => e.export === 'legend' || e.export === 'legend-import').map((e) => e.key);
    const webhooks = Object.keys(JSON.parse('{' + ((/var WEBHOOK_KEYS[^=]*=\s*\{([^}]*)\}/.exec(ioSrc) || ['', ''])[1]).replace(/(\w+)\s*:/g, '"$1":') + '}') as Record<string, number>);
    const importOnly = cat.keys.filter((e) => e.export === 'legend-import').map((e) => e.key);
    const policy = {
        sync: sortJ(syncCat) === sortJ(syncIo) && sortJ(syncIo) === sortJ(syncFrame),
        extras: sortJ(extrasCat) === sortJ(exportKeys),
        legend: sortJ(legendCat) === sortJ(legendIo) && sortJ(importOnly) === sortJ(webhooks),
        sensitive: cat.keys.filter((e) => e.sensitive && (e.sync || (e.export !== 'no' && e.export !== 'legend-import'))).length === 0,
        families: cat.families.every((x) => x.export === 'no' || x.export === 'legend')
    };
    check('S10 storage policy: sync = both sync allowlists, extras = LM_EXPORT_KEYS, legend = the legendSettings registry (webhooks import-only), nothing sensitive exported or synced',
        Object.values(policy).every(Boolean), J({ policy, syncCat, syncIo, syncFrame, extrasCat, exportKeys, legendCat, legendIo, webhooks }));
}

/* #212 import boundary: an LM_EXPORT_KEYS value without the fields its owner needs (need) is refused for
 * that key alone before anything is written; the other keys of the import go in, a well-formed value of
 * every key goes in, and a stored value exported goes back in unchanged */
if (groups.on()) {
    const xc = ctx as unknown as { LM_EXPORT_KEYS: Array<{ key: string; need?: Record<string, unknown> }>; lmImportExtras(src: Record<string, unknown>, set: (k: string, t: string) => void, remove: (k: string) => void, step?: (k: string) => void, get?: (k: string) => string | null): void };
    const run = (src: Record<string, unknown>): { set: Record<string, unknown>; removed: string[] } => {
        const set: Record<string, unknown> = {}, removed: string[] = [];
        xc.lmImportExtras(src, (k, t) => { set[k] = JSON.parse(k === 'prefix' || k === 'lang' ? J(t) : t); }, (k) => { removed.push(k); }, undefined, () => null);
        return { set, removed };
    };
    const good: Record<string, unknown> = {
        lmGamepad: { v: 1, map: { 0: 'hk-split' } }, lmHudLayouts: { v: 1, active: '', list: [], prefs: { snap: true, grid: 0 } }, lmThemeWorkshop: { v: 1, themes: [] },
        lmAnalyticsGoals: { v: 1, day: '', daily: [], custom: [], done: {} }, lmRadialMenu: { v: 1, items: ['hk-split'] }, lmSkinCollections: { items: {} },
        lmSmallTools: { shot: { fmt: 'png' } }, lmNotificationPrefs: { muted: { chat: true } }, lmMbProfileSlots: { v: 1, slots: [0, 1] },
        lmPracticeStore: { v: 1, best: {} }
    };
    const withNeed = xc.LM_EXPORT_KEYS.filter((e) => e.need).map((e) => e.key).sort();
    const allGood = run(good);
    const bad = run({ lmThemeWorkshop: { v: 1, themes: 'x' }, lmGamepad: { v: 1, map: { 0: 'hk-split' } }, lmAnalyticsGoals: { v: 2 }, lmRadialMenu: { v: 1, items: {} },
        lmNotificationPrefs: { muted: 5 }, lmMbProfileSlots: { v: 1 }, lmSmallTools: { shot: [] }, lmHudLayouts: { list: null }, lmSkinCollections: { items: [] } });
    const cases = {
        needed: J(withNeed) === J(Object.keys(good).sort()),
        goodIn: J(Object.keys(allGood.set).sort()) === J(Object.keys(good).sort()) && J(allGood.set['lmGamepad']) === J(good['lmGamepad']),
        badOut: J(Object.keys(bad.set)) === J(['lmGamepad']) && J(bad.removed) === J(['lmPresetUndo'])
    };
    check('#212 import boundary: a LM_EXPORT_KEYS value without the fields its owner needs is refused for that key alone (the others go in; well-formed values of every key go in)',
        Object.values(cases).every(Boolean), J({ cases, withNeed, good: Object.keys(allGood.set), bad }));
}

/* #212 portability (owner decision 2026-12-12): the Director's watch list, the chosen special effect and the
 * Practice bests go with the settings export (LM_EXPORT_KEYS) and come back in an import; the Practice run
 * history stays on the device; an older export without them leaves the device's own; a value the owner
 * cannot use is refused for its key alone; a damaged stored one is left out of the export (lax) and the
 * export still works */
if (groups.on()) {
    const xc = ctx as unknown as { lmExportExtras(ls: { getItem(k: string): string | null }, strict?: boolean): Record<string, unknown>;
        lmImportExtras(src: Record<string, unknown>, set: (k: string, t: string) => void, remove: (k: string) => void, step?: (k: string) => void, get?: (k: string) => string | null): void };
    const store = (o: Record<string, string>) => ({ m: o, getItem(k: string): string | null { return Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null; } });
    const watch = ['Alice', 'Bob \u30c4'], spfx = 'Byzantium;LegendClan';
    const best = { 'ffa|1|2': { s: 120, t: 1765500000000, ok: true, d: 0, g: [] } };
    const a = store({ 'lm-director-watch': J(watch), isActualUsingSpecialEffectsSkin: spfx, lmPracticeStore: J({ v: 1, best, hist: [{ k: 'ffa|1|2', s: 120, t: 1, ok: true }] }) });
    const out = JSON.parse(J(xc.lmExportExtras(a, true))) as Record<string, unknown>;
    const exported = J(out['lm-director-watch']) === J(watch) && out['isActualUsingSpecialEffectsSkin'] === spfx && J(out['lmPracticeStore']) === J({ v: 1, best });
    /* into another device, with its own run history and other values */
    const b = store({ lmPracticeStore: J({ v: 1, best: {}, hist: [{ k: 'ffa|9|9', s: 3, t: 2, ok: false }] }), 'lm-director-watch': J(['Old']) });
    const imp = (src: Record<string, unknown>, st: { m: Record<string, string>; getItem(k: string): string | null }) => {
        const set: string[] = [];
        xc.lmImportExtras(src, (k, t) => { st.m[k] = t; set.push(k); }, () => { }, undefined, (k) => st.getItem(k));
        return set;
    };
    imp(out, b);
    const bp = JSON.parse(b.m['lmPracticeStore']) as { v: number; best: unknown; hist: unknown[] };
    const roundTrip = b.m['lm-director-watch'] === J(watch) && b.m['isActualUsingSpecialEffectsSkin'] === spfx && J(bp.best) === J(best) && bp.v === 1 &&
        J(bp.hist) === J([{ k: 'ffa|9|9', s: 3, t: 2, ok: false }]);
    /* an older export (none of the three): the device keeps its own */
    const c = store({ 'lm-director-watch': J(['Kept']), isActualUsingSpecialEffectsSkin: 'SantaHat', lmPracticeStore: J({ v: 1, best, hist: [] }) });
    const oldSet = imp({ lmGamepad: { v: 1, map: { 0: 'hk-split' } } }, c);
    const oldKept = J(oldSet) === J(['lmGamepad']) && c.m['lm-director-watch'] === J(['Kept']) && c.m['isActualUsingSpecialEffectsSkin'] === 'SantaHat';
    /* values the owners cannot use: refused for their key alone (the device keeps its own) */
    const d = store({ 'lm-director-watch': J(['Kept']), isActualUsingSpecialEffectsSkin: 'SantaHat', lmPracticeStore: J({ v: 1, best, hist: [] }) });
    const dBefore = J(d.m);
    const badSet = imp({ 'lm-director-watch': ['ok', 5], isActualUsingSpecialEffectsSkin: '<b>x</b>', lmPracticeStore: { v: 1, best: { k: { t: 1 } } } }, d);
    const badRefused = J(badSet) === J([]) && J(d.m) === dBefore &&
        J(imp({ 'lm-director-watch': ['   '], lmPracticeStore: { v: 2, best: {} } }, d)) === J([]);
    /* damaged stored values: left out of the export, which still works */
    let threw = '';
    let laxOut: Record<string, unknown> = {};
    try { laxOut = xc.lmExportExtras(store({ 'lm-director-watch': '{', isActualUsingSpecialEffectsSkin: 'not an effect!', lmPracticeStore: J({ v: 1, best: { k: null } }) }), true); } catch (e) { threw = String(e); }
    const lax = !threw && !('lm-director-watch' in laxOut) && !('isActualUsingSpecialEffectsSkin' in laxOut) && !('lmPracticeStore' in laxOut);
    const cases = { exported, roundTrip, oldKept, badRefused, lax };
    check('#212 portability: the Director watch list, the chosen special effect and the Practice bests are exported and imported (the run history stays on the device); an older export keeps the device\'s; an unusable value is refused for its key alone; a damaged stored one is left out and the export still works',
        Object.values(cases).every(Boolean), J({ cases, out, b: b.m, threw }));
}

/* #212 HUD pictures and titles in the theme (owner decision 2026-12-12): the real loadThemeSettings /
 * saveThemeSettings / _lmHudFold / _lmHudKeep / _lmHudSet / setHudPictures over one storage. An older user's
 * own keys (minimapbckimg, leadbimg, teambimg, canvasbimg, leadbtext, teambtext) are folded into the theme
 * unchanged and saved there, the own keys stay; a preset (theme values set, then saved) shows them and
 * writes the own keys for older versions; the export (defaultSettings) carries them; an older version's
 * later change of an own key wins at the next load; a value the theme does not take stays in its own key
 * and no theme save writes over it; a preview shows them without writing anything. */
if (groups.on()) {
    const mem = new Map<string, string>();
    /* #212 F05: keys whose write (failW) or read (failR) is refused */
    const failW = new Set<string>(), failR = new Set<string>();
    const store = { getItem: (k: string): string | null => { if (failR.has(k)) throw new Error('SecurityError'); return mem.has(k) ? mem.get(k)! : null; },
        setItem: (k: string, v: string): void => { if (failW.has(k)) throw new Error('QuotaExceededError'); mem.set(k, String(v)); }, removeItem: (k: string): void => { mem.delete(k); } };
    type Bag = Record<string, unknown>;
    const shownCalls: string[] = [];
    const tab = () => {
        const t = { console: { warn() { }, log() { }, error() { } }, JSON, Math, Date, Object, Array, Number, String, isFinite, setTimeout() { return 0; }, clearTimeout() { } } as unknown as vm.Context & { defaultSettings: Bag };
        Object.assign(t, hostHelpers.hostHelpers());
        t['window'] = t; t['localStorage'] = store; t['ogario'] = {};
        t['LM'] = { theme: { hudApply: (k: string, v: string) => { shownCalls.push(k + '=' + v); } } };
        vm.createContext(t);
        t['lmUtil'] = testHelpers.realLmUtil(store);
        [mainAst.span('readLocalStorageJSON'), mainAst.span('themePresets', 'defaultSettings'), mainAst.span('defaultSettings', 'cimg2'),
            mainAst.span('defaultmapsettings', 'profiles')].forEach((code) => vm.runInContext(code, t));
        const St = vm.runInContext('({\n' + ['loadThemeSettings', 'saveThemeSettings', '_lmHudFold', '_lmHudKeep', '_lmHudSet', 'setHudPictures'].map((n) => mainAst.symbol(n)).join(',\n') +
            ',\n_lmHudKept: null, _lmHudUnread: null, _lmHudShown: null, _lmThemeLoadPending: true })', t) as { loadThemeSettings(): void; saveThemeSettings(): void; _lmHudSet(k: string, v: string): void; setHudPictures(): void };
        St.loadThemeSettings();
        return { St, ds: t.defaultSettings };
    };
    const stored = (): Bag => JSON.parse(mem.get('ogarioThemeSettings') || '{}') as Bag;
    const LEAD = 'https://i.imgur.com/lead.png', SCREEN = 'data:image/png;base64,iVBORw0KGgo=';
    /* an older user: a theme without the new values and the own keys of an older version */
    mem.set('ogarioThemeSettings', J({ mainColor: '#123456' }));
    mem.set('leadbimg', LEAD); mem.set('leadbtext', 'My Clan'); mem.set('canvasbimg', SCREEN); mem.set('teambimg', 'null');
    /* the settings import of before 2026 wrote 'undefined' for a field the imported file did not have: empty,
     * not folded into the theme (it was saved there and exported as the picture address and title "undefined") */
    mem.set('minimapbckimg', 'undefined'); mem.set('teambtext', 'undefined');
    const ownBefore = J(['leadbimg', 'leadbtext', 'canvasbimg', 'teambimg', 'minimapbckimg'].map((k) => mem.get(k)));
    const a = tab();
    const st1 = stored();
    const folded = a.ds['hudLeaderboardImage'] === LEAD && a.ds['hudLeaderboardTitle'] === 'My Clan' && a.ds['hudScreenImage'] === SCREEN && a.ds['hudTeamboardImage'] === '' && a.ds['hudMinimapImage'] === '' && a.ds['hudTeamboardTitle'] === '' &&
        st1['hudMinimapImage'] !== 'undefined' && st1['hudTeamboardTitle'] !== 'undefined' && st1['hudLeaderboardImage'] === LEAD && st1['hudLeaderboardTitle'] === 'My Clan' && st1['hudScreenImage'] === SCREEN && st1['mainColor'] === '#123456' &&
        J(['leadbimg', 'leadbtext', 'canvasbimg', 'teambimg', 'minimapbckimg'].map((k) => mem.get(k))) === ownBefore;
    /* a reload: the same values, nothing written */
    const textBefore = mem.get('ogarioThemeSettings');
    const a2 = tab();
    const reloadSame = a2.ds['hudLeaderboardImage'] === LEAD && a2.ds['hudLeaderboardTitle'] === 'My Clan' && mem.get('ogarioThemeSettings') === textBefore;
    /* a preview (theme values set and shown, never saved): shown, nothing written */
    shownCalls.length = 0;
    a2.ds['hudMinimapImage'] = 'https://i.imgur.com/preview.png';
    a2.St.setHudPictures();
    a2.ds['hudMinimapImage'] = '';
    a2.St.setHudPictures();
    const preview = J(shownCalls) === J(['minimapbckimg=https://i.imgur.com/preview.png', 'minimapbckimg=']) && mem.get('minimapbckimg') === 'undefined' && mem.get('ogarioThemeSettings') === textBefore;
    /* a preset: its values set, shown and saved; the own keys follow (older versions read them) */
    shownCalls.length = 0;
    const TEAM = 'https://i.imgur.com/team.png';
    a2.ds['hudTeamboardImage'] = TEAM; a2.ds['hudLeaderboardTitle'] = 'Preset';
    a2.St.setHudPictures();
    a2.St.saveThemeSettings();
    const preset = J(shownCalls.sort()) === J(['leadbtext=Preset', 'teambimg=' + TEAM]) && mem.get('teambimg') === TEAM && mem.get('leadbtext') === 'Preset' &&
        mem.get('leadbimg') === LEAD && mem.get('canvasbimg') === SCREEN && stored()['hudTeamboardImage'] === TEAM && stored()['hudLeaderboardTitle'] === 'Preset';
    /* the export (the theme part is defaultSettings) carries them */
    const exp = JSON.parse(J(a2.ds)) as Bag;
    const exported = exp['hudTeamboardImage'] === TEAM && exp['hudLeaderboardImage'] === LEAD && exp['hudLeaderboardTitle'] === 'Preset' && exp['hudScreenImage'] === SCREEN;
    /* an older version changes an own key later: it wins at the next load */
    mem.set('leadbimg', 'https://i.imgur.com/newer.png');
    const a3 = tab();
    const olderWins = a3.ds['hudLeaderboardImage'] === 'https://i.imgur.com/newer.png' && stored()['hudLeaderboardImage'] === 'https://i.imgur.com/newer.png';
    /* a field edited (hud-bg.js wrote its own key, then _lmHudSet): the theme follows and is saved */
    mem.set('teambtext', 'Typed');
    a3.St._lmHudSet('teambtext', 'Typed');
    const field = a3.ds['hudTeamboardTitle'] === 'Typed' && stored()['hudTeamboardTitle'] === 'Typed' && mem.get('teambtext') === 'Typed';
    /* a picture the theme does not take (a large data: picture): its own key keeps it through loads and saves */
    const BIG = 'data:image/png;base64,' + 'A'.repeat(9000);
    mem.set('canvasbimg', BIG);
    const a4 = tab();
    a4.ds['mainColor'] = '#654321';
    a4.St.saveThemeSettings();
    a4.St._lmHudSet('canvasbimg', BIG);
    const big = a4.ds['hudScreenImage'] === '' && stored()['hudScreenImage'] === '' && mem.get('canvasbimg') === BIG && tab().ds['hudScreenImage'] === '' && mem.get('canvasbimg') === BIG;
    /* #212 F05: the theme and the own keys are committed together. A refused own-key write: the save throws, nothing of it
     * stays (the own keys written before it are put back, the theme is not written), and a reload shows the old title,
     * not a mix; a refused theme write after the own keys: they are put back; an own key whose read was refused at the
     * load and is still there: the save is refused (never written over unread); once it reads as not there it is
     * written; an explicit clear ('') reaches the own key */
    const thr = (f: () => void): boolean => { try { f(); return false; } catch (e) { return true; } };
    mem.set('leadbtext', 'old'); mem.set('teambtext', 'oldT');
    const f1 = tab();
    const themeBefore = mem.get('ogarioThemeSettings');
    f1.ds['hudTeamboardTitle'] = 'newT'; f1.ds['hudLeaderboardTitle'] = 'new';
    failW.add('leadbtext');
    const aliasRefused = thr(() => f1.St.saveThemeSettings());
    failW.delete('leadbtext');
    const f05alias = aliasRefused && mem.get('ogarioThemeSettings') === themeBefore && mem.get('leadbtext') === 'old' && mem.get('teambtext') === 'oldT' &&
        tab().ds['hudLeaderboardTitle'] === 'old' && tab().ds['hudTeamboardTitle'] === 'oldT';
    const f2 = tab();
    f2.ds['hudLeaderboardTitle'] = 'new';
    failW.add('ogarioThemeSettings');
    const themeRefused = thr(() => f2.St.saveThemeSettings());
    failW.delete('ogarioThemeSettings');
    const f05theme = themeRefused && mem.get('leadbtext') === 'old' && tab().ds['hudLeaderboardTitle'] === 'old';
    /* the same tab saves again once storage takes it: both are written */
    f2.St.saveThemeSettings();
    const f05retry = mem.get('leadbtext') === 'new' && stored()['hudLeaderboardTitle'] === 'new' && tab().ds['hudLeaderboardTitle'] === 'new';
    /* #212 review 7657333880: a refused theme write and a refused put-back: the save throws (the player is told), the
     * own key keeps the new value, the next load folds it in and shows it with the theme (no mix); the next save of the
     * same tab does not write the own key again */
    const fc = tab();
    fc.ds['hudLeaderboardTitle'] = 'both';
    const fcStore = store.setItem;
    let fcSets = 0;
    failW.add('ogarioThemeSettings');
    store.setItem = (k: string, v: string): void => { if (k === 'leadbtext' && v !== 'both') throw new Error('QuotaExceededError'); fcStore(k, v); };
    const comboThrows = thr(() => fc.St.saveThemeSettings());
    store.setItem = (k: string, v: string): void => { if (k === 'leadbtext') fcSets++; fcStore(k, v); };
    failW.delete('ogarioThemeSettings');
    const comboAlias = mem.get('leadbtext') === 'both' && stored()['hudLeaderboardTitle'] === 'new';
    fc.St.saveThemeSettings();
    const comboRetry = fcSets === 0 && stored()['hudLeaderboardTitle'] === 'both';
    store.setItem = fcStore;
    mem.set('ogarioThemeSettings', J(Object.assign(stored(), { hudLeaderboardTitle: 'new' })));
    const fcLoad = tab();
    const f05combined = comboThrows && comboAlias && comboRetry && fcLoad.ds['hudLeaderboardTitle'] === 'both' && stored()['hudLeaderboardTitle'] === 'both';
    mem.set('leadbtext', 'new'); mem.set('ogarioThemeSettings', J(Object.assign(stored(), { hudLeaderboardTitle: 'new' })));
    failR.add('leadbtext');
    const f3 = tab();
    failR.delete('leadbtext');
    f3.ds['hudLeaderboardTitle'] = 'other';
    const f05unread = thr(() => f3.St.saveThemeSettings()) && mem.get('leadbtext') === 'new' && stored()['hudLeaderboardTitle'] === 'new';
    mem.delete('leadbtext');
    f3.St.saveThemeSettings();
    const f05unreadGone = mem.get('leadbtext') === 'other' && stored()['hudLeaderboardTitle'] === 'other';
    const f4 = tab();
    f4.ds['hudLeaderboardTitle'] = '';
    f4.St.saveThemeSettings();
    const f05clear = mem.get('leadbtext') === '' && stored()['hudLeaderboardTitle'] === '' && tab().ds['hudLeaderboardTitle'] === '';
    const cases = { folded, reloadSame, preview, preset, exported, olderWins, field, big, f05alias, f05theme, f05retry, f05combined, f05unread, f05unreadGone, f05clear };
    check('#212 HUD pictures and titles in the theme: an older user\'s own keys are folded in unchanged (own keys kept), a reload writes nothing, a preview writes nothing, a preset shows them and writes the own keys, the export carries them, an older version\'s later change wins, a field edit follows, a picture the theme does not take stays in its own key; F05: the theme and the own keys are committed together (a refused own-key or theme write leaves neither, a reload shows no mix; an unread own key is not written over; an explicit clear reaches the own key)',
        Object.values(cases).every(Boolean), J({ cases, st1, shownCalls }));
    /* the same stored 'undefined' in the fields and the HUD pictures: the picture fields (pic1url... and the HUD
     * ones) were filled with it and their setters asked the site for /undefined at every load */
    const initJs = fs.readFileSync(path.join(root, 'LMexpress', 'modules', 'boot', 'init.js'), 'utf8');
    const hudJs = fs.readFileSync(path.join(root, 'LMexpress', 'modules', 'theme', 'hud-bg.js'), 'utf8');
    check('#212 old import: a stored \'undefined\' fills no field (init.js) and shows no HUD picture (hud-bg.js hudBgSaved)',
        initJs.indexOf("el.value = storedVal && storedVal !== 'null' && storedVal !== 'undefined' ? storedVal : '';") >= 0 &&
        hudJs.indexOf("return v && v !== 'null' && v !== 'undefined' ? v : '';") >= 0);
}

/* #212 bounded raw backup (owner decision 2026-12-12): before an owner replaces a stored value it could not
 * parse or that failed its check, lmUtil.lsKeepBroken keeps one raw copy '<key>.lmBroken' = { t, n, raw }
 * (raw at most 65536 characters). The real Practice loadStore / saveStore and the core's readLocalStorageJSON
 * run over one storage: the original bytes survive the save, a second malformed value replaces the copy, the
 * same text writes nothing again, and a full storage for the copy does not stop the owner's own save. */
if (groups.on()) {
    const mem: Record<string, string> = {};
    let quotaBroken = false, writes = 0;
    const ls = {
        getItem(k: string): string | null { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
        setItem(k: string, v: string): void { if (quotaBroken && /\.lmBroken$/.test(k)) throw new Error('QuotaExceededError'); writes++; mem[k] = String(v); },
        removeItem(k: string): void { delete mem[k]; }
    };
    const bctx: Record<string, unknown> = { localStorage: ls, Intl, Reflect, Object, JSON, Math, Number, String, TypeError, Date, console: { warn() { } } };
    bctx['window'] = bctx;
    vm.createContext(bctx);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/utils/_namespace.js'), 'utf8'), bctx, { filename: '_namespace.js' });
    const syms = (f: string) => sourceAst.symbols(fs.readFileSync(path.join(root, f), 'utf8'), path.basename(f));
    const pr = syms('LMexpress/modules/practice.js');
    vm.runInContext(pr.symbol('KEY_CFG') + '\nvar cfgUnread = false, storeUnread = false, storeMem = null;\n' + pr.through('loadCfg', 'saveStore') + '\n' + syms('LMexpress/engine/core/agar-config/agar-identity.js').symbol('readLocalStorageJSON'), bctx);
    bctx['S'] = { sanitizeConfig: (v: unknown) => v, validateStore: (v: unknown) => (v && typeof v === 'object' && (v as { v?: unknown }).v === 1 ? v : { v: 1, best: {}, hist: [] }), emptyStore: () => ({ v: 1, best: {}, hist: [] }) };
    const P = bctx as Record<string, unknown> & { loadStore(): unknown; saveStore(v: unknown): void; readLocalStorageJSON(k: string, d: unknown, t?: boolean): unknown };
    const backup = (k: string): { t?: number; n?: number; raw?: string } | null => { const t = mem[k + '.lmBroken']; return t ? JSON.parse(t) as { t: number; n: number; raw: string } : null; };
    const fresh = () => { vm.runInContext('storeMem = null; storeUnread = false;', bctx); };
    const KEY = 'lmPracticeStore', good = J({ v: 1, best: { a: { s: 5, t: 1 } }, hist: [] });
    /* a malformed value, then a save: the save replaces it, the copy holds the original bytes */
    const bad1 = '{"v":1,"best":{"a":{"s":5,' + '\u00e9x'.repeat(3);
    mem[KEY] = bad1; fresh();
    P.loadStore(); P.saveStore(JSON.parse(good));
    const b1 = backup(KEY);
    const firstKept = mem[KEY] === good && !!b1 && b1.raw === bad1 && b1.n === bad1.length && typeof b1.t === 'number';
    /* the same text again (a reload before any save) writes nothing */
    mem[KEY] = bad1; fresh(); writes = 0;
    P.loadStore();
    const sameNoWrite = writes === 0 && J(backup(KEY)) === J(b1);
    /* a second malformed value (of another format: v 2) replaces the copy, cut at 65536 characters */
    const bad2 = J({ v: 2, best: 'x'.repeat(70000) });
    mem[KEY] = bad2; fresh();
    P.loadStore(); P.saveStore(JSON.parse(good));
    const b2 = backup(KEY);
    const replaced = !!b2 && b2.raw === bad2.slice(0, 65536) && b2.n === bad2.length && mem[KEY] === good;
    /* a full storage for the copy: the owner's own save still goes through, the earlier copy stays */
    mem[KEY] = 'not json'; fresh(); quotaBroken = true;
    let threw = false;
    try { P.loadStore(); P.saveStore(JSON.parse(good)); } catch (e) { threw = true; }
    quotaBroken = false;
    const quotaOk = !threw && mem[KEY] === good && J(backup(KEY)) === J(b2);
    /* the core's reader (settings, theme, hotkeys, commands): invalid JSON is copied before it is removed */
    mem['ogarioSettings'] = '{"showMass":tru';
    const core = P.readLocalStorageJSON('ogarioSettings', null, true);
    const coreKept = core === null && !('ogarioSettings' in mem) && (backup('ogarioSettings') || {}).raw === '{"showMass":tru';
    /* a valid value or nothing stored makes no copy; a copy is never made of a copy */
    const before = Object.keys(mem).filter((k) => /\.lmBroken$/.test(k)).sort();
    mem[KEY] = good; fresh(); P.loadStore(); delete mem[KEY]; fresh(); P.loadStore();
    const U = bctx['lmUtil'] as { lsKeepBroken(k: string, raw: string | null): boolean };
    const noCopy = J(Object.keys(mem).filter((k) => /\.lmBroken$/.test(k)).sort()) === J(before) && U.lsKeepBroken('x.lmBroken', 'y') === false && U.lsKeepBroken('x', '') === false;
    const cases = { firstKept, sameNoWrite, replaced, quotaOk, coreKept, noCopy };
    check('#212 raw backup: a malformed stored value is copied once (<key>.lmBroken, original bytes, cut at 65536) before the save replaces it; a second one replaces the copy, the same text writes nothing, a full storage for the copy does not stop the save; readLocalStorageJSON copies before it removes',
        Object.values(cases).every(Boolean), J({ cases, b1, b2: b2 && { n: b2.n, len: (b2.raw || '').length } }));
}

/* #269 the one stored document (lmStore, utils/_namespace.js), the real class over one storage: the migration moves
 * each old key into its section (a legendSettings one into its bag) and removes it only once written and read back;
 * an old value that is not JSON stays for its owner; a refused or unverified batch is rolled back (the old keys stay
 * and are read); a value its rule refuses or over the size limit is refused alone; writes wait for the batch; two
 * tabs keep each other's sections; a document that cannot be parsed is kept once as lmStore.lmBroken. */
if (groups.on()) {
    const mem: Record<string, string> = {};
    let refuseDoc = false, dropOnWrite = '';
    const ls = {
        getItem(k: string): string | null { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k]! : null; },
        setItem(k: string, v: string): void {
            if (k === 'lmStore' && refuseDoc) throw new Error('QuotaExceededError');
            mem[k] = k === 'lmStore' && dropOnWrite ? String(v).replace(dropOnWrite, '"zz":1') : String(v);
        },
        removeItem(k: string): void { delete mem[k]; }
    };
    const sctx: Record<string, unknown> = { localStorage: ls };
    sctx['window'] = sctx;
    vm.createContext(sctx);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/utils/_namespace.js'), 'utf8'), sctx, { filename: '_namespace.js' });
    type Store = { getItem(k: string): string | null; setItem(k: string, v: string): void; get(k: string): unknown; rule(k: string, f: (v: unknown) => boolean): void; flush(): boolean; migrate(): boolean; load(): void };
    const Ctor = sctx['LmStore'] as new (key: string, area: () => unknown, specs: Record<string, { kind: string; bag?: string; name?: string }>) => Store;
    const specs = { A: { kind: 'json' }, B: { kind: 'text' }, gm: { kind: 'text', bag: 'legendSettings', name: 'previousMode' }, D: { kind: 'json' } };
    const make = () => new Ctor('lmStore', () => ls, specs);
    const reset = (o: Record<string, string>) => { for (const k of Object.keys(mem)) delete mem[k]; Object.assign(mem, o); };
    const doc = () => JSON.parse(mem['lmStore'] || 'null') as Record<string, unknown> | null;
    /* the move: A, B and gm in their sections, their old keys gone; D (not JSON) stays and is read as it is */
    reset({ A: '{"x": 1}', B: 'plain', gm: ':party', D: '{bad', other: 'keep' });
    const s1 = make(); s1.load();
    const d1 = doc() || {};
    const moved = J(d1['A']) === '{"x":1}' && d1['B'] === 'plain' && J(d1['legendSettings']) === '{"previousMode":":party"}' &&
        !('A' in mem) && !('B' in mem) && !('gm' in mem) && mem['D'] === '{bad' && mem['other'] === 'keep' &&
        s1.getItem('A') === '{"x":1}' && s1.getItem('gm') === ':party' && s1.getItem('D') === '{bad' && s1.getItem('other') === 'keep';
    /* rollback: a storage that refuses the document keeps every old key, and they are read */
    reset({ A: '{"x":2}', B: 'b2' }); refuseDoc = true;
    const s2 = make(); s2.load();
    const refused = mem['A'] === '{"x":2}' && mem['B'] === 'b2' && !('lmStore' in mem) && s2.getItem('A') === '{"x":2}' && s2.getItem('B') === 'b2';
    refuseDoc = false;
    /* rollback: a document that does not read back as written (a section lost) removes nothing */
    reset({ A: '{"x":3}', B: 'b3' }); dropOnWrite = '"B":"b3"';
    const s3 = make(); s3.load();
    const unverified = mem['A'] === '{"x":3}' && mem['B'] === 'b3' && s3.getItem('B') === 'b3';
    dropOnWrite = '';
    /* per section: a value its rule refuses, or one over the size limit, is refused alone; writes wait for the batch */
    reset({});
    const s4 = make(); s4.load();
    s4.rule('A', (v) => !!v && typeof v === 'object' && (v as { ok?: unknown }).ok === true);
    s4.setItem('B', 'kept'); s4.setItem('A', '{"ok":true}');
    const waited = (doc() || {})['B'] === undefined;
    s4.flush();
    let ruleRefused = false, sizeRefused = false;
    try { s4.setItem('A', '{"ok":false}'); } catch (e) { ruleRefused = (e as Error).name === 'QuotaExceededError'; }
    try { s4.setItem('B', 'x'.repeat(1000001)); } catch (e) { sizeRefused = (e as Error).name === 'QuotaExceededError'; }
    s4.flush();
    const isolated = ruleRefused && sizeRefused && waited && s4.getItem('A') === '{"ok":true}' && (doc() || {})['B'] === 'kept';
    /* two tabs: each writes its own section, neither loses the other's */
    const t1 = make(), t2 = make(); t1.load(); t2.load();
    t1.setItem('A', '{"ok":1}'); t2.setItem('B', 'tab2'); t1.flush(); t2.flush();
    const tabs = J((doc() || {})['A']) === '{"ok":1}' && (doc() || {})['B'] === 'tab2';
    /* a document that cannot be parsed: its raw copy is kept, then it is replaced */
    reset({ lmStore: '{"A":' });
    const s5 = make(); s5.load(); s5.setItem('B', 'new'); s5.flush();
    const brokenKept = (JSON.parse(mem['lmStore.lmBroken'] || '{}') as { raw?: string }).raw === '{"A":' && (doc() || {})['B'] === 'new';
    /* the page's store (window.lmStore, LM_STORE_SECTIONS): the version last seen moves in; other keys pass through */
    reset({ lmLastSeenOgVer: '3.7', ogarioSettings: '{}' });
    const page = sctx['lmStore'] as Store;
    const pageMoved = page.getItem('lmLastSeenOgVer') === '3.7' && !('lmLastSeenOgVer' in mem) && (doc() || {})['lmLastSeenOgVer'] === '3.7' &&
        page.getItem('ogarioSettings') === '{}' && mem['ogarioSettings'] === '{}';
    const cases = { moved, refused, unverified, isolated, tabs, brokenKept, pageMoved };
    check('#269 lmStore: migration moves and verifies before removing (legendSettings bag), a refused or unverified batch rolls back to the old keys, a section is refused alone (rule, size), writes are batched, two tabs keep each other\'s sections, an unparsable document is kept once',
        Object.values(cases).every(Boolean), J(cases));
}

/* S10 #212: the reset and clear actions, the keys with several writers and the other persistence APIs
 * (extension chrome.storage, userscript GM storage, cookies) of developers/audit/storage.json stay true */
if (groups.on()) {
    interface ResetEntry { action: string; owner: string; call?: string; removes?: string[]; rewrites?: string[] }
    interface WriterEntry { key: string; writers: Array<{ file: string }> }
    interface BackendEntry { backend: string; key: string; sample?: string; owner: string; readers: string[] }
    const cat = JSON.parse(fs.readFileSync(path.join(root, 'developers/audit/storage.json'), 'utf8')) as { keys: Array<{ key: string }>; resets: ResetEntry[]; writers: WriterEntry[]; backends: BackendEntry[]; backendOutputs: Record<string, string>; backendExternal: Record<string, string> };
    const keys = new Set(cat.keys.map((e) => e.key));
    const tracked = childProcess.execSync('git ls-files', { cwd: root }).toString().split('\n').filter(Boolean);
    const trackedSet = new Set(tracked);
    const read = (f: string): string => (trackedSet.has(f) ? fs.readFileSync(path.join(root, f), 'utf8') : '');
    /* every _lmResetStoredSettings([...]) list of the sources is a reset entry of its owner; every key a
     * reset names is a catalogue key */
    const calls: string[] = [];
    for (const f of tracked.filter((x) => /\.ts$/.test(x) && !/\.d\.ts$/.test(x) && !/^developers\//.test(x))) {
        const t = read(f);
        if (t.indexOf('_lmResetStoredSettings([') < 0) continue;
        const re = /_lmResetStoredSettings\(\[([^\]]*)\]/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(t))) calls.push(f + ' ' + J((m[1].match(/'[^']*'/g) || []).map((q) => q.slice(1, -1))));
    }
    const listedCalls = cat.resets.filter((r) => r.call === '_lmResetStoredSettings').map((r) => r.owner + ' ' + J(r.removes || []));
    const resetKeys = cat.resets.reduce((a: string[], r) => a.concat(r.removes || [], r.rewrites || []), []);
    const resetOk = {
        calls: J(calls.slice().sort()) === J(listedCalls.slice().sort()),
        keys: resetKeys.every((k) => keys.has(k)),
        owners: cat.resets.every((r) => trackedSet.has(r.owner))
    };
    check('S10 storage resets: each _lmResetStoredSettings list is a reset entry of its owner, and every key a reset names is catalogued',
        Object.values(resetOk).every(Boolean), J({ resetOk, calls, listedCalls, unknown: resetKeys.filter((k) => !keys.has(k)) }));
    const badWriters = cat.writers.reduce((a: string[], w) => a.concat(w.writers.filter((x) => read(x.file).indexOf(w.key) < 0).map((x) => w.key + ' (' + x.file + ')')), [])
        .concat(cat.writers.filter((w) => !keys.has(w.key)).map((w) => w.key));
    check('S10 storage writers: each listed writer still names its key, each key is catalogued', badWriters.length === 0, J(badWriters));
    /* the other APIs: each first-party source that uses one (or the loader source of a generated loader)
     * is an owner or reader of a backends entry (or a reviewed third-party bundle of backendExternal), and each owner still names its key */
    const API = /document\.cookie|chrome\.storage\.|\bGM_(?:get|set|delete)Value\s*\(|\bGM\.(?:get|set|delete)Value\s*\(/;
    const EXCLUDE = /^(developers\/(?!loader\/)|LMexpress\/vendor\/|lib\/jquery|agario\/|apps\/|ExampleScripts\/|graphify-out\/|quarantine\/|knowledge\/)|\.min\.js$/;
    const users = tracked.filter((f) => !EXCLUDE.test(f) && !sourcePaths.isGeneratedCopy(f) && ((/\.ts$/.test(f) && !/\.d\.ts$/.test(f)) || (/\.js$/.test(f) && !trackedSet.has(f.replace(/\.js$/, '.ts'))) || /\.html?$/.test(f)))
        .filter((f) => API.test(read(f).replace(/\/\/\s*@grant[^\n]*/g, '')));
    const named = new Set(cat.backends.reduce((a: string[], b) => a.concat([b.owner], b.readers), []));
    const uncovered = users.filter((f) => !named.has(f) && !(cat.backendOutputs[f] && named.has(cat.backendOutputs[f])) && !Object.prototype.hasOwnProperty.call(cat.backendExternal, f));
    const staleBackend = cat.backends.filter((b) => read(b.owner).indexOf(b.sample || b.key) < 0 || b.readers.some((r) => !trackedSet.has(r))).map((b) => b.key);
    check('S10 storage backends: every first-party use of chrome.storage, GM storage or cookies is an owner or reader of a backends entry; each owner still names its key',
        uncovered.length === 0 && staleBackend.length === 0, J({ uncovered, staleBackend }));
    /* #212 review 7650921217: every structured store names its owner contract (the identifiers that define its shape,
     * defaults, validation and bounds; the catalogue does not copy them) and its recovery; each identifier still
     * exists, each lmBroken owner keeps the raw copy (lsKeepBroken, or readLocalStorageJSON that calls it), and each
     * check the fixture matrix names is a check of this file */
    interface ContractEntry { key: string; owner: string; domain: string; contract?: string[]; recovery?: string }
    const full = JSON.parse(fs.readFileSync(path.join(root, 'developers/audit/storage.json'), 'utf8')) as { keys: ContractEntry[]; fixtures: Array<{ scenario: string; stores: string[]; checks: string[] }> };
    const STRUCTURED = ['gameplay', 'theme', 'controls', 'profiles', 'layout', 'collection', 'feature', 'content', 'history', 'recovery', 'sync-meta', 'cache', 'migration'];
    const RECOVERY = ['lmBroken', 'guard', 'validate', 'transaction', 'alias', 'meta', 'cache', 'idb', 'legacy', 'scalar'];
    const has = (src: string, id: string): boolean => new RegExp('(^|[^\\w$])' + id.replace(/\$/g, '\\$') + '([^\\w$]|$)').test(src);
    const badContract: string[] = [];
    full.keys.filter((e) => STRUCTURED.indexOf(e.domain) >= 0 || e.contract || e.recovery).forEach((e) => {
        if (!Array.isArray(e.contract) || !e.contract.length) badContract.push(e.key + ': no contract');
        if (!e.recovery || RECOVERY.indexOf(e.recovery) < 0) badContract.push(e.key + ': recovery ' + e.recovery);
        const files = [e.owner];
        (e.contract || []).forEach((c) => {
            const at = c.indexOf('#');
            const f = at > 0 ? c.slice(0, at) : e.owner, id = at > 0 ? c.slice(at + 1) : c;
            if (at > 0) files.push(f);
            if (!has(read(f), id)) badContract.push(e.key + ': ' + c);
        });
        if (e.recovery === 'lmBroken' && !files.some((f) => /\blsKeepBroken\b|\breadLocalStorageJSON\b/.test(read(f)))) badContract.push(e.key + ': lmBroken owner without lsKeepBroken');
    });
    const titles = fs.readFileSync(__filename.replace(/\.js$/, '.ts'), 'utf8');
    const badFixture = (full.fixtures || []).reduce((a: string[], f) => a.concat(f.checks.filter((c) => titles.indexOf("check('" + c) < 0 && titles.indexOf('check(`' + c) < 0).map((c) => f.scenario + ': ' + c)), []);
    check('S10 storage contracts (#212): every structured store names its owner contract and recovery, each named identifier still exists in its file, each lmBroken owner keeps the raw copy; every check of the fixture matrix exists',
        badContract.length === 0 && badFixture.length === 0 && (full.fixtures || []).length > 0, J({ badContract, badFixture }));
}

/* #219 one interface scale (the saved hudScale, the Theme slider and the phone pinch) for the menu, the HUD and the
 * windows: the real _lmUiScale / _lmMenuFitPlan (input-handlers.js) and setHudScale (app-theme-apply.js) */
if (groups.on()) {
    const ih = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/input/input-handlers.js'), 'utf8'), 'input-handlers.js');
    const tp = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/settings/theme-presets.js'), 'utf8'), 'theme-presets.js');
    const css: Record<string, string> = {}, cls: Array<[string, boolean]> = [];
    let refits = 0, fits = 0;
    const jq = (): Record<string, unknown> => { const o: Record<string, unknown> = {}; ['css', 'width', 'text', 'closest', 'find', 'val'].forEach((m) => { o[m] = () => o; }); o['length'] = 0; return o; };
    const ds: Record<string, unknown> = { hudScale: 1.1 };
    const scr = { height: 400 };
    const S: Record<string, unknown> = {};
    const uw: Record<string, unknown> = { Settings: S, application: {}, _lmMergeDescriptors: (o: object, f: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(f)),
        defaultSettings: ds, LM_THEME_DEFAULTS: Object.freeze({ hudScale: 1.1 }), screen: scr, $: jq, Math, isFinite, parseFloat, String, Object,
        _lmMenuFitQueue: () => { fits++; }, _lmMobileHost: { uiScaleChanged: () => { refits++; } },
        document: { getElementById: () => null, documentElement: { classList: { toggle: (c: string, on: boolean) => { cls.push([c, on]); } } } } };
    uw['window'] = uw;
    vm.createContext(uw);
    vm.runInContext([tp.symbol('_lmCssNum'), ih.symbol('_lmHudScaleLimit'), ih.symbol('_lmHudScaleNow'), ih.symbol('_lmUiScale'), ih.symbol('_lmMenuFitPlan')].join('\n'), uw);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-theme-apply.js'), 'utf8'), uw, { filename: 'app-theme-apply.js' });
    /* the style element write of addCustomCSS (jQuery) is not under test: its text is kept */
    S['addCustomCSS'] = (id: string, v: string) => { css[id] = v; };
    const ui = (v: unknown, h: number) => vm.runInContext('_lmUiScale(' + JSON.stringify(v) + ', ' + h + ')', uw) as number;
    /* a phone (0.9 slider top) shows the default 1.1 at 0.9: 1; a smaller value in proportion; a big screen grows */
    const rel = { phoneDef: ui(1.1, 400), phoneStored15: ui(1.5, 400), phone06: ui(0.6, 400), desk: ui(1.5, 1440), deskDef: ui(1.1, 1440), bad: ui('x', 400) };
    const relOk = rel.phoneDef === 1 && rel.phoneStored15 === 1 && rel.phone06 === 0.667 && rel.desk === 1.364 && rel.deskDef === 1 && rel.bad === 1;
    /* a landscape phone whose menu fits at 0.5: the old min(hudScale, fit) kept the menu at the fit for every
     * hudScale above it (a pinch did nothing, then only the menu shrank); the plan with the interface scale
     * draws the default's fitted size times it, and a larger one never past the fit */
    const plan = (o: Record<string, unknown>) => (vm.runInContext('_lmMenuFitPlan', uw) as (o: unknown) => { scale: number })(Object.assign(
        { vw: 800, vh: 360, margin: 8, minRegion: 160, menuW: 900, desired: 0.9, hasRegion: false, othersH: 0, fixedH: 688, designMax: 0, regionContent: 0 }, o)).scale;
    const fit = plan({});
    const menu = { fit, half: plan({ rel: 0.5 }), same: plan({ rel: 1 }), big: plan({ rel: 1.5 }), oldDeadZone: plan({ desired: 0.6 }) };
    const menuOk = fit === 0.5 && menu.half === 0.25 && menu.same === fit && menu.big === fit && menu.oldDeadZone === fit;
    /* setHudScale publishes the scale for the phone HUD and the windows; windows only shrink; the class is on only
     * then; the phone HUD fit runs; the menu refits */
    const set = (v: number, h: number) => { ds['hudScale'] = v; scr.height = h; (S['setHudScale'] as () => void).call(S); return css['hudScaleVarCSS'] || ''; };
    const atDef = set(1.1, 400), small = set(0.6, 400), grown = set(1.5, 1440);
    const pub = { atDef, small, grown, cls: JSON.stringify(cls), refits, fits };
    const pubOk = /--lm-ui-scale:1;--lm-win-scale:1\}/.test(atDef) && /--lm-ui-scale:0\.667;--lm-win-scale:0\.667\}/.test(small) && /--lm-ui-scale:1\.364;--lm-win-scale:1\}/.test(grown) &&
        JSON.stringify(cls) === JSON.stringify([['lm-ui-scaled', false], ['lm-ui-scaled', true], ['lm-ui-scaled', false]]) && refits === 3 && fits === 3;
    check('#219 one interface scale: _lmUiScale is 1 at the default on every screen; the menu plan scales the default fit in proportion (no dead zone, never past the fit); setHudScale publishes --lm-ui-scale / --lm-win-scale (windows only smaller), toggles lm-ui-scaled and refits the phone HUD',
        relOk && menuOk && pubOk, J({ rel, menu, pub }));
    /* #233 DLM-R03: the phone menu beside the touch controls (_lmMenuFitAvoid), with the boxes measured at 740x360
     * (turned from portrait, offline Chrome phone emulation): Split / Feed, the multibox button and the button row lay
     * on the skins and World Spectate; the Team list (a soft HUD box) must not be covered more than before */
    vm.runInContext(ih.symbol('_lmMenuFitAvoid'), uw);
    type FitRect = { left: number; top: number; right: number; bottom: number; soft?: boolean };
    type FitPlan = { scale: number; region: number; top: number; height: number; left: number };
    const fitPlan = vm.runInContext('_lmMenuFitPlan', uw) as (o: unknown) => FitPlan;
    const avoid = vm.runInContext('_lmMenuFitAvoid', uw) as (o: unknown, p: FitPlan, r: FitRect[]) => FitPlan | null;
    const R = (l: number, t: number, r: number, b: number, soft?: boolean): FitRect => soft ? { left: l, top: t, right: r, bottom: b, soft } : { left: l, top: t, right: r, bottom: b };
    const land = { vw: 740, vh: 360, margin: 8, minRegion: 160, menuW: 698, desired: 0.9, hasRegion: false, othersH: 588, fixedH: 588, designMax: 0, regionContent: 0, rel: 1 };
    const row = [R(2, 310, 50, 358), R(56, 318, 96, 358), R(104, 318, 144, 358), R(152, 318, 192, 358), R(200, 318, 240, 358), R(248, 318, 288, 358), R(296, 318, 336, 358)];
    const right = [R(545, 202, 617, 274), R(545, 284, 617, 356), R(638, 151, 682, 195), R(692, 151, 736, 195), R(489, 296, 537, 344)];
    const team = R(4, 30, 169, 87, true);
    const box = (q: FitPlan) => ({ l: q.left - 698 * q.scale / 2, r: q.left + 698 * q.scale / 2, t: q.top, b: q.top + q.scale * q.height });
    const meets = (q: FitPlan, r: FitRect) => { const b = box(q); return r.left < b.r && r.right > b.l && r.top < b.b && r.bottom > b.t; };
    const cover = (q: FitPlan, r: FitRect) => { const b = box(q); return Math.max(0, Math.min(r.right, b.r) - Math.max(r.left, b.l)) * Math.max(0, Math.min(r.bottom, b.b) - Math.max(r.top, b.t)); };
    const pL = fitPlan(land), aL = avoid(land, pL, row.concat(right, [team]));
    const landOk = !!aL && pL.scale === 0.585 && [...row, ...right].some((r) => meets(pL, r)) && ![...row, ...right].some((r) => meets(aL, r)) &&
        aL.scale >= 0.75 * pL.scale && aL.scale < pL.scale && cover(aL, team) <= cover(pL, team) + 1;
    /* portrait 360x740: the menu above the controls, nothing on it: the plan stays */
    const port = Object.assign({}, land, { vw: 360, vh: 740 });
    const pP = fitPlan(port), aP = avoid(port, pP, [R(165, 582, 237, 654), R(165, 664, 237, 736), R(258, 531, 302, 575), R(2, 690, 50, 738)]);
    /* a HUD box alone never moves the menu; no room (a control in the middle): the plan stays (no smaller than 3/4) */
    const aSoft = avoid(land, pL, [R(300, 100, 400, 200, true)]);
    const aMid = avoid(land, pL, [R(250, 60, 490, 300)]);
    /* bounded: 60 boxes are cut to 24 hard and 8 soft */
    const many: FitRect[] = [];
    for (let i = 0; i < 60; i++) many.push(R(10 * i, 300 + (i % 5), 10 * i + 8, 358, i % 2 === 0));
    const t0 = Date.now(), aMany = avoid(land, pL, many), manyMs = Date.now() - t0;
    check('#233 DLM-R03 the phone menu beside the touch controls: at 740x360 it meets none of them, keeps at least 3/4 of its scale and covers the Team list no more than before; portrait, a HUD box alone and no room leave the plan; 60 boxes are bounded',
        landOk && aP === null && aSoft === null && aMid === null && (aMany === null || aMany.scale > 0) && manyMs < 2000,
        J({ pL, aL, aP, aSoft, aMid, manyMs }));
}

/* #211 item 4 (the per-control check of the static-only Theme controls), a table over every control of the Theme tab:
 * the real setThemeMenu (app-theme-controls.js) names the controls and their setters; each control gets a value other
 * than its default, as its handler sets it (setFont for a font list), and its real setter (app-theme-apply.js) runs.
 * A setter must change the CSS variable, rule, inline style, class or redraw it claims (the table below); a control
 * without a setter is drawn from the theme each frame, so a renderer or consumer file reads its key (a font: its
 * family key). A setter or a control the table does not know fails the check */
if (groups.on()) {
    const tpS = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/settings/theme-presets.js'), 'utf8'), 'theme-presets.js');
    const ihS = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/input/input-handlers.js'), 'utf8'), 'input-handlers.js');
    const stS = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/settings/settings-theme.js'), 'utf8'), 'settings-theme.js');
    const TDEF = vm.runInContext('LM_THEME_DEFAULTS', ctx) as Record<string, unknown>;
    const TSCH = vm.runInContext('LM_THEME_SCHEMA', ctx) as Record<string, unknown>;
    const TVAL = (ctx as unknown as { lmThemeValue(k: string, v: unknown): unknown }).lmThemeValue;
    const ds: Record<string, unknown> = Object.assign({}, TDEF);
    const cssLog: Array<[string, string, unknown]> = [], rootVars: Record<string, string> = {}, sheets: Record<string, string> = {};
    const els: Record<string, { id: string; textContent: string; parentNode: unknown }> = {};
    const count = { indicator: 0, sectors: 0, depth: 0 };
    const jqT = (sel: unknown): Record<string, unknown> => {
        const o: Record<string, unknown> = { length: 0 };
        ['append', 'on', 'val', 'text', 'closest', 'find', 'each', 'colorpicker', 'removeData', 'data', 'get', 'prop', 'trigger', 'removeClass', 'addClass', 'toggleClass', 'attr', 'appendTo', 'tooltip'].forEach((m) => { o[m] = () => o; });
        o['css'] = (p: unknown, v?: unknown) => { if (typeof p === 'string') cssLog.push([String(sel), p, v]); else if (p && typeof p === 'object') Object.keys(p).forEach((k) => cssLog.push([String(sel), k, (p as Record<string, unknown>)[k]])); return o; };
        o['width'] = (v: unknown) => { cssLog.push([String(sel), 'width', v]); return o; };
        o['height'] = (v: unknown) => { cssLog.push([String(sel), 'height', v]); return o; };
        return o;
    };
    const docT: Record<string, unknown> = {
        documentElement: { style: { setProperty: (k: string, v: string) => { rootVars[k] = v; } }, classList: { toggle() { } } },
        getElementById: (id: string) => els[id] || null,
        createElement: () => ({ id: '', textContent: '', parentNode: null }),
        head: { appendChild: (e: { id: string; textContent: string; parentNode: unknown }) => { els[e.id] = e; e.parentNode = docT['head']; }, removeChild: (e: { id: string }) => { delete els[e.id]; } }
    };
    const S: Record<string, unknown> = {};
    const DR: Record<string, unknown> = { preDrawIndicator() { count.indicator++; }, _lmBgDirty: false };
    const tw: Record<string, unknown> = {
        Settings: S, application: { resetMiniMapSectors() { count.sectors++; }, _lmSkinDepthNow() { count.depth++; } }, drawRender: DR, ogario: {}, defaultmapsettings: {},
        defaultSettings: ds, LM_THEME_DEFAULTS: TDEF, LM_THEME_SCHEMA: TSCH, LM_THEME_FONTS: vm.runInContext('LM_THEME_FONTS', ctx), lmThemeValue: TVAL, textLanguage: {}, indicatorMenus: {}, graphicMenus: {},
        _lmMergeDescriptors: (o: object, f: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(f)),
        _lmG1e: (v: unknown) => String(v), _lmG1a: (k: string, v: string) => k + '="' + v + '"', $: jqT, document: docT, screen: { height: 1440 },
        Math, isFinite, parseFloat, String, Object, Number, Array, console: { warn() { }, log() { } }, setTimeout: () => 0, clearTimeout() { },
        _lmMenuFitQueue() { }, addEventListener() { }, confirm: () => false
    };
    tw['window'] = tw;
    vm.createContext(tw);
    vm.runInContext(['var _lmThemeOv = null;', tpS.symbol('_lmCssVal'), tpS.symbol('_lmCssNum'), tpS.symbol('_lmCssUrl'), tpS.symbol('lmThemeEffective'), tpS.symbol('lmThemeWrite'), tpS.symbol('lmThemeMirror'),
        ihS.symbol('_lmHudScaleLimit'), ihS.symbol('_lmHudScaleNow'), ihS.symbol('_lmUiScale')].join('\n'), tw);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-theme-apply.js'), 'utf8'), tw, { filename: 'app-theme-apply.js' });
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-theme-controls.js'), 'utf8'), tw, { filename: 'app-theme-controls.js' });
    Object.assign(S, vm.runInContext('({\n' + stS.symbol('setFont') + ',\n' + stS.symbol('setFontFamily') + ',\n' + stS.symbol('setFontWeight') + ',\n' + stS.symbol('_lmThemeFont') + ',\n' + stS.symbol('_lmThemeFontLoad') + ',\n' +
        /* the effective minimap geometry setMiniMapWidth sizes the box with (#253 ROOT-A11-03) */
        stS.symbol('lmMiniMapW') + ',\n' + stS.symbol('lmMiniMapTop') + '\n})', tw) as object);
    /* the style element of addCustomCSS (jQuery) is not under test: its text is kept */
    S['addCustomCSS'] = (id: string, v: string) => { sheets[id] = v; };
    /* the controls as setThemeMenu builds them */
    type Ctl = { kind: string; name: string; cb: string };
    const ctls: Ctl[] = [];
    const rec = Object.create(S) as Record<string, unknown>;
    const take = (kind: string, cbAt: number) => function (...a: unknown[]) { ctls.push({ kind, name: String(a[1]), cb: typeof a[cbAt] === 'string' ? String(a[cbAt]) : '' }); };
    rec['addColorBox'] = take('color', 2); rec['addRgbaColorBox'] = take('rgba', 2); rec['addSliderBox'] = take('slider', 5); rec['addThemeCheckBox'] = take('switch', 2);
    rec['addInputBox'] = take('input', 3); rec['addFontBox'] = take('font', 2); rec['addPresetBox'] = take('preset', 4); rec['addCursorBox'] = () => { };
    (S['setThemeMenu'] as () => void).call(rec);
    /* #266 FX-SET-06: a theme text box writes through the one theme write (lmThemeWrite): a value the setting
     * refuses changes nothing (it was taken raw), a taken one is written with its ogario copy (it had none) */
    {
        const handlers: Record<string, (this: { value: string }) => void> = {};
        const keep$ = tw['$'];
        tw['$'] = (sel: unknown) => { const o = jqT(sel); o['on'] = (ev: string, fn: (this: { value: string }) => void) => { handlers[String(sel) + ':' + ev] = fn; return o; }; return o; };
        let runs = 0;
        S['_lmT266'] = () => { runs++; };
        const og = tw['ogario'] as Record<string, unknown>;
        const was = ds['menuBg'], bad = 'javascript:alert(1)', good = 'https://example.com/bg.png';
        og['menuBg'] = was;
        (S['addInputBox'] as (...a: unknown[]) => void).call(S, '#theme-menu', 'menuBg', 'x', '_lmT266');
        const h = handlers['#menuBg:input'];
        if (h) h.call({ value: bad });
        const afterBad = [ds['menuBg'] === was, og['menuBg'] === was, runs].join();
        if (h) h.call({ value: good });
        const afterGood = [ds['menuBg'], og['menuBg'], runs].join();
        tw['$'] = keep$; delete S['_lmT266']; ds['menuBg'] = was; delete og['menuBg'];
        check('#266 FX-SET-06: a theme text box writes through lmThemeWrite: a refused value changes nothing, a taken one also its ogario copy',
            TVAL('menuBg', bad) === undefined && afterBad === 'true,true,0' && afterGood === [good, good, 1].join(), [TVAL('menuBg', bad), afterBad, afterGood]);
    }
    /* #266 FX-SET-05: the menu colour variables have one writer, which also derives the window accent (an
     * observer of the html style did it before) */
    {
        let acc = 0;
        tw['LM'] = { theme: { uiAccent() { acc++; } } };
        (S['setMenuMainColor'] as () => void).call(S);
        delete tw['LM'];
        check('#266 FX-SET-05: the menu colour variables are written inline by their one writer, which derives the window accent; no :root rule copy',
            acc === 1 && typeof rootVars['--lm-mc'] === 'string' && (sheets['menuMainColorCSS'] || '').indexOf(':root{') < 0, [acc, sheets['menuMainColorCSS'] || ''].join(' '));
    }
    /* a value other than the default, as the control sets it */
    const valueFor = (c: Ctl): unknown => {
        if (c.kind === 'color') return '#1a2b3c';
        if (c.kind === 'rgba') return 'rgba(1,2,3,0.5)';
        if (c.kind === 'switch') return ds[c.name] !== true;
        if (c.kind === 'font') return 'oswald-bold';
        if (c.kind === 'input') return 'https://example.com/' + c.name + '.png';
        if (c.kind === 'preset') return 'x';
        const r = TSCH[c.name] as readonly number[] | undefined;
        if (!Array.isArray(r)) return 0.5;
        const lo = TVAL(c.name, r[0]), hi = TVAL(c.name, c.name === 'hudScale' ? 0.9 : r[1]);
        return ds[c.name] !== lo ? lo : hi;
    };
    const sheetHas = (id: string, s: string) => (sheets[id] || '').indexOf(s) >= 0;
    const logged = (sel: string, p: string, v: unknown) => cssLog.some((l) => l[0] === sel && l[1] === p && String(l[2]) === String(v));
    const VARS: Record<string, string> = {
        menuMainColor: '--lm-mc', menuPanelColor: '--lm-pc', menuPanelColor2: '--lm-pc2', menuTextColor: '--lm-tc', menuTextColor2: '--lm-tc2',
        menuBtnTextColor: '--lm-btn-tc', btn1Color: '--lm-btn1', btn1Color2: '--lm-btn1b', btn2Color: '--lm-btn2', btn2Color2: '--lm-btn2b',
        btn3Color: '--lm-btn3', btn3Color2: '--lm-btn3b', btn4Color: '--lm-btn4', btn4Color2: '--lm-btn4b', hudMainColor: '--lm-hud-mc', hudColor: '--lm-hud-bg', hudTextColor: '--lm-hud-tc'
    };
    const HUD_RULE: Record<string, string> = { statsHudColor: '.stats-hud-color{color:', timeHudColor: '.time-hud-color{color:', top5MassColor: '.top5-mass-color{color:', lbMeColor: '#leaderboard-positions .me{color:', lbTeammateColor2: '#leaderboard-positions .teammate{color:' };
    const CHAT_RULE: Record<string, string> = {
        messageColor: '.toast-success{background-color:', messageTextColor: '.toast-success .message-text{color:', messageNickColor: '.toast .mute-user:hover{color:', messageTimeColor: '.message-time{color:',
        commandsColor: '.toast-warning{background-color:', commandsTextColor: '.toast-warning .command-text{color:', commandsNickColor: '.toast-warning .mute-user:hover{color:', commandsTimeColor: '.command-time{color:', chatBoxColor: '#chat-box{background-color:'
    };
    /* each setter: what it claims to change for the key and value */
    const CLAIMS: Record<string, (k: string, v: unknown) => boolean> = {
        setBgColor: (_k, v) => logged('body', 'background-color', v),
        setIndicatorColor: () => count.indicator === 1,
        setSectorsCount: () => count.sectors === 1,
        setMiniMapSectorsColor: () => count.sectors === 1,
        changeGraphics: () => count.depth === 1,
        setGameFilter: (k, v) => !!els['lm-game-filter'] && els['lm-game-filter'].textContent.indexOf((k === 'gameBrightness' ? 'brightness(' : 'saturate(') + String(v) + '%)') >= 0,
        setMenuOpacity: (_k, v) => logged('#helloContainer', 'opacity', v) && sheetHas('lmWinCSS', '--lm-op:' + String(v)),
        setMenuBlur: (_k, v) => sheetHas('menuBlurCSS', 'blur(' + String(v) + 'px)'),
        /* #266 FX-SET-05: the variables inline once (Settings._lmMenuVars), not also in a :root rule */
        setMenuMainColor: (k, v) => sheetHas('menuMainColorCSS', String(v)) && !sheetHas('menuMainColorCSS', VARS[k] + ':') && rootVars[VARS[k]!] === v,
        setMenuPanelColor: (k, v) => sheetHas('menuPanelColorCSS', String(v)) && !sheetHas('menuPanelColorCSS', VARS[k] + ':') && rootVars[VARS[k]!] === v,
        setMenuTextColor: (k, v) => sheetHas('menuTextColorCSS', String(v)) && !sheetHas('menuTextColorCSS', VARS[k] + ':') && rootVars[VARS[k]!] === v,
        setMenuButtons: (k, v) => sheetHas('menuButtonsCSS', VARS[k] + ':' + String(v)),
        setMenuBg: (_k, v) => sheetHas('menuBgVarCSS', '--lm-menu-bg:url("' + String(v) + '")') && sheetHas('menuBgCSS', 'background-image:url("' + String(v) + '")'),
        setHudColors: (k, v) => (VARS[k] ? sheetHas('hudCSS', VARS[k] + ':' + String(v)) : sheetHas('hudCSS', HUD_RULE[k] + String(v))) && (k !== 'hudMainColor' || logged('.top5-mass-bar', 'background-color', v)),
        setHudFont: () => logged('#overlays-hud', 'font-family', 'Oswald') && sheetHas('hudFontVarCSS', '--lm-hud-font:Oswald'),
        setHudScale: (_k, v) => sheetHas('hudScaleVarCSS', '--lm-hud-scale:' + String(v)) && logged('#overlays-hud', 'font-size', Math.round(20 * Number(v)) + 'px'),
        setHudTransparency: (_k, v) => sheetHas('hudTransparencyCSS', 'opacity:' + String(v)),
        setHudCorners: (_k, v) => rootVars['--lm-radius'] === (v ? '10px' : '0px') && rootVars['--lm-radius-s'] === (v ? '6px' : '0px'),
        setChatColors: (k, v) => sheetHas('chatCSS', CHAT_RULE[k] + String(v)),
        setChatScale: (k, v) => k === 'chatScale' ? sheetHas('chatScaleCSS', '#toast-container{width:' + Math.round(280 * Number(v)) + 'px') :
            sheetHas('chatScaleCSS', 'font-size:' + Math.round(14 * Number(ds['chatScale']) * Number(v)) + 'px}'),
        setMiniMapFont: () => ds['miniMapFontFamily'] === 'Oswald' && count.sectors === 1,
        setMiniMapWidth: (_k, v) => logged('#minimap-hud', 'width', v) && logged('#minimap-hud', 'height', Number(v) + Math.round(20 * Number(v) / 200)),
        setMiniMapSectorsOpacity: (_k, v) => logged('#minimap-sectors', 'opacity', v),
        setCustomBackground: () => DR['_lmBgDirty'] === true,
        setCustomCursor: (_k, v) => sheetHas('cursorCSS', 'url("' + String(v) + '")')
    };
    /* setters that change no page style: the value is drawn from the theme each frame */
    const FRAME = ['setFoodColor', 'changeIndicators'];
    const READERS = ['LMexpress/engine', 'LMexpress/modules', 'LMexpress/utils']
        .filter((d) => fs.existsSync(path.join(root, d)));
    const NOT_READERS = /(app-theme-controls|app-theme-apply|theme-presets|settings-theme|themeworkshop)\.ts$/;
    let readText = '';
    const walk = (d: string) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p); else if (/\.ts$/.test(e.name) && !/\.d\.ts$/.test(e.name) && !NOT_READERS.test(e.name)) readText += fs.readFileSync(p, 'utf8') + '\n';
    });
    READERS.forEach((d) => walk(path.join(root, d)));
    /* defaultSettings.key, ['key'] or a list of the keys ('mbRingColorP1', the Multibox player colours) */
    const isRead = (k: string) => new RegExp('(?:\\.|[\'"])' + k + '\\b').test(readText);
    const rows: Array<{ name: string; cb: string; ok: boolean; how: string }> = [];
    for (const c of ctls) {
        const keep = ds[c.name], keepFam = ds[c.name + 'Family'];
        cssLog.length = 0; Object.keys(sheets).forEach((k) => { delete sheets[k]; }); Object.keys(rootVars).forEach((k) => { delete rootVars[k]; });
        count.indicator = count.sectors = count.depth = 0; DR['_lmBgDirty'] = false; delete els['lm-game-filter'];
        const v = valueFor(c);
        if (c.kind === 'font') (S['setFont'] as (n: string, f: string) => void).call(S, c.name, String(v)); else ds[c.name] = v;
        let ok = false, how = '';
        try {
            if (c.cb && typeof S[c.cb] !== 'function') how = 'no setter ' + c.cb;
            else if (c.cb && CLAIMS[c.cb]) { (S[c.cb] as () => void).call(S); ok = CLAIMS[c.cb]!(c.name, v); how = c.cb; }
            else if (!c.cb || FRAME.indexOf(c.cb) >= 0) {
                if (c.cb) (S[c.cb] as (x: unknown) => void).call(S, v);
                const key = c.kind === 'font' ? c.name + 'Family' : c.name;
                ok = (c.kind !== 'font' || ds[key] === 'Oswald') && isRead(key); how = 'frame:' + key;
            } else how = 'unknown setter ' + c.cb;
        } catch (e) { how = 'threw ' + String(e); }
        rows.push({ name: c.name, cb: c.cb, ok, how });
        ds[c.name] = keep; if (c.kind === 'font') ds[c.name + 'Family'] = keepFam;
    }
    const bad = rows.filter((r) => !r.ok);
    const kinds = ctls.reduce((a: Record<string, number>, c) => { a[c.kind] = (a[c.kind] || 0) + 1; return a; }, {});
    check('#211 item 4: every Theme tab control (' + ctls.length + ', from the real setThemeMenu) changes what it claims: its real setter writes its CSS variable, rule, inline style, class or redraw for a non-default value; a control without a setter is read by a renderer or consumer each frame',
        ctls.length > 120 && bad.length === 0, J({ kinds, bad }));

    /* owner 2026-12-14 ("did you make the background of teamboard/leaderboard/minimap more dark than it was? this is a
     * mistake"): the Team list, leaderboard and minimap boxes keep their background as it was. The one HUD background
     * rule is the theme's: setHudColors gives .hud, .hud-b, .hud-c and the emoji picker the HUD colour (default theme
     * rgba(0,0,0,0.72), unchanged since 2026-12-01) over ogario.v3.css's rgba(0,0,0,.4); hudTransparency 1 sets no
     * opacity. No other rule of ogario.v3.css gives the three boxes (or a bare .hud / .hud-b) a background, an opacity,
     * a filter or a backdrop filter. A darker box needs a change here first. */
    {
        Object.keys(sheets).forEach((k) => { delete sheets[k]; });
        (S['setHudColors'] as () => void).call(S);
        (S['setHudTransparency'] as () => void).call(S);
        const hudCss = sheets['hudCSS'] || '', opCss = sheets['hudTransparencyCSS'] || '';
        const ogCss = fs.readFileSync(path.join(root, 'LMexpress/css/ogario.v3.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
        const boxRe = /(^|[\s>+~])(#top5-hud|#leaderboard-hud|#minimap-hud|\.hud|\.hud-b)(?=$|[.:[#])[^\s>+~]*$/;
        const propRe = /(?:^|;|\s)(?:background(?:-color|-image)?|opacity|-webkit-backdrop-filter|backdrop-filter|filter|mix-blend-mode)\s*:[^;}]*/g;
        const found: string[] = [];
        const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
        for (let m = ruleRe.exec(ogCss); m; m = ruleRe.exec(ogCss)) {
            const props = (m[2]!.match(propRe) || []).map((p) => p.replace(/^[;\s]+/, '').replace(/\s+/g, ''));
            if (!props.length) continue;
            m[1]!.split(',').forEach((sel) => { const s = sel.trim(); if (boxRe.test(s)) found.push(s + '{' + props.join(';') + '}'); });
        }
        check('owner 2026-12-14: the Team list, leaderboard and minimap backgrounds stay as they were: default HUD colour rgba(0,0,0,0.72) and transparency 1; setHudColors writes .hud,.hud-b,.hud-c,.emoji-picker{background-color:<HUD colour>} and --lm-hud-bg; no opacity at transparency 1; ogario.v3.css gives the boxes only the .hud,.hud-b,.hud-c fallback rgba(0,0,0,.4)',
            TDEF['hudColor'] === 'rgba(0,0,0,0.72)' && TDEF['hudTransparency'] === 1 && ds['hudColor'] === TDEF['hudColor'] &&
            hudCss.indexOf('}.hud,.hud-b,.hud-c,.emoji-picker{background-color:rgba(0,0,0,0.72)}') >= 0 &&
            (hudCss.match(/background-color:/g) || []).length === 1 && hudCss.indexOf('--lm-hud-bg:rgba(0,0,0,0.72);') >= 0 &&
            opCss.indexOf('opacity') < 0 && J(found) === J(['.hud{background-color:rgba(0,0,0,.4)}', '.hud-b{background-color:rgba(0,0,0,.4)}']),
            J({ hudCss: hudCss.slice(0, 400), opCss, found }));
    }

    /* #233 owner 2026-12-14 (more fonts with preview): LM_THEME_FONTS is the one list of the font selects (the real
     * addFontBox), setFontFamily and LM_THEME_SCHEMA; the old values keep their family and weight; a family whose
     * name is no CSS identifier is stored quoted (canvas font strings and the HUD CSS take it as it is); a family
     * play.html does not load gets one Google Fonts stylesheet when chosen (none at startup for the old ones, one per
     * family, a failed one removed so a later choice tries again) and its faces are asked for; the preview starts on
     * the first use of a font select and styles every option in its family and weight */
    {
        type Font = { key: string; family: string; label: string; bold: boolean; css?: string };
        const FONTS = tw['LM_THEME_FONTS'] as Font[];
        const fsch = (TSCH['namesFont'] as { choices: string[] }).choices, famSch = (TSCH['namesFontFamily'] as { choices: string[] }).choices;
        const want = ['Titillium Web', "'Exo 2'", 'Play', "'Press Start 2P'", 'Pacifico', 'VT323'];
        const links: Array<Record<string, unknown>> = [], loads: string[] = [];
        const headF = { appendChild: (e: Record<string, unknown>) => { links.push(e); e['parentNode'] = headF; }, removeChild: (e: Record<string, unknown>) => { links.splice(links.indexOf(e), 1); e['parentNode'] = null; } };
        const docKeep = tw['document'], jqKeep = tw['$'];
        tw['document'] = { head: headF, createElement: () => ({}), fonts: { load: (f: string) => { loads.push(f); return Promise.resolve([]); } } };
        const setFont = (n: string, v: string) => (S['setFont'] as (n: string, f: string) => void).call(S, n, v);
        const famOf = (v: string) => { setFont('namesFont', v); return [ds['namesFontFamily'], ds['namesFontWeight']]; };
        const old = J([famOf('ubuntu'), famOf('roboto-bold'), famOf('oswald'), famOf('shojumaru-bold'), famOf('allura'), famOf('no-such-font')]);
        const linksOld = links.length;
        const fresh = J([famOf('titilliumweb-bold'), famOf('exo2'), famOf('play-bold'), famOf('pressstart2p'), famOf('pacifico'), famOf('vt323')]);
        famOf('exo2-bold');
        const hrefs = links.map((l) => String(l['href']));
        (links[0]!['onload'] as () => void)();
        const ident = /^(?:[A-Za-z][A-Za-z0-9-]*(?: [A-Za-z][A-Za-z0-9-]*)*|'[A-Za-z0-9 ]+')$/;
        const failed = links[5]!;
        (failed['onerror'] as () => void)();
        const afterFail = links.length;
        famOf('vt323');
        const afterRetry = links.length;
        /* the real addFontBox and its preview */
        const html: string[] = [], ons: Array<[string, () => void]> = [];
        const opts = FONTS.reduce((a: Array<{ value: string; style: Record<string, string> }>, f) => a.concat([{ value: f.key, style: {} }], f.bold ? [{ value: f.key + '-bold', style: {} }] : []), []);
        tw['$'] = (sel: unknown) => {
            const o: Record<string, unknown> = {};
            o['append'] = (h: string) => { html.push(h); return o; };
            o['val'] = () => o; o['on'] = () => o;
            o['one'] = (ev: string, fn: () => void) => { ons.push([ev, fn]); return o; };
            o['each'] = (fn: (this: unknown) => void) => { if (sel === '.font-box select option') opts.forEach((x) => fn.call(x)); return o; };
            return o;
        };
        links.length = 0;
        S['_lmFontCss'] = {};
        (S['addFontBox'] as (id: string, n: string) => void).call(S, '#theme-main', 'namesFont');
        const optVals = Array.from(html.join('').matchAll(/<option value="([^"]+)">([^<]+)<\/option>/g)).map((m) => m[1] + '=' + m[2]);
        const linksBeforeUse = links.length;
        ons[0]![1](); ons[0]![1]();
        const styled = opts.every((x) => x.style['fontFamily'] === (S['_lmThemeFont'] as (n: string) => Font).call(S, x.value).family + ', sans-serif' && x.style['fontWeight'] === (/-bold$/.test(x.value) ? '700' : '400'));
        tw['document'] = docKeep; tw['$'] = jqKeep;
        check('#233 font choices: LM_THEME_FONTS feeds the schema, setFontFamily and the real addFontBox; old values keep their family and weight, the six new families are stored as valid CSS families, each lazily loaded family adds one stylesheet when chosen (a failed one is removed and retried), its faces are asked for, and the preview starts on first use and styles every option',
            old === J([['Ubuntu', 400], ['Roboto', 700], ['Oswald', 400], ['Shojumaru', 700], ['Allura', 400], ['Ubuntu', 400]]) &&
            fresh === J([['Titillium Web', 700], ["'Exo 2'", 400], ['Play', 700], ["'Press Start 2P'", 400], ['Pacifico', 400], ['VT323', 400]]) &&
            want.every((w) => famSch.indexOf(w) >= 0) && famSch.every((f) => ident.test(f)) &&
            fsch.length === FONTS.length + FONTS.filter((f) => f.bold).length && fsch.indexOf('exo2-bold') >= 0 && fsch.indexOf('pacifico-bold') < 0 &&
            linksOld === 0 && hrefs.length === 6 && hrefs[1] === 'https://fonts.googleapis.com/css2?family=Exo+2:wght@400;700&display=swap' &&
            hrefs.every((h) => /^https:\/\/fonts\.googleapis\.com\/css2\?family=[A-Za-z0-9+]+(?::wght@400;700)?&display=swap$/.test(h)) &&
            J(loads) === J(['400 16px Titillium Web', '700 16px Titillium Web']) && afterFail === 5 && afterRetry === 6 &&
            optVals.length === fsch.length && optVals[0] === 'ubuntu=Ubuntu' && optVals.indexOf('exo2-bold=Exo 2 Bold') >= 0 && optVals.indexOf('pressstart2p=Press Start 2P') >= 0 &&
            linksBeforeUse === 0 && ons.length === 1 && ons[0]![0] === 'mouseenter pointerdown focusin' && links.length === 6 && styled,
            J({ old, fresh, famSch, hrefs, loads, afterFail, afterRetry, optVals, linksBeforeUse, links: links.length, styled }));
    }
}

groups.at('writer');
/* #232 ARCH-01: one validated write of a gameplay setting (setting-writer.js lmSettingWrite) under every writer:
 * a refused (invalid, unknown) value writes nothing, the same value is reported same, the old keys and values are
 * mapped (not on a load, which is folded already), the copy in ogario follows every write (lmSettingSet too), the
 * modes keep the override contract (user: the player's choice; repair and preview: not; load: a held key keeps its
 * forced value unless the stored player's value changed), lmSettingSet and loadSettings and setSettings go through
 * it; no first-party file writes defaultmapsettings itself; each Settings text box's key has the setSettings case
 * that runs its setter (addInputBox applies through setSettings) */
if (groups.on()) {
    const X = ctx as unknown as Record<string, unknown>;
    type WR = { key: string; value: unknown; previous: unknown; same: boolean } | null;
    const LW = X['lmSettingWrite'] as (k: string, v: unknown, m: string) => WR;
    const run = (code: string) => vm.runInContext(code, ctx) as unknown;
    const S1 = ctx.defaultmapsettings as unknown as Record<string, unknown>;
    const keepS = J(S1), ogKeep = ctx.ogario, storedKeep = ctx.localStorage.getItem('ogarioSettings');
    const og: Record<string, unknown> = { showGrid: null, jellyPhisycs: null, macroFeeding: null, profileNumber: null };
    ctx.ogario = og;
    const gridWas = S1['showGrid'];
    const invalidOk = LW('showGrid', 'maybe', 'user') === null && LW('noSuchSetting', 1, 'user') === null && S1['showGrid'] === gridWas && og['showGrid'] === null;
    const sameR = LW('showGrid', gridWas, 'user');
    const sameOk = !!sameR && sameR.same && og['showGrid'] === gridWas;
    const chR = LW('showGrid', !gridWas, 'repair');
    const changeOk = !!chR && !chR.same && chR.previous === gridWas && S1['showGrid'] === !gridWas && og['showGrid'] === !gridWas;
    S1['cellPhysicsMode'] = 'liquid'; S1['jellyPhisycs'] = false;
    const j1 = LW('jellyPhisycs', false, 'user'), j2 = LW('jellyPhisycs', true, 'user'), j3 = LW('jellyPhisycs', 'x', 'user');
    const jellyOk = !!j1 && j1.key === 'cellPhysicsMode' && j1.value === 'liquid' && !!j2 && j2.value === 'jelly' && S1['jellyPhisycs'] === true && og['jellyPhisycs'] === true && j3 === null;
    S1['massFormat'] = 1; const m1 = LW('massFormat', 0, 'user');
    S1['massFormat'] = 3; const m2 = LW('massFormat', '0', 'user');
    const m3 = LW('massFormat', false, 'user');
    const massOk = !!m1 && m1.value === 1 && !!m2 && m2.value === 2 && m3 === null && S1['massFormat'] === 2;
    const ld = LW('jellyPhisycs', false, 'load');
    const loadRawOk = !!ld && ld.key === 'jellyPhisycs' && S1['cellPhysicsMode'] === 'jelly' && S1['jellyPhisycs'] === false;
    S1['jellyPhisycs'] = true;
    S1['macroFeeding'] = 5;
    run("lmSettingsOverride('t232', { macroFeeding: 3 })");
    LW('macroFeeding', 3, 'preview');
    const viewPreview = (run('lmSettingsUserView()') as Record<string, unknown>)['macroFeeding'];
    LW('macroFeeding', 3, 'repair');
    const viewRepair = (run('lmSettingsUserView()') as Record<string, unknown>)['macroFeeding'];
    const keptLoad = LW('macroFeeding', 5, 'load'), liveKept = S1['macroFeeding'];
    LW('macroFeeding', 3, 'user');
    const viewUser = (run('lmSettingsUserView()') as Record<string, unknown>)['macroFeeding'];
    const newLoad = LW('macroFeeding', 7, 'load');
    run("lmSettingsClearOverrides('t232')");
    const overrideOk = viewPreview === 5 && viewRepair === 5 && keptLoad === null && liveKept === 3 && viewUser === 3 && !!newLoad && S1['macroFeeding'] === 7;
    const setOk = run("lmSettingSet('profileNumber', 20, 'test', false)") === true && og['profileNumber'] === 20 && run("lmSettingSet('showGrid', 'maybe', 'test', false)") === false;
    /* the load: fitted through the write, a refused value keeps the one in effect, the copy follows */
    ctx.localStorage.setItem('ogarioSettings', J({ showGrid: gridWas, macroFeeding: 'x' }));
    S1['macroFeeding'] = 9;
    app.loadSettings();
    const loadOk = S1['showGrid'] === gridWas && og['showGrid'] === gridWas && S1['macroFeeding'] === 9 && og['macroFeeding'] === 9;
    /* the sources: the writers go through it; nobody writes defaultmapsettings itself */
    const srcOf = (p: string) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
    const setSrc = mainAst.symbol('setSettings'), loadSrc = mainAst.symbol('loadSettings');
    const sw = srcOf('LMexpress/engine/core/settings/setting-writer.ts');
    const routedOk = /lmSettingWrite\(id, checked, 'user'\)/.test(setSrc) && !/\(defaultmapsettings\) as LmSettingsByName\)\[id\] =/.test(setSrc) &&
        /lmSettingWrite\(option, settings\[option\], 'load'\)/.test(loadSrc) && /function lmSettingSet[\s\S]*?lmSettingWrite\(key, value/.test(sw);
    const direct: string[] = [];
    const walk = (dir: string) => {
        for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
            const p = dir + '/' + e.name;
            if (e.isDirectory()) { if (e.name !== 'vendor' && e.name !== 'node_modules') walk(p); continue; }
            if (!/\.ts$/.test(e.name) || /\.d\.ts$/.test(e.name) || p === 'LMexpress/engine/core/settings/setting-writer.ts') continue;
            /* a day package's tests.ts (LMexpress/challenges, tsconfig.trophy-tests.json) is a node test of its own window stand-in, not runtime code */
            if (e.name === 'tests.ts' && /^LMexpress\/challenges\//.test(dir)) continue;
            srcOf(p).split('\n').forEach((line, i) => {
                const code = line.replace(/\/\*.*?\*\//g, '').replace(/\/\/.*$/, '');
                if (/\b(?:defaultmapsettings|legendmod5)\s*(?:\.[\w$]+|\[[^\]]*\])\s*=(?!=)|\(\(defaultmapsettings\) as \w+\)\[[^\]]*\]\s*=(?!=)/.test(code)) direct.push(p + ':' + (i + 1));
            });
        }
    };
    walk('LMexpress');
    /* reviewed: the slider of a name that is no gameplay setting (no setSettings for it) */
    const directOk = direct.length === 1 && /app-menu-controls\.ts:\d+$/.test(direct[0]!) && /if \(callback\) app\[callback\]\(\);/.test(srcOf('LMexpress/engine/core/app/app-menu-controls.ts'));
    const boxes = Array.from(srcOf('LMexpress/engine/core/app/app-menu-build.ts').matchAll(/this\.addInputBox\("[^"]*", "(\w+)", "[^"]*", "(\w+)"\)/g)).map((m) => [m[1]!, m[2]!]);
    const noCase = boxes.filter((b) => !new RegExp("case '" + b[0] + "':\\s*if \\(!_lmSame\\)\\s*this\\." + b[1] + '\\(\\);').test(setSrc));
    const boxesOk = boxes.length === 4 && noCase.length === 0 && /app\.setSettings\(name, el\.value\)/.test(srcOf('LMexpress/engine/core/app/app-menu-controls.ts'));
    ctx.ogario = ogKeep;
    Object.assign(S1, JSON.parse(keepS) as Record<string, unknown>);
    if (storedKeep === null) ctx.localStorage.removeItem('ogarioSettings'); else ctx.localStorage.setItem('ogarioSettings', storedKeep);
    events.length = 0;
    check('#232 ARCH-01 lmSettingWrite: refused/unknown write nothing, same value, the old Jelly switch and Mass format 0 mapped (not on a load), the copy in ogario, the override modes (user/repair/preview/load), lmSettingSet, loadSettings and setSettings go through it, no other direct write, each text box key has its setSettings case',
        invalidOk && sameOk && changeOk && jellyOk && massOk && loadRawOk && overrideOk && setOk && loadOk && routedOk && directOk && boxesOk,
        J({ invalidOk, sameOk, changeOk, jellyOk, massOk, loadRawOk, overrideOk, setOk, loadOk, routedOk, directOk, direct, boxesOk, boxes, noCase }));
}

/* #241 the video skin preview's enlarged popover plays muted: the real _lmSkinPopoverMedia (app-menu.js) on a
 * fake #skin-popover, its Bootstrap popover tip and fake videos; the markup and the release before a replacement */
if (groups.on()) {
    const menuJs = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-menu.js'), 'utf8').replace(/\r\n/g, '\n');
    const menuAst = sourceAst.symbols(menuJs, 'app-menu.js');
    /* the menuVisibility hook (app-menu-visibility.js) and $('#skin-popover') of _lmSkinPopoverClose */
    const menuHooks: Array<(d: { visible: boolean }) => void> = [];
    const pmCtx = { window: { _lmHooks: { on(n: string, fn: (d: { visible: boolean }) => void) { if (n === 'menuVisibility') menuHooks.push(fn); } } },
        $: (sel: string): unknown => (sel === '#skin-popover' ? a : null) };
    const pm = vm.runInNewContext('({' + menuAst.symbol('_lmSkinPopoverMedia') + ',\n' + menuAst.symbol('_lmSkinPopoverClose') + '})', pmCtx) as
        { _lmSkinPopoverMedia(a: unknown, bind: boolean): void; _lmSkinPopoverClose(): void };
    type FakeVideo = { paused: boolean; muted: boolean; defaultMuted: boolean; loop: boolean; playsInline: boolean; attrs: Record<string, string>;
        plays: number; mutedAtPlay: boolean | null; inlineAtPlay: boolean | null; loads: number; playMode: string; caught: ((e: unknown) => void) | null;
        pause(): void; play(): unknown; load(): void; removeAttribute(n: string): void; setAttribute(n: string, v: string): void };
    const video = (paused: boolean, playMode = 'ok'): FakeVideo => {
        const v: FakeVideo = { paused, muted: false, defaultMuted: false, loop: false, playsInline: false, attrs: { src: 'skin.mp4' },
            plays: 0, mutedAtPlay: null, inlineAtPlay: null, loads: 0, playMode, caught: null,
            pause() { v.paused = true; },
            play() {
                v.plays++; v.mutedAtPlay = v.muted && v.defaultMuted; v.inlineAtPlay = v.playsInline && 'playsinline' in v.attrs;
                if (v.playMode === 'throw') throw new Error('NotSupportedError');
                v.paused = false;
                return { catch(fn: (e: unknown) => void) { v.caught = fn; return this; } };
            },
            load() { v.loads++; },
            removeAttribute(n: string) { delete v.attrs[n]; },
            setAttribute(n: string, val: string) { v.attrs[n] = val; } };
        return v;
    };
    const el = {}, other = {};
    const handlers: Array<{ ev: string; fn: (e: { target: unknown }) => void }> = [];
    const tip = { cls: '', vids: [] as FakeVideo[], hasClass(c: string) { return tip.cls === c; }, find(sel: string) { return { toArray: () => sel === '.popover-content video' ? tip.vids.slice() : [] }; } };
    let pop: { $tip?: typeof tip; inState?: { click?: boolean } } | undefined;
    const thumbs = [video(false), video(true)];
    /* the thumbnails' own handlers (VP-R03: play while the enlarged view is open) */
    const thumbH: Array<{ ev: string; fn: (this: FakeVideo) => void }> = [];
    let hideCalls = 0;
    const a = {
        0: el,
        data(k: string) { return k === 'bs.popover' ? pop : undefined; },
        off(ns: string) { for (let i = handlers.length - 1; i >= 0; i--) if (handlers[i]!.ev.endsWith(ns)) handlers.splice(i, 1); return a; },
        on(ev: string, fn: (e: { target: unknown }) => void) { handlers.push({ ev, fn }); return a; },
        children(sel: string) {
            const set = {
                /* the video preview's own thumbnail (_lmSkinPopoverClose acts on the video anchor only, VP-R05) */
                length: sel === '#videoskinpreview' ? 1 : 0,
                each(fn: (this: FakeVideo) => void) { if (sel === 'video') thumbs.forEach((t) => fn.call(t)); return set; },
                off(ns: string) { for (let i = thumbH.length - 1; i >= 0; i--) if (thumbH[i]!.ev.endsWith(ns)) thumbH.splice(i, 1); return set; },
                on(ev: string, fn: (this: FakeVideo) => void) { if (sel === 'video') thumbH.push({ ev, fn }); return set; }
            };
            return set;
        },
        /* Bootstrap's hide: its hide event, then the tip is no longer open */
        popover(cmd: string) { if (cmd === 'hide') { hideCalls++; fire('hide'); tip.cls = ''; } return a; }
    };
    const fire = (ev: string, target: unknown = el) => handlers.filter((h) => h.ev.startsWith(ev + '.bs.popover.')).forEach((h) => h.fn({ target }));
    const playThumb = (t: FakeVideo) => { t.paused = false; thumbH.filter((h) => h.ev === 'play.lmSkinPv').forEach((h) => h.fn.call(t)); };
    /* no popover yet: binding twice leaves one set of handlers (show, inserted, shown, hide) and one menu hook */
    pm._lmSkinPopoverMedia(a, true);
    pm._lmSkinPopoverMedia(a, true);
    const onceOk = handlers.length === 4 && handlers.every((h) => /\.lmSkinPv$/.test(h.ev)) && menuHooks.length === 1 && thumbH.length === 0;
    /* the open: a playing thumbnail paused, a paused one untouched; the open popover's video plays muted and inline */
    const big = video(true);
    pop = { $tip: tip }; tip.vids = [big];
    fire('show', other);
    const childEventOk = thumbs[0]!.paused === false;
    fire('show');
    const showPausedOk = thumbs[0]!.paused === true;
    /* the opening click on the thumbnail's own controls started it after show: paused at shown too */
    thumbs[1]!.paused = false;
    tip.cls = 'in';
    fire('shown', other);
    const childShownOk = big.plays === 0 && thumbs[1]!.paused === false;
    fire('shown');
    const openOk = showPausedOk && thumbs[0]!.paused && thumbs[1]!.paused && thumbs[1]!.plays === 0 && big.plays === 1 && big.mutedAtPlay === true &&
        big.inlineAtPlay === true && big.loop === true && typeof big.caught === 'function';
    let rejectOk = true;
    try { big.caught!(new Error('NotAllowedError')); } catch (eR) { rejectOk = false; }
    /* VP-R03: open, a thumbnail started again (its own controls, a tap that was no anchor click) is paused at once;
     * the enlarged view closed, a thumbnail plays as the player wants */
    playThumb(thumbs[0]!);
    const reThumbOpen = thumbs[0]!.paused === true && thumbH.length === 1;
    tip.cls = '';
    playThumb(thumbs[1]!);
    const reThumbClosed = thumbs[1]!.paused === false;
    thumbs[1]!.paused = true; tip.cls = 'in';
    const reThumbOk = reThumbOpen && reThumbClosed;
    /* VP-R01: at inserted (the tip just put in the page, before Bootstrap's placement and fade and so before
     * shown) the enlarged video is already muted, inline and looping, with no play() of its own; only this
     * anchor's event counts. The vendored Bootstrap 3.4.1 show: setContent, then the insert and inserted in the
     * same call, shown only after it */
    const ins = video(true);
    tip.vids = [ins]; tip.cls = '';
    fire('inserted', other);
    const insChildOk = ins.muted === false && ins.playsInline === false;
    fire('inserted');
    const insertedOk = insChildOk && ins.muted && ins.defaultMuted && ins.playsInline && 'playsinline' in ins.attrs && ins.loop && ins.plays === 0;
    tip.vids = [big]; tip.cls = 'in';
    const bs = fs.readFileSync(path.join(root, 'LMexpress/vendor/bootstrap-3.4.1.min.js'), 'utf8');
    const bsShowAt = bs.indexOf('m.prototype.show=function');
    const bsShow = bsShowAt < 0 ? '' : bs.slice(bsShowAt, bs.indexOf('m.prototype.applyPlacement', bsShowAt));
    const bsI = (s: string): number => bsShow.indexOf(s);
    const bsOrderOk = bsShow.length > 0 && bsI('this.setContent()') > 0 && bsI('this.setContent()') < bsI('o.insertAfter(this.$element)') &&
        bsI('o.insertAfter(this.$element)') < bsI('trigger("inserted.bs."+this.type)') && bsI('trigger("inserted.bs."+this.type)') < bsI('trigger("shown.bs."+i.type)');
    /* a play() that throws and a popover closed before its shown: nothing escapes, nothing plays */
    const thrower = video(true, 'throw');
    tip.vids = [thrower];
    let throwOk = true;
    try { fire('shown'); } catch (eT) { throwOk = false; }
    throwOk = throwOk && thrower.plays === 1 && thrower.mutedAtPlay === true;
    const closed = video(true);
    tip.vids = [closed]; tip.cls = '';
    fire('shown');
    const closedOk = closed.plays === 0;
    /* the close: the enlarged video paused and freed; the thumbnail stays paused (no audible resume) */
    tip.vids = [big]; tip.cls = 'in';
    fire('hide');
    const hideOk = big.paused && !('src' in big.attrs) && big.loads === 1 && thumbs[0]!.paused && thumbs[0]!.plays === 0 && thumbH.length === 0;
    /* VP-R02: the menu hidden (Play, Spectate, Escape, a direct hide: the one menuVisibility detector) while the
     * enlarged view plays: it is closed through Bootstrap's hide (the video paused and freed), the click toggle
     * told it is closed (the next click opens it again), the anchor's handlers kept; the menu shown, or hidden
     * with nothing open: nothing. Leaving the Home tab (switchMenuTabs) closes it too */
    fire('show');
    const menuVid = video(true);
    tip.vids = [menuVid]; tip.cls = 'in'; pop!.inState = { click: true };
    fire('inserted'); fire('shown');
    const menuPlaying = menuVid.paused === false && menuVid.muted;
    menuHooks[0]!({ visible: false });
    const menuClosed = hideCalls === 1 && pop!.inState!.click === false && menuVid.paused && !('src' in menuVid.attrs) && menuVid.loads === 1 &&
        tip.cls === '' && handlers.length === 4 && thumbH.length === 0;
    menuHooks[0]!({ visible: false });
    menuHooks[0]!({ visible: true });
    const menuIdle = hideCalls === 1;
    /* opened again after the menu came back: one fresh muted video, one set of handlers */
    const reVid = video(true);
    fire('show'); tip.vids = [reVid]; tip.cls = 'in'; fire('inserted'); fire('shown');
    const menuReopen = reVid.plays === 1 && reVid.mutedAtPlay === true && handlers.length === 4 && thumbH.length === 1;
    fire('hide');
    const panelsJs = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-menu-panels.js'), 'utf8').replace(/\r\n/g, '\n');
    const smt = sourceAst.symbols(panelsJs, 'app-menu-panels.js').symbol('switchMenuTabs');
    const tabOk = /if \(o !== '#main-panel' && typeof this\._lmSkinPopoverClose === 'function'\) \{\s*try \{\s*this\._lmSkinPopoverClose\(\);/.test(smt) &&
        smt.indexOf('_lmSkinPopoverClose') < smt.indexOf(".not(o).stop(true, true).css('display', 'none')", smt.indexOf("$('.menu-panel')"));
    const menuOk = menuPlaying && menuClosed && menuIdle && menuReopen && tabOk;
    /* a replacement: the open video freed, every handler removed; no popover at all is no error */
    const again = video(false);
    tip.vids = [again];
    fire('show');
    pm._lmSkinPopoverMedia(a, false);
    const releaseOk = handlers.length === 0 && thumbH.length === 0 && again.paused && !('src' in again.attrs) && again.loads === 1;
    pop = undefined;
    let noPopOk = true;
    try { pm._lmSkinPopoverMedia(a, false); } catch (eN) { noPopOk = false; }
    /* the sources: the enlarged markup (autoplay muted loop in data-content, attribute-safe src), the thumbnail and
     * the image preview as before, the release before each replacement, the sanitizer entry unchanged */
    const csp = menuAst.symbol('changeSkinPreview'), ssp = menuAst.symbol('setSkinPreview');
    const markupOk = csp.includes(`.attr('data-content', $('<div>').append($('<video width="350" autoplay muted loop></video>').attr('src', _lmVidSrc)).html())`) &&
        csp.includes(`$('<video id="videoskinpreview" width="350" controls></video>').attr('src', _lmVidSrc)`) &&
        csp.includes(`$('<div>').append($('<img width="500">').attr('src', String(e.src))).html()`) &&
        /this\._lmSkinPopoverMedia\(\$\("#skin-popover"\), false\);\s*\$\("#skin-preview"\)\.children\(\)\.remove\(\);/.test(csp) &&
        /this\._lmSkinPopoverMedia\(\$\("#skin-popover"\), true\);/.test(csp) && (csp.match(/_lmSkinPopoverMedia/g) || []).length === 2;
    const replaceOk = /if \(e === 'skin-preview'\)\s*this\._lmSkinPopoverMedia\(\$\('#skin-popover'\), false\);[\s\S]*\.empty\(\)/.test(ssp) &&
        ssp.indexOf('_lmSkinPopoverMedia') < ssp.indexOf('.empty()');
    const sanitizerOk = /whiteList\['video'\] = \['src','width','height','autoplay','loop','muted'\];/.test(fs.readFileSync(path.join(root, 'LMexpress/modules/boot/inline/popover-video.ts'), 'utf8'));
    check('#241 the enlarged video skin popover: autoplay muted loop in its data-content, muted and inline already at inserted (before Bootstrap\'s fade and shown, VP-R01), on shown only that popover\'s video plays (a refused or throwing play() is caught, no retry), a playing thumbnail is paused while it is open (at show, at shown and when started again, VP-R03) and not resumed, hiding the menu or leaving the Home tab closes it (VP-R02), hide and a replacement pause and free it and remove the handlers (bound once), image preview and sanitizer unchanged',
        onceOk && childEventOk && childShownOk && openOk && rejectOk && reThumbOk && insertedOk && bsOrderOk && throwOk && closedOk && hideOk && menuOk &&
            releaseOk && noPopOk && markupOk && replaceOk && sanitizerOk,
        J({ onceOk, childEventOk, childShownOk, openOk, rejectOk, reThumbOk, insertedOk, bsOrderOk, throwOk, closedOk, hideOk,
            menuPlaying, menuClosed, menuIdle, menuReopen, tabOk, releaseOk, noPopOk, markupOk, replaceOk, sanitizerOk }));
}

/* #241 VP-R04 (review 7696449328): overlapping Bootstrap transitions. The real Tooltip show, hide, toggle, enter
 * and leave of the vendored bootstrap-3.4.1.min.js (tip, content, placement and the transition end faked) with the
 * real _lmSkinPopoverMedia / _lmSkinPopoverClose (app-menu.js); the animation option as the video anchor's markup
 * in changeSkinPreview gives it (Bootstrap's getOptions reads the anchor's data attributes). A: open, the menu
 * hidden at once, back and reopened by a click before the transition ends, then the transition callbacks in their
 * order; B: clicks open, close, open inside the fade. Then: one attached open tip, its aria-describedby and the
 * click toggle right, exactly one playing video (muted, in the tip, played once), the earlier ones freed, nothing
 * playing detached; closed (A) or replaced (B): nothing plays, everything freed. With the fade (the old markup)
 * the same steps detach the playing reopened tip (the review's fixture) */
if (groups.on()) {
    const menuJs = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-menu.js'), 'utf8').replace(/\r\n/g, '\n');
    const menuAst = sourceAst.symbols(menuJs, 'app-menu.js');
    const bsSrc = fs.readFileSync(path.join(root, 'LMexpress/vendor/bootstrap-3.4.1.min.js'), 'utf8');
    const tStart = bsSrc.lastIndexOf('function(g){"use strict";var o=["sanitize"', bsSrc.indexOf('m.prototype.show=function'));
    const tEnd = tStart < 0 ? -1 : bsSrc.indexOf('}(jQuery)', bsSrc.indexOf('g.fn.tooltip.noConflict', tStart));
    const tipSrc = tStart < 0 || tEnd < 0 ? '' : bsSrc.slice(tStart, tEnd + 1);
    const optsOk = bsSrc.includes('prototype.getOptions=function(t){var e=this.$element.data();') && bsSrc.includes('(t=g.extend({},this.getDefaults(),e,t))');
    /* the anchors of changeSkinPreview: the video one first, then the image one */
    const anchors = [...menuAst.symbol('changeSkinPreview').matchAll(/\$\('<a href="#" id="skin-popover"([^']*)><\/a>'\)/g)].map((m) => m[1] as string);
    const videoAnim = !(anchors.length === 2 && /\sdata-animation="false"/.test(anchors[0] as string));
    const imageAnimOk = anchors.length === 2 && !/data-animation/.test(anchors[1] as string);
    type BV = { paused: boolean; muted: boolean; defaultMuted: boolean; loop: boolean; playsInline: boolean; attrs: Record<string, string>; plays: number;
        pause(): void; play(): unknown; load(): void; removeAttribute(n: string): void; setAttribute(n: string, v: string): void };
    const bv = (): BV => {
        const v: BV = { paused: true, muted: false, defaultMuted: false, loop: false, playsInline: false, attrs: { src: 'skin.mp4' }, plays: 0,
            pause() { v.paused = true; },
            play() { v.plays++; v.paused = false; return { catch() { return this; } }; },
            load() { }, removeAttribute(n: string) { delete v.attrs[n]; }, setAttribute(n: string, val: string) { v.attrs[n] = val; } };
        return v;
    };
    type Run = { attached: boolean; open: boolean; aria: boolean; click: boolean; playing: number; current: boolean; muted: boolean; plays: number;
        oldFreed: boolean; detachedPlaying: number; after: { playing: number; freed: boolean; attached: boolean; aria: boolean }; img?: ImgRun };
    type ImgRun = { hooks: number; attached: boolean; open: boolean; aria: boolean; click: boolean; hides: number; clickClose: boolean; clickReopen: boolean };
    const run = (anim: boolean, mode: 'menu' | 'clicks' | 'image' | 'imageFirst'): Run | null => {
        if (!tipSrc) return null;
        const el = { ownerDocument: { documentElement: {} } };
        const all: BV[] = [];
        const tw = {
            0: { offsetWidth: 100, offsetHeight: 100 }, cls: new Set<string>(), attached: false, vids: [] as BV[], queue: [] as Array<() => void>,
            addClass(c: string) { c.split(/\s+/).filter(Boolean).forEach((x) => tw.cls.add(x)); return tw; },
            removeClass(c: string) { c.split(/\s+/).filter(Boolean).forEach((x) => tw.cls.delete(x)); return tw; },
            hasClass(c: string) { return tw.cls.has(c); },
            detach() { tw.attached = false; return tw; }, css() { return tw; }, data() { return tw; }, attr() { return tw; },
            insertAfter() { tw.attached = true; return tw; }, appendTo() { tw.attached = true; return tw; },
            one(_ev: string, fn: () => void) { tw.queue.push(fn); return tw; }, emulateTransitionEnd() { return tw; },
            find(sel: string) { return { toArray: () => (sel === '.popover-content video' ? tw.vids.slice() : []) }; }
        };
        const handlers: Array<{ ev: string; fn: (e: { target: unknown }) => void }> = [];
        const thumb = bv();
        let aria: string | null = null;
        /* VP-R05: the anchor is the video preview's (its #videoskinpreview thumbnail) or the image preview's */
        let isVideo = true;
        let hides = 0;
        type BT = Record<string, unknown> & { inState: { click: boolean }; toggle(e: unknown): void };
        let bt = null as unknown as BT;
        const a = {
            0: el,
            data(k: string) { return k === 'bs.popover' ? bt : undefined; },
            attr(n: string, v?: string) { if (n === 'aria-describedby' && v !== undefined) aria = v; return a; },
            removeAttr(n: string) { if (n === 'aria-describedby') aria = null; return a; },
            trigger(ev: string | { type: string }) {
                const type = typeof ev === 'string' ? ev : ev.type;
                handlers.filter((h) => h.ev === type || h.ev.startsWith(type + '.')).forEach((h) => h.fn({ target: el }));
                return a;
            },
            off(ns: string) { for (let i = handlers.length - 1; i >= 0; i--) if (handlers[i]!.ev.endsWith(ns)) handlers.splice(i, 1); return a; },
            on(ev: string, fn: (e: { target: unknown }) => void) { handlers.push({ ev, fn }); return a; },
            children(sel?: string) {
                const set = { length: isVideo && sel === '#videoskinpreview' ? 1 : 0,
                    each(fn: (this: BV) => void) { if (isVideo) fn.call(thumb); return set; }, off() { return set; }, on() { return set; } };
                return set;
            },
            popover(cmd: string) { if (cmd === 'hide') { hides++; (bt['hide'] as () => void).call(bt); } return a; }
        };
        const G = Object.assign((x: unknown): unknown => (x === tw ? tw : x === el ? a : x), {
            fn: {} as Record<string, { Constructor?: { prototype: object } }>, support: { transition: { end: 'transitionend' } },
            contains: () => true,
            Event: function GEvent(this: { type: string } | undefined, type: string): { type: string } {
                if (!(this instanceof (G.Event as unknown as new (t: string) => object))) return new (G.Event as unknown as new (t: string) => { type: string })(type);
                (this as { type: string }).type = type;
                return this as { type: string };
            } as unknown as (type: string) => { type: string }
        });
        (G.Event as unknown as { prototype: { isDefaultPrevented(): boolean } }).prototype.isDefaultPrevented = () => false;
        vm.runInNewContext('(' + tipSrc + ')(G)', { G, clearTimeout: () => { }, setTimeout: () => 0, document: {} });
        const Ctor = G.fn['tooltip'] && G.fn['tooltip'].Constructor;
        if (!Ctor) return null;
        bt = Object.assign(Object.create(Ctor.prototype) as object, {
            type: 'popover', enabled: true, $element: a, inState: { click: false, hover: false, focus: false }, hoverState: null, timeout: null,
            options: { animation: anim, placement: 'right', delay: 0, container: false, html: true },
            tip(this: { $tip?: unknown }) { this.$tip = tw; return tw; },
            hasContent: () => true, getUID: () => 'popover7', getPosition: () => ({}), getCalculatedOffset: () => ({ top: 0, left: 0 }),
            applyPlacement() { tw.addClass('in'); },
            /* Popover's setContent: the content replaced (a fresh enlarged video), the classes cleared */
            setContent() {
                if (isVideo) { const v = bv(); all.push(v); tw.vids = [v]; } else tw.vids = [];
                tw.removeClass('fade top bottom left right in');
            }
        }) as unknown as BT;
        const menuHooks: Array<(d: { visible: boolean }) => void> = [];
        const pm = vm.runInNewContext('({' + menuAst.symbol('_lmSkinPopoverMedia') + ',\n' + menuAst.symbol('_lmSkinPopoverClose') + '})', {
            window: { _lmHooks: { on(n: string, fn: (d: { visible: boolean }) => void) { if (n === 'menuVisibility') menuHooks.push(fn); } } },
            $: (sel: string): unknown => (sel === '#skin-popover' ? a : null)
        }) as { _lmSkinPopoverMedia(a: unknown, bind: boolean): void; _lmSkinPopoverClose(): void };
        const click = (): void => bt.toggle({ currentTarget: el });
        const settle = (): void => { const q = tw.queue.splice(0); q.forEach((f) => f.call(tw[0])); };
        let img: ImgRun | undefined;
        if (mode === 'image' || mode === 'imageFirst') {
            /* VP-R05: an image preview (its fade on, no video handlers) after a video one (bound, then unbound by the
             * replacement: the once-per-page menu hook stays) or before any video; opened by a click, then the menu
             * hidden and shown, the Home tab left and the menu hidden again before its fade ends: it stays open */
            if (mode === 'image') { pm._lmSkinPopoverMedia(a, true); pm._lmSkinPopoverMedia(a, false); }
            isVideo = false;
            click();
            menuHooks.forEach((h) => h({ visible: false }));
            menuHooks.forEach((h) => h({ visible: true }));
            pm._lmSkinPopoverClose();
            menuHooks.forEach((h) => h({ visible: false }));
            settle();
            img = { hooks: menuHooks.length, attached: tw.attached, open: tw.hasClass('in'), aria: aria === 'popover7', click: bt.inState.click === true,
                hides, clickClose: false, clickReopen: false };
            /* its own click toggle as before: closed, opened, closed */
            click(); settle();
            img.clickClose = !tw.attached && aria === null && !bt.inState.click;
            click(); settle();
            img.clickReopen = tw.attached && tw.hasClass('in') && aria === 'popover7' && bt.inState.click;
            click(); settle();
            /* a video preview afterwards (no fade): the menu steps of A, closed by the menu below */
            isVideo = true;
            (bt['options'] as { animation: boolean }).animation = false;
            mode = 'menu';
        }
        pm._lmSkinPopoverMedia(a, true);
        const viaMenu = !!img;
        if (mode === 'menu') {
            click();
            menuHooks[0]!({ visible: false });
            menuHooks[0]!({ visible: true });
            click();
        } else {
            click(); click(); click();
        }
        settle();
        const playing = all.filter((v) => !v.paused);
        const cur = tw.vids[0];
        const res: Run = {
            attached: tw.attached, open: tw.hasClass('in'), aria: aria === 'popover7', click: bt.inState.click === true,
            playing: playing.length, current: playing.length === 1 && playing[0] === cur, muted: !!cur && cur.muted && cur.defaultMuted && cur.playsInline,
            plays: cur ? cur.plays : 0, oldFreed: all.slice(0, -1).every((v) => v.paused && !('src' in v.attrs)),
            detachedPlaying: tw.attached ? 0 : playing.length, after: { playing: 0, freed: false, attached: false, aria: false }
        };
        if (img) res.img = img;
        /* after an image: the video closed by the menu hook (still the video's close) */
        if (viaMenu) menuHooks.forEach((h) => h({ visible: false })); else if (mode === 'menu') click(); else pm._lmSkinPopoverMedia(a, false);
        settle();
        res.after = { playing: all.filter((v) => !v.paused).length, freed: all.every((v) => !('src' in v.attrs)), attached: tw.attached, aria: aria !== null };
        return res;
    };
    /* VP-R05: the image preview kept open with its state (no programmatic hide, no stale transition), its own clicks
     * as before; then a video preview closes and frees as A */
    const imgGood = (r: Run | null, hooks: number): boolean => !!r && !!r.img && r.img.hooks === hooks && r.img.attached && r.img.open && r.img.aria &&
        r.img.click && r.img.hides === 0 && r.img.clickClose && r.img.clickReopen && good(r) && !r.after.attached && !r.after.aria;
    const imageRun = run(true, 'image'), imageFirstRun = run(true, 'imageFirst');
    const good = (r: Run | null): boolean => !!r && r.attached && r.open && r.aria && r.click && r.playing === 1 && r.current && r.muted && r.plays === 1 &&
        r.oldFreed && r.detachedPlaying === 0 && r.after.playing === 0 && r.after.freed;
    const menuRun = run(videoAnim, 'menu'), clickRun = run(videoAnim, 'clicks');
    /* the review's fixture: with the fade the reopened playing tip is detached */
    const fadeRun = run(true, 'menu');
    const fadeRepro = !!fadeRun && !fadeRun.attached && fadeRun.open && !fadeRun.aria && fadeRun.playing === 1 && fadeRun.plays === 2;
    check('#241 VP-R04: the video skin preview\'s anchor has no fade (data-animation false, the image preview keeps it), so with the real Bootstrap 3.4.1 Tooltip a menu hidden while it opened and a reopen before the transition ended, or quick clicks open/close/open, leave one attached open tip with its aria-describedby and click state, exactly one playing muted video (played once), the earlier ones freed and nothing playing detached; closed or replaced: nothing plays (with the fade the same steps detach the playing tip)',
        tipSrc.length > 0 && optsOk && !videoAnim && imageAnimOk && good(menuRun) && good(clickRun) && fadeRepro,
        J({ tipSrc: tipSrc.length, optsOk, videoAnim, imageAnimOk, menuRun, clickRun, fadeRun }));
    check('#241 VP-R05 (review 7701354500): the menu hook and the Home-tab close act on the video preview only: an open image preview (its fade on), after a video preview or before any, stays attached and open with its aria-describedby and click state through menu hidden/shown and Home left (no hide, no stale transition), its own clicks close and reopen it as before; a video preview afterwards still opens muted once and is closed and freed by the menu',
        tipSrc.length > 0 && imgGood(imageRun, 1) && imgGood(imageFirstRun, 0),
        J({ imageRun, imageFirstRun }));
}

/* #265 / #264 / #254 wave 8 intakes: profiles, Quick HUD, Theme Workshop history, touch layouts, HUD editor, reset */
if (groups.on()) {
    /* BGI-R26 / BGI-R28 / MED-PROFILE-PREVIEW: the real skin field handlers of app-ui-bindings.js */
    const ub = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-ui-bindings.js'), 'utf8').replace(/\r\n/g, '\n');
    const skinM = /\$\(document\)\.on\(`input click`, `#skin`, [^\n]*?(function \(ev\) \{[\s\S]*?\n {12}\})\);/.exec(ub);
    const exM = /'\.skin \.example-url a', [^\n]*?(function \(event\) \{[\s\S]*?\n {12}\})\);/.exec(ub);
    const shown: string[] = [];
    let timer: (() => void) | null = null, saves = 0;
    const app = { selectedProfile: 2, checkSkinURL: (s: string) => s, setSkinPreview: (v: string, id: string) => { shown.push(id + '=' + v); }, saveProfileFields() { saves++; } };
    const uc: Record<string, unknown> = { app, _lmSkinInputT: null, clearTimeout() { }, setTimeout: (f: () => void) => { timer = f; return 1; },
        profiles: [{ skinURL: 'a' }, { skinURL: 'b' }, { skinURL: 'c' }], $: () => ({ val() { return this; }, click() { return this; } }) };
    vm.createContext(uc);
    const onSkin = skinM ? vm.runInContext('(' + skinM[1] + ')', uc) as (this: unknown, ev: unknown) => void : null;
    const onEx = exM ? vm.runInContext('(' + exM[1] + ')', uc) as (this: unknown, ev: unknown) => void : null;
    const runTimer = () => { const f = timer; timer = null; if (f) f(); };
    let typed = '', replaced = '';
    if (onSkin) {
        onSkin.call({ value: 'new' }, { type: 'input' }); runTimer();
        typed = shown.join();
        shown.length = 0;
        onSkin.call({ value: 'old-edit' }, { type: 'input' });
        uc['profiles'] = [{ skinURL: 'a' }, { skinURL: 'b' }, { skinURL: 'imported' }];
        runTimer();
        replaced = shown.join();
    }
    if (onEx) onEx.call({ href: 'https://i.imgur.com/x.png' }, { preventDefault() { } });
    check('#265 MED-PROFILE-PREVIEW / #254 BGI-R28: a skin typed shows on its profile after 300 ms, but not on a list an import or a sync loaded meanwhile (the old edit replaced the new profile\'s preview)',
        !!onSkin && typed === 'skin-preview=new,profile-2=new' && replaced === '', J({ typed, replaced }));
    check('#254 BGI-R26: a skin example picked is saved in the profile at once (only typing saved the field; a reload brought the old skin back)',
        !!onEx && saves === 1, J({ found: !!onEx, saves }));
}
if (groups.on()) {
    /* BGI-R27: the real saveProfileFields / setPlayerSettings: '' is the server's colour (a profile without one was given
     * the last profile's colour at Play, and an emptied field kept the old one) */
    const idSyms = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-profile-identity.js'), 'utf8'), 'app-profile-identity.js');
    const field: Record<string, string> = { '#nick': 'B', '#clantag': '', '#skin': '', '#color': '' };
    const pc: Record<string, unknown> = { console,
        profiles: [{ nick: 'A', clanTag: '', skinURL: '', color: '#ff0000' }, { nick: 'B', clanTag: '', skinURL: '', color: '' }],
        ogarcopythelb: { nick: 'A', clanTag: '', skinURL: '', color: '#ff0000' }, ogario: { play: false }, $: (s: string) => ({ val: () => field[s] }) };
    vm.createContext(pc);
    const o = vm.runInContext('({' + idSyms.symbol('saveProfileFields') + ',\n' + idSyms.symbol('setPlayerSettings') + '})', pc) as Record<string, unknown> & { saveProfileFields(): void; setPlayerSettings(): void };
    Object.assign(o, { selectedProfile: 1, checkSkinURL: (s: string) => s, saveSettings() { }, _lmProfileLabels() { }, clearOwnCustomSkin() { }, sendElClanTag() { }, findOwnedVanillaSkin() { } });
    o.setPlayerSettings();
    const list = pc['profiles'] as Array<{ color: string }>;
    const play = list[1]!.color === '' && (pc['ogarcopythelb'] as { color: string }).color === '';
    o['selectedProfile'] = 0;
    o.saveProfileFields();
    const cleared = list[0]!.color === '';
    field['#color'] = '#00ff00'; o.saveProfileFields();
    const picked = list[0]!.color === '#00ff00';
    check('#254 BGI-R27: an empty profile colour (the server\'s) is kept at Play and saved from the field; a picked one as before',
        play && cleared && picked, J({ play, cleared, picked, list, ogar: pc['ogarcopythelb'] }));
}
if (groups.on()) {
    /* #254 BGI-R22/R23: the real _lmReadProfileList with the real lmUtil (utils/_namespace.js): a stored visible or hidden
     * list that is no list (damaged JSON, an object) reads as empty, so the next write replaces it; its raw text is kept
     * first in '<key>.lmBroken' (#212). A good list, an empty one and none keep no copy. */
    const ls: Record<string, string> = {};
    const rc: Record<string, unknown> = { console, localStorage: { getItem: (k: string) => (k in ls ? ls[k] : null), setItem: (k: string, v: string) => { ls[k] = String(v); }, removeItem: (k: string) => { delete ls[k]; } } };
    rc['window'] = rc;
    vm.createContext(rc);
    vm.runInContext(_lmReadSource('LMexpress/modules/utils/_namespace.js'), rc);
    const pSyms = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-profiles.js'), 'utf8'), 'app-profiles.js');
    const rd = vm.runInContext('({' + pSyms.symbol('_lmReadProfileList') + '})', rc) as { _lmReadProfileList(k: string): { raw: string | null; list: unknown[] } };
    ls['ogarioPlayerProfiles'] = '[{"nick":"Kept","clanTag":"T"},';
    ls['ogarioPlayerProfilesExtra'] = '{"nick":"Hidden"}';
    const vis = rd._lmReadProfileList('ogarioPlayerProfiles'), hid = rd._lmReadProfileList('ogarioPlayerProfilesExtra');
    const copy = (k: string): string => { try { return String((JSON.parse(ls[k + '.lmBroken'] || 'null') as { raw?: string } | null)?.raw ?? ''); } catch (e) { return ''; } };
    const kept = { vis: copy('ogarioPlayerProfiles'), hid: copy('ogarioPlayerProfilesExtra') };
    delete ls['ogarioPlayerProfiles.lmBroken']; delete ls['ogarioPlayerProfilesExtra.lmBroken'];
    ls['ogarioPlayerProfiles'] = '[{"nick":"A"}]'; ls['ogarioPlayerProfilesExtra'] = '[]';
    const good = rd._lmReadProfileList('ogarioPlayerProfiles').list.length === 1 && rd._lmReadProfileList('ogarioPlayerProfilesExtra').list.length === 0;
    delete ls['ogarioPlayerProfilesExtra'];
    rd._lmReadProfileList('ogarioPlayerProfilesExtra');
    const noCopies = !Object.keys(ls).some((k) => /\.lmBroken$/.test(k));
    check('#254 BGI-R22/R23: a damaged visible or hidden profile list keeps its raw text in <key>.lmBroken before it is replaced (it was overwritten with no copy); good, empty and absent lists keep none',
        vis.list.length === 0 && hid.list.length === 0 && kept.vis === '[{"nick":"Kept","clanTag":"T"},' && kept.hid === '{"nick":"Hidden"}' && good && noCopies,
        J({ kept, good, noCopies, keys: Object.keys(ls) }));
}
if (groups.on()) {
    /* #254 BGI-R10: the real application.setSettings with the real lmDiagSetting / lmDiagOwnSwitch (rooms/private-rooms.js):
     * once the error reports are off, a write that brings them back on outside the player's own switch (an import, a sync
     * pull, a settings history Restore and a script all go through setSettings) is refused: the setting, its switch and
     * the sender stay off. The switch itself turns them on; off works from anywhere. */
    let ok = false, info: unknown = null;
    try {
        class El { id = ''; closest(sel: string): El | null { return sel === '[data-lm-key="errorReports"]' && this.id === 'row' ? this : null; } }
        const dms: Record<string, unknown> = { errorReports: false };
        const sent: boolean[] = [], ui: string[] = [];
        const sc: Record<string, unknown> = { console, Element: El, defaultmapsettings: dms, LM_SETTINGS_DEFAULTS: { errorReports: true },
            lmSettingWrite: (k: string, v: unknown) => { const prev = dms[k]; dms[k] = v; return { key: k, value: v, previous: prev, same: prev === v }; },
            lmDiagSetEnabled: (on: boolean) => { sent.push(on); return on; } };
        sc['window'] = sc;
        vm.createContext(sc);
        const prSyms = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/rooms/private-rooms.js'), 'utf8'), 'private-rooms.js');
        vm.runInContext(prSyms.symbol('lmDiagOwnSwitch') + '\n' + prSyms.symbol('lmDiagSetting'), sc);
        sc['lmDiag'] = { setting: sc['lmDiagSetting'], setEnabled: sc['lmDiagSetEnabled'], enabled: () => false };
        const a = vm.runInContext('({' + mainAst.symbol('setSettings') + '})', sc) as { setSettings(id: string, v: unknown): void } & Record<string, unknown>;
        Object.assign(a, { _lmOptionUi: (k: string) => { ui.push(k + '=' + String(dms[k])); }, saveSettings: () => undefined });
        a.setSettings('errorReports', true);                                    /* an import, a pull, a Restore, a script */
        const refused = { value: dms['errorReports'], sent: J(sent), ui: ui.slice(-1)[0] };
        sc['event'] = { type: 'change', target: Object.assign(new El(), { id: 'errorReports' }) };
        a.setSettings('errorReports', true);                                    /* the player's own switch */
        const own = { value: dms['errorReports'], last: sent[sent.length - 1] };
        sc['event'] = undefined;
        a.setSettings('errorReports', false);                                   /* off: from anywhere */
        const off = { value: dms['errorReports'], last: sent[sent.length - 1] };
        a.setSettings('errorReports', true);                                    /* a script again: refused */
        const again = dms['errorReports'];
        sc['event'] = { type: 'click', target: Object.assign(new El(), { id: 'row' }) };
        a.setSettings('errorReports', true);                                    /* a click on the switch's row */
        const row = dms['errorReports'];
        info = { refused, own, off, again, row };
        ok = refused.value === false && refused.sent === J([false]) && refused.ui === 'errorReports=false' && own.value === true && own.last === true &&
            off.value === false && off.last === false && again === false && row === true;
    } catch (e) { info = String(e); }
    check('#254 BGI-R10: once the error reports are off, an import, a sync pull, a history Restore or a script that writes them on is refused (the setting and its switch stay off, nothing starts); only the player\'s own switch turns them on again; off works from anywhere',
        ok, J(info));
}
if (groups.on()) {
    /* #254 BGI-R21: the profile view names coins and DNA only while each is known (an economy message before the wallet
     * showed "💰 ? · 🧬 ?"; owner order 2026-12-15: nothing shown for an unknown value) */
    const ps = fs.readFileSync(path.join(root, 'LMexpress/modules/profile/profile-sync.js'), 'utf8');
    const m = /var wallet = ([^\n]+);\n/.exec(ps);
    const wallet = m ? vm.runInNewContext('(function (eco) { var known = function (n) { return typeof n === "number" && isFinite(n); }; return ' + m[1] + '; })', { Number, isFinite }) as (e: unknown) => string : null;
    const res = wallet ? [wallet({ coins: null, dna: null }), wallet({ coins: 1200, dna: null }), wallet({ coins: null, dna: 0 }), wallet({ coins: 5, dna: 7 })] : [];
    check('#254 BGI-R21: the profile view\'s wallet names each value only while it is known (nothing for an unknown one, a confirmed 0 shown)',
        !!wallet && J(res) === J(['', '💰 ' + (1200).toLocaleString(), '🧬 0', '💰 5 · 🧬 7']) && !/toLocaleString\(\) : '\?'/.test(ps), J({ found: !!wallet, res }));
}
{
    /* #253 UI5-01 / ROOT-A12-06: the language pack (utils/LanguagePackHandler.js, the whole file in a page whose jQuery
     * records every call) binds no second copy-button hover or leaderboard-menu leave (their one owner is
     * event-bindings.js) and clicks no #MAINBTBtn (the old code did both, twice the click) */
    const lp = fs.readFileSync(path.join(root, 'LMexpress/utils/LanguagePackHandler.js'), 'utf8');
    const calls: string[] = [];
    const mkQ = (sel: unknown): unknown => {
        const q: unknown = new Proxy(function () { }, {
            get(_t, k: string | symbol) {
                if (k === 'length') return 1;
                if (k === 'val') return () => '';
                if (k === Symbol.toPrimitive || k === 'toString' || k === 'valueOf') return () => '';
                if (typeof k !== 'string' || /^\d+$/.test(k)) return undefined;
                return (...a: unknown[]) => { calls.push(String(sel) + ' ' + k + (typeof a[0] === 'string' ? ' ' + a[0] : '')); return q; };
            }
        });
        return q;
    };
    const lc: Record<string, unknown> = { $: mkQ, jQuery: mkQ, console, setTimeout: () => 0, clearTimeout() { },
        document: { getElementById: () => null, querySelectorAll: () => [], createTextNode: (t: string) => ({ t }) }, languagemod: 1, translator: 'T' };
    for (const m of lp.matchAll(/\b((?:Language|Premade|External)letter\w*)\b/g)) lc[m[1]!] = 'x';
    lc['window'] = lc;
    let lpErr = '';
    /* the page's other globals the pack reads (counters, flags): given as 0 when it asks for one */
    for (let tries = 0; tries < 40; tries++) {
        calls.length = 0; lpErr = '';
        try { vm.runInNewContext(lp + '\n;if (typeof window.lmApplyLanguagePack === "function") window.lmApplyLanguagePack();', lc); break; } catch (e) {
            lpErr = String(e);
            const miss = /ReferenceError: (\w+) is not defined/.exec(lpErr);
            if (!miss) break;
            lc[miss[1]!] = 0;
        }
    }
    const dupHover = calls.filter((c) => /^#copySIPBtn (on|mouseenter)|^#leaderboard-menu (on|mouseleave)/.test(c));
    const mainBt = calls.filter((c) => /^#MAINBTBtn /.test(c));
    const sipTexts = calls.filter((c) => /^#copySIPBtn text/.test(c)).length, lbTexts = calls.filter((c) => /^#copyLBBtn text/.test(c)).length;
    const ebSrc = fs.readFileSync(path.join(root, 'LMexpress/modules/boot/event-bindings.js'), 'utf8');
    check('#253 UI5-01 / ROOT-A12-06: the language pack binds no second copy-button hover or leaderboard-menu leave (event-bindings.js is their one owner) and clicks no #MAINBTBtn; it sets the copy button once per run',
        !lpErr && calls.length > 20 && !dupHover.length && !mainBt.length && sipTexts >= 1 && sipTexts === lbTexts && /\$\('#copySIPBtn'\)\.mouseenter\(/.test(ebSrc) && /\$\('#leaderboard-menu'\)\.mouseleave\(/.test(ebSrc),
        J({ lpErr, calls: calls.length, dupHover, mainBt, sipTexts, lbTexts }));
}
{
    /* #253 UI5-04: the boxes' fields (a select, a text, colour or range field) are named by their box's title
     * (aria-labelledby), the real application._lmLabelControls over a model of the builders' boxes; a field that has a
     * name keeps it, a box without a title or field is left alone. Before, only the switches had a name. */
    type FEl = { id: string; attrs: Record<string, string>; hasAttribute(k: string): boolean; setAttribute(k: string, v: string): void };
    const fel = (id: string, attrs?: Record<string, string>): FEl => {
        const a: Record<string, string> = Object.assign({}, attrs || {});
        return { id, attrs: a, hasAttribute: (k) => k in a, setAttribute: (k, v) => { a[k] = v; } };
    };
    const box = (title: FEl | null, ctl: FEl | null) => ({ querySelector: (sel: string) => (/title-box/.test(sel) ? title : ctl) });
    const sTitle = fel(''), sCtl = fel('zoomSpeedValue2-slider'), cTitle = fel('t1'), cCtl = fel('massFormat');
    const named = fel('x', { 'aria-label': 'X' }), nTitle = fel('');
    const boxes = [box(sTitle, sCtl), box(cTitle, cCtl), box(nTitle, named), box(null, fel('lonely')), box(fel(''), null)];
    let lblOk = false, lblInfo: unknown = null;
    try {
        const lab = vm.runInNewContext('({' + mainAst.symbol('_lmLabelControls') + '})', {}) as { _lmLabelControls(r: unknown): void };
        lab._lmLabelControls({ querySelectorAll: () => boxes });
        lblInfo = { s: [sTitle.id, sCtl.attrs['aria-labelledby']], c: [cTitle.id, cCtl.attrs['aria-labelledby']], named: named.attrs['aria-labelledby'], nTitle: nTitle.id };
        lblOk = sTitle.id === 'zoomSpeedValue2-slider-lbl' && sCtl.attrs['aria-labelledby'] === sTitle.id && cTitle.id === 't1' && cCtl.attrs['aria-labelledby'] === 't1' &&
            named.attrs['aria-labelledby'] === undefined && nTitle.id === '';
    } catch (e) { lblInfo = String(e); }
    check('#253 UI5-04: a Settings / Theme box\'s field is named by its box\'s title (aria-labelledby, the title given an id when it has none); a named field and a box without a title or field are left alone',
        lblOk, J(lblInfo));
}
{
    /* #253 A2-04: the profile tab's 5 s menu sync (profile-sync.js, its real start code) starts only while the menu is
     * shown: a menu already hidden when it starts (the old code started it anyway) waits for the menuVisibility hook */
    const ps = fs.readFileSync(path.join(root, 'LMexpress/modules/profile/profile-sync.js'), 'utf8');
    const a = ps.indexOf('var syncT = 0;'), b = ps.indexOf("_lmHooks.on('menuVisibility'", a);
    const end = b > 0 ? ps.indexOf('});', b) + 3 : -1;
    const run = (shown: boolean) => {
        let started = 0, cleared = 0;
        const hooks: Record<string, (d: { visible: boolean }) => void> = {};
        const c: Record<string, unknown> = {
            document: { hidden: false, getElementById: () => null },
            application: { _lmMenuVisibleNow: () => shown },
            _lmHooks: { on(n: string, f: (d: { visible: boolean }) => void) { hooks[n] = f; } },
            setInterval() { started++; return 7; }, clearInterval() { cleared++; },
            initMenuButtons: () => true, syncProfileTabUI() { }, revealFriendsBtnFromData() { }
        };
        c['window'] = c;
        vm.runInNewContext(ps.slice(a, end), c);
        const atStart = started;
        hooks['menuVisibility']?.({ visible: true });
        const afterShow = started;
        hooks['menuVisibility']?.({ visible: false });
        return { atStart, afterShow, cleared };
    };
    const hidden = a > 0 && end > 0 ? run(false) : null, shownRun = a > 0 && end > 0 ? run(true) : null;
    check('#253 A2-04: the profile sync starts at load only with the menu shown; a hidden menu starts it on its show, a hide stops it',
        !!hidden && !!shownRun && hidden.atStart === 0 && hidden.afterShow === 1 && hidden.cleared === 1 && shownRun.atStart === 1 && shownRun.afterShow === 1,
        J({ hidden, shownRun }));
}
if (groups.on()) {
    /* MED-QUICK-HUD-RESTORE-01: the real Quick HUD switch with a storage that refuses everything: the Quick Menu open
     * before Battle Royale comes back after it (it was lost) */
    const dms: Record<string, unknown> = { showQuickMenu: true, showQuickBots: false };
    const qc: Record<string, unknown> = { defaultmapsettings: dms, window: {},
        lmSettingSet: (k: string, v: unknown) => { dms[k] = v; },
        localStorage: { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('SecurityError'); }, removeItem() { throw new Error('SecurityError'); } },
        $: () => { const j = { stop() { return j; }, toggle() { return j; }, toggleClass() { return j; } }; return j; } };
    vm.createContext(qc);
    const q = vm.runInContext('({' + ['quickOpenPanel', 'applyQuickPanels', 'setQuickPanel', '_lmQuickBefore', '_lmQuickSwitchBR'].map((n) => mainAst.symbol(n)).join(',\n') + '})', qc) as Record<string, unknown> & { _lmQuickSwitchBR(b: boolean): void; setQuickPanel(w: string | null): void; quickOpenPanel(): string | null };
    Object.assign(q, { _lmQuickIds: { menu: ['#a', '.a'], bots: ['#b', '.b'], br: ['#c', '.c'] }, _lmQuickBotsShown: () => false, saveSettings() { }, renderDeltaHud() { } });
    q._lmQuickSwitchBR(true);
    const inBr = q.quickOpenPanel();
    q._lmQuickSwitchBR(false);
    if (q['_lmQuickBR']) q.setQuickPanel(null);
    const after = q.quickOpenPanel();
    check('#265 MED-QUICK-HUD-RESTORE-01: with a storage that refuses everything the Quick Menu open before Battle Royale comes back after it (it was closed for good)',
        inBr === 'br' && after === 'menu' && dms['showQuickMenu'] === true, J({ inBr, after, dms }));
}
if (groups.on()) {
    /* owner orders 2026-12-15: the Purchase quick button shows on a delt.io server only and hides on every other one (the
     * connection sets serverType before the quick buttons follow the server); it opens and closes the Delta HUD as the bots
     * button its HUD (one HUD open at a time), the HUD closes when the main connection leaves delt.io, and it draws
     * LM.delta's account, Delta's shop, the buffs and the items with Use (sign in buttons and empty lists without it) */
    const shown: Record<string, boolean> = {}, on: Record<string, boolean> = {};
    const dms: Record<string, unknown> = { showQuickMenu: true, showQuickBots: false };
    const lm: Record<string, unknown> = { integrity: false, ws: 'wss://x', gameMode: ':ffa', serverType: 'deltio' };
    const accB = { innerHTML: '', querySelectorAll: () => [] }, itB = { innerHTML: '', querySelectorAll: () => [] }, win: Record<string, unknown> = { legendmod: lm, LM: {} };
    const sc: Record<string, unknown> = { defaultmapsettings: dms, window: win, lmSettingSet: (k: string, v: unknown) => { dms[k] = v; },
        document: { getElementById: (id: string) => id === 'quick-delta' ? { querySelector: (q: string) => q === '.lm-delta-acc' ? accB : itB } : null },
        lmT: (k: string, v?: unknown[]) => k + (v ? ':' + v.join() : ''), _lmG1e: (s: string) => String(s), _lmG1a: (a: string, k: string) => ' ' + a + '="' + k + '"',
        setInterval: () => 1, clearInterval() { },
        $: (sel: string) => { const j = { stop() { return j; }, toggle(v: boolean) { shown[sel] = v; return j; }, toggleClass(_c: string, v: boolean) { on[sel] = v; return j; } }; return j; } };
    vm.createContext(sc);
    const sq = vm.runInContext('({' + ['syncQuickPanels', 'quickOpenPanel', 'applyQuickPanels', 'setQuickPanel', 'toggleQuickPanel', 'renderDeltaHud'].map((n) => mainAst.symbol(n)).join(',\n') + '})', sc) as
        Record<string, unknown> & { syncQuickPanels(): void; toggleQuickPanel(w: string): void; quickOpenPanel(): string | null; renderDeltaHud(): void };
    Object.assign(sq, { _lmQuickBotsShown: () => false, _lmQuickInBR: false, _lmQuickBR: false, saveSettings() { },
        _lmQuickIds: { menu: ['#quick-menu', '.quick.quick-menu'], bots: ['#quick-bots', '.quick.quick-bots'], br: ['#quick-br', '.quick.quick-br'], delta: ['#quick-delta', '.quick.quick-purchase'] } });
    const seen = ['deltio', 'agar', 'private', ''].map((t) => { lm['serverType'] = t; sq.syncQuickPanels(); return shown['.quick.quick-purchase']; });
    lm['serverType'] = 'deltio'; sq.syncQuickPanels();
    sq.toggleQuickPanel('delta');
    const opened = sq.quickOpenPanel() === 'delta' && shown['#quick-delta'] === true && shown['#quick-menu'] === false && on['.quick.quick-purchase'] === true;
    const empty = accB.innerHTML + itB.innerHTML;
    (win['LM'] as Record<string, unknown>)['delta'] = { shopUrl: 'https://i.delt.io/shop', useCodes: [], on: () => () => { }, useItem() { }, account: { signedIn: true, name: 'Ann', email: 'a@b', pending: false },
        inventory: { connected: true, seen: true, lastUse: null, buffs: [], items: [{ id: 7, title: 'Mass Boost', icon: 'fa-bolt', count: 2, readyAt: 0, family: 1, familyBusy: false }] } };
    sq.renderDeltaHud();
    const full = accB.innerHTML + itB.innerHTML;
    sq.toggleQuickPanel('delta');
    const closed = sq.quickOpenPanel() === null && shown['#quick-delta'] === false;
    sq.toggleQuickPanel('delta');
    lm['serverType'] = 'agar'; sq.syncQuickPanels();
    const left = sq.quickOpenPanel() === null && shown['#quick-delta'] === false;
    const hud = /lmx\.dh\.signIn/.test(empty) && /lmx\.dh\.signUp/.test(empty) && /lmx\.dh\.noItems/.test(empty) && /href="https:\/\/i\.delt\.io\/shop" target="_blank" rel="noopener noreferrer"/.test(empty) &&
        /lmx\.dh\.signedIn:Ann/.test(full) && /Mass Boost/.test(full) && /x2/.test(full) && /data-delta-act="use" data-delta-id="7">lmx\.dh\.use</.test(full) && /fa fa-bolt/.test(full);
    const wsc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/world/ws-client.ts'), 'utf8');
    const order = wsc.indexOf('this.serverType = r.type;') >= 0 && wsc.indexOf('this.serverType = r.type;') < wsc.indexOf('application.displayPartyBots();');
    check('owner 2026-12-15: the Purchase quick button shows on a delt.io server only and opens / closes the Delta HUD like the bots HUD; the HUD closes off delt.io and draws LM.delta (sign in, Shop extras, items with Use); serverType is set before the quick buttons sync',
        J(seen) === J([true, false, false, false]) && order && opened && closed && left && hud, J({ seen, order, opened, closed, left, hud, empty, full }));
}
if (groups.on()) {
    /* DCE-10a: a Theme Workshop history button names its version (place and time): after another tab changed the
     * history the place holds another version, which is not previewed or restored */
    const twS = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/modules/themeworkshop.js'), 'utf8'), 'themeworkshop.js');
    let histAt: ((e: unknown, k: string[]) => unknown) | null = null;
    try {
        const hc: Record<string, unknown> = {};
        vm.createContext(hc);
        vm.runInContext(twS.symbol('histAt'), hc);
        histAt = hc['histAt'] as (e: unknown, k: string[]) => unknown;
        const e = { id: 't1', body: 'current', updated: 20, history: [{ t: 10, body: 'selected' }] };
        const before = histAt(e, ['t1', '0', '10']);
        /* another tab's Update (pushHistory): the theme's body before goes to the front */
        e.history.unshift({ t: 20, body: 'current' });
        const stale = histAt(e, ['t1', '0', '10']), fresh = histAt(e, ['t1', '1', '10']);
        check('#264 DCE-10a: a history row\'s Preview / Restore name the version they were drawn for; after another tab changed the history the old place gives none (it restored the other version)',
            (before as { body: string }).body === 'selected' && stale === null && (fresh as { body: string }).body === 'selected', J({ before, stale, fresh }));
    } catch (eH) {
        check('#264 DCE-10a: a history row\'s Preview / Restore name the version they were drawn for (histAt)', false, String(eH));
    }
}
if (groups.on()) {
    /* DCE-11a: the real deleteNamed of LMmobile-editor.js: a deletion the storage refused keeps the layout (and active) */
    const es = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMmobile', 'LMmobile-editor.js'), 'utf8'), 'LMmobile-editor.js');
    let ok = false;
    const dc: Record<string, unknown> = { JSON, tomb: {}, own: (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k), save: () => ok,
        store: { named: { A: { landscape: null, portrait: null } }, active: 'A' } };
    vm.createContext(dc);
    vm.runInContext(es.symbol('deleteNamed'), dc);
    const st = dc['store'] as { named: Record<string, unknown>; active: string | null };
    (dc['deleteNamed'] as (n: string) => void)('A');
    const refusedKept = !!st.named['A'] && st.active === 'A' && !Object.keys(dc['tomb'] as object).length;
    ok = true;
    (dc['deleteNamed'] as (n: string) => void)('A');
    const deleted = !st.named['A'] && st.active === null && !!(dc['tomb'] as Record<string, string>)['N:A'];
    check('#264 DCE-11a: a named touch layout whose deletion the storage refused stays (also as the active one); a stored deletion leaves its tombstone',
        refusedKept && deleted, J({ refusedKept, deleted, st }));
    /* DCE-11b: the HUD editor's Snap and Grid tell a refused save, as its layout saves do */
    const heUi = fs.readFileSync(path.join(root, 'LMexpress/modules/hudeditor-ui.js'), 'utf8');
    check('#264 DCE-11b: the HUD editor\'s Snap and Grid changes warn when their save is refused (they were not stored, silently)',
        /if \(!HE\.setPrefs\(\{ snap: [^\n]*\}\)\)\s*toast\('warning', t\('saveFail'\)\)/.test(heUi) && /if \(!HE\.setPrefs\(\{ grid: [^\n]*\}\)\)\s*toast\('warning', t\('saveFail'\)\)/.test(heUi));
}
if (groups.on()) {
    /* owner 2026-12-15: the main menu (#helloContainer) is a box of the HUD editor. The whole hudeditor.js on a
     * page stub: a saved menu position is drawn by the layout's !important rules (over the menu fit's inline
     * centring), at load (the menu closed: its last saved place) and kept on screen when the menu opens; it
     * survives a reload; a reset (the layout without it) gives the menu back to the fit; a hide flag is dropped
     * (never hidden); a phone neither draws nor offers it. The real measure of hudeditor-ui.js measures the closed
     * menu with its host #overlays shown invisibly, and puts both back. */
    type MStyle = { p: Record<string, [string, string]>; getPropertyValue(n: string): string; getPropertyPriority(n: string): string;
        setProperty(n: string, v: string, pr?: string): void; removeProperty(n: string): void };
    const mStyle = (init: Record<string, string>): MStyle => {
        const s: MStyle = { p: {}, getPropertyValue: (n) => (s.p[n] || ['', ''])[0], getPropertyPriority: (n) => (s.p[n] || ['', ''])[1],
            setProperty: (n, v, pr) => { s.p[n] = [v, pr || '']; }, removeProperty: (n) => { delete s.p[n]; } };
        for (const k in init) s.p[k] = [init[k]!, ''];
        return s;
    };
    const heJs = fs.readFileSync(path.join(root, 'LMexpress/modules/hudeditor.js'), 'utf8');
    const KEY = 'lmHudLayouts';
    type MmHe = { owns(id: string): boolean; usable(id: string): boolean; saveLayout(n: string, c: unknown): string; applyLayout(n: string, q?: boolean): boolean;
        core: { cleanComps(c: unknown): Record<string, Record<string, unknown>> } };
    const page = (mem: Map<string, string>, mobile: boolean) => {
        type Node0 = { id: string; textContent: string; parentNode: unknown };
        const head = { kids: [] as Node0[], appendChild(n: Node0) { head.kids.push(n); n.parentNode = head; return n; },
            removeChild(n: Node0) { head.kids = head.kids.filter((k) => k !== n); n.parentNode = null; return n; } };
        let rect = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
        const menu = { style: mStyle({}), dataset: {}, offsetWidth: 920, offsetHeight: 600, getBoundingClientRect: () => rect };
        let raf: (() => void) | null = null;
        const hooks: Record<string, (d: unknown) => void> = {};
        const ctx: Record<string, unknown> = {
            localStorage: { getItem: (k: string) => mem.has(k) ? mem.get(k)! : null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } },
            document: { head, documentElement: head, hidden: false, createElement: () => ({ id: '', textContent: '', parentNode: null }),
                getElementById: (id: string) => head.kids.find((k) => k.id === id) || null,
                querySelector: (sel: string) => sel === '#helloContainer' ? menu : null, querySelectorAll: () => [], addEventListener() { } },
            innerWidth: 1280, innerHeight: 720, LM_IS_MOBILE: mobile, console,
            setInterval: () => 1, clearInterval() { }, setTimeout: () => 1, requestAnimationFrame: (f: () => void) => { raf = f; return 1; },
            addEventListener() { }, lmT: (k: string) => k, _lmHooks: { on: (n: string, f: (d: unknown) => void) => { hooks[n] = f; } }
        };
        ctx['window'] = ctx;
        vm.createContext(ctx);
        vm.runInContext(heJs, ctx, { filename: 'hudeditor.js' });
        return {
            he: ctx['LMHudEditor'] as MmHe,
            css: () => { const s = head.kids.find((k) => k.id === 'lm-hud-layout'); return s ? s.textContent : ''; },
            /* the menu opens, drawn 920 x 600 */
            open: () => { rect = { left: 180, top: 60, right: 1100, bottom: 660, width: 920, height: 600 }; if (hooks['menuVisibility']) hooks['menuVisibility']({ visible: true }); const f = raf; raf = null; if (f) f(); }
        };
    };
    const mm: Record<string, unknown> = {};
    let ok = false;
    try {
        /* saved far to the right of a 1280 px window (a layout made on a wider screen) */
        const far = { h: 'c', x: 2000, v: 'c', y: 0, s: 1 };
        const mem = new Map<string, string>([[KEY, J({ v: 1, active: 'Mine', list: [{ name: 'Mine', c: { mainMenu: far } }], prefs: { snap: true, grid: 0 } })]]);
        const p1 = page(mem, false);
        const atLoad = p1.css();
        p1.open();
        const opened = p1.css();
        mm['load'] = /html body #helloContainer\{position:fixed!important;margin:0!important;left:calc\(50% \+ 2000px\)!important;[^}]*transform:translate\(-50%,-50%\) scale\(1\)!important/.test(atLoad) && p1.he.owns('mainMenu') && p1.he.usable('mainMenu');
        /* on screen when it opens: 920 px wide in 1280 at most 180 px right of the centre */
        mm['clampedOnOpen'] = /#helloContainer\{[^}]*left:calc\(50% \+ 180px\)!important/.test(opened) && !/display:none/.test(opened);
        /* a reload draws it again (the saved place, not the clamped one) */
        mm['reload'] = /#helloContainer\{[^}]*left:calc\(50% \+ 2000px\)/.test(page(mem, false).css());
        /* reset: the layout without it, the menu is the fit's again (no rule left), also after a reload */
        mm['reset'] = !!p1.he.saveLayout('Mine', {}) && p1.he.applyLayout('Mine', true) && p1.css() === '' && !p1.he.owns('mainMenu') && page(mem, false).css() === '';
        /* never hidden: a hide flag is dropped (alone: no entry; with a place: the place stays) */
        const cc = p1.he.core.cleanComps({ mainMenu: { hide: true }, time: { hide: true } });
        const cp = p1.he.core.cleanComps({ mainMenu: Object.assign({ hide: true }, far) });
        mm['noHide'] = !cc['mainMenu'] && cc['time']!['hide'] === true && cp['mainMenu']!['h'] === 'c' && !('hide' in cp['mainMenu']!);
        /* a phone: not drawn, not offered (the stored place stays for the desktop) */
        const memP = new Map<string, string>([[KEY, J({ v: 1, active: 'Mine', list: [{ name: 'Mine', c: { mainMenu: far, time: far } }], prefs: { snap: true, grid: 0 } })]]);
        const pp = page(memP, true);
        mm['phone'] = !/#helloContainer/.test(pp.css()) && /#time-hud/.test(pp.css()) && !pp.he.owns('mainMenu') && !pp.he.usable('mainMenu') && /mainMenu/.test(memP.get(KEY)!);
        /* the editor measures the closed menu with #overlays shown invisibly, and puts both back */
        const hs = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress', 'modules', 'hudeditor-ui.js'), 'utf8'), 'hudeditor-ui.js');
        const ov = { style: mStyle({ display: 'none' }) }, hc = { style: mStyle({ display: 'none' }), offsetWidth: 920,
            getBoundingClientRect: () => ov.style.getPropertyValue('display') === 'block' && hc.style.getPropertyValue('display') === 'block'
                ? { left: 180, top: 60, right: 1100, bottom: 660, width: 920, height: 600 } : { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 } };
        const uc: Record<string, unknown> = { Math, HE: { usable: () => true },
            D: { querySelector: (s: string) => s === '#overlays' ? ov : s === '#helloContainer' ? hc : null, querySelectorAll: () => [] },
            W: { getComputedStyle: (el: { style: MStyle }) => ({ display: el.style.getPropertyValue('display') || 'block', width: '920px', boxSizing: 'border-box' }) } };
        vm.createContext(uc);
        vm.runInContext(['measure', 'unhide', 'usable', 'layoutWidth'].map((n) => hs.symbol(n)).join('\n'), uc, { filename: 'hudeditor-ui.js#measure' });
        const m = (uc['measure'] as (c: unknown) => { main: { width: number }; ghost: boolean } | null)({ id: 'mainMenu', sel: '#helloContainer', host: '#overlays', noHide: true, desktop: true });
        mm['ghostMeasure'] = !!m && m.ghost && m.main.width === 920 && J(ov.style.p) === J({ display: ['none', ''] }) && J(hc.style.p) === J({ display: ['none', ''] });
        ok = Object.keys(mm).every((k) => mm[k] === true);
    } catch (eM) { mm['error'] = String(eM); }
    check('owner 2026-12-15 HUD editor Main menu: a saved menu position is drawn over the menu fit at load and kept on screen when the menu opens, survives a reload, a reset gives it back to the fit, it is never hidden, a phone neither draws nor offers it, and the editor measures the closed menu with #overlays',
        ok, J(mm));
}
if (groups.on()) {
    /* DCE-12a: the real tick of gamepad-ui.js: the dead zone measurement is of one pad: another pad chosen measures
     * again from its start (the suggestion mixed both), no pad left ends it with "no pad" (a suggestion came from none) */
    const gs = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/modules/gamepad-ui.js'), 'utf8'), 'gamepad-ui.js');
    let pads: Array<{ index: number; axes: number[]; buttons: unknown[] }> = [{ index: 0, axes: [0.02, 0, 0, 0], buttons: [] }];
    let now = 1000;
    const names = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT'];
    const live = { chips: names.map(() => ({ textContent: '', className: '', _on: false })), info: {}, ls: {}, rs: {}, res: { textContent: '' },
        use: { style: { display: 'none' }, textContent: '', setAttribute() { } } };
    const gc: Record<string, unknown> = { modal: true, raf: 0, testPad: 0, MEASURE_MS: 2000, measure: null, live, Math, isFinite, Number, String,
        G: () => ({ pads: () => pads, buttonDown: () => false, getOpts: () => ({ gamepadDeadzone: 0.1 }), BUTTON_NAMES: names, suggestDeadzone: (d: number) => Math.round((d + 0.05) * 100) / 100 }),
        colors: () => ({}), padsInfo() { }, drawStick() { }, t: (k: string) => k, round2: (x: number) => x, requestAnimationFrame: () => 0, Date: { now: () => now } };
    vm.createContext(gc);
    let mixed = true, gone = false, single = false;
    try {
        vm.runInContext(gs.symbol('tick'), gc);
        const tick = gc['tick'] as () => void;
        gc['measure'] = { until: 3000, left: 0, right: 0, pad: 0 };
        tick();
        pads = [{ index: 1, axes: [0.38, 0, 0, 0], buttons: [] }]; gc['testPad'] = 1; now = 2000; tick();
        now = 3100; tick();
        mixed = live.use.style.display !== 'none';
        now = 4100; tick();
        single = live.use.style.display === '' && /^use/.test(live.use.textContent) && gc['measure'] === null;
        live.use.style.display = 'none';
        gc['measure'] = { until: now + 2000, left: 0, right: 0, pad: 1 }; pads = []; tick();
        gone = gc['measure'] === null && live.res.textContent === 'noPad' && live.use.style.display === 'none';
    } catch (eG) { mixed = true; }
    check('#264 DCE-12a: the gamepad dead zone measurement is of one pad: another pad chosen measures again (no suggestion mixing both), no pad left ends it with "no pad"',
        !mixed && single && gone, J({ mixed, single, gone }));
}
if (groups.on()) {
    /* DCE-12b: the real Test Vibration button (gamepad-ui.js buildTuning, note) on the real rumble (engine/gamepad.js):
     * only a pad that played the rumble counts. Every pad's effect rejected said nothing (a rejection counted as
     * played); a pad that lists no 'dual-rumble' effect is not asked; no pad or no vibration API says it at once */
    type GpEl = { id: string; textContent: string; style: { display: string }; children: GpEl[]; _ls: Record<string, Array<() => void>>; appendChild(c: GpEl): GpEl; addEventListener(t: string, f: () => void): void };
    const mkEl = (_t?: string, _css?: string, text?: string): GpEl => {
        const n: GpEl = { id: '', textContent: text || '', style: { display: 'none' }, children: [], _ls: {},
            appendChild(c) { n.children.push(c); return c; }, addEventListener(t, f) { (n._ls[t] = n._ls[t] || []).push(f); } };
        return n;
    };
    const find = (n: GpEl, id: string): GpEl | null => { if (n.id === id) return n; for (const c of n.children) { const f = find(c, id); if (f) return f; } return null; };
    /* an effect's answer, given at once (this check runs synchronously; the browser answers later, the same way) */
    const answer = (ok: boolean, v: unknown) => ({ then(y: (x: unknown) => void, n: (e: unknown) => void) { if (ok) y(v); else n(new Error('NotSupportedError')); } });
    let res: Record<string, unknown> = {};
    try {
        const ui = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/modules/gamepad-ui.js'), 'utf8'), 'gamepad-ui.js');
        const en = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/gamepad.js'), 'utf8'), 'gamepad.js');
        let pads: unknown[] = [];
        let played = 0;
        const vc: Record<string, unknown> = { SLIDERS: [], TOGGLES: [], t: (k: string) => k, msgEl: null };
        vm.createContext(vc);
        /* dualRumble: the effect check rumble asks (absent before DCE-12b) */
        let dual = '';
        try { dual = en.symbol('dualRumble'); } catch (_eD) { dual = ''; }
        vm.runInContext(dual + '\n' + en.symbol('rumble') + '\n' + ui.symbol('note') + '\n' + ui.symbol('buildTuning'), vc);
        const rumble = vc['rumble'] as (p: unknown, ms: number, s: number, f: boolean, cb?: (ok: boolean) => void) => boolean;
        Object.assign(vc, { el: mkEl, btn: (text: string) => mkEl('button', '', text),
            G: () => ({ getOpts: () => ({}), setOpts() { }, resetOpts() { }, pads: () => pads, testRumble: (p: unknown, cb?: (ok: boolean) => void) => rumble(p, 250, 0.7, true, cb) }) });
        const press = (list: unknown[]): string => {
            const msg = mkEl(); vc['msgEl'] = msg; pads = list;
            const w = (vc['buildTuning'] as (c: unknown) => GpEl)({ mc: '#fff' });
            const b = find(w, 'lm-gp-vibrate');
            (b ? b._ls['click'] || [] : []).forEach((f) => f());
            return b ? (msg.style.display === '' ? msg.textContent : '') : 'no button';
        };
        const act = (ok: boolean, effects?: string[]) => ({ vibrationActuator: { effects, playEffect: () => { played++; return answer(ok, 'complete'); } } });
        res = {
            allRejected: press([act(false), act(false)]),
            oneWorked: press([act(false), act(true)]),
            pulseFalse: press([{ hapticActuators: [{ pulse: () => answer(true, false) }] }]),
            pulseTrue: press([{ hapticActuators: [{ pulse: () => answer(true, true) }] }]),
            noApi: press([{}]),
            noPad: press([])
        };
        const before = played;
        res['notListed'] = press([act(true, ['trigger-rumble'])]);
        res['notListedPlayed'] = played - before;
        res['listed'] = press([act(true, ['dual-rumble', 'trigger-rumble'])]);
    } catch (eV) { res = { error: String(eV) }; }
    check('#264 DCE-12b: Test Vibration counts only a pad that played the rumble: every effect rejected (or a pulse answering false) says noVibration (it said nothing); one that played says nothing; a pad that lists no dual-rumble effect is not asked; no pad or no vibration API says it as before ' + J(res),
        res['allRejected'] === 'noVibration' && res['oneWorked'] === '' && res['pulseFalse'] === 'noVibration' && res['pulseTrue'] === '' &&
        res['noApi'] === 'noVibration' && res['noPad'] === 'noVibration' && res['notListed'] === 'noVibration' && res['notListedPlayed'] === 0 && res['listed'] === '');
}
if (groups.on()) {
    /* MED-SETTINGS-RESET-PENDING: the real restoreSettings: a reset the storage or the sync stamp refused (nothing
     * reloads) saves the slider change that was waiting (it was dropped, also at pagehide); a reset that went keeps it off */
    const rsS = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-menu.js'), 'utf8'), 'app-menu.js');
    const rc2: Record<string, unknown> = { clearTimeout() { } };
    rc2['window'] = rc2;
    vm.createContext(rc2);
    const ra = vm.runInContext('({' + rsS.symbol('restoreSettings') + '})', rc2) as Record<string, unknown> & { restoreSettings(): void };
    let resetOk = false, soon = 0;
    Object.assign(ra, { _lmResetStoredSettings: () => resetOk, _lmSettingsSaveSoon() { soon++; } });
    ra['_lmSettingsSaveT'] = 5; ra.restoreSettings();
    const refusedSaved = soon === 1;
    ra['_lmSettingsSaveT'] = 6; resetOk = true; ra.restoreSettings();
    ra['_lmSettingsSaveT'] = null; resetOk = false; ra.restoreSettings();
    check('#265 MED-SETTINGS-RESET-PENDING: a refused Restore saves the change that was waiting to be saved; a reset that went, or nothing waiting, saves nothing',
        refusedSaved && soon === 1, J({ refusedSaved, soon }));
}
if (groups.on()) {
    /* #257 TT-R21: the real shotOn (Show/hide HUD) in a fake DOM. A canvas added to the page in this mode is hidden like
     * every other new element unless it is a game canvas: the HUD's edge arrows (#lm-hh-edge, made on first use) were
     * left showing because every CANVAS was exempt; PixiJS's waiting canvas and the renderer's stay */
    const stS = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/modules/smalltools.js'), 'utf8'), 'smalltools.js');
    class FEl {
        nodeType = 1; id = ''; title = ''; textContent = ''; parentNode: FEl | null = null; kids: FEl[] = [];
        style: Record<string, string> = {}; cls = new Set<string>();
        classList = { add: (c: string) => { this.cls.add(c); }, remove: (c: string) => { this.cls.delete(c); }, contains: (c: string) => this.cls.has(c) };
        constructor(public tagName: string, id?: string) { if (id) this.id = id; }
        get firstElementChild(): FEl | null { return this.kids[0] || null; }
        get nextElementSibling(): FEl | null { const p = this.parentNode; return p ? p.kids[p.kids.indexOf(this) + 1] || null : null; }
        appendChild(c: FEl): FEl { c.parentNode = this; this.kids.push(c); return c; }
        removeChild(c: FEl): FEl { this.kids.splice(this.kids.indexOf(c), 1); c.parentNode = null; return c; }
        addEventListener(): void { }
    }
    const html = new FEl('HTML'), body = html.appendChild(new FEl('BODY'));
    const find = (n: FEl, id: string): FEl | null => { if (n.id === id) return n; for (const k of n.kids) { const f = find(k, id); if (f) return f; } return null; };
    const game = body.appendChild(new FEl('CANVAS', 'canvas'));
    const hud = body.appendChild(new FEl('DIV', 'overlays-hud'));
    let cb: ((recs: Array<{ addedNodes: FEl[] }>) => void) | null = null;
    const sc: Record<string, unknown> = {
        D: { body, documentElement: html, getElementById: (id: string) => find(html, id) },
        W: { drawRender: { canvas: game }, addEventListener() { }, removeEventListener() { } },
        MutationObserver: class { constructor(f: (recs: Array<{ addedNodes: FEl[] }>) => void) { cb = f; } observe() { } disconnect() { } },
        el: (tag: string) => new FEl(tag.toUpperCase()), t: (k: string) => k, addStyle() { }, closeWin() { }, noMotion: () => true,
        shotKey() { }, capture() { }, shotOff() { }, setTimeout: () => 0, clearTimeout() { }
    };
    vm.createContext(sc);
    vm.runInContext('var shot = null;\n' + stS.symbol('/gameCanvases') + '\n' + stS.symbol('/hideAround') + '\n' + stS.symbol('/shotOn'), sc);
    (sc['shotOn'] as () => void)();
    const startHidden = hud.cls.has('lm-shot-hide') && !game.cls.has('lm-shot-hide');
    /* made while the mode is on, each added to the game canvas's parent */
    const edge = body.appendChild(new FEl('CANVAS', 'lm-hh-edge'));
    const pixi = body.appendChild(new FEl('CANVAS', 'legendmod-pixi'));
    const gl = body.appendChild(new FEl('CANVAS'));
    (sc['W'] as { drawRender: Record<string, unknown> }).drawRender['glCanvas'] = gl;
    const toast = body.appendChild(new FEl('DIV', 'toast'));
    if (cb) (cb as (recs: Array<{ addedNodes: FEl[] }>) => void)([{ addedNodes: [edge, pixi, gl, toast] }]);
    const got = { startHidden, edge: edge.cls.has('lm-shot-hide'), pixi: pixi.cls.has('lm-shot-hide'), gl: gl.cls.has('lm-shot-hide'), toast: toast.cls.has('lm-shot-hide') };
    check('#257 TT-R21: Show/hide HUD hides the HUD\'s edge-arrow canvas made while it is on (it stayed shown: every canvas was exempt), as it hides a new toast; the game canvases (PixiJS\'s waiting canvas, the renderer\'s) stay shown',
        !!cb && got.startHidden && got.edge && got.toast && !got.pixi && !got.gl, J(got));
}
if (groups.on()) {
    /* #264 DCE-10c: the real restoreThemeSettings, the same for Restore theme: a refused reset (nothing stored, or the
     * storage refused it: nothing reloads) saves the Theme tab change that was waiting; a reset that went keeps it off */
    const thS = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/settings/settings-theme.js'), 'utf8'), 'settings-theme.js');
    let resetOk = false, soon = 0, waiting = false;
    const tc: Record<string, unknown> = { application: { _lmResetStoredSettings: () => resetOk } };
    tc['window'] = tc;
    vm.createContext(tc);
    const th = vm.runInContext('({' + thS.symbol('restoreThemeSettings') + '})', tc) as Record<string, unknown> & { restoreThemeSettings(): void };
    Object.assign(th, { _lmThemeSaveCancel() { const w = waiting; waiting = false; return w; }, _lmThemeSaveSoon() { soon++; waiting = true; } });
    waiting = true; th.restoreThemeSettings();
    const refusedSaved = soon === 1 && waiting;
    waiting = true; resetOk = true; th.restoreThemeSettings();
    const wentOff = !waiting;
    waiting = false; resetOk = false; th.restoreThemeSettings();
    check('#264 DCE-10c: a refused Restore theme saves the Theme tab change that was waiting to be saved; a reset that went, or nothing waiting, saves nothing',
        refusedSaved && wentOff && soon === 1, J({ refusedSaved, wentOff, soon }));
}
if (groups.on()) {
    /* Settings > Accessibility (modules/accessibility.js, the whole script, here without a page: only its pure core):
     * a text scale is kept between 1 and 1.6 in hundredths (anything else: 1), and a text rule scales an element
     * relative to its parent by its measured ratio */
    const ac: Record<string, unknown> = {};
    ac['window'] = ac;
    vm.createContext(ac);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/accessibility.js'), 'utf8'), ac);
    const core = (ac['LMAccessibility'] as { _core: { cleanScale(v: unknown): number; scaleRule(sel: string, ratio: number, k: number): string } })._core;
    const scales = ['1.25', 2, 0.5, 'x', 1.234, null].map((v) => core.cleanScale(v));
    const rules = [core.scaleRule('#a', 0.8, 1.25), core.scaleRule('#b', 0, 1.2), core.scaleRule('#c', 1.5, 1.1), core.scaleRule('#d', 1, 0)];
    check('accessibility: text scales kept within 1-1.6 in hundredths (others 1); a text rule scales by its ratio to the parent, none without a ratio or scale',
        J(scales) === J([1.25, 1.6, 1, 1, 1.23, 1]) && J(rules) === J(['#a{font-size:100% !important;}', '', '#c{font-size:165% !important;}', '']), J({ scales, rules }));
}
if (groups.on()) {
    /* the theme of the Legend pages (modules/theme/theme-data.js, the whole script): colours and the background image
     * are cleaned (a colour that is not one: the default; an image only https, without a login, with only its size and
     * version query), the theme travels as UTF-8 base64url in the #lm= of Legend pages only (not play.html, files or
     * other sites), replacing an older lm= and keeping the rest of the hash */
    const tdc: Record<string, unknown> = {
        btoa: (s: string) => Buffer.from(s, 'binary').toString('base64'), URL, location: { href: 'https://www.legendmod.ml/' },
        $: () => ({ val: () => '' }), document: { documentElement: {} },
        getComputedStyle: () => ({ getPropertyValue: (p: string) => (p === '--lm-radius' ? '8px' : '4px') }),
        localStorage: { getItem: (k: string) => (k === 'languagemod' ? '3' : null) },
        defaultSettings: { menuPanelColor: '#123456', menuTextColor: 'url(x)', menuBg: 'https://i.example/a.png?w=10&token=abc#x', menuOpacity: '0.8', hudFontFamily: 'Ubuntu<b>' }
    };
    tdc['window'] = tdc;
    tdc['lmWinGet'] = (k: string) => tdc[k];
    tdc['lmWinSet'] = (k: string, v: unknown) => { tdc[k] = v; };
    vm.createContext(tdc);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/theme/theme-data.js'), 'utf8'), tdc);
    const td = (tdc['LM'] as { theme: { themeColor(v: unknown, d: string): string; themeSafeImage(v: unknown): string; utf8ToBase64(s: string): string; themeUrl(u: string): string } }).theme;
    const colours = [td.themeColor('  #abc ', 'd'), td.themeColor('red', 'd'), td.themeColor('rgba(0,0,0,0.5)', 'd'), td.themeColor('url(x)', 'd'), td.themeColor(5, 'd')];
    const images = [td.themeSafeImage('https://i.example/a.png?w=10&token=abc#x'), td.themeSafeImage('http://i.example/a.png'), td.themeSafeImage('https://u:p@i.example/a.png'),
        td.themeSafeImage('https://i.example/a b.png'), td.themeSafeImage(42)];
    const themed = td.themeUrl('https://www.legendmod.ml/help/#a=1&lm=old');
    const token = themed.slice(themed.indexOf('&lm=') + 4);
    const data = (() => { try { return JSON.parse(Buffer.from(token.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')) as Record<string, string>; } catch (e) { return null; } })();
    const untouched = ['https://example.com/x', 'https://www.legendmod.ml/play.html', 'https://www.legendmod.ml/css/a.css'].map((u) => td.themeUrl(u) === u);
    const themeOk = J(colours) === J(['#abc', 'red', 'rgba(0,0,0,0.5)', 'd', 'd']) && J(images) === J(['https://i.example/a.png?w=10', '', '', '', '']) &&
        td.utf8ToBase64('é') === 'w6k' && themed.indexOf('https://www.legendmod.ml/help/#a=1&lm=') === 0 && themed.indexOf('lm=old') < 0 &&
        !!data && data['pc'] === '#123456' && data['tc'] === '#ffffff' && data['bg'] === 'https://i.example/a.png?w=10' && data['op'] === '0.8' &&
        data['hf'] === 'Ubuntub' && data['rad'] === '8' && data['rs'] === '4' && data['lang'] === '3' && untouched.every(Boolean);
    check('theme data: colours and the background image cleaned; the theme as UTF-8 base64url in #lm= of Legend pages only, replacing an older lm= and keeping the rest of the hash',
        themeOk, J({ colours, images, themed, data, untouched }));
}
if (groups.on()) {
    /* the object helpers (modules/utils/object.js, the whole script): a shallow equality of own properties, a plain
     * object test and the checked form of a DOM cast */
    class OEl { }
    const oc: Record<string, unknown> = { OEl };
    oc['window'] = oc;
    vm.createContext(oc);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/utils/object.js'), 'utf8'), oc);
    const ou = (oc['LM'] as { utils: { isEquivalent(a: unknown, b: unknown): boolean; isObject(v: unknown): boolean; asType(n: unknown, t: unknown): unknown } }).utils;
    const el = new OEl(), shared = { n: 1 };
    const got = [ou.isEquivalent({ a: 1, b: shared }, { a: 1, b: shared }), ou.isEquivalent({ a: 1 }, { a: 2 }), ou.isEquivalent({ a: 1 }, { a: 1, b: 2 }), ou.isEquivalent({ o: {} }, { o: {} }), ou.isEquivalent(null, {}),
        ou.isObject({}), ou.isObject([]), ou.isObject(null), ou.isObject('x'),
        ou.asType(el, OEl) === el, ou.asType({}, OEl) === null, ou.asType(el, undefined) === null];
    check('object helpers: isEquivalent compares own properties shallowly, isObject is true only for a non-array object, asType gives the node only for an instance of the type',
        J(got) === J([true, false, false, false, false, true, false, false, false, true, true, true]), J(got));
}
if (groups.on()) {
    /* the early HUD fixes (modules/ui/hud-fixes.js, the whole script): before the profile name and the command rows
     * exist the fix waits on a MutationObserver; once it is mounted the name's inline vertical-align is cleared and the
     * observer stops (#266 FX-UI-03: no command rows are hidden any more, whatever #comm15 holds) */
    const hlog: string[] = [];
    const cbs: Array<() => void> = [];
    let mounted = false, observing = 0, disconnected = 0;
    const hc: Record<string, unknown> = {
        document: {
            body: {}, addEventListener() { },
            querySelector: (s: string) => (s === '.agario-profile-name' && mounted ? { style: {} } : null),
            getElementById: (id: string) => (id === 'comm15' && mounted ? {} : null)
        },
        MutationObserver: class { constructor(cb: () => void) { cbs.push(cb); } observe() { observing++; } disconnect() { disconnected++; } },
        $: (sel: unknown) => {
            const q = { css(k: string, v: string) { hlog.push('css ' + k + '=' + v); return q; }, val: () => (sel === '#comm15' ? 'undefined' : ''), parent: () => q, hide() { hlog.push('hide ' + String(sel)); return q; } };
            return q;
        }
    };
    hc['window'] = hc;
    vm.createContext(hc);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/ui/hud-fixes.js'), 'utf8'), hc);
    const waiting = observing === 1 && hlog.length === 0;
    mounted = true;
    cbs.forEach((cb) => cb());
    const hidden = hlog.filter((l) => l.indexOf('hide #comm') === 0).map((l) => +l.slice(10));
    check('HUD fixes: wait on an observer until mounted, then clear the profile name alignment and stop observing; no command row hidden',
        waiting && disconnected === 1 && hlog[0] === 'css vertical-align=' && hidden.length === 0 && Array.isArray(hc['bannedUserUIDs']),
        J({ observing, disconnected, hlog }));
    /* #266 FX-UI-03: a chat command stored as the text "undefined" (old saves) keeps its default where the commands are read
     * (load and import, hotkeys-setup.js _lmCommandsMerge); other stored texts replace theirs, unknown ids and non-texts do not */
    const ccm: Record<string, string> = { comm15: 'Feed me!', comm16: 'Split', comm17: 'x' };
    const hsMerge = vm.runInContext('({' + sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/input/hotkeys-setup.js'), 'utf8'), 'hotkeys-setup.js').members('_lmCommandsMerge') + '})',
        vm.createContext({ chatCommand: ccm, Object })) as { _lmCommandsMerge(s: Record<string, unknown>): void };
    hsMerge._lmCommandsMerge({ comm15: 'undefined', comm16: 'Go', comm17: 5, comm99: 'z' });
    check('#266 FX-UI-03: a command stored as "undefined" keeps its default (rows 15-30 were hidden for it after the fact); a stored text replaces its default',
        J(ccm) === J({ comm15: 'Feed me!', comm16: 'Go', comm17: 'x' }), J(ccm));
}
if (groups.on()) {
    /* the menu helpers (modules/ui/menu.js, the whole script, after utils/html-escape.js): the menu opens on its main
     * tab and closes; the bot names list escapes each nick, its count and the server (one "none found" line without
     * bots); showMenu2 is showMenu */
    const mlog: string[] = [], lines: string[] = [];
    const mq = (sel: string) => {
        const q = { show() { mlog.push('show ' + sel); return q; }, hide() { mlog.push('hide ' + sel); return q; }, click() { mlog.push('click ' + sel); return q; },
            fadeIn() { mlog.push('in ' + sel); return q; }, fadeOut() { mlog.push('out ' + sel); return q; } };
        return q;
    };
    const mc: Record<string, unknown> = { $: mq, _lmxE: (k: string) => k, appendLog2: (h: string) => { lines.push(h); },
        legendmod: { botNicks: [{ nick: '<b>Bot</b>', occurrence: '2<' }], ws: 'wss://x"y' } };
    mc['window'] = mc;
    mc['lmWinGet'] = (k: string) => mc[k];
    mc['lmWinSet'] = (k: string, v: unknown) => { mc[k] = v; };
    vm.createContext(mc);
    for (const f of ['utils/html-escape.js', 'ui/menu.js']) vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules', f), 'utf8'), mc);
    const mu = (mc['LM'] as { ui: Record<string, () => void> }).ui;
    mu['showMenu']!(); mu['hideMenu']!();
    let menuOk = mlog.join() === 'show #overlays,click a[href="#main-panel"],hide #overlays';
    /* #253 UI5-07: with the application there, the helpers go through its showMenu / hideMenu (the one visibility
     * owner) and do not write #overlays themselves */
    mlog.length = 0;
    mc['application'] = { showMenu() { mlog.push('app show'); }, hideMenu() { mlog.push('app hide'); } };
    mu['showMenu']!(); mu['hideMenu']!();
    const ownerOk = mlog.join() === 'app show,click a[href="#main-panel"],app hide';
    menuOk = menuOk && ownerOk;
    delete mc['application'];
    mlog.length = 0;
    mu['showBotNameHud']!();
    (mc['legendmod'] as { botNicks: unknown[] }).botNicks = [];
    mu['showBotNameHud']!();
    const botsOk = lines.length === 2 && lines[0]!.indexOf('&lt;b&gt;Bot&lt;/b&gt;') > 0 && lines[0]!.indexOf('2&lt;') > 0 && lines[0]!.indexOf('wss://x&quot;y') > 0 &&
        lines[0]!.indexOf('<b>Bot') < 0 && lines[1]!.indexOf('lmx.ex.noBotsFound') > 0;
    check('menu helpers: the menu opens on its main tab and closes (#253 UI5-07: through application.showMenu / hideMenu when the application is there); bot names, counts and the server are escaped, no bots: one "none found" line; showMenu2 is showMenu',
        menuOk && botsOk && mc['showMenu2'] === mc['showMenu'] && typeof mc['showMenu'] === 'function', J({ mlog, lines }));
}

groups.done();
console.log(fail ? fail + ' settings check(s) FAILED' : 'all settings checks passed');
process.exit(fail ? 1 : 0);
