/* Monitor "Bugs" view (#254 BGI-07): the opt-in Bug Intelligence incidents for the maintainers.
 * Reads and acts only through the diagnostics service's admin API (https://api.legendmod.ml/diag/v1/admin/,
 * server/lm-server/diagnostics.ts) with the Player Monitor's own key (LMMonitorCommon gate, x-monitor-key; the
 * service checks it against its hash). One row per incident, never per report; every value of a report is
 * untrusted and is shown as text only. A failure here touches no other Monitor page, and nothing polls.
 * Kept simple on purpose (owner orders 2026-12-15): three counts, one list in plain words, and a click shows the
 * details with two actions: Create GitHub issue (the service's publisher; no GitHub credential is ever here) and
 * Delete (the incident leaves the Monitor; its GitHub issue stays). Checkboxes (one per row, one for all loaded
 * rows) turn Delete into Delete selected; Create stays one incident. The list loads on sign-in and after a confirmed
 * action. The other admin routes of the service stay, unused here. */
(function (): void {
    'use strict';
    const API = 'https://api.legendmod.ml';
    const ADMIN = API + '/diag/v1/admin';
    /* the fixed repository of the service's publisher (diagnostics.ts ISSUE_REPOSITORY): a linked issue is a plain link */
    const REPO = 'https://github.com/jimboy3100/jimboy3100.github.io/';
    const ISSUES = REPO + 'issues/';
    const C = LMMonitorCommon;
    interface StackPlace { frame: string; module: string; ts: string; commit?: string; artifactVerified?: boolean }
    interface StackSample {
        kind: string; exceptionFrames?: string[]; exceptionType?: string; exceptionTotal?: number;
        causeFrames?: string[][]; detectorFrames?: string[]; asyncOriginFrames?: string[]; unavailableReason?: string;
    }
    interface FreezeScope { stage: string; stageId: number; role: string; inclusiveMs: number; exclusiveMs: number; overlapMs: number; parentStage?: string; failed?: boolean; measurementFrame?: string }
    interface FreezeSummary { stallMs: number; measuredMs: number; unattributedMs: number; confidence: string; contributors: Record<string, number>; topScopes?: FreezeScope[]; cpuProfiler?: string; slowStep?: { name: string; ms: number } }
    interface DiagnosticConfig {
        version: number; captureSource?: Record<string, string>;
        settings?: {
            effective: Record<string, boolean | number | string>;
            savedDiff?: Record<string, boolean | number | string>;
            nonDefault?: Record<string, boolean | number | string>;
            coverage?: { schemaKeys: number; included: number; excluded: number };
            overrides?: Record<string, { owner: string; forced: boolean | number | string; user?: boolean | number | string; lock?: boolean }>;
            omitted?: Record<string, string>;
        };
        theme?: Record<string, unknown>; hotkeys?: Record<string, unknown>; gamepad?: Record<string, string>;
        hud?: Record<string, unknown>; mobile?: Record<string, unknown>; extras?: Record<string, unknown>;
    }
    interface Incident {
        id: string; kind: string; cls: string; src: string; fn: string; text: string;
        firstSeen: number; lastSeen: number; occurrences: number; reportingSessions24h: number; builds: Record<string, number>;
        status: string; component: string; severity?: string; candidate?: boolean; issue?: number | null; publish?: string;
        at?: string[]; reports?: number; environments?: Record<string, number>; sampleBuild?: string; privateReview?: boolean; mergedInto?: string;
        sampleContext?: string; contexts?: Record<string, number>; expected?: string; observed?: string;
        resourceAsset?: string; resourcePolicy?: string; resourceStage?: string; resourceStages?: string[];
        releaseCommit?: string; sourceMapping?: string;
        errType?: string; stackTotal?: number; cause?: string[]; ops?: string[];
        stackSample?: StackSample | null;
        stackSamplePlaces?: { exception?: StackPlace[]; detector?: StackPlace[]; asyncOrigin?: StackPlace[]; cause?: StackPlace[][] } | null;
        freezeSummary?: FreezeSummary | null;
        freezeScopePlaces?: StackPlace[];
        sampleRevision?: string; metaRevision?: string; metaReleaseCommit?: string; metaSourceMapping?: string;
        stateDto?: Record<string, string>; decision?: Record<string, string | boolean>;
        metaBuild?: string; metaContext?: string; metaAt?: string[];
        settings?: DiagnosticConfig['settings'] | null;
        configHash?: string;
        configuration?: DiagnosticConfig | null;
        reportSchema?: number; serverSchemaVersion?: number;
        quality?: Record<string, string>; differential?: string;
        lead?: { status: string; finding: string; next: string };
        places?: StackPlace[];
        /* #264 DCE-02: other caller chains of the same fault (the service keeps up to 3) */
        variants?: Array<{ at: string[]; build: string; ctx: string }>;
        /* #264 DCE-13 / DCE-R14: a code's registered call site and family-aggregated evidence */
        producer?: string; evidenceState?: string; evidenceMissing?: number; evidenceIncomplete?: number; evidenceOther?: number;
        evidence?: Array<{ ev: Record<string, string | number | string[]>; n: number; build: string; first: number; last: number; ctx?: string; revision?: string; msMin?: number; msMax?: number; msBuckets?: Record<string, number>; peak?: { ev: Record<string, string | number | string[]>; build: string; revision?: string; ctx?: string; at: number } }>;
    }
    /* #254 BGI-R17: the whole store's counts (summary); the list holds at most 200 of its incidents */
    interface ListAnswer { incidents: Incident[]; health?: HealthRow[]; summary?: { incidents?: number; linked?: number; schemaVersion?: number; minSchemaVersion?: number; diagnosticsRevision?: string } }
    const t = (key: string, english: string): string => C.translate('site.monitor.history.bugs.' + key, english);
    function el(id: string): HTMLElement {
        const node = document.getElementById(id);
        if (!node) throw Error('Bugs: missing #' + id);
        return node;
    }
    function button(id: string): HTMLButtonElement {
        const node = el(id);
        if (node instanceof HTMLButtonElement) return node;
        throw Error('Bugs: #' + id + ' is not a button');
    }
    /* an element with text only (report values are never parsed as HTML) */
    function make(tag: string, text?: string, cls?: string): HTMLElement {
        const node = document.createElement(tag);
        if (text !== undefined) node.textContent = text;
        if (cls) node.className = cls;
        return node;
    }
    const fmt = (n: number): string => Number.isFinite(n) ? Math.round(n).toLocaleString() : '—';
    const when = (ms: number | null): string => ms ? new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—';

    /* plain words: the status, the part of the game and what happened (the typed codes of DIAG_CODES) */
    const issueOf = (i: Incident): number => typeof i.issue === 'number' && Number.isInteger(i.issue) && i.issue > 0 ? i.issue : 0;
    function statusWord(i: Incident): string {
        if (issueOf(i)) return '#' + issueOf(i);
        if (i.status === 'resolved') return t('state.fixed', 'Fixed');
        if (i.status === 'ignored') return t('state.ignored', 'Ignored');
        if (i.status === 'regression' || i.status === 'failed-fix') return t('state.back', 'Came back');
        return t('state.new', 'New');
    }
    function where(component: string): string {
        switch (component) {
            case 'render': return t('where.render', 'Drawing');
            case 'multibox': return t('where.multibox', 'Multibox');
            case 'world': return t('where.world', 'Connection');
            case 'settings': return t('where.settings', 'Settings');
            case 'app': return t('where.app', 'Skins and menus');
            case 'loader': return t('where.loader', 'Loading');
            case 'rooms': return t('where.rooms', 'Private rooms');
            case 'modules': return t('where.modules', 'Features');
            case 'challenges': return t('where.challenges', 'Challenges');
            case 'replay': return t('where.replay', 'Replays');
            case 'voice': return t('where.voice', 'Voice');
            case 'relay': return t('where.relay', 'Team chat');
            case 'perf': return t('where.perf', 'Speed');
            default: return t('where.other', 'Other');
        }
    }
    function codeText(code: string): string {
        switch (code) {
            case 'render.context-lost': return t('what.render.context-lost', 'The graphics card reset the drawing');
            case 'render.fallback': return t('what.render.fallback', 'The game switched to the backup renderer');
            case 'loader.feature-failed': return t('what.loader.feature-failed', 'A feature did not load');
            case 'settings.save-failed': return t('what.settings.save-failed', 'Settings could not be saved');
            case 'challenges.ledger-failed': return t('what.challenges.ledger-failed', 'Challenge progress could not be saved');
            case 'challenges.ledger-corrupt': return t('what.challenges.ledger-corrupt', 'Saved challenge progress was damaged');
            case 'replay.library-failed': return t('what.replay.library-failed', 'The replay library did not open');
            case 'replay.storage-full': return t('what.replay.storage-full', 'Replay storage is full');
            case 'voice.media-denied': return t('what.voice.media-denied', 'The microphone was not allowed');
            case 'voice.media-failed': return t('what.voice.media-failed', 'The microphone did not start');
            case 'world.reconnect-gave-up': return t('what.world.reconnect-gave-up', 'The game stopped reconnecting to the server');
            case 'multibox.reconnect-gave-up': return t('what.multibox.reconnect-gave-up', 'A multibox player stopped reconnecting');
            case 'fullmap.reconnect-gave-up': return t('what.fullmap.reconnect-gave-up', 'Full Map stopped reconnecting');
            case 'relay.primary-refused': return t('what.relay.primary-refused', 'The primary team relay closed before becoming ready');
            case 'relay.agile-unready': return t('what.relay.agile-unready', 'The Agile team relay closed before becoming ready');
            case 'perf.long-task': return t('what.perf.long-task', 'The game froze for a moment');
            case 'world.refused': return t('what.world.refused', 'The game connection ended before the game started');
            case 'world.closed-abnormal': return t('what.world.closed-abnormal', 'The game connection broke while playing');
            case 'world.packet-rejected': return t('what.world.packet-rejected', 'A game message was malformed and skipped');
            case 'world.stall': return t('what.world.stall', 'The game world stopped updating for a moment');
            case 'deltio.refused': return t('what.deltio.refused', 'A delt.io server refused the game');
            case 'deltio.captcha': return t('what.deltio.captcha', 'A delt.io server asked for a captcha');
            case 'login.failed': return t('what.login.failed', 'A login failed');
            case 'shop.purchase-failed': return t('what.shop.purchase-failed', 'A purchase failed');
            case 'caught.render': return t('what.caught.render', 'Drawing a frame failed and was skipped');
            case 'caught.connect': return t('what.caught.connect', 'A game connection could not be opened');
            case 'caught.settings': return t('what.caught.settings', 'Saved settings could not be read');
            case 'replay.clip-empty': return t('what.replay.clip-empty', 'A video clip recorded nothing');
            case 'replay.clip-failed': return t('what.replay.clip-failed', 'A video clip could not be saved');
            case 'loader.boot-failed': return t('what.loader.boot-failed', 'The game did not finish starting');
            case 'loader.boot-degraded': return t('what.loader.boot-degraded', 'The game started slowly or with a fallback');
            case 'world.illegal-step': return t('what.world.illegal-step', 'The game connection made a step it should not');
            case 'multibox.illegal-step': return t('what.multibox.illegal-step', 'A multibox player made a step it should not');
            case 'fullmap.illegal-step': return t('what.fullmap.illegal-step', 'A Full Map view made a step it should not');
            case 'storage.flush-failed': return t('what.storage.flush-failed', 'Settings sync could not be saved');
            case 'storage.merge-conflict': return t('what.storage.merge-conflict', 'Settings sync conflict stayed unresolved');
            default: return code;
        }
    }
    function what(i: Incident): string {
        /* #264 DCE-02: the code's reason or the file's kind (a fixed word of the client, kept as fn) */
        if (i.cls === 'code') return codeText(i.src) + (i.fn ? ' (' + i.fn + ')' : '');
        if (i.kind === 'resource') return t('what.resource', 'A file did not load') + ' (' + i.src + (i.fn ? ', ' + i.fn : '') + ')';
        if (i.cls === 'ext') return t('what.ext', 'Error from an extension or another site') + ': ' + (i.text || '—');
        return t('what.error', 'Error') + ': ' + (i.text || '—');
    }
    /* builds compare by their numbers (3.10 is newer than 3.9) */
    function newer(a: string, b: string): boolean {
        const x = a.split('.').map(Number), y = b.split('.').map(Number);
        for (let k = 0; k < Math.max(x.length, y.length); k++) {
            const d = (x[k] || 0) - (y[k] || 0);
            if (d) return d > 0;
        }
        return false;
    }
    /* #323 Routine freezes (under 500 ms) and ordinary world stalls are health figures, not incidents: counts and
     * visible time per day and version (the service's /health route). Rates: incidents per 100 reporting sessions
     * and per hour of use, per version; an incident that only newer builds report is marked as new in them. */
    interface HealthRow { day: number; build: string; sessions?: number; f50?: number; f100?: number; f250?: number; stPlaying?: number; stIdle?: number; visSec?: number }
    const ROUTINE_FREEZES = ['repeated-50ms', 'over-100ms', 'over-250ms'];
    const isLegacyRoutine = (i: Incident): boolean => i.cls === 'code' && i.src === 'perf.long-task' && ROUTINE_FREEZES.indexOf(i.fn) >= 0;
    let health: HealthRow[] = [];
    /* the newest build seen, or '' while only one build is known (then nothing is new in it) */
    function latestBuild(): string {
        const seen: string[] = [];
        const see = (b: string): void => { if (/^\d+(\.\d+)*$/.test(b) && seen.indexOf(b) < 0) seen.push(b); };
        for (const r of health) see(r.build);
        for (const i of list) for (const b of Object.keys(i.builds || {})) see(b);
        let best = '';
        for (const b of seen) if (!best || newer(b, best)) best = b;
        return seen.length > 1 ? best : '';
    }
    const isNewInLatest = (i: Incident, latest: string): boolean => {
        const keys = Object.keys(i.builds || {});
        return !!latest && keys.length > 0 && keys.every((k) => k === latest);
    };
    const num = (v: number | undefined): number => typeof v === 'number' && Number.isFinite(v) ? v : 0;
    const rate = (n: number, per: number): string => per > 0 ? (n / per < 10 ? (n / per).toFixed(1) : fmt(n / per)) : '—';
    function renderHealth(): void {
        const trend = el('lm-bugs-health-rows'), byVer = el('lm-bugs-version-rows');
        trend.replaceChildren();
        byVer.replaceChildren();
        const row = (cells: string[], numeric: number): HTMLElement => {
            const tr = make('tr');
            cells.forEach((c, k) => tr.appendChild(make('td', c, k >= numeric ? 'lm-web-num' : '')));
            return tr;
        };
        if (!health.length) {
            for (const body of [trend, byVer]) {
                const tr = make('tr'), td = make('td', t('health.empty', 'No figures yet.'), 'lm-web-empty');
                td.setAttribute('colspan', '8');
                tr.appendChild(td);
                body.appendChild(tr);
            }
            return;
        }
        const latest = latestBuild();
        const sorted = health.slice().sort((a, b) => b.day - a.day || (newer(a.build, b.build) ? -1 : 1));
        for (const r of sorted.slice(0, 21)) {
            const freezes = num(r.f50) + num(r.f100) + num(r.f250), stalls = num(r.stPlaying) + num(r.stIdle), hours = num(r.visSec) / 3600;
            trend.appendChild(row([new Date(r.day * 86400000).toLocaleDateString([], { dateStyle: 'medium' }) as string, r.build + (r.build === latest ? ' ' + t('health.latest', '(newest)') : ''),
                fmt(num(r.sessions)), hours ? hours.toFixed(1) : '—', fmt(freezes), rate(freezes, hours), fmt(stalls), rate(stalls, hours)], 2));
        }
        const agg: Record<string, { sessions: number; hours: number }> = Object.create(null);
        for (const r of health) {
            const a = agg[r.build] || (agg[r.build] = { sessions: 0, hours: 0 });
            a.sessions += num(r.sessions);
            a.hours += num(r.visSec) / 3600;
        }
        for (const b of Object.keys(agg).sort((x, y) => newer(x, y) ? -1 : 1)) {
            const a = agg[b]!;
            let inc = 0;
            for (const i of list) if (!isLegacyRoutine(i)) inc += (i.builds || {})[b] || 0;
            byVer.appendChild(row([b + (b === latest ? ' ' + t('health.latest', '(newest)') : ''), fmt(a.sessions), a.hours ? a.hours.toFixed(1) : '—', fmt(inc),
                rate(inc * 100, a.sessions), rate(inc, a.hours)], 1));
        }
    }
    let list: Incident[] = [];
    /* BGI-R17: the counts of every incident the service keeps (-1: not given, an older service: the list's) */
    let totals = { all: -1, linked: -1 };
    let selected = '';
    /* #254 BGI-07 checkboxes (owner 2026-12-15): the checked incidents, kept apart from the open details; only rows
     * of the list as last loaded (select-all never covers unloaded or later incidents) */
    const checked = new Set<string>();
    let generation = 0;
    /* a sign-out (or a new sign-in) ends every answer of the session before it */
    let session = 0;
    /* the one action in flight (one at a time: a second click waits for its answer) */
    let busy = '';
    let controller: AbortController | null = null;
    const detailFetched: Record<string, boolean> = Object.create(null);
    const detailInFlight: Record<string, boolean> = Object.create(null);
    const detailError: Record<string, string> = Object.create(null);
    const detailAudit: Record<string, Array<{ at: number; action: string; detail: string }>> = Object.create(null);
    let serverDiagMeta: { schemaVersion: number; minSchemaVersion: number; diagnosticsRevision: string } = {
        schemaVersion: 0, minSchemaVersion: 0, diagnosticsRevision: ''
    };
    let lastDossierJson = '';

    function say(id: string, text: string, warn: boolean): void {
        const s = el(id);
        s.textContent = text;
        s.classList.toggle('lm-web-warn', warn);
    }
    /* the list's line (loading, a failed load) and the details' line (an action's progress and its answer) */
    const status = (text: string, warn: boolean): void => { say('lm-bugs-status', text, warn); };
    const actStatus = (text: string, warn: boolean): void => { say('lm-bugs-act-status', text, warn); };
    function copyJsonText(textToCopy: string): void {
        const okNotice = (): void => { actStatus(t('copiedJson', 'Diagnostic JSON copied.'), false); };
        const failNotice = (): void => { actStatus(t('copyFailed', 'Copy unavailable; select from the JSON box below.'), true); };
        const legacyCopy = (): boolean => {
            try {
                if (typeof document.createElement !== 'function' || !document.body || typeof (document as unknown as { execCommand?: (c: string) => boolean }).execCommand !== 'function') return false;
                const ta = document.createElement('textarea') as HTMLTextAreaElement;
                ta.value = textToCopy;
                ta.setAttribute('readonly', '');
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                if (typeof ta.select === 'function') ta.select();
                const ok = !!(document as unknown as { execCommand: (c: string) => boolean }).execCommand('copy');
                if (ta.parentNode) ta.parentNode.removeChild(ta);
                return ok;
            } catch (_) { return false; }
        };
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(textToCopy).then(okNotice, () => { if (legacyCopy()) okNotice(); else failNotice(); });
            return;
        }
        if (legacyCopy()) okNotice();
        else failNotice();
    }
    function failure(e: unknown): string {
        const m = e instanceof Error ? e.message : '';
        if (e instanceof Error && e.name === 'TimeoutError') return t('err.timeout', 'The diagnostics service did not answer in time.');
        if (/\(403\)/.test(m)) return t('err.key', 'The diagnostics service does not accept the monitor key (it is not configured with it).');
        if (/\(503\)/.test(m)) return t('err.notConfigured', 'The diagnostics service has no admin access configured.');
        return t('err.unavailable', 'The diagnostics service is not available. Nothing else is affected.');
    }
    /* BGI-R33/R34: remove confirmed deleted/absent rows immediately so stale rows and counts never linger on slow or failed refreshes */
    function removeLocal(id: string): void {
        const idx = list.findIndex((x) => x.id === id);
        if (idx >= 0) {
            const removed = list[idx]!;
            list.splice(idx, 1);
            if (totals.all >= 0) {
                totals.all = Math.max(list.length, totals.all - 1);
                if (issueOf(removed) && totals.linked > 0) totals.linked--;
                if (totals.linked > totals.all) totals.linked = totals.all;
            }
        }
        checked.delete(id);
        if (selected === id) selected = '';
    }
    /* after: the line shown once the list is loaded (an action's confirmed answer whose details are closed) */
    function load(after = ''): void {
        if (!gate.isAuthorized()) return;
        const mine = ++generation;
        const mineSession = session;
        controller?.abort();
        controller = typeof AbortController === 'function' ? new AbortController() : null;
        status(t('loading', 'Loading…'), false);
        const opts: LmMonitorRequestOptions = { timeoutMs: 20000 };
        if (controller) opts.signal = controller.signal;
        gate.apiJson(ADMIN + '/incidents?limit=200', opts).then((raw) => {
            if (mine !== generation || mineSession !== session) return;
            const incidents = (raw as ListAnswer).incidents, sum = (raw as ListAnswer).summary;
            /* #264 DCE-R13: preserve server triage priority (regressions/failed-fixes -> candidates -> high severity -> without an issue -> sessions -> recency) */
            const prio = (x: Incident): number => (x.status === 'regression' || x.status === 'failed-fix') ? 3 : x.candidate ? 2 : x.severity === 'high' ? 1 : 0;
            list = (Array.isArray(incidents) ? incidents : []).slice().sort((a, b) =>
                Number(isLegacyRoutine(a)) - Number(isLegacyRoutine(b)) || prio(b) - prio(a) || Number(!issueOf(b)) - Number(!issueOf(a)) || (b.reportingSessions24h || 0) - (a.reportingSessions24h || 0) || b.lastSeen - a.lastSeen);
            const count = (v: unknown): number => typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : -1;
            totals = { all: count(sum && sum.incidents), linked: count(sum && sum.linked) };
            if (totals.all < list.length || totals.linked > totals.all) totals = { all: -1, linked: -1 };
            serverDiagMeta = {
                schemaVersion: typeof (sum && sum.schemaVersion) === 'number' ? Number(sum!.schemaVersion) : 1,
                minSchemaVersion: typeof (sum && sum.minSchemaVersion) === 'number' ? Number(sum!.minSchemaVersion) : 1,
                diagnosticsRevision: typeof (sum && sum.diagnosticsRevision) === 'string' ? String(sum!.diagnosticsRevision) : 'pre-dce18'
            };
            /* a checked incident that is no longer listed is no longer checked */
            for (const id of Array.from(checked)) if (!list.some((x) => x.id === id)) checked.delete(id);
            for (const k of Object.keys(detailFetched)) delete detailFetched[k];
            for (const k of Object.keys(detailError)) delete detailError[k];
            for (const k of Object.keys(detailAudit)) delete detailAudit[k];
            if (busy === 'checked' || busy === 'reload') busy = '';
            /* BGI-R17: a list shorter than the store says so (the counts above are the store's) */
            /* the health figures come with the list (an older service without them leaves the section empty) */
            const rows = (raw as ListAnswer).health;
            health = Array.isArray(rows) ? rows.filter((r) => r && typeof r.day === 'number' && typeof r.build === 'string') : [];
            renderHealth();
            status(after || (totals.all > list.length ? t('shown', 'The list shows {0} of {1} incidents.').replace('{0}', fmt(list.length)).replace('{1}', fmt(totals.all)) : ''), false);
            render();
        }).catch((e: unknown) => {
            if (mine !== generation || mineSession !== session || (e instanceof Error && (e.name === 'AbortError' || e.message === 'unauthorized'))) return;
            if (busy === 'checked' || busy === 'reload') busy = '';
            const msg = t('refreshFailed', 'List could not be refreshed ({0}). Counts may exclude unseen changes.').replace('{0}', failure(e));
            status(after ? after + ' ' + msg : failure(e), true);
            render();
        });
    }
    function render(): void {
        const all = totals.all >= 0 ? totals.all : list.length;
        const linked = totals.linked >= 0 ? totals.linked : list.filter((i) => !!issueOf(i)).length;
        el('lm-bugs-total').textContent = fmt(all);
        el('lm-bugs-noissue').textContent = fmt(all - linked);
        el('lm-bugs-issue').textContent = fmt(linked);
        const body = el('lm-bugs-rows');
        /* #264 DCE-R17: remember focused row inside the table before redraw so keyboard focus is preserved */
        let focusId = '';
        try {
            const actEl = typeof document !== 'undefined' ? (document as { activeElement?: unknown }).activeElement as HTMLElement | null | undefined : null;
            if (actEl && typeof body.contains === 'function' && body.contains(actEl)) {
                const trAct = typeof actEl.closest === 'function' ? actEl.closest('tr') : actEl;
                if (trAct && typeof trAct.getAttribute === 'function') focusId = trAct.getAttribute('data-id') || '';
            }
        } catch (eF) { }
        body.replaceChildren();
        if (!list.length) {
            const tr = make('tr');
            const td = make('td', t('empty', 'Nothing reported.'), 'lm-web-empty');
            td.setAttribute('colspan', '6');
            tr.appendChild(td);
            body.appendChild(tr);
        }
        const latest = latestBuild();
        let restoreEl: HTMLElement | null = null;
        for (const i of list) {
            const tr = make('tr');
            tr.tabIndex = 0;
            tr.setAttribute('data-id', i.id);
            tr.setAttribute('role', 'button');
            tr.setAttribute('aria-expanded', i.id === selected ? 'true' : 'false');
            if (i.id === selected) tr.classList.add('lm-bugs-selected');
            if (focusId && i.id === focusId) restoreEl = tr;
            /* the row's checkbox: a click or Space checks it and never opens or closes the details */
            const box = input();
            box.type = 'checkbox';
            box.checked = checked.has(i.id);
            box.disabled = !!busy;
            box.setAttribute('aria-label', t('checkOne', 'Select this incident'));
            box.addEventListener('click', (e) => {
                e.stopPropagation();
                if (busy) { box.checked = checked.has(i.id); return; }
                if (box.checked) checked.add(i.id); else checked.delete(i.id);
                showChecked();
            });
            box.addEventListener('keydown', (e) => { e.stopPropagation(); });
            const boxCell = make('td', undefined, 'lm-bugs-check');
            boxCell.appendChild(box);
            tr.appendChild(boxCell);
            const mark = isLegacyRoutine(i) ? ' · ' + t('routineLegacy', 'routine, now a health figure') : isNewInLatest(i, latest) ? ' · ' + t('newIn', 'new in {0}').replace('{0}', latest) : '';
            const cells: Array<[string, string]> = [[statusWord(i) + mark, isNewInLatest(i, latest) ? 'lm-bugs-newin' : isLegacyRoutine(i) ? 'lm-bugs-legacy' : ''], [where(i.component), ''], [what(i), 'lm-bugs-text'],
            [fmt(i.occurrences), 'lm-web-num'], [when(i.lastSeen), '']];
            for (const [text, cls] of cells) tr.appendChild(make('td', text, cls));
            /* a click or Enter/Space toggles details; fetch full release-mapped incident on selection */
            const pick = (): void => {
                selected = selected === i.id ? '' : i.id;
                if (!busy) actStatus('', false);
                render();
                if (selected === i.id && !detailFetched[i.id] && !detailInFlight[i.id]) {
                    detailInFlight[i.id] = true;
                    delete detailError[i.id];
                    const mine = session, gen = generation, targetId = i.id;
                    gate.apiJson(ADMIN + '/incidents/' + targetId, { timeoutMs: 12000 }).then((raw) => {
                        if (mine !== session || gen !== generation) return;
                        const detail = (raw as { incident?: Incident; audit?: Array<{ at: number; action: string; detail: string }>; schemaVersion?: number; diagnosticsRevision?: string }).incident;
                        if (!detail) return;
                        detailFetched[targetId] = true;
                        const rawRec = raw as { audit?: Array<{ at: number; action: string; detail: string }>; schemaVersion?: number; minSchemaVersion?: number; diagnosticsRevision?: string };
                        if (Array.isArray(rawRec.audit)) detailAudit[targetId] = rawRec.audit;
                        if (typeof rawRec.schemaVersion === 'number') {
                            serverDiagMeta.schemaVersion = rawRec.schemaVersion;
                            if (typeof rawRec.minSchemaVersion === 'number') serverDiagMeta.minSchemaVersion = rawRec.minSchemaVersion;
                            if (typeof rawRec.diagnosticsRevision === 'string') serverDiagMeta.diagnosticsRevision = rawRec.diagnosticsRevision;
                        }
                        const idx = list.findIndex((x) => x.id === targetId);
                        if (idx >= 0) {
                            list[idx] = detail;
                            if (selected === targetId) showDetail();
                        }
                    }).catch((err: unknown) => {
                        if (mine !== session || gen !== generation) return;
                        detailError[targetId] = failure(err);
                        if (selected === targetId) showDetail();
                    }).finally(() => {
                        delete detailInFlight[targetId];
                    });
                }
            };
            tr.addEventListener('click', pick);
            tr.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    if (e.key === ' ' && typeof e.preventDefault === 'function') e.preventDefault();
                    pick();
                }
            });
            body.appendChild(tr);
        }
        if (focusId && !restoreEl && body.children.length && list.length) restoreEl = body.children[0] as HTMLElement;
        if (restoreEl && typeof restoreEl.focus === 'function') restoreEl.focus();
        showChecked();
    }
    function input(id?: string): HTMLInputElement {
        const node = id ? el(id) : document.createElement('input');
        if (node instanceof HTMLInputElement) return node;
        throw Error('Bugs: not a checkbox');
    }
    /* the header checkbox (all / none / some), the checked count and the Delete button's label */
    function showChecked(): void {
        const n = list.filter((x) => checked.has(x.id)).length;
        const all = input('lm-bugs-all');
        all.checked = n > 0 && n === list.length;
        all.indeterminate = n > 0 && n < list.length;
        all.disabled = !!busy || !list.length;
        el('lm-bugs-checked').textContent = n ? t('checkedCount', '{0} of {1} loaded incidents checked.').replace('{0}', fmt(n)).replace('{1}', fmt(list.length)) : '';
        showDetail();
    }
    function line(dl: HTMLElement, label: string, value: string | HTMLElement): void {
        dl.appendChild(make('dt', label));
        const dd = make('dd');
        if (typeof value === 'string') dd.textContent = value; else dd.appendChild(value);
        dl.appendChild(dd);
    }
    function issueLink(n: number): HTMLElement {
        const a = make('a', '#' + n);
        a.setAttribute('href', ISSUES + n);
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener noreferrer');
        return a;
    }
    function blobLink(sha: string, frameOrPath: string, label?: string): HTMLElement | null {
        const m = /^([A-Za-z0-9._/-]+)(?::(\d+))?/.exec(frameOrPath);
        if (!/^[0-9a-f]{40}$/.test(sha) || !m || !m[1]) return null;
        const a = make('a', label || frameOrPath);
        a.setAttribute('href', REPO + 'blob/' + sha + '/' + m[1] + (m[2] ? '#L' + m[2] : ''));
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener noreferrer');
        return a;
    }
    function showDetail(): void {
        const i = list.find((x) => x.id === selected);
        const box = el('lm-bugs-detail');
        /* BGI-07: checked incidents keep the actions open without details (Delete then deletes the checked ones) */
        const n = list.filter((x) => checked.has(x.id)).length;
        box.hidden = !i && !n;
        const del = button('lm-bugs-delete');
        del.textContent = n ? t('deleteChecked', 'Delete selected ({0})').replace('{0}', fmt(n)) : t('deleteBtn', 'Delete');
        del.disabled = !!busy;
        const dl = el('lm-bugs-detail-fields');
        dl.replaceChildren();
        const jsonWrap = document.getElementById('lm-bugs-json-wrap');
        const jsonPre = document.getElementById('lm-bugs-json');
        if (!i) {
            button('lm-bugs-create').disabled = true;
            lastDossierJson = '';
            if (jsonWrap) jsonWrap.hidden = true;
            if (jsonPre) jsonPre.textContent = '';
            return;
        }
        line(dl, t('d.what', 'What happened'), what(i));
        if (i.lead) {
            line(dl, t('d.lead', 'Root-cause evidence'), i.lead.status + ': ' + i.lead.finding);
            line(dl, t('d.nextCheck', 'Next focused verification'), i.lead.next);
        }
        line(dl, t('d.where', 'Where'), where(i.component) + (i.cls === 'first' ? ' (' + (i.src.split('/').pop() || i.src) + ')' : ''));
        /* #264 DCE-04: occurrences, reports and reporting sessions are different counts (sessions are random
         * short-lived ids of the last 24 h, not players) */
        line(dl, t('d.often', 'How often'), t('d.oftenCounts', '{0} times in {1} reports; {2} reporting sessions in the last 24 h')
            .replace('{0}', fmt(i.occurrences)).replace('{1}', fmt(i.reports || 0)).replace('{2}', fmt(i.reportingSessions24h)));
        line(dl, t('d.seen', 'First / last seen'), when(i.firstSeen) + ' / ' + when(i.lastSeen));
        const builds = i.builds || {};
        line(dl, t('d.version', 'Affected builds (occurrences)'), Object.keys(builds).sort((a, b) => newer(a, b) ? -1 : newer(b, a) ? 1 : 0).slice(0, 5)
            .map((b) => b + ': ' + fmt(builds[b] || 0)).join(', ') || '—');
        /* #264 DCE-02/04/14/18: provenance, schema version, every diagnostic section + missing-evidence explanations */
        const NA = t('na', 'not available');
        const first = i.cls === 'first';
        const isCode = i.cls === 'code';
        const frames = Array.isArray(i.at) ? i.at : [];
        const srvSchema = i.serverSchemaVersion || serverDiagMeta.schemaVersion || 1;
        const incSchema = i.reportSchema || ((i.configuration || i.stackSample || i.freezeSummary) ? 3 : ((i.ops && i.ops.length) || i.stateDto || i.decision || i.metaBuild) ? 2 : 1);
        const provParts = [
            'Monitor: dce-25-a7',
            'API schema: v' + String(srvSchema) + (serverDiagMeta.diagnosticsRevision ? ' (' + serverDiagMeta.diagnosticsRevision + ')' : ''),
            'Incident report: v' + String(incSchema)
        ];
        if (detailError[i.id]) provParts.push('Detail fetch failed: ' + detailError[i.id] + ' (re-select to retry)');
        else if (srvSchema < 2) provParts.push('Deployed VPS diagnostics service is pre-v2; v2/v3 fields unavailable until deployed');
        else if (incSchema < 2) provParts.push('Historical/v1 client report (v2/v3 snapshot/stack fields absent)');
        line(dl, t('d.schemaProvenance', 'Schema & service provenance'), provParts.join(' | '));
        const pin = /^[0-9a-f]{40}$/.test(i.releaseCommit || '') ? String(i.releaseCommit) : '';
        const metaPin = /^[0-9a-f]{40}$/.test(i.metaReleaseCommit || '') ? String(i.metaReleaseCommit) : '';
        const places = Array.isArray(i.places) ? i.places : [];
        const place0 = places[0] && places[0].frame === (frames[0] || '') ? places[0] : null;
        const top = frames.length ? /^([^:]+):(\d+)(?::(\d+))?(?: (.+))?$/.exec(frames[0] || '') : null;
        line(dl, t('d.file', 'File / function / line:column'), top ? top[1] + ' / ' + (top[4] || NA) + ' / ' + top[2] + ':' + (top[3] || '?')
            : first ? i.src + ' / ' + NA
                : i.producer ? i.producer + ' (registered site; no stack frame captured)'
                    : NA);
        const renderFrameList = (list: readonly string[], mapped: readonly StackPlace[], totalCount?: number): HTMLElement => {
            const boxEl = make('div');
            for (const f of list.slice(0, 10)) {
                const pl = mapped.find((p) => p.frame === f);
                const framePin = pl && /^[0-9a-f]{40}$/.test(pl.commit || '') ? pl.commit! : '';
                const rowEl = make('div');
                const lnk = framePin ? blobLink(framePin, f.split(' ')[0] || '', f) : null;
                if (lnk) rowEl.appendChild(lnk);
                else rowEl.appendChild(make('span', f));
                if (pl && pl.module) {
                    rowEl.appendChild(make('span', ' -> '));
                    const ml = framePin ? blobLink(framePin, pl.module, pl.module) : null;
                    rowEl.appendChild(ml || make('span', pl.module));
                }
                if (pl && pl.ts) {
                    rowEl.appendChild(make('span', ' (TS: '));
                    const tl = framePin ? blobLink(framePin, pl.ts, pl.ts) : null;
                    rowEl.appendChild(tl || make('span', pl.ts));
                    rowEl.appendChild(make('span', pl.artifactVerified ? '; artifact verified)' : '; version-only / unverified)'));
                }
                boxEl.appendChild(rowEl);
            }
            if (totalCount && totalCount > list.length) {
                boxEl.appendChild(make('div', t('d.stackMore', 'Showing {0} of {1} frames').replace('{0}', fmt(list.length)).replace('{1}', fmt(totalCount))));
            }
            return boxEl;
        };
        const ss = i.stackSample || null;
        const ssPlaces = i.stackSamplePlaces || null;
        const hasExc = !!(ss && ss.exceptionFrames && ss.exceptionFrames.length);
        const hasDet = !!(ss && ss.detectorFrames && ss.detectorFrames.length);
        const missingStackReason = ss && ss.kind === 'unavailable' && ss.unavailableReason
            ? NA + ' (' + ss.unavailableReason + ')'
            : i.src === 'perf.long-task'
                ? NA + ' (Long Tasks API exposes timing only; no JS culprit call stack)'
                : isCode && incSchema < 2
                    ? NA + ' (historical v1 report or pre-DCE-18 collector omitted detection-site stack)'
                    : isCode
                        ? NA + ' (no first-party detection frames in this sample)'
                        : first ? NA + ' (browser reported no first-party frames)' : NA + ' (' + i.cls + ' class omits stacks)';
        if (hasExc && ss) {
            const excEl = renderFrameList(ss.exceptionFrames!, (ssPlaces && ssPlaces.exception) || [], ss.exceptionTotal);
            line(dl, t('d.stackOriginal', 'Original caught/uncaught stack'), excEl);
            if (ss.causeFrames && ss.causeFrames.length) {
                const causeWrap = make('div');
                ss.causeFrames.forEach((cf, idx) => {
                    const mappedC = (ssPlaces && ssPlaces.cause && ssPlaces.cause[idx]) || [];
                    causeWrap.appendChild(make('div', 'Cause #' + fmt(idx + 1) + ':'));
                    causeWrap.appendChild(renderFrameList(cf, mappedC));
                });
                line(dl, t('d.stackCause', 'Cause stack frames'), causeWrap);
            }
            if (hasDet) {
                line(dl, t('d.stackCode', 'Detection-site call chain'), renderFrameList(ss.detectorFrames!, (ssPlaces && ssPlaces.detector) || []));
            }
        } else {
            const primaryFrames = hasDet && ss ? ss.detectorFrames! : frames;
            const primaryPlaces = hasDet ? (ssPlaces && ssPlaces.detector) || [] : places;
            const stack = renderFrameList(primaryFrames, primaryPlaces, first ? i.stackTotal : undefined);
            const stackLabel = isCode && primaryFrames.length ? t('d.stackCode', 'Detection-site call chain') : t('d.stack', 'First-party stack');
            line(dl, stackLabel, stack.children.length ? stack : missingStackReason);
        }
        if (ss && ss.asyncOriginFrames && ss.asyncOriginFrames.length) {
            line(dl, t('d.stackAsync', 'Async initiation stack'), renderFrameList(ss.asyncOriginFrames, (ssPlaces && ssPlaces.asyncOrigin) || []));
        }
        const excTypeShown = (ss && ss.exceptionType) || i.errType;
        if (excTypeShown) line(dl, t('d.errType', 'Exception class'), excTypeShown +
            (i.cause && i.cause.length ? ' (cause: ' + i.cause.join(' -> ') + ')' : ''));
        if (place0 && (place0.module || place0.ts) && !place0.artifactVerified) {
            const tsResolved = place0.ts && /:\d+(?::\d+)?$/.test(place0.ts);
            const mapSummary = (place0.module ? place0.module + ' ' : '') + (place0.ts ? '(' + place0.ts + (tsResolved ? '' : '; TS line ' + NA) + ')' : '');
            line(dl, t('d.mapping', 'Mapped module & TS location'), mapSummary.trim());
        }
        const exact = hasExc && ss && ssPlaces ? (ssPlaces.exception || []).find(p => p.frame === ss.exceptionFrames![0] && p.artifactVerified)
            : first && !ss ? places.find(p => p.frame === frames[0] && p.artifactVerified) : undefined;
        const measured = (i.freezeSummary?.topScopes || []).slice().sort((a, b) => b.exclusiveMs - a.exclusiveMs)[0];
        const detected = (ssPlaces?.detector || places).find(p => p.artifactVerified);
        const exactPlace = exact || (measured && measured.measurementFrame ? (i.freezeScopePlaces || []).find(p => p.frame === measured.measurementFrame && p.artifactVerified) : undefined) || detected;
        const locBox = make('div');
        if (exactPlace && exactPlace.commit) {
            const kind = exact ? 'Observed throwing location: ' : measured && exactPlace.frame === measured.measurementFrame ? 'Measured operation boundary: ' : 'Detection location: ';
            locBox.appendChild(make('span', kind));
            locBox.appendChild(blobLink(exactPlace.commit, exactPlace.ts, exactPlace.ts) || make('span', exactPlace.ts));
        } else locBox.appendChild(make('span', 'Unavailable: matching artifact and TypeScript map not established.'));
        line(dl, 'Exact TypeScript location', locBox);
        /* Older diagnostics services do not send a validated investigation lead. */
        if (!i.lead) {
            const causeBox = make('div');
            const fz = i.freezeSummary;
            const domWork = !!(measured && measured.exclusiveMs > 0 && (!fz || measured.exclusiveMs >= 50 || ((fz.confidence === 'high' || fz.confidence === 'medium') && (fz.measuredMs || 0) >= (fz.unattributedMs || 0))));
            if (hasExc || (first && frames.length)) causeBox.appendChild(make('div', 'Observed exception: throwing stack captured. Upstream cause still requires verification.'));
            else if (domWork && measured) {
                causeBox.appendChild(make('div', 'Largest measured contributor (exclusive overlap estimate): ' + measured.stage + ' (' + fmt(measured.exclusiveMs) + ' ms). This is a measured operation, not proof of the cause.'));
                if (measured.measurementFrame) causeBox.appendChild(renderFrameList([measured.measurementFrame], i.freezeScopePlaces || []));
            } else if (fz) {
                causeBox.appendChild(make('div', 'Observed CPU work (' + fmt(fz.measuredMs) + ' ms) is smaller than the unexplained elapsed interval (' + fmt(fz.unattributedMs) + ' ms of ' + fmt(fz.stallMs) + ' ms; confidence=' + fz.confidence + '). Named scopes are not established as the culprit.'));
            } else causeBox.appendChild(make('div', 'Unattributed: no measured responsible operation or original exception.'));
            line(dl, 'Root-cause evidence', causeBox);
        }
        const other = make('div');
        const varList = (i.variants || []).slice(0, 3);
        if (varList.length) {
            const det = make('details');
            det.appendChild(make('summary', fmt(varList.length) + ' caller chain variant(s)'));
            for (const v of varList) {
                det.appendChild(make('div', v.build + (v.ctx ? ' (' + v.ctx + ')' : '') + ':'));
                for (const f of v.at.slice(0, 5)) det.appendChild(make('div', '  ' + f));
            }
            other.appendChild(det);
        }
        if ((first || isCode) && other.children.length) line(dl, t('d.variants', 'Other caller chains'), other);
        line(dl, t('d.sampleBuild', 'Build of the first sample'), i.sampleBuild || NA);
        const relBox = make('div');
        if (pin && i.sampleBuild) {
            const a = make('a', 'first sample ' + i.sampleBuild + ' (' + pin.slice(0, 8) + ')' + (place0?.artifactVerified ? ' [artifact verified]' : ' [version-only / unverified]'));
            a.setAttribute('href', REPO + 'commit/' + pin);
            a.setAttribute('target', '_blank');
            a.setAttribute('rel', 'noopener noreferrer');
            relBox.appendChild(a);
        } else if (i.sampleBuild && /^\d{1,2}\.\d{1,4}(\.\d{1,4})?$/.test(i.sampleBuild)) {
            const a = make('a', t('d.releaseLink', 'Find the release commit "Version {0}"').replace('{0}', i.sampleBuild));
            a.setAttribute('href', REPO + 'search?q=%22Version+' + encodeURIComponent(i.sampleBuild) + '%22&type=commits');
            a.setAttribute('target', '_blank');
            a.setAttribute('rel', 'noopener noreferrer');
            relBox.appendChild(a);
        }
        if (metaPin && metaPin !== pin) {
            if (relBox.children.length) relBox.appendChild(make('span', ' | '));
            const ma = make('a', 'snapshot ' + (i.metaBuild || i.sampleBuild || '') + ' (' + metaPin.slice(0, 8) + ')' + (i.metaSourceMapping ? ' [' + i.metaSourceMapping + ']' : ''));
            ma.setAttribute('href', REPO + 'commit/' + metaPin);
            ma.setAttribute('target', '_blank');
            ma.setAttribute('rel', 'noopener noreferrer');
            relBox.appendChild(ma);
        }
        if (relBox.children.length) line(dl, t('d.release', 'Source at that release'), relBox);
        /* a code's reason or stage and the expectation of its boundary (the service's fixed text) */
        line(dl, t('d.reason', 'Reason or stage'), isCode || i.kind === 'resource' ? (i.fn || NA) : NA);
        line(dl, t('d.expected', 'Expected / observed'), i.expected ? i.expected + ' / ' + (i.observed || NA) : NA);
        /* the context of the first occurrence (fixed words: mode, state, visibility, producer, attempt, next step) */
        const ctx: Record<string, string> = {};
        for (const part of (i.sampleContext || '').split(',')) { const kv = part.split('='); if (kv[0] && kv[1]) ctx[kv[0]] = kv[1]; }
        line(dl, t('d.context', 'Mode / state / tab'), ctx['mode'] ? ctx['mode'] + ' / ' + (ctx['state'] || NA) + ' / ' + (ctx['vis'] || NA) : NA);
        if (i.kind === 'resource') {
            line(dl, 'Registered static asset', i.resourceAsset ? i.resourceAsset + (i.resourcePolicy ? ' (' + i.resourcePolicy + ')' : '') : NA);
            /* Older services may substitute a later context for resourceStage. The actual
             * retained sample context is authoritative when the new field is absent. */
            const firstStage = i.resourceStages ? i.resourceStage || '' : ctx['stage'] || '';
            const stages = i.resourceStages || Array.from(new Set([firstStage, ...Object.keys(i.contexts || {}).map(k => /(?:^|,)stage=((?:preload|modulepreload|stylesheet|script|img|audio|video|source|iframe|other)-(?:online|offline|unknown))(?:,|$)/.exec(k)?.[1] || '')].filter(Boolean))).sort();
            line(dl, 'Resource relation / browser network status (first sample)', firstStage || NA);
            line(dl, 'Observed resource stages (retained contexts)', stages.join(', ') || NA);
            if (i.resourceAsset) line(dl, 'Asset policy provenance', 'Current registry; verify policy at the reported release.');
            if (!i.resourceAsset && ctx['by']) line(dl, 'Resource host category (first sample)', ctx['by']);
        }
        if (/^(world\.closed-abnormal|world\.refused|world\.reconnect-gave-up|fullmap\.reconnect-gave-up|multibox\.reconnect-gave-up|relay\.)/.test(i.src)) {
            const lastEv = (i.evidence || []).slice().sort((a, b) => b.last - a.last)[0];
            const evMap = lastEv && lastEv.ev ? lastEv.ev : null;
            line(dl, t('d.recovery', 'Close code / attempt / next step'),
                (evMap ? String(evMap['close'] || i.fn || NA) + ' (clean: ' + String(evMap['clean'] || NA) + ') / ' + String(evMap['tries'] === undefined ? (ctx['try'] || NA) : evMap['tries']) + (evMap['max'] !== undefined ? ' of ' + String(evMap['max']) : '') + ' / ' + String(evMap['next'] || ctx['next'] || NA)
                    : (i.fn || NA) + ' / ' + (ctx['try'] || NA) + ' / ' + (ctx['next'] || NA)));
        }
        const envs = i.environments || {};
        line(dl, t('d.envs', 'Browser / system / device / renderer'), Object.keys(envs).sort((a, b) => (envs[b] || 0) - (envs[a] || 0)).slice(0, 3)
            .map((k) => k + ' (' + fmt(envs[k] || 0) + ')').join(', ') || NA);
        /* #264 DCE-02: the role in control at the first sample (main, unit, spectator; -fullmap: Full Map on) */
        if (ctx['role']) line(dl, t('d.role', 'Role (main player, multibox unit, Full Map)'), ctx['role']);
        if (/^loader\./.test(i.src)) line(dl, t('d.loaderBy', 'Feature or file / start time'), (ctx['by'] || NA) + ' / ' + (ctx['took'] || NA));
        if (/\.illegal-step$/.test(i.src)) line(dl, t('d.step', 'Step (from-to-next)'), ctx['stage'] || NA);
        /* #264 DCE-13 / DCE-14 / DCE-18: registered code site, causal op chain, blocking guard, state/settings DTO & episode evidence (never silently hidden) */
        if (i.producer) {
            const prodPath = i.producer.split(' ')[0] || '';
            const prodLink = (pin || metaPin) && prodPath ? blobLink(pin || metaPin, prodPath, i.producer) : null;
            line(dl, t('d.codeSite', 'Code site (registered, not a stack)'), prodLink || i.producer);
        } else if (isCode) {
            line(dl, t('d.codeSite', 'Code site (registered, not a stack)'), NA + ' (no producer site registered)');
        }
        const metaTag = i.metaBuild && (i.metaBuild !== i.sampleBuild || (i.metaRevision || '') !== (i.sampleRevision || ''))
            ? ' [snapshot ' + i.metaBuild + (i.metaRevision ? ' @ ' + i.metaRevision.slice(0, 12) : ' (revision unavailable)') + (i.metaSourceMapping ? ' [' + i.metaSourceMapping + ']' : '') + (i.metaAt && i.metaAt[0] ? ', ' + i.metaAt[0] : '') + ']' : '';
        line(dl, t('d.ops', 'Causal operation chain'), i.ops && i.ops.length ? i.ops.join(' -> ') + metaTag
            : srvSchema < 2 ? NA + ' (VPS diagnostics service is pre-v2)' : NA + ' (no episode-scoped operation transitions recorded)');
        if (i.decision) {
            const dec = i.decision;
            line(dl, t('d.decision', 'Blocking guard / setting'), String(dec['owner'] || '') + '.' + String(dec['gate'] || '') + ' => ' + String(dec['result'] || '') + ' (' + String(dec['reason'] || '') + ')' +
                (dec['ageB'] ? ' [' + String(dec['ageB']) + ' ms ago]' : '') +
                (dec['settingKey'] ? '; ' + String(dec['settingKey']) + ' saved=' + String(dec['saved']) + ' effective=' + String(dec['effective']) + (dec['override'] ? ' override=' + String(dec['override']) : '') : '') + metaTag);
        } else {
            line(dl, t('d.decision', 'Blocking guard / setting'), i.kind === 'resource' ? NA + ' (not applicable to resource errors)' : srvSchema < 2 ? NA + ' (VPS diagnostics service is pre-v2)' : incSchema < 2 ? NA + ' (historical v1 report)' : NA + ' (no blocking decision captured)');
        }
        if (i.stateDto) {
            const stBox = make('details');
            const stSummaryTag = i.stateDto['scope'] === 'main-summary' && /^(unit|spectator|fullmap|relay)$/.test(String(i.stateDto['subject'] || ''))
                ? ' [main-summary]' : '';
            stBox.appendChild(make('summary', t('d.stateDto', 'Failure-time state & settings snapshot') + metaTag + stSummaryTag));
            stBox.appendChild(make('div', Object.keys(i.stateDto).map((k) => k + '=' + i.stateDto![k]).join(', ')));
            line(dl, t('d.stateDto', 'Failure-time state snapshot'), stBox);
        } else {
            line(dl, t('d.stateDto', 'Failure-time state snapshot'), i.kind === 'resource' ? NA + ' (not applicable to resource errors)' : srvSchema < 2 ? NA + ' (VPS diagnostics service is pre-v2)' : incSchema < 2 ? NA + ' (historical v1 report)' : NA + ' (not included in this sample)');
        }
        if (i.freezeSummary) {
            const fz = i.freezeSummary;
            const fzBox = make('details');
            fzBox.appendChild(make('summary', 'stall=' + fmt(fz.stallMs) + ' ms, measured=' + fmt(fz.measuredMs) + ' ms, unattributed=' + fmt(fz.unattributedMs) + ' ms (' + fz.confidence + (fz.cpuProfiler ? ', profiler=' + fz.cpuProfiler : '') + ')' + metaTag));
            const contribKeys = Object.keys(fz.contributors || {});
            if (contribKeys.length) fzBox.appendChild(make('div', 'Contributors: ' + contribKeys.map((k) => k + '=' + fmt(fz.contributors[k] || 0) + 'ms').join(', ')));
            if (fz.topScopes && fz.topScopes.length) {
                for (const sc of fz.topScopes) {
                    fzBox.appendChild(make('div', sc.stage + ' [' + sc.role + ']: exclusive=' + fmt(sc.exclusiveMs) + ' ms, inclusive=' + fmt(sc.inclusiveMs) + ' ms' + (sc.parentStage ? ' (parent: ' + sc.parentStage + ')' : '') + (sc.failed ? ' [failed]' : '')));
                }
            }
            if (fz.slowStep) fzBox.appendChild(make('div', 'Slowest net-tick step: ' + fz.slowStep.name + ', ' + fmt(fz.slowStep.ms) + ' ms'));
            line(dl, t('d.freezeSummary', 'Freeze attribution'), fzBox);
        }
        const cfgSnap = i.configuration || null;
        const setSnap = (cfgSnap && cfgSnap.settings) || i.settings || null;
        if (setSnap && setSnap.effective) {
            const setBox = make('details');
            const effKeys = Object.keys(setSnap.effective);
            const ndMap = setSnap.nonDefault || {};
            const ndKeys = Object.keys(ndMap);
            const sdMap = setSnap.savedDiff || {};
            const sdKeys = Object.keys(sdMap);
            const covTxt = setSnap.coverage ? ' [' + fmt(setSnap.coverage.included) + '/' + fmt(setSnap.coverage.schemaKeys) + ' schema keys]' : '';
            setBox.appendChild(make('summary', fmt(effKeys.length) + ' safe settings captured' + covTxt + ' (' + fmt(ndKeys.length) + ' customized' + (sdKeys.length ? ', ' + fmt(sdKeys.length) + ' overridden' : '') + ')' + metaTag));
            if (ndKeys.length) setBox.appendChild(make('div', 'Customized: ' + ndKeys.map((k) => k + '=' + String(ndMap[k])).join(', ')));
            if (sdKeys.length) setBox.appendChild(make('div', 'Saved != effective: ' + sdKeys.map((k) => k + '=' + String(sdMap[k])).join(', ')));
            if (setSnap.overrides && Object.keys(setSnap.overrides).length) {
                setBox.appendChild(make('div', 'Overrides: ' + Object.keys(setSnap.overrides).map((k) => {
                    const ov = setSnap.overrides![k]!;
                    return k + '=' + String(ov.forced) + ' (' + ov.owner + (ov.lock ? ', locked' : '') + ')';
                }).join(', ')));
            }
            setBox.appendChild(make('div', 'All effective JSON: ' + JSON.stringify(setSnap.effective)));
            line(dl, t('d.settingsSnapshot', 'Player settings JSON'), setBox);
        } else {
            line(dl, t('d.settingsSnapshot', 'Player settings JSON'), srvSchema < 2 ? NA + ' (VPS diagnostics service is pre-v2)' : incSchema < 2 ? NA + ' (historical v1 report)' : NA + ' (not included in this batch)');
        }
        if (cfgSnap) {
            const cfgBox = make('details');
            const secNames = ['settings', 'theme', 'hotkeys', 'gamepad', 'hud', 'mobile', 'extras'].filter((k) => !!(cfgSnap as unknown as Record<string, unknown>)[k]);
            cfgBox.appendChild(make('summary', 'Full configuration sections (' + secNames.join(', ') + ')' + (i.configHash ? ' #' + i.configHash : '') + metaTag));
            /* The actual retained configuration, separate from the incident dossier. */
            const playerJson = JSON.stringify(cfgSnap, null, 2);
            const playerPre = make('pre', playerJson, 'lm-bugs-json');
            const playerCopy = make('button', t('copyJson', 'Copy JSON'), 'lm-bugs-json-copy') as HTMLButtonElement;
            playerCopy.type = 'button';
            playerCopy.addEventListener('click', () => { copyJsonText(playerJson); });
            cfgBox.appendChild(playerCopy);
            cfgBox.appendChild(playerPre);
            line(dl, t('d.fullConfig', 'Player configuration JSON'), cfgBox);
        }
        if (i.evidenceState) {
            const evBox = make('div');
            const partialReason = [i.evidenceMissing ? t('d.evPartial', 'Partial: {0} times from versions that sent none').replace('{0}', fmt(i.evidenceMissing)) : '',
            i.evidenceIncomplete ? t('d.evIncomplete', '{0} missing required fields').replace('{0}', fmt(i.evidenceIncomplete)) : ''].filter(Boolean).join('; ');
            const summaryTxt = i.evidenceState === 'complete' ? t('d.evComplete', 'Complete')
                : i.evidenceState === 'truncated' ? t('d.evTruncated', 'Truncated (bounded overflow shapes omitted)')
                    : i.evidenceState === 'partial'
                        ? (partialReason || t('d.evPartial', 'Partial: {0} times from versions that sent none').replace('{0}', fmt(i.evidenceMissing || 0)))
                        : t('d.evNone', 'Symptom only: these versions sent no evidence');
            evBox.appendChild(make('div', summaryTxt + (i.evidenceOther ? ' (+' + fmt(i.evidenceOther) + ' overflow shapes)' : '')));
            const samples = (i.evidence || []).slice(0, 6);
            if (samples.length) {
                const det = make('details');
                det.appendChild(make('summary', fmt(samples.length) + ' episode sample(s) (latest representative values)'));
                for (const s of samples) {
                    const provParts = [s.build, ...(s.ctx ? [s.ctx] : []), ...(s.revision ? ['rev ' + s.revision.slice(0, 12)] : []), 'latest sample @ ' + when(s.last)];
                    const statParts: string[] = [];
                    if (typeof s.msMin === 'number' && typeof s.msMax === 'number') statParts.push('range ' + fmt(s.msMin) + '..' + fmt(s.msMax) + ' ms');
                    if (s.msBuckets) {
                        const bKeys = Object.keys(s.msBuckets);
                        if (bKeys.length) statParts.push('buckets: ' + bKeys.map((bk) => bk + '=' + fmt(s.msBuckets![bk] || 0)).join(', '));
                    }
                    if (s.peak && typeof s.peak.ev?.['ms'] === 'number') {
                        statParts.push('peak ' + fmt(Number(s.peak.ev['ms'])) + ' ms (' + s.peak.build + (s.peak.revision ? ' @ ' + s.peak.revision.slice(0, 12) : '') + ')');
                    }
                    det.appendChild(make('div', fmt(s.n) + '× (' + provParts.join(', ') + '): ' +
                        Object.keys(s.ev).map((k) => k + '=' + (Array.isArray(s.ev[k]) ? (s.ev[k] as string[]).join(' -> ') : String(s.ev[k]))).join(', ') +
                        (statParts.length ? ' [' + statParts.join('; ') + ']' : '')));
                }
                evBox.appendChild(det);
            }
            line(dl, t('d.evidence', 'Evidence per episode'), evBox);
        } else if (isCode) {
            line(dl, t('d.evidence', 'Evidence per episode'), NA + ' (no registered per-episode table for ' + i.src + ')');
        }
        if (i.quality) {
            const gaps = Object.keys(i.quality).filter((k) => i.quality![k] !== 'observed' &&
                i.quality![k] !== 'not-applicable' && i.quality![k] !== 'omitted-class' && i.quality![k] !== 'unsupported');
            if (gaps.length) line(dl, t('d.quality', 'Evidence gaps'), gaps.map((k) => k + '=' + i.quality![k]).join(', '));
        }
        if (i.differential && !i.differential.startsWith('unavailable'))
            line(dl, t('d.differential', 'Healthy vs failed comparison'), i.differential);
        const unknownHasTsLine = !!(place0 && place0.ts && /:\d+(?::\d+)?$/.test(place0.ts));
        const hasCloseUnknown = /^(world\.closed-abnormal|world\.refused|world\.reconnect-gave-up|fullmap\.reconnect-gave-up|multibox\.reconnect-gave-up|deltio\.refused|relay\.)/.test(i.src);
        const unknowns = i.src === 'perf.long-task' && !i.freezeSummary ? t('d.unkLongTask', 'Browser Long Tasks API exposes duration and visibility only (no JS function name without a trace).')
            : hasCloseUnknown ? t('d.unkWs', 'Close code 1006 is abnormal closure (not proof of server refusal); server internals are not visible.')
                : i.src === 'world.stall' ? t('d.unkWorldStall', 'World update gap; separating server pause, transport queueing, and main-thread freeze requires paired packet and profiler evidence.')
                    : (first || hasExc) && !pin ? t('d.unkBuild', 'Release commit unverified; source lines refer to built .js output.')
                        : (first || hasExc) ? (unknownHasTsLine ? t('d.unkFirstMapped', 'Cause must be verified offline; release TypeScript line:column map is attached.') : t('d.unkFirst', 'Cause must be reproduced offline; classic build emits built .js lines only (no TS line map).'))
                            : i.kind === 'resource' ? t('d.unkResource', 'Resource error event carries no HTTP status code, response body, or call stack; online/offline reflects navigator.onLine at event time.')
                                : i.evidenceState === 'symptom-only' ? t('d.unkLegacy', 'Historical report from build without episode evidence (symptom count only).')
                                    : t('d.unkCode', 'Bounded boundary event; runtime state outside the registered schema is not collected.');
        line(dl, t('d.unknowns', 'What is unknown / limits'), unknowns);
        /* #264 DCE-18: collapsible complete sanitized diagnostic JSON dossier */
        const stateSettings: Record<string, string> = {};
        const stateRuntime: Record<string, string> = {};
        if (i.stateDto) {
            for (const sk of Object.keys(i.stateDto)) {
                if (sk.indexOf('cfg') === 0) stateSettings[sk] = i.stateDto[sk]!;
                else stateRuntime[sk] = i.stateDto[sk]!;
            }
        }
        const dossier = {
            incident: {
                id: i.id, kind: i.kind, cls: i.cls, src: i.src, fn: i.fn, text: i.text,
                component: i.component, severity: i.severity || 'normal', status: i.status,
                candidate: !!i.candidate, issue: issueOf(i) || null, publish: i.publish || '',
                privateReview: !!i.privateReview, mergedInto: i.mergedInto || ''
            },
            provenance: {
                monitorRevision: 'dce-25-a7',
                serverSchemaVersion: srvSchema,
                diagnosticsRevision: serverDiagMeta.diagnosticsRevision || 'unknown',
                reportSchema: incSchema,
                sampleBuild: i.sampleBuild || '',
                releaseCommit: pin || '',
                sourceMapping: i.sourceMapping || '',
                metaBuild: i.metaBuild || '',
                sampleRevision: i.sampleRevision || '', metaRevision: i.metaRevision || '', metaReleaseCommit: i.metaReleaseCommit || '', metaSourceMapping: i.metaSourceMapping || '',
                metaContext: i.metaContext || '',
                sampleContext: i.sampleContext || '',
                contextReports: i.contexts || {},
                builds: i.builds || {},
                environments: i.environments || {},
                counts: {
                    firstSeen: i.firstSeen, lastSeen: i.lastSeen, occurrences: i.occurrences,
                    reports: i.reports || 0, reportingSessions24h: i.reportingSessions24h || 0
                }
            },
            stack: {
                kind: (ss && ss.kind) || (isCode ? 'detection-site' : first ? 'exception' : i.cls),
                frames,
                totalFrames: i.stackTotal || frames.length,
                mappedPlaces: places,
                stackSample: ss || null,
                stackSamplePlaces: ssPlaces || null,
                metaFrames: i.metaAt || [],
                variants: varList,
                errType: excTypeShown || '',
                cause: i.cause || [],
                producer: i.producer || '',
                missingReason: frames.length || hasExc || hasDet ? '' : missingStackReason
            },
            resource: i.kind === 'resource' ? { asset: i.resourceAsset || '', policy: i.resourcePolicy || '', stage: i.resourceStages ? i.resourceStage || '' : ctx['stage'] || '', observedStages: i.resourceStages || Array.from(new Set([ctx['stage'] || '', ...Object.keys(i.contexts || {}).map(k => /(?:^|,)stage=((?:preload|modulepreload|stylesheet|script|img|audio|video|source|iframe|other)-(?:online|offline|unknown))(?:,|$)/.exec(k)?.[1] || '')].filter(Boolean))).sort(), policyProvenance: i.resourceAsset ? 'current-registry' : '' } : null,
            freezeSummary: i.freezeSummary || null,
            freezeScopePlaces: i.freezeScopePlaces || [],
            state: Object.keys(stateRuntime).length ? stateRuntime : null,
            settings: setSnap,
            coarseStateSettings: Object.keys(stateSettings).length ? stateSettings : null,
            configHash: i.configHash || '',
            configuration: cfgSnap || null,
            blockingDecision: i.decision || null,
            operationChain: i.ops || [],
            episodeEvidence: {
                state: i.evidenceState || '',
                missing: i.evidenceMissing || 0,
                incomplete: i.evidenceIncomplete || 0,
                otherShapes: i.evidenceOther || 0,
                samples: i.evidence || []
            },
            quality: i.quality || null,
            lead: i.lead || null,
            comparison: i.differential || '',
            audit: detailAudit[i.id] || []
        };
        lastDossierJson = JSON.stringify(dossier, null, 2);
        if (jsonPre) jsonPre.textContent = lastDossierJson;
        if (jsonWrap) jsonWrap.hidden = false;
        /* the GitHub issue: a plain link; a create GitHub has not confirmed yet is shown, never as created */
        const issue = issueOf(i);
        const unconfirmed = i.publish === 'uncertain' || i.publish === 'reconcile' || i.publish === 'stuck';
        /* what cannot be published is said here and its button is off (owner 2026-12-15: every other incident can be) */
        const blocked = i.privateReview ? t('err.private', 'It may hold private data, so it is never published.') : i.mergedInto ? t('err.merged', 'It is part of another incident: create the issue from that one.') : '';
        line(dl, t('d.issue', 'GitHub issue'), issue ? issueLink(issue) : blocked ? blocked : unconfirmed ? t('d.issueUnconfirmed', 'Not confirmed by GitHub yet: Create GitHub issue checks again') : '—');
        button('lm-bugs-create').disabled = !!busy || !!issue || !!blocked;
    }
    /* the service's refusals in plain words (its code; anything else with its own short text) */
    function refusal(answer: { error?: string; code?: string }, httpStatus: number): string {
        switch (answer.code) {
            case 'no-github': return t('err.noGithub', 'GitHub publishing is not set up on the server yet. Nothing was created.');
            case 'merged': return t('err.merged', 'It is part of another incident: create the issue from that one.');
            case 'private': return t('err.private', 'It may hold private data, so it is never published.');
            case 'pending': return t('err.pending', 'GitHub has not confirmed an earlier create yet. Try again in a few minutes.');
            case 'busy': return t('err.busy', 'Another GitHub request is running. Try again in a moment.');
            case 'budget': return t('err.budget', 'Today\'s GitHub limit is reached. Try again tomorrow.');
            case 'failed': return t('err.github', 'GitHub did not create the issue. Try again later.');
            default: return t('refused', 'Refused: {0}').replace('{0}', String(answer.error || httpStatus));
        }
    }
    /* BGI-R09: an action goes only to the incident whose details are shown, one of the list as last loaded (a row
     * that a reload removed, or a sign-out, leaves nothing to act on); one at a time; the list and the counts are
     * loaded again only after the service confirmed it, and an answer of an earlier session is dropped */
    function act(path: string, body: Record<string, unknown>, progress: string, done: (answer: { issue?: unknown; created?: unknown }, id: string) => string): void {
        const id = selected;
        if (busy || !id || !list.some((x) => x.id === id)) return;
        const mine = session;
        busy = id;
        showDetail();
        actStatus(progress, false);
        const finish = (text: string, warn: boolean, reload: boolean): void => {
            if (mine !== session) return;
            const here = selected === id;
            if (reload) {
                /* BGI-R33: keep conflicting controls disabled until reconciliation load() settles */
                busy = 'reload';
                if (here) actStatus(text, warn); else actStatus('', false);
                render();
                load(here ? '' : text);
                return;
            }
            busy = '';
            /* the details' line while this incident's details stay open; otherwise (deleted, gone, another row
             * chosen meanwhile) the list's line */
            if (here) actStatus(text, warn); else status(text, warn);
            showDetail();
        };
        gate.apiFetch(ADMIN + '/incidents/' + id + path, { timeoutMs: 20000, post: JSON.stringify(body) }).then(async (r) => {
            if (mine !== session) return;
            const answer = await gate.readJson(r).catch(() => ({})) as { error?: string; code?: string; issue?: unknown; created?: unknown };
            if (mine !== session) return;
            /* gone already (deleted elsewhere): remove stale row and reconcile list */
            if (r.status === 404) { removeLocal(id); finish(t('gone', 'It is no longer in the list.'), true, true); return; }
            if (!r.ok) { finish(refusal(answer, r.status), true, false); return; }
            if (body['action'] === 'delete') removeLocal(id);
            finish(done(answer, id), false, true);
        }).catch((e: unknown) => {
            if (mine !== session || (e instanceof Error && e.message === 'unauthorized')) return;
            finish(failure(e), true, false);
        });
    }
    /* BGI-07 / BGI-R33 / BGI-R34 / BGI-R35 Delete selected: the checked incidents as confirmed (a fixed list),
     * one request at a time through the same per-incident delete. Confirmed deletions leave the list at once;
     * controls stay locked until the single reconciliation load() finishes; timeouts are reported as unconfirmed */
    function deleteChecked(ids: string[]): void {
        const mine = session;
        busy = 'checked';
        render();
        let deleted = 0, absent = 0, unconfirmed = 0;
        const kept: string[] = [];
        const next = (k: number, stop: boolean): void => {
            if (mine !== session) return;
            if (stop || k >= ids.length) {
                for (const id of ids.slice(k)) kept.push(id);
                busy = 'reload';
                const text = unconfirmed
                    ? t('deletedCheckedUnconfirmed', 'Deleted {0}, already gone {1}, unconfirmed (no response) {2}, not deleted {3}.')
                        .replace('{0}', fmt(deleted)).replace('{1}', fmt(absent)).replace('{2}', fmt(unconfirmed)).replace('{3}', fmt(kept.length - unconfirmed))
                    : t('deletedChecked', 'Deleted {0}, already gone {1}, not deleted {2}.').replace('{0}', fmt(deleted)).replace('{1}', fmt(absent)).replace('{2}', fmt(kept.length));
                actStatus('', false);
                render();
                load(text);
                return;
            }
            const id = ids[k] || '';
            actStatus(t('deletingChecked', 'Deleting {0} of {1}…').replace('{0}', fmt(k + 1)).replace('{1}', fmt(ids.length)), false);
            gate.apiFetch(ADMIN + '/incidents/' + id, { timeoutMs: 20000, post: JSON.stringify({ action: 'delete' }) }).then((r) => {
                /* BGI-R36: verify session ownership BEFORE any local list, total, selection or DOM mutation */
                if (mine !== session) return;
                if (r.status === 404) { absent++; removeLocal(id); render(); }
                else if (r.ok) { deleted++; removeLocal(id); render(); }
                else kept.push(id);
                next(k + 1, r.status === 403 || r.status === 503);
            }).catch((e: unknown) => {
                if (mine !== session || (e instanceof Error && e.message === 'unauthorized')) return;
                /* BGI-R35: no response (timeout/network failure) — server may already have deleted it; distinguish as unconfirmed */
                unconfirmed++;
                kept.push(id);
                next(k + 1, true);
            });
        };
        next(0, false);
    }
    function bind(): void {
        /* the header checkbox: every loaded incident, or none when all are checked */
        input('lm-bugs-all').addEventListener('click', () => {
            if (busy) { showChecked(); return; }
            const all = list.length > 0 && list.every((x) => checked.has(x.id));
            for (const x of list) if (all) checked.delete(x.id); else checked.add(x.id);
            render();
        });
        /* Create GitHub issue: the service's publisher, for this incident only; the answer is GitHub's issue number */
        el('lm-bugs-create').addEventListener('click', () => {
            act('/issue', {}, t('creating', 'Creating the GitHub issue…'), (a) => {
                const n = Number(a.issue);
                const issueLabel = Number.isInteger(n) && n > 0 ? String(n) : '—';
                return (a.created === true ? t('created', 'GitHub issue #{0} created.') : t('linked', 'It already has GitHub issue #{0}.')).replace('{0}', issueLabel);
            });
        });
        /* Delete: from the Monitor only (its GitHub issue stays), after a confirmation */
        el('lm-bugs-delete').addEventListener('click', () => {
            if (busy) return;
            /* with checked incidents: those (one confirmation with their exact count) */
            const ids = list.filter((x) => checked.has(x.id)).map((x) => x.id);
            if (ids.length) {
                if (window.confirm(t('deleteCheckedConfirm', 'Delete {0} incidents from the Monitor? Their GitHub issues, if any, stay. A new report of one shows it again.').replace('{0}', fmt(ids.length)))) deleteChecked(ids);
                return;
            }
            if (!selected) return;
            if (!window.confirm(t('deleteConfirm', 'Delete this incident from the Monitor? Its GitHub issue, if any, stays. A new report of it shows it again.'))) return;
            act('', { action: 'delete' }, t('deleting', 'Deleting…'), (_a, id) => { if (selected === id) selected = ''; return t('deleted', 'Deleted.'); });
        });
        const copyJsonBtn = document.getElementById('lm-bugs-json-copy');
        if (copyJsonBtn) {
            copyJsonBtn.addEventListener('click', (ev) => {
                if (typeof ev.preventDefault === 'function') ev.preventDefault();
                if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
                if (!lastDossierJson) return;
                copyJsonText(lastDossierJson);
            });
        }
    }
    function clear(): void {
        ++generation;
        ++session;
        busy = '';
        controller?.abort();
        list = [];
        totals = { all: -1, linked: -1 };
        serverDiagMeta = { schemaVersion: 0, minSchemaVersion: 0, diagnosticsRevision: '' };
        lastDossierJson = '';
        selected = '';
        checked.clear();
        for (const id of ['lm-bugs-total', 'lm-bugs-noissue', 'lm-bugs-issue']) el(id).textContent = '—';
        status('', false);
        el('lm-bugs-checked').textContent = '';
        const all = input('lm-bugs-all');
        all.checked = all.indeterminate = false;
        el('lm-bugs-rows').replaceChildren();
        el('lm-bugs-detail').hidden = true;
        const jsonWrap = document.getElementById('lm-bugs-json-wrap');
        const jsonPre = document.getElementById('lm-bugs-json');
        if (jsonWrap) jsonWrap.hidden = true;
        if (jsonPre) jsonPre.textContent = '';
        actStatus('', false);
        for (const k of Object.keys(detailFetched)) delete detailFetched[k];
        for (const k of Object.keys(detailInFlight)) delete detailInFlight[k];
        for (const k of Object.keys(detailError)) delete detailError[k];
        for (const k of Object.keys(detailAudit)) delete detailAudit[k];
    }

    const gate = C.createGate({
        kind: 'history', validationUrl: API + '/history/stats', expectedUsername: 'Jan',
        onAuthorized: () => { load(); }, onUnauthorized: clear
    });
    gate.bind();
    bind();
    if (window.LMi18n) LMi18n.onChange(() => { if (gate.isAuthorized()) render(); });
    if (gate.checkAuth()) load();
})();
