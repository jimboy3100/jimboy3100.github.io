/* Game Over card Share / Download match card / invite link and the ?ref= pages, with the real code:
 * the match card drawing (_lmRenderMatchCard, 1200x630 PNG with the game's numbers), the card's
 * buttons and invite line in the card HTML, the invite link built from the nick, and the ?ref=
 * scripts of index.html and play.html (only a valid name is stored).
 * node developers/tests/gameovershare.js */
'use strict';
import fs = require('fs');
import vm = require('vm');
import path = require('path');
import sourcePaths = require('./lib/source-paths');
import sourceAst = require('./lib/source-ast');
const { readSource: _lmReadSource } = sourcePaths;

const root = path.join(__dirname, '..', '..');
const main = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
/* the code of ogario.v4.js by symbol name (lib/source-ast.ts) */
const mainAst = sourceAst.symbols(main, 'ogario.v4.js');
const cut = (a: string, b: string): string => { const i = main.indexOf(a), j = main.indexOf(b, i); if (i < 0 || j < 0) throw new Error('not found in ogario.v4.js: ' + a); return main.slice(i, j); };
let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };

/* 1. the match card: drawn on a 1200x630 canvas with the game's numbers, handed over as a PNG */
{
  const texts: string[] = [];
  const grad = { addColorStop() { } };
  const ctx2d = new Proxy<Record<string | symbol, unknown>>({ fillText(t: unknown) { texts.push(String(t)); }, createLinearGradient() { return grad; } }, {
    get(t, k) { return k in t ? t[k] : function () { }; }, set(t, k, v) { t[k] = v; return true; }
  });
  let canvas: { width?: number; height?: number; getContext(): unknown; toBlob(cb: (b: { size: number }) => void, ty: string): void } | null = null, type = '';
  const doc = { createElement() { canvas = { getContext: () => ctx2d, toBlob(cb, ty) { type = ty; cb({ size: 1 }); } }; return canvas; } };
  const lmT = (k: string): string => k;
  const ctx: {
    document: typeof doc;
    window: { lmT: typeof lmT };
    lmT: typeof lmT;
    Math: Math;
    String: StringConstructor;
    mc: string;
    u: Record<string, number>;
    fmtMass(m: number): string;
    fmtTime(s: number): string;
    cb?: (b: { size: number }, c: unknown) => void;
  } = { document: doc, window: { lmT }, lmT, Math, String, mc: '#01d9cc',
    u: { highestMass: 1234, topPosition: 2, timeTotal: 65, playersEaten: 7, foodEaten: 50, massConsumed: 900, virusesEaten: 1 },
    fmtMass: m => 'M' + m, fmtTime: s => 'T' + s };
  vm.createContext(ctx);
  vm.runInContext(mainAst.span('_lmRenderMatchCard', 'dlCardBtn'), ctx);
  const results: Array<[{ size: number }, unknown]> = [];
  ctx.cb = (b, c) => { results.push([b, c]); };
  vm.runInContext('_lmRenderMatchCard(cb)', ctx);
  const got = results[0] || null;
  const cObj = canvas as { width?: number; height?: number } | null;
  check('match card: 1200 x 630, a PNG blob to the callback', !!got && !!got[0] && got[0].size === 1 && !!cObj && cObj.width === 1200 && cObj.height === 630 && type === 'image/png');
  check('match card: highest mass, best rank, survival time and eliminations drawn', ['M1234', '#2', 'T65', '7'].every(v => texts.includes(v)) || (console.log('   ' + texts.join(' | ')), false));
  check('match card: the site address at the bottom', texts.includes('www.legendmod.ml'));
}

