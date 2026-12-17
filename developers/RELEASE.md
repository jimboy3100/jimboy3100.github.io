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
5. **Gate.** First refresh the optional catalog with node developers/tools/build-typescript.js --write-repository-knowledge and commit it if changed. On the final commit with a clean working tree: `node developers/tools/release.js --gate --dry`
   lists the steps, `node developers/tools/release.js --gate` runs them in this order and stops at the first
   failure:
   1. `node developers/tools/doctor.js`
   2. `node developers/tests/generated.js --all`
   3. `node developers/tests/release-identity.js`
   4. `node developers/tools/changelog-releases.js --check` (blocked in a shallow clone)
   5. `node developers/tools/packaging/extension-zip.js --check` (blocked while the packager has no
      `--check`: it would rebuild the zips instead of comparing them, so the gate never runs it without one)
   6. `python developers/indexnow.py --all --dry-run` (the local sitemap's URL list; nothing is sent;
      `PYTHON` names another interpreter)
   7. `node developers/tools/verify.js --changed --integration`
   8. `node developers/tests/run.js --node`
   9. `node developers/tests/bench-dense.js` (the quick self-check of the dense-scene benchmark; the render
      milestone steps 9-13 are #115 P23 and run only here, never for each change)
   10. `node developers/bench/mbframe.js --check --strict-budget` (the release admission against
       `developers/bench/perf-budgets.json`: every scene and every run's evidence; [bench/README.md](bench/README.md))
   11. `node developers/bench/netbench.js --check --strict-budget` (the same for each connection role)
   12. `node developers/tests/run.js --full`, offline (`LM_TEST_ONLINE` unset)
   13. `node developers/tests/glbatch.js --pixi --require-browser`, offline (`LM_TEST_ONLINE` unset): a
       missing or non-starting Chrome or a missing reference fails instead of skipping

   Fast checks run first, then the Node suite and the Node benches, the headless Chrome steps last.

   The evidence is `developers/tests/out/release-<sha>.json` (git-ignored): the HEAD sha, whether the working
   tree had changes, and per step the command, status (`passed`, `failed`, `blocked`, `not-run`), exit code and
   seconds. It is rewritten after every step, so a stopped gate leaves it too. Fix a failure in a new commit
   and run the gate again; a known failure is handled as in `run.js --node` ([tests/README.md](tests/README.md)).
6. **Publish.** `git push origin HEAD:master`. GitHub Pages serves the pushed files; every public URL,
   userscript, extension and mobile app loads them from there.
7. **IndexNow (manual, after Pages has published).** Submit the changed public URLs once:
   `python developers/indexnow.py --dry-run <paths>`, then without `--dry-run`. No automatic retries.
8. **Extension store (only for an extension release).** The store review gate, submission worksheet and
   verification record of [EXTENSION-RELEASE.md](EXTENSION-RELEASE.md).
