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
