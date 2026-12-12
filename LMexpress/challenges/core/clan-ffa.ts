/* Clan Warfare participants (#221): window.LMClanFfa, Legend Mod's source of the Daily Trophy SDK's
 * observe.clan-ffa family (contract 1.4.0, sdk/spec/evidence.md "clanFfa").
 *
 * Loaded by core/live-game.js only while a published day that requires observe.clan-ffa is tracked;
 * nothing of it runs otherwise. Opt-in (the clanTrophyReports setting), client-side and on the
 * existing Agile relay only: the earning player's main connection (P1) sends one report about once a
 * second (Agile opcode 47 command 16, at most 64 ASCII bytes, room-scoped by the relay, which stamps
 * the sender's relay id; never on the Delta socket) and reads the reports of the same relay room
 * (its exact server token and clan tag). Every report and sample is bounded; there is no timer: the
 * collector calls tick() at its committed world updates.
 *
 * Identity: a report names the sender's account only as a 16-hex SHA-256 digest of the account id
 * salted with the UTC date, the server token and the clan tag (unlinkable across days, arenas and
 * clans; never the raw id, never a nick, tag, skin or colour). Without a logged-in account, the
 * setting, a clan tag, a server token or the digest the source is unavailable (fail closed). Two
 * relay senders with the same digest are one account twice: both are left out and the sample is not
 * complete; a sender with the player's own digest is the player's other tab or device: left out, not
 * complete. Multibox units never report (only P1's collector calls tick).
 *
 * Remote reports are client claims carried by a relay: never official server identity, never
 * cheat-proof. Freshness and ages use the receiver's monotonic clock only; a peer's clock is never
 * read. A report older than STALE_MS, a repeated or older serial, a report of another room, date or
 * relay generation, a malformed one and one that comes sooner than MIN_GAP_MS after the sender's
 * previous one are dropped. No raw account id, token or chat ever reaches the SDK: participant keys
 * are relay ids with the generation and the digest's first 8 hex digits, which the SDK turns into its
 * own opaque tokens. */
interface LmClanFfaEnv {
    /* the monotonic clock (performance.now) */
    mono(): number;
    /* the relay room the earning player registered (application.lastSentServerToken and
     * lastSentClanTag); null: no server token or no clan tag */
    room(): Readonly<{ server: string; clan: string }> | null;
    /* the logged-in Agar.io account id ('' for a guest: no identity) */
    account(): string;
    /* the player opted in (the clanTrophyReports setting) */
    optedIn(): boolean;
    /* sends one report payload as Agile command 16; false: not sent (no Agile relay) */
    send(payload: string): boolean;
    /* lower-case SHA-256 hex of text; a rejection means no identity */
    digest(text: string): Promise<string>;
    /* the ready Agile connection from the transport owner (the relay wrapper's getRelayState): the relay
     * generation and room registration its reports are stamped with; 0 and 0 without one. A change ends the
     * roster at the next tick, before any report of the new connection arrives */
    link?(): Readonly<{ gen: number; seq: number }>;
}
/* the earning player's facts at a committed update: life number of the collector, committed mass,
 * when the world update was committed and the own row of the last board of this life (rank 0: none) */
interface LmClanFfaLocal {
    readonly life: number;
    readonly eligible: boolean;
    readonly mass: number;
    readonly worldAt: number;
    readonly rank: number;
    readonly listed: number;
    readonly rankAt: number;
}
/* one sample for the adapter (the 'clan' observation without its kind); keys and data are reused
 * buffers, valid until the next tick */
