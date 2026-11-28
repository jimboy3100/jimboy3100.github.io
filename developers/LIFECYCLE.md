# Repository lifecycle and location map

This map separates current runtime, compatibility entry points, generated files,
development references and retirement candidates. It is not a deletion manifest.
All paths are relative to the repository root.

| Area | Canonical location / responsibility | Lifecycle |
| --- | --- | --- |
| Game entry and site | play.html, index.html and root site pages | Active, public |
| Game engine and modules | ogario/ | Active, public |
| Loader, account, shop and extension | LMexpress/ | Active, public |
| Mobile | LMmobile/, apps/ios/ | Active / development source |
| Shared libraries | lib/ | Active, external consumers |
| Skins, images, themes, cursors, audio | vanillaskins/, lowresskins/, skins/, banners/, themes/, cursors/, sounds/, img/, fonts/, css/ | Active and legacy URL compatibility |
| Game configuration | agario/live/ | Active, data-driven |
| Upstream client references | agario/mc/agario.js, agario/agario.core.js, agario/agario.core.wasm, agario/bundle_*.js, agario/environment.js, agario/css/styles.css | Maintained research/reference; one bundle is a test fixture |
| Public clan site | Lc/Lc.html, Lc/index.html, Lc/articles/, Lc/auth/ | Active and external compatibility |
| Alternative clan designs | Lc/PROJETOX.HTML/, Lc/legend-clan-redesign/ | Drafts; retirement candidates, not approved for deletion |
| Clan history | extras/LcHistory/ | Historical public content |
| Gameplay extras | extras/dyinglight.js, extras/legendhelper.js, extras/buffer.js and other feature entry points | Active/compatibility; inspect individually |
| Legacy website | extras/website/ | Public legacy redirects and pages; inspect individually |
| Userscript integrations | ExampleScripts/, agarscripts/ | Active and compatibility; installed clients may update directly |
| Server deployment source | server-side/ | Active deployment source and older reference implementations; preserve deploy paths |
| Public legal documents | discordBot/, privacy.html, terms.html | Public |
| Developer documentation | developers/ | Development |
| Build implementations | developers/tools/packaging/, developers/loader/ | Development |
| Site and knowledge tools | developers/tools/site/, developers/tools/knowledge/ | Development |
| Tests, benchmark and audits | developers/tests/, developers/bench/, developers/audit/ | Development |
| Generated language packs | languages/ | Active output and compatibility |
| Language build inputs | developers/i18n/ | Development source of generated output |
| Skin maintenance | scripts/, developers/skins/ | Development; existing PowerShell and Node paths retained |
| Public knowledge | knowledge/, llms.txt, llms-full.txt | Public |
| Existing agent handoffs | temp/ | Development, outstanding state unknown |
| New explicitly public handoffs | developers/handoffs/ | Development |
| Personal author documents | creator/ | Separate from gameplay; candidate for private archival, not approved for removal |

## Next migrations

1. Decide the status of both clan drafts. Inspect historical links, translation scan inputs,
   generated packs and media regression expectations before retiring any files.
2. Keep the upstream reference client until its research and test consumers have been migrated.
3. Preserve Dying Light source assets, the video-skin example, the clan animation and history video
   until their public contract and media quality are verified. Optimisation is not a directory move.
4. Retain the licence table and replay example: current runtime and test references exist.
5. Keep exact skin-name aliases and external URLs unless their consumers can be migrated safely.
6. Retire completed handoffs only after the referenced work is verified; do not make duplicate
   archives just to change directory names.
7. Do not copy personal documents to another public location. A private copy and deliberate
   retirement of previously distributed links are required before deletion.

The compatibility gate in [REPOSITORY.md](REPOSITORY.md) governs every removal. Use a single
reviewed batch for related changes, lightweight checks first and existing CI only where it
adds coverage. Do not modify DNS, site origins, authentication callbacks, script order or
runtime addresses for cosmetic folder changes.
