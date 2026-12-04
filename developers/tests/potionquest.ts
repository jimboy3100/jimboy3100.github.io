/* Potion autobrew timer and the active quest ticker (core/economy/potions.js, core/economy/quests.js). The real
 * updatePotions / newPotion / autobrew / displayActiveQuests run in a vm with a fake clock and fake
 * timers (every timer fires 2 ms late, like a busy page):
 *  - a new potion while another slot brews keeps one timer armed for that brew: when it ends the slot
 *    is promoted to "open" (status 3) and autobrew starts the new potion;
 *  - two slots brewing at once: the first end promotes that slot and re-arms one timer for the other
 *    (autobrew waits and no packet comes), which is promoted at its own end; never two timers;
 *  - one autobrew path with one login gate (_lmHasLoginSession): a Discord login (no facebook/google
 *    context) brews the first and the next potion; a guest brews none, newPotion included;
 *  - the 30 s quest repaint carries the exact expiry: 1 h and 24 h quests never drift;
 *  - once every quest has run out the repaint interval stops (no more empty updates) and starts again
 *    when quests come back.
 * node developers/tests/potionquest.js [potions.js path quests.js path] */
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
import path = require('path');
const { readSource } = sourcePaths;

const files = process.argv.length > 2 ? process.argv.slice(2) : ['potions.js', 'quests.js'].map((f) => path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'economy', f));
const srcs = files.map((f) => readSource(f));
let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };

const LATE = 2;
let clock = 1700000000000, nextId = 1;
const timers = new Map<number, { at: number; fn: () => void; every: number }>();
let maxOneShot = 0, fired = 0;
const pending = (every: boolean): number => [...timers.values()].filter((t) => !!t.every === every).length;
const add = (fn: () => void, ms: number, every: number): number => {
    if (timers.size > 100) throw new Error('timer leak: ' + timers.size + ' timers pending');
    const id = nextId++;
    timers.set(id, { at: clock + Math.max(0, ms || 0) + LATE, fn, every });
    maxOneShot = Math.max(maxOneShot, pending(false));
    return id;
};
const drop = (id: number): void => { timers.delete(id); };
const advance = (ms: number): void => {
    const end = clock + ms;
    for (;;) {
        let id = 0, t: { at: number; fn: () => void; every: number } | null = null;
        for (const [k, v] of timers) if (v.at <= end && (!t || v.at < t.at)) { id = k; t = v; }
        if (!t) break;
        clock = t.at;
        if (t.every) t.at = clock + t.every + LATE; else timers.delete(id);
        fired++;
        t.fn();
    }
    clock = end;
};

interface QuestItem { type: string; goal?: number; expiresAt: number; expiresInSeconds: number }
interface PotionSlot { readyAt: number; status: number }
interface EconomyCtx {
    $: () => typeof jq;
    document: { hidden: boolean; dispatchEvent: (e: { type: string; detail?: Record<string, PotionSlot> | undefined }) => number };
    CustomEvent: new (type: string, init?: { detail?: Record<string, PotionSlot> | undefined }) => { type: string; detail?: Record<string, PotionSlot> | undefined };
    defaultmapsettings: { autobrewing: boolean };
    master: { context: string | null };
    _lmHasLoginSession: () => boolean;
    brewPotion: (slot: number) => number;
    setTimeout: (fn: () => void, ms: number) => number;
    clearTimeout: typeof drop;
    setInterval: (fn: () => void, ms: number) => number;
    clearInterval: typeof drop;
    console: { log(): void; warn(): void };
    _lmMergeDescriptors: (t: object, s: object) => object;
    window?: EconomyCtx;
    __now?: () => number;
    autobrewTimer?: number;
    _lmActiveQuests?: QuestItem[];
    _lmQuestTicker?: number;
    legendmod?: {
        user: { potionsStatus?: Record<string, PotionSlot> };
        updatePotions(list: Array<{ slot: number; productId: string; status: number; secondsRemaining?: number }>): void;
        newPotion(p: { slot: number; productId: string; status: number; secondsRemaining?: number }): void;
        autobrew(): void;
        displayActiveQuests(list: Array<{ type: string; goal?: number; expiresInSeconds: number }>): void;
    };
}

