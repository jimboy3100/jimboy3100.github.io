/* Compatibility entry point: implementation lives alongside loader/shared.js.
 * Keep the original CLI, exports and generated loader marker text stable. */
import tool = require('./loader/build.js');
export = { build: tool.build, run: tool.run, region: tool.region, TARGETS: tool.TARGETS };
if (require.main === module) tool.main();
