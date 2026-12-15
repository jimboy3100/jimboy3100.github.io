/**
 * Legend Legacy career store (#259 LL-01, LL-02, LL-03): the one owner of the account-based career records.
 *
 * Its own process (career-service.ts) and its own SQLite file (career.db): not the player relay, not the
 * Player Monitor, not the Daily Challenges award record of lm-settings. A slow, full or stopped career
 * service never touches gameplay, the relays or the official league views. The database is passed in
 * (better-sqlite3 on the host, node:sqlite in the test); only prepare/run/get/all/exec are used.
 *
 * Identity (LL-01, LL-08): the service never sees a login token or a game credential. The existing account
 * boundary in front of it (the lm-settings login check, through the host's proxy) verifies the request and
 * passes two headers: x-lm-career-gate (the proxy's key, LM_CAREER_GATE_KEY) and x-lm-career-account (the
 * verified account, e.g. google:<sub>). A request without the right gate key is refused; the account is
 * stored only as a salted hash (LM_CAREER_SALT). A nickname, a claimed UID or a client flag is never an
 * identity. Public rows carry a random opaque id (never a provider id or a monitor identifier).
 *
 * Namespaces: agario and el (Expanding Land) are separate records; the Daily Challenges awards belong to
 * agario only (their ledger scope is agario:<UID>; the first scope a sync names is bound to the account and
 * another one is refused with 409, as the lm-settings award record does).
 *
 * Records (all derived from accepted unique records, never from a submitted total):
 *   lives: compact completed-life summaries [id, t, ms, peak, mode, kind] (kind manual | multibox | assisted;
 *     Practice and Replay are never sent). Recent history only: the newest LIVES_KEPT per account and
 *     namespace; older ones are pruned and a life older than the pruned boundary or LIFE_MAX_AGE_MS is
 *     refused (it was counted already or is a backfill), so the aggregates never count a life twice.
 *   awards: committed Daily Challenges awards [year, 'MM-DD', slot, revision, at] (id scope|year|date|slot,
 *     as the ledger). Trophies are the slot's weight (trophy-core totals: slot n = n trophies, 15 a day); a
 *     submitted trophy count is not read. One permanent day row per account and UTC date (a 5-bit mask): a
 *     slot already in it adds nothing, so a replayed, repeated or archived award never counts twice, and the
 *     collections stay whole when the detailed award rows are pruned (AWARDS_KEPT).
 *   aggregates: month (m2026-12), year (y2026) and all-time rows, updated in the same transaction as the
 *     record that changes them (atomic): lives, time alive, highest mass and longest life per namespace, mode
 *     and kind; trophies, trials and complete days (all five trials) for the awards.
 *   batches: a batch id answers its first answer again for BATCH_KEEP_MS (a retried batch adds nothing).
 * Rankings (LL-03): opt-in only (a profile is private until its owner publishes it), cached for CACHE_MS,
 * bounded pages, competition ranks (equal values share a rank; order value, then who reached it first,
 * then the opaque id). Every value is client-reported (label 'reported', verified false): nothing here is
 * independent evidence of skill or of a challenge completion (LL-08).
 * Retention: batch ids 7 days; recent lives LIVES_KEPT (a strict count: lives tied at the cut are pruned by
 * their order too, and the boundary refuses every life at or before the newest pruned one); detailed awards
 * AWARDS_KEPT; day rows and aggregates permanent until the owner deletes them (POST /career/v1/delete); export
 * GET /career/v1/export.
 * Deletion fence (#259 LL-R03): a delete leaves only a tombstone (career_deleted: the account hash and the time).
 * While it is active every sync and profile write of that account is answered 410 (deleted), so a stale batch
 * or another device that had sent before never recreates the career; only a sync with enrol: true (the player
 * turned "Show me in the Legend ranking" on again) ends it, and a life or award from before the delete is
 * still refused as old after that (no silent re-import of the deleted history).
 * Details (2026-12-15, the Legend tab's player window): GET /career/v1/details?id=<opaque id> (or self=1)
 * answers everything the store keeps of one player: first seen (the first accepted batch) and last active,
 * the namespaces, the Daily Challenges periods, streaks and the 31-slot collection of every month with awards
 * (DETAIL_MONTHS newest), the records of every namespace, mode, kind and period, the titles and the archived
 * places; a category the owner hides is null for others, a value never recorded is null (never 0).
 *
 * Passport (LL-04): a published profile (public) is a passport other players can open by its opaque id and
 * find by nickname (published profiles only); its owner hides whole categories (HIDE_BITS: challenges,
 * records, titles, history) and chooses separately whether it is ranked (ranked) and whether mutual friends
 * may compare with it while it is not published (friends). A hidden or missing value is null (unavailable),
 * never 0. A passport carries only the nickname, the opaque id and career values: never an account, a provider
 * id, an address, a room, a session or monitor data. A passport that may not be seen answers 404, as one that
 * does not exist. Compare gives the asker's own values (with which of them are shared) next to the other's,
 * for the same namespace, mode and period.
 * Friends (LL-06): a friendship is mutual (both added each other's opaque id) and needs both owners' friends
 * consent; remove or block ends it for the future (block also drops their request and refuses a new one,
 * answered as pending so a block is never told). No notifications and nothing is polled: the list is read
 * when its owner opens it. Clans are not part of the career store (no explicit membership exists).
 * Championships (LL-05): archive() (hourly, from career-service.js, never in a request) archives every ended
 * month and year once, ARCHIVE_GRACE_MS after its UTC end: the ranked published profiles of each category
 * (CHAMPIONSHIP_CATEGORIES), competition ranks with the rankings' deterministic order, every entrant's place
 * (LL-R25; the public season pages show the first RESULTS_KEPT) and the earned cosmetic titles of TITLE_RULES (Daily Challenges trophies only). Season ids are the period
 * keys (m2026-12, y2026); a season and category is archived in one transaction and never again, so a title is
 * never given twice. Titles are cosmetic: no coins, DNA, potions, XP or wallet; nothing is bought.
 * Premium (LL-07): opts.premiumOf, a verified entitlement check of the host, only tells /me whether the
 * presentation extras may show; no sync, ranking, archive or title reads it. None exists today (the Legend Mod
 * licence is a local flag, not a verified entitlement), so it is unset and premium.verified is false.
 */

'use strict';

import crypto = require('crypto');
import type { SqlDb } from './moderation';

// Edit this career.ts; career.js is generated by node developers/tools/build-node-typescript.js --write.

export const SCHEMA_VERSION = 1;
export const MAX_BODY_BYTES = 16384;
export const LIVES_PER_BATCH = 50;
export const AWARDS_PER_BATCH = 60;
export const LIVES_KEPT = 500;
export const AWARDS_KEPT = 2000;
const DAY = 24 * 3600 * 1000;
export const LIFE_MAX_AGE_MS = 30 * DAY;
const FUTURE_SLACK_MS = 5 * 60 * 1000;
const BATCH_KEEP_MS = 7 * DAY;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const SYNCS_PER_ACCOUNT = 30;               // a client sends at most one batch every few seconds after a life
const READS_PER_ADDRESS = 240;
const WRITES_PER_MINUTE = 600;              // all accounts together, then 503 (backpressure)
const RATE_MAP_MAX = 50000;
export const PAGE_MAX = 50;
export const OFFSET_MAX = 950;              // the first 1000 places; the own rank is answered beyond them
const CACHE_MS = 60 * 1000;
const CACHE_MAX = 200;
const NICK_MAX = 24;
/* #259 LL-R14: the streaks read every day row an award can have: an award date is a real date from 2000-01-01 to
 * today (validateBatch), so this many rows are all of them and a best streak is never cut (bounded by the calendar) */
function streakDaysMax(t0: number): number { return Math.max(1, Math.floor((t0 - Date.UTC(2000, 0, 1)) / DAY) + 2); }
const MAX_LIFE_MS = 6 * 3600 * 1000;
const MAX_PEAK = 1000000;

export const NAMESPACES = Object.freeze(['agario', 'el']);
export const MODES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  agario: Object.freeze(['ffa', 'teams', 'exp', 'party', 'br']),
  el: Object.freeze(['el'])
});
export const KINDS = Object.freeze(['manual', 'multibox', 'assisted']);
/* the ranked metrics: Daily Challenges trophy points and complete days (agario), highest mass and longest
 * life of manual lives per mode */
export const METRICS = Object.freeze(['trophies', 'days', 'peak', 'life']);
export const PERIODS = Object.freeze(['month', 'year', 'all']);
/* the version of the database layout (career_meta 'schema'); the batch format stays SCHEMA_VERSION */
export const STORE_VERSION = 4;
/* the newest months with Daily Challenges awards whose collections the details answer */
export const DETAIL_MONTHS = 60;
const RESULTS_SHOWN = 48;
/* LL-04: the passport categories an owner can hide (bits of career_profiles.hide) */
export const HIDE_BITS: Readonly<Record<string, number>> = Object.freeze({ challenges: 1, records: 2, titles: 4, history: 8 });
const HISTORY_MONTHS = 12;
const SEARCH_MAX = 20;
/* LL-06 */
export const FRIENDS_MAX = 100;
const FRIEND_LIST_MAX = 100;
/* LL-05: the championship categories archived per season, and the cosmetic titles (Decided, reversible: change
 * these rules; seasons already archived keep their titles) */