const events: Array<{ type: string; detail?: Record<string, PotionSlot> | undefined }> = [], brews: number[] = [];
let login = true;
const jq = { attr() { return jq; }, css() { return jq; }, text() { return jq; }, empty() { return jq; }, appendTo() { return jq; } };
const ctx: EconomyCtx = {
    $: () => jq,
    document: { hidden: false, dispatchEvent: (e) => events.push(e) },
    CustomEvent: function (this: { type: string; detail?: Record<string, PotionSlot> | undefined }, type: string, init?: { detail?: Record<string, PotionSlot> | undefined }) { this.type = type; this.detail = init && init.detail; } as unknown as EconomyCtx['CustomEvent'],
    defaultmapsettings: { autobrewing: true },
    master: { context: 'facebook' },
    _lmHasLoginSession: () => login,
    brewPotion: (slot) => brews.push(slot),
    setTimeout: (fn, ms) => add(fn, ms, 0), clearTimeout: drop,
    setInterval: (fn, ms) => add(fn, ms, ms), clearInterval: drop,
    console: { log() { }, warn() { } },
    _lmMergeDescriptors: (t, s) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s))
};
ctx.window = ctx;
vm.createContext(ctx);
ctx.__now = () => clock;
vm.runInContext('Date.now = function () { return __now(); };', ctx);
/* the connection object exists before these owners load (world-state.js / economy-handlers.js create it) */
ctx.legendmod = {} as NonNullable<EconomyCtx['legendmod']>;
files.forEach((f, i) => vm.runInContext(srcs[i], ctx, { filename: path.basename(f) }));
const LM = ctx.legendmod!;
LM.user = {};
const S = (k: string): PotionSlot => (LM.user.potionsStatus && LM.user.potionsStatus[k]) || ({} as PotionSlot);

/* EC-01: slot 1 brews (10 min), a game ends with a new potion in slot 2 after 100 s */
LM.updatePotions([{ slot: 1, productId: 'potion_a', status: 2, secondsRemaining: 600 }]);
const slot1Ready = S('potion1').readyAt;
advance(100000);
LM.newPotion({ slot: 2, productId: 'potion_b', status: 1 });
check('new potion while slot 1 brews: not brewed yet', brews.length === 0);
check('new potion: exactly one potion timer armed', pending(false) === 1 && !!ctx.autobrewTimer);
advance(3000 + 10);
check('3 s later autobrew still waits (slot 1 brewing), the brew timer is still armed', brews.length === 0 && pending(false) === 1);
advance(slot1Ready - clock - 1);
check('one ms before the brew ends: slot 1 still brewing', S('potion1').status === 2 && brews.length === 0);
advance(LATE + 1);
check('when the brew ends slot 1 is promoted to open (status 3)', S('potion1').status === 3);
check('when the brew ends autobrew starts the new potion (slot 2)', brews.length === 1 && brews[0] === 2);
check('the promotion is announced (lm-potions-updated)', events.some((e) => e.type === 'lm-potions-updated' && e.detail!.potion1.status === 3));
check('no timer left behind', pending(false) === 0);
/* the server confirms slot 2 brewing (5 min): its own timer promotes it on time */
LM.newPotion({ slot: 2, productId: 'potion_b', status: 2, secondsRemaining: 300 });
const slot2Ready = S('potion2').readyAt;
check('a brewing new potion arms one timer at its end', pending(false) === 1);
LM.newPotion({ slot: 3, productId: 'potion_c', status: 1 });
check('another new potion keeps slot 2 armed (one timer)', pending(false) === 1 && brews.length === 1);
advance(slot2Ready - clock + LATE);
check('slot 2 promoted when due and autobrew starts slot 3', S('potion2').status === 3 && brews[brews.length - 1] === 3);
/* login list (updatePotions) still arms the same way */
LM.updatePotions([{ slot: 1, productId: 'potion_a', status: 2, secondsRemaining: 60 }, { slot: 2, productId: 'potion_b', status: 1 }]);
check('updatePotions: one timer for the brewing slot', pending(false) === 1);
advance(60000 + LATE);
check('updatePotions: slot promoted and autobrew starts slot 2', S('potion1').status === 3 && brews[brews.length - 1] === 2);

/* EC-01b: two slots brewing at once (a manual brew or the server's list), slot 3 waiting */
let autobrewCalls = 0;
const realAutobrew = LM.autobrew;
LM.autobrew = function (this: unknown, ...args: []) { autobrewCalls++; return realAutobrew.apply(this, args); };
LM.updatePotions([{ slot: 1, productId: 'potion_a', status: 2, secondsRemaining: 60 }, { slot: 2, productId: 'potion_b', status: 2, secondsRemaining: 150 }, { slot: 3, productId: 'potion_c', status: 1 }]);
const twoA = S('potion1').readyAt, twoB = S('potion2').readyAt, brewsBefore = brews.length;
maxOneShot = pending(false);
check('two brewing: one timer armed (at the earlier end)', pending(false) === 1 && twoA < twoB);
autobrewCalls = 0; fired = 0;
advance(twoA - clock + LATE);
check('two brewing: first end promotes slot 1 only', S('potion1').status === 3 && S('potion2').status === 2);
check('two brewing: autobrew called at the first end, waits for slot 2', autobrewCalls === 1 && brews.length === brewsBefore);
check('two brewing: one timer re-armed for slot 2', pending(false) === 1);
advance(twoB - clock - 1);
check('two brewing: one ms before slot 2 ends it is still brewing, no tight loop (' + fired + ' timers fired)', S('potion2').status === 2 && fired === 1 && autobrewCalls === 1);
advance(LATE + 1);
check('two brewing: slot 2 promoted at its end', S('potion2').status === 3);
check('two brewing: autobrew called again and starts slot 3', autobrewCalls === 2 && brews.length === brewsBefore + 1 && brews[brews.length - 1] === 3);
check('two brewing: no brewing timer left, never more than one pending (max ' + maxOneShot + ')', pending(false) === 0 && maxOneShot === 1 && fired === 2);
LM.autobrew = realAutobrew;

