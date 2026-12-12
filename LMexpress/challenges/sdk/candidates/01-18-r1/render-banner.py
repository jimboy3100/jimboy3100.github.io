"""Optional offline artwork export. Requires CairoSVG and Pillow, not runtime dependencies."""
from pathlib import Path
from io import BytesIO
import cairosvg
from PIL import Image

base = Path(__file__).resolve().parent
image = Image.open(BytesIO(cairosvg.svg2png(url=str(base / "banner-art.svg")))).convert("RGB")
assert image.size == (1200, 630)
image.save(base / "banner-art.webp", format="WEBP", quality=76, method=6)
