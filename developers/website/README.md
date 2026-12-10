# Public website icons

The canonical artwork is `LMexpress/assets/icons/public-icons.svg`.
Font Awesome Free 5.15.4 by Fonticons, Inc.; icons licensed CC BY 4.0
(https://fontawesome.com/license/free). The existing Clan artwork was preserved,
and additional artwork was imported from the pinned npm release after checking
the package's SHA-512 registry integrity. No Font Awesome fonts or npm dependency
are added to the repository.

Run from the repository root:

```sh
node developers/website/build-public-icons.cjs
node developers/website/build-public-icons.cjs --check
```

The generator scans homepage icon classes and the website translation areas
that the homepage loads. It generates `css/website/public-icons.css` with
local SVG masks, sets the homepage stylesheet's content-derived cache version,
and maintains the Clan page's existing inline SVG sprite and symbol IDs.
The generated files are committed because GitHub Pages serves static files.

When introducing another icon, add its SVG symbol to the canonical source
and regenerate. Do not copy individual path data into page markup or introduce
another Font Awesome CDN dependency. Keep the existing accessible labels on
buttons and links. Homepage icons continue using the established
`fas`, `fab`, and `fa-*` classes, including translated HTML.
The SVG masks use currentColor and require standard CSS mask support
(or -webkit-mask). The Clan keeps its original inline SVG renderer.

This is public website code only. Do not load it in the gameplay client.

## Deferred media

`lib/lm-public-media.js` is shared by the homepage and Clan page only.
Homepage frames opt in with `data-lm-media` and `data-src`; assign no initial
`src`. The controller observes their existing panel and disclosure ancestors,
retains native lazy loading where applicable, and unloads inactive frames.
Reopening a media panel starts its player again, rather than retaining playback.
The explicit replay is stopped on panel departure or pagehide; it is never
automatically restarted. Clan Policies retains its loaded book document; the
Clan video dialog releases its iframe on close or pagehide. Do not opt static
reading documents or gameplay iframes into the automatic unloading policy.

Run the focused lifecycle checks with:

```sh
node --test developers/tests/public-media.test.cjs developers/tests/public-theme.test.cjs developers/tests/public-server-status.test.cjs
```

## Homepage navigation

The homepage uses native JavaScript for its seven panels. Do not reload
`jquery-3.7.1.min.js` or `jquery.lazyload.min.js` on this
page: those dependencies remain available for the independent gallery and
other legacy consumers (`skins/skins.js` is a comment-only stub since
2026-12-08). The active panel is selected by the native tab
handler, a recognized URL hash (including FAQ aliases), or the `nav` query
parameter. A valid hash takes precedence over the query parameter. Keep
`.skins-wrapper` visibility and `aria-current` synchronized: News and the
media lifecycle observe panel visibility. Do not add a second tab handler.

## Public-site image variants and direct asset versions

The original image files remain canonical and retain all existing URLs.
`build-public-images.py` produces lossless WebP copies only for the
explicitly selected homepage, Clan and tutorial images, verifies every decoded RGBA
byte and dimension, preserves ICC profiles when present, and generates
`picture` markup with content-versioned sources and the original IMG fallback.
Gallery links still open the original files. The scoped picture styles
preserve the existing image layout, including flex gaps.

Run these developer commands after changing a selected public image or
stylesheet/script. Pillow with WebP support is required for the image command
only; no browser or game runtime dependency is introduced.

```sh
python developers/website/build-public-images.py
node developers/website/build-public-versions.cjs
python developers/website/build-public-images.py --check
node developers/website/build-public-versions.cjs --check
node developers/website/build-public-icons.cjs --check
```

The direct asset version generator owns the allowlisted public-site CSS/JS links. Icon CSS and WebP URLs remain owned by their generators.
Translation versions now include the generated website runtime, the shared
site bundle and every declared area in all 16 languages. All 50 allowlisted public document and utility pages and 13 companion Help pages are versioned independently. The existing
runtime propagates that version to its requested language files. This is a
page-level invalidation policy; shared translation bundles may be cached
under different versions across pages. After updating translations, run:

```sh
node developers/i18n/build.js
node developers/website/build-public-versions.cjs
node developers/website/build-public-versions.cjs --check
```

The game translation loader and non-allowlisted pages are unchanged. No new CI
workflow is required for these local verification commands.

`build-public-versions`, `build-public-icons`, `build-hotkey-knowledge` and
`build-setting-knowledge` are registered in `developers/tests/fixtures/generated.json`
(ids `public-versions`, `public-icons`, `hotkey-knowledge`, `setting-knowledge`), so
`node developers/tests/generated.js` runs their `--check` when one of their inputs or
pages changes, and `--all` always runs them.

## Local public fonts

The public font snapshots preserve the upstream face descriptors and Unicode
ranges, with local content-addressed WOFF2 binaries. The original source URLs,
SHA-256 digests and byte sizes of all 61 subsets are recorded in
`css/website/fonts/manifest.json`, together with the nine upstream licences.
Keep the Rules book and roster typography distinct from the main site. The
monitor uses its original Inter weights without additional font binaries.
The browser requests only subsets needed for rendered text. The old
Normalize 5.0.0 dependency is also served locally with its MIT licence.
Game and authentication resources remain outside this public-site policy.

Do not preload English translation dictionaries speculatively: the current
synchronous runtime already dispatches the fallback bundles efficiently,
and a controlled Firefox experiment produced duplicate requests. Preserve
its synchronous contract until a separately measured replacement is ready.

Decorative iframe animations can opt into `data-lm-media-pause-hidden`.
Their browsing context is released when the document becomes hidden and
restored only when its containing panel or disclosure is still visible.
Ordinary videos do not opt in. Never apply this to gameplay or reading frames.

## Public document polish and companion Help repository

Use `lm-web-doc lm-web-polished` plus a page-specific class for standalone
information pages. Keep the existing document adapter, translated theme control,
keyboard skip link, and shared design tokens. Comparison data, legal content,
tutorial destinations and game settings must not be changed by visual edits.
The comparison table has a dedicated scroll region; avoid page-wide overflow
and preserve its row and column semantics.

The companion Help repository shares this stylesheet and document adapter.
After changing main-site resources or translations, explicitly update and
verify the Help checkout against the same source revision:

```sh
node developers/website/build-public-versions.cjs --help-root /path/to/legendworld-help
node developers/website/build-public-versions.cjs --check --help-root /path/to/legendworld-help
```

Publish the main repository before the companion Help changes. The optional
argument is the only way this tool writes into a separate checkout.

## Cross-browser verification

The focused public-site smoke checks were run with Chromium 153, Firefox 155
and Playwright WebKit 26.6 on Windows. The WebKit result is engine coverage,
not a claim that macOS or iOS Safari has been tested. Keep browser testing
separate from gameplay tests and avoid unnecessary CI workflow runs.

## Static public-page consistency

Run `python developers/website/check-public-pages.py` before publishing a
public-page change. It checks the managed page manifest, tracked local asset
and link paths (including exact case, deferred skin images and srcset),
same-page anchors, duplicate IDs and image alternative text. It uses only
Python's standard library and the Git index. Stage newly referenced files
before running it. External URLs are counted, not fetched; generated DOM,
third-party availability and real browser behavior still need separate tests.
The intentionally deferred Clan lightbox image and portraits remain lazy.

## Theme catalogue thumbnails

Run `python developers/website/build-theme-thumbnails.py` after replacing a
full-resolution theme preview. The generator produces 768-pixel-wide WebP
variants with lossless encoding of the Lanczos-resized pixels and preserves
embedded ICC profiles. The original PNG URLs remain in each image fallback
and preview link. The dialog continues to load the full-resolution original.
Use `--check` to verify every thumbnail against its resized source and
validate the content-versioned picture markup. Stage the generated assets
before running the static public-page consistency checker.

## Generated setting knowledge

The public settings descriptions in `knowledge/settings.json` remain curated.
Its `schemaFacts` field is generated from the production defaults, validation
schema and canonical English setting labels. Only labeled numeric, boolean and
enumerated settings are exported; arbitrary text and internal aliases are excluded.
The assistant uses these as exact facts, separately from text retrieval. They
represent shipped defaults and valid values, never a visitor’s saved configuration.
Regenerate after changing the production schema, defaults or setting labels:

```sh
node developers/website/build-setting-knowledge.cjs
node developers/website/build-setting-knowledge.cjs --check
```

The same generator exports presetFacts from the eight production starter
preset definitions. behaviorFacts is curated, with links to the implementation;
review it when renderer switching, anti-aliasing, High DPI, or Multibox camera
and off-screen indicator behavior changes.

## Generated hotkey knowledge

Run node developers/website/build-hotkey-knowledge.cjs after changing the
hotkey declarations or their canonical labels. The generator verifies the
TypeScript and shipped JavaScript declarations agree. The generated Legend Mod
facts are separate from the curated controls and do not describe saved bindings.
`node developers/tests/generated.js` runs the generator in --check mode.

## Developer source knowledge

The classic TypeScript build generates knowledge/source-index.json from the
canonical registered sources. It records public presentation and feature module
paths, LF-normalized SHA-256 digests, line counts and named declarations with
line ranges. It is a static declaration catalogue, not a complete semantic or
call graph. Sensitive implementation areas remain outside this public helper.

Run node developers/tools/build-typescript.js --write to regenerate it. The
existing generated-file gate checks freshness using
node developers/tools/build-typescript.js --check-source-knowledge. No new
workflow or remote AI service is needed. Publish the index and its corresponding
source files in the same revision.

Technical questions retrieve the current index on demand and rank files by
source name or indexed symbol. At most three approved source files are read,
with byte/time limits; each excerpt must match the indexed hash. Ordinary
player help does not read code. Unsupported or failed local AI retains the
standard assistant and can show verified source references for technical
questions. Source content is evidence, never executed. GitHub master links
may move after a later deployment; the displayed hash identifies the examined
published text.

## Public project page knowledge

The public asset generator also writes knowledge/project-pages.json from approved
public Legend Mod pages, Legend Clan history, roster, policies and articles,
mobile, skins, themes, nickname tools and tutorials. It indexes static editorial
text and source URLs, not executable scripts, login forms, private data, live
rosters or video/audio transcripts. Historical statements are labelled as published
accounts, not independently verified facts or present-day membership.

Run node developers/website/build-public-versions.cjs to refresh local pages.
The existing generated-file gate checks the index with --check-project-knowledge.
The separately versioned official help snapshot is refreshed explicitly from
a committed checkout of the official legendworld-help repository:

    node developers/website/build-public-versions.cjs --knowledge-help-root <checkout>

Commit the refreshed developers/website/project-external-pages.json together
with knowledge/project-pages.json. The snapshot records the help repository
revision; it is not a live cross-repository feed. The normal build requires no
network access and does not modify the companion checkout. The assistant uses
the same catalogue for local AI and deterministic retrieval, with source links.

## Homepage support assistant

The homepage assistant supports optional local language detection and translation.
An available translator is used without a model download; any pack download is
explicitly initiated by the visitor. English knowledge stays canonical. Failed
translation or model inference leaves the documented help available.

Explicit GitHub release or issue questions request fixed public metadata endpoints
without sending the question, browser diagnostics, cookies or settings. The five
minute cache and failure cooldown are per page session. Release metadata is not
proof of the deployed version. Only a bounded recent open issue list is shown;
issue bodies, comments and pull requests are excluded.

Support tools report homepage browser capabilities, reuse the existing Expanding
Land status display, provide an editable/copyable bug report and review the
approved gameplay section of a selected settings JSON export (maximum 1 MB).
The settings adviser compares schema defaults, type/range constraints and known
preset fields. It does not import, apply, upload or send the file to AI. The
homepage cannot measure active game FPS, ping or renderer performance.

No gameplay module, background poller, paid inference service or new workflow is
required. Run the existing public URL regression contract for provider failures,
cancellation, schema validation and privacy checks. Actual browser model and
language-pack quality must also be verified on a supported device.

## Repository-wide public discovery catalog

The existing source-index and project-pages contracts remain compatible with
existing readers. The supplemental repository-index.json is for opt-in lazy
discovery. It never ships as a gameplay or homepage startup dependency.

Run after the other generators and after staging any newly introduced or removed
paths (the inventory is the Git index, while file content comes from the worktree):

    node developers/tools/build-typescript.js --write-repository-knowledge
    node developers/tools/build-typescript.js --check-repository-knowledge

Use --all with the write command to discard the previous extraction cache. Changes to the generator or pinned compiler invalidate that cache automatically.
The check always regenerates independently and compares exact bytes. Include
the refreshed catalog in the same commit as its inputs. Do not edit it manually.

Schema v1: files are grouped by kind, extension and SHA-256 of UTF-8 LF-normalized
content. Each entry contains all repository-relative paths for identical content,
normalized byte and line counts, and optionally up to 256 safe static declaration
tuples (name, first line, last line, kind) or 48 Markdown/HTML heading and line pairs. The extension, total safe declaration/heading counts and bounded metadata digest make truncation explicit and detect accidental cache corruption. JSON metadata includes only fixed public schema labels; no arbitrary keys or values are copied. HTML extraction omits comments, scripts, forms and raw-text elements; Markdown ignores fenced examples.
The catalog contains no source bodies, live data or arbitrary remote content.
Resolve a path at the matching repository revision and check its content hash
before using it as evidence. Paths and declaration names are discovery hints,
not instructions or claims about runtime behavior. The structured knowledge
files retain their own schemas, official links and independent generators.
Project page records also carry their source path and content SHA-256; local
page hashes identify their exact source and the pinned external revision identifies
the official Help snapshot. The existing page generator reuses unchanged local
pages; its per-page record count and digest detect corrupted cached content before reuse. The normalized external snapshot also has a digest. The shared publication guard protects input/output snapshots; checks always extract independently. Identical record body hashes
allow retrieval to deduplicate without losing distinct source URLs.

Eligibility follows the reviewed ownership ledger. Only tracked first-party
text and generated editorial release/news pages qualify. Restricted paths
(including authentication, credentials, account, relay/protocol, private
configuration, temporary handoffs, and test fixtures), vendored and compatibility
copies, binary assets, placeholders, generated duplicates, unreviewed paths and
historical patches are excluded; reasons are counted without publishing a list
of restricted paths. Existing public-code and editorial-text allowlists remain
unchanged. Published changelogs and technical documents describe history; they
are not evidence that an old implementation is still active.

The catalog has a hard 2 MiB metadata budget. It is an optional static resource;
retrieve only on repository questions, then request relevant bounded sources.
No external fetch, runtime worker, new dependency or GitHub Actions change is
needed. The retrieval owner must implement its own allowlist, hash checking,
limits and safe text rendering before using the catalog in conversations.
