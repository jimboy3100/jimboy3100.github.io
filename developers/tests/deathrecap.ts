/* Death recap checks: step summarising, loss detection and attribution in ogario/modules/deathrecap.js.
 * node developers/tests/deathrecap.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
import i18n = require('./lib/i18n-env');
import mbplayers = require('./lib/mbplayers');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

/* texts of the language packs (English unless code is given) */
const T = (k: string, v?: unknown, code?: string): string => i18n.t('modules.deathrecap.' + k, v as Parameters<typeof i18n.t>[1], code);
const cells = (n: number, code?: string): string => (n === 1 ? T('cell', null, code) : T('cells', [n], code));
const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/modules/' + 'deathrecap.js'));

let now = 1000000, intervals = 0;
const listeners: Record<string, Array<(ev?: unknown) => void>> = {};
const store: Record<string, string> = {};
/* just enough DOM for the module */
class El {
  children: El[] = [];
  style: Record<string, unknown> = {};
  textContent = '';
  parentNode: El | null = null;
  id?: string;
  contains?: () => boolean;
  get childNodes() { return this.children; }
  get firstChild() { return this.children[0] || null; }
  get lastChild() { return this.children[this.children.length - 1] || null; }
  get nextSibling() { const a = this.parentNode ? this.parentNode.children : []; return a[a.indexOf(this) + 1] || null; }
  appendChild(c: El) { c.parentNode = this; this.children.push(c); return c; }
  removeChild(c: El) { this.children = this.children.filter(x => x !== c); c.parentNode = null; return c; }
  getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0 }; }
}
const body = new El(), byId: Record<string, El> = {};
body.contains = () => false;
const origAppend = body.appendChild.bind(body);
body.appendChild = (c: El) => { if (c.id) byId[c.id] = c; return origAppend(c); };
const feedGone = () => !byId['lm-killfeed'] && !body.children.length;

interface RingBuf { t: number[] }
interface RecapStep { kind: string; s?: number; m?: number; c?: number; t?: number; a?: number; virus?: boolean; exact?: boolean; nick?: string | null }
interface RecapObj { player: number; steps: RecapStep[]; spark: number[]; slot: unknown }
interface KillerRec { nick: string; mass: number | null; virus: boolean; server?: boolean; at?: number; cellId?: number; exact?: boolean }
interface DrPure {
  fmtNum(n: number): string;
  lossCheck(p: number, c: number, pct: number, min: number): number;
  makeRing(n: number): RingBuf & { len: number };
  ringPush(r: RingBuf, t: number, m: number, c: number, d: number, near: string | null, cap: number): void;
  peakSince(r: RingBuf, since: number): number;
  sampleAt(r: RingBuf, t: number): number;
  attribute(evs: Array<{ type: string; t: number; t2: number; a: number; nick: string; v: boolean }>, a: number, b: number): { nick: string; a: number } | null;
  summarise(r: RingBuf, evs: unknown[], death: number, killer: { nick: string; virus: boolean; exact: boolean } | null): RecapStep[];
  stepLabel(s: RecapStep): string;
  stepText(s: RecapStep): string;
}
interface DrApi {
  _pure: DrPure;
  _test: { tick(): void; reset(): void; build(): RecapObj | null; feed?: unknown };
  sync(): void;
  eat(eater: unknown, victim: unknown, mine: boolean, vPlayer: boolean, size: number): void;
  last(): RecapObj | null;
  lastOf(p: number): RecapObj | null;
  killer(): KillerRec | null;
  card(modal: El, opts: Record<string, unknown>): void;
}
interface OwnRecCell { x: number; y: number; size: number; isPlayerCell?: boolean; isPlayerCellMulti?: boolean }
interface DrCtx {
  window: unknown; Date: { now(): number }; Math: Math; Number: NumberConstructor; String: StringConstructor; Array: ArrayConstructor;
  Float64Array: Float64ArrayConstructor; Int32Array: Int32ArrayConstructor; Uint16Array: Uint16ArrayConstructor; Infinity: number; isFinite: typeof isFinite;
  localStorage: { getItem(k: string): string | null; setItem(k: string, v: string): void };
  document: { getElementById(id: string): El | null; createElement(): El; body: El };
  setInterval(): number; clearInterval(): void; setTimeout(): number; clearTimeout(): void;
  innerWidth: number; innerHeight: number;
  LMEvents: { on(n: string, f: (ev?: unknown) => void): void; off(n: string, f: (ev?: unknown) => void): void };
  legendmod5: { gameOverStats: boolean; killFeed?: boolean; massLossAlert?: boolean; massLossPct?: number };
  legendmod: {
    play: boolean; playerCells: OwnRecCell[]; cells: unknown[]; playerMass: number; ws: string;
    multiboxPlayerEnabled?: number; playerCellsMulti?: OwnRecCell[]; playerMassMulti?: number;
    _lmKiller?: KillerRec | null; _lmLife?: number;
  };
  LMi18n?: { setLang(lang: string, o?: { save?: boolean }): void };
  LMDeathRecap?: DrApi;
  _lmDROn?: boolean;
  _lmReplayQuiet?: boolean;
  lmMbAlive?: (p: unknown) => boolean;
  getActiveSpect?: (n: number) => unknown;
  multiboxPlayerEnabled?: number | null;
  lmKillerShown?: (now: number) => KillerRec | null;
}