export const CHAMPIONSHIP_CATEGORIES = Object.freeze(['trophies', 'days']);
export const RESULTS_KEPT = 100;
export const ARCHIVE_GRACE_MS = DAY;
const ARCHIVE_PER_RUN = 24;
export interface TitleRule { title: string; maxRank: number; min: number }
export const TITLE_RULES: Readonly<{ month: readonly TitleRule[]; year: readonly TitleRule[] }> = Object.freeze({
  /* of a month's Daily Challenges trophies (at most 465 in a 31-day month) */
  month: Object.freeze([{ title: 'golden', maxRank: 1, min: 150 }, { title: 'silver', maxRank: 3, min: 100 }, { title: 'bronze', maxRank: 10, min: 50 }]),
  /* of a year's */
  year: Object.freeze([{ title: 'hall', maxRank: 1, min: 1500 }, { title: 'grandmaster', maxRank: 10, min: 1000 }])
});
/** the title a final place earns in a season of the trophies championship ('' none): the first rule it meets */
export function titleFor(season: string, category: string, rank: number, value: number): string {
  if (category !== 'trophies') return '';
  const rules = season.charAt(0) === 'm' ? TITLE_RULES.month : season.charAt(0) === 'y' ? TITLE_RULES.year : [];
  for (const r of rules) if (rank <= r.maxRank && value >= r.min) return r.title;
  return '';
}
/** the UTC time a season (m2026-12, y2026) ends; NaN for another key */
export function seasonEnd(season: string): number {
  let m = /^m(\d{4})-(0[1-9]|1[0-2])$/.exec(season);
  if (m) return Date.UTC(Number(m[1]), Number(m[2]), 1);
  m = /^y(\d{4})$/.exec(season);
  return m ? Date.UTC(Number(m[1]) + 1, 0, 1) : NaN;
}
/** competition ranks of values already in the order to show (value descending): equal values share a rank */
export function competitionRanks(values: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < values.length; i++) out.push(i > 0 && values[i] === values[i - 1] ? out[i - 1] as number : i + 1);
  return out;
}

export interface CareerRequest {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: Record<string, string | string[] | undefined>;
  body: string;
  ip: string;
}
export interface CareerResponse { status: number; body: unknown }
export interface CareerOptions {
  /** the proxy's key (LM_CAREER_GATE_KEY); unset: every request is 503 */
  gateKey: string;
  /** the salt of the account hashes (LM_CAREER_SALT); unset: every request is 503 */
  salt: string;
  now?: () => number;
  log?: (line: string) => void;
  /** the detailed awards kept per account (default AWARDS_KEPT; the tests use a small one) */
  awardsKept?: number;
  /** LL-07: the host's verified Premium entitlement of a verified account (unset: none exists, never verified);
   *  read by /me only, never by a ranking, an archive or a sync */
  premiumOf?: (account: string) => boolean;
}

export type LifeTuple = [string, number, number, number, string, string];
export type AwardTuple = [number, string, number, number, number];
export interface CleanLife { id: string; t: number; ms: number; peak: number; mode: string; kind: string }
export interface CleanAward { year: number; date: string; slot: number; revision: number; at: number }
export interface CleanBatch { batch: string; ns: string; scope: string; lives: CleanLife[]; awards: CleanAward[]; enrol: boolean }

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
const isInt = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;

