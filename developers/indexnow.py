"""Manual IndexNow submissions for Legend Mod. No external dependencies or CI."""
# Compatibility entry point: keep old CLI and import users working.
from pathlib import Path
import runpy

_IMPL = Path(__file__).resolve().parent / "tools" / "site" / "indexnow.py"

if __name__ == "__main__":
    runpy.run_path(str(_IMPL), run_name="__main__")
else:
    # Preserve the old module's public names, including ROOT and main.
    globals().update({k: v for k, v in runpy.run_path(str(_IMPL)).items()
                      if not k.startswith("_")})