const ctx: DrCtx = {
  window: null, Date: { now: () => now }, Math, Number, String, Array, Float64Array, Int32Array, Uint16Array, Infinity, isFinite,
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
  document: { getElementById: id => (byId[id] && byId[id].parentNode ? byId[id] : null), createElement: () => new El(), body },
  setInterval() { intervals++; return intervals; }, clearInterval() {}, setTimeout() { return 1; }, clearTimeout() {},
  innerWidth: 915, innerHeight: 412,
  LMEvents: { on(n, f) { (listeners[n] = listeners[n] || []).push(f); }, off(n, f) { listeners[n] = (listeners[n] || []).filter(x => x !== f); } },
  legendmod5: { gameOverStats: false },
  legendmod: { play: false, playerCells: [], cells: [], playerMass: 0, ws: 'wss://x' }
};
ctx.window = ctx;
vm.createContext(ctx);
i18n(ctx as unknown as Parameters<typeof i18n>[0]);
mbplayers.living(ctx);
vm.runInContext(src, ctx);

let fail = 0;
const check = (n: string, c: boolean, extra?: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || extra === undefined ? '' : '  -> ' + JSON.stringify(extra))); if (!c) fail++; };
const D = ctx.LMDeathRecap!, P = D._pure;
const drOn = (): boolean | undefined => ctx._lmDROn;
const killerObj = (): KillerRec | null | undefined => ctx.legendmod._lmKiller;

// --- everything off: no listeners, no timer
check('off: no listeners, no timer, flag off', !Object.keys(listeners).some(k => listeners[k].length) && intervals === 0 && drOn() === false);

// --- pure helpers
check('fmtNum', P.fmtNum(24500) === '24,500' && P.fmtNum(999) === '999' && P.fmtNum(1234567.4) === '1,234,567');
check('lossCheck: 30 % of 10,000 within threshold', P.lossCheck(10000, 7000, 15, 100) === 3000);
check('lossCheck: 10 % below a 15 % threshold', P.lossCheck(10000, 9000, 15, 100) === 0);
check('lossCheck: small absolute drop ignored', P.lossCheck(300, 210, 15, 100) === 0);
check('lossCheck: no peak', P.lossCheck(0, 0, 15, 100) === 0);

const ring = () => P.makeRing(128);
let R = ring();
for (let i = 0; i < 10; i++) P.ringPush(R, 1000 + i * 250, 1000 + i, 1, -1, null, 0);
check('peakSince: window only', P.peakSince(R, 1000 + 8 * 250) === 1009 && P.peakSince(R, 0) === 1009);
check('sampleAt: last sample at or before', R.t[P.sampleAt(R, 1600)] === 1500 && R.t[P.sampleAt(R, 0)] === 1000);
R = P.makeRing(4);
for (let i = 0; i < 6; i++) P.ringPush(R, i * 100, i, 1, -1, null, 0);
check('ring wraps: oldest kept is #2', R.len === 4 && R.t[P.sampleAt(R, 0)] === 200 && P.peakSince(R, 0) === 5);

const evs = [
  { type: 'eaten', t: 5000, t2: 5400, a: 3000, nick: 'Bob', v: false },
  { type: 'eaten', t: 5100, t2: 5200, a: 4000, nick: 'Ann', v: false },
  { type: 'eaten', t: 5300, t2: 5300, a: 1500, nick: 'Bob', v: false }
];
const at = P.attribute(evs, 4000, 6000);
check('attribute: most mass eaten wins (Bob 4,500 > Ann 4,000)', !!(at && at.nick === 'Bob' && at.a === 4500), at);
check('attribute: none in window', P.attribute(evs, 7000, 9000) === null);

