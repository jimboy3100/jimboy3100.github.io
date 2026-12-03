/* Types of the top-level engine files (LMexpress/engine/*.js) and the page helpers in LMexpress/utils/
 * that are type-checked (developers/tsconfig.check.json); utils/dyinglight.js has its own
 * dyinglight.d.ts. Left unchecked: minified or vendor code: quadtree.js, foggy.js, buffer.js,
 * senpa_module.js (Emscripten glue); the loader bootstrap copy in ogario.v4.js. */

/* engine/wasm_cells.js: the exports of cell_parser.wasm (the module's own contract, read once after
 * instantiate) and the records parse() builds from its output buffers */
type LmCellParserExports = {
    memory?: WebAssembly.Memory;
    get_eat_buf(): number;
    get_cell_buf(): number;
    get_remove_buf(): number;
    /* (input offset, length, 1 = MultiOgar/legacy protocol) -> address of {eat, cell, remove} counts */
    parse_cells(inputOffset: number, len: number, isLegacy: number): number;
};
interface LmWasmCellRecord {
    id: number; x: number; y: number; size: number; flags: number; extFlags: number;
    r: number; g: number; b: number; hasColor: number; accountId: number;
    skinOff: number; skinLen: number; nameOff: number; nameLen: number; ownerId: number; cellType: number;
}
interface LmWasmCellParse {
    eatEvents: { eater: number; victim: number }[];
    cells: LmWasmCellRecord[];
    removes: number[];
    rawBuf: Uint8Array;
}

/* utils/key-event.js: the fields the KeyEvent constructor sets (modifiers set <name>Key) and what it is made from */
interface LmKeyEvent {
    [key: string]: unknown;
    keyCode: number; charCode: number; type: string;
    ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean;
}
interface LmKeyEventData { keyCode: number; charCode: number; modifiers: string[]; }
/* the page's jQuery under its other name (vendor/jquery; $ is declared in config.d.ts) */
declare var jQuery: any;

/* utils/rotating500images.js (the "rotating" nick easter egg): one flying copy of the profile picture */
interface LmRotatingSprite {
    x: number; y: number; xr: number; yr: number; r: number; scale: number; dx: number; dy: number; dr: number;
}

/* utils/LanguagePackHandler.js: the legacy texts of the chosen language that languages/lm-i18n.js
 * keeps on window (Languageletter*, Premadeletter*, Externalletter*; translator: the pack's author)
 * and the times-opened counter of modules/boot/boot-state.js (localStorage text, then counted up) */
