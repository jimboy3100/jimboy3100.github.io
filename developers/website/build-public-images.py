"""Generate lossless public-site WebP variants; never replace the original image files.

Requires Pillow with WebP support on the developer machine.
Run from any directory; --check validates existing assets without encoding.
"""
from pathlib import Path
import argparse
import hashlib
import io
import re
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "LMexpress/assets/icons"
VARIANTS = ASSETS / "public-webp"
URL = "/LMexpress/assets/icons/"
FILES = {
    "index.html": ("iconmod3.png", "MultiOgarExp.png"),
    "Lc/Lc.html": ("iconLc.png", "iconLcclanpic0.png", "Lcclan6.png",
                   "Lcclan7.png", "Lcclan8.png", "Lcclan5.gif", "Lcclan27.png"),
    "LMmobile/index.html": ("iconmod3.png", "iconLMbannerwhite.png"),
    "developers/videoskins.html": ("iconExampleGitHubVideoSkins.png", "iconLMbannerwhite.png"),
}
EXPECTED = {"Lcclan6.png": 2}
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--check", action="store_true")
args = parser.parse_args()
if not args.check:
    VARIANTS.mkdir(exist_ok=True)
original_bytes = variant_bytes = 0
variant_urls = {}

def pixels(image):
    return image.convert("RGBA").tobytes()

def variant(name):
    global original_bytes, variant_bytes
    if name in variant_urls:
        return variant_urls[name]
    original = ASSETS / name
    target = VARIANTS / (Path(name).stem + ".webp")
    with Image.open(original) as src:
        if src.format not in ("PNG", "GIF") or getattr(src, "n_frames", 1) != 1:
            raise ValueError(f"{name}: expected a single PNG or GIF frame")
        if not args.check:
            out = io.BytesIO()
            # Do not discard RGB values under fully transparent pixels.
            kwargs = {"lossless": True, "method": 6, "exact": True}
            if src.info.get("icc_profile"):
                kwargs["icc_profile"] = src.info["icc_profile"]
            (src.convert("RGBA") if src.format == "GIF" else src).save(out, format="WEBP", **kwargs)
            data = out.getvalue()
        else:
            data = target.read_bytes()
        with Image.open(io.BytesIO(data)) as decoded:
            if decoded.size != src.size or pixels(decoded) != pixels(src):
                raise ValueError(f"{name}: lossless verification failed")
            if decoded.info.get("icc_profile") != src.info.get("icc_profile"):
                raise ValueError(f"{name}: ICC profile differs")
    if len(data) >= original.stat().st_size:
        raise ValueError(f"{name}: variant is not smaller")
    if not args.check and (not target.exists() or target.read_bytes() != data):
        target.write_bytes(data)
    original_bytes += original.stat().st_size
    variant_bytes += len(data)
    print(f"{name}: {original.stat().st_size:,} -> {len(data):,} bytes")
    variant_urls[name] = URL + "public-webp/" + target.name + "?v=" + hashlib.sha256(data).hexdigest()[:12]
    return variant_urls[name]

for page, names in FILES.items():
    path = ROOT / page
    text = path.read_text(encoding="utf-8")
    initial = text
    for name in names:
        url = variant(name)
        img = r'<img\b[^>]*\bsrc="(?:https://www\.legendmod\.ml)?' + re.escape(URL + name) + r'"[^>]*>'
        # Match either the original IMG or this generator's existing wrapper.
        wrapper = (r'<picture class="lm-web-picture"><source type="image/webp" '
                   r'srcset="[^"]+">(' + img + r')</picture>|(' + img + r')')
        def render(match):
            original = match.group(1) or match.group(2)
            return ('<picture class="lm-web-picture"><source type="image/webp" '
                    f'srcset="{url}">{original}</picture>')
        text, count = re.subn(wrapper, render, text)
        if count != EXPECTED.get(name, 1):
            raise ValueError(f"{page}: unexpected number of {name} images: {count}")
    if args.check:
        if initial != text:
            raise ValueError(f"{page}: stale generated picture markup")
    elif initial != text:
        path.write_text(text, encoding="utf-8", newline="\n")
print(f"Verified {original_bytes:,} -> {variant_bytes:,} bytes "
      f"({original_bytes - variant_bytes:,} saved across unique assets)")
