# Daily package contract

Each approved day owns its unique code. No generated scenario catalogue and no repeated template-based gameplay.

Create days/MM-DD/r1/ with:

- description.json: date (MM-DD), revision (1), apiVersion (1), title, introduction, capabilities (unique supported capability IDs), and exactly five trials. Trials contain slot (1 through 5 in order), title, instructions, trophies (matching slot). Description is the canonical website and game explanation.
- banner/: a dedicated presentation directory. Copy `templates/day/banner/index.html` and `style.css` here. Create `banner.webp` as unique original artwork for the day (recommended 1200 x 630, optimized WebP; include a text equivalent in the introduction). Customize `style.css` and optional local assets for that day's theme. Keep the shared metadata reader and its element IDs, so the five objectives and reward values are always sourced from `description.json`. The page is intentionally unavailable until its exact revision is published. Do not put simulation code, autoplay media, external trackers, gameplay controls or arbitrary scripts in the banner. Any future game launch must be owned by the Practice host, not the presentation.
- expansion.ts and generated expansion.js: independent mechanics, five scenario factories (or a single create(slot) selecting five distinct implementations), explicit objective validators, resource disposal. Compile classic TypeScript through the existing build registration. Register date/revision/apiVersion/create using LMChallengeSDK.register; no module-level simulation or resource allocation.
- scenario tests: known solvable inputs, failure cases, accidental-success and alternative-solution tests, deterministic replay, cleanup. Register using existing developer test tools.

Only list { "date": "MM-DD", "revision": 1 } in manifest.json after owner approval, artwork/instructions verification and actual Practice host tests. Publish revision r2 rather than changing an already released r1 in place. Keep existing public URLs. UTC annual dates are the proposed default; February 29 has no package unless a separate policy is approved. No filler challenges or placeholder daily entries.
