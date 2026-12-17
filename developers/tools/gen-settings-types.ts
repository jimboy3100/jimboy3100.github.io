#!/usr/bin/env node
/* Writes developers/types/settings.generated.d.ts:
 *   interface LmSettingsValues (one property per gameplay setting) from LM_SETTINGS_DEFAULTS (its type)
 *   and LM_SETTINGS_SCHEMA (choices become a union, range / owner a comment) in
 *   LMexpress/engine/core/settings/map-settings.js;
 *   type LmThemeValues (one property per theme value, the type of defaultSettings) from LM_THEME_DEFAULTS
 *   (its type) and LM_THEME_SCHEMA (choices become a union, [min, max, step] / color a comment) in
 *   LMexpress/engine/core/settings/theme-presets.js. A type alias, not an interface: it stays assignable
 *   to Record<string, unknown> and to LmThemeByName (config.d.ts).
 *   node developers/tools/gen-settings-types.js           write the file
 *   node developers/tools/gen-settings-types.js --check   exit 1 when the file is stale
 * typecheck.js runs the check. Only the part of map-settings.js from defaultmapsettings to the end
 * of LM_SETTINGS_SCHEMA runs (plain data, nothing else of the page is needed), and of theme-presets.js
 * only the five top-level statements graphicMenus, indicatorMenus, defaultSettings, LM_THEME_DEFAULTS and
 * LM_THEME_SCHEMA (the file has other top-level code with side effects, so the pinned compiler is required). */
'use strict';
import fs = require('fs');
import path = require('path');
import vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');
const SRC_REL = 'LMexpress/engine/core/settings/map-settings.js';
const THEME_REL = 'LMexpress/engine/core/settings/theme-presets.js';
const THEME_VARS = ['graphicMenus', 'indicatorMenus', 'defaultSettings', 'LM_THEME_DEFAULTS', 'LM_THEME_FONTS', 'LM_THEME_SCHEMA'];
const OUT_REL = 'developers/types/settings.generated.d.ts';
const SRC = path.join(ROOT, SRC_REL);
const OUT = path.join(ROOT, OUT_REL);

type TsCompiler = typeof import('typescript');
interface SourceAstMod {
    loadCompiler(): TsCompiler;
    sourceAst(ts: TsCompiler, text: string, fileName: string): import('typescript').SourceFile;
    variableDecl(ts: TsCompiler, sf: import('typescript').SourceFile, name: string): import('typescript').VariableDeclaration;
    variableStatement(ts: TsCompiler, d: import('typescript').VariableDeclaration, name: string): import('typescript').VariableStatement;
}
interface SettingRule {
    choices?: unknown[];
    owner?: string;
    range?: unknown;
    alias?: string;
    color?: boolean;
}
interface SettingsReadOpt {
    read?: ((rel: string) => string) | undefined;
}
interface SettingsVmContext {
    window: Record<string, unknown>;
    _d?: Record<string, unknown>;
    _s?: Record<string, SettingRule>;
    _td?: Record<string, unknown>;
    _ts?: Record<string, SettingRule | unknown[]>;
}

