/* Compatibility entry point: implementation lives in tools/packaging/bots-zip.js.
 * Existing CLI commands and require() callers keep working. */
const tool = require('./tools/packaging/bots-zip.js');
module.exports = { FILES: tool.FILES, fileBytes: tool.fileBytes };
if (require.main === module) tool.build();
