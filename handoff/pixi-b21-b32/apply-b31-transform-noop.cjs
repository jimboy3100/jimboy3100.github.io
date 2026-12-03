/* Guarded correction for the B31 live composition owner's redundant transform.
 * Do not apply to a tree lacking the reviewed B31 implementation. */
'use strict';
const fs=require('node:fs');
const args=process.argv.slice(2);
if(args.length!==2||!['--check','--apply'].includes(args[0])){
    console.error('Usage: node apply-b31-transform-noop.cjs --check|--apply <B31-owner-or-render-pixi-cells.ts>');process.exit(2);
}
const [mode,file]=args,src=fs.readFileSync(file,'utf8');
const old="s.setTransform(st.matrix);s.globalAlpha=st.alpha;s.globalCompositeOperation='source-over';s.filter='none';";
const indent=src.includes('\r\n')?'\r\n':'\n';
const before=src.indexOf(old);
if(!src.includes('_lmPixiJellySnapshot(')||!src.includes('_lmPixiSuffixWithStyle(')||!src.includes('_lmPixiSuffixReplay('))throw Error('Requires B31 owner; do not apply to published pre-B31 source.');
if(before<0||before!==src.lastIndexOf(old))throw Error('Missing/ambiguous B31 transform anchor; reconcile manually.');
const lead=src.slice(src.lastIndexOf('\n',before)+1,before);
if(!/^\s*$/.test(lead))throw Error('Unexpected transform statement layout.');
const replacement=[
    'const current=s.getTransform(),next=st.matrix;',
    '// Canvas current paths may lose precision on redundant transform reassignment.',
    'if(current.a!==next.a||current.b!==next.b||current.c!==next.c||',
    '    current.d!==next.d||current.e!==next.e||current.f!==next.f)s.setTransform(next);',
    "s.globalAlpha=st.alpha;s.globalCompositeOperation='source-over';s.filter='none';"
].join(indent+lead);
const output=src.slice(0,before)+replacement+src.slice(before+old.length);
if(mode==='--apply')fs.writeFileSync(file,output,'utf8');
console.log(mode==='--check'?'B31 exact anchor verified; no file changed.':'B31 redundant-transform guard applied; real transform changes preserved.');
