/* Compatibility entry point: implementation lives in tools/packaging/bots-zip.js.
 * Existing CLI commands and require() callers keep working. */
import tool = require('./tools/packaging/bots-zip');
export = { FILES: tool.FILES, fileBytes: tool.fileBytes };
if (require.main === module) tool.build();
