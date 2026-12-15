/* CORE-START */
var Converter = (function () {
  'use strict';
  /* a parsed JSON object (an export or one of its sections); the named members are the ones the code reads by name */
  interface JsonObj { [key: string]: unknown }
  interface ExportFile extends JsonObj {
    version?: unknown; deltaHotkeys?: unknown; settings?: unknown; ogarioThemeSettings?: unknown; ogarioPlayerProfiles?: unknown;
    ogarioHotkeys?: unknown; ogarioCommands?: unknown; ogarioSettings?: unknown; ogarioHotkeysKnown?: unknown;
  }
  /* a Delta binding of deltaHotkeys: key k, mouse button m, command text data */
  interface DeltaBinding extends JsonObj { m?: unknown; k?: unknown; data?: unknown }
  interface ThemeSection extends JsonObj { ghostCellsAlpha?: unknown }
  interface MouseButton { d: string; l: string; old: string; flag: string; def: string }
  interface ValueBase { d: string; d2?: string; l: string; guess?: boolean }
  interface BoolValue extends ValueBase { t: 'b'; invert?: boolean }
  interface NumberValue extends ValueBase { t: 'n'; lr: number[]; dr: number[] }
  interface TextValue extends ValueBase { t: 's'; lchoices?: string[]; url?: boolean }
  type ValueEntry = BoolValue | NumberValue | TextValue;
  interface ColorTarget { l: string; guess?: boolean | undefined }
  interface ColorSource { d: string; guess?: boolean | undefined }
  interface FontKeys { d: string; preset: string; fam: string; wt: string }
  interface LmFontEntry { key: string; family: string; bold: boolean }
  interface Rgba { r: number; g: number; b: number; a: number }
  interface ActionName { name: string | null; reason: string }
  interface ReportItem { group: string; key: string; guess: boolean; note: string }
  interface SkipItem { group: string; key: string; reason: string }
  interface Report { converted: ReportItem[]; skipped: SkipItem[]; notes: string[] }
  interface DeltaSlot { m?: string; k?: string; data?: string }
  interface Handled {
    version?: boolean; deltaHotkeys?: boolean; settings?: boolean; ogarioThemeSettings?: boolean; ogarioPlayerProfiles?: boolean;
    ogarioHotkeys?: boolean; ogarioCommands?: boolean; ogarioSettings?: boolean; ogarioHotkeysKnown?: boolean;
    [key: string]: boolean | undefined;
  }
  interface LmOutput {
    ogarioCommands?: JsonObj; ogarioHotkeys?: Record<string, string>; ogarioHotkeysKnown?: string[];
    ogarioPlayerProfiles?: JsonObj[]; ogarioSettings?: JsonObj; ogarioThemeSettings?: JsonObj;
  }
  interface DeltaOutput {
    version: number; deltaHotkeys?: Record<string, DeltaSlot>; ogarioPlayerProfiles?: JsonObj[]; settings?: JsonObj; ogarioThemeSettings?: JsonObj;
  }
  interface Conversion { output: LmOutput | DeltaOutput; report: Report }
  /* what run() answers: the converted export, a refusal with the report of why, or a refusal before any conversion */
  type RunResult =
    | { ok: true; from: string; to: string; output: LmOutput | DeltaOutput; report: Report; text: string }
    | { ok: false; error: string; from: string; to: string; report: Report }
    | { ok: false; error: string; from?: undefined; to?: undefined; report?: undefined };

  var PLACEHOLDER_COMMAND = 'HotKey command';
  var DELTA_MAX_COMMAND = 14;   // Delta exports carry commands 0 to 14
  var LM_MAX_COMMAND = 50;      // LegendMod keeps the texts of commands 0 to 50
  var LM_MAX_COMMAND_KEY = 30;  // LegendMod's Hotkeys window has keys for commands 0 to 30
  var FONT_SIZE = '2500px';     // size token Delta uses in its font shorthand

  // Every command of LegendMod's Hotkeys window (LMexpress/engine/hotkeysCommand.ts).
  var LM_ACTIONS = ['hk-Autoplay', 'hk-autoResp', 'hk-bots-ai', 'hk-bots-feed', 'hk-bots-macrofeed', 'hk-bots-split', 'hk-chatMessage',
    'hk-cineAddKey', 'hk-cineDeleteKey', 'hk-cineNudgeBack', 'hk-cineNudgeBackBig', 'hk-cineNudgeFwd', 'hk-cineNudgeFwdBig', 'hk-cinePreview',
    'hk-clearChat', 'hk-closeWindow', 'hk-copyLb', 'hk-crazyDoubleSplit', 'hk-customMapTexture', 'hk-dance', 'hk-doubleBotSplit', 'hk-tripleBotSplit',
    'hk-doubleSplit', 'hk-feed', 'hk-freeSpectate', 'hk-GhostCellsInfo', 'hk-hideBots', 'hk-hideChat', 'hk-ingameSpectatorMode', 'hk-limitposition',
    'hk-lineSplit', 'hk-macroFeed', 'hk-macroFeedPerm', 'hk-middleMultiView', 'hk-minimapDraw', 'hk-multiboxFollowMouse',
    'hk-multiboxOff', 'hk-multiboxswap', 'hk-pause', 'hk-popBotSplit', 'hk-popSplit', 'hk-quickResp', 'hk-radialEditor',
    'hk-radialMenu', 'hk-resetZoom', 'hk-scanTrick', 'hk-serverSearch', 'hk-showBgSectors', 'hk-showFood', 'hk-showGrid',
    'hk-showHUD', 'hk-showLb', 'hk-showMass', 'hk-showMiniMap', 'hk-showMiniMapGuides', 'hk-showNames', 'hk-showOppColors',
    'hk-showSkins', 'hk-showSpectator', 'hk-showSplitInd', 'hk-showSplitRange', 'hk-showStats', 'hk-showTeammatesInd',
    'hk-showTime', 'hk-showTop5', 'hk-specNextTop', 'hk-split', 'hk-split16', 'hk-splitBot16', 'hk-splitBot32', 'hk-starburst', 'hk-toggleAutoZoom',
    'hk-toggleCells', 'hk-toggleDeath', 'hk-toggleSkins', 'hk-tripleSplit', 'hk-voiceChat', 'hk-wave',
    'hk-zoom1', 'hk-zoom2', 'hk-zoom3', 'hk-zoom4', 'hk-zoom5'];
  for (var lc = 0; lc <= LM_MAX_COMMAND_KEY; lc++) LM_ACTIONS.push('hk-comm' + lc);

  // Hotkey actions Delta exports, as Delta names them.
  var DELTA_ACTIONS = [
    'hk-feed', 'hk-macroFeed', 'hk-split', 'hk-doubleSplit', 'hk-popSplit', 'hk-tripleSplit', 'hk-split16',
    'hk-switchPlayer', 'hk-quickResp', 'hk-despawn', 'hk-autoResp', 'hk-pause', 'hk-dance', 'hk-wave',
    'hk-showMiniMap', 'hk-hideChat', 'hk-clearChat', 'hk-chatMessage', 'hk-showHUD', 'hk-showLb', 'hk-copyLb',
    'hk-showTop5', 'hk-customMapTexture', 'hk-undefined', 'hk-switchCamera', 'hk-switchMarker',
    'hk-switchMergeIndicator', 'hk-showSplitRange', 'hk-showSplitInd', 'hk-showTeammatesInd', 'hk-showOppColors',
    'hk-toggleSkins', 'hk-transparentSkins', 'hk-showSkins', 'hk-toggleCells', 'hk-showFood', 'hk-showGrid',
    'hk-toggleAutoZoom', 'hk-resetZoom', 'hk-showBgSectors', 'hk-showNames', 'hk-hideTeammatesNames',
    'hk-showMass', 'hk-zoom1', 'hk-zoom2', 'hk-zoom3', 'hk-zoom4', 'hk-zoom5', 'hk-bots-split',
    'hk-bots-split-x2', 'hk-bots-split-x3', 'hk-bots-split-x4', 'hk-bots-split-x5', 'hk-bots-macroFeed', 'hk-bots-ai'
  ];

  // Action names that differ between the two mods (Delta name -> LegendMod name).
  var ACTION_D2L: Record<string, string> = { 'hk-switchPlayer': 'hk-multiboxswap', 'hk-bots-macroFeed': 'hk-bots-macrofeed',
    'hk-bots-split-x2': 'hk-doubleBotSplit', 'hk-bots-split-x3': 'hk-tripleBotSplit', 'hk-bots-split-x4': 'hk-splitBot16',
    'hk-bots-split-x5': 'hk-splitBot32' };
  var ACTION_L2D: Record<string, string> = {};
  Object.keys(ACTION_D2L).forEach(function (d) { ACTION_L2D[ACTION_D2L[d]] = d; });

  // Mouse buttons. Delta binds them in "m" (LEFT MOUSE ... KEY5 MOUSE); LegendMod binds them as keys of its
  // hotkey list (MOUSE LEFT ... MOUSE 5; MOUSE WHEEL is the middle button). Older LegendMod exports also have
  // one setting and one on switch per button, moved into the hotkey list when LegendMod loads them.
  var MOUSE: MouseButton[] = [
    { d: 'LEFT MOUSE', l: 'MOUSE LEFT', old: 'leftClick', flag: 'mouseSplit', def: 'hk-split' },
    { d: 'MIDDLE MOUSE', l: 'MOUSE WHEEL', old: 'middleClick', flag: 'mouseWheelClick', def: 'hk-multiboxswap' },
    { d: 'RIGHT MOUSE', l: 'MOUSE RIGHT', old: 'rightClick', flag: 'mouseFeed', def: 'hk-split' },
    { d: 'KEY4 MOUSE', l: 'MOUSE 4', old: 'mouse4Click', flag: 'mouseCommand4', def: '' },
    { d: 'KEY5 MOUSE', l: 'MOUSE 5', old: 'mouse5Click', flag: 'mouseCommand5', def: '' }
  ];
  var MOUSE_BY_D: Record<string, MouseButton> = {}, MOUSE_BY_L: Record<string, MouseButton> = {}, MOUSE_OLD_KEYS: Record<string, boolean> = {};
  MOUSE.forEach(function (x) { MOUSE_BY_D[x.d] = x; MOUSE_BY_L[x.l] = x; MOUSE_OLD_KEYS[x.old] = true; MOUSE_OLD_KEYS[x.flag] = true; });

  // Keyboard key names that differ (Delta name -> LegendMod name). Letters, digits, F1-F24, arrows,
  // SPACE, ENTER, TAB, SHIFT, ESC, DEL, HOME, END, PAUSE, TILDE and = have the same name in both.
  var KEY_D2L: Record<string, string> = {
    BACK_SPACE: 'BACKSPACE', CAPS_LOCK: 'CAPSLOCK', PAGE_UP: 'PGUP', PAGE_DOWN: 'PGDN', INSERT: 'INS',
    OS_KEY: 'META', CONTEXT_MENU: 'MENU', NUM_LOCK: 'NUMLOCK', SCROLL_LOCK: 'SCROLLLOCK',
    MULTIPLY: 'NUM*', ADD: '+', SUBTRACT: '-', DECIMAL: 'NUM.', DIVIDE: 'NUM/',
    HYPHEN_MINUS: '-', MINUS: '-', SEMICOLON: ';', COMMA: ',', PERIOD: '.', SLASH: '/',
    OPEN_BRACKET: '[', BACK_SLASH: '\\', CLOSE_BRACKET: ']', QUOTE: "'"
  };
  var KEY_L2D: Record<string, string> = {
    BACKSPACE: 'BACK_SPACE', CAPSLOCK: 'CAPS_LOCK', PGUP: 'PAGE_UP', PGDN: 'PAGE_DOWN', INS: 'INSERT',
    META: 'OS_KEY', MENU: 'CONTEXT_MENU', NUMLOCK: 'NUM_LOCK', SCROLLLOCK: 'SCROLL_LOCK',
    'NUM*': 'MULTIPLY', '+': 'ADD', '-': 'MINUS', 'NUM.': 'DECIMAL', 'NUM/': 'DIVIDE',
    ';': 'SEMICOLON', ',': 'COMMA', '.': 'PERIOD', '/': 'SLASH', '[': 'OPEN_BRACKET', '\\': 'BACK_SLASH',
    ']': 'CLOSE_BRACKET', "'": 'QUOTE'
  };
  for (var nk = 0; nk <= 9; nk++) { KEY_D2L['NUMPAD' + nk] = 'NUM' + nk; KEY_L2D['NUM' + nk] = 'NUMPAD' + nk; }

  // The key names each mod gives a key press (after CTRL+, ALT+ or CTRL+ALT+): LegendMod's getPressedKey
  // (hotkeys-setup.ts) and Delta's key table, as far as the other mod has the key. A name outside these (a
  // typo, another mod's spelling such as PAGE_UP in a LegendMod export) is never pressed: not converted.
  var SAME_KEYS = ['LEFT', 'UP', 'RIGHT', 'DOWN', 'SPACE', 'ENTER', 'TAB', 'SHIFT', 'ESC', 'DEL', 'HOME', 'END', 'PAUSE', 'TILDE', '=', 'META'];
  for (var kc = 0; kc < 26; kc++) SAME_KEYS.push(String.fromCharCode(65 + kc));
  for (var kd = 0; kd <= 9; kd++) SAME_KEYS.push(String(kd));
  for (var kf = 1; kf <= 24; kf++) SAME_KEYS.push('F' + kf);
  var LM_KEYS: Record<string, boolean> = {}, DELTA_KEYS: Record<string, boolean> = {};
  SAME_KEYS.forEach(function (k) { LM_KEYS[k] = DELTA_KEYS[k] = true; });
  Object.keys(KEY_L2D).forEach(function (k) { LM_KEYS[k] = true; });
  Object.keys(KEY_D2L).forEach(function (k) { DELTA_KEYS[k] = true; });
  // LegendMod refuses these keys in its Hotkeys window (kept by the browser; Escape is bindable since 6f3ca0d0b)
  var LM_REFUSED = /^(CTRL\+W|CTRL\+T|CTRL\+N|CTRL\+TAB|ALT\+TAB|ALT\+F4)$/;

  // Settings: Delta key, LegendMod key, value type (b true/false, n number, s text), the LegendMod
  // range (lr) and the Delta slider range (dr) as [min, max, step], LegendMod's list of values (lchoices),
  // invert = opposite meaning, d2 = a second Delta key with the same LegendMod setting, guess = not confirmed.
  var SETTINGS: ValueEntry[] = [
    { d: 'animation', l: 'animation', t: 'n', lr: [5, 200, 1], dr: [26, 300, 1] },
    { d: 'autoBrewingPotions', l: 'autobrewing', t: 'b' },
    { d: 'autoHideFood', l: 'autoHideFood', t: 'b' },
    { d: 'autoHideFoodOnZoom', l: 'autoHideFoodOnZoom', t: 'b' },
    { d: 'autoHideMass', l: 'autoHideMass', t: 'b' },
    { d: 'autoHideNames', l: 'autoHideNames', t: 'b' },
    { d: 'autoResp', l: 'autoResp', t: 'b' },
    { d: 'autoZoom', l: 'autoZoom', t: 'b' },
    { d: 'centerWeightCamera', l: 'centerWeightCamera', t: 'b' },
    { d: 'cellStroke', l: 'cellContours', t: 'b', guess: true },
    { d: 'cellStrokePlayer', l: 'cellStrokePlayer', t: 'b' },
    { d: 'chatEmoticons', l: 'chatEmoticons', t: 'b' },
    { d: 'chatSounds', l: 'chatSounds', t: 'b' },
    { d: 'customBgSectorsSymbol', l: 'customBgSectorsSymbol', t: 's' },
    { d: 'customSkins', l: 'customSkins', t: 'b' },
    { d: 'cursorTracking', l: 'cursorTracking', t: 'b' },
    { d: 'disableChat', l: 'disableChat', t: 'b' },
    { d: 'ghostCellsNames', l: 'ghostCellsNames', t: 'b' },
    { d: 'hideEnemiesMass', l: 'hideEnemiesMass', t: 'b' },
    { d: 'hideMyMass', l: 'hideMyMass', t: 'b' },
    { d: 'hideMyName', l: 'hideMyName', t: 'b' },
    { d: 'hideTeammatesNames', l: 'hideTeammatesNames', t: 'b' },
    { d: 'hideUserForms', l: 'hideUserForms', t: 'b' },
    { d: 'hudBlur', l: 'hudBlur', t: 'n', lr: [0, 8, 1], dr: [0, 8, 0.01] },
    { d: 'jellyPhysics', l: 'jellyPhisycs', t: 'b' },
    { d: 'lbRightAlign', l: 'lbRightAlign', t: 'b' },
    { d: 'leaderboardLength', l: 'leaderboardlimit', t: 'n', lr: [10, 30, 5], dr: [5, 30, 1] },
    { d: 'macroFeeding', l: 'macroFeeding', t: 'n', lr: [1, 160, 1], dr: [10, 160, 10] },
    { d: 'massStroke', l: 'massStroke', t: 'b' },
    { d: 'massUpdateInterval', l: 'massUpdateInterval', t: 'n', lr: [0, 700, 25], dr: [5, 700, 5] },
    { d: 'mbMultiCursorTracking', l: 'mbMultiCursorTracking', t: 'b' },
    { d: 'mbMultiSplitRange', l: 'mbMultiSplitRange', t: 'b' },
    { d: 'mbSkipCameraScroll', l: 'mbSkipCameraScroll', t: 'b' },
    { d: 'mbSwitchPlayerAfterDeath', l: 'mbSwitchAfterDeath', t: 'b' },
    { d: 'myTransparentSkin', l: 'myTransparentSkin', t: 'b' },
    { d: 'non16Sound', l: 'non16Sound', t: 'b' },
    { d: 'oneColoredTeammates', l: 'oneColoredTeammates', t: 'b' },
    { d: 'oppColors', l: 'oppColors', t: 'b' },
    { d: 'oppRings', l: 'oppRings', t: 'b' },
    { d: 'rainbowFood', l: 'rainbowFood', t: 'b' },
    { d: 'rainbowMapBorders', l: 'rainbowMapBorders', t: 'b' },
    { d: 'shortMass', l: 'shortMass', t: 'b' },
    { d: 'showBgSectors', l: 'showBgSectors', t: 'b' },
    { d: 'showChatBox', l: 'showChatBox', t: 'b' },
    { d: 'showChatImages', l: 'showChatImages', t: 'b' },
    { d: 'showChatVideos', l: 'showChatVideos', t: 'b' },
    { d: 'showExtraMiniMapGuides', l: 'showExtraMiniMapGuides', t: 'b' },
    { d: 'showGhostCells', l: 'showGhostCells', t: 'b' },
    { d: 'showGrid', l: 'showGrid', t: 'b' },
    { d: 'showLbBots', l: 'showLbBots', t: 'b' },
    { d: 'showLbData', l: 'showLbData', t: 'b' },
    { d: 'showLbSectors', l: 'showLbSectors', t: 'b' },
    { d: 'showLbTotal', l: 'showLbTotal', t: 'b' },
    { d: 'showMapBorders', l: 'showMapBorders', t: 'b' },
    { d: 'showMass', l: 'showMass', t: 'b' },
    { d: 'showMessageSenderId', l: 'chatShowId', t: 'b' },
    { d: 'showMiniMap', l: 'showMiniMap', t: 'b' },
    { d: 'showMiniMapGhostCells', l: 'showMiniMapGhostCells', t: 'b' },
    { d: 'showMiniMapGrid', l: 'showMiniMapGrid', t: 'b' },
    { d: 'showMiniMapGuides', l: 'showMiniMapGuides', t: 'b' },
    { d: 'showNames', l: 'noNames', t: 'b', invert: true },
    { d: 'showStats', l: 'showStats', t: 'b' },
    { d: 'showStatsFPS', l: 'showStatsFPS', t: 'b' },
    { d: 'showStatsMass', l: 'showStatsMass', t: 'b' },
    { d: 'showStatsN16', l: 'showStatsN16', t: 'b' },
    { d: 'showStatsPING', l: 'showStatsPING', t: 'b' },
    { d: 'showStatsPPS', l: 'showStatsPPS', t: 'b' },
    { d: 'showStatsSTE', l: 'showStatsSTE', t: 'b' },
    { d: 'showStatsScore', l: 'showStatsScore', t: 'b' },
    { d: 'showTime', l: 'showTime', t: 'b' },
    { d: 'showTop5', l: 'showTop5', t: 'b' },
    { d: 'spawnWaveEffect', l: 'spawnWaveEffect', t: 'b' },
    { d: 'spikedViruses', l: 'virusSpikes', t: 'b' },
    { d: 'splitRange', l: 'splitRange', t: 'b' },
    { d: 'teamboardLength', l: 'teamboardlimit', t: 'n', lr: [5, 40, 5], dr: [5, 30, 1] },
    { d: 'teammatesInd', l: 'teammatesInd', t: 'b' },
    { d: 'timeHudTemplate', l: 'timeHudTemplate', t: 's',
      lchoices: ['', '%H:%i:%s', '%Y-%m-%d %H:%i:%s', '%d.%m.%Y, %H:%i:%s', '%m/%d/%Y %h:%i:%s %A', '%d/%m/%Y %h:%i:%s %A'] },
    { d: 'vanillaSkins', l: 'vanillaSkins', t: 'b' },
    { d: 'virColors', l: 'virColors', t: 'b' },
    // LegendMod folds its own old virusEatSound and virusPopSound into virusSound: either one on turns it on
    { d: 'virusEatSound', d2: 'virusPopSound', l: 'virusSound', t: 'b' },
    { d: 'virusFeedSound', l: 'virusFeedSound', t: 'b' },
    { d: 'virusesRange', l: 'virusesRange', t: 'b' },
    { d: 'x16Sound', l: 'x16Sound', t: 'b' }
  ];

  // Theme colours with the same name in both mods.
  var COLOR_SAME = [
    'bgColor', 'gridColor', 'sectorsColor', 'bordersColor', 'namesColor', 'namesStrokeColor', 'massColor',
    'massStrokeColor', 'virusColor', 'virusStrokeColor', 'foodColor', 'safeAreaColor', 'dangerAreaColor',
    'splitRangeColor', 'cursorTrackingColor', 'teammatesIndColor', 'menuMainColor', 'menuBtnTextColor',
    'menuPanelColor', 'menuPanelColor2', 'menuTextColor', 'menuTextColor2', 'hudColor', 'hudMainColor',
    'hudTextColor', 'statsHudColor', 'timeHudColor', 'lbMeColor', 'messageColor', 'messageTextColor',
    'messageTimeColor', 'messageNickColor', 'commandsColor', 'commandsTextColor', 'commandsTimeColor',
    'commandsNickColor', 'chatBoxColor', 'miniMapSectorsColor', 'miniMapGhostCellsColor', 'miniMapGuidesColor',
    'miniMapTeammatesColor', 'miniMapNickColor', 'miniMapNickStrokeColor', 'miniMapMyCellColor',
    'miniMapMyCellStrokeColor'
  ];
  // Theme colours with a different name (bColor / sColor: the rings of bigger and smaller opponents in both).
  var COLOR_RENAMED: { d: string; l: string; guess?: boolean }[] = [
    { d: 'lbFriendColor', l: 'lbTeammateColor2', guess: true },
    { d: 'btnPrimaryColor', l: 'btn1Color' },
    { d: 'bColor', l: 'enemyBColor' },
    { d: 'sColor', l: 'enemySColor' }
  ];

  // Theme numbers and texts: Delta name, LegendMod name, ranges as in SETTINGS; url = a picture address.
  var THEME_PLAIN: ValueEntry[] = [
    { d: 'bordersWidth', l: 'bordersWidth', t: 'n', lr: [2, 200, 2], dr: [2, 200, 2] },
    { d: 'sectorsWidth', l: 'sectorsWidth', t: 'n', lr: [2, 200, 2], dr: [2, 200, 2] },
    { d: 'sectorsX', l: 'sectorsX', t: 'n', lr: [2, 10, 1], dr: [1, 9, 2] },
    { d: 'sectorsY', l: 'sectorsY', t: 'n', lr: [2, 10, 1], dr: [1, 9, 2] },
    { d: 'sectorsfontSize', l: 'sectorsFontSize', t: 'n', lr: [200, 2000, 10], dr: [20, 2000, 10] },
    { d: 'foodSize', l: 'foodSize', t: 'n', lr: [1, 50, 1], dr: [1, 10, 1] },
    { d: 'namesScale', l: 'namesScale', t: 'n', lr: [0.5, 2, 0.1], dr: [0.5, 2, 0.1] },
    { d: 'massScale', l: 'massScale', t: 'n', lr: [1, 5, 1], dr: [1, 5, 0.2] },
    { d: 'virMassScale', l: 'virMassScale', t: 'n', lr: [1, 5, 1], dr: [1, 5, 0.2] },
    { d: 'strokeScale', l: 'strokeScale', t: 'n', lr: [1, 4, 0.1], dr: [0, 2, 0.2] },
    { d: 'cellsAlpha', l: 'cellsAlpha', t: 'n', lr: [0.01, 1, 0.01], dr: [0.3, 1, 0.01] },
    { d: 'skinsAlpha', l: 'skinsAlpha', t: 'n', lr: [0.01, 1, 0.01], dr: [0.3, 1, 0.01] },
    { d: 'cellBrightness', l: 'cellBrightness', t: 'n', lr: [-100, 100, 5], dr: [-100, 100, 2] },
    { d: 'cellSaturation', l: 'cellSaturation', t: 'n', lr: [-100, 100, 5], dr: [-100, 100, 2] },
    { d: 'virusStrokeSize', l: 'virusStrokeSize', t: 'n', lr: [2, 40, 1], dr: [2, 40, 1] },
    { d: 'cursorTrackingSize', l: 'cursorTrackingSize', t: 'n', lr: [2, 20, 1], dr: [4, 20, 1] },
    { d: 'mbRingWidth', l: 'mbRingWidth', t: 'n', lr: [2, 20, 1], dr: [2, 100, 2] },
    { d: 'menuOpacity', l: 'menuOpacity', t: 'n', lr: [0.1, 1, 0.01], dr: [0.7, 1, 0.01] },
    { d: 'menuBlur', l: 'menuBlur', t: 'n', lr: [0, 8, 0.5], dr: [0, 8, 0.01] },
    { d: 'hudTransparency', l: 'hudTransparency', t: 'n', lr: [0.3, 1, 0.01], dr: [0.3, 1, 0.01] },
    { d: 'hudScale', l: 'hudScale', t: 'n', lr: [0.3, 1.5, 0], dr: [0.5, 2, 0.01] },
    { d: 'chatScale', l: 'chatScale', t: 'n', lr: [1, 2, 0.01], dr: [0.6, 2, 0.01] },
    { d: 'chatTextScale', l: 'chatTextScale', t: 'n', lr: [0.6, 2, 0.01], dr: [0.6, 2, 0.01] },
    { d: 'miniMapTeammatesSize', l: 'miniMapTeammatesSize', t: 'n', lr: [4, 10, 0.5], dr: [4, 10, 0.5] },
    { d: 'miniMapNickSize', l: 'miniMapNickSize', t: 'n', lr: [8, 16, 1], dr: [3, 16, 1] },
    { d: 'miniMapNickStrokeSize', l: 'miniMapNickStrokeSize', t: 'n', lr: [0, 6, 1], dr: [0, 6, 1] },
    { d: 'miniMapMyCellSize', l: 'miniMapMyCellSize', t: 'n', lr: [4, 10, 0.5], dr: [4, 10, 0.5] },
    { d: 'miniMapMyCellStrokeSize', l: 'miniMapMyCellStrokeSize', t: 'n', lr: [0, 10, 1], dr: [0, 10, 1] },
    { d: 'menuBg', l: 'menuBg', t: 's', url: true },
    { d: 'customBackground', l: 'customBackground', t: 's', url: true },
    { d: 'customMapLogo', l: 'customMapLogo', t: 's', url: true }
  ];

  // Fonts: Delta CSS shorthand key; LegendMod's font choice (preset) and the family and weight it derives
  // from it whenever the theme loads. LegendMod offers the families of LM_FONTS only, regular (400) or bold (700).
  var FONTS: FontKeys[] = [
    { d: 'nickfont', preset: 'namesFont', fam: 'namesFontFamily', wt: 'namesFontWeight' },
    { d: 'massfont', preset: 'massFont', fam: 'massFontFamily', wt: 'massFontWeight' },
    { d: 'sectorsfont', preset: 'sectorsFont', fam: 'sectorsFontFamily', wt: 'sectorsFontWeight' },
    { d: 'hudFont', preset: 'hudFont', fam: 'hudFontFamily', wt: 'hudFontWeight' },
    { d: 'miniMapFont', preset: 'miniMapFont', fam: 'miniMapFontFamily', wt: 'miniMapFontWeight' },
    { d: 'miniMapNickfont', preset: 'miniMapNickFont', fam: 'miniMapNickFontFamily', wt: 'miniMapNickFontWeight' }
  ];
  // LegendMod's font list (LM_THEME_FONTS of its theme-presets): key is the font choice ('<key>' regular,
  // '<key>-bold' bold where bold is offered), family the family LegendMod stores (quoted when it is no CSS identifier).
  var LM_FONTS: LmFontEntry[] = [
    { key: 'ubuntu', family: 'Ubuntu', bold: true },
    { key: 'roboto', family: 'Roboto', bold: true },
    { key: 'oswald', family: 'Oswald', bold: true },
    { key: 'shojumaru', family: 'Shojumaru', bold: true },
    { key: 'allura', family: 'Allura', bold: true },
    { key: 'titilliumweb', family: 'Titillium Web', bold: true },
    { key: 'exo2', family: "'Exo 2'", bold: true },
    { key: 'play', family: 'Play', bold: true },
    { key: 'pressstart2p', family: "'Press Start 2P'", bold: false },
    { key: 'pacifico', family: 'Pacifico', bold: false },
    { key: 'vt323', family: 'VT323', bold: false }
  ];
  // Delta's VCR OSD Mono has LegendMod's VT323 in its place (VCR OSD Mono's licence gives no right to host it).
  var FONT_STAND_IN = { delta: 'VCR OSD Mono', lm: 'vt323' };

  var PROFILE_FIELDS = ['id', 'nick', 'clanTag', 'skinURL', 'color'];

  var LANG_D = 'Delta\'s menu language. LegendMod\'s "lang" is its voice chat speech language, a different setting: choose the menu language in LegendMod';
  var LANG_L = 'LegendMod\'s voice chat speech language; Delta has no such setting (its "language" is the menu language)';

  // ---------- small helpers ----------
  function hasOwn(o: unknown, k: string): boolean { return Object.prototype.hasOwnProperty.call(o, k); }
  /* T: the named members the caller reads (all unknown until checked) */
  function isObj<T extends JsonObj = JsonObj>(v: unknown): v is T { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  function isEmptyObj(v: unknown): boolean { return isObj(v) && Object.keys(v).length === 0; }
  function setOwn(o: object, k: string, v: unknown): void { Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true }); }
  function text(v: unknown): string { return typeof v === 'string' ? v.trim() : ''; }
  function newReport(): Report { return { converted: [], skipped: [], notes: [] }; }
  function conv(rep: Report, group: string, key: string, guess?: boolean, note?: string): void { rep.converted.push({ group: group, key: String(key), guess: !!guess, note: note || '' }); }
  function skip(rep: Report, group: string, key: string, reason: string): void { rep.skipped.push({ group: group, key: String(key), reason: reason }); }
  function h2(n: number): string {
    var s = Math.max(0, Math.min(255, Math.round(n))).toString(16);
    return s.length < 2 ? '0' + s : s;
  }
  function round3(n: number): number { return Math.round(n * 1000) / 1000; }
  // Shortest alpha (up to 3 decimals) that maps back to the same 0-255 byte, so colours round-trip.
  function cssAlpha(a: number): number {
    var byte = Math.round(a * 255);
    for (var d = 1; d <= 3; d++) {
      var p = Math.pow(10, d);
      var v = Math.round(a * p) / p;
      if (Math.round(v * 255) === byte) return v;
    }
    return round3(a);
  }
  function decimals(x: number): number {
    var s = String(x), e = s.indexOf('e-');
    if (e >= 0) return parseInt(s.slice(e + 2), 10) || 0;
    var d = s.indexOf('.');
    return d < 0 ? 0 : s.length - d - 1;
  }
  // A number put on a range and step as a slider shows it: clamped, then the nearest step from min.
  function fit(r: readonly number[], n: number): number {
    var min = r[0], max = r[1], step = r[2];
    if (n < min) n = min;
    if (n > max) n = max;
    if (!(step > 0)) return n;
    var dec = Math.max(decimals(step), decimals(min));
    var last = Math.floor((max - min) / step + 1e-9);
    var q = Math.min(last, Math.max(0, Math.round((n - min) / step)));
    return Number((min + q * step).toFixed(dec));
  }
  function boolOf(v: unknown): boolean | undefined {
    if (typeof v === 'boolean') return v;
    if (v === 'true') return true;
    if (v === 'false') return false;
    return undefined;
  }
  function rangeText(r: readonly number[]): string { return r[0] + ' to ' + r[1] + (r[2] > 0 ? ' in steps of ' + r[2] : ''); }
  // A picture address the other mod can load: empty, a web address or a data: picture (not a file of the mod).
  function urlOk(v: string): boolean { return v === '' || /^(https?:\/\/|data:image\/)/i.test(v.trim()); }

  // One value of SETTINGS or THEME_PLAIN for the target mod (to: 'l' LegendMod, 'd' Delta), or undefined.
  function convertValue(rep: Report, group: string, key: string, v: unknown, e: ValueEntry, to: string): boolean | number | string | undefined {
    var target = to === 'l' ? 'LegendMod' : 'Delta';
    if (e.t === 'b') {
      var b = boolOf(v);
      if (b === undefined) { skip(rep, group, key, 'expected true or false, found ' + JSON.stringify(v)); return undefined; }
      conv(rep, group, key, e.guess, typeof v === 'boolean' ? '' : 'the text ' + JSON.stringify(v) + ' read as ' + b);
      return e.invert ? !b : b;
    }
    if (e.t === 'n') {
      var n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
      if (!isFinite(n)) { skip(rep, group, key, 'expected a number, found ' + JSON.stringify(v)); return undefined; }
      var r = to === 'l' ? e.lr : e.dr;
      var f = fit(r, n);
      conv(rep, group, key, e.guess, f !== v ? JSON.stringify(v) + ' changed to ' + f + ' (' + target + ' takes ' + rangeText(r) + ')' : '');
      return f;
    }
    if (typeof v !== 'string') { skip(rep, group, key, 'expected text, found ' + JSON.stringify(v)); return undefined; }
    if (to === 'l' && e.lchoices && e.lchoices.indexOf(v) === -1) {
      skip(rep, group, key, 'LegendMod offers only these values: ' + e.lchoices.map(function (c) { return JSON.stringify(c); }).join(', '));
      return undefined;
    }
    if (e.url && !urlOk(v)) { skip(rep, group, key, 'a file of ' + (to === 'l' ? 'Delta' : 'LegendMod') + ', not a web address the other mod can load'); return undefined; }
    conv(rep, group, key, e.guess);
    return v;
  }

  // ---------- colours ----------
  // Returns {r,g,b,a} from #rgb, #rgba, #rrggbb, #rrggbbaa or rgb()/rgba() with 0-255 channels and a 0-1 alpha, or null.
  function parseColor(s: unknown): Rgba | null {
    if (typeof s !== 'string') return null;
    var t = s.trim(), m: RegExpExecArray | null;
    if ((m = /^#([0-9a-f])([0-9a-f])([0-9a-f])([0-9a-f])?$/i.exec(t))) {
      return { r: parseInt(m[1] + m[1], 16), g: parseInt(m[2] + m[2], 16), b: parseInt(m[3] + m[3], 16), a: m[4] ? parseInt(m[4] + m[4], 16) / 255 : 1 };
    }
    if ((m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(t))) {
      return {
        r: parseInt(m[1].slice(0, 2), 16), g: parseInt(m[1].slice(2, 4), 16), b: parseInt(m[1].slice(4, 6), 16),
        a: m[2] ? parseInt(m[2], 16) / 255 : 1
      };
    }
    if ((m = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*(\d+(?:\.\d+)?|\.\d+)\s*)?\)$/i.exec(t))) {
      var c = { r: +m[1], g: +m[2], b: +m[3], a: m[4] !== undefined ? +m[4] : 1 };
      if (c.r > 255 || c.g > 255 || c.b > 255 || !(c.a >= 0 && c.a <= 1)) return null;
      return c;
    }
    return null;
  }
  // Delta: #rrggbbaa
  function toDeltaColor(c: Rgba): string {
    return '#' + h2(c.r) + h2(c.g) + h2(c.b) + h2(c.a * 255);
  }
  // LegendMod: #rrggbb when opaque, rgba() otherwise.
  function toLmColor(c: Rgba): string {
    if (c.a >= 0.9995) return '#' + h2(c.r) + h2(c.g) + h2(c.b);
    return 'rgba(' + Math.round(c.r) + ',' + Math.round(c.g) + ',' + Math.round(c.b) + ',' + cssAlpha(c.a) + ')';
  }
  function toHexOpaque(c: Rgba): string { return '#' + h2(c.r) + h2(c.g) + h2(c.b); }
  var BAD_COLOR = 'not a colour this page can read (#rrggbb, #rrggbbaa, rgb() or rgba() with an alpha from 0 to 1)';

  // ---------- fonts ----------
  // Delta shorthand: "normal normal 500 2500px/normal Ubuntu" (style, variant, weight, size/line height, family)
  function parseFont(s: unknown): { family: string; weight: number } | null {
    if (typeof s !== 'string') return null;
    var m = /^\s*(\S+)\s+(\S+)\s+(\d{3}|normal|bold)\s+(\S+)\s+(.+?)\s*$/.exec(s);
    if (!m) return null;
    var weight = m[3] === 'normal' ? 400 : m[3] === 'bold' ? 700 : +m[3];
    var family = m[5].split(',')[0].trim().replace(/^["']|["']$/g, '');
    return { family: family, weight: weight };
  }
  function fontToDelta(family: string, weight: number): string {
    var fam = /\s/.test(family) ? '"' + family + '"' : family;
    return 'normal normal ' + weight + ' ' + FONT_SIZE + '/normal ' + fam;
  }
  function famName(family: unknown): string { return String(family).trim().replace(/^["']|["']$/g, ''); }
  function lmFontBy(test: (x: LmFontEntry) => boolean): LmFontEntry | null {
    for (var i = 0; i < LM_FONTS.length; i++) if (test(LM_FONTS[i])) return LM_FONTS[i];
    return null;
  }
  // A family name -> LegendMod's font with it (Delta's VCR OSD Mono -> VT323, stand: true); null when LegendMod has none.
  function lmFont(name: string): { font: LmFontEntry; stand: boolean } | null {
    var lower = famName(name).toLowerCase();
    var f = lmFontBy(function (x) { return famName(x.family).toLowerCase() === lower; });
    if (f) return { font: f, stand: false };
    return lower === FONT_STAND_IN.delta.toLowerCase() ? { font: lmFontBy(function (x) { return x.key === FONT_STAND_IN.lm; })! /* VT323 is in LM_FONTS */, stand: true } : null;
  }
  // A family for Delta: LegendMod's VT323 goes back to the VCR OSD Mono it stands in for.
  function deltaFamily(name: unknown): { family: string; note: string } {
    var n = famName(name), f = lmFont(n);
    return f && f.font.key === FONT_STAND_IN.lm ? { family: FONT_STAND_IN.delta, note: f.font.family + ' becomes Delta\'s ' + FONT_STAND_IN.delta + ', which it stands in for' } : { family: n, note: '' };
  }
  // LegendMod's font choice ("roboto-bold") -> its font and weight, as LegendMod derives them; null when not one of its choices.
  function presetFont(p: unknown): { family: string; weight: number } | null {
    var m = typeof p === 'string' ? /^([a-z0-9]+)(-bold)?$/.exec(p) : null;
    var f = m ? lmFontBy(function (x) { return x.key === m![1]; }) : null;
    return f && (!m![2] || f.bold) ? { family: f.family, weight: m![2] ? 700 : 400 } : null;
  }

  // ---------- keys ----------
  function splitKey(key: string): { mods: string; name: string } {
    var m = /^((?:CTRL\+)?(?:ALT\+)?)(.+)$/.exec(key);
    return m ? { mods: m[1], name: m[2] } : { mods: '', name: key };
  }
  function keyD2L(key: string): string { var p = splitKey(key); return p.mods + (hasOwn(KEY_D2L, p.name) ? KEY_D2L[p.name] : p.name); }
  function keyL2D(key: string): string { var p = splitKey(key); return p.mods + (hasOwn(KEY_L2D, p.name) ? KEY_L2D[p.name] : p.name); }
  // A key name the mod gives a press: one of its keys after CTRL+, ALT+ or CTRL+ALT+, or CTRL / ALT / CTRL+ALT alone.
  function keyOk(key: string, names: Record<string, boolean>): boolean {
    if (key === 'CTRL' || key === 'ALT' || key === 'CTRL+ALT') return true;
    var p = splitKey(key);
    return hasOwn(names, p.name);
  }

  // ---------- lookups ----------
  var D_SETTING: Record<string, ValueEntry> = {}, L_SETTING: Record<string, ValueEntry> = {};
  SETTINGS.forEach(function (e) { D_SETTING[e.d] = e; if (e.d2) D_SETTING[e.d2] = e; L_SETTING[e.l] = e; });

  var D_COLOR: Record<string, ColorTarget> = {}, L_COLOR: Record<string, ColorSource> = {};
  COLOR_SAME.forEach(function (k) { D_COLOR[k] = { l: k }; L_COLOR[k] = { d: k }; });
  COLOR_RENAMED.forEach(function (e) { D_COLOR[e.d] = { l: e.l, guess: e.guess }; L_COLOR[e.l] = { d: e.d, guess: e.guess }; });

  var D_PLAIN: Record<string, ValueEntry> = {}, L_PLAIN: Record<string, ValueEntry> = {};
  THEME_PLAIN.forEach(function (e) { D_PLAIN[e.d] = e; L_PLAIN[e.l] = e; });

  var D_FONT: Record<string, FontKeys> = {}, L_FONT_KEYS: Record<string, boolean> = {};
  FONTS.forEach(function (f) { D_FONT[f.d] = f; L_FONT_KEYS[f.fam] = L_FONT_KEYS[f.wt] = L_FONT_KEYS[f.preset] = true; });

  // ---------- hotkey actions ----------
  // LegendMod action -> Delta action, or a reason it cannot be converted.
  function toDeltaAction(action: string): ActionName {
    var cm = /^hk-comm(\d+)$/.exec(action);
    if (cm) {
      var n = Number(cm[1]);
      // LegendMod's own command key names only (hk-comm0 ... hk-comm30): it dispatches no other ("hk-comm01")
      if (!/^(0|[1-9]\d*)$/.test(cm[1]) || n > LM_MAX_COMMAND_KEY) return { name: null, reason: 'not a LegendMod command key (hk-comm0 to hk-comm' + LM_MAX_COMMAND_KEY + ')' };
      if (n > DELTA_MAX_COMMAND) return { name: null, reason: 'Delta has commands 0 to ' + DELTA_MAX_COMMAND + ' only' };
      return { name: 'comm' + n, reason: '' };
    }
    var name = hasOwn(ACTION_L2D, action) ? ACTION_L2D[action] : action;
    if (DELTA_ACTIONS.indexOf(name) === -1) return { name: null, reason: 'no Delta action with this name' };
    return { name: name, reason: '' };
  }

  // Delta action -> LegendMod action, or null with a reason.
  function toLmAction(action: string): ActionName {
    var cm = /^comm(\d+)$/.exec(action);
    if (cm) {
      var n = Number(cm[1]);
      if (!/^(0|[1-9]\d*)$/.test(cm[1]) || n > DELTA_MAX_COMMAND) return { name: null, reason: 'not a Delta command name (comm0 to comm' + DELTA_MAX_COMMAND + ')' };
      if (n > LM_MAX_COMMAND_KEY) return { name: null, reason: 'LegendMod has keys for commands 0 to ' + LM_MAX_COMMAND_KEY + ' only' };
      return { name: 'hk-comm' + n, reason: '' };
    }
    var name = hasOwn(ACTION_D2L, action) ? ACTION_D2L[action] : action;
    if (LM_ACTIONS.indexOf(name) === -1) return { name: null, reason: 'no LegendMod hotkey with this name' };
    return { name: name, reason: '' };
  }

  // A profile of both mods: nick, clan tag and skin address as text (an empty text is a value), the colour as
  // #rrggbb or '' (the server colour; LegendMod's profile list takes no other), the id as text. A profile with
  // none of these usable is a damaged entry: it keeps its place (positions select profiles), as an empty
  // profile (LegendMod fills in its defaults), and a list with no usable profile is left out.
  var PROFILE_NEEDED = ['nick', 'clanTag', 'skinURL', 'color'];
  function copyProfiles(list: readonly unknown[], rep: Report, to: string): JsonObj[] | null {
    var fills = to === 'l' ? 'LegendMod fills in its defaults' : 'what Delta shows for it is not checked here';
    var out: JsonObj[] = [], extra: Record<string, boolean> = {}, usable = 0, damaged: string[] = [];
    list.forEach(function (p, i) {
      var name = 'profile ' + (i + 1);
      if (!isObj(p)) { out.push({}); damaged.push(name + ' (not an object)'); return; }
      var q: JsonObj = {}, fields = 0;
      PROFILE_FIELDS.forEach(function (f) {
        if (!hasOwn(p, f)) return;
        var v = p[f];
        if (typeof v !== 'string') { skip(rep, 'profiles', name + ' ' + f, 'expected text, found ' + JSON.stringify(v)); return; }
        if (f === 'color' && !/^(#[0-9a-fA-F]{6})?$/.test(v)) { skip(rep, 'profiles', name + ' color', JSON.stringify(v) + ' is not #rrggbb: the other mod uses its default colour'); return; }
        setOwn(q, f, v);
        if (f !== 'id') fields++;
      });
      Object.keys(p).forEach(function (f) { if (PROFILE_FIELDS.indexOf(f) === -1) extra[f] = true; });
      if (!fields) { out.push({}); damaged.push(name + ' (no usable nick, clanTag, skinURL or color)'); return; }
      var missing = PROFILE_NEEDED.filter(function (f) { return !hasOwn(q, f); });
      if (missing.length) skip(rep, 'profiles', name + ' ' + missing.join(', '), 'not in the file: ' + fills);
      usable++;
      out.push(q);
    });
    Object.keys(extra).forEach(function (f) { skip(rep, 'profiles', f, 'profile field the other mod does not store'); });
    if (!usable) {
      damaged.forEach(function (d) { skip(rep, 'profiles', d, 'not a usable profile'); });
      skip(rep, 'profiles', 'ogarioPlayerProfiles', 'no usable profile to convert: left out, so the other mod keeps its profiles');
      return null;
    }
    damaged.forEach(function (d) { skip(rep, 'profiles', d, 'not a usable profile: kept as an empty profile so the others keep their places; ' + fills); });
    conv(rep, 'profiles', out.length + ' profile(s)', false, 'they replace every profile of the other mod on import' + (damaged.length ? ' (' + damaged.length + ' of them empty, see "Not converted")' : ''));
    return out;
  }

  // ---------- Delta -> LegendMod ----------
  function deltaToLm(src: ExportFile): Conversion {
    var rep = newReport();
    var hotkeys: Record<string, string> | null = {}, commands: JsonObj = {}, settings: JsonObj = {}, theme: JsonObj = {}, known: string[] = [];
    var profiles: JsonObj[] | null = null, bound = 0;
    var handled: Handled = { version: true };
    var dh: JsonObj = isObj(src.deltaHotkeys) ? src.deltaHotkeys : {};
    var keys = Object.keys(dh);
    var hasHotkeys = keys.some(function (a) { return !/^comm\d+$/.test(a); });
    handled.deltaHotkeys = true;
    if (!keys.length && hasOwn(src, 'deltaHotkeys')) skip(rep, 'other', 'deltaHotkeys', 'empty: hotkeys and commands are not in this export');

    function bind(key: string, action: string, label: string): boolean {
      if (hasOwn(hotkeys, key)) {
        if (hotkeys![key] !== action) { skip(rep, 'hotkeys', label, key + ' is already used by ' + hotkeys![key] + ' in this file; LegendMod runs one command per key'); return false; }
        return true;
      }
      setOwn(hotkeys!, key, action);   // bind runs before hotkeys can be left out (null)
      bound++;
      conv(rep, 'hotkeys', label, false, key !== label.split(' = ').pop() ? 'LegendMod calls it ' + key : '');
      return true;
    }

    var emptyTexts: string[] = [];
    keys.forEach(function (action) {
      var b = dh[action] as DeltaBinding;   // anything else returns at the isObj check below
      if (!isObj<DeltaBinding>(b)) { skip(rep, 'hotkeys', action, 'not a Delta binding ({ m, k })'); return; }
      var isComm = /^comm\d+$/.test(action);
      // only Delta's own command names (comm0, comm1 ... comm14): LegendMod reads no other ("comm01", "comm15")
      if (isComm && (!/^comm(0|[1-9]\d*)$/.test(action) || Number(action.slice(4)) > DELTA_MAX_COMMAND)) { skip(rep, 'commands', action, 'not a Delta command name (comm0 to comm' + DELTA_MAX_COMMAND + '): not converted'); return; }
      // Delta writes its key (k) and mouse button (m) as text, '' when not set: another type is a damaged field,
      // reported and not read as "unbound"; an action is decided unbound only by a field that is really empty
      // (CV-R15: a field of spaces only is damaged too, not an empty one: it never unbinds)
      var badFields = ['k', 'm'].filter(function (f) { return hasOwn(b, f) && (typeof b[f] !== 'string' || (b[f] !== '' && (b[f] as string).trim() === '')); });
      badFields.forEach(function (f) { skip(rep, isComm ? 'commands' : 'hotkeys', action + ' ' + f, typeof b[f] === 'string' ? 'only spaces (' + JSON.stringify(b[f]) + '), not an empty field: a damaged Delta ' + (f === 'k' ? 'key' : 'mouse button') + ', not read as unbound: not converted' : 'expected text (a Delta ' + (f === 'k' ? 'key' : 'mouse button') + ' or ""), found ' + JSON.stringify(b[f]) + ': not converted'); });
      // a valid key or button with spaces around it is read without them, and the report says so
      ['k', 'm'].forEach(function (f) { if (typeof b[f] === 'string' && (b[f] as string).trim() !== '' && b[f] !== (b[f] as string).trim()) rep.notes.push('Hotkeys: ' + action + ' ' + (f === 'k' ? 'key' : 'mouse button') + ' ' + JSON.stringify(b[f]) + ' is read as ' + JSON.stringify((b[f] as string).trim()) + ' (spaces around it removed).'); });   // b[f] a string: checked first
      var m = text(b.m), k = text(b.k);
      var emptyOnPurpose = !badFields.length && (hasOwn(b, 'k') || hasOwn(b, 'm'));
      var undecided = function (name: string) { skip(rep, 'hotkeys', name, (badFields.length ? 'no usable key or mouse button in ' + action : action + ' has no key or mouse button field') + ': not listed as decided, so LegendMod keeps its default key for it when free'); };
      if (isComm) {
        var cn = Number(action.slice(4));
        if (typeof b.data === 'string' && b.data.trim() !== '') { setOwn(commands, action, b.data); conv(rep, 'commands', action); }
        else if (hasOwn(b, 'data') && typeof b.data !== 'string') skip(rep, 'commands', action, 'expected text, found ' + JSON.stringify(b.data));
        else if (hasOwn(b, 'data')) emptyTexts.push(action);
        if (!m && !k) {
          if (hasHotkeys && cn <= LM_MAX_COMMAND_KEY) { if (emptyOnPurpose) known.push('hk-' + action); else undecided('hk-' + action); }
          return;
        }
        if (!hasHotkeys) { skip(rep, 'hotkeys', action + ' key', 'this export has no hotkeys, and LegendMod replaces its whole hotkey list on import: command keys left out'); return; }
      } else if (!m && !k) {
        var unbound = toLmAction(action);
        if (!unbound.name) { if (badFields.length || !emptyOnPurpose) skip(rep, 'hotkeys', action, unbound.reason); return; }
        if (emptyOnPurpose) known.push(unbound.name);
        else undecided(unbound.name);
        return;
      }
      if (action === 'hk-undefined') { skip(rep, 'hotkeys', action, 'placeholder slot in Delta'); return; }
      var target = toLmAction(action);
      if (!target.name) { skip(rep, 'hotkeys', action, target.reason); return; }
      // known (LegendMod treats it as decided, no default key): only with a key or button it really gets
      var decided = false;
      if (k) {
        var lk = keyD2L(k);
        if (!keyOk(k, DELTA_KEYS)) skip(rep, 'hotkeys', action + ' = ' + k, 'not a Delta key name this page can match to a LegendMod key: not converted');
        else if (LM_REFUSED.test(lk)) skip(rep, 'hotkeys', action + ' = ' + k, 'LegendMod refuses ' + lk + ' in its Hotkeys window (the browser keeps it)');
        else if (bind(lk, target.name, action + ' = ' + k)) decided = true;
      }
      if (m) {
        var mouse = hasOwn(MOUSE_BY_D, m) ? MOUSE_BY_D[m] : null;
        if (!mouse) skip(rep, 'hotkeys', action + ' = ' + m, 'unknown Delta mouse button');
        else if (bind(mouse.l, target.name, action + ' = ' + m)) decided = true;
      }
      if (decided) known.push(target.name);
      else skip(rep, 'hotkeys', target.name, 'nothing of ' + action + ' could be converted: not listed as decided, so LegendMod keeps its default key for it when free');
    });
    // an empty Delta text is not written; what LegendMod then has depends on whether other texts are in the file
    var withTexts = Object.keys(commands).length > 0;
    emptyTexts.forEach(function (a) {
      skip(rep, 'commands', a, withTexts
        ? 'its text is empty in Delta: not in the file. LegendMod\'s import replaces its stored command texts, so after a reload ' + a + ' has LegendMod\'s default text'
        : 'its text is empty in Delta: no command text is in this file, so LegendMod keeps its own text for ' + a);
    });
    if (hasHotkeys && !bound) {
      skip(rep, 'hotkeys', 'deltaHotkeys', 'no binding could be converted: the hotkeys are left out, so LegendMod keeps its own');
      hotkeys = null;
    }
    if (hotkeys && hasHotkeys) {
      Object.keys(hotkeys).forEach(function (key) {
        if (hotkeys![key] === 'hk-chatMessage' && !MOUSE_BY_L[key] && !hasOwn(hotkeys, 'spec-messageKey')) setOwn(hotkeys!, 'spec-messageKey', key);
      });
    }

    if (isEmptyObj(src.settings)) skip(rep, 'other', 'settings', 'empty: settings are not in this export');
    else if (isObj(src.settings)) {
      Object.keys(src.settings).forEach(function (key) {
        var e = D_SETTING[key];
        if (!e) { skip(rep, 'settings', key, key === 'language' ? LANG_D : 'no LegendMod equivalent'); return; }
        var v = convertValue(rep, 'settings', key, (src.settings as JsonObj)[key] /* an object: checked above */, e, 'l');
        if (v === undefined) return;
        if (e.d2 && settings[e.l] === true) return;   // either of the two Delta switches on keeps it on
        setOwn(settings, e.l, v);
      });
    }
    handled.settings = true;

    if (isEmptyObj(src.ogarioThemeSettings)) skip(rep, 'other', 'ogarioThemeSettings', 'empty: the theme is not in this export');
    else if (isObj(src.ogarioThemeSettings)) {
      Object.keys(src.ogarioThemeSettings).forEach(function (key) {
        var v = (src.ogarioThemeSettings as JsonObj)[key] /* an object: checked above */, c: Rgba | null;
        if (key === 'ghostCellsColor') {
          c = parseColor(v);
          if (!c) { skip(rep, 'theme', key, BAD_COLOR); return; }
          var ga = fit([0.01, 1, 0.01], c.a);
          setOwn(theme, 'ghostCellsColor', toHexOpaque(c));
          setOwn(theme, 'ghostCellsAlpha', ga);
          // LegendMod keeps 0.01 to 1 in steps of 0.01: a fully transparent colour cannot stay fully transparent
          var gaLoss = Math.round(ga * 255) !== Math.round(c.a * 255) ? ' (from ' + round3(c.a) + (c.a < 0.005 ? ': LegendMod\'s lowest is 0.01, it stays slightly visible' : ', on LegendMod\'s 0.01 step') + ')' : '';
          conv(rep, 'theme', key, false, 'its transparency goes to ghostCellsAlpha = ' + ga + gaLoss);
          return;
        }
        if (hasOwn(D_COLOR, key)) {
          c = parseColor(v);
          if (!c) { skip(rep, 'theme', key, BAD_COLOR); return; }
          setOwn(theme, D_COLOR[key].l, toLmColor(c));
          conv(rep, 'theme', key, D_COLOR[key].guess);
          return;
        }
        if (hasOwn(D_FONT, key)) {
          var f = parseFont(v), F = D_FONT[key];
          if (!f) { skip(rep, 'theme', key, 'font shorthand not recognised'); return; }
          var lf = lmFont(f.family);
          if (!lf) { skip(rep, 'theme', key, 'LegendMod offers only the fonts ' + LM_FONTS.map(function (x) { return famName(x.family); }).join(', ') + ' (found ' + f.family + ')'); return; }
          var lfont = lf.font, bold = lfont.bold && f.weight >= 600, fnotes = [];
          if (lf.stand) fnotes.push(f.family + ' becomes ' + lfont.family + ', LegendMod\'s stand-in for it');
          if (!lfont.bold && f.weight !== 400) fnotes.push('weight ' + f.weight + ' becomes regular (400): LegendMod has ' + famName(lfont.family) + ' only in regular');
          else if (f.weight !== 400 && f.weight !== 700) fnotes.push('weight ' + f.weight + ' becomes ' + (bold ? 'bold (700)' : 'regular (400)') + ': LegendMod has only these two');
          setOwn(theme, F.preset, lfont.key + (bold ? '-bold' : ''));
          setOwn(theme, F.fam, lfont.family);
          setOwn(theme, F.wt, bold ? 700 : 400);
          conv(rep, 'theme', key, false, fnotes.join('; '));
          return;
        }
        if (hasOwn(D_PLAIN, key)) {
          var pv = convertValue(rep, 'theme', key, v, D_PLAIN[key], 'l');
          if (pv !== undefined) setOwn(theme, D_PLAIN[key].l, pv);
          return;
        }
        skip(rep, 'theme', key, 'no LegendMod equivalent');
      });
    }
    handled.ogarioThemeSettings = true;

    if (Array.isArray(src.ogarioPlayerProfiles)) profiles = copyProfiles(src.ogarioPlayerProfiles, rep, 'l');
    else if (hasOwn(src, 'ogarioPlayerProfiles')) skip(rep, 'other', 'ogarioPlayerProfiles', 'empty: profiles are not in this export');
    handled.ogarioPlayerProfiles = true;

    Object.keys(src).forEach(function (key) {
      if (handled[key]) return;
      skip(rep, 'other', key, 'not a Delta settings section LegendMod uses');
    });

    var out: LmOutput = {};
    if (Object.keys(commands).length) out.ogarioCommands = commands;
    if (hotkeys && hasHotkeys) {
      out.ogarioHotkeys = hotkeys;
      // the LegendMod commands this file decides; the others get their LegendMod default key when it is free
      out.ogarioHotkeysKnown = known.filter(function (a, i) { return known.indexOf(a) === i; });
    }
    if (profiles) out.ogarioPlayerProfiles = profiles;
    if (Object.keys(settings).length) out.ogarioSettings = settings;
    if (Object.keys(theme).length) out.ogarioThemeSettings = theme;

    var names: Record<string, string> = { ogarioSettings: 'gameplay settings', ogarioThemeSettings: 'theme', ogarioHotkeys: 'hotkeys', ogarioCommands: 'chat commands', ogarioPlayerProfiles: 'profiles' };
    var parts = Object.keys(names).filter(function (k) { return hasOwn(out, k); }).map(function (k) { return names[k]; });
    if (parts.length) {
      rep.notes.push('Back up first: export your LegendMod settings before importing this file.');
      rep.notes.push('LegendMod replaces each part you leave ticked on import (here: ' + parts.join(', ') + '). Settings, theme values and command texts that are not in this file go back to LegendMod\'s defaults. Untick the parts you want to keep as they are.');
    }
    if (out.ogarioHotkeys) rep.notes.push('Hotkeys: the file holds every converted key. LegendMod hotkeys that Delta has no action for get their LegendMod default key when that key is free.');
    return { output: out, report: rep };
  }

  // ---------- LegendMod -> Delta ----------
  function lmToDelta(src: ExportFile): Conversion {
    var rep = newReport();
    var handled: Handled = {};
    var settings: JsonObj = {}, theme: JsonObj = {};
    var hk: JsonObj | null = isObj(src.ogarioHotkeys) ? src.ogarioHotkeys : null;
    var cmds: JsonObj | null = isObj(src.ogarioCommands) ? src.ogarioCommands : null;
    var s: JsonObj | null = isObj(src.ogarioSettings) ? src.ogarioSettings : null;
    var slots: Record<string, DeltaSlot> = {}, bound = 0, eff: JsonObj | null = null, legacyOnly = false, legacyOf: Record<string, string> = {}, invalidFor: Record<string, boolean> = {}, deltaKeyOwner: Record<string, string> = {};
    handled.ogarioHotkeys = handled.ogarioCommands = handled.ogarioSettings = handled.ogarioHotkeysKnown = true;

    if (hk) { eff = {}; Object.keys(hk).forEach(function (k) { setOwn(eff!, k, hk![k]); }); }
    // the old mouse settings that are switched on, moved onto the hotkey list as LegendMod does when it loads them
    if (s) MOUSE.forEach(function (x) {
      if (boolOf(s![x.flag]) !== true) return;
      var cmd = typeof s![x.old] === 'string' && LM_ACTIONS.indexOf(s![x.old] as string) !== -1 ? s![x.old] as string : x.def;
      if (!cmd) { skip(rep, 'hotkeys', x.old, 'old mouse setting with no command'); return; }
      if (!eff) { eff = {}; legacyOnly = true; }
      setOwn(eff, x.l, cmd);
      legacyOf[x.l] = x.old;
    });

    // ogarioHotkeysKnown: the commands the saving LegendMod knew, so a known one without a key was unbound on
    // purpose; one not in it is undecided (LegendMod gives it its default key). Without the list (an older save)
    // LegendMod itself binds nothing more: every command without a key is unbound.
    var knownL: string[] | null = Array.isArray(src.ogarioHotkeysKnown) ? (src.ogarioHotkeysKnown as unknown[]).filter(function (a): a is string { return typeof a === 'string'; }) : null;
    var undecidedD: string[] = [];
    if (eff) {
      if (!legacyOnly) {
        // an empty slot clears the Delta binding: only for actions this save decided
        var emptySlot = function (a: string) {
          var lmName = toLmAction(a).name;
          if (!lmName) return;
          if (!knownL || knownL.indexOf(lmName) !== -1) setOwn(slots, a, { m: '', k: '' });
          else undecidedD.push(a);
        };
        DELTA_ACTIONS.forEach(emptySlot);
        for (var n = 0; n <= DELTA_MAX_COMMAND; n++) emptySlot('comm' + n);
      }
      Object.keys(eff).forEach(function (key) {
        if (key === 'spec-messageKey' || key === '') return;
        if (key.indexOf('spec-') === 0) { skip(rep, 'hotkeys', key, 'LegendMod-only option'); return; }
        var action = eff![key];
        var label = key + ' = ' + action + (legacyOf[key] ? ' (old ' + legacyOf[key] + ' setting)' : '');
        if (typeof action !== 'string') { skip(rep, 'hotkeys', key, 'not a command name'); return; }
        var t = toDeltaAction(action);
        if (!t.name) { skip(rep, 'hotkeys', label, t.reason); return; }
        if (!hasOwn(slots, t.name)) setOwn(slots, t.name, {});
        var entry = slots[t.name], mouse = hasOwn(MOUSE_BY_L, key) ? MOUSE_BY_L[key] : null;
        if (mouse) {
          if (entry.m) { skip(rep, 'hotkeys', label, t.name + ' already has ' + entry.m + ', Delta takes one mouse button per action'); return; }
          entry.m = mouse.d;
          conv(rep, 'hotkeys', label, false, 'Delta calls it ' + mouse.d);
        } else {
          if (!keyOk(key, LM_KEYS)) {
            var alias = splitKey(key);
            skip(rep, 'hotkeys', label, 'not a key name LegendMod gives a key press' + (hasOwn(KEY_D2L, alias.name) ? ' (it calls this key ' + alias.mods + KEY_D2L[alias.name] + ')' : '') + ': not converted');
            invalidFor[t.name] = true;
            return;
          }
          var dk = keyL2D(key);
          if (hasOwn(deltaKeyOwner, dk) && deltaKeyOwner[dk] !== t.name) { skip(rep, 'hotkeys', label, 'Delta key ' + dk + ' is already used by ' + deltaKeyOwner[dk] + ' in this file; Delta runs one action per key'); invalidFor[t.name] = true; return; }
          if (entry.k) { skip(rep, 'hotkeys', label, t.name + ' already has key ' + entry.k + ', Delta takes one key per action'); return; }
          entry.k = dk;
          deltaKeyOwner[dk] = t.name;
          conv(rep, 'hotkeys', label, false, entry.k !== key ? 'Delta calls it ' + entry.k : '');
        }
        bound++;
      });
      // an action whose only LegendMod key was not converted is not written empty: that would clear Delta's key
      Object.keys(invalidFor).forEach(function (a) {
        var e = slots[a];
        if (e && !e.k && !e.m && !hasOwn(e, 'data')) { delete slots[a]; skip(rep, 'hotkeys', a, 'no convertible LegendMod key: left out, so Delta keeps its own key for it'); }
      });
      if (!bound) {
        skip(rep, 'hotkeys', 'ogarioHotkeys', 'no binding could be converted: the hotkeys are left out, so Delta keeps its own');
        slots = {};
      } else {
        if (slots['hk-chatMessage'] && slots['hk-chatMessage'].k && slots['hk-chatMessage'].k !== 'ENTER') rep.notes.push('Delta keeps ENTER as its chat key: the chat key ' + slots['hk-chatMessage'].k + ' is not used there.');
        if (legacyOnly) rep.notes.push('Only the mouse buttons of the old LegendMod mouse settings are in this file: other Delta actions that use the same buttons keep them.');
        else {
          rep.notes.push('Hotkeys: each Delta action listed gets exactly the key and mouse button shown; an empty one clears that binding in Delta. Delta actions LegendMod does not have are not in the file and keep their keys.');
          if (!knownL) rep.notes.push('This LegendMod export has no "ogarioHotkeysKnown" list (an older save): as LegendMod itself, every command without a key is read as unbound, so its Delta binding is cleared.');
        }
        var leftOut = undecidedD.filter(function (a) { return !hasOwn(slots, a); });
        if (leftOut.length) skip(rep, 'hotkeys', leftOut.join(', '), 'not in this save\'s "ogarioHotkeysKnown" (LegendMod has not decided them and gives them its default keys): left out, so Delta keeps its own keys for them');
      }
    }

    if (cmds) {
      // every entry is accounted for: LegendMod's own command names only, text only; its placeholder text and an
      // empty text are no command: no text is written for them
      var placeholders: string[] = [], emptyCmds: string[] = [];
      Object.keys(cmds).forEach(function (ck) {
        var cm2 = /^comm(0|[1-9]\d*)$/.exec(ck);
        if (!cm2 || Number(cm2[1]) > LM_MAX_COMMAND) { skip(rep, 'commands', ck, 'not a LegendMod command (comm0 to comm' + LM_MAX_COMMAND + '): not converted'); return; }
        var c = Number(cm2[1]), ct = cmds![ck];
        if (typeof ct !== 'string') { skip(rep, 'commands', ck, 'expected text, found ' + JSON.stringify(ct)); return; }
        if (ct === PLACEHOLDER_COMMAND || ct.trim() === '') { if (c <= DELTA_MAX_COMMAND) (ct === PLACEHOLDER_COMMAND ? placeholders : emptyCmds).push(ck); return; }
        if (c > DELTA_MAX_COMMAND) { skip(rep, 'commands', ck, 'Delta has commands 0 to ' + DELTA_MAX_COMMAND + ' only'); return; }
        if (!hasOwn(slots, ck)) setOwn(slots, ck, {});
        slots[ck].data = ct;
        conv(rep, 'commands', ck);
      });
      if (placeholders.length) skip(rep, 'commands', placeholders.join(', '), 'LegendMod\'s placeholder text "' + PLACEHOLDER_COMMAND + '" (no command set): no text written for it');
      if (emptyCmds.length) skip(rep, 'commands', emptyCmds.join(', '), 'empty in LegendMod: no text written for it');
    }

    if (s) {
      Object.keys(s).forEach(function (key) {
        if (MOUSE_OLD_KEYS[key]) return;          // the old mouse settings: converted with the hotkeys above
        var e = L_SETTING[key];
        if (!e) { skip(rep, 'settings', key, 'no Delta equivalent'); return; }
        var v = convertValue(rep, 'settings', key, s![key], e, 'd');
        if (v === undefined) return;
        setOwn(settings, e.d, v);
        if (e.d2) setOwn(settings, e.d2, v);
      });
    }

    if (isObj<ThemeSection>(src.ogarioThemeSettings)) {
      handled.ogarioThemeSettings = true;
      var th = src.ogarioThemeSettings;
      Object.keys(th).forEach(function (key) {
        var v = th[key], c2: Rgba | null;
        if (key === 'ghostCellsAlpha' || hasOwn(L_FONT_KEYS, key)) return;   // with ghostCellsColor and the fonts below
        if (key === 'ghostCellsColor') {
          c2 = parseColor(v);
          if (!c2) {
            skip(rep, 'theme', key, BAD_COLOR);
            if (hasOwn(th, 'ghostCellsAlpha')) skip(rep, 'theme', 'ghostCellsAlpha', 'used only with ghostCellsColor, which is not a usable colour here: not converted');
            return;
          }
          // ghostCellsAlpha read as LegendMod's theme takes it (a number, 0.01 to 1 in steps of 0.01); without a
          // usable one the colour keeps its own transparency, and the report says so
          var gaNote = '';
          if (hasOwn(th, 'ghostCellsAlpha')) {
            var gaRaw = th.ghostCellsAlpha;
            var gaNum = typeof gaRaw === 'number' ? gaRaw : (typeof gaRaw === 'string' && gaRaw.trim() !== '' ? Number(gaRaw) : NaN);
            if (!isFinite(gaNum)) {
              skip(rep, 'theme', 'ghostCellsAlpha', 'expected a number from 0.01 to 1, found ' + JSON.stringify(gaRaw) + ': the colour keeps its own transparency');
            } else {
              var gaFit = fit([0.01, 1, 0.01], gaNum);
              c2.a = gaFit;
              gaNote = 'with ghostCellsAlpha ' + gaFit + ' as its transparency' + (gaFit !== gaRaw ? ' (' + JSON.stringify(gaRaw) + ' read as ' + gaFit + ', LegendMod takes 0.01 to 1 in steps of 0.01)' : '');
            }
          }
          setOwn(theme, 'ghostCellsColor', toDeltaColor(c2));
          conv(rep, 'theme', key, false, gaNote);
          return;
        }
        if (hasOwn(L_COLOR, key)) {
          c2 = parseColor(v);
          if (!c2) { skip(rep, 'theme', key, BAD_COLOR); return; }
          setOwn(theme, L_COLOR[key].d, toDeltaColor(c2));
          conv(rep, 'theme', key, L_COLOR[key].guess);
          return;
        }
        if (hasOwn(L_PLAIN, key)) {
          var pv = convertValue(rep, 'theme', key, v, L_PLAIN[key], 'd');
          if (pv !== undefined) setOwn(theme, L_PLAIN[key].d, pv);
          return;
        }
        skip(rep, 'theme', key, 'no Delta equivalent');
      });
      if (hasOwn(th, 'ghostCellsAlpha') && !hasOwn(th, 'ghostCellsColor')) skip(rep, 'theme', 'ghostCellsAlpha', 'used only with ghostCellsColor, which this export does not have');
      FONTS.forEach(function (f) {
        var p = hasOwn(th, f.preset) ? presetFont(th[f.preset]) : null;
        if (hasOwn(th, f.preset) && !p) { skip(rep, 'theme', f.preset, 'not one of LegendMod\'s font choices'); }
        if (p) {
          var pd = deltaFamily(p.family);
          setOwn(theme, f.d, fontToDelta(pd.family, p.weight));
          conv(rep, 'theme', f.preset, false, 'as ' + f.d + (pd.note ? '; ' + pd.note : ''));
        } else if (typeof th[f.fam] === 'string' && famName(th[f.fam]) !== '') {
          var wOk = typeof th[f.wt] === 'number' && isFinite(th[f.wt] as number);
          var w = wOk ? fit([100, 900, 100], th[f.wt] as number /* a number: wOk */) : 400;
          if (hasOwn(th, f.wt) && !wOk) skip(rep, 'theme', f.wt, 'expected a font weight (a number from 100 to 900), found ' + JSON.stringify(th[f.wt]) + ': regular (400) used');
          var fd = deltaFamily(th[f.fam]);
          setOwn(theme, f.d, fontToDelta(fd.family, w));
          conv(rep, 'theme', f.fam, false, 'as ' + f.d + (fd.note ? '; ' + fd.note : ''));
        } else {
          // a font family that is no font name (another type or empty) and a weight without a usable font
          if (hasOwn(th, f.fam)) skip(rep, 'theme', f.fam, 'expected a font name, found ' + JSON.stringify(th[f.fam]) + ': not converted');
          if (hasOwn(th, f.wt)) skip(rep, 'theme', f.wt, 'weight without a font');
        }
      });
    }

    var profiles: JsonObj[] | null = null;
    if (Array.isArray(src.ogarioPlayerProfiles)) {
      handled.ogarioPlayerProfiles = true;
      profiles = copyProfiles(src.ogarioPlayerProfiles, rep, 'd');
    }

    Object.keys(src).forEach(function (key) {
      if (handled[key]) return;
      if (key === 'lang') { skip(rep, 'other', key, LANG_L); return; }
      skip(rep, 'other', key, 'LegendMod-only section');
    });

    var out: DeltaOutput = { version: 1 };
    var dh: Record<string, DeltaSlot> = {};
    DELTA_ACTIONS.concat((Array.apply(null, Array(DELTA_MAX_COMMAND + 1)) as unknown[]).map(function (_, i) { return 'comm' + i; })).forEach(function (a) {
      if (hasOwn(slots, a)) setOwn(dh, a, slots[a]);
    });
    if (Object.keys(dh).length) out.deltaHotkeys = dh;
    if (profiles) out.ogarioPlayerProfiles = profiles;
    if (Object.keys(settings).length) out.settings = settings;
    if (Object.keys(theme).length) out.ogarioThemeSettings = theme;
    if (Object.keys(out).length > 1) rep.notes.push('Delta\'s import changes only the values in this file and keeps the rest' + (profiles ? '; profiles are replaced as a whole' : '') + '. Export your Delta settings first as a backup.');
    return { output: out, report: rep };
  }

  // ---------- entry point ----------
  var DELTA_MARKERS = ['deltaHotkeys', 'settings'];
  var LM_MARKERS = ['ogarioHotkeys', 'ogarioSettings', 'ogarioCommands', 'ogarioHotkeysKnown', 'legendSettings'];
  var SHARED = ['ogarioThemeSettings', 'ogarioPlayerProfiles'];

  // The sections of the chosen format must have their type; a wrong one is a damaged or different file.
  function checkSections(obj: ExportFile, from: string): string {
    var objects = from === 'delta' ? ['deltaHotkeys', 'settings', 'ogarioThemeSettings'] : ['ogarioHotkeys', 'ogarioCommands', 'ogarioSettings', 'ogarioThemeSettings'];
    for (var i = 0; i < objects.length; i++) {
      if (hasOwn(obj, objects[i]) && !isObj(obj[objects[i]])) return 'The "' + objects[i] + '" section should be an object ({ ... }).';
    }
    var p = obj.ogarioPlayerProfiles;
    if (hasOwn(obj, 'ogarioPlayerProfiles') && !Array.isArray(p) && !(from === 'delta' && isEmptyObj(p))) return 'The "ogarioPlayerProfiles" section should be a list ([ ... ]).';
    if (from === 'delta' && hasOwn(obj, 'version') && obj.version !== 1) return 'This Delta export has version ' + JSON.stringify(obj.version) + '; the page knows version 1 only.';
    if (from === 'legendmod' && hasOwn(obj, 'ogarioHotkeysKnown') && !Array.isArray(obj.ogarioHotkeysKnown)) return 'The "ogarioHotkeysKnown" section should be a list ([ ... ]).';
    return '';
  }

  // direction: 'auto' (default), 'delta' (Delta -> LegendMod) or 'legendmod' (LegendMod -> Delta)
  function run(input: string, direction: string): RunResult {
    var obj: unknown;
    try {
      obj = JSON.parse(input);
    } catch (e) {
      return { ok: false, error: 'That is not valid JSON (' + (e as Error).message + ').' };
    }
    if (!isObj<ExportFile>(obj)) return { ok: false, error: 'The export should be one JSON object, starting with { and ending with }.' };
    var own = function (k: string) { return hasOwn(obj, k); };
    var dFound = DELTA_MARKERS.filter(own), lFound = LM_MARKERS.filter(own), shared = SHARED.some(own);
    if (dFound.length && lFound.length) {
      return { ok: false, error: 'This file mixes Delta sections (' + dFound.join(', ') + ') and LegendMod sections (' + lFound.join(', ') + '). Use an export of one mod.' };
    }
    var from: string;
    if (direction === 'delta' || direction === 'legendmod') {
      from = direction;
      if (from === 'delta' && lFound.length) return { ok: false, error: 'This is a LegendMod export (' + lFound.join(', ') + '): choose "LegendMod to Delta".' };
      if (from === 'legendmod' && dFound.length) return { ok: false, error: 'This is a Delta export (' + dFound.join(', ') + '): choose "Delta to LegendMod".' };
      if (!dFound.length && !lFound.length && !shared) return { ok: false, error: 'Not recognised: the file has none of the sections of a Delta or LegendMod settings export.' };
    } else if (dFound.length) from = 'delta';
    else if (lFound.length) from = 'legendmod';
    else if (shared) return { ok: false, error: 'This file has only a theme or profiles, which both mods use the same names for. Choose the direction above.' };
    else return { ok: false, error: 'Not recognised. A Delta export has "deltaHotkeys" or "settings". A LegendMod export has "ogarioHotkeys", "ogarioSettings" or "ogarioCommands".' };
    var bad = checkSections(obj, from);
    if (bad) return { ok: false, error: bad };
    var res = from === 'delta' ? deltaToLm(obj) : lmToDelta(obj);
    var to = from === 'delta' ? 'legendmod' : 'delta';
    var empty = !Object.keys(res.output).some(function (k) { return k !== 'version'; });
    if (empty) return { ok: false, from: from, to: to, report: res.report, error: 'Nothing in this export could be converted. The list below says why.' };
    var pretty = to === 'delta' ? '\t' : 4;
    return { ok: true, from: from, to: to, output: res.output, report: res.report, text: JSON.stringify(res.output, null, pretty) };
  }

  return { run: run, parseColor: parseColor, parseFont: parseFont, lmKeyNames: Object.keys(LM_KEYS), lmRefused: LM_REFUSED.source, lmFonts: LM_FONTS };
})();
/* CORE-END */
