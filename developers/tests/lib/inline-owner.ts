/* Test-project adapter to the inline classic region composer of the emitted classic builder
 * (developers/tools/build-typescript.js), not another implementation. A direct TypeScript import of
 * developers/tools would pull a foreign source into this project's explicit inventory (TS6059), so the
 * tests take the composer through this structural require, as lib/source-ast.ts does for the compiler. */
'use strict';

interface InlineRegion {
    output: string;
    source: string;
    scriptOutput: string;
    start: string;
    end: string;
    opening: string;
}
interface Product {
    source: string;
    output: string;
    bytes: string;
}
interface InlineOwner {
    INLINE_CLASSIC_REGIONS: readonly InlineRegion[];
    assertInlineScriptText(js: string, source: string): void;
    replaceInlineClassicRegion(html: string, region: InlineRegion, js: string): string;
    composeInlinePages(regions: readonly InlineRegion[], products: readonly Product[],
        readHtml?: (output: string) => string): Product[];
    inlineRegionBodySpan(html: string, region: InlineRegion): { start: number; end: number };
}

function requireOwner(value: unknown): InlineOwner {
    if (!value || typeof value !== 'object') throw Error('Missing emitted inline owner');
    const r = value as Record<string, unknown>;
    if (!Array.isArray(r['INLINE_CLASSIC_REGIONS']) ||
        ['assertInlineScriptText', 'replaceInlineClassicRegion', 'composeInlinePages', 'inlineRegionBodySpan'].some(k => typeof r[k] !== 'function'))
        throw Error('Incompatible emitted inline owner; rebuild the Node artifacts first');
    return r as unknown as InlineOwner;
}

const inline = requireOwner(require('../../tools/build-typescript.js') as unknown);
const api = { inline };
export = api;
