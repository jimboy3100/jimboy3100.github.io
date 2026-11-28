/* Compatibility entry point: implementation lives in tools/packaging/extension-zip.js.
 * Existing CLI commands and require() callers keep working. */
const tool = require('./tools/packaging/extension-zip.js');
module.exports = { firefoxManifest: tool.firefoxManifest, packageFiles: tool.packageFiles, writeZip: tool.writeZip };
if (require.main === module) tool.build();
