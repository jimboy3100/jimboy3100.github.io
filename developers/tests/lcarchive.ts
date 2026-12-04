/* Archived Legend Clan sources (#114 AG): the generated JavaScript of quarantine/server-side/server-side/lc
 * (node/modules/players.js, chrome/background.js, web/client.js, from their .ts) against what the
 * JavaScript before them did (fixtures/diff-lcarchive.json, recorded by fixtures/record-differential.js
 * from the Git blobs; no git and no old code here), with the synthetic stand-ins of lib/differential.js.
 * The registry's deliberate difference is checked on its own: records without an id or object data and
 * the id "__proto__" are rejected with a TypeError and leave the registry empty.
 * node developers/tests/lcarchive.js */
'use strict';
import fs = require('fs');
import path = require('path');
import differential = require('./lib/differential');

const ROOT = path.join(__dirname, '..', '..');
const LC = 'quarantine/server-side/server-side/lc/';
let fail = 0;
const check = (n: string, c: unknown, info?: unknown): void => {
    console.log((c ? 'ok   ' : 'FAIL ') + n + (c || info === undefined ? '' : '  [' + info + ']'));
    if (!c) fail++;
};
interface LcFixture { blobs: Record<string, string>; players: unknown[]; background: unknown[]; client: unknown[] }
const fx = differential.fixture<LcFixture>('diff-lcarchive.json');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, LC + rel), 'utf8');
const players = read('node/modules/players.js'), background = read('chrome/background.js'), client = read('web/client.js');
check('the fixture names the three recorded Git blobs', Object.keys(fx.blobs).length === 3 &&
    Object.keys(fx.blobs).every(p => p.startsWith(LC) && /^[0-9a-f]{40}$/.test(fx.blobs[p])));
function same(name: string, now: readonly unknown[], old: readonly unknown[]): void {
    const bad = old.map((o, i) => JSON.stringify(now[i]) === JSON.stringify(o) ? -1 : i).filter(i => i >= 0);
    check(name + ': ' + old.length + ' observations equal the old JavaScript', old.length > 0 && now.length === old.length && !bad.length,
        now.length !== old.length ? now.length + ' vs ' + old.length : 'first difference at ' + bad[0]);
}
same('players.js update/list (ids, records, mutation, order)', differential.lcPlayersObservations(players), fx.players);
same('background.js onInstalled, storage and rule callbacks', differential.lcBackgroundObservations(background), fx.background);
same('client.js connect, socket events, callbacks and send', differential.lcClientObservations(client), fx.client);
for (const bad of differential.lcRejectedStates()) {
    const r = differential.lcRegistry(players);
    let name = '';
    try { r.update(bad); } catch (e: unknown) { name = (e as Error).name; }
    check('players.js rejects ' + JSON.stringify(bad) + ' with a TypeError and keeps the registry empty', name === 'TypeError' && r.list() === '{}', name + ' ' + r.list());
}
console.log(fail ? fail + ' failed' : 'lcarchive ok');
process.exitCode = fail ? 1 : 0;
