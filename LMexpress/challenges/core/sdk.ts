/* Daily expansion SDK v1. Trusted first-party classic scripts only. */
interface LmChallengeTrialV1 {
    readonly slot: number;
    readonly title: string;
    readonly instructions: string;
    readonly trophies: number;
}
/* Metadata of a published day. apiVersion 1: a Practice scenario package (play); 2: a live trophy
 * package (live.ts, live-api.d.ts); 3: a grouped Daily Trophy SDK day (sdk/spec/authoring.md).
 * Versions 2 and 3 are read here for their banner and description only, never played. */
interface LmChallengeDayV1 {
    readonly date: string;
    readonly monthly?: boolean;
    readonly revision: number;
    readonly apiVersion: 1 | 2 | 3;
    readonly title: string;
    readonly introduction: string;
    /* the category's player-facing introduction (manifest.json day entry `summary`, #234): display only,
     * never an input of a day's rules; absent when the entry has none or an invalid one */
    readonly summary?: string;
    readonly capabilities: readonly string[];
    readonly trials: readonly LmChallengeTrialV1[];
}
interface LmChallengeTransportV1 {
    readJson(path: string, signal: AbortSignal): Promise<unknown>;
    loadScript(id: string, path: string): Promise<unknown>;
}
interface LmChallengeFrameV1 {
    readonly tick: number;
    readonly entities: readonly Readonly<{ id: number; owner: number; kind: string; x: number; y: number; mass: number }>[];
    readonly events: readonly Readonly<{ type: string; actor: number; target: number; amount: number }>[];
}
interface LmChallengeScenarioV1 {
    setup(): readonly LmChallengeCommandV1[];
    step(frame: LmChallengeFrameV1): Readonly<{ commands: readonly LmChallengeCommandV1[]; outcome: 'running' | 'won' | 'lost' }>;
    dispose(): void;
}
interface LmChallengeCommandV1 {
    readonly kind: string;
    readonly args: readonly (string | number | boolean)[];
}
interface LmChallengeExpansionV1 {
    readonly date: string;
    readonly revision: number;
    readonly apiVersion: 1;
    create(slot: number): LmChallengeScenarioV1;
}
interface LmChallengeHostV1 {
    readonly apiVersion: 1;
    readonly capabilities: ReadonlySet<string>;
    /* The host owns the local world, input lease and cleanup, including partial start failure. */
    play(scenario: LmChallengeScenarioV1, signal: AbortSignal): Promise<Readonly<{ outcome: 'won' | 'lost' | 'aborted'; assisted: boolean }>>;
}
const LMChallengeSDK = (function () {
    'use strict';
    const base = 'LMexpress/challenges/';
    const dates = new Set(Array.from({ length: 365 }, (_, i) => new Date(Date.UTC(2001, 0, i + 1)).toISOString().slice(5, 10)));
    const calendarDates = new Set(Array.from({ length: 366 }, (_, i) => new Date(Date.UTC(2000, 0, i + 1)).toISOString().slice(5, 10)));
    const packages = new Map<string, LmChallengeExpansionV1>();
    let pending = '';
    let active = false;
    function record(value: unknown): Record<string, unknown> {
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid challenge record');
        return value as Record<string, unknown>;
    }
    function string(value: unknown, limit: number): string {
        if (typeof value !== 'string' || !value.trim() || value.length > limit) throw new Error('Invalid challenge text');
        return value;
    }
    function revision(value: unknown): number {
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 999999) throw new Error('Invalid challenge revision');
        return value;
    }
    function checkDate(date: string): void {
        if (!dates.has(date)) throw new Error('Invalid annual date');
    }
    function key(date: string, rev: number): string { return date + '/r' + rev; }
    function directory(date: string, rev: number): string { checkDate(date); return base + 'days/' + key(date, revision(rev)) + '/'; }
    function today(now = new Date()): string { return now.toISOString().slice(5, 10); }
    /* A manifest entry's optional `summary` (#234): plain text of at most 600 characters, no control
     * characters. Presentation only: a missing or invalid one is left out and never refuses the day, so
     * published revisions stay as released and the activation does not depend on it. */
    function summaryOf(value: unknown): string | undefined {
        return typeof value === 'string' && value.trim() && value.length <= 600 && !/[\u0000-\u001f\u007f]/.test(value) ? value : undefined;
    }
    async function calendar(transport: LmChallengeTransportV1, signal: AbortSignal): Promise<{ monthly: boolean; days: ReadonlyMap<string, number>; summaries: ReadonlyMap<string, string> }> {
        const m = record(await transport.readJson(base + 'manifest.json', signal));
        const monthly = m['cadence'] === 'monthly';
        if (signal.aborted || m['schemaVersion'] !== 1 || (m['cadence'] !== undefined && !monthly) || !Array.isArray(m['days']) || m['days'].length > (monthly ? 31 : 365)) throw new Error('Invalid or cancelled calendar');
        const out = new Map<string, number>(), summaries = new Map<string, string>();
        for (const raw of m['days'] as unknown[]) {
            const item = record(raw), date = string(item['date'], 5);
            checkDate(date);
            if (monthly && !date.startsWith('01-')) throw new Error('Invalid monthly category');
            if (out.has(date)) throw new Error('Duplicate challenge category');
            out.set(date, revision(item['revision']));
            const summary = summaryOf(item['summary']);
            if (summary !== undefined) summaries.set(date, summary);
        }
        return { monthly, days: out, summaries };
    }
    async function readCalendar(transport: LmChallengeTransportV1, signal: AbortSignal): Promise<ReadonlyMap<string, number>> {
        return (await calendar(transport, signal)).days;
    }
    async function readDay(transport: LmChallengeTransportV1, date: string, signal: AbortSignal): Promise<LmChallengeDayV1 | null> {
        if (!calendarDates.has(date)) throw new Error('Invalid calendar date');
        const c = await calendar(transport, signal);
        if (c.monthly) date = '01-' + date.slice(3);
        else checkDate(date);
        const rev = c.days.get(date);
        if (rev === undefined) return null;
        const d = record(await transport.readJson(directory(date, rev) + 'description.json', signal));
        const api = d['apiVersion'];
        if (signal.aborted || d['date'] !== date || d['revision'] !== rev || (api !== 1 && api !== 2 && api !== 3) || !Array.isArray(d['trials']) || d['trials'].length !== 5 || !Array.isArray(d['capabilities']) || d['capabilities'].length > 32) throw new Error('Invalid daily package');
        const capabilities = Object.freeze((d['capabilities'] as unknown[]).map(v => string(v, 64)));
        if (new Set(capabilities).size !== capabilities.length || capabilities.some(v => !/^[a-z][a-z0-9.-]*$/.test(v))) throw new Error('Invalid capabilities');
        const trials = Object.freeze((d['trials'] as unknown[]).map((raw, i) => {
            const t = record(raw);
            if (t['slot'] !== i + 1 || t['trophies'] !== i + 1) throw new Error('Invalid trial slot or reward');
            return Object.freeze({ slot: i + 1, title: string(t['title'], 100), instructions: string(t['instructions'], 2000), trophies: i + 1 });
        }));
        const summary = c.summaries.get(date);
        return Object.freeze({ date, ...(c.monthly ? { monthly: true } : {}), revision: rev, apiVersion: api, title: string(d['title'], 100), introduction: string(d['introduction'], 4000), ...(summary !== undefined ? { summary } : {}), capabilities, trials });
    }
    function register(expansion: LmChallengeExpansionV1): void {
        const id = key(expansion.date, expansion.revision);
        if (id !== pending || expansion.apiVersion !== 1 || typeof expansion.create !== 'function' || packages.has(id)) throw new Error('Unexpected challenge registration');
        packages.set(id, Object.freeze({ date: expansion.date, revision: expansion.revision, apiVersion: 1, create: expansion.create }));
    }
    async function play(transport: LmChallengeTransportV1, host: LmChallengeHostV1, date: string, slot: number, signal: AbortSignal): Promise<Readonly<{ outcome: 'won' | 'lost' | 'aborted'; assisted: boolean; date: string; revision: number; slot: number; trophies: number }>> {
        if (active || signal.aborted || host.apiVersion !== 1 || !Number.isInteger(slot) || slot < 1 || slot > 5) throw new Error('Challenge unavailable');
        active = true;
        let scenario: LmChallengeScenarioV1 | undefined;
        try {
            const day = await readDay(transport, date, signal);
            if (!day || signal.aborted || day.apiVersion !== 1 || day.capabilities.some(c => !host.capabilities.has(c))) throw new Error('Challenge unsupported or unpublished');
            const id = key(day.date, day.revision);
            if (!packages.has(id)) {
                pending = id;
                try {
                    await transport.loadScript('lmChallenge:' + id, directory(day.date, day.revision) + 'expansion.js');
                } catch (error) {
                    packages.delete(id);
                    throw error;
                } finally { pending = ''; }
            }
            const expansion = packages.get(id);
            if (!expansion || signal.aborted) throw new Error('Challenge registration missing or cancelled');
            scenario = expansion.create(slot);
            if (!scenario || typeof scenario.setup !== 'function' || typeof scenario.step !== 'function' || typeof scenario.dispose !== 'function') throw new Error('Invalid challenge scenario');
            const result = await host.play(scenario, signal);
            if (!result || !['won', 'lost', 'aborted'].includes(result.outcome) || typeof result.assisted !== 'boolean') throw new Error('Invalid challenge result');
            return Object.freeze({ outcome: signal.aborted ? 'aborted' : result.outcome, assisted: result.assisted, date: day.date, revision: day.revision, slot, trophies: !signal.aborted && result.outcome === 'won' && !result.assisted ? slot : 0 });
        } finally {
            try { if (scenario && typeof scenario.dispose === 'function') scenario.dispose(); }
            finally { active = false; }
        }
    }
    /* The one metadata-only transport (banner pages, the live trophy activation): fetch of
     * base + path, at most 64 KiB, cancellable through signal; loadScript always fails, so browsing
     * metadata never runs daily code. */
    function metadataTransport(base: string): LmChallengeTransportV1 {
        return {
            async readJson(path, signal) {
                const response = await fetch(base + path, { signal, credentials: 'omit', redirect: 'error', cache: 'no-cache' });
                if (!response.ok || !response.body) throw new Error('Challenge metadata unavailable');
                const reader = response.body.getReader();
                const decoder = new TextDecoder();
                let size = 0, text = '';
                try {
                    for (;;) {
                        const part = await reader.read();
                        if (part.done) break;
                        size += part.value.byteLength;
                        if (size > 65536) throw new Error('Challenge metadata too large');
                        text += decoder.decode(part.value, { stream: true });
                    }
                    return JSON.parse(text + decoder.decode()) as unknown;
                } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
            },
            async loadScript() { throw new Error('Metadata transport cannot load daily code'); }
        };
    }
    return Object.freeze({ apiVersion: 1 as const, today, readCalendar, readDay, register, play, metadataTransport, bannerPath: (date: string, rev: number) => directory(date, rev) + 'banner/banner.webp', bannerPagePath: (date: string, rev: number) => directory(date, rev) + 'banner/index.html' });
})();
