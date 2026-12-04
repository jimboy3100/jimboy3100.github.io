#!/usr/bin/env node
'use strict';
// Repository-wide engineering migration inventory; read-only. Uses the existing inventory owner.
// Usage: node developers/tools/engineering-coverage.cjs [--json]
// Categories are a triage queue, not proof of authorship, reachability, lint or typecheck success.
const path = require('node:path');
const { inventory, readJson } = require('../audit/inventory');
function coverage(paths, sources, roots) {
    const all = new Set(paths), checked = new Set(roots), canonical = new Set(), outputs = new Set(), errors = [];
    for (const entry of sources) {
        const {source, output} = entry;
        if (typeof source !== 'string' || typeof output !== 'string' || !source.endsWith('.ts') || !output.endsWith('.js') || source === output) {
            errors.push('Invalid source mapping: ' + JSON.stringify(entry)); continue;
        }
        if (canonical.has(source)) errors.push('Duplicate source: ' + source);
        if (outputs.has(output)) errors.push('Duplicate output: ' + output);
        canonical.add(source); outputs.add(output);
        if (!all.has(source)) errors.push('Missing source: ' + source);
        if (!all.has(output)) errors.push('Missing output: ' + output);
        if (!checked.has(source)) errors.push('Registered source absent from explicit typecheck roots: ' + source);
    }
    const files = [...all].sort().map(p => {
        let kind;
        if (outputs.has(p)) kind = 'registered-generated-js';
        else if (canonical.has(p)) kind = 'registered-ts';
        else if (/\.d\.(?:ts|mts|cts)$/.test(p)) kind = 'declaration';
        else if (/\.(?:tsx?|mts|cts)$/.test(p)) kind = 'unregistered-ts-review';
        else if (/\.(?:jsx?|mjs|cjs)$/.test(p)) kind = 'unclassified-js-review';
        else if (/\.(?:css|html?|json|jsonld|webmanifest|xml|ya?ml|svg)$/.test(p)) kind = 'markup-style-data-review';
        else if (/\.(?:c|h|cpp|rs|wasm|py|sh|ps1|java|kt|swift|php)$/.test(p)) kind = 'other-language-review';
        else if (/\.(?:md|txt|rst)$/.test(p)) kind = 'documentation-review';
        else kind = 'asset-or-other-review';
        return {path:p, kind, explicitTypecheckRoot:checked.has(p)};
    });
    const counts = {};
    for (const f of files) counts[f.kind] = (counts[f.kind] || 0) + 1;
    return {total:files.length, counts, registeredSources:canonical.size, registeredOutputs:outputs.size, registeredSourcesInExplicitRoots:[...canonical].filter(p=>checked.has(p)).length, errors, files};
}
function main() {
    const root = path.resolve(__dirname, '../..');
    const manifest = readJson(path.join(root, 'developers/typescript.sources.json'));
    const roots = ['tsconfig.check.json', 'tsconfig.probes.json', 'tsconfig.node.json', 'tsconfig.bots.json', 'tsconfig.tests.json']
        .flatMap(name => (readJson(path.join(root, 'developers', name)).files || [])
            .map(f => path.posix.normalize('developers/' + f.replace(/\\/g, '/'))));
    const result = coverage(inventory(root, { sizes: false }).exist, manifest.sources, roots);
    if (process.argv.includes('--json')) console.log(JSON.stringify(result, null, 2));
    else {
        console.log('Engineering inventory: ' + result.total + ' files (includes unignored worktree files)');
        for (const k of Object.keys(result.counts).sort()) console.log(k + ': ' + result.counts[k]);
        console.log('Registered TS sources in explicit typecheck roots: ' + result.registeredSourcesInExplicitRoots + '/' + result.registeredSources);
        console.log('No overall compliance percentage until ownership/exclusions are reviewed. Explicit roots do not prove a successful check.');
        for (const e of result.errors) console.error(e);
    }
    if (result.errors.length) process.exitCode = 1;
}
module.exports = { coverage };
if (require.main === module) main();
