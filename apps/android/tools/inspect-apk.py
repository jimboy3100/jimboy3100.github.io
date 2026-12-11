#!/usr/bin/env python3
"""Inspect an APK (badging, XML/resources if aapt2 is installed, ZIP assets & icons)."""
import os
import shutil
import subprocess
import sys
import zipfile


def find_aapt2():
    for candidate in [
        shutil.which("aapt2"),
        r"C:\Program Files (x86)\Android\android-sdk\build-tools\35.0.0\aapt2.exe",
        r"C:\Program Files (x86)\Android\android-sdk\build-tools\34.0.0\aapt2.exe",
    ]:
        if candidate and os.path.isfile(candidate):
            return candidate
    return None


def main():
    if len(sys.argv) < 2:
        print("Usage: python inspect-apk.py <path-to.apk> [--dump-icons <out-dir>]")
        sys.exit(1)

    apk_path = os.path.abspath(sys.argv[1])
    out_dir = None
    if "--dump-icons" in sys.argv:
        idx = sys.argv.index("--dump-icons")
        if idx + 1 < len(sys.argv):
            out_dir = os.path.abspath(sys.argv[idx + 1])

    print(f"APK: {apk_path} ({os.path.getsize(apk_path):,} bytes)")
    with zipfile.ZipFile(apk_path) as zf:
        names = sorted(zf.namelist())
        dex_files = [n for n in names if n.endswith(".dex")]
        assets = [n for n in names if n.startswith("assets/")]
        print(f"DEX files: {dex_files}")
        print(f"Assets ({len(assets)}): {assets}")
        if out_dir:
            os.makedirs(out_dir, exist_ok=True)
            for info in zf.infolist():
                if info.filename.startswith("res/") and info.filename.endswith(".png") and not info.filename.endswith(".9.png"):
                    target = os.path.join(out_dir, os.path.basename(info.filename))
                    with open(target, "wb") as f:
                        f.write(zf.read(info.filename))
            print(f"Extracted PNG resources to {out_dir}")

    aapt2 = find_aapt2()
    if aapt2:
        print("\n--- aapt2 badging ---")
        badging = subprocess.check_output([aapt2, "dump", "badging", apk_path], text=True, errors="replace")
        for line in badging.splitlines():
            if any(k in line for k in ("package:", "sdkVersion", "application-label", "launchable-activity", "uses-permission", "application-icon")):
                print(line)
        print("\n--- AndroidManifest.xml highlights ---")
        tree = subprocess.check_output([aapt2, "dump", "xmltree", apk_path, "--file", "AndroidManifest.xml"], text=True, errors="replace")
        for line in tree.splitlines():
            if any(k in line for k in ("package=", "activity", "scheme", "host", "screenOrientation", "hardwareAccelerated", "usesCleartextTraffic")):
                print(line)
    else:
        print("\n(aapt2 not found on PATH or standard SDK path; skipped binary XML dump)")


if __name__ == "__main__":
    main()
