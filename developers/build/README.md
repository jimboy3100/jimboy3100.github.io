# Build: TypeScript sources to public classic scripts

`src/` holds the TypeScript source of the modules migrated so far. `developers/build/build.js` bundles
each one with esbuild into its **existing public file** as a classic script, and type checks `src/` with
tsc (esbuild only strips types; tsc checks them). The generated file is committed next to its source,
so GitHub Pages keeps serving the same URL with the same `window.*` API and nothing on the page changes.

| Source | Public file (generated) | window API |
|---|---|---|
| `src/engine/mergetimer/index.ts` (+ `rule.ts`, `cell-state.ts`, `types.ts`) | `LMexpress/engine/mergetimer.js` | `MergeTimerController`, `ExternalScripts` |

The table in code is `ENTRIES` in `build.js`.

## Setup

```
cd developers && npm ci          # esbuild 0.28.2, typescript 5.4.5 (exact pins in developers/package.json)
```

`developers/node_modules/` is git-ignored. Nothing is installed globally. `build.js` refuses an esbuild
whose version differs from the pin (another version may print different output and fail `--check`).

## Commands

```
node developers/build/build.js            # build every entry, write what changed, strict type check of src/
node developers/build/build.js --check    # build in memory; fail if a generated file differs from its source
node developers/tests/buildcheck.js       # the same check as a quick test (skips without node_modules)
node developers/tools/typecheck.js        # both type checks: plain JS (tsconfig.check.json) and src/ (tsconfig.json)
```

Measured on the pilot (one entry, 5 source files, Windows, other jobs running): bundle 46-322 ms per
`build.js` run including the esbuild start (an esbuild context rebuild: 16 ms); strict type check of
`src/` 0.75-1.3 s (incremental, `developers/node_modules/.cache/tsc/`). Targets: bundle < 500 ms,
type check < 3 s.

## How the public files stay the same kind of file

- Same path: the entry's output is the file the pages already load (`play.html`, `LMexpress/LMexpress.html` script tags).
- Classic script: format `iife`, target `es2020`; the module code is wrapped in `(() => { "use strict"; ... })();`
  (the hand-written files had `"use strict"` inside their IIFE). `build.js` fails if `import`/`export`
  is left in the output.
- Same globals: the source assigns its API to `window` itself (the compatibility boundary); `build.js`
  checks that every name in the entry's `globals` is assigned (`window.<name> = `).
- First line: `// Generated from <source>; edit the TypeScript source and run node developers/build/build.js`.
  `--check` (and `buildcheck.js`) fails when that file was edited by hand or the source changed without a build.
- Line endings: written LF; the comparison ignores CR, so a CRLF checkout passes.

`src/` is at the repository root. GitHub Pages serves every committed file (the root has `.nojekyll`), so
the `.ts` files are public under `/src/...`; nothing references them, which is harmless, and no
existing path starts with `src/`.

## Migrate the next module

1. **Pick** one small, self-contained file that no other session is editing, with node tests that load
   it (`developers/tests/`). Not yet: files under `LMexpress/engine/core/` (the tests rebuild
   `ogario.v4.js` from them by source text, `developers/tests/lib/source-paths.js`) and files whose tests
   read their source text (method bodies, comments, quotes): esbuild drops comments, prints double
   quotes and reindents, so such text checks break.
2. **Port** it to `src/<path under LMexpress/ without the extension>/index.ts`, split by responsibility
   into ES modules with explicit imports/exports (pure rules, state, the page wiring). Keep the
   behaviour line by line and the function names (`developers/tests/duplication.js` compares names
   per file with its baseline). Types: the module's own in its `types.ts`; page globals it reads or
   writes go in `src/types/page.d.ts`, with the file that owns them. No `any`, no `@ts-ignore`, casts
   only at the page boundary and justified. The strict options are in `developers/tsconfig.json`.
3. **Add** an entry to `ENTRIES` in `build.js` (source, output, `format: 'iife'`, globals). If the old
   file was in `developers/tsconfig.check.json`, remove it there (the strict check of `src/` replaces it).
4. **Build**: `node developers/build/build.js` (writes the public file, type checks).
5. **Test**: the file's existing tests unchanged against the generated file, `buildcheck.js`,
   `tools/typecheck.js`, `duplication.js`, `loadorder.js`. Where cheap, run the old file
   (`git show HEAD:<file>`) and the generated one side by side in a vm on the same inputs.
6. **Commit** the source and the generated file together.
