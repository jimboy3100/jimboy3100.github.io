/* One HUD hide: Show/hide HUD (Alt+H) hides the whole HUD with the capture chip of the former
 * Screenshot mode; the real ogario/hotkeysCommand.js, application.setShowHUD and loadHotkeys of
 * ogario.v4.js in a vm.
 *   - Screenshot mode is not listed any more; a stored reference to it (mouse, gamepad, radial)
 *     runs Show/hide HUD
 *   - Show/hide HUD toggles the full hide of ogario/modules/smalltools.js; without it the HUD box
 *   - a keyboard key on Screenshot mode moves to Show/hide HUD when that has no key
 * node developers/tests/hudhide.js */
'use strict';
import vm = require('vm');
import sourcePaths = require('./lib/source-paths');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

const hkSrc = _lmReadSource(_lmResolvePath('ogario/' + 'hotkeysCommand.js'));
const ogSrc = _lmReadSource('ogario/ogario.v4.js');
let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };
const J = (v: unknown): string => JSON.stringify(v);

/* application.setShowHUD, extracted */
const sStart = ogSrc.indexOf('        setShowHUD() {');
const sEnd = ogSrc.indexOf('        setShowGrid() {', sStart);
check('setShowHUD found', sStart > 0 && sEnd > sStart);

interface HotkeyEntry {
    defaultKey: string;
    keyDown(): void;
}
function load(withTools: boolean) {
    const calls: string[][] = [];
    const ctx: {
        console: Console;
        Object: ObjectConstructor;
        String: StringConstructor;
        Array: ArrayConstructor;
        JSON: JSON;
        Math: Math;
        lmT(k: string): string;
        textLanguage: Record<string, unknown>;
        chatCommand: Record<string, unknown>;
        toastr: { info(): void };
        window?: unknown;
        $?: (sel: string) => { toggle(): void; trigger(): void; val(): string };
        LMSmallTools?: { shotToggle(): void; toggle(n: string): void; capture(): void };
        application?: unknown;
        hotkeysCommand?: Record<string, HotkeyEntry>;
    } = { console, Object, String, Array, JSON, Math, lmT: k => k, textLanguage: {}, chatCommand: {}, toastr: { info() { } } };
    ctx.window = ctx;
    ctx.$ = sel => ({ toggle() { calls.push(['toggle', sel]); }, trigger() { }, val() { return ''; } });
    if (withTools) ctx.LMSmallTools = { shotToggle() { calls.push(['hide all']); }, toggle(n) { calls.push(['window', n]); }, capture() { calls.push(['capture']); } };
    vm.createContext(ctx);
    ctx.application = vm.runInContext('({\n' + ogSrc.slice(sStart, sEnd) + '\n})', ctx);
    vm.runInContext(hkSrc, ctx);
    return { hc: ctx.hotkeysCommand as Record<string, HotkeyEntry>, calls };
}

{
    const { hc, calls } = load(true);
    check('Screenshot mode is not listed any more', Object.keys(hc).indexOf('hk-screenshotMode') < 0);
    /* the Capture and Screenshot window hotkeys were deleted by the owner (commit 272832369
     * "remove unused hotkeys"); Alt+H stays and its Capture chip still captures */
    check('Show/hide HUD keeps Alt+H; the Capture and Screenshot window hotkeys are gone (owner, 272832369)', hc['hk-showHUD'].defaultKey === 'ALT+H' && !('hk-screenshotCapture' in hc) && !('hk-screenshotTool' in hc));
    hc['hk-showHUD'].keyDown();
    check('Alt+H hides the whole HUD (the former Screenshot mode, with its Capture chip)', J(calls) === J([['hide all']]));
    calls.length = 0;
    check('a stored Screenshot mode reference (mouse / gamepad / radial) runs Show/hide HUD', Object.prototype.hasOwnProperty.call(hc, 'hk-screenshotMode') && (hc['hk-screenshotMode'].keyDown(), J(calls) === J([['hide all']])));
}
{
    const { hc, calls } = load(false);
    hc['hk-showHUD'].keyDown();
    check('without the small tools module: the HUD box as before', J(calls) === J([['toggle', '#overlays-hud']]));
}

/* loadHotkeys, extracted */
{
    const start = ogSrc.indexOf('        loadHotkeys() {');
    let i = ogSrc.indexOf('{', start), d = 0;
    for (; i < ogSrc.length; i++) { const c = ogSrc[i]; if (c === '{') d++; else if (c === '}') { d--; if (!d) break; } }
    const body = ogSrc.slice(start, i + 1);
    /* the rule for commands merged into others (lmRenameOldHotkeys), which loadHotkeys calls */
    const rs = ogSrc.indexOf('function lmRenameOldHotkeys(map) {'), re = ogSrc.indexOf('\n}', rs);
    const renameSrc = ogSrc.slice(rs, re + 2);
    function run(stored: Record<string, string>): Record<string, string> {
        const ctx: {
            JSON: JSON; Object: ObjectConstructor; String: StringConstructor;
            hotkeys: unknown; chatCommand: Record<string, unknown>;
            readLocalStorageJSON(k: string): unknown;
            out?: Record<string, string>;
        } = { JSON, Object, String, hotkeys: null, chatCommand: {}, readLocalStorageJSON: k => (k === 'ogarioHotkeys' ? JSON.parse(JSON.stringify(stored)) : null) };
        vm.createContext(ctx);
        vm.runInContext(renameSrc, ctx);
        vm.runInContext('var setup = {' + body + ', migrateBrowserSpecificHotkeys() {}, migrateMouseControls() {}, addMissingDefaultHotkeys() {}, syncMessageKey() {}, loadDefaultHotkeys() {} }; setup.loadHotkeys(); var out = hotkeys;', ctx);
        return ctx.out as Record<string, string>;
    }
    let h = run({ 'F9': 'hk-screenshotMode', 'Q': 'hk-feed' });
    check('a key on Screenshot mode goes to Show/hide HUD when that has no key', h.F9 === 'hk-showHUD' && h.Q === 'hk-feed');
    h = run({ 'F9': 'hk-screenshotMode', 'ALT+H': 'hk-showHUD' });
    check('Show/hide HUD keeps Alt+H; the Screenshot mode key is free again', h['ALT+H'] === 'hk-showHUD' && !('F9' in h));
    h = run({ 'ALT+H': 'hk-showHUD', 'W': 'hk-split' });
    check('nothing changes without Screenshot mode', J(h) === J({ 'ALT+H': 'hk-showHUD', 'W': 'hk-split' }));
}

console.log(fail ? fail + ' failed' : 'all HUD hide checks passed');
process.exit(fail ? 1 : 0);
