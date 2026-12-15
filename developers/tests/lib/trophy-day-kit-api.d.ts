/* The types of the daily package test harness (trophy-day-kit.ts, #223), as globals: the harness implements them
 * (tsconfig.tests.json) and the package tests use them (days/MM-DD/rN/tests.ts, tsconfig.trophy-tests.json). A
 * package test is compiled in its own project, so it requires the harness's generated trophy-day-kit.js by path and
 * names its type with TrophyDayKitModule: trophy-day-kit.ts fails to compile when it no longer conforms
 * (TrophyDayKitConformance). Declarations only. */
interface TrophyKitDescription {
    readonly date: string; readonly revision: number; readonly apiVersion: number; readonly title: string; readonly introduction: string;
    readonly capabilities: readonly string[];
    readonly trials: readonly { readonly slot: number; readonly title: string; readonly instructions: string; readonly trophies: number }[];
}
/* a fixture a test builds and then edits before it sends it (the SDK's message types are readonly); tuples stay tuples */
type TrophyKitMutable<T> = T extends object ? { -readonly [K in keyof T]: TrophyKitMutable<T[K]> } : T;
/* a fixture frame: the canonical frame fields a test writes; header fields are filled in */
type TrophyKitFixture = Partial<Omit<TrophyDayFrame, 'kind' | 'version'>> & { readonly life: string };

interface TrophyKit {
    readonly C: TrophySdkGlobal; readonly A: LmTrophyAdapterApi; readonly day: TrophyGroupedDay; readonly desc: TrophyKitDescription; readonly name: string;
    /* the slots (bit n-1 for slot n) any of the day's machines completed so far */
    covered(): number;
    check(label: string, ok: boolean, detail?: unknown): void;
    eq(label: string, actual: unknown, expected: unknown): void;
    throws(label: string, fn: () => unknown): void;
    finish(): void;
}

/* Slot coverage (#223 certification) of a package test: proxy(C) is the SDK as the day's day.js sees it */
interface TrophyKitCoverage { proxy(C: TrophySdkGlobal): TrophySdkGlobal; covered(): number; missing(): number[] }

interface TrophyKitLedgerResult { readonly awards: readonly TrophyAward[]; readonly announced: readonly TrophyAward[]; readonly counters: TrophyIngressCounters; readonly states: readonly string[] }

interface TrophyKitMode { readonly label: string; readonly descriptor: TrophyAdapterDescriptor; readonly mode: string; readonly ok: boolean }

/* the exports of trophy-day-kit.js */
interface TrophyDayKitModule {
    coverage(report?: boolean): TrophyKitCoverage;
    load(dir: string, name: string): Promise<TrophyKit>;
    contract(k: TrophyKit, modes: readonly TrophyKitMode[]): void;
    wrapper(k: TrophyKit, frames: (seq0: number, at0: number) => TrophyDayFrame[]): void;
    interruptions(k: TrophyKit, attempt: (seq0: number, at0: number) => TrophyDayFrame[], cut: number, completes: (m: TrophyDayMachine) => boolean): void;
    frames(list: readonly (TrophyKitFixture & { readonly at: number })[], seq0?: number): TrophyDayFrame[];
    ledger(k: TrophyKit, modes: string | readonly string[], runs: readonly (readonly TrophyKitFixture[])[], day?: number): Promise<TrophyKitLedgerResult>;
    ledgerComplete(k: TrophyKit, r: TrophyKitLedgerResult, label: string): void;
}
