/* LMexpress/addons/Voicechat.user.js (vanilla agar.io voice button) opens the same talky.io room as
 * Legend Mod's #VoiceBtn: its server token is Legend Mod's (createServerToken, toLong, awsRegions)
 * and its room name is the #VoiceBtn formula. node developers/tests/voicechat.js */
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const V = require(path.join(root, 'LMexpress', 'addons', 'Voicechat.user.js'));
const src = read('LMexpress/addons/Voicechat.user.js');
let fail = 0;
const check = (name, ok) => { console.log((ok ? 'ok   ' : 'FAIL ') + name); if (!ok) fail++; };

/* the engine's codec, taken from runtime-globals.js as it is */
const rg = read('LMexpress/engine/core/boot/runtime-globals.js');
const codec = rg.slice(rg.indexOf('const ranges = ['), rg.indexOf('];', rg.indexOf('const awsRegions = [')) + 2);
const E = vm.runInNewContext(codec + '\n({ ranges, toLong, awsRegions })');
check('regions are the engine regions that pack', JSON.stringify(V.REGIONS) === JSON.stringify(E.awsRegions.slice(0, E.ranges[0] + 1)));
check('ranges are the engine ranges', JSON.stringify(V.RANGES) === JSON.stringify(E.ranges));
const ws = 'wss://web-arenas-live-v25-0.agario.miniclippt.com/eu-central-1/18-195-3-77?party_id=ABC123';
check('packed arena token', V.serverToken(ws) === E.toLong([3, 18, 195, 3, 77]).toString(36).padStart(7, '0'));
check('a region that does not pack keeps the arena address', V.serverToken('wss://web-arenas-live-v25-0.agario.miniclippt.com/eu-north-1/1-2-3-4') === 'wss://web-arenas-live-v25-0.agario.miniclippt.com/eu-north-1/1-2-3-4');
check('no socket yet: empty token', V.serverToken('') === '');
/* createServerToken still has the regexes the script copies */
const sk = read('LMexpress/engine/core/app/app-skins.js');
check('engine arena regex unchanged', /(?:this\.)?ws\.match\(\/web-arenas-live-v25-0\\\.agario\\\.miniclippt\\\.com\\\/\(\.\+\)\\\/\(\\d\+-\\d\+-\\d\+-\\d\+\)\/\)/.test(sk) && src.includes('ws.match(/web-arenas-live-v25-0\\.agario\\.miniclippt\\.com\\/(.+)\\/(\\d+-\\d+-\\d+-\\d+)/)'));
/* #VoiceBtn formula in event-bindings.js */
const eb = read('LMexpress/modules/boot/event-bindings.js');
check('#VoiceBtn formula unchanged', eb.includes("encode(currentIP2 + '\\n' + pass2)") && eb.includes('for (var i = 0; i < 16; i++)') && eb.includes("'lm-' + hex") && eb.includes("'https://talky.io/' + window.semiurl2"));
check('https only, no talky.io page injection', !/http:\/\//.test(src) && !/@match\s+https:\/\/talky\.io/.test(src));
check('update address is the public path', /@updateURL\s+https:\/\/jimboy3100\.github\.io\/LMexpress\/addons\/Voicechat\.user\.js/.test(src) && /@downloadURL\s+https:\/\/jimboy3100\.github\.io\/LMexpress\/addons\/Voicechat\.user\.js/.test(src));

(async () => {
    const tok = V.serverToken(ws), tag = 'LC';
    const want = 'lm-' + crypto.createHash('sha256').update(tok + '\n' + tag).digest('hex').slice(0, 32);
    check('password tag room = lm- + 32 hex of SHA-256(token \\n tag)', (await V.roomName(tok, tag)) === want);
    check('no tag: the room is the token', (await V.roomName(tok, '')) === tok);
    /* a token that is a whole server address (a region the short token cannot pack) is hashed: as the room name it was a broken talky.io link */
    const wss = 'wss://live-arena-xyz.agar.io:443';
    const wssRoom = await V.roomName(wss, '');
    check('no tag, a whole server address as token: hashed into lm-<32 hex>, not a broken URL', /^lm-[0-9a-f]{32}$/.test(wssRoom) && wssRoom === 'lm-' + require('crypto').createHash('sha256').update(wss + '\n').digest('hex').slice(0, 32));
    check('the in-game voice button uses the same plain-token rule', /pass2 === '' && \/\^\[A-Za-z0-9\._-\]\+\$\/\.test\(currentIP2\)/.test(require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'LMexpress', 'modules', 'boot', 'event-bindings.js'), 'utf8')));
    /* voice-chat.js: the mic toggle "off" stops the speech recognition, and a result arriving after it is not sent to team chat */
    {
        const vsrc = read('LMexpress/modules/voice/voice-chat.js');
        const handlers = {}, sent = [], css = {}; let rec;
        const $ = (sel) => { const o = { mousedown() { return o; }, append() { return o; }, val() { return o; }, blur() { return o; }, change() { return o; }, length: 0,
            css(k, v) { if (v !== undefined) css[sel] = v; return o; },
            click(fn) { if (fn) handlers[sel] = fn; else if (handlers[sel]) handlers[sel](); return o; } }; return o; };
        class SR { constructor() { rec = this; this.l = {}; this.aborted = 0; } addEventListener(t, fn) { this.l[t] = fn; } start() {} stop() {} abort() { this.aborted++; } }
        const win = { $, SpeechRecognition: SR, application: { sendChatMessage: (op, m) => sent.push(m) }, lmT: (k) => k, toastr: { info() {}, warning() {} } };
        const doc = { getElementById: (id) => id === 'message-box' ? {} : null, body: {} };
        new Function('window', 'document', 'localStorage', '$', 'MutationObserver', 'toastr', vsrc)(win, doc, { getItem: () => null, setItem() {} }, $, function () {}, win.toastr);
        const say = (t) => rec.l.result({ results: { item: () => ({ item: () => ({ transcript: t }) }) } });
        handlers['.voice-start']();
        say('hello');
        check('mic on: a result goes to team chat', sent.length === 1 && /hello$/.test(sent[0]) && css['.voice-start'] === 'green');
        handlers['.voice-start']();
        check('mic off: the running recognition is aborted and the button colour reset', rec.aborted === 1 && !win.voiceStarted && css['.voice-start'] === '' && css['#VoiceBtn1'] === '');
        say('words said after turning the mic off');
        check('mic off: a late result is not sent to team chat', sent.length === 1);
    }
    console.log(fail ? fail + ' failed' : 'all passed');
    process.exit(fail ? 1 : 0);
})();
