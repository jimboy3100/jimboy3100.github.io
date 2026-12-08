/* Gives a test's vm context the real translation runtime (window.lmT, window.LMi18n) with the built
 * texts of languages/lm-en.js (+ one other language), so modules loaded in a vm show the same texts
 * as in the game.
 *
 *   const i18n = require('./lib/i18n-env');
 *   i18n(ctx);            English
 *   i18n(ctx, 'el');      Greek (English stays the fallback); ctx.LMi18n.setLang('fr') switches later
 *   i18n.t('modules.x.y') the English text of a key (for assertions), i18n.t(key, vars, 'el')
 *
 * The runtime runs in its own small sandbox (no real DOM needed); only lmT and LMi18n are handed over.
 * Languages loaded later through setLang are read from the checkout synchronously. */
'use strict';
import fs = require('fs');
import vm = require('vm');
import path = require('path');

interface I18nLibMod {
    CODES: readonly string[];
}

interface I18nRuntimeObj {
    setLang(code: string | number): void;
    lang?(): string;
    num?(): string;
    codes?: string[];
    has?(k: string, lang?: string): boolean;
    [key: string]: unknown;
}
interface I18nScriptNode {
    src?: string;
    onerror?: (() => void) | null | undefined;
    onload?: (() => void) | null | undefined;
    setAttribute(): void;
}
type I18nVars = Record<string, string | number> | Array<string | number> | string | number | null;
interface I18nSandbox {
    console: Console;
    localStorage: {
        getItem(k: string): string | null;
        setItem(k: string, v: string): void;
        removeItem(k: string): void;
    };
    window?: I18nSandbox;
    location?: { hash: string; search: string; href: string };
    navigator?: { language: string };
    addEventListener?: () => void;
    setTimeout?: () => number;
    clearTimeout?: () => void;
    document?: {
        currentScript: null;
        readyState: string;
        body: null;
        documentElement: { setAttribute(): void };
        querySelectorAll: () => unknown[];
        createElement: () => { setAttribute(): void };
        head: { appendChild(s: I18nScriptNode): void };
    };
    lmT?: (key: string, vars?: I18nVars) => string;
    LMi18n?: I18nRuntimeObj;
}
interface I18nTargetCtx {
    lmT?: (key: string, vars?: I18nVars) => string;
    LMi18n?: I18nRuntimeObj;
    window?: I18nTargetCtx;
}

const LANG_DIR = path.join(__dirname, '..', '..', '..', 'languages');
const read = (f: string): string => fs.readFileSync(path.join(LANG_DIR, f), 'utf8');

function sandbox(code?: string): I18nSandbox {
    const store: Record<string, string> = {
        languagemod: String((require('../../i18n/lib.js') as I18nLibMod).CODES.indexOf(code || '') + 1 || 1)
    };
    const sb: I18nSandbox = {
        console,
        localStorage: {
            getItem: (k: string) => (k in store ? store[k] : null),
            setItem: (k: string, v: string) => { store[k] = String(v); },
            removeItem: (k: string) => { delete store[k]; }
        }
    };
    sb.window = sb;
    /* the runtime also reads a language passed in the address (#lm=) and the browser's language */
    sb.location = { hash: '', search: '', href: 'https://www.legendmod.ml/play.html' };
    sb.navigator = { language: 'en-US' };
    sb.addEventListener = function () { };
    /* the loader arms a per-attempt timeout; files load synchronously here, so it never fires */
    sb.setTimeout = () => 1;
    sb.clearTimeout = function () { };
    sb.document = {
        currentScript: null,
        readyState: 'complete',
        body: null,
        documentElement: { setAttribute() { } },
        querySelectorAll: () => [],
        /* setLang of a language not loaded yet: run its file from the checkout at once */
        createElement: () => ({ setAttribute() { } }),
        head: {
            appendChild(s: I18nScriptNode) {
                const m = /languages\/(lm-[a-z]+\.js)/.exec(s.src || '');
                /* like a page: the file runs, then its load (or error) event */
                if (m && fs.existsSync(path.join(LANG_DIR, m[1]))) { vm.runInContext(read(m[1]), sb, { filename: m[1] }); if (s.onload) s.onload(); }
                else if (s.onerror) s.onerror();
            }
        }
    };
    vm.createContext(sb);
    vm.runInContext(read('lm-en.js'), sb, { filename: 'lm-en.js' });
    if (code && code !== 'en') vm.runInContext(read('lm-' + code + '.js'), sb, { filename: 'lm-' + code + '.js' });
    vm.runInContext(read('lm-i18n.js'), sb, { filename: 'lm-i18n.js' });
    return sb;
}

function installBase(ctx: I18nTargetCtx, code?: string): I18nRuntimeObj {
    const sb = sandbox(code || 'en');
    ctx.lmT = sb.lmT!;
    ctx.LMi18n = sb.LMi18n!;
    if (ctx.window && ctx.window !== ctx) { ctx.window.lmT = sb.lmT!; ctx.window.LMi18n = sb.LMi18n!; }
    return sb.LMi18n!;
}

/* text of a key outside any module context */
const cache: Record<string, I18nSandbox> = {};
const install = Object.assign(installBase, {
    t(key: string, vars?: I18nVars, code?: string): string {
        const lang = code || 'en';
        if (!cache[lang]) cache[lang] = sandbox(lang);
        return cache[lang].lmT!(key, vars);
    }
});

export = install;