// --- summarise a typical life
const t0 = 100000, death = t0 + 30000;
R = ring();
for (let t = t0; t <= death; t += 250) {
  let m = 24500, c = 4;
  if (t >= death - 12000) c = 8;
  if (t >= death - 7000) m = 15300;
  if (t >= death - 2000) { m = 2000; c = 2; }
  P.ringPush(R, t, m, c, -1, t >= death - 9000 ? 'PlayerX' : null, 30000);
}
const ev = [
  { type: 'split', t: death - 12000, t2: death - 12000, a: 0, peak: 0, nick: null, near: null, v: false },
  { type: 'merge', t: death - 15000, t2: death - 15000, a: 0, peak: 0, nick: null, near: null, v: false },
  { type: 'eaten', t: death - 7100, t2: death - 6900, a: 9200, peak: 0, nick: 'PlayerX', near: null, v: false },
  { type: 'loss', t: death - 6900, t2: death - 6900, a: 9200, peak: 24500, nick: null, near: 'PlayerX', v: false },
  { type: 'eaten', t: death - 200, t2: death, a: 2000, peak: 0, nick: 'PlayerX', near: null, v: false }
];
let steps = P.summarise(R, ev, death, { nick: 'PlayerX', virus: false, exact: true });
let texts = steps.map(s => P.stepLabel(s) + ': ' + P.stepText(s));
console.log('     ' + texts.join(' | '));
check('3-6 steps', steps.length >= 3 && steps.length <= 6, texts);
check('starts 20 s before with mass and cells', texts[0] === '-20 s: ' + T('mass', ['24,500', cells(4)]), texts[0]);
check('split step with the cell count after it', texts.includes('-12 s: ' + T('split', [cells(8)])), texts);
check('loss with exact attribution (eat events)', texts.includes('-7 s: ' + T('lossTo', ['9,200', 'PlayerX'])), texts);
check('the eat inside the loss is not listed twice', steps.filter(s => s.kind === 'eaten').length === 0, texts);
check('ends with the killer', texts[texts.length - 1] === '\u2620: ' + T('eatenBy', ['PlayerX']), texts);
check('chronological', steps.every((s, i) => !i || s.t! >= steps[i - 1].t!));

// --- no eat events: only "near"
const ev2 = ev.filter(e => e.type !== 'eaten');
steps = P.summarise(R, ev2, death, { nick: 'PlayerX', virus: false, exact: false });
texts = steps.map(s => P.stepText(s));
check('loss without eat data says near', texts.includes(T('lossNear', ['9,200', 'PlayerX'])), texts);
check('death without exact data says near', texts[texts.length - 1] === T('eatenNear', ['PlayerX']), texts);
steps = P.summarise(R, ev2.map(e => Object.assign({}, e, { near: null })), death, null);
texts = steps.map(s => P.stepText(s));
check('nobody known: no name at all', texts.includes(T('loss', ['9,200'])) && texts[texts.length - 1] === T('eatenNone'), texts);

// --- many events
const many: Array<Record<string, unknown>> = [];
for (let i = 0; i < 12; i++) many.push({ type: i % 2 ? 'split' : 'merge', t: death - 19000 + i * 1000, t2: death - 19000 + i * 1000, a: 0, peak: 0, nick: null, near: null, v: false });
many.push({ type: 'loss', t: death - 4000, t2: death - 3800, a: 5000, peak: 20000, nick: null, near: 'Z', v: false });
steps = P.summarise(R, many, death, null);
check('at most 6 steps', steps.length === 6, steps.length);
check('loss kept over merges', steps.some(s => s.kind === 'loss') && steps.filter(s => s.kind === 'merge').length <= 1);

// --- quiet life
R = ring();
for (let t = t0; t <= t0 + 15000; t += 250) P.ringPush(R, t, 500 + (t - t0) / 100, 1, -1, null, 0);
steps = P.summarise(R, [], t0 + 15000, null);
check('quiet short life: 3 steps from spawn', steps.length === 3 && steps[0].s === -15 && steps[1].kind === 'mass', steps.map(s => s.s + ' ' + s.kind));
check('1 cell wording', P.stepText(steps[0]) === T('mass', ['500', T('cell')]), P.stepText(steps[0]));
check('English pack texts reach the steps', P.stepText({ kind: 'split', c: 8 }) === 'split into 8 cells');
ctx.LMi18n!.setLang('el', { save: false });
check('Greek text after a language change', P.stepText({ kind: 'split', c: 8 }) === 'έκανες split σε 8 κύτταρα' &&
  P.stepText({ kind: 'split', c: 8 }) === T('split', [cells(8, 'el')], 'el'));
