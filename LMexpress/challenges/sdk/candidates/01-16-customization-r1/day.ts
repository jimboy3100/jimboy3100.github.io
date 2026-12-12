/* Master Your Mod: alternate January 16 candidate, NOT PUBLISHED.
 * The proposed presentation.configuration capability is not yet offered. */
(function () {
    'use strict';
    type Config = Readonly<{
        complete: boolean; revision: number; theme: 'builtin' | 'custom' | 'other';
        customChanges: number; physics: 'classic' | 'jelly' | 'liquid';
        mapGuides: boolean; sectorsX: number; sectorsY: number; batteryPreset: boolean;
    }>;
    type Frame = TrophyDayFrame & { readonly presentation?: Config };
    type Progress = { themeMs: number; sectors: number; shapes: number; performance: number; architectMass: number };
    const caps: Readonly<Progress> = { themeMs: 120000, sectors: 5, shapes: 7, performance: 1, architectMass: 5000 };
    const keys = Object.keys(caps) as (keyof Progress)[];
    const empty = (): Progress => ({ themeMs: 0, sectors: 0, shapes: 0, performance: 0, architectMass: 0 });
    const capabilities = ['lifecycle', 'observe.own-cells', 'observe.source', 'ownership', 'presentation.configuration', 'rank.fresh', 'source.agario.live', 'world.interval', 'world.mass'];
    function restore(raw: unknown): Progress {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length !== keys.length)
            throw Error('Invalid customization checkpoint');
        const p = empty();
        for (const k of keys) {
            const n = (raw as Record<string, unknown>)[k];
            if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0 || n > caps[k])
                throw Error('Invalid ' + k);
            p[k] = n;
        }
        return p;
    }
    function mask(p: Progress): number {
        return (p.themeMs === 120000 ? 1 : 0) | (p.sectors === 5 ? 2 : 0) |
            (p.shapes === 7 ? 4 : 0) | (p.performance === 1 ? 8 : 0) | (p.architectMass === 5000 ? 16 : 0);
    }
    function valid(c: Config | undefined): c is Config {
        return !!c && c.complete === true && Number.isSafeInteger(c.revision) && c.revision > 0 &&
            ['builtin', 'custom', 'other'].includes(c.theme) && ['classic', 'jelly', 'liquid'].includes(c.physics) &&
            Number.isSafeInteger(c.customChanges) && c.customChanges >= 0 && c.customChanges <= 10 &&
            (c.theme === 'custom' || c.customChanges === 0) && typeof c.mapGuides === 'boolean' &&
            Number.isSafeInteger(c.sectorsX) && c.sectorsX >= 2 && c.sectorsX <= 10 &&
            Number.isSafeInteger(c.sectorsY) && c.sectorsY >= 2 && c.sectorsY <= 10 &&
            typeof c.batteryPreset === 'boolean' && (!c.batteryPreset || c.physics === 'classic');
    }
    function signature(c: Config): string {
        return [c.theme, c.customChanges, c.physics, c.mapGuides, c.sectorsX, c.sectorsY, c.batteryPreset].join('|');
    }
    function sector(f: Frame, c: Config): number | null {
        const o = f.observed, b = o?.source?.border, a = o?.ownCells;
        if (!o || !b || !a || a.length !== 1 || o.incomplete.some(g => g.family === 'observe.source' || g.family === 'observe.own-cells'))
            return null;
        const v = a[0];
        if (!v || ![b.minX, b.minY, b.maxX, b.maxY, v.x, v.y].every(Number.isFinite) ||
            b.maxX <= b.minX || b.maxY <= b.minY || v.x < b.minX || v.x > b.maxX || v.y < b.minY || v.y > b.maxY)
            return null;
        const x = Math.min(c.sectorsX - 1, Math.floor((v.x - b.minX) * c.sectorsX / (b.maxX - b.minX)));
        const y = Math.min(c.sectorsY - 1, Math.floor((v.y - b.minY) * c.sectorsY / (b.maxY - b.minY)));
        return y * c.sectorsX + x;
    }
    class Customization {
        private p: Progress;
        life = '';
        epoch = 0;
        sig = '';
        private previous: number | null = null;
        themeTime = 0;
        stableFromSpawn = false;
        visited = new Set<number>();
        cell = '';
        source = 0;
        constructor(initial: Progress = empty()) { this.p = restore(initial); }
        snapshot() { return { ...this.p }; }
        clearRun() {
            this.previous = null; this.themeTime = 0; this.visited.clear(); this.cell = ''; this.source = 0;
        }
        resetContinuity() {
            this.clearRun(); this.stableFromSpawn = false; this.epoch = 0; this.sig = '';
            // Retain life identity to reject repeated spawn flags.
        }
        acceptMask(f: Frame): number {
            const c = f.presentation, w = f.world;
            const freshLife = f.life !== this.life;
            if (freshLife) { this.resetContinuity(); this.life = f.life; }
            if (!valid(c) || !w || !Number.isSafeInteger(w.count) || w.count < 1 || w.count > 16 ||
                !Number.isSafeInteger(w.mass) || w.mass <= 0 ||
                w.intervalMs === undefined || !Number.isFinite(w.intervalMs) || w.intervalMs < 0 || w.intervalMs > 1000 ||
                f.ownedLives.length !== 1 || f.ownedLives[0] !== f.localLife) {
                this.resetContinuity(); return mask(this.p);
            }
            const sig = signature(c);
            if (this.epoch && (c.revision < this.epoch || (c.revision === this.epoch && sig !== this.sig)))
                throw Error('Contradictory presentation revision');
            if (c.revision !== this.epoch) {
                this.clearRun(); this.stableFromSpawn = freshLife && f.spawnConfirmed === true;
                this.epoch = c.revision; this.sig = sig;
            }
            const dt = this.previous === null ? 0 : f.at - this.previous;
            if (this.previous !== null && (dt < 0 || dt > 1000 || w.intervalMs > dt + 0.000001)) {
                this.clearRun(); this.stableFromSpawn = false;
            }
            if (c.theme === 'builtin' && this.previous !== null) {
                this.themeTime = Math.min(caps.themeMs, this.themeTime + w.intervalMs);
                this.p.themeMs = Math.max(this.p.themeMs, Math.floor(this.themeTime));
            }
            const src = f.observed?.source, own = f.observed?.ownCells;
            const s = c.mapGuides && w.count === 1 && c.sectorsX * c.sectorsY >= 5 ? sector(f, c) : null;
            if (s === null || !src || !own || !own[0] || !Number.isSafeInteger(src.revision) || src.revision < 1) {
                this.visited.clear(); this.cell = ''; this.source = 0;
            } else {
                if (this.source !== src.revision || this.cell !== own[0].id) this.visited.clear();
                this.source = src.revision; this.cell = own[0].id;
                if (this.visited.size < 5) this.visited.add(s);
                this.p.sectors = Math.max(this.p.sectors, this.visited.size);
            }
            if (this.stableFromSpawn) {
                if (w.mass >= 1000) this.p.shapes |= c.physics === 'classic' ? 1 : c.physics === 'jelly' ? 2 : 4;
                const rank = f.rank;
                if (c.batteryPreset && rank?.fresh === true && rank.owner === f.localLife &&
                    rank.rank !== null && Number.isSafeInteger(rank.rank) && rank.rank >= 1 && rank.rank <= 10)
                    this.p.performance = 1;
                if (c.theme === 'custom' && c.customChanges >= 5)
                    this.p.architectMass = Math.min(caps.architectMass, Math.max(this.p.architectMass, w.mass));
            }
            this.previous = f.at;
            return mask(this.p);
        }
    }
    function objectives(p: Progress, slot: TrophySlot): readonly TrophyObjective[] {
        const row = (id: string, label: string, current: number, target: number, unit: TrophyObjective['unit']): TrophyObjective => ({ id, label, current, target, done: current >= target, unit });
        switch (slot) {
            case 1: return [row('themeMs', 'Continuous built-in theme survival', p.themeMs, 120000, 'ms')];
            case 2: return [row('sectors', 'Distinct sectors in one single-cell run', p.sectors, 5, 'count')];
            case 3: return [row('classic', '1,000 mass in Classic', p.shapes & 1 ? 1 : 0, 1, 'count'),
                row('jelly', '1,000 mass in Jelly', p.shapes & 2 ? 1 : 0, 1, 'count'),
                row('liquid', '1,000 mass in Liquid', p.shapes & 4 ? 1 : 0, 1, 'count')];
            case 4: return [row('performance', 'Top 10 with Battery saver', p.performance, 1, 'count')];
            case 5: return [row('architectMass', 'Mass with saved custom theme', p.architectMass, 5000, 'mass')];
        }
    }
    DailyTrophies.registerDay(DailyTrophies.authoring.defineGroupedDay<Progress, Frame>({
        date: '01-16', revision: 1, schema: 1, capabilities, create: initial => new Customization(initial),
        restore, project: f => f, objectives
    }));
})();
