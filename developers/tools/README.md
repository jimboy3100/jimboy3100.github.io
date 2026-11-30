# Development tools

These tools are executed by developers, not loaded by the game. Keep public runtime
assets and generated download paths in their existing locations.

| Responsibility | Canonical implementation | Existing compatible command |
| --- | --- | --- |
| Extension packages | [packaging/extension-zip.js](packaging/extension-zip.js) | `node developers/extension-zip.js` |
| Bot server package | [packaging/bots-zip.js](packaging/bots-zip.js) | `node developers/bots-zip.js` |
| Shared userscript/extension bootstrap | [../loader/build.js](../loader/build.js) | `node developers/loader-build.js` (or `--check`) |
| Public knowledge MCP (local stdio) | [knowledge/knowledge-mcp.cjs](knowledge/knowledge-mcp.cjs) | `node developers/knowledge-mcp.cjs` |
| Manual IndexNow | [site/indexnow.py](site/indexnow.py) | `python developers/indexnow.py` (use `--dry-run` to preview) |
| Type check (JSDoc types in the plain .js files, no build) | [typecheck.js](typecheck.js) | `node developers/tools/typecheck.js` (needs the TypeScript pinned in `developers/package.json`, 5.4.5: `developers/node_modules`, the main checkout's from a worktree, or `tsc` on the PATH; else exit 1. `--contracts-only`: contracts only, prints SKIP) |
| Release notes | [changelog-releases.js](changelog-releases.js) | `node developers/tools/changelog-releases.js` |
| Source export | [concat_mod.js](concat_mod.js) | Existing source-export tool |
| Feature verification | [verify.js](verify.js) | `node developers/tools/verify.js <feature>` / `--changed` (always with the architecture checks, plus the quick tests naming a changed file and changed tests; lists changed files no test covers) / `--list` |

The original five entry points remain thin compatibility adapters. Edit the canonical
implementation only. Existing imports retain their public exports; generated loader marker
text, package locations, invocation arguments and MCP stdio protocol remain unchanged.
Do not run packaging or IndexNow merely to check the folder layout. Use the existing
extension, bots and loader checks when their underlying functionality changes.