/* 2. the card HTML: Share and Download buttons in the header, the invite line, and their wiring */
{
  const card = cut("'<div id=\"lm-go-share\"", "/* Dismiss helper */");
  check('card: Share (lm-go-share) and Download match card (lm-go-dlcard) buttons with their tooltips', /id="lm-go-share" data-i18n-title="shareStats"/.test(card) && /id="lm-go-dlcard" data-i18n-title="game2.downloadCard"/.test(card));
  check('card: the invite link line (lm-go-reflink, lm-go-refurl) with its Copy label', /id="lm-go-reflink"/.test(card) && /id="lm-go-refurl"/.test(card) && /data-i18n="game2.copy"/.test(card));
  const wire = mainAst.span('shareBtn', 'if(this._gameOverDismissTimer)');
  check('card: Share, Download and invite handlers present', /shareBtn\.addEventListener\s*\('click'/.test(wire) && /dlCardBtn\.addEventListener\s*\('click'/.test(wire) && /refLinkEl\.addEventListener\s*\('click'/.test(wire));
}

/* 3. the invite link: https://www.legendmod.ml/?ref=<nick>, the nick cleaned to letters, digits, _ and - */
{
  const src = cut('            /* Referral / invite link: populate and wire up */', '                refLinkEl.addEventListener(');
  const els: Record<string, { value?: string }> = { 'lm-go-reflink': {}, 'lm-go-refurl': { value: '' } };
  const run = (nick: string): string => {
    const c = vm.createContext({ document: { getElementById: (id: string) => els[id] }, $: () => ({ val: () => nick }), String, Math });
    vm.runInContext(src + '}', c); /* the cut ends inside "if (refLinkEl && refUrlEl) {" */
    return els['lm-go-refurl'].value || '';
  };
  check('invite link from the nick', run(' Ab<c>_d-1 ') === 'https://www.legendmod.ml/?ref=Abc_d-1');
  check('invite link without a nick: a generated player name', /^https:\/\/www\.legendmod\.ml\/\?ref=player\d{5}$/.test(run('')));
}

/* 4. the ?ref= scripts of the home and play pages: a valid name is stored with its time, anything else is not */
['index.html', 'play.html'].forEach(f => {
  const html = fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
  const i = html.indexOf('<!-- ═══ Referral System ═══ -->');
  check(f + ': the referral script is there', i >= 0);
  if (i < 0) return;
  const js = html.slice(html.indexOf('<script>', i) + 8, html.indexOf('</script>', i));
  const run = (search: string) => {
    const store: Record<string, string> = {}, body: Array<{ innerHTML?: string }> = [];
    const c = vm.createContext({ window: { location: { search } }, URLSearchParams, Date, setTimeout() { },
      localStorage: { setItem(k: string, v: string) { store[k] = String(v); } }, lmT: (k: string, o?: { name?: string }) => k + (o ? ':' + o.name : ''),
      document: { createElement: () => ({ style: {}, remove() { } }), body: { appendChild(e: { innerHTML?: string }) { body.push(e); } }, getElementById: () => null, head: { appendChild() { } } } });
    vm.runInContext(js, c);
    return { store, body };
  };
  const ok = run('?ref=Bob_1');
  check(f + ': ?ref=Bob_1 stores the inviter and the time', ok.store.lm_referrer === 'Bob_1' && /^\d+$/.test(ok.store.lm_ref_time));
  check(f + ': an invalid or missing ref stores nothing', Object.keys(run('?ref=<x>').store).length === 0 && Object.keys(run('').store).length === 0);
  if (f === 'index.html') check('index.html: the "Invited by" banner is shown', ok.body.length === 1 && /site\.index\.invitedBy:<strong>Bob_1<\/strong>/.test(ok.body[0].innerHTML || ''));
});
check('the stored inviter is no longer deleted at start', main.indexOf("['lm_referrer', 'lm_ref_time'].forEach(function (k) { localStorage.removeItem(k); })") < 0);

/* one stats screen after a death: agar.io's own stats panel (same game stats) only with the card off
 * and its "Skip stats after death" box off; both callers (showMenu, the Expanding Land death) use it */
{
  const src = mainAst.span('agarStatsAfterDeath');
  const want = (skip: boolean, card: boolean): boolean => vm.runInNewContext('var o = {' + src + '}; o.skipStats = ' + skip + '; o.agarStatsAfterDeath();', { defaultmapsettings: { gameOverStats: card } }) as boolean;
  check('agar.io stats panel: shown only with the card off and Skip stats off', want(false, false) === true && want(false, true) === false && want(true, false) === false && want(true, true) === false);
  check('agar.io stats panel: both death paths ask the same rule', (main.match(/\.agarStatsAfterDeath\(\)/g) || []).length === 2 && !/!\s*(this|application)\s*\.skipStats\s*\)/.test(main));
}

console.log(fail ? fail + ' failed' : 'all game over share checks passed');
process.exit(fail ? 1 : 0);