function load(opt?: SettingsReadOpt): { D: Record<string, unknown>; S: Record<string, SettingRule> } {
    const read = opt && typeof opt.read === 'function' ? opt.read : (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const s = read(SRC_REL);
    let snippet = '';
    let ts: TsCompiler | null = null;
    try { ts = (require('../tests/lib/source-ast.js') as SourceAstMod).loadCompiler(); } catch (_) { }
    if (ts) {
        const ast = require('../tests/lib/source-ast.js') as SourceAstMod;
        const sf = ast.sourceAst(ts, s, SRC_REL);
        const a = ast.variableStatement(ts, ast.variableDecl(ts, sf, 'defaultmapsettings'), 'defaultmapsettings');
        const d = ast.variableStatement(ts, ast.variableDecl(ts, sf, 'LM_SETTINGS_DEFAULTS'), 'LM_SETTINGS_DEFAULTS');
        const b = ast.variableStatement(ts, ast.variableDecl(ts, sf, 'LM_SETTINGS_SCHEMA'), 'LM_SETTINGS_SCHEMA');
        if (a.parent !== sf || d.parent !== sf || b.parent !== sf || !(a.end <= d.getStart(sf) && d.end <= b.getStart(sf))) {
            throw new Error('gen-settings-types: settings scope/order changed in ' + SRC_REL);
        }
        snippet = s.slice(a.getStart(sf), b.end);
    } else {
        if (opt && typeof opt.read === 'function') throw new Error('gen-settings-types: pinned TypeScript compiler required for candidate reads');
        const a = s.indexOf('var defaultmapsettings = {'), at = s.indexOf('var LM_SETTINGS_SCHEMA = Object.freeze({');
        const b = at < 0 ? -1 : s.indexOf('\n});', at);
        if (a < 0 || at < a || b < 0) throw new Error('gen-settings-types: defaultmapsettings / LM_SETTINGS_SCHEMA not found in ' + SRC);
        snippet = s.slice(a, b + 4);
    }
    const ctx: SettingsVmContext = { window: {} };
    vm.createContext(ctx);
    vm.runInContext(snippet + '\nthis._d = LM_SETTINGS_DEFAULTS; this._s = LM_SETTINGS_SCHEMA;', ctx, { timeout: 1000 });
    return { D: ctx._d || {}, S: ctx._s || {} };
}

/* the theme defaults and schema: only THEME_VARS of theme-presets.js run, each a top-level statement, in that order */
function loadTheme(opt?: SettingsReadOpt): { D: Record<string, unknown>; S: Record<string, SettingRule | unknown[]> } {
    const read = opt && typeof opt.read === 'function' ? opt.read : (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const s = read(THEME_REL);
    let ts: TsCompiler | null = null;
    try { ts = (require('../tests/lib/source-ast.js') as SourceAstMod).loadCompiler(); } catch (_) { }
    if (!ts) throw new Error('gen-settings-types: the pinned TypeScript compiler is required to read ' + THEME_REL);
    const tsc: TsCompiler = ts;
    const ast = require('../tests/lib/source-ast.js') as SourceAstMod;
    const sf = ast.sourceAst(tsc, s, THEME_REL);
    let end = 0;
    const parts = THEME_VARS.map((name) => {
        const st = ast.variableStatement(tsc, ast.variableDecl(tsc, sf, name), name);
        if (st.parent !== sf || st.getStart(sf) < end) throw new Error('gen-settings-types: theme scope/order changed in ' + THEME_REL + ' (' + name + ')');
        end = st.end;
        return s.slice(st.getStart(sf), st.end);
    });
    const ctx: SettingsVmContext = { window: {} };
    vm.createContext(ctx);
    vm.runInContext(parts.join('\n') + '\nthis._td = LM_THEME_DEFAULTS; this._ts = LM_THEME_SCHEMA;', ctx, { timeout: 1000 });
    return { D: ctx._td || {}, S: ctx._ts || {} };
}

/* the TypeScript type of a default (boolean, number or string; anything else throws), or the union of its choices */
function valueType(k: string, v: unknown, choices: unknown): string {
    const t = typeof v;
    if (t !== 'boolean' && t !== 'number' && t !== 'string') throw new Error('gen-settings-types: ' + k + ' has a ' + t + ' default');
    return Array.isArray(choices) ? choices.map((c) => typeof c === 'string' && c.indexOf("'") >= 0 ? JSON.stringify(c) : JSON.stringify(c).replace(/"/g, "'")).join(' | ') : t;
}
function propKey(k: string): string {
    return /^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k);
}

function render(opt?: SettingsReadOpt): string {
    const { D, S } = load(opt);
    const lines = [
        '/* Generated by developers/tools/gen-settings-types.js from LM_SETTINGS_DEFAULTS and LM_SETTINGS_SCHEMA',
        ' * (LMexpress/engine/core/settings/map-settings.js) and from LM_THEME_DEFAULTS and LM_THEME_SCHEMA',
        ' * (LMexpress/engine/core/settings/theme-presets.js). Do not edit: run node developers/tools/gen-settings-types.js. */',
        'interface LmSettingsValues {'
    ];
    for (const k of Object.keys(D)) {
        const r = S[k] || {};
        const t = valueType(k, D[k], r.choices);
        const note = [r.owner ? 'owner ' + r.owner : '', r.range ? 'range ' + JSON.stringify(r.range) : '', r.alias ? 'alias ' + r.alias : ''].filter(Boolean).join(', ');
        lines.push('    ' + propKey(k) + ': ' + t + ';' + (note ? ' /* ' + note + ' */' : ''));
    }
    lines.push('}', '');
    const theme = loadTheme(opt);
    lines.push('/* the theme values (LM_THEME_DEFAULTS, LM_THEME_SCHEMA), the type of defaultSettings: a type alias (implicit',
        ' * index signature, assignable to Record<string, unknown> and LmThemeByName), not an interface */',
        'type LmThemeValues = {');
    for (const k of Object.keys(theme.D)) {
        const r = theme.S[k];
        const range = Array.isArray(r) ? r : null, rule: SettingRule = r && !Array.isArray(r) && typeof r === 'object' ? r : {};
        const note = range ? 'range ' + JSON.stringify(range) : rule.color ? 'color' : '';
        lines.push('    ' + propKey(k) + ': ' + valueType(k, theme.D[k], rule.choices) + ';' + (note ? ' /* ' + note + ' */' : ''));
    }
    lines.push('};', '');
    return lines.join('\n');
}

function main(): void {
    /* Prepare declarations from the canonical TS candidates before the strict
     * classic build. --check still independently reads the published JS. */
    const fromSource = process.argv.includes('--from-source');
    if (fromSource && process.argv.includes('--check')) throw Error('--from-source is a write mode');
    const text = fromSource ? (() => {
        const classic = require('./build-typescript.js') as typeof import('./build-typescript');
        const ts = classic.loadCompiler();
        return render({ read: rel => {
            if (rel !== SRC_REL && rel !== THEME_REL) return fs.readFileSync(path.join(ROOT, rel), 'utf8');
            const source = rel.replace(/\.js$/, '.ts');
            return classic.compileClassic(ts, fs.readFileSync(path.join(ROOT, source), 'utf8'), source);
        } });
    })() : render();
    if (process.argv.includes('--check')) {
        const stale = check();
        console.log(stale || 'settings types ok');
        process.exit(stale ? 1 : 0);
    }
    fs.writeFileSync(OUT, text);
    console.log('wrote ' + path.relative(ROOT, OUT));
}
/* '' when settings.generated.d.ts matches the schema, else what to run */
function check(opt?: SettingsReadOpt): string {
    const read = opt && typeof opt.read === 'function' ? opt.read : (rel: string) => (fs.existsSync(path.join(ROOT, rel)) ? fs.readFileSync(path.join(ROOT, rel), 'utf8') : '');
    const cur = read(OUT_REL).replace(/\r\n/g, '\n');
    return cur === render(opt) ? '' : 'settings types STALE: run node developers/tools/gen-settings-types.js (developers/types/settings.generated.d.ts)';
}
const api = { render, check };
Object.assign(module.exports, api);
if (require.main === module) main();
export = api;
