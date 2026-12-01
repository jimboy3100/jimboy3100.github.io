"""Build lossless WebP catalogue thumbnails; retain full-size PNG previews."""
from pathlib import Path
import argparse
import hashlib
import io
import re
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
PAGE = ROOT / "themes/index.html"
THUMBS = ROOT / "themes/thumbnails"
WIDTH = 768
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--check", action="store_true")
args = parser.parse_args()
if not args.check:
    THUMBS.mkdir(exist_ok=True)
original = PAGE.read_text(encoding="utf-8")
html = original
total_before = total_after = 0

for number in range(1, 28):
    png = ROOT / f"themes/backgrounds/{number}.png"
    webp = THUMBS / f"{number}.webp"
    with Image.open(png) as im:
        if im.size != (1920, 974) or im.n_frames != 1:
            raise ValueError(f"{png}: unexpected image dimensions or frames")
        expected = im.convert("RGBA").resize(
            (WIDTH, round(im.height * WIDTH / im.width)), Image.Resampling.LANCZOS
        )
        profile = im.info.get("icc_profile")
    if args.check:
        data = webp.read_bytes()
    else:
        out = io.BytesIO()
        options = dict(lossless=True, method=6, exact=True)
        if profile:
            options["icc_profile"] = profile
        expected.save(out, format="WEBP", **options)
        data = out.getvalue()
    with Image.open(io.BytesIO(data)) as decoded:
        if decoded.size != expected.size or decoded.convert("RGBA").tobytes() != expected.tobytes():
            raise ValueError(f"{webp}: thumbnail pixel verification failed")
        if decoded.info.get("icc_profile") != profile:
            raise ValueError(f"{webp}: color profile differs")
    before = png.stat().st_size
    if len(data) >= before:
        raise ValueError(f"{webp}: thumbnail is larger than original")
    total_before += before
    total_after += len(data)
    if not args.check and (not webp.exists() or webp.read_bytes() != data):
        webp.write_bytes(data)
    url = f"/themes/thumbnails/{number}.webp?v={hashlib.sha256(data).hexdigest()[:12]}"
    img = (r'<img src="https://www\.legendmod\.ml/themes/backgrounds/'
           + str(number) + r'\.png" id="img' + str(number) + r'"[^>]*>')
    pattern = (r'<picture><source type="image/webp" srcset="[^"]+">('
               + img + r')</picture>|(' + img + r')')
    html, count = re.subn(pattern,
        lambda m: f'<picture><source type="image/webp" srcset="{url}">'
                  + (m[1] or m[2]) + '</picture>', html)
    if count != 1:
        raise ValueError(f"theme {number}: expected one catalogue image")
    print(f"{number}: {before:,} -> {len(data):,} bytes")
if args.check:
    if html != original:
        raise ValueError("Stale thumbnail references")
elif html != original:
    PAGE.write_text(html, encoding="utf-8", newline="\n")
print(f"Verified 27 thumbnails: {total_before:,} -> {total_after:,} bytes "
      f"({100 * (1-total_after/total_before):.1f}% reduction)")
