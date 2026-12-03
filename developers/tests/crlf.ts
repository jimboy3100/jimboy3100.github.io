// Normalize modified files back to the line ending their HEAD version uses.
// Usage: node crlf.js <repoDir>
'use strict';
import cp = require('child_process');
import fs = require('fs');
import path = require('path');
const { execSync } = cp;

const repo = process.argv[2];
const execOpts = (maxBuffer?: number): { cwd?: string; maxBuffer?: number } => {
  const o: { cwd?: string; maxBuffer?: number } = {};
  if (repo) o.cwd = repo;
  if (maxBuffer !== undefined) o.maxBuffer = maxBuffer;
  return o;
};
const changed = execSync('git -c core.quotepath=off diff --name-only', execOpts()).toString().split('\n').filter(Boolean);
const TEXT = /\.(js|ts|cts|html|htm|css|json|md|txt|xml|svg)$/i;
for (const rel of changed) {
  if (!TEXT.test(rel)) continue; // never touch binary files
  const file = repo ? path.join(repo, rel) : rel;
  if (!fs.existsSync(file)) continue;
  let head: Buffer;
  try { head = execSync('git show HEAD:"' + rel + '"', execOpts(64 * 1024 * 1024)); } catch (_e) { continue; }
  const hs = head.toString('latin1');
  const headCrlf = (hs.match(/\r\n/g) || []).length;
  const headLf = (hs.match(/\n/g) || []).length;
  if (!headLf) continue;
  const wantCrlf = headCrlf / headLf > 0.9;
  const buf = fs.readFileSync(file).toString('latin1');
  const out = wantCrlf ? buf.replace(/\r?\n/g, '\r\n') : buf.replace(/\r\n/g, '\n');
  if (out !== buf) { fs.writeFileSync(file, Buffer.from(out, 'latin1')); console.log('normalized', rel, wantCrlf ? 'CRLF' : 'LF'); }
}