ctx.LMi18n!.setLang('en', { save: false });
check('back to English', P.stepText({ kind: 'split', c: 8 }) === T('split', [cells(8)]));
check('unnamed and virus wording', P.stepText({ kind: 'death', nick: '', exact: true }) === T('eatenBy', [T('unnamed')]) &&
  P.stepText({ kind: 'loss', a: 100, virus: true, exact: true }) === T('lossTo', ['100', T('virusCell')]));
check('long nicks are cut', P.stepText({ kind: 'death', nick: 'x'.repeat(80), exact: true }) === T('eatenBy', ['x'.repeat(40)]));

// --- live: options on, sampling, eat hooks, loss detection, recap
ctx.legendmod5.gameOverStats = true;
D.sync();
check('on: spawn/death listeners and flag', (listeners.spawn || []).length === 1 && (listeners.death || []).length === 1 && drOn() === true);
const lm = ctx.legendmod;
const own = (x: number, size: number): OwnRecCell => ({ x, y: 0, size, isPlayerCell: true });
lm.play = true;
lm.playerCells = [own(0, 1500)];
lm.playerMass = 22500;
const enemy = { x: 2500, y: 0, size: 2000, targetNick: 'Eater' };
const far = { x: 90000, y: 0, size: 3000, targetNick: 'FarAway' };
const tiny = { x: 1600, y: 0, size: 100, targetNick: 'Tiny' };
lm.cells = [lm.playerCells[0], enemy, far, tiny, { x: 100, y: 0, size: 200, isVirus: true }];
listeners.spawn[0]({ time: now });
for (let i = 0; i < 20; i++) { now += 250; D._test.tick(); }
lm.playerCells = [own(0, 1060), own(300, 1060)]; now += 250; D._test.tick();
now += 100; D.eat(lm.playerCells[0], { isVirus: true, size: 140 }, true, false, 140);
lm.playerCells = [1, 2, 3, 4, 5, 6].map(i => own(i * 100, 600)); now += 150; D._test.tick();
for (let i = 0; i < 8; i++) { now += 250; D._test.tick(); }
D.eat(lm.playerCells[0], { size: 300, targetNick: 'Snack' }, true, false, 300);
for (let i = 0; i < 3; i++) { now += 80; D.eat(enemy, lm.playerCells[5 - i], false, true, 600); }
lm.playerCells = lm.playerCells.slice(0, 3); lm.playerMass = 10800; now += 10; D._test.tick();
for (let i = 0; i < 6; i++) { now += 250; D._test.tick(); }
D.eat(lm.playerCells[0], lm.playerCells[2], true, true, 600);
lm.playerCells = lm.playerCells.slice(0, 2); now += 250; D._test.tick();
for (let i = 0; i < 8; i++) { now += 250; D._test.tick(); }
now += 100; D.eat(enemy, lm.playerCells[0], false, true, 600); D.eat(enemy, lm.playerCells[1], false, true, 600);
lm.playerCells = []; lm.play = false;
listeners.death[0]({ time: now });
const rc = D.last();
texts = rc ? rc.steps.map(s => P.stepLabel(s) + ': ' + P.stepText(s)) : [];
console.log('     ' + texts.join(' | '));
check('live recap built on death', !!(rc && rc.steps.length >= 3 && rc.steps.length <= 6), texts);
check('live: virus step', texts.some(t => t.endsWith(': ' + T('virus', [cells(6)]))), texts);
check('live: split step', texts.some(t => t.endsWith(': ' + T('split', [cells(2)]))), texts);
check('live: loss attributed exactly to Eater', texts.some(t => t.endsWith(': ' + T('lossTo', ['11,700', 'Eater']))), texts);
check('live: killer from the eat events', texts[texts.length - 1].endsWith(': ' + T('eatenBy', ['Eater'])), texts);
check('live: sparkline samples', !!(rc && rc.spark.length > 20));
check('live: no replay links when not recording', !!(rc && rc.slot === null));
check('big mass loss, eats and a death: no feed line on the page', feedGone(), body.children.length);

