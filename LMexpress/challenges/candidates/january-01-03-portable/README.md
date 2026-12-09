> **Portable candidate update:** [CONTRACT.md](./CONTRACT.md) is the current candidate interface and build contract. Earlier source-copy layouts, per-day compile commands and historical benchmark figures below are superseded by the centralized build. Run `python verify.py` from the package root. The existing LM SDK v2 remains unchanged; do not activate these candidates.

# January 1–3 optimized ownership-hardened external candidates

All fifteen trophy validators and all three maintainable TikZ banners, explanatory pages, original sources and compiled candidate builds are included. See [ownership contract](OWNERSHIP-CONTRACT.md) before integration. No production publication.

Run `python verify.py` to compile each candidate, verify common source parity, check JS syntax, and execute all tests. Run `python build-artwork.py --day 01 --verify-reference` (or 02/03) to rebuild the original banner and art. Artwork dependencies: pdfLaTeX with TikZ and standalone, Poppler pdftoppm, Python + Pillow. The supplied images are unchanged.

Individual days: [January 1](january-01-r1/README.md), [January 2](january-02-r1/README.md), [January 3](january-03-r1/README.md). Their banner/index.html files are standalone trophy explanation pages.

## Performance revision

See [PERFORMANCE-HANDOFF.md](PERFORMANCE-HANDOFF.md) for all changes, actual benchmark results, and the remaining SDK integration contract. Run `python verify.py` for the full verification, `node tests/benchmark.cjs` for fresh timing measurements. The original source/build comparison fixtures are test-only.
