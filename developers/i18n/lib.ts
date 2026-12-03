/*
 * Shared helpers for the i18n tools (build.js, todo.js, merge.js, convert.js, scan.js, the tests).
 * Plain Node, no dependencies.
 */
'use strict';
import fs = require('fs');
import path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const SRC = path.join(__dirname, 'src');

/* Index + 1 = the number Legend Mod stores in localStorage 'languagemod' (Choose Language list). */
type LanguageCode = 'en' | 'el' | 'es' | 'bg' | 'fr' | 'ar' | 'zh' | 'ru' | 'de' | 'tr' | 'pl' | 'nl' | 'pt' | 'id' | 'ja' | 'it';
const CODES: LanguageCode[] = ['en', 'el', 'es', 'bg', 'fr', 'ar', 'zh', 'ru', 'de', 'tr', 'pl', 'nl', 'pt', 'id', 'ja', 'it'];
/* Canonical i18n/src row schema; metadata (including allowEmpty) is not a language. */
type TranslationEntry = { en: string } & Partial<Record<LanguageCode, string | null>> & Record<string, unknown>;
type TranslationAreas = Record<string, Record<string, TranslationEntry>>;
const NAMES = {
    en: 'English', el: 'Ελληνικά', es: 'Español', bg: 'Български', fr: 'Français', ar: 'العربية',
    zh: '繁體中文', ru: 'Русский', de: 'Deutsch', tr: 'Türkçe', pl: 'Polski', nl: 'Nederlands', pt: 'Português (Brasil)', id: 'Bahasa Indonesia', ja: '日本語', it: 'Italiano'
};
/* old file names: languages/LanguagePack<Name>.js */
const PACK_NAMES = {
    en: 'English', el: 'Greek', es: 'Spanish', bg: 'Bulgarian', fr: 'French', ar: 'Arabic',
    zh: 'TraditionalChinese', ru: 'Russian', de: 'German', tr: 'Turkish', pl: 'Polish', nl: 'Dutch', pt: 'Portuguese', id: 'Indonesian', ja: 'Japanese', it: 'Italian'
};

/* camelCase name from the first words of an English text ("Connect to server" -> connectToServer) */
function slug(en: unknown, fallback?: unknown): string {
    const words = String(en).replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').match(/[A-Za-z0-9]+/g) || [];
    const w = words.slice(0, 4).map((x, i) => {
        x = x.toLowerCase();
        return i ? x.charAt(0).toUpperCase() + x.slice(1) : x;
    }).join('');
    if (!w || /^[0-9]/.test(w)) return String(fallback || 'text').replace(/[^A-Za-z0-9_]/g, '');
    return w;
}

/* fields of a src entry that are not languages ("global": old global var name, "note": for translators) */
const isLang = (f: string): boolean => (CODES as readonly string[]).indexOf(f) >= 0;

function orderEntry(e: Record<string, unknown>): Record<string, unknown> {
    const o: Record<string, unknown> = {};
    Object.keys(e).filter((f) => !isLang(f)).sort().forEach((f) => { o[f] = e[f]; });
    CODES.forEach((c) => { o[c] = e[c] == null ? '' : e[c]; });
    Object.keys(e).filter((f) => !isLang(f) && !(f in o)).forEach((f) => { o[f] = e[f]; });
    return o;
}

function areaFiles(): string[] {
    return fs.readdirSync(SRC).filter((f) => /^[a-z0-9-]+\.json$/.test(f)).sort();
}

/* every area: { area: { key: entry } } in file-name order */
function readAll(): TranslationAreas {
    const all: TranslationAreas = {};
    areaFiles().forEach((f) => {
        /* The existing canonical JSON schema is checked by tests/i18n.js. Keep its parse behaviour. */
        all[f.replace(/\.json$/, '')] = JSON.parse(fs.readFileSync(path.join(SRC, f), 'utf8'));
    });
    return all;
}

function serializeArea(obj: Record<string, Record<string, unknown>>): string {
    const o: Record<string, Record<string, unknown>> = {};
    Object.keys(obj).forEach((k) => { o[k] = orderEntry(obj[k]); });
    return JSON.stringify(o, null, 2) + '\n';
}

function writeArea(area: string, obj: Record<string, Record<string, unknown>>): void {
    fs.writeFileSync(path.join(SRC, area + '.json'), serializeArea(obj));
}

/* Site areas (site.json, site-<page>.json) each go to their own languages/lm-<area>-<code>.js, the
 * rest to lm-<code>.js: a web page loads the shared site texts and its own, not the mod's ~2000. */
/* the key prefix of an area: site-index -> site.index. (core.json also holds the old un-prefixed lmT keys) */
/* packs.json (the old LanguagePack variables) uses pack.* */
const areaPrefix = (area: string): string => (area === 'packs' ? 'pack.' : area.replace(/-/g, '.') + '.');
const isSiteArea = (area: string): boolean => area === 'site' || area.indexOf('site-') === 0;

/* the parts of a text that must stay the same in every language */
function placeholders(input: unknown): string[] {
    let s = String(input || '');
    const out: string[] = [];
    (s.match(/\{[A-Za-z0-9_]+\}/g) || []).forEach((x) => out.push(x));
    (s.match(/%@|%[a-z_]+%|%[sdi]\b/g) || []).forEach((x) => out.push(x));
    (s.match(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b/g) || []).forEach((x) => out.push(x.toLowerCase()));
    (s.match(/\$\{[^}]*\}/g) || []).forEach((x) => out.push(x));
    return out.sort();
}

export = { ROOT, SRC, CODES, NAMES, PACK_NAMES, slug, isLang, orderEntry, areaFiles, readAll, serializeArea, writeArea, isSiteArea, areaPrefix, placeholders };
