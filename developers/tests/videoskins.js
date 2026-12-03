// Unit check of the video skins scheduler (lmVideoSkinRegistry in ogario.v4.js): one play()
// in flight per URL with backoff, URL keys that cannot collide, eviction that leaves nothing
// behind and stops the tick, and one volume owner per shared video element.
// Usage: node developers/tests/videoskins.js
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = require('./lib/source-paths');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const src = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
const start = src.indexOf('function lmVideoSkinRegistry(');
const end = src.indexOf('\n}\n', start);
if (start < 0 || end < 0) throw new Error('lmVideoSkinRegistry not found in ogario.v4.js');
const code = src.slice(start, end + 3);

let failed = 0;
function check(name, ok) {
    console.log((ok ? 'ok   ' : 'FAIL ') + name);
    if (!ok) failed++;
}
const flush = () => new Promise((r) => setImmediate(r));

function fakeVideo(url) {
    const v = {
        url, paused: true, ended: false, readyState: 0, volume: 0, currentTime: 0, plays: 0, freed: false,
        next: null,
        play() {
            v.plays++;
            return new Promise((res, rej) => { v.next = { res: () => { v.paused = false; res(); }, rej }; });
        },
        pause() { v.paused = true; },
        removeAttribute() { v.freed = true; },
        load() { }
    };
    return v;
}

function setup(o) {
    o = o || {};
    const t = { now: 1000, videos: [], freed: [], cellsCalls: 0, timers: 0, cleared: 0, ready: {} };
    t.top5 = o.top5 || [];
    t.cells = o.cells || [];
    t.own = o.own || { nick: 'me', skinURL: '' };
    t.settings = Object.assign({ music2: true, proportional: false, level: 1 }, o.settings);
    const ctx = vm.createContext({ Map, Set, Math, String });
    vm.runInContext(code, ctx);
    t.reg = vm.runInContext('lmVideoSkinRegistry', ctx)({
        now: () => t.now,
        createVideo: (url, onReady) => { const v = fakeVideo(url); t.videos.push(v); t.ready[url] = onReady; return v; },
        onFree: (url) => t.freed.push(url),
        startTimer: () => { t.timers++; return t.timers; },
        clearTimer: () => { t.cleared++; },
        top5: () => t.top5,
        /* a real cell always has targetNick (the name packets set); nick is only filled where the name is laid out */
        cells: () => { t.cellsCalls++; return t.cells.map((c) => ('targetNick' in c ? c : Object.assign({ targetNick: c.nick }, c))); },
        own: () => t.own,
        settings: () => t.settings,
        mixVol: (v) => v
    });
    return t;
}
const near = (a, b) => Math.abs(a - b) < 1e-6;