// --- "near" nick
listeners.spawn[0]({ time: now });
lm.play = true; lm.playerCells = [own(0, 1500)]; lm.playerMass = 22500; lm.cells = [lm.playerCells[0], far, tiny];
for (let i = 0; i < 12; i++) { now += 250; D._test.tick(); }
lm.playerCells = []; lm.play = false; listeners.death[0]({ time: now });
const lastStep = D.last()!.steps[D.last()!.steps.length - 1];
check('far and small cells are not "near"', lastStep.nick == null, lastStep);

// --- multibox main player mass
{
  listeners.spawn[0]({ time: now });
  lm.play = true; lm.playerCells = [own(0, 1500)]; lm.playerMass = 22500; lm.cells = [lm.playerCells[0]];
  lm.multiboxPlayerEnabled = 1; lm.playerCellsMulti = [own(900, 100)]; lm.playerMassMulti = 100;
  for (let i = 0; i < 12; i++) { now += 250; D._test.tick(); }
  lm.playerCells = []; lm.play = false; listeners.death[0]({ time: now });
  const sp = D.last()!.spark;
  check('multibox: the recap samples the main player\'s mass, not the unit list', sp.length > 5 && sp.every((m) => m === 22500), sp.join(','));
  delete lm.multiboxPlayerEnabled; delete lm.playerCellsMulti; delete lm.playerMassMulti;
}

// --- practice / replay
{
  const liveRecap = D.last();
  lm.play = true; lm.playerCells = [own(0, 1500)]; lm.playerMass = 22500; lm.cells = [lm.playerCells[0], enemy];
  const before = intervals;
  listeners.spawn[0]({ time: now, context: 'practice' });
  for (let i = 0; i < 12; i++) { now += 250; D._test.tick(); }
  lm.playerCells = []; lm.play = false; listeners.death[0]({ time: now, context: 'practice' });
  check('practice life: no recap built, the last live one stays', D.last() === liveRecap);
  check('practice life: no sampling timer started', intervals === before);
  listeners.spawn[0]({ time: now, context: 'replay' });
  lm.play = true; lm.playerCells = [own(0, 1500)];
  for (let i = 0; i < 12; i++) { now += 250; D._test.tick(); }
  lm.playerCells = []; lm.play = false; listeners.death[0]({ time: now, context: 'replay' });
  check('replay life: no recap built', D.last() === liveRecap);
}

// --- server change
{
  const had = !!D.last();
  lm.play = true; lm.playerCells = [own(0, 1500)]; lm.playerMass = 22500; lm.cells = [lm.playerCells[0], enemy];
  for (let i = 0; i < 8; i++) { now += 250; D._test.tick(); }
  D.eat({ size: 2500, targetNick: 'OldSrv' }, lm.playerCells[0], false, true, 1500);
  const k0 = D.killer();
  (listeners.serverChange || []).forEach(f => f({ host: 'b.example' }));
  const k1 = D.killer();
  check('server change: the recap, the samples and the eats of the previous server are gone', had && !!k0 && k0.nick === 'OldSrv' && D.last() === null && !(k1 && k1.nick === 'OldSrv'), { had, k0, k1 });
  lm.playerCells = []; lm.play = false;
}

// --- off again
ctx.legendmod5.gameOverStats = false; D.sync();
check('off again: listeners removed, flag off', !(listeners.spawn || []).length && !(listeners.death || []).length && drOn() === false);

/* old saved killFeed / massLossAlert */
{
  ctx.legendmod5.killFeed = true; ctx.legendmod5.massLossAlert = true; ctx.legendmod5.massLossPct = 10; D.sync(); D._test.reset();
  const before = intervals;
  lm.play = true; lm.playerCells = [own(0, 1500)]; lm.playerMass = 22500; lm.cells = [lm.playerCells[0]];
  D.eat(lm.playerCells[0], { size: 300, targetNick: 'Chain' }, true, false, 300);
  D.eat({ size: 2500, targetNick: 'Hunter' }, lm.playerCells[0], false, true, 1500);
  check('old killFeed and massLossAlert values: nothing listens, no timer, nothing on the page',
    !(listeners.spawn || []).length && !(listeners.death || []).length && drOn() === false && intervals === before && feedGone());
  lm.playerCells = []; lm.play = false;
  delete ctx.legendmod5.killFeed; delete ctx.legendmod5.massLossAlert; delete ctx.legendmod5.massLossPct; D.sync();
}
check('no alert line code left (no feed hook for tests)', typeof D._test.feed === 'undefined');

