# quarantine/

Legacy files moved out of the live paths of the site by the 2026-11-29 reorganisation. Only live legacy
content is left: the dead content was retired and the server source moved to `server/`.

- References inside these files are not checked: the `quarantine/**` rule of
  `developers/audit/exceptions.json`, which `developers/tests/repo-integrity.js` applies (they point at
  pages and files retired since).
- GitHub Pages publishes every file here; `robots.txt` keeps search engines out of `/quarantine/`.

## Live legacy content

Live pages of the site load or link these files by their quarantine address, so that address is public:
each one is a `compatibility` entry of `developers/audit/public-urls.json` that names its live referrer,
`developers/audit/audit.js` classes it COMPATIBILITY (`developers/audit/exceptions.json` rules) and
`developers/audit/deletion-guard.js` refuses to delete it. `developers/tests/public-url-contract.js` fails
when a live page, script or style names an `extras-old/` file that is not in this list.
They stay where they are (no copy at a new address: the video alone is 17 MB).

| File | Live referrer |
| --- | --- |
| `extras-old/LcHistory/LcSlideshow.html` | Slideshow iframe of `LMexpress/utils/LcHistory/LcHistory.html` and `Lc/Afewthings.html` |
| `extras-old/LcHistory/LegendClanAdvertisementFinal.mp4` | Video of `LMexpress/utils/LcHistory/LcHistory.html` |
| `extras-old/banneranimated3.html` | Animated showcase iframe of `index.html` |
| `extras-old/banneranimated4.html` | Social links iframe of `developers/videoskins.html` |
| `extras-old/banneranimated9.html` | Banner iframe of `Lc/articles/announcement-29-12-2025.html` and `announcement-29a-12-2025.html` |
| `extras-old/banneranimatedLegendmod2020.html` | "Legend Mod upcoming updates" link of `Lc/Lc.html` (and its translations in `developers/i18n/src/site-lc.json`) |
| `extras-old/2020.html` | Historical Mega FFA promotion iframe of `index.html` |
| `extras-old/jim.lm` | Demo recording of the home page replay (`lib/home/lm-home-replay.ts`) and of the replay link and iframe examples of `index.html`; the tests read their own copy, `developers/tests/fixtures/jim.lm` |

A file found to be live and still at its quarantine address goes in this table and in `public-urls.json`
compatibility. A file that should be served from a proper address moves back out and its references are
checked again: `extras/legendffa.html` (help.expanding.land shows it) moved back on 2026-11-30.

## Retired dead content

The dead content that nothing live used was retired on 2026-12-06 and stays in the Git history (records in
`developers/audit/manifest.json`): the other legacy pages of `extras-old/` (`banneranimated2c.html`,
`banneranimated3c.html`, `banneranimated4b.html`, `banneranimated5.html`, `banneranimated7.html`,
`gamble.html`, `game.html`, `ring.html`, `LMmobile.html`, `index.html`, `index2.html`, `index3.html` and
`LcHistory/LcHistoryWebsite.html`), the icon of the 2017 userscripts (`agarscripts-old/`), the notes of the
old `ogario/` folder (`ogario-legacy/`), two patch files (`old-misc/`), and two older variants of the PHP
settings store and a screenshot (`server-side/`).

The old members banner `extras-old/bannermembers.html`, kept for reference, was retired on 2026-12-08
(record in `developers/audit/manifest.json`).

## Server source

The source of the deployed player relay and monitor backend (`lm-server/`), the older PHP settings store
(`lmsettings-master/`) and the notes on the private servers moved out of quarantine to
[`server/`](../server/README.md) on 2026-12-06 (records in `developers/audit/manifest.json`); the archived
map server (`socket-master/`), Legend Clan server and extension (`lc/`) and settings example client were
deleted on 2026-12-05 and stay in the Git history.

See [developers/REPOSITORY.md](../developers/REPOSITORY.md) for the folder map and the public URL rules.
