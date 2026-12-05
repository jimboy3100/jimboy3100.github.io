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
| `server-side/` | Source of the deployed settings store and player relay (`server-side/lm-server/`) and the older PHP settings store (`server-side/lmsettings-master/`); the archived map server (`socket-master/`), Legend Clan server and extension (`lc/`) and settings example client were deleted on 2026-12-05 and stay in the Git history (`developers/audit/manifest.json`). |

A file found to be live moves back out to its public address, and its references are checked again:
`extras/legendffa.html` (help.expanding.land shows it) moved back on 2026-11-30. Still to sort out: the
2026-11-29 reorganisation pointed some live pages at `extras-old/` (`index.html`, `Lc/Lc.html`, two
`Lc/articles/announcement-29*-12-2025.html`, `Lc/Afewthings.html`, `LMexpress/olddeals.html`,
`LMexpress/utils/LcHistory/LcHistory.html`, `LMexpress/utils/legendhelper.js`): the files they name are
live, not dead code.

`server-side/server-side/lm-server/server.ts` is the source of the deployed player relay and monitor backend
(its own project `developers/tsconfig.lm-server.json`): edit `server.ts`, then run
`node developers/tools/build-node-typescript.js --write`; `server.js`, which the server host runs, is generated.
See [server-side/server-side/lm-server/README.md](server-side/server-side/lm-server/README.md).

See [developers/REPOSITORY.md](../developers/REPOSITORY.md) for the folder map and the public URL rules.
