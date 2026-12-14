# Repository lifecycle and location map

This map separates current runtime, compatibility entry points, generated files,
development references and retirement candidates. It is not a deletion manifest.
Decisions about functions, settings paths and integrations (not files) are kept in `featureAudits` of
developers/audit/manifest.json: the #207 matrix lists every candidate, kept integration and removed
internal helper with its consumer, value, cost, migration impact, confidence and owner decision.
All paths are relative to the repository root. Every top-level folder that git tracks has a row
here: the paths of the second column outside parentheses exist in the tree, and a folder said to be
removed has no tracked file.

| Area | Canonical location / responsibility | Lifecycle |
| --- | --- | --- |
| Game entry and site | play.html, index.html and root site pages | Active, public |
| Game engine and modules | LMexpress/engine/, LMexpress/modules/ | Active, public |
| Loader, account, shop and extension | LMexpress/ | Active, public |
| Mobile | LMmobile/ | Active |
| Shared libraries | lib/ | Active, external consumers |
| Skins, images, themes, cursors, audio | LMexpress/skins/ (vanilla/, lowres/), LMexpress/assets/ (icons/, cursors/, sounds/, img/, fonts/, dyinglight/), skins/, themes/, css/ | Active and legacy URL compatibility |
| Kept copies at old addresses | banners/, cursors/ | Compatibility only: copies that Delta, Expanding Land (site and app) and help.expanding.land load by these addresses (rule 7 of REPOSITORY.md); the game uses LMexpress/assets/ |
| Game configuration | agario/live/ | Active, data-driven |
| Upstream client references | agario/mc/agario.js, agario/agario.core.js, agario/agario.core.wasm, agario/bundle_*.js, agario/environment.js, agario/css/styles.css | Maintained research/reference |
| Public clan site | Lc/Lc.html, Lc/index.html, Lc/articles/, Lc/auth/ | Active and external compatibility |
| Clan history | LMexpress/utils/LcHistory/ (slideshow and video kept at quarantine/extras-old/LcHistory/) | Historical public content |
| Gameplay extras | LMexpress/utils/ (dyinglight.js, legendhelper.js) and other feature entry points | Active/compatibility; inspect individually |
| Legacy website | extras/website/ | Public legacy redirects and pages; inspect individually |
| Userscript integrations | ExampleScripts/, LMexpress/addons/ (the 2017 agarscripts userscripts were retired on 2026-12-04; Git history) | Active and compatibility; installed clients may update directly |
| Server deployment source | server/ (at server-side/server-side/ until 2026-11-29, then in quarantine until 2026-12-06) | Source of the deployed relay and monitor backend (lm-server/) and the older PHP settings store; still published. The host runs its own copy (npm start in lm-server/); no page, script, package or test loads these files by URL. The archived map server, Legend Clan server and extension and the settings example client were deleted on 2026-12-05 (Git history) |
| Legacy pages | quarantine/ | Not loaded by the game. Legacy pages that live pages still use keep their address as compatibility entries; listed in quarantine/README.md. The dead content was retired on 2026-12-06 (Git history, manifest records). repo-integrity.js does not check references inside it |
| Release notes | releases/ | Public, permanent: one page per released build (releases/vNNNN.html), written with changelog.html, rss.xml and the sitemap by `node developers/tools/changelog-releases.js` after a version commit |
| News articles | news/ | Public, permanent: editorial articles at /news/&lt;slug&gt;.html, sources in developers/news/articles.json (developers/tools/site/editorial-news.js) |
| Player monitor | monitor/ | Active, public: the live, history, website (Cloudflare Web Analytics aggregates, #260) and bugs (opt-in Bug Intelligence incidents, #254) pages and their city table; scripts lib/lm-monitor-live.js, lib/lm-monitor-history.js, lib/lm-monitor-website.js, lib/lm-monitor-bugs.js and lib/lm-monitor-common.js; backend server/lm-server/ (web-analytics.ts for the website page; the bugs page reads diagnostics-service.ts, its own unit lm-diagnostics.service) |
| Nickname tools | nicks/ | Active, public: the nickname generator (index.html) and the nickname characters page |
| Bot list for old installers | ogario/ | Compatibility only: ogario/protocols/botsAllowed.txt, read by installed bot installers (developers/audit/public-urls.json) |
| WebAssembly builds | wasm/ | Kept, not loaded by the game: quadtree.wasm (developers/tests/bench-dense.js reads it); cell_parser.wasm was retired on 2026-12-08; their sources are in the Git history |
| Site metadata | .well-known/ | Public: Android app links (assetlinks.json), security contact, an llms.txt copy and certificate validation files |
| Repository workflows | .github/ | Development: the Tests workflow (started by hand) and the Discord push notification; no new workflows |
| Public legal documents | privacy.html, terms.html | Public |
| Developer documentation | developers/ | Development |
| Build implementations | developers/tools/packaging/, developers/loader/ | Development |
| Site and knowledge tools | developers/tools/site/, developers/tools/knowledge/ | Development |
| Tests, benchmark and audits | developers/tests/, developers/bench/, developers/audit/ | Development |
| Generated language packs | languages/ | Active output and compatibility |
| Language build inputs | developers/i18n/ | Development source of generated output |
| Skin maintenance | developers/skins/ | Development; Node registry tooling retained |
| Public knowledge | knowledge/, llms.txt, llms-full.txt | Public |
| Local handoffs | developers/handoffs/temp/ | Development, local only: git tracks only its README and .gitignore. The root temp/ and handoff/ folders were removed on 2026-12-05 (REPO-O1; Git history, records in developers/audit/manifest.json) |
| Explicitly public handoffs | developers/handoffs/ | Development: one folder per feature, such as developers/handoffs/expanding-land/ (the LegendWorld server patches and their integration notes, moved from the root temp/) |

## Next migrations

1. Keep the upstream reference client until its research consumers have been migrated.
2. Preserve Dying Light source assets, the video-skin example, the clan animation and history video
   until their public contract and media quality are verified. Optimisation is not a directory move.
3. Retain the licence table and replay example: current runtime and test references exist.
4. Keep exact skin-name aliases and external URLs unless their consumers can be migrated safely.
5. Retire completed handoffs only after the referenced work is verified; do not make duplicate
   archives just to change directory names.

The compatibility gate in [REPOSITORY.md](REPOSITORY.md) governs every removal. Use a single
reviewed batch for related changes, lightweight checks first and existing CI only where it
adds coverage. Do not modify DNS, site origins, authentication callbacks, script order or
runtime addresses for cosmetic folder changes.