/* ---------------------------------------------------------------- calendar (UTC) */
export function isLeap(year: number): boolean { return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0; }
/** the days of a month (1-12) of a year: 28-31 */
export function monthLength(year: number, month: number): number {
  return month === 2 ? (isLeap(year) ? 29 : 28) : [4, 6, 9, 11].indexOf(month) >= 0 ? 30 : 31;
}
/** 'MM-DD' is a real date of that year (02-29 only in a leap year) */
export function realDate(year: number, date: string): boolean {
  const m = /^(\d\d)-(\d\d)$/.exec(date);
  if (!m) return false;
  const mo = Number(m[1]), d = Number(m[2]);
  return mo >= 1 && mo <= 12 && d >= 1 && d <= monthLength(year, mo);
}
function utcParts(t: number): { year: number; month: number; day: number; date: string } {
  const d = new Date(t), year = d.getUTCFullYear(), month = d.getUTCMonth() + 1, day = d.getUTCDate();
  return { year, month, day, date: String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0') };
}
/** the day number since 1970-01-01 of year + 'MM-DD' (streaks count calendar days) */
export function dayNumber(year: number, date: string): number {
  return Math.floor(Date.UTC(year, Number(date.slice(0, 2)) - 1, Number(date.slice(3))) / DAY);
}
/** the aggregate rows a record of that UTC month counts in */
export function periodsOf(year: number, month: number): string[] {
  return ['m' + year + '-' + String(month).padStart(2, '0'), 'y' + year, 'all'];
}
/** slot n is worth n trophies (trophy-core totals); a mask of slots 1-5 */
export function maskTrophies(mask: number): number {
  let n = 0;
  for (let s = 1; s <= 5; s++) if (mask & (1 << (s - 1))) n += s;
  return n;
}
export function maskTrials(mask: number): number {
  let n = 0;
  for (let s = 0; s < 5; s++) if (mask & (1 << s)) n++;
  return n;
}
export const FULL_MASK = 31;

/** the 31-slot collection of a month: one slot per day of the month (the monthly categories 01-01 ... 01-31
 *  recur on the same UTC day of every month); a slot past the month's length is not in it */
export function monthCollection(year: number, month: number, masks: ReadonlyMap<string, number>): Array<{ day: number; inMonth: boolean; mask: number; trophies: number; complete: boolean }> {
  const len = monthLength(year, month), mm = String(month).padStart(2, '0'), out = [];
  for (let day = 1; day <= 31; day++) {
    const mask = day <= len ? (masks.get(mm + '-' + String(day).padStart(2, '0')) || 0) : 0;
    out.push({ day, inMonth: day <= len, mask, trophies: maskTrophies(mask), complete: mask === FULL_MASK });
  }
  return out;
}
/** streaks of consecutive UTC calendar days: days numbers (any order, unique); current counts only when its
 *  last day is today or yesterday (today may still be in progress) */
export function streaks(days: readonly number[], today: number): { current: number; best: number } {
  const s = days.slice().sort((a, b) => a - b);
  let best = 0, run = 0, prev = NaN;
  for (const d of s) { run = d === prev + 1 ? run + 1 : 1; prev = d; if (run > best) best = run; }
  const last = s.length ? s[s.length - 1] as number : NaN;
  return { current: last === today || last === today - 1 ? run : 0, best };
}

/* ---------------------------------------------------------------- the batch schema */
/** The strict schema of a sync batch: the clean batch, or the reason it is refused (nothing of it is kept). */
export function validateBatch(body: string, now: number): CleanBatch | string {
  if (body.length > MAX_BODY_BYTES) return 'too large';
  let j: unknown;
  try { j = JSON.parse(body); } catch (e) { return 'not JSON'; }
  if (!isRecord(j)) return 'not an object';
  for (const k of Object.keys(j)) if (['v', 'ns', 'batch', 'scope', 'lives', 'awards', 'enrol'].indexOf(k) < 0) return 'field ' + k.slice(0, 20);
  if (j['v'] !== SCHEMA_VERSION) return 'version';
  if (j['enrol'] !== undefined && j['enrol'] !== true) return 'enrol';
  const ns = j['ns'], batch = j['batch'], scope = j['scope'] === undefined ? '' : j['scope'];
  if (typeof ns !== 'string' || NAMESPACES.indexOf(ns) < 0) return 'ns';
  if (typeof batch !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(batch)) return 'batch';
  if (typeof scope !== 'string' || (scope !== '' && !/^agario:[A-Za-z0-9_-]{1,64}$/.test(scope))) return 'scope';
  const lives = j['lives'] === undefined ? [] : j['lives'], awards = j['awards'] === undefined ? [] : j['awards'];
  if (!Array.isArray(lives) || lives.length > LIVES_PER_BATCH) return 'lives';
  if (!Array.isArray(awards) || awards.length > AWARDS_PER_BATCH) return 'awards';
  if (awards.length && (ns !== 'agario' || scope === '')) return 'awards need the agario scope';
  const cl: CleanLife[] = [], ca: CleanAward[] = [];
  for (const l of lives as unknown[]) {
    if (!Array.isArray(l) || l.length !== 6) return 'life';
    const [id, t, ms, peak, mode, kind] = l as unknown[];
    /* #259 LL-R15: 'L<t>-<slot>-<8 hex>' (the life's own key: two lives ending in the same millisecond on the same
     * slot, on two devices or tabs, are two lives); 'L<t>-<slot>' of the clients before stays valid */
    if (typeof id !== 'string' || !/^L\d{10,14}-\d{1,2}(?:-[0-9a-f]{8})?$/.test(id)) return 'life id';
    if (!isInt(t, 0, now + FUTURE_SLACK_MS)) return 'life time';
    if (!isInt(ms, 0, MAX_LIFE_MS) || !isInt(peak, 0, MAX_PEAK)) return 'life values';
    if (typeof mode !== 'string' || (MODES[ns] || []).indexOf(mode) < 0) return 'life mode';
    if (typeof kind !== 'string' || KINDS.indexOf(kind) < 0) return 'life kind';
    cl.push({ id, t, ms, peak, mode, kind });
  }
  const today = utcParts(now);
  for (const a of awards as unknown[]) {
    if (!Array.isArray(a) || a.length !== 5) return 'award';
    const [year, date, slot, revision, at] = a as unknown[];
    if (!isInt(year, 2000, 9999) || typeof date !== 'string' || !realDate(year, date)) return 'award date';
    /* never a day after today (UTC) */
    if (year > today.year || (year === today.year && date > today.date)) return 'award date';
    if (!isInt(slot, 1, 5) || !isInt(revision, 1, 1000)) return 'award slot';
    if (typeof at !== 'number' || !isFinite(at) || at < 0 || at > now + FUTURE_SLACK_MS) return 'award time';
    ca.push({ year, date, slot, revision, at: Math.floor(at) });
  }
  return { batch, ns, scope, lives: cl, awards: ca, enrol: j['enrol'] === true };
}

/** A nickname as published: trimmed, single spaces, no control or markup characters, at most NICK_MAX. */
export function cleanNick(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.replace(/[\u0000-\u001f\u007f-\u009f<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim();
  return s.length >= 1 && s.length <= NICK_MAX ? s : null;
}

export function ensureSchema(db: SqlDb): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS career_meta (name TEXT PRIMARY KEY, value INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS career_profiles (
      acct TEXT PRIMARY KEY, public_id TEXT NOT NULL UNIQUE, public INTEGER NOT NULL DEFAULT 0,
      nick TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, updated INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS career_coverage (
      acct TEXT NOT NULL, ns TEXT NOT NULL, since INTEGER NOT NULL, pruned_before INTEGER NOT NULL DEFAULT 0,
      scope_hash TEXT NOT NULL DEFAULT '', lives INTEGER NOT NULL DEFAULT 0, awards INTEGER NOT NULL DEFAULT 0,
      updated INTEGER NOT NULL, PRIMARY KEY (acct, ns)
    );
    CREATE TABLE IF NOT EXISTS career_lives (
      acct TEXT NOT NULL, ns TEXT NOT NULL, id TEXT NOT NULL, t INTEGER NOT NULL, ms INTEGER NOT NULL,
      peak INTEGER NOT NULL, mode TEXT NOT NULL, kind TEXT NOT NULL, received INTEGER NOT NULL,
      PRIMARY KEY (acct, ns, id)
    );
    CREATE INDEX IF NOT EXISTS career_lives_t_idx ON career_lives(acct, ns, t);
    CREATE TABLE IF NOT EXISTS career_awards (
      acct TEXT NOT NULL, year INTEGER NOT NULL, date TEXT NOT NULL, slot INTEGER NOT NULL, revision INTEGER NOT NULL,
      at INTEGER NOT NULL, received INTEGER NOT NULL, PRIMARY KEY (acct, year, date, slot)
    );
    CREATE TABLE IF NOT EXISTS career_days (
      acct TEXT NOT NULL, year INTEGER NOT NULL, date TEXT NOT NULL, mask INTEGER NOT NULL, first_at INTEGER NOT NULL,
      complete_at INTEGER, PRIMARY KEY (acct, year, date)
    );
    CREATE TABLE IF NOT EXISTS career_stats (
      acct TEXT NOT NULL, ns TEXT NOT NULL, period TEXT NOT NULL, mode TEXT NOT NULL, kind TEXT NOT NULL,
      lives INTEGER NOT NULL DEFAULT 0, ms_total INTEGER NOT NULL DEFAULT 0, peak INTEGER NOT NULL DEFAULT 0,
      peak_at INTEGER NOT NULL DEFAULT 0, longest INTEGER NOT NULL DEFAULT 0, longest_at INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (acct, ns, period, mode, kind)
    );
    CREATE INDEX IF NOT EXISTS career_stats_peak_idx ON career_stats(ns, period, mode, kind, peak DESC);
    CREATE INDEX IF NOT EXISTS career_stats_life_idx ON career_stats(ns, period, mode, kind, longest DESC);
    CREATE TABLE IF NOT EXISTS career_dc (
      acct TEXT NOT NULL, period TEXT NOT NULL, trophies INTEGER NOT NULL DEFAULT 0, trophies_at INTEGER NOT NULL DEFAULT 0,
      trials INTEGER NOT NULL DEFAULT 0, days INTEGER NOT NULL DEFAULT 0, days_at INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (acct, period)
    );
    CREATE INDEX IF NOT EXISTS career_dc_trophies_idx ON career_dc(period, trophies DESC);
    CREATE INDEX IF NOT EXISTS career_dc_days_idx ON career_dc(period, days DESC);
    CREATE TABLE IF NOT EXISTS career_batches (acct TEXT NOT NULL, batch TEXT NOT NULL, at INTEGER NOT NULL, answer TEXT NOT NULL, PRIMARY KEY (acct, batch));
    CREATE TABLE IF NOT EXISTS career_friends (acct TEXT NOT NULL, other TEXT NOT NULL, state TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (acct, other));
    CREATE INDEX IF NOT EXISTS career_friends_other_idx ON career_friends(other, state);
    CREATE TABLE IF NOT EXISTS career_seasons (season TEXT NOT NULL, category TEXT NOT NULL, archived INTEGER NOT NULL, entrants INTEGER NOT NULL, PRIMARY KEY (season, category));
    CREATE TABLE IF NOT EXISTS career_results (
      season TEXT NOT NULL, category TEXT NOT NULL, acct TEXT NOT NULL, rank INTEGER NOT NULL, value INTEGER NOT NULL,
      reached INTEGER NOT NULL, title TEXT NOT NULL DEFAULT '', PRIMARY KEY (season, category, acct)
    );
    CREATE INDEX IF NOT EXISTS career_results_acct_idx ON career_results(acct);
    CREATE TABLE IF NOT EXISTS career_deleted (acct TEXT PRIMARY KEY, at INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1);
  `);
  /* version 1 -> 2 (LL-04, LL-06): the passport choices of a profile; existing profiles keep being ranked as before */
  const cols = (db.prepare('PRAGMA table_info(career_profiles)').all() as Array<{ name: string }>).map(c => String(c.name));
  if (cols.indexOf('ranked') < 0) db.exec('ALTER TABLE career_profiles ADD COLUMN ranked INTEGER NOT NULL DEFAULT 1');
  if (cols.indexOf('friends') < 0) db.exec('ALTER TABLE career_profiles ADD COLUMN friends INTEGER NOT NULL DEFAULT 0');
  if (cols.indexOf('hide') < 0) db.exec('ALTER TABLE career_profiles ADD COLUMN hide INTEGER NOT NULL DEFAULT 0');
  /* version 3 -> 4 (#259 LL-R35): when the account withdrew from the ranking (0: never, or enrolled again since) */
  if (cols.indexOf('withdrawn') < 0) db.exec('ALTER TABLE career_profiles ADD COLUMN withdrawn INTEGER NOT NULL DEFAULT 0');
  db.prepare("INSERT INTO career_meta(name, value) VALUES ('schema', ?) ON CONFLICT(name) DO UPDATE SET value = MAX(value, excluded.value)").run(STORE_VERSION);
}

function inTransaction<T>(db: SqlDb, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try { const out = fn(); db.exec('COMMIT'); return out; } catch (err) {
    try { db.exec('ROLLBACK'); } catch (e) { /* already rolled back */ }
    throw err;
  }
}
function header(req: CareerRequest, name: string): string {
  const v = req.headers[name];
  return Array.isArray(v) ? String(v[0] || '') : String(v || '');
}
function sameKey(given: string, key: string): boolean {
  const a = crypto.createHash('sha256').update(given).digest(), b = crypto.createHash('sha256').update(key).digest();
  return !!key && crypto.timingSafeEqual(a, b);
}

interface StatRow { lives: number; ms_total: number; peak: number; longest: number }
interface DcRow { trophies: number; trials: number; days: number }
interface RankRow { public_id: string; nick: string; value: number }
interface Profile { acct: string; public_id: string; public: number; nick: string; ranked: number; friends: number; hide: number; withdrawn: number }
const PROFILE_COLS = 'acct, public_id, public, nick, ranked, friends, hide, withdrawn';
/** the category names of a hide mask */
export function hiddenOf(mask: number): string[] {
  return Object.keys(HIDE_BITS).filter(k => (mask & (HIDE_BITS[k] as number)) !== 0);
}
const isPublicId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{12}$/.test(v);

export function createCareer(db: SqlDb, opts: CareerOptions) {
  ensureSchema(db);
  const now = opts.now || Date.now;
  const log = opts.log || (() => { /* quiet */ });
  const awardsKept = opts.awardsKept && opts.awardsKept > 0 ? Math.floor(opts.awardsKept) : AWARDS_KEPT;
  const rateSalt = crypto.randomBytes(16).toString('hex');      // in memory only: an address is never stored
  const perAccount = new Map<string, { start: number; n: number }>();
  const perAddress = new Map<string, { start: number; n: number }>();
  const cache = new Map<string, { at: number; body: Record<string, unknown> }>();
  let minute = { start: 0, n: 0 };

  const limited = (map: Map<string, { start: number; n: number }>, key: string, max: number): boolean => {
    const t = now();
    let e = map.get(key);
    if (!e || t - e.start > RATE_WINDOW_MS) {
      if (map.size >= RATE_MAP_MAX) map.clear();
      e = { start: t, n: 0 };
      map.set(key, e);
    }
    return ++e.n > max;
  };
  const acctOf = (account: string): string => crypto.createHash('sha256').update(opts.salt + '|' + account).digest('hex').slice(0, 40);
  const scopeHash = (scope: string): string => crypto.createHash('sha256').update(opts.salt + '|scope|' + scope).digest('hex').slice(0, 32);

  /* the verified account of a request (the gate's header), or null */
  function accountOf(req: CareerRequest): string | null {
    const a = header(req, 'x-lm-career-account');
    return /^[a-z]{2,16}:[A-Za-z0-9._@-]{1,128}$/.test(a) ? acctOf(a) : null;
  }

  function coverage(acct: string, ns: string): { since: number; pruned_before: number; scope_hash: string; lives: number; awards: number } | undefined {
    return db.prepare('SELECT since, pruned_before, scope_hash, lives, awards FROM career_coverage WHERE acct = ? AND ns = ?').get(acct, ns) as
      { since: number; pruned_before: number; scope_hash: string; lives: number; awards: number } | undefined;
  }

  function addLife(acct: string, ns: string, l: CleanLife, t0: number): 'added' | 'duplicate' {
    const r = db.prepare('INSERT INTO career_lives(acct, ns, id, t, ms, peak, mode, kind, received) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(acct, ns, id) DO NOTHING')
      .run(acct, ns, l.id, l.t, l.ms, l.peak, l.mode, l.kind, t0);
    if (!r.changes) return 'duplicate';
    const p = utcParts(l.t);
    for (const period of periodsOf(p.year, p.month)) {
      db.prepare(`INSERT INTO career_stats(acct, ns, period, mode, kind, lives, ms_total, peak, peak_at, longest, longest_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
        ON CONFLICT(acct, ns, period, mode, kind) DO UPDATE SET lives = lives + 1, ms_total = ms_total + excluded.ms_total,
          peak_at = CASE WHEN excluded.peak > peak THEN excluded.peak_at ELSE peak_at END, peak = MAX(peak, excluded.peak),
          longest_at = CASE WHEN excluded.longest > longest THEN excluded.longest_at ELSE longest_at END, longest = MAX(longest, excluded.longest)`)
        .run(acct, ns, period, l.mode, l.kind, l.ms, l.peak, l.t, l.ms, l.t);
    }
    return 'added';
  }

  function addAward(acct: string, a: CleanAward, t0: number): 'added' | 'duplicate' {
    const bit = 1 << (a.slot - 1);
    const day = db.prepare('SELECT mask FROM career_days WHERE acct = ? AND year = ? AND date = ?').get(acct, a.year, a.date) as { mask: number } | undefined;
    const before = day ? Number(day.mask) : 0;
    if (before & bit) return 'duplicate';
    const after = before | bit, completeNow = after === FULL_MASK;
    if (day) db.prepare('UPDATE career_days SET mask = ?, complete_at = CASE WHEN ? THEN ? ELSE complete_at END WHERE acct = ? AND year = ? AND date = ?').run(after, completeNow ? 1 : 0, t0, acct, a.year, a.date);
    else db.prepare('INSERT INTO career_days(acct, year, date, mask, first_at, complete_at) VALUES (?, ?, ?, ?, ?, ?)').run(acct, a.year, a.date, after, t0, completeNow ? t0 : null);
    /* the detailed award (recent history; the first one of an id is kept, as the ledger's merge) */
    db.prepare('INSERT INTO career_awards(acct, year, date, slot, revision, at, received) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(acct, year, date, slot) DO NOTHING')
      .run(acct, a.year, a.date, a.slot, a.revision, a.at, t0);
    for (const period of periodsOf(a.year, Number(a.date.slice(0, 2)))) {
      db.prepare(`INSERT INTO career_dc(acct, period, trophies, trophies_at, trials, days, days_at) VALUES (?, ?, ?, ?, 1, ?, ?)
        ON CONFLICT(acct, period) DO UPDATE SET trophies = trophies + excluded.trophies, trophies_at = excluded.trophies_at,
          trials = trials + 1, days = days + excluded.days, days_at = CASE WHEN excluded.days > 0 THEN excluded.days_at ELSE days_at END`)
        .run(acct, period, a.slot, t0, completeNow ? 1 : 0, t0);
    }
    return 'added';
  }

  /* recent history bounds: the newest LIVES_KEPT lives (the oldest kept marks the archive boundary) and
   * the newest AWARDS_KEPT detailed awards (the day rows stay) */
  function prune(acct: string, ns: string): void {
    /* LL-R06: a strict count (ties at the cut go by their order too); the boundary is one past the newest pruned
     * life, so no pruned life, nor one tied with it, is ever counted again */
    const gone = db.prepare('SELECT MAX(t) AS t FROM career_lives WHERE acct = ? AND ns = ? AND rowid NOT IN (SELECT rowid FROM career_lives WHERE acct = ? AND ns = ? ORDER BY t DESC, id DESC LIMIT ?)').get(acct, ns, acct, ns, LIVES_KEPT) as { t: number | null } | undefined;
    if (gone && gone.t !== null && gone.t !== undefined) {
      db.prepare('DELETE FROM career_lives WHERE acct = ? AND ns = ? AND rowid NOT IN (SELECT rowid FROM career_lives WHERE acct = ? AND ns = ? ORDER BY t DESC, id DESC LIMIT ?)').run(acct, ns, acct, ns, LIVES_KEPT);
      db.prepare('UPDATE career_coverage SET pruned_before = MAX(pruned_before, ?) WHERE acct = ? AND ns = ?').run(Number(gone.t) + 1, acct, ns);
    }
    if (ns === 'agario') {
      const over = db.prepare('SELECT COUNT(*) AS n FROM career_awards WHERE acct = ?').get(acct) as { n: number };
      if (Number(over.n) > awardsKept) db.prepare('DELETE FROM career_awards WHERE acct = ? AND rowid NOT IN (SELECT rowid FROM career_awards WHERE acct = ? ORDER BY year DESC, date DESC, slot DESC LIMIT ?)').run(acct, acct, awardsKept);
    }
  }

  function sync(acct: string, b: CleanBatch): CareerResponse {
    const t0 = now();
    const old = db.prepare('SELECT answer FROM career_batches WHERE acct = ? AND batch = ?').get(acct, b.batch) as { answer: string } | undefined;
    if (old) { try { return { status: 200, body: Object.assign(JSON.parse(old.answer), { replayed: true }) }; } catch (e) { return { status: 200, body: { ok: true, replayed: true } }; } }
    const res = syncWrite(acct, b, t0);
    /* #259 LL-R24: a ranked player's new records change the rankings of the namespace: its cached pages go now, so a
     * list read after this batch, the own place and the details agree (a player not ranked changes no ranking) */
    const sum = res.body as { lives?: { added?: number }; awards?: { added?: number } };
    if (res.status === 200 && ((sum.lives && sum.lives.added) || (sum.awards && sum.awards.added))) {
      const p = profileOf(acct, false);
      if (p && p.public && p.ranked) for (const k of Array.from(cache.keys())) if (k.split('|')[0] === b.ns) cache.delete(k);
    }
    return res;
  }

  function syncWrite(acct: string, b: CleanBatch, t0: number): CareerResponse {
    return inTransaction(db, () => {
      /* LL-R03: a deleted career stays deleted until its owner enrols again; what was before the delete stays out */
      const tomb = db.prepare('SELECT at, active FROM career_deleted WHERE acct = ?').get(acct) as { at: number; active: number } | undefined;
      if (tomb && Number(tomb.active) && !b.enrol) return { status: 410, body: { error: 'deleted', deleted: true } };
      const fence = tomb ? Number(tomb.at) : 0;
      /* #259 LL-R35: the account withdrew from the ranking (on any device): nothing more is taken until it enrols
       * again, and that enrolment ends the withdrawal (the devices then publish again) */
      const prof = profileOf(acct, false);
      if (prof && Number(prof.withdrawn) && !b.enrol) return { status: 409, body: { error: 'withdrawn', withdrawn: true } };
      let cov = coverage(acct, b.ns);
      /* #259 LL-R38: the batch is checked before an enrolment ends a deletion or a withdrawal (the answer commits what
       * was written before it: a refused enrolment ended both) */
      const h = b.scope ? scopeHash(b.scope) : '';
      if (b.scope && cov && cov.scope_hash && cov.scope_hash !== h) return { status: 409, body: { error: 'another game account is bound to this career' } };
      if (tomb && Number(tomb.active)) db.prepare('UPDATE career_deleted SET active = 0 WHERE acct = ?').run(acct);
      if (prof && Number(prof.withdrawn)) db.prepare('UPDATE career_profiles SET withdrawn = 0 WHERE acct = ?').run(acct);
      if (b.scope) {
        if (!cov) db.prepare('INSERT INTO career_coverage(acct, ns, since, scope_hash, updated) VALUES (?, ?, ?, ?, ?)').run(acct, b.ns, t0, h, t0);
        else if (!cov.scope_hash) db.prepare('UPDATE career_coverage SET scope_hash = ? WHERE acct = ? AND ns = ?').run(h, acct, b.ns);
      } else if (!cov) db.prepare('INSERT INTO career_coverage(acct, ns, since, updated) VALUES (?, ?, ?, ?)').run(acct, b.ns, t0, t0);
      cov = coverage(acct, b.ns);
      const pruned = cov ? Number(cov.pruned_before) : 0;
      const out = { lives: { added: 0, duplicate: 0, old: 0 }, awards: { added: 0, duplicate: 0 } };
      for (const l of b.lives) {
        /* older than the archive boundary or the backfill window: never counted (again) */
        if (l.t < t0 - LIFE_MAX_AGE_MS || (pruned && l.t < pruned) || l.t < fence) { out.lives.old++; continue; }
        out.lives[addLife(acct, b.ns, l, t0)]++;
      }
      for (const a of b.awards) {
        if (a.at < fence) { (out.awards as { old?: number }).old = ((out.awards as { old?: number }).old || 0) + 1; continue; }
        out.awards[addAward(acct, a, t0)]++;
      }
      db.prepare('UPDATE career_coverage SET lives = lives + ?, awards = awards + ?, updated = ? WHERE acct = ? AND ns = ?').run(out.lives.added, out.awards.added, t0, acct, b.ns);
      prune(acct, b.ns);
      const answer = { ok: true, batch: b.batch, ns: b.ns, lives: out.lives, awards: out.awards, at: t0 };
      db.prepare('INSERT INTO career_batches(acct, batch, at, answer) VALUES (?, ?, ?, ?)').run(acct, b.batch, t0, JSON.stringify(answer));
      return { status: 200, body: answer };
    });
  }

  function deletedActive(acct: string): boolean {
    const r = db.prepare('SELECT active FROM career_deleted WHERE acct = ?').get(acct) as { active: number } | undefined;
    return !!r && Number(r.active) === 1;
  }
  function profileOf(acct: string, create: boolean): Profile | null {
    let p = db.prepare('SELECT ' + PROFILE_COLS + ' FROM career_profiles WHERE acct = ?').get(acct) as Profile | undefined;
    if (!p && create) {
      const t0 = now();
      db.prepare('INSERT INTO career_profiles(acct, public_id, public, nick, created, updated) VALUES (?, ?, 0, \'\', ?, ?)').run(acct, crypto.randomBytes(9).toString('base64url'), t0, t0);
      p = db.prepare('SELECT ' + PROFILE_COLS + ' FROM career_profiles WHERE acct = ?').get(acct) as Profile | undefined;
    }
    return p || null;
  }
  /* the profile's choices as its owner sees them */
  function choicesOf(p: Profile | null): Record<string, unknown> {
    return p ? { public: !!p.public, nick: p.nick, id: p.public || p.friends ? p.public_id : null, ranked: !!p.ranked, friends: !!p.friends, hide: hiddenOf(Number(p.hide)) }
      : { public: false, nick: '', id: null, ranked: true, friends: false, hide: [] };
  }

  function stats(acct: string, ns: string, period: string): Array<{ mode: string; kind: string } & StatRow> {
    return db.prepare('SELECT mode, kind, lives, ms_total, peak, longest FROM career_stats WHERE acct = ? AND ns = ? AND period = ? ORDER BY mode, kind').all(acct, ns, period) as Array<{ mode: string; kind: string } & StatRow>;
  }
  function dc(acct: string, period: string): DcRow {
    const r = db.prepare('SELECT trophies, trials, days FROM career_dc WHERE acct = ? AND period = ?').get(acct, period) as DcRow | undefined;
    return r ? { trophies: Number(r.trophies), trials: Number(r.trials), days: Number(r.days) } : { trophies: 0, trials: 0, days: 0 };
  }

  /* the own career of a namespace: coverage, the three periods, the month's 31-slot collection and streaks */
  function me(acct: string, ns: string, monthKey: string, premiumVerified: boolean): CareerResponse {
    const t0 = now(), p = utcParts(t0);
    let year = p.year, month = p.month;
    if (monthKey) {
      const m = /^(\d{4})-(\d\d)$/.exec(monthKey);
      if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return { status: 400, body: { error: 'month' } };
      year = Number(m[1]); month = Number(m[2]);
    }
    const [mKey, yKey] = periodsOf(year, month) as [string, string, string];
    const cov = coverage(acct, ns), prof = profileOf(acct, false);
    const body: Record<string, unknown> = {
      ns, month: year + '-' + String(month).padStart(2, '0'), reported: true,
      profile: choicesOf(prof),
      titles: titlesOf(acct),
      premium: { verified: premiumVerified },
      coverage: cov ? { since: cov.since, archivedBefore: cov.pruned_before || null, lives: cov.lives, awards: cov.awards } : null,
      lives: { month: stats(acct, ns, mKey), year: stats(acct, ns, yKey), all: stats(acct, ns, 'all') }
    };
    if (ns === 'agario') {
      const mm = String(month).padStart(2, '0');
      const rows = db.prepare('SELECT date, mask FROM career_days WHERE acct = ? AND year = ? AND date LIKE ?').all(acct, year, mm + '-%') as Array<{ date: string; mask: number }>;
      const masks = new Map<string, number>();
      for (const r of rows) masks.set(r.date, Number(r.mask));
      const days = db.prepare('SELECT year, date, mask FROM career_days WHERE acct = ? ORDER BY year DESC, date DESC LIMIT ?').all(acct, streakDaysMax(t0)) as Array<{ year: number; date: string; mask: number }>;
      const today = dayNumber(p.year, p.date);
      body['challenges'] = {
        month: dc(acct, mKey), year: dc(acct, yKey), all: dc(acct, 'all'), dayMax: 15,
        collection: monthCollection(year, month, masks),
        streaks: {
          complete: streaks(days.filter(d => Number(d.mask) === FULL_MASK).map(d => dayNumber(Number(d.year), d.date)), today),
          active: streaks(days.map(d => dayNumber(Number(d.year), d.date)), today)
        }
      };
    }
    return { status: 200, body };
  }

  /* the profile's choices: public (the passport is published and searchable), nick, and optionally ranked (in the
   * rankings and the championships while published), friends (mutual friends may compare) and hide (categories) */
  function setProfile(acct: string, raw: string): CareerResponse {
    let j: unknown;
    try { j = JSON.parse(raw || '{}'); } catch (e) { return { status: 400, body: { error: 'not JSON' } }; }
    if (!isRecord(j) || typeof j['public'] !== 'boolean') return { status: 400, body: { error: 'public' } };
    for (const k of Object.keys(j)) if (['public', 'nick', 'ranked', 'friends', 'hide'].indexOf(k) < 0) return { status: 400, body: { error: 'field ' + k.slice(0, 20) } };
    const nick = j['nick'] === undefined ? '' : cleanNick(j['nick']);
    if (nick === null) return { status: 400, body: { error: 'nick' } };
    if (j['public'] && !nick) return { status: 400, body: { error: 'a public profile needs a nickname' } };
    if (j['ranked'] !== undefined && typeof j['ranked'] !== 'boolean') return { status: 400, body: { error: 'ranked' } };
    if (j['friends'] !== undefined && typeof j['friends'] !== 'boolean') return { status: 400, body: { error: 'friends' } };
    /* LL-R03: no profile comes back for a deleted career before its owner enrols again (a sync with enrol) */
    if (deletedActive(acct)) return { status: 410, body: { error: 'deleted', deleted: true } };
    let hide: number | null = null;
    if (j['hide'] !== undefined) {
      const h = j['hide'];
      if (!Array.isArray(h) || h.length > 8) return { status: 400, body: { error: 'hide' } };
      hide = 0;
      for (const c of h as unknown[]) { if (typeof c !== 'string' || !(c in HIDE_BITS)) return { status: 400, body: { error: 'hide' } }; hide |= HIDE_BITS[c] as number; }
    }
    return inTransaction(db, () => {
      const old = profileOf(acct, true) as Profile;
      /* #259 LL-R35: a withdrawal is the account's, not one device's: no publication (another device's automatic one
       * after its sync, a reload) brings the profile back; only an explicit enrolment (a sync with enrol) ends it */
      if (j['public'] && Number(old.withdrawn)) return { status: 409, body: { error: 'withdrawn', withdrawn: true } };
      const ranked = typeof j['ranked'] === 'boolean' ? (j['ranked'] ? 1 : 0) : Number(old.ranked);
      const friends = typeof j['friends'] === 'boolean' ? (j['friends'] ? 1 : 0) : Number(old.friends);
      db.prepare('UPDATE career_profiles SET public = ?, nick = ?, ranked = ?, friends = ?, hide = ?, withdrawn = ?, updated = ? WHERE acct = ?')
        .run(j['public'] ? 1 : 0, nick, ranked, friends, hide === null ? Number(old.hide) : hide, j['public'] ? 0 : now(), now(), acct);
      cache.clear();
      return { status: 200, body: choicesOf(profileOf(acct, false)) };
    });
  }

  /* ---------------------------------------------------------------- LL-05 championships */
  function titlesOf(acct: string): Array<{ season: string; category: string; title: string; rank: number; value: number }> {
    return (db.prepare("SELECT season, category, title, rank, value FROM career_results WHERE acct = ? AND title != '' ORDER BY season DESC, category LIMIT 200").all(acct) as
      Array<{ season: string; category: string; title: string; rank: number; value: number }>).map(r => ({ season: r.season, category: r.category, title: r.title, rank: Number(r.rank), value: Number(r.value) }));
  }
  /* one season and category, archived once: the ranked published profiles, ordered as the rankings (value, who
   * reached it first, the opaque id), competition ranks, the titles of TITLE_RULES. #259 LL-R25: every entrant's
   * place is kept (each player's rank history, ties at any place whole); the public season pages show the first
   * RESULTS_KEPT. Bounded by the ranked profiles of the season, once per season and category, in the hourly job. */
  function archiveOne(season: string, category: string, t0: number): number {
    return inTransaction(db, () => {
      if (db.prepare('SELECT 1 AS x FROM career_seasons WHERE season = ? AND category = ?').get(season, category)) return 0;
      const value = category === 'trophies' ? 's.trophies' : 's.days', at = category === 'trophies' ? 's.trophies_at' : 's.days_at';
      const where = 'p.public = 1 AND p.ranked = 1 AND s.period = ? AND ' + value + ' > 0';
      const entrants = Number((db.prepare('SELECT COUNT(*) AS n FROM career_dc s JOIN career_profiles p ON p.acct = s.acct WHERE ' + where).get(season) as { n: number }).n);
      const rows = db.prepare('SELECT s.acct AS acct, ' + value + ' AS value, ' + at + ' AS reached FROM career_dc s JOIN career_profiles p ON p.acct = s.acct WHERE ' + where +
        ' ORDER BY value DESC, reached ASC, p.public_id ASC').all(season) as Array<{ acct: string; value: number; reached: number }>;
      const ranks = competitionRanks(rows.map(r => Number(r.value)));
      const put = db.prepare('INSERT INTO career_results(season, category, acct, rank, value, reached, title) VALUES (?, ?, ?, ?, ?, ?, ?)');
      rows.forEach((r, i) => { const rank = ranks[i] as number; put.run(season, category, r.acct, rank, Number(r.value), Number(r.reached), titleFor(season, category, rank, Number(r.value))); });
      db.prepare('INSERT INTO career_seasons(season, category, archived, entrants) VALUES (?, ?, ?, ?)').run(season, category, t0, entrants);
      return 1;
    });
  }
  /* every ended season not archived yet (at most ARCHIVE_PER_RUN a run; the next run goes on) */
  function archive(): { archived: number } {
    const t0 = now();
    let n = 0;
    const periods = db.prepare("SELECT DISTINCT period FROM career_dc WHERE period != 'all' ORDER BY period").all() as Array<{ period: string }>;
    for (const { period } of periods) {
      const end = seasonEnd(period);
      if (!(end + ARCHIVE_GRACE_MS <= t0)) continue;
      for (const c of CHAMPIONSHIP_CATEGORIES) {
        if (n >= ARCHIVE_PER_RUN) return { archived: n };
        n += archiveOne(period, c, t0);
      }
    }
    if (n) cache.clear();
    return { archived: n };
  }
  /* the archived seasons, or one season's results (the names of players no longer published are not shown) */
  function seasons(req: CareerRequest, acct: string | null): CareerResponse {
    const season = req.query.get('season') || '', category = req.query.get('category') || 'trophies';
    if (!season) {
      const list = db.prepare('SELECT season, category, archived, entrants FROM career_seasons ORDER BY season DESC, category LIMIT 48').all() as Array<{ season: string; category: string; archived: number; entrants: number }>;
      return { status: 200, body: { seasons: list.map(s => ({ season: s.season, category: s.category, archived: Number(s.archived), entrants: Number(s.entrants) })), titles: TITLE_RULES } };
    }
    if (isNaN(seasonEnd(season)) || CHAMPIONSHIP_CATEGORIES.indexOf(category) < 0) return { status: 400, body: { error: 'season or category' } };
    const meta = db.prepare('SELECT archived, entrants FROM career_seasons WHERE season = ? AND category = ?').get(season, category) as { archived: number; entrants: number } | undefined;
    if (!meta) return { status: 404, body: { error: 'not archived' } };
    const offset = Math.max(0, Math.min(RESULTS_KEPT - 1, Math.floor(Number(req.query.get('offset')) || 0)));
    const limit = Math.max(1, Math.min(PAGE_MAX, RESULTS_KEPT - offset, Math.floor(Number(req.query.get('limit')) || 25)));
    const rows = db.prepare('SELECT r.rank AS rank, r.value AS value, r.title AS title, p.public AS pub, p.public_id AS public_id, p.nick AS nick FROM career_results r LEFT JOIN career_profiles p ON p.acct = r.acct ' +
      'WHERE r.season = ? AND r.category = ? ORDER BY r.rank ASC, r.reached ASC, p.public_id ASC LIMIT ? OFFSET ?').all(season, category, limit, offset) as
      Array<{ rank: number; value: number; title: string; pub: number | null; public_id: string | null; nick: string | null }>;
    /* the public pages cover the first RESULTS_KEPT places (every entrant's own place is kept and answered in own) */
    const total = Math.min(RESULTS_KEPT, Number((db.prepare('SELECT COUNT(*) AS n FROM career_results WHERE season = ? AND category = ?').get(season, category) as { n: number }).n));
    let own: Record<string, unknown> | null = null;
    if (acct) {
      const r = db.prepare('SELECT rank, value, title FROM career_results WHERE season = ? AND category = ? AND acct = ?').get(season, category, acct) as { rank: number; value: number; title: string } | undefined;
      own = r ? { rank: Number(r.rank), value: Number(r.value), title: r.title } : null;
    }
    return {
      status: 200, body: {
        season, category, archived: Number(meta.archived), entrants: Number(meta.entrants), offset, limit, total, reported: true, verified: false, own,
        rows: rows.map(r => { const shown = Number(r.pub) === 1; return { rank: Number(r.rank), value: Number(r.value), title: r.title, id: shown ? r.public_id : null, nick: shown ? r.nick : null }; })
      }
    };
  }

  /* ---------------------------------------------------------------- LL-04 passport, LL-06 friends */
  function byPublicId(id: string): Profile | null {
    return isPublicId(id) ? (db.prepare('SELECT ' + PROFILE_COLS + ' FROM career_profiles WHERE public_id = ?').get(id) as Profile | undefined) || null : null;
  }
  function friendState(acct: string, other: string): string {
    const r = db.prepare('SELECT state FROM career_friends WHERE acct = ? AND other = ?').get(acct, other) as { state: string } | undefined;
    return r ? r.state : '';
  }
  /* both added each other and both allow friends to compare */
  function mutual(a: Profile, b: Profile): boolean {
    return !!a.friends && !!b.friends && friendState(a.acct, b.acct) === 'add' && friendState(b.acct, a.acct) === 'add';
  }
  /* what the viewer may see of the target: 'self', 'public', 'friend', or '' (answered as not found) */
  function accessOf(target: Profile, viewer: Profile | null): string {
    if (viewer && viewer.acct === target.acct) return 'self';
    if (target.public) return 'public';
    if (viewer && mutual(target, viewer)) return 'friend';
    return '';
  }
  interface ViewQuery { ns: string; mode: string; period: string; key: string; month: number; year: number }
  function viewQuery(q: URLSearchParams): ViewQuery | string {
    const ns = q.get('ns') || 'agario', period = q.get('period') || 'month', mode = q.get('mode') || (ns === 'el' ? 'el' : 'ffa');
    if (NAMESPACES.indexOf(ns) < 0 || PERIODS.indexOf(period) < 0 || (MODES[ns] || []).indexOf(mode) < 0) return 'ns, mode or period';
    const p = utcParts(now());
    let key = q.get('key') || '', year = p.year, month = p.month;
    if (period === 'all') key = 'all';
    else if (period === 'year') { if (key) { if (!/^\d{4}$/.test(key)) return 'key'; year = Number(key); month = 12; } key = 'y' + year; }
    else { if (key) { if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(key)) return 'key'; year = Number(key.slice(0, 4)); month = Number(key.slice(5)); } key = 'm' + year + '-' + String(month).padStart(2, '0'); }
    return { ns, mode, period, key, month, year };
  }
  /* one passport as the viewer may see it; a hidden category is null and listed in hidden (the owner sees all and
   * which categories are shared) */
  function passportOf(target: Profile, access: string, v: ViewQuery): Record<string, unknown> {
    const self = access === 'self', mask = Number(target.hide), out: Record<string, unknown> = {
      id: target.public || target.friends || !self ? target.public_id : null, nick: target.nick || null, access,
      ns: v.ns, mode: v.mode, period: v.period, key: v.key === 'all' ? 'all' : v.key.slice(1),
      hidden: self ? [] : hiddenOf(mask), reported: true, verified: false
    };
    if (self) out['shared'] = Object.keys(HIDE_BITS).reduce((o: Record<string, boolean>, k) => { o[k] = !!(target.public || target.friends) && !(mask & (HIDE_BITS[k] as number)); return o; }, {});
    const shows = (cat: string): boolean => self || !(mask & (HIDE_BITS[cat] as number));
    /* challenges (Agar.io): the period's and all-time Daily Challenges; null when there is no record at all */
    if (v.ns !== 'agario') out['challenges'] = null;
    else if (!shows('challenges')) out['challenges'] = null;
    else {
      const any = db.prepare('SELECT 1 AS x FROM career_dc WHERE acct = ? LIMIT 1').get(target.acct);
      out['challenges'] = any ? { period: dc(target.acct, v.key), all: dc(target.acct, 'all') } : null;
    }
    /* records: manual lives of the mode; a period without a life is null (unavailable, not 0) */
    if (!shows('records')) out['records'] = null;
    else {
      const row = (period: string): Record<string, number> | null => {
        const r = db.prepare("SELECT lives, ms_total, peak, longest FROM career_stats WHERE acct = ? AND ns = ? AND period = ? AND mode = ? AND kind = 'manual'").get(target.acct, v.ns, period, v.mode) as StatRow | undefined;
        return r ? { lives: Number(r.lives), msTotal: Number(r.ms_total), peak: Number(r.peak), longest: Number(r.longest) } : null;
      };
      out['records'] = { period: row(v.key), all: row('all') };
    }
    out['titles'] = shows('titles') ? titlesOf(target.acct) : null;
    /* history: the HISTORY_MONTHS months up to the chosen one (a month without a record is null) */
    if (!shows('history') || v.ns !== 'agario') out['history'] = null;
    else {
      const months: Array<{ month: string; trophies: number | null; days: number | null }> = [];
      for (let i = HISTORY_MONTHS - 1; i >= 0; i--) {
        const d = new Date(Date.UTC(v.year, v.month - 1 - i, 1)), m = d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
        const r = db.prepare('SELECT trophies, days FROM career_dc WHERE acct = ? AND period = ?').get(target.acct, 'm' + m) as { trophies: number; days: number } | undefined;
        months.push({ month: m, trophies: r ? Number(r.trophies) : null, days: r ? Number(r.days) : null });
      }
      out['history'] = months;
    }
    /* the place in the period's trophy ranking: only a ranked published profile has one */
    if (v.ns === 'agario' && target.public && target.ranked && shows('challenges')) {
      const mine = dc(target.acct, v.key).trophies;
      out['rank'] = mine > 0 ? 1 + Number((db.prepare('SELECT COUNT(*) AS n FROM career_dc s JOIN career_profiles p ON p.acct = s.acct WHERE p.public = 1 AND p.ranked = 1 AND s.period = ? AND s.trophies > ?').get(v.key, mine) as { n: number }).n) : null;
    } else out['rank'] = null;
    return out;
  }
  function passport(req: CareerRequest, acct: string | null): CareerResponse {
    const v = viewQuery(req.query);
    if (typeof v === 'string') return { status: 400, body: { error: v } };
    /* self=1: the asker's own passport (Legend Wrapped, a private profile has no id to ask by) */
    const viewer = acct ? profileOf(acct, req.query.get('self') === '1') : null;
    const target = req.query.get('self') === '1' ? viewer : byPublicId(req.query.get('id') || '');
    const access = target ? accessOf(target, viewer) : '';
    if (!target || !access) return { status: 404, body: { error: 'not found' } };
    return { status: 200, body: passportOf(target, access, v) };
  }
  /* everything the store keeps of one player (the Legend tab's details window): by its opaque id, or self=1 for
   * the asker (never creates a profile); hidden categories are null for others, a value never recorded is null */
  function details(req: CareerRequest, acct: string | null): CareerResponse {
    const self = req.query.get('self') === '1';
    const viewer = acct ? profileOf(acct, false) : null;
    /* the asker without a profile yet (records synced, never published): its own records all the same */
    const target: Profile | null = self ? (viewer || (acct ? { acct, public_id: '', public: 0, nick: '', ranked: 0, friends: 0, hide: 0, withdrawn: 0 } : null)) : byPublicId(req.query.get('id') || '');
    const access = target ? (self ? 'self' : accessOf(target, viewer)) : '';
    if (!target || !access) return { status: 404, body: { error: 'not found' } };
    const a = target.acct, mine = access === 'self', mask = mine ? 0 : Number(target.hide);
    const shows = (cat: string): boolean => !(mask & (HIDE_BITS[cat] as number));
    const p = utcParts(now());
    const [mKey, yKey] = periodsOf(p.year, p.month) as [string, string, string];
    const cov = db.prepare('SELECT ns, since, lives, awards, updated FROM career_coverage WHERE acct = ? ORDER BY ns').all(a) as Array<{ ns: string; since: number; lives: number; awards: number; updated: number }>;
    let firstSeen: number | null = null, lastActive: number | null = null;
    for (const c of cov) {
      if (Number(c.since) > 0 && (firstSeen === null || Number(c.since) < firstSeen)) firstSeen = Number(c.since);
      if (Number(c.updated) > 0 && (lastActive === null || Number(c.updated) > lastActive)) lastActive = Number(c.updated);
    }
    const has = (sql: string): boolean => !!db.prepare(sql).get(a);
    let challenges: Record<string, unknown> | null = null;
    if (shows('challenges') && has('SELECT 1 AS x FROM career_dc WHERE acct = ? LIMIT 1')) {
      const rows = db.prepare('SELECT year, date, mask FROM career_days WHERE acct = ? ORDER BY year DESC, date DESC LIMIT ?').all(a, DETAIL_MONTHS * 31) as Array<{ year: number; date: string; mask: number }>;
      const months = new Map<string, Map<string, number>>();
      for (const r of rows) {
        const key = Number(r.year) + '-' + r.date.slice(0, 2);
        let m = months.get(key);
        if (!m) { if (months.size >= DETAIL_MONTHS) continue; m = new Map(); months.set(key, m); }
        m.set(r.date, Number(r.mask));
      }
      const all = db.prepare('SELECT year, date, mask FROM career_days WHERE acct = ? ORDER BY year DESC, date DESC LIMIT ?').all(a, streakDaysMax(now())) as Array<{ year: number; date: string; mask: number }>;
      const today = dayNumber(p.year, p.date);
      /* #259 LL-R14: the months with awards and the complete months of the whole career (every day row, above), not
       * only of the DETAIL_MONTHS newest whose collections are answered (monthsAll tells how many there are) */
      const fullDays = new Map<string, number>();
      for (const d of all) { const key = Number(d.year) + '-' + d.date.slice(0, 2); fullDays.set(key, (fullDays.get(key) || 0) + (Number(d.mask) === FULL_MASK ? 1 : 0)); }
      let fullMonths = 0;
      fullDays.forEach((n, key) => { if (n === monthLength(Number(key.slice(0, 4)), Number(key.slice(5)))) fullMonths++; });
      challenges = {
        month: dc(a, mKey), year: dc(a, yKey), all: dc(a, 'all'),
        streaks: {
          complete: streaks(all.filter(d => Number(d.mask) === FULL_MASK).map(d => dayNumber(Number(d.year), d.date)), today),
          active: streaks(all.map(d => dayNumber(Number(d.year), d.date)), today)
        },
        monthsAll: fullDays.size, fullMonths,
        months: Array.from(months.entries()).map(([key, masks]) => {
          const y = Number(key.slice(0, 4)), mo = Number(key.slice(5)), slots = monthCollection(y, mo, masks);
          return { month: key, len: monthLength(y, mo), masks: slots.map(s => s.mask), total: dc(a, 'm' + key) };
        })
      };
    }
    const records = shows('records')
      ? (db.prepare('SELECT ns, period, mode, kind, lives, ms_total, peak, longest FROM career_stats WHERE acct = ? AND period IN (?, ?, ?) ORDER BY ns, period, mode, kind').all(a, mKey, yKey, 'all') as Array<{ ns: string; period: string; mode: string; kind: string } & StatRow>)
        .map(r => ({ ns: r.ns, period: r.period === 'all' ? 'all' : r.period.charAt(0) === 'y' ? 'year' : 'month', mode: r.mode, kind: r.kind, lives: Number(r.lives), msTotal: Number(r.ms_total), peak: Number(r.peak), longest: Number(r.longest) }))
      : null;
    const results = shows('titles')
      ? (db.prepare('SELECT season, category, rank, value, title FROM career_results WHERE acct = ? ORDER BY season DESC, category LIMIT ?').all(a, RESULTS_SHOWN) as Array<{ season: string; category: string; rank: number; value: number; title: string }>)
        .map(r => ({ season: r.season, category: r.category, rank: Number(r.rank), value: Number(r.value), title: r.title }))
      : null;
    let rank: number | null = null;
    if (target.public && target.ranked && shows('challenges')) {
      const v = dc(a, mKey).trophies;
      if (v > 0) rank = 1 + Number((db.prepare('SELECT COUNT(*) AS n FROM career_dc s JOIN career_profiles p ON p.acct = s.acct WHERE p.public = 1 AND p.ranked = 1 AND s.period = ? AND s.trophies > ?').get(mKey, v) as { n: number }).n);
    }
    return {
      status: 200, body: {
        id: (target.public || target.friends || !mine) && target.public_id ? target.public_id : null, nick: target.nick || null, access,
        hidden: hiddenOf(mask), reported: true, verified: false, month: mKey.slice(1),
        firstSeen, lastActive, namespaces: cov.map(c => ({ ns: c.ns, since: Number(c.since), lives: Number(c.lives), awards: Number(c.awards) })),
        challenges, records, titles: shows('titles') ? titlesOf(a) : null, results, rank,
        /* LL-R14: how many archived places there are (results answers the RESULTS_SHOWN newest) */
        resultsAll: shows('titles') ? Number((db.prepare('SELECT COUNT(*) AS n FROM career_results WHERE acct = ?').get(a) as { n: number }).n) : null,
        titlesAll: shows('titles') ? Number((db.prepare("SELECT COUNT(*) AS n FROM career_results WHERE acct = ? AND title != ''").get(a) as { n: number }).n) : null
      }
    };
  }
  /* the asker's own values next to the other's, same namespace, mode and period */
  function compare(req: CareerRequest, acct: string): CareerResponse {
    const v = viewQuery(req.query);
    if (typeof v === 'string') return { status: 400, body: { error: v } };
    const viewer = profileOf(acct, true) as Profile, target = byPublicId(req.query.get('id') || '');
    const access = target ? accessOf(target, viewer) : '';
    if (!target || !access) return { status: 404, body: { error: 'not found' } };
    return { status: 200, body: { me: passportOf(viewer, 'self', v), them: passportOf(target, access, v) } };
  }
  /* published passports by the start of their nickname (never a private one) */
  function search(req: CareerRequest): CareerResponse {
    const q = cleanNick(req.query.get('q') || '');
    if (!q || q.length < 2) return { status: 400, body: { error: 'q' } };
    const like = q.replace(/[%_\\]/g, (c) => '\\' + c) + '%';
    const rows = db.prepare("SELECT public_id, nick, hide, acct FROM career_profiles WHERE public = 1 AND nick LIKE ? ESCAPE '\\' ORDER BY nick COLLATE NOCASE, public_id LIMIT ?").all(like, SEARCH_MAX) as
      Array<{ public_id: string; nick: string; hide: number; acct: string }>;
    return {
      status: 200, body: {
        rows: rows.map(r => {
          const t = Number(r.hide) & (HIDE_BITS['titles'] as number) ? [] : titlesOf(r.acct);
          return { id: r.public_id, nick: r.nick, title: t.length ? (t[0] as { title: string }).title : null };
        })
      }
    };
  }
  function friendsList(acct: string): CareerResponse {
    const me = profileOf(acct, true) as Profile;
    const mine = db.prepare('SELECT other, state FROM career_friends WHERE acct = ? ORDER BY at DESC LIMIT ?').all(acct, FRIEND_LIST_MAX) as Array<{ other: string; state: string }>;
    const theirs = db.prepare("SELECT acct FROM career_friends WHERE other = ? AND state = 'add' ORDER BY at DESC LIMIT ?").all(acct, FRIEND_LIST_MAX) as Array<{ acct: string }>;
    const prof = (a: string): Profile | null => (db.prepare('SELECT ' + PROFILE_COLS + ' FROM career_profiles WHERE acct = ?').get(a) as Profile | undefined) || null;
    const friends: unknown[] = [], outgoing: unknown[] = [], incoming: unknown[] = [], blocked: unknown[] = [];
    const added = new Set<string>();
    for (const r of mine) {
      const p = prof(r.other);
      if (!p) continue;
      if (r.state === 'block') { blocked.push({ id: p.public_id }); continue; }
      added.add(r.other);
      if (friendState(r.other, acct) === 'add') { const active = mutual(me, p); friends.push({ id: p.public_id, nick: active || p.public ? p.nick || null : null, active }); }
      else outgoing.push({ id: p.public_id, nick: p.public ? p.nick : null });
    }
    for (const r of theirs) {
      if (added.has(r.acct) || friendState(acct, r.acct) === 'block') continue;
      const p = prof(r.acct);
      if (p && p.friends) incoming.push({ id: p.public_id, nick: p.nick || null });
    }
    return { status: 200, body: { enabled: !!me.friends, id: me.friends || me.public ? me.public_id : null, friends, incoming, outgoing, blocked } };
  }
  function friendsChange(acct: string, raw: string): CareerResponse {
    let j: unknown;
    try { j = JSON.parse(raw || '{}'); } catch (e) { return { status: 400, body: { error: 'not JSON' } }; }
    if (!isRecord(j) || ['add', 'remove', 'block', 'unblock'].indexOf(String(j['op'])) < 0 || !isPublicId(j['id'])) return { status: 400, body: { error: 'op or id' } };
    const op = String(j['op']), id = j['id'] as string;
    return inTransaction(db, () => {
      const me = profileOf(acct, true) as Profile, other = byPublicId(id);
      if (!other || other.acct === acct) return { status: 404, body: { error: 'not found' } };
      const t0 = now();
      if (op === 'add') {
        if (!me.friends) return { status: 409, body: { error: 'friends comparison is off' } };
        if (friendState(acct, other.acct) !== 'add') {
          const n = Number((db.prepare("SELECT COUNT(*) AS n FROM career_friends WHERE acct = ? AND state = 'add'").get(acct) as { n: number }).n);
          if (n >= FRIENDS_MAX) return { status: 409, body: { error: 'too many friends' } };
        }
        db.prepare('INSERT INTO career_friends(acct, other, state, at) VALUES (?, ?, \'add\', ?) ON CONFLICT(acct, other) DO UPDATE SET state = \'add\', at = excluded.at').run(acct, other.acct, t0);
        /* a block of theirs is never told: the request just stays pending */
        return { status: 200, body: { state: friendState(other.acct, acct) === 'add' ? 'friends' : 'pending' } };
      }
      if (op === 'block') {
        db.prepare('INSERT INTO career_friends(acct, other, state, at) VALUES (?, ?, \'block\', ?) ON CONFLICT(acct, other) DO UPDATE SET state = \'block\', at = excluded.at').run(acct, other.acct, t0);
        db.prepare('DELETE FROM career_friends WHERE acct = ? AND other = ?').run(other.acct, acct);
        return { status: 200, body: { state: 'blocked' } };
      }
      db.prepare('DELETE FROM career_friends WHERE acct = ? AND other = ? AND state = ?').run(acct, other.acct, op === 'remove' ? 'add' : 'block');
      return { status: 200, body: { state: 'none' } };
    });
  }

  /* one ranking: [table value column, reached column, the WHERE of the rows, its parameters] */
  function rankQuery(ns: string, metric: string, period: string, mode: string): { from: string; value: string; at: string; args: unknown[] } | string {
    if (metric === 'trophies' || metric === 'days') {
      if (ns !== 'agario') return 'Daily Challenges metrics are Agar.io only';
      return { from: 'career_dc s', value: metric === 'trophies' ? 's.trophies' : 's.days', at: metric === 'trophies' ? 's.trophies_at' : 's.days_at', args: [period] };
    }
    if ((MODES[ns] || []).indexOf(mode) < 0) return 'mode';
    return { from: 'career_stats s', value: metric === 'peak' ? 's.peak' : 's.longest', at: metric === 'peak' ? 's.peak_at' : 's.longest_at', args: [period, ns, mode] };
  }
  function rankings(req: CareerRequest, acct: string | null): CareerResponse {
    const q = req.query, ns = q.get('ns') || 'agario', metric = q.get('metric') || 'trophies', period = q.get('period') || 'month';
    const mode = q.get('mode') || (ns === 'el' ? 'el' : 'ffa');
    if (NAMESPACES.indexOf(ns) < 0 || METRICS.indexOf(metric) < 0 || PERIODS.indexOf(period) < 0) return { status: 400, body: { error: 'ns, metric or period' } };
    const p = utcParts(now());
    let key = q.get('key') || '';
    if (period === 'all') key = 'all';
    else if (period === 'year') { if (!key) key = String(p.year); if (!/^\d{4}$/.test(key)) return { status: 400, body: { error: 'key' } }; key = 'y' + key; }
    else { if (!key) key = p.year + '-' + String(p.month).padStart(2, '0'); if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(key)) return { status: 400, body: { error: 'key' } }; key = 'm' + key; }
    const offset = Math.max(0, Math.min(OFFSET_MAX, Math.floor(Number(q.get('offset')) || 0)));
    const limit = Math.max(1, Math.min(PAGE_MAX, Math.floor(Number(q.get('limit')) || 25)));
    const rq = rankQuery(ns, metric, key, mode);
    if (typeof rq === 'string') return { status: 400, body: { error: rq } };
    const scoped = rq.from === 'career_stats s' ? " AND s.ns = ? AND s.mode = ? AND s.kind = 'manual'" : '';
    const where = 'p.public = 1 AND p.ranked = 1 AND s.period = ?' + scoped + ' AND ' + rq.value + ' > 0';
    const ck = [ns, metric, key, mode, offset, limit].join('|');
    let page = cache.get(ck);
    const t0 = now();
    if (!page || t0 - page.at > CACHE_MS || t0 < page.at) {
      const total = (db.prepare('SELECT COUNT(*) AS n FROM ' + rq.from + ' JOIN career_profiles p ON p.acct = s.acct WHERE ' + where).get(...rq.args) as { n: number }).n;
      const rows = db.prepare('SELECT p.public_id AS public_id, p.nick AS nick, ' + rq.value + ' AS value, ' + rq.at + ' AS reached FROM ' + rq.from +
        ' JOIN career_profiles p ON p.acct = s.acct WHERE ' + where + ' ORDER BY value DESC, reached ASC, public_id ASC LIMIT ? OFFSET ?').all(...rq.args, limit, offset) as Array<RankRow & { reached: number }>;
      /* competition ranks: 1 + the public rows with a higher value */
      const out = rows.map(r => ({
        rank: 1 + (db.prepare('SELECT COUNT(*) AS n FROM ' + rq.from + ' JOIN career_profiles p ON p.acct = s.acct WHERE ' + where + ' AND ' + rq.value + ' > ?').get(...rq.args, r.value) as { n: number }).n,
        id: r.public_id, nick: r.nick, value: Number(r.value)
      }));
      if (cache.size >= CACHE_MAX) { const first = cache.keys().next(); if (!first.done) cache.delete(first.value); }
      page = { at: t0, body: { ns, metric, period, key: key === 'all' ? 'all' : key.slice(1), mode: rq.from === 'career_stats s' ? mode : null, offset, limit, total: Number(total), rows: out } };
      cache.set(ck, page);
    }
    /* the own place (never cached: it is the asker's), beyond the first page too; only a public profile is ranked */
    let own: Record<string, unknown> | null = null;
    if (acct) {
      const prof = profileOf(acct, false);
      const mine = db.prepare('SELECT ' + rq.value + ' AS value FROM ' + rq.from + ' JOIN career_profiles p ON p.acct = s.acct WHERE p.acct = ? AND s.period = ?' + scoped).get(acct, ...rq.args) as { value: number } | undefined;
      const value = mine ? Number(mine.value) : 0;
      const ranked = !!prof && !!prof.public && !!prof.ranked && value > 0;
      own = {
        public: !!(prof && prof.public), ranked: !!(prof && prof.public && prof.ranked), value,
        /* the own row's opaque id and name (the tab marks it in the list or adds it below the page) */
        id: ranked && prof ? prof.public_id : null, nick: ranked && prof ? prof.nick : null,
        rank: ranked ? 1 + (db.prepare('SELECT COUNT(*) AS n FROM ' + rq.from + ' JOIN career_profiles p ON p.acct = s.acct WHERE ' + where + ' AND ' + rq.value + ' > ?').get(...rq.args, value) as { n: number }).n : null
      };
    }
    return { status: 200, body: Object.assign({}, page.body, { updated: page.at, reported: true, verified: false, own }) };
  }

  function exportAll(acct: string): CareerResponse {
    const prof = profileOf(acct, false);
    return {
      status: 200, body: {
        v: SCHEMA_VERSION, exported: now(),
        profile: prof ? { public: !!prof.public, nick: prof.nick, id: prof.public_id, ranked: !!prof.ranked, friends: !!prof.friends, hide: hiddenOf(Number(prof.hide)) } : null,
        coverage: db.prepare('SELECT ns, since, pruned_before, lives, awards FROM career_coverage WHERE acct = ?').all(acct),
        lives: db.prepare('SELECT ns, id, t, ms, peak, mode, kind FROM career_lives WHERE acct = ? ORDER BY ns, t').all(acct),
        days: db.prepare('SELECT year, date, mask FROM career_days WHERE acct = ? ORDER BY year, date').all(acct),
        awards: db.prepare('SELECT year, date, slot, revision, at FROM career_awards WHERE acct = ? ORDER BY year, date, slot').all(acct),
        stats: db.prepare('SELECT ns, period, mode, kind, lives, ms_total, peak, longest FROM career_stats WHERE acct = ? ORDER BY ns, period, mode, kind').all(acct),
        challenges: db.prepare('SELECT period, trophies, trials, days FROM career_dc WHERE acct = ? ORDER BY period').all(acct),
        results: db.prepare('SELECT season, category, rank, value, title FROM career_results WHERE acct = ? ORDER BY season, category').all(acct),
        friends: db.prepare('SELECT p.public_id AS id, f.state AS state, f.at AS at FROM career_friends f JOIN career_profiles p ON p.acct = f.other WHERE f.acct = ? ORDER BY f.at').all(acct)
      }
    };
  }
  function deleteAll(acct: string): CareerResponse {
    inTransaction(db, () => {
      for (const t of ['career_profiles', 'career_coverage', 'career_lives', 'career_awards', 'career_days', 'career_stats', 'career_dc', 'career_batches', 'career_results']) db.prepare('DELETE FROM ' + t + ' WHERE acct = ?').run(acct);
      /* friendships both ways and blocks: nothing of the account stays */
      db.prepare('DELETE FROM career_friends WHERE acct = ? OR other = ?').run(acct, acct);
      /* LL-R03: the fence; only a sync with enrol ends it, and what came before stays out */
      db.prepare('INSERT INTO career_deleted(acct, at, active) VALUES (?, ?, 1) ON CONFLICT(acct) DO UPDATE SET at = excluded.at, active = 1').run(acct, now());
    });
    cache.clear();
    return { status: 200, body: { deleted: true } };
  }

  function expire(): { batches: number } {
    const r = db.prepare('DELETE FROM career_batches WHERE at < ?').run(now() - BATCH_KEEP_MS);
    return { batches: Number(r.changes) };
  }

  function handle(req: CareerRequest): CareerResponse {
    if (req.path === '/career/v1/health' && req.method === 'GET') return { status: 200, body: { ok: true } };
    if (req.path.indexOf('/career/v1/') !== 0) return { status: 404, body: { error: 'not found' } };
    if (!opts.gateKey || !opts.salt) return { status: 503, body: { error: 'the career service is not configured' } };
    if (!sameKey(header(req, 'x-lm-career-gate'), opts.gateKey)) return { status: 403, body: { error: 'not through the account gate' } };
    const acct = accountOf(req), route = req.method + ' ' + req.path;
    /* the public reads (a login only adds the asker's own place): rankings, a published passport and its details,
     * the archived seasons */
    if (route === 'GET /career/v1/rankings' || route === 'GET /career/v1/passport' || route === 'GET /career/v1/seasons' || route === 'GET /career/v1/details') {
      if (limited(perAddress, crypto.createHash('sha256').update(rateSalt + req.ip).digest('hex').slice(0, 16), READS_PER_ADDRESS)) return { status: 429, body: { error: 'too many requests' } };
      return route === 'GET /career/v1/rankings' ? rankings(req, acct) : route === 'GET /career/v1/passport' ? passport(req, acct) : route === 'GET /career/v1/details' ? details(req, acct) : seasons(req, acct);
    }
    if (!acct) return { status: 401, body: { error: 'login needed' } };
    if (req.method === 'POST') {
      const t = now();
      if (t - minute.start > 60000) minute = { start: t, n: 0 };
      if (++minute.n > WRITES_PER_MINUTE) return { status: 503, body: { error: 'busy' } };
      if (limited(perAccount, acct, SYNCS_PER_ACCOUNT)) return { status: 429, body: { error: 'too many requests' } };
    } else if (limited(perAddress, crypto.createHash('sha256').update(rateSalt + req.ip).digest('hex').slice(0, 16), READS_PER_ADDRESS)) return { status: 429, body: { error: 'too many requests' } };
    switch (route) {
      case 'POST /career/v1/sync': {
        const clean = validateBatch(req.body, now());
        if (typeof clean === 'string') return { status: 400, body: { error: 'invalid batch', reason: clean } };
        return sync(acct, clean);
      }
      case 'GET /career/v1/me': {
        const ns = req.query.get('ns') || 'agario';
        if (NAMESPACES.indexOf(ns) < 0) return { status: 400, body: { error: 'ns' } };
        let premium = false;
        try { premium = !!opts.premiumOf && opts.premiumOf(header(req, 'x-lm-career-account')) === true; } catch (e) { premium = false; }
        return me(acct, ns, req.query.get('month') || '', premium);
      }
      case 'POST /career/v1/profile': return setProfile(acct, req.body);
      case 'GET /career/v1/compare': return compare(req, acct);
      case 'GET /career/v1/search': return search(req);
      case 'GET /career/v1/friends': return friendsList(acct);
      case 'POST /career/v1/friends': return friendsChange(acct, req.body);
      case 'GET /career/v1/export': return exportAll(acct);
      case 'POST /career/v1/delete': return deleteAll(acct);
      default: return { status: 404, body: { error: 'not found' } };
    }
  }

  log('career: store ready (schema ' + SCHEMA_VERSION + ')');
  return { handle, expire, archive, validateBatch: (body: string) => validateBatch(body, now()) };
}