/* who ate me */
{
  ctx.legendmod5.gameOverStats = true; D.sync(); D._test.reset();
  const hunter = { x: 2500, y: 0, size: 2500, targetNick: 'Hunter' };
  lm.play = true; lm.playerCells = [own(0, 1500)]; lm.playerMass = 22500; lm.cells = [lm.playerCells[0]];
  listeners.spawn[0]({ time: now });
  now += 250; D._test.tick();
  D.eat(hunter, own(0, 600), false, true, 600);
  now += 500; lm.playerCells = [own(0, 1000), own(300, 1000)]; D._test.tick();
  now += 1000; D.eat(hunter, own(0, 600), false, true, 600);
  now += 1100; D.eat(hunter, lm.playerCells[0], false, true, 1000); D.eat(hunter, lm.playerCells[1], false, true, 1000);
  lm.playerCells = []; lm.play = false; listeners.death[0]({ time: now });
  const k = D.killer(), ds = D.last() && D.last()!.steps[D.last()!.steps.length - 1];
  check('killer: names the player whose eats went on across my split (recap death step too)', !!(k && k.nick === 'Hunter' && ds && ds.kind === 'death' && ds.nick === 'Hunter'), [k, ds]);
  check('no kill feed line after the death', feedGone());
  D._test.reset(); ctx._lmReplayQuiet = true;
  D.eat({ size: 2500, targetNick: 'Rebuilt' }, own(0, 600), false, true, 600);
  ctx._lmReplayQuiet = false;
  check('replay rebuild: an eat is not counted (no killer from it)', !(D.killer() && D.killer()!.nick === 'Rebuilt'), D.killer());
  ctx.legendmod5.gameOverStats = false; D.sync();
}

/* match history records every life */
{
  const core = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
  check('killer: always kept, no switch rule left (lmKillerWanted gone)', core.indexOf('lmKillerWanted') < 0 && !/\(defaultmapsettings\.showKiller \|\| defaultmapsettings\.matchHistory\)/.test(core) &&
    core.indexOf('if (u.lmKiller && !(Date.now() - (this._lmKillerMultiAt || 0) < 3000))') >= 0);
}