declare var timesopened: any; /* untyped page global: localStorage text that boot-state.js then counts up with ++ (any keeps its window.timesopened as before) */
declare var Externalletter2: string, Externalletter6: string, Externalletter7: string, Externalletter8: string, Externalletter9: string, Languageletter0: string, Languageletter1: string, Languageletter2: string,
    Languageletter3: string, Languageletter4: string, Languageletter5: string, Languageletter6: string, Languageletter6a2: string, Languageletter7: string, Languageletter7a: string, Languageletter8: string,
    Languageletter8a: string, Languageletter9: string, Languageletter9a: string, Languageletter10: string, Languageletter11: string, Languageletter12: string, Languageletter12a: string, Languageletter13: string,
    Languageletter14: string, Languageletter15: string, Languageletter16: string, Languageletter17: string, Languageletter18: string, Languageletter19: string, Languageletter20: string, Languageletter21: string,
    Languageletter22: string, Languageletter23: string, Languageletter24: string, Languageletter25: string, Languageletter25a: string, Languageletter25b: string, Languageletter26: string, Languageletter26a: string,
    Languageletter31: string, Languageletter32: string, Languageletter33: string, Languageletter34: string, Languageletter35: string, Languageletter36: string, Languageletter37a: string, Languageletter37b: string,
    Languageletter39: string, Languageletter40: string, Languageletter41: string, Languageletter41a: string, Languageletter41d: string, Languageletter42: string, Languageletter43: string, Languageletter44: string,
    Languageletter45: string, Languageletter46: string, Languageletter47: string, Languageletter48: string, Languageletter49: string, Languageletter50: string, Languageletter52: string, Languageletter53: string,
    Languageletter54: string, Languageletter55: string, Languageletter56: string, Languageletter57: string, Languageletter58: string, Languageletter59: string, Languageletter60: string, Languageletter61: string,
    Languageletter61a: string, Languageletter61b: string, Languageletter61c: string, Languageletter62: string, Languageletter65: string, Languageletter66: string, Languageletter67: string, Languageletter68: string,
    Languageletter69: string, Languageletter70: string, Languageletter70a: string, Languageletter71: string, Languageletter71a: string, Languageletter71b: string, Languageletter72: string, Languageletter73: string,
    Languageletter74: string, Languageletter75: string, Languageletter75a: string, Languageletter76: string, Languageletter77: string, Languageletter78: string, Languageletter79: string, Languageletter80: string,
    Languageletter81: string, Languageletter82: string, Languageletter82a: string, Languageletter82b: string, Languageletter82c: string, Languageletter82d: string, Languageletter82e: string, Languageletter82f: string,
    Languageletter82g: string, Languageletter83: string, Languageletter84: string, Languageletter85: string, Languageletter86: string, Languageletter87: string, Languageletter87a: string, Languageletter87b: string,
    Languageletter88: string, Languageletter89: string, Languageletter90: string, Languageletter90a: string, Languageletter91: string, Languageletter92: string, Languageletter93: string, Languageletter94: string,
    Languageletter94a: string, Languageletter95: string, Languageletter96: string, Languageletter96a: string, Languageletter97: string, Languageletter97a: string, Languageletter98: string, Languageletter98a: string,
    Languageletter99: string, Languageletter100: string, Languageletter101: string, Languageletter102: string, Languageletter103: string, Languageletter104: string, Languageletter104a: string, Languageletter105: string,
    Languageletter106: string, Languageletter107: string, Languageletter108a: string, Languageletter108b: string, Languageletter109: string, Languageletter109a: string, Languageletter109b: string, Languageletter109c: string,
    Languageletter109d: string, Languageletter110: string, Languageletter111: string, Languageletter112: string, Languageletter113: string, Languageletter114: string, Languageletter115: string, Languageletter116: string,
    Languageletter117: string, Languageletter118: string, Languageletter119: string, Languageletter120: string, Languageletter121: string, Languageletter122: string, Languageletter123: string, Languageletter124: string,
    Languageletter125: string, Languageletter126: string, Languageletter127: string, Languageletter128: string, Languageletter129: string, Languageletter130: string, Languageletter131: string, Languageletter132: string,
    Languageletter133: string, Languageletter134: string, Languageletter136: string, Languageletter137: string, Languageletter170: string, Languageletter190: string, Languageletter231: string, Languageletter232: string,
    Languageletter278: string, Languageletter279: string, Languageletter280: string, Languageletter281: string, Languageletter282: string, Languageletter283: string, Languageletter284: string, Languageletter284a: string,
    Languageletter285: string, Languageletter287: string, Languageletter288: string, Languageletter289: string, Languageletter290: string, Languageletter290a: string, Languageletter290b: string, Languageletter290c: string,
    Languageletter291: string, Languageletter291a: string, Languageletter291b: string, Languageletter291c: string, Languageletter292: string, Languageletter293: string, Languageletter294: string, Languageletter295: string,
    Languageletter295a: string, Languageletter295b: string, Languageletter298: string, Languageletter299: string, Languageletter300: string, Languageletter301: string, Languageletter302: string, Languageletter303: string,
    Languageletter304: string, Languageletter305: string, Languageletter306: string, Languageletter307: string, Languageletter308: string, Languageletter309: string, Languageletter311: string, Languageletter312: string,
    Languageletter313: string, Languageletter314: string, Languageletter315: string, Languageletter316: string, Languageletter317: string, Languageletter318: string, Languageletter319: string, Languageletter320: string,
    Languageletter321: string, Languageletter322: string, Languageletter323: string, Languageletter324: string, Languageletter325: string, Languageletter326: string, Languageletter327: string, Languageletter328: string,
    Languageletter329: string, Languageletter330: string, Languageletter331: string, Languageletter333: string, Languageletter333a: string, Languageletter334: string, Languageletter334a: string, Languageletter335: string,
    Languageletter336: string, Languageletter337: string, Languageletter338: string, Languageletter339: string, Languageletter340: string, Languageletter341: string, Languageletter342: string, Languageletter342a: string,
    Languageletter342b: string, Languageletter342c: string, Languageletter342d: string, Languageletter343: string, Languageletter344: string, Languageletter347: string, Languageletter348: string, Languageletter349: string,
    Languageletter352: string, Languageletter354: string, Languageletter355: string, Languageletter356: string, Languageletter357: string, Languageletter358: string, Languageletter359: string, Languageletter360: string,
    Languageletter361: string, Languageletter362: string, Languageletter363: string, Languageletter364: string, Premadeletter130: string, Premadeletter141: string, Premadeletter142: string, Premadeletter143: string, Premadeletter144: string,
    Premadeletter145: string, translator: string;

/* engine/autoplay.js (the autoplay bot): the escape / chase / feed point calcTarget sends with the
 * food target (unset: no point) and the virus ids it keeps on window and reads by the bare name */
interface LmApTarget { x?: number; y?: number; }
declare var FlagVirusCells: CellId[];

/* engine/wasm_quadtree.js (the jelly collision index): a query box */
interface LmQtBox { x: number; y: number; w: number; h: number; }

/* utils/DiscordSIP.user.js: the userscript manager function it registers its menu command with
 * (@grant; absent when the page loads the file itself) */
declare var GM_registerMenuCommand: ((caption: string, fn: () => void, accessKey?: string) => unknown) | undefined;

/* utils/legendhelper.js: the theme-aware URL helper (modules/theme/theme-data.js puts it on window;
 * absent before that loads, so its readers check typeof first) */
declare var lmThemeUrl: (url: string) => string;

/* engine/autoplay.ts globals on window */
interface Window {
    autoteammatenicks: unknown[];
    targetFood: LmCell | null;
    autoPlay: boolean;
    _cooldownSplitUntil: number;
    _cooldownVirusUntil: number;
    _cooldownBiggerUntil: number;
    _cooldownSmallerUntil: number;
    _lmTeamFeedUntil?: number;
    bestDist: number;
    DistanceX: number[]; DistanceY: number[]; DistanceName: string[]; DistanceId: CellId[];
    DangerDistanceX: number[]; DangerDistanceY: number[]; DangerDistanceName: string[];
    VirusDistanceX: number[]; VirusDistanceY: number[];
    BadCellsDistanceX: number[]; BadCellsDistanceY: number[]; BadCellsDistanceName: string[];
    FlagDangerCells: CellId[]; FlagVirusCells: CellId[];
    SandwichCellCase: 0 | 1 | 2 | 3 | null;
    teammatenicks: string[];
}
