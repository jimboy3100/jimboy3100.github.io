# Release checklist

One ordered list for a game release from master. Everything runs locally: there is no release CI and no
deploy branch, GitHub Pages serves master as pushed. The extension's store release has its own procedure,
[EXTENSION-RELEASE.md](EXTENSION-RELEASE.md); step 4 and step 8 point to it instead of repeating it.

1. **Checkout.** A full-history checkout of master (`git fetch --unshallow` in a shallow clone: the release
   notes and the full-history generators need every commit). `node developers/tools/doctor.js` passes
   (`cd developers && npm ci` once when it names a missing package).
2. **Version.** `node developers/tools/release.js --bump <version> --dry` prints the plan, then
   `node developers/tools/release.js --bump <version>` sets `window.OgVer` in
   `LMexpress/engine/core/stats/history-badges.ts`, runs `node developers/tools/build-typescript.js --write` and
   prints the commit title. No URL carries a `?v=` version query (owner rule 2026-12-16: GitHub Pages serves
   every file with `max-age=600`, so a plain URL refreshes within about 10 minutes); a `?v=` in `play.html`
   refuses the bump. It refuses a version below the current one and never commits;
   the same version again finishes a bump whose build stopped and is otherwise a no-op. Then run
   `node developers/tests/release-identity.js` (what it compares: [tests/README.md](tests/README.md)) and commit
   with the title exactly `Version <OgVer>` (the opt-in `commit-msg` hook of [tools/README.md](tools/README.md)
   checks it).
3. **Release notes.** `node developers/tools/release.js --changelog` runs
   `node developers/tools/changelog-releases.js` and then its `--check` (refused in a shallow clone). Review
   `changelog.html`, `rss.xml`, `releases/`, `sitemap.xml`, the project facts and the `README.md` version badge
   it rewrote, then commit them.
4. **Extension (only when `LMexpress/extension` changed).** Follow the release identity and focused release
   checks of [EXTENSION-RELEASE.md](EXTENSION-RELEASE.md), rebuild both zips with
   `node developers/tools/packaging/extension-zip.js` and commit them.
5. **Gate.** Manually refresh public discovery catalogs as needed before release:
   - node developers/tools/build-typescript.js --write-source-knowledge
   - node developers/website/build-public-versions.cjs
   - node developers/website/build-hotkey-knowledge.cjs
   - node developers/website/build-setting-knowledge.cjs
   - node developers/tools/verify.js --write-docs
   - node developers/tools/build-typescript.js --write-repository-knowledge (last)

   Commit the refreshed outputs. On the final clean checkout, use
   node developers/tools/release.js --gate --dry to inspect the eight steps,
   then node developers/tools/release.js --gate to execute them. The generated
   comparison includes the changelog and extension packages, so neither is checked
   twice. Strict typing, functional Node tests, offline browser tests and the Pixi
   visual regression run once. Existing release results remain in tests/out.
   Performance benchmarks are manual, for intentional performance changes only.
   Compiler and generator synthetic tests are explicit tooling checks:
   node developers/tools/typecheck.js --tooling and
   node developers/tests/generated.js --all --tooling.

6. **Publish.** `git push origin HEAD:master`. GitHub Pages serves the pushed files; every public URL,
   userscript, extension and mobile app loads them from there.
7. **IndexNow (manual, after Pages has published).** Submit the changed public URLs once:
   `python developers/indexnow.py --dry-run <paths>`, then without `--dry-run`. No automatic retries.
8. **Extension store (only for an extension release).** The store review gate, submission worksheet and
   verification record of [EXTENSION-RELEASE.md](EXTENSION-RELEASE.md).
