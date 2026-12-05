# Repository lifecycle and location map

This map separates current runtime, compatibility entry points, generated files,
development references and retirement candidates. It is not a deletion manifest.
All paths are relative to the repository root.

| Area | Canonical location / responsibility | Lifecycle |
| --- | --- | --- |
| Game entry and site | play.html, index.html and root site pages | Active, public |
| Game engine and modules | LMexpress/engine/, LMexpress/modules/ | Active, public |
| Loader, account, shop and extension | LMexpress/ | Active, public |
| Mobile | LMmobile/ | Active |
| Shared libraries | lib/ | Active, external consumers |
| Skins, images, themes, cursors, audio | LMexpress/skins/ (vanilla/, lowres/), LMexpress/assets/ (icons/, cursors/, sounds/, img/, fonts/), skins/, banners/, themes/, css/ | Active and legacy URL compatibility |
| Game configuration | agario/live/ | Active, data-driven |
| Upstream client references | agario/mc/agario.js, agario/agario.core.js, agario/agario.core.wasm, agario/bundle_*.js, agario/environment.js, agario/css/styles.css | Maintained research/reference; one bundle is a test fixture |
| Public clan site | Lc/Lc.html, Lc/index.html, Lc/articles/, Lc/auth/ | Active and external compatibility |
| Clan history | LMexpress/utils/LcHistory/ (old website copy in quarantine/extras-old/LcHistory/) | Historical public content |
| Gameplay extras | LMexpress/utils/ (dyinglight.js, legendhelper.js, buffer.js) and other feature entry points | Active/compatibility; inspect individually |
| Legacy website | extras/website/ | Public legacy redirects and pages; inspect individually |
| Userscript integrations | ExampleScripts/, LMexpress/addons/ (the 2017 agarscripts userscripts were retired on 2026-12-04; Git history) | Active and compatibility; installed clients may update directly |
| Server deployment source | server/ (at server-side/server-side/ until 2026-11-29, then in quarantine until 2026-12-06) | Source of the deployed relay and monitor backend (lm-server/) and the older PHP settings store; still published. The host runs its own copy (npm start in lm-server/); no page, script, package or test loads these files by URL. The archived map server, Legend Clan server and extension and the settings example client were deleted on 2026-12-05 (Git history) |
| Public legal documents | privacy.html, terms.html | Public |
| Developer documentation | developers/ | Development |
| Build implementations | developers/tools/packaging/, developers/loader/ | Development |
| Site and knowledge tools | developers/tools/site/, developers/tools/knowledge/ | Development |
| Tests, benchmark and audits | developers/tests/, developers/bench/, developers/audit/ | Development |
| Generated language packs | languages/ | Active output and compatibility |
| Language build inputs | developers/i18n/ | Development source of generated output |
| Skin maintenance | developers/skins/ | Development; Node registry tooling retained |
| Public knowledge | knowledge/, llms.txt, llms-full.txt | Public |
| Local handoffs | developers/handoffs/temp/ (temp/ was removed) | Development, local only: git tracks only its README and .gitignore |
| New explicitly public handoffs | developers/handoffs/ | Development |

## Next migrations

1. Keep the upstream reference client until its research and test consumers have been migrated.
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
