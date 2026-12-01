/* Retired standalone test. Kept only as a developer CLI compatibility path.
 * Canonical owners are in fixtures/features.json legacyTestAliases. */
'use strict';
if (process.argv.length > 2) throw new Error('Standalone historical-source mode retired; use canonical test or Git history.');
process.argv.push('--node', '--node-only', '--tests', require('node:path').basename(__filename, '.js'));
require('./run.js');
