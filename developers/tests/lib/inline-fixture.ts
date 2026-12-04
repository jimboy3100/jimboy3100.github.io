/* The generated inline scripts of a page, read at their canonical positions through the one region
 * owner (developers/tools/build-typescript.js, by lib/inline-owner.ts), not rediscovered by comments or
 * regexes: tests run the exact bytes the page serves. A stale page (not what the classic build writes
 * from the current .js products) fails here instead of testing old code. */
'use strict';
import assert = require('node:assert/strict');
import fs = require('node:fs');
import path = require('node:path');
import inlineOwner = require('./inline-owner');

type InlineRegion = typeof inlineOwner.inline.INLINE_CLASSIC_REGIONS[number];
interface InlineFixture {
    code: string;
    start: number;
    end: number;
    attributes: Readonly<Record<string, string>>;
}

/* rel: the page path in the repository (the region registry is keyed by it) */
function readInlineFixtures(root: string, rel: string, html: string): ReadonlyMap<string, InlineFixture> {
    const { inline } = inlineOwner;
    const regions: InlineRegion[] = inline.INLINE_CLASSIC_REGIONS.filter(r => r.output === rel);
    assert(regions.length > 0, rel + ': no registered inline regions');
    const products = new Map<string, { source: string; output: string; bytes: string }>();
    for (const r of regions) {
        if (!products.has(r.scriptOutput))
            products.set(r.scriptOutput, { source: r.source, output: r.scriptOutput, bytes: fs.readFileSync(path.join(root, r.scriptOutput), 'utf8') });
    }
    const composed = inline.composeInlinePages(regions, [...products.values()], () => html);
    assert(composed.length === 1 && composed[0].bytes === html, rel + ': stale inline artifact (run node developers/tools/build-typescript.js --write)');
    const fixtures = new Map<string, InlineFixture>();
    for (const region of regions) {
        const span = inline.inlineRegionBodySpan(html, region);
        const attributes: Record<string, string> = {};
        for (const m of region.opening.matchAll(/ ([a-z0-9-]+)="([^"]+)"/g)) attributes[m[1]] = m[2];
        const id = region.start.slice('<!-- '.length, -':start -->'.length);
        assert(!fixtures.has(id), rel + ': duplicate region ' + id);
        fixtures.set(id, { code: html.slice(span.start, span.end), start: span.start, end: span.end, attributes });
    }
    return fixtures;
}

function requiredInline(fixtures: ReadonlyMap<string, InlineFixture>, id: string): InlineFixture {
    const result = fixtures.get(id);
    assert(result, 'Missing generated region ' + id);
    return result;
}

/* the loading screen: the generated translation table, then the controller that reads it */
function bootFixtures(fixtures: ReadonlyMap<string, InlineFixture>): readonly [InlineFixture, InlineFixture] {
    const data = requiredInline(fixtures, 'lm-boot-texts');
    const screen = requiredInline(fixtures, 'lm-boot-screen');
    assert(data.end < screen.start, 'boot translation data must precede the boot screen');
    return [data, screen];
}

const api = { readInlineFixtures, requiredInline, bootFixtures };
export = api;
