/* Compatibility entry point: implementation lives in tools/packaging/extension-zip.js.
 * Existing CLI commands and require() callers keep working. */
import tool = require('./tools/packaging/extension-zip');
export = { firefoxManifest: tool.firefoxManifest, packageFiles: tool.packageFiles, writeZip: tool.writeZip };
if (require.main === module) tool.build();
