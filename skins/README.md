# Legend mod Skins

## Images

Files for this webpage [https://jimboy3100.github.io/skins/](https://jimboy3100.github.io/skins/)

## Page scripts

The `.ts` files here are the scripts of the public skin pages. Each is registered in
`developers/typescript.sources.json`: edit the `.ts` source and run `node developers/tools/build-typescript.js --write`,
which writes the `.js` next to it and, for the page scripts, the same code into the page's inline region (between
its `<!-- name:start -->` and `<!-- name:end -->` markers). Never edit either copy by hand. The pages run the inline
region; the `.js` file is the reference copy the region must equal. Every row is also covered by
`node developers/tests/generated.js` (`build-typescript.js --check`), `node developers/tools/typecheck.js`,
`node developers/tests/htmlsinks.js` and `node developers/tests/messaging.js`; the Test column names the checks beyond those. The shared presentation of these
pages is `lib/lm-public-utilities.ts` (see [lib/README.md](../lib/README.md#first-party-page-scripts)).

| Source | Purpose | Page that uses it | Test |
| --- | --- | --- | --- |
| `skins/skinchecker-page.ts` | The skin checker | region `lm-skinchecker` in `skins/skinchecker.html` | `developers/tests/public-url-contract.js` |
| `skins/skinrotator-page.ts` | The Skin Rotator page controller and its export strings | region `lm-skinrotator` in `skinrotator.html` | `developers/tests/public-url-contract.js` |
| `skins/skinrotator-year.ts` | Footer year of the Skin Rotator | region `lm-skinrotator-year` in `skinrotator.html` | `developers/tests/public-url-contract.js` |
| `skins/skins.ts` | jQuery Lazy Load and copy-the-URL handlers of the old skin gallery | no page of this repository loads `skins/skins.js`; it stays at its public address | none |

The third-party `skins/jquery.lazyload.min.js` is listed in [lib/README.md](../lib/README.md) and
`developers/audit/vendor.json`.

###### [Legend mod GitHub Library](https://github.com/jimboy3100/jimboy3100.github.io)
