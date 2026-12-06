# nicks/: nickname pages

The public nickname tools: `nicks/index.html` (nickname generator and symbol picker, https://www.legendmod.ml/nicks/),
`nicks/nicknamechars.html` (the old generator page) and `nicks/emoji/index.html` (the old emoji picker). The game
page opens `nicks/index.html` in its nickname characters window.

## Page scripts

The `.ts` files here are the scripts of these pages. Each is registered in `developers/typescript.sources.json`:
edit the `.ts` source and run `node developers/tools/build-typescript.js --write`, which writes the `.js` next to it
and, for an inline region, the same code between the page's `<!-- name:start -->` and `<!-- name:end -->` markers.
Never edit either copy by hand. A page loads a script by src (`/nicks/....js?v=<hash>`, restamped by
`node developers/website/build-public-versions.cjs`) or runs its inline region, whose `.js` file is then only the
reference copy the region must equal. Every row is also covered by `node developers/tests/generated.js`
(`build-typescript.js --check`), `node developers/tools/typecheck.js`, `node developers/tests/htmlsinks.js` and `node developers/tests/messaging.js`; the
Test column names the checks beyond those.

| Source | Purpose | Page that uses it | Test |
| --- | --- | --- | --- |
| `nicks/nick-generator.ts` | The random nickname generator of both pages (modern: fetch; legacy: Axios) | region `lm-nick-generator` in `nicks/index.html` (`data-lm-nick-mode="modern"`) and `nicks/nicknamechars.html` (`"legacy"`) | `developers/tests/public-url-contract.js` |
| `nicks/symbols.ts` | The symbol catalogue (`window.LMNicknameSymbols`) | src (deferred) on `nicks/index.html` | `developers/tests/public-url-contract.js` (script tag only) |
| `nicks/nick-ui.ts` | Symbol picker, character count and copy buttons | src (deferred) on `nicks/index.html`, after `symbols.js` | `developers/tests/public-url-contract.js` (script tag only) |
| `nicks/nicknamechars.ts` | The game page's nickname characters window, an iframe of `nicks/index.html` | loaded as `https://www.legendmod.ml/nicks/nicknamechars.js?v=<OgVer>` (through `window._lmLoader.script`) by `opennamechars()` in `LMexpress/engine/core/ui/team-panels.ts` (game page) | none |
| `nicks/emoji/picker-page.ts` | The old emoji picker (jQuery, twemoji and DisMojiPicker load first) | region `lm-emoji-picker` in `nicks/emoji/index.html` | `developers/tests/public-url-contract.js` |

Run a test with `node <file>`. The shared site scripts these pages load (`lib/lm-public-site.ts`,
`lib/lm-theme-bridge.ts`, `lib/lm-i18n.js`) are listed in [lib/README.md](../lib/README.md#first-party-page-scripts).