/* one killer on the Game Over card */
{
  const core = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
  const a = core.indexOf('\nfunction lmKillerShown(');
  check('lmKillerShown in the core', a >= 0);
  if (a >= 0) {
    vm.runInContext(core.slice(a, core.indexOf('\n}\n', a) + 3), ctx);
    const S = () => ctx.lmKillerShown!(now);
    const life = (eats: Array<[number, { x: number; y: number; size: number; targetNick: string }, number, number]>) => {
      D._test.reset(); lm._lmKiller = null;
      lm.play = true; lm.playerCells = [own(0, 1500)]; lm.playerMass = 22500; lm.cells = [lm.playerCells[0]];
      listeners.spawn[0]({ time: now });
      for (let i = 0; i < 8; i++) { now += 250; D._test.tick(); }
      eats.forEach(([dt, eater, size, eaterMass]) => {
        now += dt;
        lm._lmKiller = { nick: eater.targetNick, mass: eaterMass, virus: false, at: now };
        D.eat(eater, own(0, size), false, true, size);
      });
      lm.playerCells = []; lm.play = false; listeners.death[0]({ time: now });
    };
    const bigA = { x: 0, y: 0, size: 1100, targetNick: 'BigA' }, tinyB = { x: 0, y: 0, size: 300, targetNick: 'TinyB' };
    ctx.legendmod5.gameOverStats = true; D.sync();
    life([[500, bigA, Math.sqrt(200000), 12100], [1500, tinyB, Math.sqrt(5000), 900]]);
    const rc2 = D.last(), dstep = rc2 && rc2.steps[rc2.steps.length - 1], k1 = S();
    check('one killer: the core\'s last eater is TinyB (the old card row)', killerObj()!.nick === 'TinyB');
    check('one killer: the recap death step names BigA', !!(dstep && dstep.kind === 'death' && dstep.nick === 'BigA'), dstep);
    check('one killer: the card row / match history name BigA too, without TinyB\'s mass', !!(k1 && k1.nick === 'BigA' && !k1.virus && k1.mass === null), k1);
    life([[500, bigA, Math.sqrt(200000), 12100]]);
    const k2 = S();
    check('one killer: same player in both rules keeps the eater\'s mass', !!(k2 && k2.nick === 'BigA' && k2.mass === 12100), k2);
    life([[500, bigA, Math.sqrt(200000), 12100], [1500, tinyB, Math.sqrt(5000), 900]]);
    lm._lmKiller = { nick: 'Srv', mass: 4321, virus: false, server: true, at: now, cellId: 7 };
    const k3 = S();
    check('one killer: the server report wins with its mass', !!(k3 && k3.nick === 'Srv' && k3.mass === 4321), k3);
    ctx.legendmod5.gameOverStats = false; D.sync();
    lm._lmKiller = { nick: 'TinyB', mass: 900, virus: false, at: now };
    const k4 = S();
    check('one killer: with the recap off the core\'s killer stays', !!(k4 && k4.nick === 'TinyB' && k4.mass === 900), k4);
    lm._lmKiller = { nick: 'Old', mass: 1, virus: false, at: now - 16000 };
    check('one killer: an old killer (over 15 s) is not shown', S() === null);
    lm._lmKiller = null;
  }
  const b0 = core.indexOf('if (window._lmDROn && eaterID) {');
  check('recap feed block in the core', b0 >= 0);
  if (b0 >= 0) {
    /* the block ends at the first line that closes it at its own indentation */
    const ind = core.slice(core.lastIndexOf('\n', b0) + 1, b0);
    const b1 = core.indexOf('\n' + ind + '}\n', b0) + ind.length + 2;
    const fed: string[] = [];
    const g: { window: unknown; legendmod: { indexedCells: Record<number, { isPlayerCellMulti: boolean }> }; lmUnitCellId: (id: number, n: number) => number; lmMbOwnUnitCell: (c: unknown, raw: number) => boolean } = {
      window: null, legendmod: { indexedCells: { 50001: { isPlayerCellMulti: true } } }, lmUnitCellId: (id, n) => id + n * 50000, lmMbOwnUnitCell: (_c, raw) => raw === 70 || raw === 71
    };
    g.window = { _lmDROn: true, spects: [{ player: true, number: 1 }], LMDeathRecap: { eat: (e: { targetNick?: string }, v: { isVirus?: boolean; targetNick?: string }, mine: boolean) => fed.push(mine ? (v.isVirus ? 'virus' : v.targetNick!) : e.targetNick!) } };
    vm.createContext(g);
    const run = vm.runInContext('(function (eaterID, eaterRawID, victimID, victimRawID, _victimWasPlayer, _victimStartSize) {' + core.slice(b0, b1) + '})', g) as (
      eater: Record<string, unknown>, er: number, v: Record<string, unknown>, vr: number, vp: boolean, vs: number
    ) => void;
    const self = { _playerCellIDSet: new Set([9]) };
    run.call(self, { targetNick: 'Twin', size: 500 }, 1, { size: 200 }, 5, true, 200);
    run.call(self, { targetNick: 'TwinCopy', size: 500, isPlayerCellMulti: true }, 2, { size: 200 }, 5, true, 200);
    run.call(self, { targetNick: 'Enemy', size: 500 }, 3, { size: 200 }, 5, true, 200);
    run.call(self, { targetNick: 'Me', size: 500 }, 9, { targetNick: 'Prey', size: 200 }, 6, false, 200);
    check('recap feed: my multibox unit eating me is skipped, an enemy and my own eats are fed', JSON.stringify(fed) === '["Enemy","Prey"]', fed);
    fed.length = 0;
    run.call(self, { targetNick: 'Me', size: 500 }, 9, { targetNick: 'MyUnit', size: 200 }, 70, false, 200);
    run.call(self, { targetNick: 'Me', size: 500 }, 9, { targetNick: 'MyUnit', size: 200 }, 71, false, 200);
    run.call(self, { targetNick: 'Me', size: 500 }, 9, { targetNick: 'Foe', size: 200 }, 72, false, 200);
    run.call(self, { targetNick: 'Me', size: 500 }, 9, { targetNick: 'Foe', size: 150 }, 73, false, 150);
    run.call(self, { targetNick: 'Me', size: 500 }, 9, { isVirus: true, size: 100 }, 70, false, 100);
    run.call(self, { targetNick: 'Me', size: 500 }, 9, { targetNick: 'Me', size: 100 }, 70, true, 100);
    check('recap feed: feeding my own multibox unit is no "ate"; each opponent piece, a virus and a merge are fed',
        JSON.stringify(fed) === '["Foe","Foe","virus","Me"]', fed);
  }
}

