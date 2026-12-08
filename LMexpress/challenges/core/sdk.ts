/* Daily expansion SDK v1. Trusted first-party classic scripts only. */
interface LmChallengeTrialV1 {
    readonly slot: number;
    readonly title: string;
    readonly instructions: string;
    readonly trophies: number;
}
interface LmChallengeDayV1 {
    readonly date: string;
    readonly revision: number;
    readonly apiVersion: 1;
    readonly title: string;
    readonly introduction: string;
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
    async function readCalendar(transport: LmChallengeTransportV1, signal: AbortSignal): Promise<ReadonlyMap<string, number>> {
        const m = record(await transport.readJson(base + 'manifest.json', signal));
        if (signal.aborted || m.schemaVersion !== 1 || !Array.isArray(m.days) || m.days.length > 365) throw new Error('Invalid or cancelled calendar');
        const out = new Map<string, number>();
        for (const raw of m.days as unknown[]) {
            const item = record(raw), date = string(item.date, 5);
            checkDate(date);
            if (out.has(date)) throw new Error('Duplicate annual date');
            out.set(date, revision(item.revision));
        }
        return out;
    }
    async function readDay(transport: LmChallengeTransportV1, date: string, signal: AbortSignal): Promise<LmChallengeDayV1 | null> {
        checkDate(date);
        const rev = (await readCalendar(transport, signal)).get(date);
        if (rev === undefined) return null;
        const d = record(await transport.readJson(directory(date, rev) + 'description.json', signal));
        if (signal.aborted || d.date !== date || d.revision !== rev || d.apiVersion !== 1 || !Array.isArray(d.trials) || d.trials.length !== 5 || !Array.isArray(d.capabilities) || d.capabilities.length > 32) throw new Error('Invalid daily package');
        const capabilities = Object.freeze((d.capabilities as unknown[]).map(v => string(v, 64)));
        if (new Set(capabilities).size !== capabilities.length || capabilities.some(v => !/^[a-z][a-z0-9.-]*$/.test(v))) throw new Error('Invalid capabilities');
        const trials = Object.freeze((d.trials as unknown[]).map((raw, i) => {
            const t = record(raw);
            if (t.slot !== i + 1 || t.trophies !== i + 1) throw new Error('Invalid trial slot or reward');
            return Object.freeze({ slot: i + 1, title: string(t.title, 100), instructions: string(t.instructions, 2000), trophies: i + 1 });
        }));
        return Object.freeze({ date, revision: rev, apiVersion: 1, title: string(d.title, 100), introduction: string(d.introduction, 4000), capabilities, trials });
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
            if (!day || signal.aborted || day.capabilities.some(c => !host.capabilities.has(c))) throw new Error('Challenge unsupported or unpublished');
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
    return Object.freeze({ apiVersion: 1 as const, today, readCalendar, readDay, register, play, bannerPath: (date: string, rev: number) => directory(date, rev) + 'banner/banner.webp', bannerPagePath: (date: string, rev: number) => directory(date, rev) + 'banner/index.html' });
})();