/* EC-04: one autobrew path, one login gate. Discord login (Expanding Land): master.context is not
 * facebook/google, _lmHasLoginSession() is true */
ctx.master.context = null;
LM.user = {};
LM.newPotion({ slot: 1, productId: 'potion_a', status: 1 });
check('Discord login: the first new potion is brewed', brews.length === brewsBefore + 2 && brews[brews.length - 1] === 1);
LM.updatePotions([{ slot: 1, productId: 'potion_a', status: 2, secondsRemaining: 600 }]);
LM.newPotion({ slot: 2, productId: 'potion_b', status: 1 });
check('Discord login: the next potion waits while slot 1 brews', brews.length === brewsBefore + 2);
advance(600000 + LATE);
check('Discord login: when slot 1 ends the next potion is brewed', S('potion1').status === 3 && brews.length === brewsBefore + 3 && brews[brews.length - 1] === 2);
/* a guest: neither newPotion nor the timer nor the menu switch brews */
login = false;
LM.user = {};
const guestBefore = brews.length;
LM.newPotion({ slot: 1, productId: 'potion_a', status: 1 });
LM.autobrew();
check('guest (no login session): newPotion and autobrew brew nothing', brews.length === guestBefore);
login = true;
LM.autobrew();
check('logged in again: the menu switch (autobrew) brews the waiting potion', brews.length === guestBefore + 1 && brews[brews.length - 1] === 1);

/* EC-02: 1 h and 24 h quests over many 30 s repaints */
events.length = 0;
LM.displayActiveQuests([{ type: 'kill_cells', goal: 5, expiresInSeconds: 3600 }, { type: 'play_games', goal: 3, expiresInSeconds: 86400 }]);
const exp1 = ctx._lmActiveQuests![0].expiresAt, exp24 = ctx._lmActiveQuests![1].expiresAt;
check('quests shown with their expiry', exp1 === clock + 3600000 && exp24 === clock + 86400000);
let drift1 = 0, drift24 = 0, gone1 = 0, ticks = 0;
while (clock < exp1 + 60000) {
    advance(30000 + LATE); ticks++;
    const q = ctx._lmActiveQuests!, a = q.find((x) => x.type === 'kill_cells'), b = q.find((x) => x.type === 'play_games');
    if (a) drift1 = Math.max(drift1, Math.abs(a.expiresAt - exp1)); else if (!gone1) gone1 = clock;
    if (b) drift24 = Math.max(drift24, Math.abs(b.expiresAt - exp24));
}
check('1 h quest: expiry exact over ' + ticks + ' repaints (drift ' + drift1 + ' ms)', drift1 === 0);
check('1 h quest drops at its expiry, not early (' + ((gone1 - exp1) / 1000).toFixed(1) + ' s after)', gone1 >= exp1 && gone1 - exp1 <= 30000 + 2 * LATE);
let ticks24 = 0;
while (clock < exp24 - 31000) { advance(30000 + LATE); ticks24++; const b = ctx._lmActiveQuests!.find((x) => x.type === 'play_games'); if (b) drift24 = Math.max(drift24, Math.abs(b.expiresAt - exp24)); else break; }
check('24 h quest: still listed in its last minute, expiry exact over ' + (ticks + ticks24) + ' repaints (drift ' + drift24 + ' ms)', ctx._lmActiveQuests!.length === 1 && drift24 === 0);
const left = ctx._lmActiveQuests![0] && ctx._lmActiveQuests![0].expiresInSeconds;
check('24 h quest: the shown seconds left match the true time left', left === Math.ceil((exp24 - clock) / 1000));

/* EC-03: all quests expired -> the interval stops; quests back -> it starts again */
advance(120000);
check('all quests expired: list empty, interval cleared', ctx._lmActiveQuests!.length === 0 && !ctx._lmQuestTicker && pending(true) === 0);
events.length = 0;
advance(600000);
check('all quests expired: no further lm-active-quests-updated', events.length === 0);
LM.displayActiveQuests([{ type: 'kill_cells', goal: 2, expiresInSeconds: 90 }]);
check('quests come back: ticker re-armed (one interval)', !!ctx._lmQuestTicker && pending(true) === 1);
events.length = 0;
advance(30000 + LATE);
check('quests come back: the repaint runs again', events.filter((e) => e.type === 'lm-active-quests-updated').length === 1 && ctx._lmActiveQuests!.length === 1);
LM.displayActiveQuests([]);
check('an empty server list stops the ticker too', !ctx._lmQuestTicker && pending(true) === 0);

console.log(fail ? fail + ' FAILED' : 'all ok');
process.exit(fail ? 1 : 0);