/* multibox */
{
  ctx.legendmod5.gameOverStats = true; D.sync(); D._test.reset();
  check('multibox: listens to playerDied / playerSpawned / multiboxSwap', ['playerDied', 'playerSpawned', 'multiboxSwap'].every(n => (listeners[n] || []).length === 1));
  const ucell = (x: number, size: number): OwnRecCell => ({ x, y: 0, size, isPlayerCellMulti: true });
  const unit = { number: 7, player: true, active: true, slotId: 3, slotEpoch: 2, _lmLife: 1, playerMass: 5000, _cells: [ucell(10000, 700)], getOwnPlayerCells() { return this._cells; } };
  ctx.getActiveSpect = (n) => (n === 7 ? unit : null);
  const near = { x: 11500, y: 0, size: 1400, targetNick: 'NearUnit' };
  lm.play = true; lm.playerCells = [own(0, 1500)]; lm.playerMass = 22500; lm._lmLife = 4;
  lm.cells = [lm.playerCells[0], unit._cells[0], near];
  listeners.spawn[0]({ time: now });
  for (let i = 0; i < 4; i++) { now += 250; D._test.tick(); }
  ctx.multiboxPlayerEnabled = 7;
  const realAlive = ctx.lmMbAlive!, asked: unknown[] = [];
  ctx.lmMbAlive = p => { asked.push(p); return realAlive(p); };
  for (let i = 0; i < 8; i++) { now += 250; D._test.tick(); }
  ctx.lmMbAlive = realAlive;
  check('multibox: who is alive is the shared rule (lmMbAlive of mb-players.js), no local copy',
    asked.indexOf(unit) !== -1 && !/function alive\(/.test(src), asked.length);
  D.eat({ x: 0, y: 0, size: 2000, targetNick: 'MainEater' }, lm.playerCells[0], false, true, 600);
  unit.active = false; unit._cells = [];
  listeners.playerDied[0]({ slot: 3, slotEpoch: 2, life: 1, role: 'unit', active: true, scope: 'unit', context: 'live' });
  const ur = D.lastOf(3), first = ur && ur.steps[0], dstep = ur && ur.steps[ur.steps.length - 1];
  check('the controlled unit dies: its recap (player 3) from its own mass, the threat near its cells, no eat of the main connection',
    !!(ur && ur.player === 3 && first && first.kind === 'mass' && first.m === 5000 && first.c === 1 && dstep && dstep.kind === 'death' && dstep.nick === 'NearUnit' && !ur.steps.some(s => s.nick === 'MainEater')), JSON.stringify(ur && ur.steps));
  check('    ... the recap of the main player is not replaced', D.last() === null && D.lastOf(1) === null);
  check('    ... no exact killer for that life (the server report and the eats are the main player ones)', !(D.killer() && D.killer()!.exact), D.killer());
  ctx.multiboxPlayerEnabled = null;
  for (let i = 0; i < 8; i++) { now += 250; D._test.tick(); }
  lm.playerCells = []; lm.play = false; listeners.death[0]({ time: now, scope: 'all' });
  const mr = D.last();
  check('back on the main player: its recap from its own mass only (no sample of the unit)', !!(mr && mr.player === 1 && mr.steps[0].m === 22500 && mr.spark.every(m => m === 22500)), JSON.stringify(mr && mr.spark));
  D._test.reset();
  unit.active = true; unit._lmLife = 2; unit._cells = [ucell(10000, 700)];
  lm.play = true; lm.playerCells = [own(0, 1500)]; lm._lmLife = 5;
  listeners.spawn[0]({ time: now });
  ctx.multiboxPlayerEnabled = 7;
  for (let i = 0; i < 6; i++) { now += 250; D._test.tick(); }
  lm.playerCells = []; lm.play = false; listeners.death[0]({ time: now, scope: 'unit' });
  for (let i = 0; i < 2; i++) { now += 250; D._test.tick(); }
  const modal = new El();
  D.card(modal, {});
  check('main player dies while you steer a living unit: no recap of it, its Game Over card shows nothing of the unit life', D.last() === null && modal.children.length === 0, modal.children.length);
  lm.play = true; lm.playerCells = [own(0, 1500)]; lm._lmLife = 6;
  listeners.spawn[0]({ time: now });
  const b = D._test.build();
  check('    ... a background spawn of the main player does not reset the unit life followed', !!(b && b.player === 3 && b.steps[0].m === 5000), JSON.stringify(b && b.steps));
  ctx.multiboxPlayerEnabled = null; delete ctx.getActiveSpect;
  ctx.legendmod5.gameOverStats = false; D.sync();
  check('off: the multibox listeners are removed', ['playerDied', 'playerSpawned', 'multiboxSwap'].every(n => !(listeners[n] || []).length));
}

console.log(fail ? fail + ' failed' : 'all death recap checks passed');
process.exit(fail ? 1 : 0);
