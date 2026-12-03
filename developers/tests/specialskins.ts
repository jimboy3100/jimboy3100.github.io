/* The 10 s special-effect skin heartbeat (repeatSendingSpecialSkins in ogario/ogario.v4.js), taken
 * from the source: what it sends, for which nick, and how often it reads the nick box.
 * node developers/tests/specialskins.js */
'use strict';
import vm = require('vm');
import sourcePaths = require('./lib/source-paths');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
const a = src.indexOf('\nfunction repeatSendingSpecialSkins() {'), b = src.indexOf('\n}\n', a);
if (a < 0 || b < 0) { console.log('FAIL repeatSendingSpecialSkins not found'); process.exit(1); }
let failed = 0;
const check = (name: string, ok: boolean): void => { console.log((ok ? 'ok   ' : 'FAIL ') + name); if (!ok) failed++; };

interface RunOpts {
    stored: string;
    nick: string;
    tag: string;
    last: string;
    hidden?: boolean;
    pro?: string;
    cool?: unknown[];
}

function run(o: RunOpts) {
    const reads: Record<string, number> = { nick: 0, clantag: 0 };
    const sent: string[] = [], animated: string[] = [];
    const box: Record<string, string> = { '#nick': o.nick, '#clantag': o.tag };
    const ctx: {
        document: { hidden: boolean };
        localStorage: { getItem(): string };
        $: (sel: string) => { val(): string };
        application: { lastSentNick: string; sendSocket3Info(k: string, v: string): void };
        SpecialEffectPlayers: Record<string, string>;
        animateCustomSkin(n: string, t: string): void;
        clanTagLc: string;
        proLicenceUID: string | undefined;
        tempAnimatedCoolArray: unknown[];
        window?: unknown;
    } = {
        document: { hidden: !!o.hidden },
        localStorage: { getItem: () => o.stored },
        $: (sel) => ({ val: () => { reads[sel.slice(1)]++; return box[sel]; } }),
        application: { lastSentNick: o.last, sendSocket3Info: (k, v) => sent.push(k + ':' + v) },
        SpecialEffectPlayers: {},
        animateCustomSkin: (n, t) => animated.push(n + ':' + t),
        clanTagLc: 'ZZX', proLicenceUID: o.pro, tempAnimatedCoolArray: o.cool || [],
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(src.slice(a, b + 2) + '\nrepeatSendingSpecialSkins();', ctx);
    return { reads, sent, animated, players: ctx.SpecialEffectPlayers, last: ctx.application.lastSentNick };
}
let r = run({ stored: 'Fire', nick: 'me?', tag: 'ZZX', last: '' });
check('clan nick with ?: effect sent, animated for the nick', r.sent.join() === 'spfc:Fire' && r.animated.join() === 'me?:Fire' && r.players['me?'] === 'Fire' && r.last === 'me?');
check('the nick box is read once per tick', r.reads.nick === 1);
r = run({ stored: 'Fire', nick: 'other', tag: 'ZZX', last: 'old' });
check('no licence, no ? nick: nothing sent', r.sent.length === 0 && r.animated.length === 0);
r = run({ stored: 'Byzantium', nick: 'x', tag: '', last: 'old' });
check('Byzantium: sent, kept under the last sent nick', r.sent.join() === 'spfc:Byzantium' && r.players.old === 'Byzantium' && r.animated.join() === 'x:Byzantium');
r = run({ stored: 'null', nick: 'me?', tag: 'ZZX', last: '' });
check('stored "null": nothing sent, the nick box not read', r.sent.length === 0 && r.reads.nick === 0);
r = run({ stored: 'Fire', nick: 'me?', tag: 'ZZX', last: '', hidden: true });
check('hidden tab: nothing', r.sent.length === 0 && r.reads.nick === 0);
r = run({ stored: 'Cool1', nick: 'p', tag: '', last: '', pro: 'uid', cool: [] });
check('licence: sent', r.sent.join() === 'spfc:Cool1' && r.last === 'p');
console.log(failed ? failed + ' FAILED' : 'all special skin heartbeat checks passed');
process.exit(failed ? 1 : 0);
