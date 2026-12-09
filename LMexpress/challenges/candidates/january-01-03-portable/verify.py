from pathlib import Path
import subprocess,shutil
root=Path(__file__).resolve().parent
subprocess.run(['tsc','-p','tsconfig.json'],cwd=root,check=True)
for day in ('01','02','03'):
    p=root/f'january-{day}-r1'
    shutil.rmtree(p/'build',ignore_errors=True);(p/'build').mkdir()
    for module in (f'january{day}','day'):
        (p/'build'/f'{module}.js').write_text(f"module.exports = require('../../build/january-{day}-r1/src/{module}.js');\n")
    print(f'January {day}',flush=True)
    subprocess.run(['node','tests/regression.cjs'],cwd=p,check=True)
for js in (root/'build').rglob('*.js'):subprocess.run(['node','--check',str(js)],check=True)
for name in ('dispatch','differential','canonical'):
    subprocess.run(['node',f'tests/{name}.cjs'],cwd=root,check=True)
