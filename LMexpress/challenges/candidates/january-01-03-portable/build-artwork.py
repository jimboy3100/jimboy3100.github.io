#!/usr/bin/env python3
"""Compile independent TikZ artwork; no network, shell escape or AI assets."""
from pathlib import Path
from tempfile import TemporaryDirectory
import argparse, subprocess
from PIL import Image, ImageChops
ROOT = Path(__file__).resolve().parent

def run(*args, cwd):
    p = subprocess.run(args, cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    if p.returncode:
        raise RuntimeError(p.stdout)

def render(assets, name, size, destination, reference=None):
    with TemporaryDirectory() as work:
        work = Path(work)
        run('pdflatex', '-no-shell-escape', '-interaction=nonstopmode', '-halt-on-error', '-output-directory='+str(work), name+'.tex', cwd=assets)
        run('pdftoppm', '-png', '-singlefile', '-scale-to-x', str(size[0]), '-scale-to-y', str(size[1]), str(work/(name+'.pdf')), str(work/'render'), cwd=assets)
        with Image.open(work/'render.png') as image:
            image = image.convert('RGB')
            assert image.size == size
            if reference is not None:
                with Image.open(reference) as ref:
                    diff=ImageChops.difference(image,ref.convert('RGB'))
                    if diff.getbbox() is not None:
                        raise RuntimeError('Reference pixels differ: '+str(reference))
            destination.parent.mkdir(exist_ok=True, parents=True)
            if destination.suffix == '.png': image.save(destination)
            else: image.save(destination, 'WEBP', quality=90, method=6)
            print(f'{destination.relative_to(ROOT)}: {size[0]}x{size[1]}, {destination.stat().st_size} bytes')

def main():
    p=argparse.ArgumentParser(); p.add_argument('--day',choices=['01','02','03']); p.add_argument('--verify-reference',action='store_true',help='Require exact pixel equality with approved reference PNG (same renderer versions)'); args=p.parse_args()
    for day in ([args.day] if args.day else ['01','02','03']):
        banner=ROOT/f'january-{day}-r1'/'banner'; assets=banner/'assets'
        render(assets,'banner',(1200,400),banner/'banner.webp', assets/'promo/reference.png' if args.verify_reference else None)
        render(assets,'background-only',(1200,400),assets/'promo/background-only.webp')
        render(assets,'page-hero',(1200,630),banner/'page-hero.webp')
if __name__=='__main__': main()
