# quarantine/

Dead code kept out of the live paths of the site since the 2026-11-29 reorganisation, for reference and
for the git history:

- not served on purpose: GitHub Pages still publishes the files, but their addresses are not public
  addresses this repository supports (`developers/audit/public-urls.json` lists none of them) and
  `robots.txt` keeps search engines out;
- references inside these files are not checked: the `quarantine/**` rule of
  `developers/audit/exceptions.json`, which `developers/tests/repo-integrity.js` applies (they point at
  pages and files retired since).

| Folder | What it holds |
| --- | --- |
| `extras-old/` | Legacy pages that sat in `extras/`: animated banners, Legend Clan history and slideshow, gamble and game pages, the old helper page. |
| `agarscripts-old/` | The icon of the 2017 userscripts; the two userscripts (`legendmod.user.js`, `goodoldlegendmod.user.js`) were retired on 2026-12-04 and stay in the Git history (`developers/audit/manifest.json`). |
| `ogario-legacy/` | Notes of the old `ogario/` folder. |
| `old-misc/` | Two old patch files. |
| `server-side/` | Source of the small servers behind the site, kept as reference for redeploying them. |

A file found to be live moves back out to its public address, and its references are checked again:
`extras/legendffa.html` (help.expanding.land shows it) moved back on 2026-11-30. Still to sort out: the
2026-11-29 reorganisation pointed some live pages at `extras-old/` (`index.html`, `Lc/Lc.html`, two
`Lc/articles/announcement-29*-12-2025.html`, `Lc/Afewthings.html`, `LMexpress/olddeals.html`,
`LMexpress/utils/LcHistory/LcHistory.html`, `LMexpress/utils/legendhelper.js`): the files they name are
live, not dead code.

TypeScript sources in `server-side/server-side/lc/`: `node/modules/players.ts` (the registry `node/server.js` requires;
its own project `developers/tsconfig.lc-node.json`) and the classic scripts `chrome/background.ts` (the Manifest V2
background page) and `web/client.ts` (the web client `web/index.html` loads), in their own isolated project
`developers/tsconfig.lc-classic.json` (DOM and ES2020 only). Edit the `.ts` and run
`node developers/tools/build-node-typescript.js --write`; the `.js` next to it is generated and keeps its path.
`node developers/tests/lcarchive.js` compares the three with what the JavaScript before them did
(`developers/tests/fixtures/diff-lcarchive.json`).

See [developers/REPOSITORY.md](../developers/REPOSITORY.md) for the folder map and the public URL rules.