interface LmClanFfaSample {
    readonly mode: string;
    readonly scope: string;
    readonly serial: number;
    readonly t: number;
    readonly complete: boolean;
    readonly keys: readonly string[];
    readonly data: readonly number[];
}
interface LmClanFfaStats {
    received: number;
    accepted: number;
    dropped: number;
    sent: number;
    samples: number;
    roster: number;
}
interface LmClanFfaSource {
    /* the tracked day began (date MM-DD UTC) or ended; stop forgets everything */
    start(date: string): void;
    stop(): void;
    /* one Agile command 16 of the relay room: the relay's sender id and the wrapper's relay generation
     * and room sequence (waveRelayGen, waveRoomSeq) */
    receive(senderPid: number, payload: string, relayGen: number, roomSeq: number): void;
    /* a committed world update of the earning life: a new sample (about once a second), null (none
     * due) or false (unavailable: no opt-in, account, room, relay or digest) */
    tick(local: LmClanFfaLocal): LmClanFfaSample | null | false;
    stats(): LmClanFfaStats;
}
interface LmClanFfaApi {
    readonly version: 1;
    readonly command: 16;
    readonly mode: string;
    create(env: LmClanFfaEnv): LmClanFfaSource;
}
const LMClanFfa: LmClanFfaApi = (function () {
    'use strict';
    /* a sample (and the report) at most once per SAMPLE_MS; reports from one sender at least
     * MIN_GAP_MS apart; a remote member older than STALE_MS leaves the sample; at most ROSTER_MAX
     * remote senders per room and generation */
    const SAMPLE_MS = 1000, MIN_GAP_MS = 400, STALE_MS = 5000, ROSTER_MAX = 31, RANK_FRESH_MS = 2000, LISTED_MAX = 99;
    const MODE = 'agario.ffa', SALT = 'lm-clan-ffa/1|';
    /* c1.<room 8 hex>.<account 16 hex>.<serial>.<life>.<flags>.<mass>.<rank>.<listed> (base 36 numbers but rank and listed) */
    const REPORT = /^c1\.([0-9a-f]{8})\.([0-9a-f]{16})\.([0-9a-z]{1,7})\.([0-9a-z]{1,6})\.([0-7])\.([0-9a-z]{1,6})\.([0-9]{1,2})\.([0-9]{1,2})$/;
    interface Peer {
        key: string;
        digest: string;
        serial: number;
        life: number;
        flags: number;
        mass: number;
        rank: number;
        listed: number;
        at: number;
    }
    function create(env: LmClanFfaEnv): LmClanFfaSource {
        const st: LmClanFfaStats = { received: 0, accepted: 0, dropped: 0, sent: 0, samples: 0, roster: 0 };
        const peers = new Map<number, Peer>();
        const keys: string[] = [], data: number[] = [];
        let date = '', on = false;
        /* the identity of the current (date, server, clan, account): its room hash and account digest,
         * made asynchronously once per change (want: the wanted key; idKey: the key they belong to) */
        let want = '', idKey = '', roomHash = '', acct = '', pending = 0;
        /* the relay generation and room sequence of the roster; scope epoch: changes with them */
        let gen = -1, seqOfRoom = -1, epoch = 0;
        /* own reports: serial; samples: serial per scope, the last sample time */
        let serial = 0, sampleSerial = 0, sampleScope = '', lastSample = -Infinity;
        function reset(): void { peers.clear(); st.roster = 0; epoch++; }
        /* JAN6-R03: the source became unavailable (no opt-in, account, clan tag or server token): the roster,
         * the identity (also one being made) and the relay link are forgotten and the scope ends, so a return
         * needs a fresh identity and fresh reports (a new scope: no hold bridges the gap). Once per period */
        function unavailable(): false {
            if (want || idKey || peers.size || gen !== -1) {
                want = ''; idKey = ''; roomHash = ''; acct = ''; pending++;
                gen = -1; seqOfRoom = -1;
                reset();
            }
            return false;
        }
        function identity(room: Readonly<{ server: string; clan: string }>, account: string): boolean {
            const k = date + '|' + room.server + '|' + room.clan + '|' + account;
            if (k === idKey && roomHash && acct) return true;
            if (k !== want) {
                want = k;
                roomHash = ''; acct = '';
                reset();
                const p = ++pending, base = SALT + date + '|' + room.server + '|' + room.clan;
                Promise.all([env.digest(base), env.digest(base + '|' + account)]).then(function (h) {
                    if (p !== pending || want !== k) return;
                    const r = String(h[0]), a = String(h[1]);
                    if (!/^[0-9a-f]{64}$/.test(r) || !/^[0-9a-f]{64}$/.test(a)) return;
                    roomHash = r.slice(0, 8); acct = a.slice(0, 16); idKey = k;
                }, function () { /* no digest: no identity, the source stays unavailable */ });
            }
            return false;
        }
        function receive(senderPid: number, payload: string, relayGen: number, roomSeq: number): void {
            if (!on) return;
            st.received++;
            const m = typeof payload === 'string' && payload.length <= 64 ? REPORT.exec(payload) : null;
            if (!m || !(senderPid > 0) || (senderPid >>> 0) !== senderPid || !roomHash || m[1] !== roomHash) { st.dropped++; return; }
            const g = (relayGen >>> 0) || 0, rs = (roomSeq >>> 0) || 0;
            /* another relay connection or room registration: the roster starts again */
            if (g !== gen || rs !== seqOfRoom) { gen = g; seqOfRoom = rs; reset(); }
            const now = env.mono(), digest = m[2] as string;
            const sSerial = parseInt(m[3] as string, 36), life = parseInt(m[4] as string, 36), flags = +(m[5] as string);
            const mass = parseInt(m[6] as string, 36), rank = +(m[7] as string), listed = +(m[8] as string);
            if (!(sSerial >= 1) || !(life >= 1) || !(mass <= 1e9) || listed > LISTED_MAX || rank > listed) { st.dropped++; return; }
            let p = peers.get(senderPid);
            if (p && p.digest !== digest) { peers.delete(senderPid); p = undefined; }
            if (p) {
                /* a duplicate or replayed report, or a burst */
                if (sSerial <= p.serial || now - p.at < MIN_GAP_MS) { st.dropped++; return; }
            } else {
                if (peers.size >= ROSTER_MAX) {
                    for (const [pid, q] of peers) if (now - q.at > STALE_MS) peers.delete(pid);
                    if (peers.size >= ROSTER_MAX) { st.dropped++; return; }
                }
                p = { key: 'p' + senderPid.toString(36) + 'g' + g.toString(36) + 'r' + rs.toString(36) + 'a' + digest.slice(0, 8), digest, serial: 0, life: 0, flags: 0, mass: 0, rank: 0, listed: 0, at: 0 };
                peers.set(senderPid, p);
            }
            p.serial = sSerial; p.life = life; p.flags = flags; p.mass = mass; p.rank = rank; p.listed = listed; p.at = now;
            st.accepted++;
            st.roster = peers.size;
        }
        function tick(local: LmClanFfaLocal): LmClanFfaSample | null | false {
            if (!on) return false;
            const room = env.room(), account = env.account();
            if (!env.optedIn() || !room || !room.server || !room.clan || !account) return unavailable();
            /* a relay reconnect or a new room registration seen by the transport owner: the roster starts again
             * now, not only when the next report of the new connection arrives */
            if (typeof env.link === 'function') {
                const l = env.link(), lg = (l.gen >>> 0) || 0, ls = (l.seq >>> 0) || 0;
                if (lg !== gen || ls !== seqOfRoom) { gen = lg; seqOfRoom = ls; reset(); }
            }
            if (!identity(room, account)) return false;
            const now = env.mono();
            if (now - lastSample < SAMPLE_MS) return null;
            lastSample = now;
            const rankFresh = local.rank > 0 && local.rank <= local.listed && local.listed <= LISTED_MAX && now - local.rankAt <= RANK_FRESH_MS;
            const flags = 1 | (local.eligible ? 2 : 0) | 4;
            const mass = Math.max(0, Math.min(1e9, Math.floor(local.mass)));
            const report = 'c1.' + roomHash + '.' + acct + '.' + (++serial).toString(36) + '.' + Math.max(1, local.life).toString(36) + '.' + flags + '.' +
                mass.toString(36) + '.' + (rankFresh ? local.rank : 0) + '.' + (rankFresh ? local.listed : 0);
            let sent = false;
            try { sent = env.send(report); } catch (e) { sent = false; }
            if (sent) st.sent++;
            /* the sample: the earning player first, then every fresh sender of this room, but the
             * duplicated accounts */
            keys.length = 0; data.length = 0;
            keys.push('');
            data.push(0, flags, mass, Math.max(0, Math.min(86400000, Math.round(now - local.worldAt))), rankFresh ? local.rank : 0,
                rankFresh ? Math.max(0, Math.round(now - local.rankAt)) : 0, rankFresh ? local.listed : 0);
            let complete = sent;
            const count = new Map<string, number>();
            for (const p of peers.values()) if (now - p.at <= STALE_MS) count.set(p.digest, (count.get(p.digest) || 0) + 1);
            for (const p of peers.values()) {
                const age = Math.max(0, Math.round(now - p.at));
                if (age > STALE_MS) continue;
                if (p.digest === acct || (count.get(p.digest) || 0) > 1) { complete = false; continue; }
                keys.push(p.key);
                data.push(p.life, p.flags, p.mass, age, p.rank, p.rank ? age : 0, p.listed);
            }
            const scope = 'r' + roomHash + 'e' + epoch;
            if (scope !== sampleScope) { sampleScope = scope; sampleSerial = 0; }
            st.samples++;
            return { mode: MODE, scope, serial: ++sampleSerial, t: now, complete, keys, data };
        }
        return Object.freeze({
            start(d: string): void {
                if (on && d === date) return;
                on = true; date = d;
                want = ''; idKey = ''; roomHash = ''; acct = ''; pending++;
                gen = -1; seqOfRoom = -1; lastSample = -Infinity;
                reset();
            },
            stop(): void {
                on = false; date = '';
                want = ''; idKey = ''; roomHash = ''; acct = ''; pending++;
                reset();
            },
            receive,
            tick,
            stats: (): LmClanFfaStats => ({ ...st })
        });
    }
    return Object.freeze({ version: 1 as const, command: 16 as const, mode: MODE, create });
})();