(async function () {
    /* 1. play(): never before the media can play, once while in flight, not again once playing */
    {
        const t = setup();
        for (let i = 0; i < 50; i++) { t.reg.draw('u.mp4', 'p'); t.now += 16; }
        const v = t.videos[0];
        check('one element per URL for 50 frames', t.videos.length === 1);
        check('no play() before readyState 3', v.plays === 0);
        v.readyState = 3;
        for (let i = 0; i < 50; i++) { t.reg.draw('u.mp4', 'p'); t.now += 16; }
        check('readyState 3 (not only 4) starts playback, one play() in flight for 50 frames', v.plays === 1);
        v.next.res(); await flush();
        for (let i = 0; i < 50; i++) { t.reg.draw('u.mp4', 'p'); t.now += 16; }
        check('no play() per frame once playing (currentTime still 0)', v.plays === 1);
        check('isPlaying: !paused and readyState >= 3 even at currentTime 0', t.reg.isPlaying(v) === true);
        v.readyState = 2;
        check('isPlaying false while buffering', t.reg.isPlaying(v) === false);
        v.readyState = 3;
        v.pause();
        t.reg.draw('u.mp4', 'p');
        check('a paused video resumes on the next draw', v.plays === 2);
    }
    /* 2. a refused play() waits with backoff; media readiness or a user gesture cut it short */
    {
        const t = setup();
        t.reg.draw('u.mp4', 'p');
        const v = t.videos[0];
        v.readyState = 4;
        t.reg.draw('u.mp4', 'p');
        v.next.rej(new Error('NotAllowedError')); await flush();
        for (let i = 0; i < 10; i++) { t.now += 16; t.reg.draw('u.mp4', 'p'); }
        check('no retry within the 250 ms backoff', v.plays === 1);
        t.now += 100; t.reg.draw('u.mp4', 'p');
        check('one retry after the backoff', v.plays === 2);
        v.next.rej(new Error('NotAllowedError')); await flush();
        t.now += 300; t.reg.draw('u.mp4', 'p');
        check('second backoff is longer (500 ms)', v.plays === 2);
        t.reg.kick(); t.reg.draw('u.mp4', 'p');
        check('a click/key/touch allows an immediate retry', v.plays === 3);
        v.next.rej(new Error('AbortError')); await flush();
        t.reg.draw('u.mp4', 'p');
        check('still backing off after the gesture retry failed', v.plays === 3);
        t.ready['u.mp4'](); t.reg.draw('u.mp4', 'p');
        check('canplay allows an immediate retry', v.plays === 4);
        check('backoff is capped at 8 s', t.reg.backoff(1) === 250 && t.reg.backoff(30) === 8000);
    }
    /* 3. keys: a "|" in a URL or nick cannot make two players share state */
    {
        const t = setup();
        t.reg.draw('a|b', 'c');
        t.reg.draw('a', 'b|c');
        check('URL "a|b" + nick "c" and URL "a" + nick "b|c" are separate', t.videos.length === 2 &&
            t.reg.state('a|b').nicks.has('c') && !t.reg.state('a|b').nicks.has('b|c') &&
            t.reg.state('a').nicks.has('b|c') && !t.reg.state('a').nicks.has('c'));
    }
    /* 4. eviction: pause after 3 s, free after 60 s with all state, the tick stops when empty */
    {
        const t = setup({ top5: [{ nick: 'p', mass: 5000 }] });
        t.reg.draw('u.mp4', 'p');
        t.reg.draw('w.mp4', 'q');
        const v = t.videos[0];
        v.paused = false; v.readyState = 4;
        check('one tick timer for all videos', t.timers === 1 && t.reg.running());
        t.now += 3500; t.reg.draw('w.mp4', 'q'); t.reg.tick();
        check('a video not drawn for 3 s is paused', v.paused === true);
        t.now += 58000; t.reg.draw('w.mp4', 'q'); t.reg.tick();
        check('a video not drawn for 60 s is freed with its state', v.freed && t.freed.indexOf('u.mp4') >= 0 &&
            t.reg.state('u.mp4') === undefined && t.reg.size() === 1);
        check('nick still in the top 5 does not keep a timer alive for a freed video', t.timers === 1 && t.cleared === 0);
        t.now += 61000; t.reg.tick();
        check('the tick stops when nothing is left', t.reg.size() === 0 && t.cleared === 1 && !t.reg.running());
        t.reg.draw('u.mp4', 'p');
        check('drawing again recreates the element and restarts the tick', t.videos.length === 3 && t.timers === 2 && t.reg.running());
    }
    /* 5. one volume owner: nicks sharing a URL do not fight over element.volume */
    {
        const t = setup({ top5: [{ nick: 'p', mass: 30000 }, { nick: 'q', mass: 30000 }], cells: [{ nick: 'p' }] });
        t.reg.draw('u.mp4', 'p');
        t.reg.draw('u.mp4', 'q');
        const v = t.videos[0];
        for (let i = 0; i < 6; i++) t.reg.tick();
        check('visible top-5 nick keeps full volume although another nick of the URL is out of view', near(v.volume, 1));
        t.top5 = [{ nick: 'q', mass: 30000 }];
        t.cells = [{ nick: 'q' }];
        t.reg.tick();
        check('a nick that left the top 5 does not mute the current one', near(v.volume, 1));
        check('the nick that left the top 5 is dropped', !t.reg.state('u.mp4').nicks.has('p'));
        t.cells = [];
        t.reg.tick();
        check('alone and out of view: fades like before (1 -> 0.88)', near(v.volume, 0.88));
        for (let i = 0; i < 60; i++) t.reg.tick();
        check('fades to 0', v.volume === 0);
        t.top5 = [];
        t.reg.tick();
        check('nobody left in the top 5: silent', v.volume === 0 && t.reg.state('u.mp4').nicks.size === 0);
    }
    /* 6. own nick: own skin URL plays at the level; another nick of the URL cannot lower it */
    {
        const t = setup({ own: { nick: 'me', skinURL: 'u.mp4' }, top5: [{ nick: 'q', mass: 500 }],
            settings: { level: 0.6 } });
        t.reg.draw('u.mp4', 'me');
        t.reg.draw('u.mp4', 'q');
        for (let i = 0; i < 5; i++) t.reg.tick();
        check('own video skin at the sound level', near(t.videos[0].volume, 0.6));
        t.own.skinURL = 'other.mp4';
        t.reg.tick();
        check('own nick with another skin: silent (q is out of view and fades)', t.videos[0].volume < 0.6);
    }
    /* 7. mass-proportional sound, sound of others off */
    {
        const t = setup({ top5: [{ nick: 'p', mass: 240 }], cells: [{ nick: 'p' }], settings: { proportional: true } });
        t.reg.draw('u.mp4', 'p');
        t.reg.tick();
        check('mass 240 -> level * sqrt(100) * 0.01 = 0.1', near(t.videos[0].volume, 0.1));
        t.settings.music2 = false;
        t.reg.tick();
        check('"sound from other\'s video skins" off: silent', t.videos[0].volume === 0);
    }
    /* 8. the visible nicks are collected once per tick, not per URL or per top-5 entry */
    {
        const t = setup({ top5: [{ nick: 'a', mass: 1 }, { nick: 'b', mass: 1 }, { nick: 'c', mass: 1 }],
            cells: [{ nick: 'x' }, { nick: 'y' }] });
        t.reg.draw('1.mp4', 'a'); t.reg.draw('2.mp4', 'b'); t.reg.draw('3.mp4', 'c');
        t.reg.tick();
        check('one cells scan per tick for 3 URLs', t.cellsCalls === 1);
        for (let i = 0; i < 100; i++) t.reg.draw('1.mp4', 'a');
        check('no cells scan in the draw path', t.cellsCalls === 1);
        const t2 = setup({ own: { nick: 'me', skinURL: 'u.mp4' } });
        t2.reg.draw('u.mp4', 'me'); t2.reg.tick();
        check('no cells scan when only the own skin plays', t2.cellsCalls === 0);
    }
    /* 9. own cells (isPlayerCell) do not count as "in view" for the other nick of the same name */
    {
        const t = setup({ top5: [{ nick: 'p', mass: 1 }], cells: [{ nick: 'p', isPlayerCell: true }] });
        t.reg.draw('u.mp4', 'p');
        t.videos[0].volume = 0.5;
        t.reg.tick();
        check('player cells are not counted as visible others', near(t.videos[0].volume, 0.38));
    }
    /* 10. MB-R05 multibox: the controlled player owns the sound (lmVideoSkinOwn, the env's own());
     *     the other players of ours are muted at once, not faded or played as others */
    {
        const okAt = src.indexOf('function lmVideoSkinOwn(');
        const okSrc = src.slice(okAt, src.indexOf('\n}\n', src.indexOf('function lmVideoSkinOwn(')) + 3);
        const w = { multiboxPlayerEnabled: null, spects: [] };
        const octx = vm.createContext({ window: w, ogarcopythelb: { nick: 'me', skinURL: 'p1.mp4' },
            profiles: [{ nick: 'me', skinURL: 'p1.mp4' }, { nick: 'two', skinURL: 'p2.mp4' }, { nick: 'three', skinURL: 'p3.mp4' }],
            getActiveSpect: (n) => w.spects.find((s) => s.number === n && s.player !== false) || null,
            lmMbProfileIdx: (sp) => sp.slotId - 1 });
        let own = null;
        try { vm.runInContext(okSrc, octx); own = vm.runInContext('lmVideoSkinOwn', octx); } catch (e) { }
        check('lmVideoSkinOwn exists', typeof own === 'function');
        if (typeof own === 'function') {
            const u2 = { number: 1, slotId: 2, player: true, nick: 'two' }, u3 = { number: 2, slotId: 3, player: true, nick: 'three' };
            w.spects.push(u2, u3, { number: 16, player: false, nick: 'tile' });
            let o = own();
            check('P1 controlled: P1 owns, the units are muted', o.nick === 'me' && o.skinURL === 'p1.mp4' && !o.unit &&
                o.others.join() === 'two,three');
            w.multiboxPlayerEnabled = 2;
            o = own();
            check('P3 controlled: its sent nick and its profile skin own, P1 and P2 muted', o.nick === 'three' && o.skinURL === 'p3.mp4' &&
                o.unit === u3 && o.others.indexOf('me') >= 0 && o.others.indexOf('two') >= 0 && o.others.indexOf('three') < 0 && o.others.indexOf('tile') < 0);
            w.multiboxPlayerEnabled = 7;
            o = own();
            check('a controlled unit that is gone: P1 owns', o.nick === 'me' && o.skinURL === 'p1.mp4' && !o.unit);
            w.multiboxPlayerEnabled = 2;
            octx.profiles.length = 2;
            o = own();
            /* MB-R05 (7.1): the unit is controlled, not P1: no fallback to P1's video */
            check('a controlled unit without a profile owns it, no skin; P1 muted', o.nick === 'three' && o.skinURL === '' &&
                o.unit === u3 && o.slot === 3 && o.others.indexOf('me') >= 0);
        }
        /* the registry: P3 controlled; P1 (top 5, its cells in view) and P2 share nothing with it */
        const U3 = { id: 'u3' }, U2 = { id: 'u2' };
        const t = setup({ own: { nick: 'three', skinURL: 'p3.mp4', unit: U3, others: ['me', 'two'] },
            top5: [{ nick: 'me', mass: 30000 }, { nick: 'two', mass: 30000 }, { nick: 'three', mass: 30000 }],
            cells: [{ nick: 'me', isPlayerCell: true }, { nick: 'two', isPlayerCell: true, _lmOwner: U2 }], settings: { level: 0.6 } });
        t.reg.draw('p1.mp4', 'me'); t.reg.draw('p2.mp4', 'two'); t.reg.draw('p3.mp4', 'three');
        t.videos[0].volume = 0.6; t.videos[1].volume = 0.6;
        t.reg.tick();
        check('controlled unit\'s video at the sound level', near(t.videos[2].volume, 0.6));
        check('P1 and an unfocused unit: muted at once (no double sound while fading)', t.videos[0].volume === 0 && t.videos[1].volume === 0);
        /* the controlled unit's cells count as in view (other owned cells do not) */
        const t2 = setup({ own: { nick: 'x', skinURL: '', unit: U3, others: [] }, top5: [{ nick: 'three', mass: 30000 }, { nick: 'two', mass: 30000 }],
            cells: [{ nick: 'three', isPlayerCell: true, _lmOwner: U3 }, { nick: 'two', isPlayerCell: true, _lmOwner: U2 }] });
        t2.reg.draw('a.mp4', 'three'); t2.reg.draw('b.mp4', 'two');
        t2.videos[1].volume = 0.5;
        t2.reg.tick();
        check('the controlled unit\'s cells are in view', near(t2.videos[0].volume, 1));
        check('another unit\'s cells are not', near(t2.videos[1].volume, 0.38));
    }
    /* 11. MB-R05 (handoff 7.1 / 7.2): P1's sound follows the skin it draws now (not the spawn skin in
     *     ogarcopythelb.skinURL), and draws are told apart by whose cell they are (the slot
     *     lmMultiboxRingPlayer gives cell-model.js), not by nick */
    {
        check('cell-model.js passes the cell\'s player slot to checkVideos',
            /checkVideos\(node2, this\.targetNick, [^)]*lmMultiboxRingPlayer\(this\)/.test(src));
        const okAt = src.indexOf('function lmVideoSkinOwn(');
        const okSrc = src.slice(okAt, src.indexOf('\n}\n', src.indexOf('function lmVideoSkinOwn(')) + 3);
        /* the renderer's key: the cell's own URL, else its nick's skin (customSkinsMap) */
        const app = { selectedProfile: 0, mbSlots: [0, 1], customSkinsMap: {},
            customSkinKey(nick, color, skin) { return skin && /^https?:/.test(skin) ? skin : (this.customSkinsMap[nick] || null); },
            checkSkinURL: (u) => u.trim(), _lmSkinCacheKey: (u) => u };
        const lm = { playerCells: [] };
        const w = { multiboxPlayerEnabled: null, spects: [], legendmod: lm, application: app };
        const octx = vm.createContext({ window: w, ogarcopythelb: { nick: 'me', skinURL: 'https://s/old.mp4' },
            profiles: [{ nick: 'me', skinURL: 'https://s/new.mp4' }, { nick: 'me', skinURL: 'https://s/p2.mp4' }],
            getActiveSpect: (n) => w.spects.find((s) => s.number === n && s.player !== false) || null,
            lmMbProfileIdx: (p) => (p === lm ? app.mbSlots[0] : app.mbSlots[p.slotId - 1]),
            lmMbUnitValid: (sp) => !sp._lmRemoved && w.spects.indexOf(sp) >= 0 });
        let own = null;
        try { vm.runInContext(okSrc, octx); own = vm.runInContext('lmVideoSkinOwn', octx); } catch (e) { }
        if (typeof own === 'function') {
            /* P1's live cell took the new profile skin mid-life (_lmRefreshP1ProfileSkin) */
            lm.playerCells.push({ targetNick: 'me', skin: 'https://s/new.mp4', _lmProfileSkin: true });
            app.customSkinsMap.me = 'https://s/old.mp4';
            let o = own();
            check('P1 new profile skin mid-life: the drawn skin owns, not the spawn skin', o.skinURL === 'https://s/new.mp4' && o.slot === 1);
            /* a skinless profile: the refresh cleared the nick skin, the cell draws none */
            lm.playerCells[0] = { targetNick: 'me', skin: null, _lmProfileSkin: false };
            delete app.customSkinsMap.me;
            o = own();
            check('P1 skinless profile: the old spawn skin is not preferred', o.skinURL === '');
            /* a special skin by nick (the dancer): the cell draws it, it stays P1's */
            app.customSkinsMap.me = 'https://s/dance.mp4';
            check('P1 skin by nick (special skin): what the cell draws', own().skinURL === 'https://s/dance.mp4');
            /* not alive: the profile skin, not the spawn skin */
            lm.playerCells.length = 0;
            check('P1 without live cells: its profile skin', own().skinURL === 'https://s/new.mp4');
            /* P2 (same nick as P1) controlled, P3 removed */
            const u2 = { number: 1, slotId: 2, player: true, nick: 'me', getOwnPlayerCells: () => [{ targetNick: 'me', skin: 'https://s/p2.mp4', _lmProfileSkin: true }] };
            const u3 = { number: 2, slotId: 3, player: true, nick: 'gone', _lmRemoved: true };
            w.spects.push(u2, u3);
            w.multiboxPlayerEnabled = 1;
            o = own();
            check('P2 controlled (same nick as P1): its skin, slot 2; P1\'s skin among the muted', o.unit === u2 && o.slot === 2 &&
                o.skinURL === 'https://s/p2.mp4' && o.otherUrls.indexOf('https://s/new.mp4') >= 0 && o.otherUrls.indexOf('https://s/p2.mp4') < 0);
            check('a removed unit is none of ours', o.others.indexOf('gone') < 0);
            w.multiboxPlayerEnabled = 2;
            o = own();
            check('focus on a removed unit: P1 owns', o.slot === 1 && !o.unit && o.skinURL === 'https://s/new.mp4');
        } else check('lmVideoSkinOwn loads', false);

        const L = 0.6;
        /* P1 swaps skin mid-life: the next tick silences the old video */
        {
            const t = setup({ own: { nick: 'me', skinURL: 'old.mp4', slot: 1, others: [], otherUrls: [] }, settings: { level: L } });
            t.reg.draw('old.mp4', 'me', 1); t.reg.tick();
            check('P1\'s drawn skin at the sound level', near(t.videos[0].volume, L));
            t.own.skinURL = 'new.mp4';
            t.now += 16; t.reg.draw('new.mp4', 'me', 1); t.reg.tick();
            check('after a mid-life swap the old one is muted, the new one audible', t.videos[0].volume === 0 && near(t.videos[1].volume, L));
        }
        /* P2 / P3 with the same nick, distinct URLs: only the controlled one */
        {
            const t = setup({ own: { nick: 'dup', skinURL: 'b.mp4', slot: 3, others: ['dup'], otherUrls: ['a.mp4'] },
                top5: [{ nick: 'dup', mass: 30000 }], settings: { level: L } });
            t.reg.draw('a.mp4', 'dup', 2); t.reg.draw('b.mp4', 'dup', 3);
            t.videos[0].volume = 0.5;
            t.reg.tick();
            check('same nick, two of our players: only the controlled one sounds', t.videos[0].volume === 0 && near(t.videos[1].volume, L));
            /* focus moves to P2: P3 silent at the next tick */
            t.own.slot = 2; t.own.skinURL = 'a.mp4'; t.own.otherUrls = ['b.mp4'];
            t.now += 16; t.reg.draw('a.mp4', 'dup', 2); t.reg.draw('b.mp4', 'dup', 3); t.reg.tick();
            check('focus switch: the next tick swaps the sound', near(t.videos[0].volume, L) && t.videos[1].volume === 0);
            /* a slot no longer drawn (P2 died) goes silent after the idle time */
            t.now += 3100; t.reg.tick();
            check('the controlled player\'s skin not drawn for 3 s: silent', t.videos[0].volume === 0);
        }
        /* P1 / P2 on one URL: one element, one volume */
        {
            const t = setup({ own: { nick: 'two', skinURL: 's.mp4', slot: 2, others: ['me'], otherUrls: ['s.mp4'] }, settings: { level: L } });
            t.reg.draw('s.mp4', 'me', 1); t.reg.draw('s.mp4', 'two', 2); t.reg.tick();
            check('P1 and P2 on one URL: one element at the sound level', t.videos.length === 1 && near(t.videos[0].volume, L));
        }
        /* another player with our nick (slot 0): their own player, not guessed to be us */
        {
            const t = setup({ own: { nick: 'me', skinURL: 'mine.mp4', slot: 1, others: [], otherUrls: [] },
                top5: [{ nick: 'me', mass: 30000 }], cells: [{ nick: 'me' }], settings: { level: L } });
            t.reg.draw('theirs.mp4', 'me', 0); t.reg.tick();
            check('a non-owned player with our nick: the other-player rule (top 5, in view)', near(t.videos[0].volume, L));
            t.settings.music2 = false; t.reg.tick();
            check('... and silent with other players\' sound off', t.videos[0].volume === 0);
        }
        /* an inactive player of ours: silent on its own, and its URL drawn by someone else too */
        {
            const t = setup({ own: { nick: 'two', skinURL: 'p2.mp4', slot: 2, others: ['me'], otherUrls: ['p1.mp4'] },
                top5: [{ nick: 'me', mass: 30000 }, { nick: 'x', mass: 30000 }], cells: [{ nick: 'me' }, { nick: 'x' }], settings: { level: L } });
            t.reg.draw('p1.mp4', 'me', 1); t.reg.tick();
            check('an inactive own draw alone makes no sound', t.videos[0].volume === 0);
            t.reg.draw('p1.mp4', 'x', 0); t.reg.draw('p1.mp4', 'me', 0); t.reg.tick();
            check('a URL of an inactive player of ours stays muted when another cell draws it', t.videos[0].volume === 0);
        }
        /* P2 closed and reopened as another unit with another skin: the old observation gives no sound */
        {
            const t = setup({ own: { nick: 'two', skinURL: 'old2.mp4', slot: 2, others: [], otherUrls: [] }, settings: { level: L } });
            t.reg.draw('old2.mp4', 'two', 2); t.reg.tick();
            t.own.skinURL = 'new2.mp4';
            t.now += 100; t.reg.tick();
            check('a reopened slot does not inherit the old unit\'s video sound', t.videos[0].volume === 0);
        }
        /* an old two-argument caller: unknown, nick rules as before */
        {
            const t = setup({ own: { nick: 'me', skinURL: 'u.mp4', slot: 1, others: [], otherUrls: [] } });
            t.reg.draw('u.mp4', 'me'); t.reg.tick();
            check('the old two-argument API keeps the nick rule', near(t.videos[0].volume, 1) && t.reg.state('u.mp4').nicks.has('me'));
        }
    }
    /* 12. VID-1: a cell whose name is not laid out (Hide names / auto-hide names: nick '') is still in view
     *     by its targetNick, the name the draw registers the video under */
    {
        const t = setup({ top5: [{ nick: 'p', mass: 30000 }], cells: [{ nick: '', targetNick: 'p' }] });
        t.reg.draw('u.mp4', 'p', 0);
        for (let i = 0; i < 4; i++) t.reg.tick();
        check('Hide names on: a top-5 player in view keeps the sound of their video skin', near(t.videos[0].volume, 1));
        t.cells = [{ nick: 'p', targetNick: '' }];
        t.reg.tick();
        check('a stale laid-out nick of a cell that lost its name does not count as in view', near(t.videos[0].volume, 0.88));
    }
    /* 13. CM-1: "Keep video skins' proportions" (videoDestorted) covers the cell at the video's aspect
     *     ratio (it swapped the axes: a 16:9 video 2y wide, 3.56y high); off stretches it to the square */
    {
        const vs = src.indexOf('if (vidElement && (vidElement.videoWidth > 0 || vidElement.width > 0)) {');
        const veMatch = vs > 0 ? /\}\s*catch \(eVidDraw\)/.exec(src.slice(vs)) : null;
        const ve = veMatch ? vs + veMatch.index : -1;
        check('cell-model.js video skin draw found', vs > 0 && ve > vs);
        const drawVid = (on, vw, vh) => {
            const calls = [];
            const dctx = vm.createContext({ defaultmapsettings: { videoDestorted: on }, vidElement: { videoWidth: vw, videoHeight: vh, width: 0 },
                style: { clip() {}, drawImage: (...a) => calls.push(a.slice(1)) }, y: 50, cell: { x: 100, y: 200 } });
            vm.runInContext('(function () {' + src.slice(vs, ve) + '}).call(cell)', dctx);
            return calls.length === 1 ? calls[0].map((n) => Math.round(n * 100) / 100).join() : 'calls ' + calls.length;
        };
        check('on, 16:9: drawn 2y x 16/9 wide and 2y high, centred (cropped left and right)', drawVid(true, 1920, 1080) === '11.11,150,177.78,100');
        check('on, 9:16: 2y wide and 2y x 16/9 high, centred (cropped top and bottom)', drawVid(true, 1080, 1920) === '50,111.11,100,177.78');
        check('on, square video: the square', drawVid(true, 500, 500) === '50,150,100,100');
        check('off: stretched to the square (unchanged)', drawVid(false, 1920, 1080) === '50,150,100,100');
    }
    /* 14. PX-17: frameClock lazy decoded-frame observer, seek/emptied invalidation, free cleanup */
    {
        const t = setup();
        t.reg.draw('clk.mp4', 'p');
        const v = t.videos[0];
        const ev = {};
        let nextCid = 10;
        const canceled = [], pendingCbs = {};
        v.currentSrc = 'clk.mp4';
        v.seeking = false;
        v.addEventListener = (k, fn) => { (ev[k] = ev[k] || []).push(fn); };
        v.removeEventListener = (k, fn) => { if (ev[k]) ev[k] = ev[k].filter((x) => x !== fn); };
        v.requestVideoFrameCallback = (cb) => { const id = ++nextCid; pendingCbs[id] = cb; return id; };
        v.cancelVideoFrameCallback = (id) => { canceled.push(id); delete pendingCbs[id]; };
        const c1 = t.reg.frameClock('clk.mp4', v);
        const c2 = t.reg.frameClock('clk.mp4', v);
        const s0 = c1 && c1.serial;
        const firstId = c1 && c1.id;
        pendingCbs[firstId]();
        const delivered = c1 && c1.presented === true && c1.serial === s0 + 1 && c1.id !== firstId;
        ev.seeking[0]();
        const seekCleared = c1.presented === false && canceled.includes(c1.id === null ? nextCid : -1);
        pendingCbs[firstId] && pendingCbs[firstId]();
        t.now += 70000;
        t.reg.tick();
        check('PX-17: frameClock deduplicates watches, advances serial on frame, resets on seek, and cleans up on idle free',
            c1 === c2 && delivered && seekCleared && !ev.seeking.length && !t.reg.frameClock('clk.mp4', v));
    }
    console.log(failed ? failed + ' FAILED' : 'all video skins checks passed');
    process.exit(failed ? 1 : 0);
})();
