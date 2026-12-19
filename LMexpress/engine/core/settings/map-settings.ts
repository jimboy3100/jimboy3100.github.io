// @ts-check
/* map-settings.js — defaultmapsettings, LM_SETTINGS_SCHEMA, settings I/O, i18n labels, FB friend index.
 * Extracted from LMexpress/engine/ogario.v4.js (L24325-L25280).
 */
/** @type {LmSettingsValues} */
var defaultmapsettings: LmSettingsValues = {
    /* copy of renderBackend !== 'canvas' for scripts and older versions (lmFoldLegacySettings writes
     * it from the choice: setting it changes nothing); a save of an older version folds it once */
    webgl2Acceleration: true,
    /* cameraSpeed, commanderDelay, limLB, limTP, soundSplit and isAlphaChanged were removed:
     * nothing read them and no menu showed them. Old saves and imports that still have them
     * are fine: loadSettings and importSettings skip keys that are not listed here. The same for
     * spawnSpecialEffects, unlockedFPS, rotateMap, textStroke and mouseInvert: no switch and no
     * effect any more (the settings test fails for a setting nothing uses). */
    /* copy of cellPhysicsMode === 'jelly' for scripts and older versions (lmFoldCellPhysics writes it
     * from the choice; setting it selects Jelly or, from Jelly, Classic) */
    jellyPhisycs: true,
    menuSounds: false,
    /* the cell look (Settings > Animation "Cell physics", #126): classic (round bodies), jelly (Jelly
     * physics, cell-jelly.js) or liquid (Liquid physics, world-state.js); one at a time */
    cellPhysicsMode: 'jelly',
    /* Accessory physics (#208): Shop accessories swing with their cell's motion, with any cell physics
     * (cell-accessory.js lmAccessoryFrame; visual only); on by default (owner 2026-12-13; an older save gets it
     * on once: lmFoldAccessoryOn); off: drawn as before */
    accessoryPhysics: true,
    _accPhysOn: true,             /* no switch: the save had the one-time Accessory physics step (lmFoldAccessoryOn); a save or export without it is from before */
    /* 3D Graphics (#222 Legend 3D): cells drawn as rolling, lit spheres by the PixiJS WebGL2 renderer
     * (render-pixi-cells.js _lm3dPrep; visual only); off: drawn as before */
    graphics3d: false,
    virusSound: false,
    virusFeedSound: false,
    onlineStatus: true,
    potionsDrinker: true,
    /* any login (agar.io Facebook/Google, Expanding Land Discord/Google/Facebook): brew an obtained potion as soon as no slot is brewing
     * (economy/potions.js newPotion / autobrew; opcode 122, free: only starts the slot's timer) */
    autobrewing: false,
    /* #236 item 5 (opt-in): open a ready potion when all three slots are full (uses up that potion; a new
     * one still drops only when a game gives one) and use a free skip-brew token the wallet lists (uses up
     * that token; never a coin-priced skip), P1 (economy/potions.js _lmPotionAuto) and each logged-in
     * Multibox account (world/economy-handlers.js lmUnitEcoStep) */
    autoOpenFullPotions: false,
    autoSkipBrewTokens: false,
    quickResp: true,
    autoResp: false,
    deathParticles: true,         /* particle burst when a cell is eaten */
    eatPulse: true,               /* brief size pulse on the eater cell */
    clanTrophyReports: false,     /* #221 opt-in: on a tracked day requiring observe.clan-ffa (January 6, Clan Warfare), send this player's Clan Warfare report to the clan room of the Agile relay (core/clan-ffa.js); its switch is in Settings > Gameplay > Team and clan (published with the day, #223) */
    animatedRainbowColor: false,
    autoZoom: false,
    highDPI: true,                /* backing store at the screen's pixel ratio, at most 2x (resizeCanvas); off: CSS pixels, stretched (soft edges at 125-150 % scaling). The Battery saver preset turns it off; phones use the ratio either way */
    _hiDpiOn: true,               /* no switch: the save had the one-time High DPI step (lmFoldHiDpiOn); a save or export without it is from before */
    glAntialias: true,            /* WebGL anti-aliasing (MSAA); read when the GPU context is created */
    pixiRenderer: true,           /* copy of renderBackend !== 'webgl' for scripts and older versions (lmFoldLegacySettings) */
    renderBackend: 'auto',        /* the renderer (Settings > Animation "Renderer"; lmRenderBackendPref): auto (PixiJS), webgl, webgpu (not offered in the menu), canvas */
    fpsLimit: 0,                  /* frames per second cap (0 = off): less heat/battery on laptops and phones */
    reducedMotion: true,          /* no death screen shake, death particles or Expanding Land entrance spin */
    autoHideNames: true,
    autoHideMass: true,
    autoHideFood: false,
    autoHideFoodOnZoom: false,
    noNames: false,
    optimizedNames: true,
    hideMyName: false,
    hideTeammatesNames: false,
    showMass: true,
    showChat: true,
    showChatMyOwn: false,
    oneColoredSpectator: false,
    multiBoxShadow: false,
    /* "Inactive players": what a multibox player you do not control does (lmMbInactiveMode):
     * 'move' keeps running in the direction of its last aim (the offset from its moving centre,
     * so it never stops), 'target' goes to the map point it last aimed at while you controlled it
     * and stays there, 'stay' holds where it is. It replaces the switches multiKeepMoving and
     * mbFreeze (lmFoldMbInactive). */
    mbInactive: 'move',
    /* "Follow views" (#137 gap 2): where Full Map is refused (Teams, Battle Royale, a crowded server)
     * each own living player gets 0 (off), 1 or 4 free spectators centred on it (LM._lmFollowSync) */
    spectFollowViews: 0,
    middleMultiView: false,
    middleMultiViewWhenClose: true,
    /* the most Multibox players (P1 included) Add Player may open: 2, P1 + P2, as shipped; a
     * saved value (an old 3 as well) is the player's own and is kept as it is */
    multiboxAmount: 2,
    mbSwitchAfterDeath: true,
    mbAutoRespawn: false,
    cameraSmoothLerp: true,
    mbSkipCameraScroll: false,
    /* an arrow at the screen edge toward each of your other multibox players off the screen, in its
     * slot colour (modules/hudhelpers.js, lmMbOffscreen); with mbOffscreenDistance also how far */
    mbOffscreenArrows: true,
    mbOffscreenDistance: false,
    centerWeightCamera: false,    /* camera target = mass-weighted centre of the own cells (like Delta) */
    mergeTimer: false,            /* seconds until each own cell can merge, under the cell (LMexpress/engine/mergetimer.js) */
    shortMass: true,              /* copy of massFormat === 2 for scripts and older versions (lmFoldLegacySettings) */
    cellContours: false,
    virMassShots: true,
    virMassType: 2,
    hideMyMass: false,
    hideEnemiesMass: false,
    vanillaSkins: true,
    ownVanillaSkin: true,
    customSkins: true,
    noSkins: false,
    noColors: false,              /* Issue #9: added so the checkbox persists via setSettings/loadSettings */
    videoSkins: true,
    gifSkins: true,
    videoDestorted: false,
    videoSkinsMusic2: true,
    videoOthersSkinSoundLevelproportion: true,
    imgurProxy: false,            /* i.imgur.com skins and chat pictures through wsrv.nl first (Imgur is blocked in some countries, e.g. the UK); off: no skin goes to a third party */
    myTransparentSkin: false,
    myCustomColor: true,
    transparentCells: false,
    transparentViruses: true,
    transparentSkins: false,
    showGrid: true,
    showBgSectors: false,
    showCustomMapBg: true,
    customBgSectorsSymbol: '',
    showMapBorders: true,
    showGhostCells: false,
    ghostCellsNames: true,
    /* showGhostCellsInfo (their nick and skin, a switch of its own) is gone: ghost cells always
     * show who they are (saved values of it are skipped on load) */
    showCellShadows: false,
    /* deathParticles and eatPulse live in defaultmapsettings (the gameplay
     * settings object); removed here to avoid confusion – the theme copy
     * was never read by game logic and could diverge from the actual value. */
    /* Scan Trick has no settings: its key (hk-scanTrick) always works with a fixed
     * distance and 16 directions while LMB is held (saved values of scanTrick,
     * scanTrickRounded, scanTrickOnlyWhileLMB, scanTrickDirections and both
     * distances are skipped on load like any unknown key). */
    /* scanTrickStatus and lineSplitStatus (a switch for each status line) are gone: the line
     * shows by itself while the technique is in use (saved values of them are skipped on load) */
    /* Line split (hk-lineSplit): splits per press (2-4; 3 = x8, 4 = x16) and ms the aim stays
     * locked after the last split. The time between its splits is the split macros' one
     * (macroSplitDelay) and its aim line always shows while the aim is locked: saved
     * lineSplitDelay and lineSplitGuide values are skipped on load like any unknown key. */
    lineSplitCount: 3,
    lineSplitHold: 1000,
    /* Starburst (hk-starburst): spokes, one split each (2-4); its time between splits is the
     * split macros' one (macroSplitDelay) too */
    starburstSpokes: 4,

    stickyCell: false,
    gamepadDeadzone: 0.2, /* stick dead zone (0.05-0.5); 0.2 was the fixed value before */
    /* Gamepad window (LMexpress/modules/gamepad-ui.js); the button map and profiles are in localStorage 'lmGamepad' */
    gamepadMoveRange: 0.45, /* stick at full tilt = this part of the smaller screen side (0.15-1) */
    gamepadMoveCurve: 1, /* stick response curve (0.5-3), 1 = linear */
    gamepadZoomSens: 1, /* right stick zoom speed multiplier (0.2-4) */
    gamepadTrigger: 0.5, /* LT/RT count as pressed from this pull (0.1-0.95) */
    gamepadInvertX: false, /* left stick left/right inverted */
    gamepadInvertY: false, /* left stick up/down inverted */
    gamepadInvertZoom: false, /* right stick zoom direction inverted */
    gamepadVibrate: false, /* rumble on split and death where the pad supports it */
    /* gamepadEnabled (support is always on) and touchControls (always enabled for touchscreens) are gone: saved values are skipped on load */
    //showPartyBots: false,
    showMiniMap: true,
    showMiniMapGrid: false,
    showMiniMapGuides: true,
    showExtraMiniMapGuides: true,
    showMiniMapGhostCells: true,
    showMiniMapTrail: false,      /* last ~60 s of the own path on the minimap */
    showMiniMapViews: false,      /* the server view of each connection on the minimap, faint */
    showMiniMapDrawings: true,    /* the teammates' minimap drawings (Agile command 15) */
    oneColoredTeammates: false,
    //optimizedFood: true,
    rainbowFood: true,
    oppColors: true,
    oppRings: true,
    virColors: false,
    splitRange: true,
    mbMultiSplitRange: true,
    qdsplitRange: true, //Sonia2
    sdsplitRange: false, //Sonia2
    tripleSplitRange: false,      /* rings at 3*size+760 around enemies that can triple-split onto you */
    hudMoveDir: false,            /* HUD helpers (LMexpress/modules/hudhelpers.js): arrow toward the real movement */
    hudMergeSound: false,         /* short sound when two own cells can merge (agar.io estimate) */
    hudRelativeMass: false,       /* other players' mass as a ratio to your biggest cell */
    hudEdgeTeammates: false,      /* screen-edge arrows toward teammates */
    hudEdgeThreats: false,        /* screen-edge arrows toward big cells that just left the screen */
    massFormat: 2,                /* mass text: 1 exact, 2 12.3k from 1000 (was Short mass), 3 auto; 0 of older versions = Short mass */
    virusesRange: false,
    namesStroke: true,
    fitLongNames: false,
    massStroke: true,
    bubbleCursorTracker: false,
    bubbleInd: false,
    cursorTracking: false,
    mbMultiCursorTracking: false,
    spawnWaveEffect: true,
    fakeDetector: true,
    settingsAutoSync: true,
    /* #259 Legend Legacy: the career sync and the Legend ranking (on by default, owner 2026-12-15) */
    legendRanking: true,
    /* #254 the anonymous error reports (rooms/private-rooms.js lmDiag; on by default, owner 2026-12-15) */
    errorReports: true,
    FBTracking: true,
    //ingameSpectator2: false,
    //fullSpectator2: false,	
    teammatesInd: false,
    mouseSplit: false,
    mouseFeed: false,
    mouseWheelClick: false,
    mouseCommand4: false,
    mouseCommand5: false,
    disableChat: false,
    coloredNicks: false,
    hideChat: false,
    chatSounds: true,
    voiceMicrophone: false,
    voiceSpeaker: true,
    voiceShowSpeaking: true,
    chatEmoticons: true,
    showChatBox: false,
    showChatTranslation: false,
    translateChatBubbles: false,
    hidecountry: false,
    showChatImages: true,
    showChatVideos: true,
    showTop5: true,
    /* Settings > HUD (#203; the Tools tab buttons before): the shortcut row on the minimap band (an older
     * save takes the old button's stored choice once, lmFoldShortcutsRow), and the global HUD override
     * (off hides the HUD boxes, each keeps its own setting: app-visibility.js setShowEverything) */
    showShortcuts: true,
    showEverything: true,
    showTargeting: true,
    showLbData: true,
    showLbSectors: true,
    showLbTotal: true,
    showLbBots: true,
    lbRightAlign: true,
    lbHideBots: false,
    lbPassToast: false,           /* small toast "#3 (passed nick)" when you climb the leaderboard */
    showTime: false,
    timeHudTemplate: '',
    showDevConsole: false,        /* developer console: render time by the FPS, profiler box, packet log (Settings > Stats) */
    //normalLb: true,
    centeredLb: true,
    tweenMaxEffect: false,
    top5skins: true,
    massUpdateInterval: 0,
    showStats: true,
    showStatsMass: true,
    showStatsESTE: false,
    showStatsEMTE: false,
    showStatsMTE: false,
    showStatsTTE: false,
    showStatsPTE: false,
    showStatsSTE: false,
    showStatsN16: true,
    showStatsWorldSize: true,
    showStatsDecayInfo: true,
    showStatsFPS: true,
    showStatsPING: true,
    showStatsScore: false,
    showStatsAlive: false,        /* stats HUD: time alive in this life */
    mergeRings: true,             /* merge progress rings on own cells (shown before this setting existed) */
    mentionNotify: false,         /* desktop notification for chat mentions while the tab is hidden */
    chatShowId: false,            /* chat: dim #id before the nick (relay player id) */
    rainbowMapBorders: false,     /* map border colour cycles through the rainbow */
    hudBlur: 0,                   /* frosted-glass blur behind HUD panels, px (0 = off) */
    /* timeFormat (clock format) is gone: the clock always shows the browser's date and time; saved values are skipped on load */
    showStatsPPS: true,
    showStatsFrameTime: false,    /* the stats line shows the frame time (16.7 ms) in place of the FPS (FPS: 60) */
    showStatsServerHz: true,

    blockPopups: false,
    /* the Game Over card with everything known about the life that ended: the stats, who ate you,
     * the mass graph and the last 20 s (LMexpress/modules/deathrecap.js). massGraph, showKiller and
     * deathRecap were a switch per part; they are gone (saved values of them are skipped on load). */
    gameOverStats: true,
    /* the Coach toast after each recorded game (its score and a tip, LMexpress/modules/analytics.js); off by
     * default, the Coach view in the Replays window works either way */
    coachToast: false,
    /* personalBests is gone: the all-time personal bests are always kept (localStorage) and shown on the
     * Game Over card, so a saved value of the old switch is skipped on load */
    /* matchHistory, analytics and recordReplays are gone: every game is recorded with its stats (the
     * replay, match history, Dashboard and Heatmaps in the Replays window; only the latest game's
     * replay stays in memory, window._lmRecKeepLatest); saved values are skipped on load */
    streamMode: false,
    hideSkinUrl: false,
    showQuickMenu: true,
    showQuickBots: false,
    showSkinsPanel: true,
    hideUserForms: false,
    animation: 120,
    macroFeeding: 80,
    macroSplitDelay: 40,          /* ms between the splits of double/triple/16 split macros */
    macroPopSplitDelay: 200,      /* ms between the two splits of pop split */
    /* reverseTrick (an unfinished reverse-split aid, no switch since 2020) is gone: a saved "on" took the
     * left and right button on the game with nothing to turn it off, so saved values are skipped on load */
    //hideSizes: 0,
    dominationRate: 4 / 3,
    dominatedRate: 3 / 4,
    profileNumber: 15,
    ////
    suckAnimation: true,
    virusSpikes: true,
    virusGlow: false,
    borderGlow: false,
    ////
    //'zoomSpeedValue: .87,
    zoomSpeedValue2: -0.13,
    /* "Camera smoothness" (#233): how long the playing camera takes to reach its target, times today's glide
     * (render-frame setView; 0 = no glide, 1 = as before, 10 = ten times as long). The zoom is not part of it. */
    cameraSmoothness: 1,
    cameraOriginalFeel: false, /* #311 optional preset: the official follow and zoom speeds (render-frame) */
    /* zoomSmooth ("Zoom glide speed") is gone: the zoom always glides as originally, a saved value is skipped on load */
    videoSkinSoundLevel: 1,
    leaderboardlimit: 20,
    teamboardlimit: 20,
    messageSound: 'https://www.legendmod.ml/LMexpress/assets/sounds/notification_01.mp3',
    //                commandSound: 'https://www.legendmod.ml/LMexpress/assets/sounds/notification_02.mp3'
    commandSound: 'https://www.legendmod.ml/LMexpress/assets/sounds/chat-message.mp3',
    virusSoundurl: 'https://www.legendmod.ml/LMexpress/assets/sounds/sound-gunshot.mp3',
    notificationCentre: false,    /* bell + list of the last toasts (LMexpress/modules/notifications.js) */
    x16Sound: false,              /* sound when the own cells reach 16 pieces */
    non16Sound: false,            /* sound when they merge back below 16 */
    /* Settings > Sounds volumes, 0..1: the sound's own volume x master; 1 = unchanged */
    volMaster: 1,
    volChat: 1,                   /* chat message sound */
    volCommands: 1,               /* command sound */
    volGameplay: 1,               /* virus shot, 16 pieces, virus pop / eat, merge ready */
    volNotifications: 1,          /* any other sound (scripts: application.playSound, LMNotifications.play) */
    audioDucking: false,          /* chat / alert sound lowers the video skins for a moment */
    audioProfile: 'classic',      /* classic: legacy stereo X pan; spatial: 2D distance + bounded polyphony; immersive: HRTF 3D pan */
    audioPack: 'classic',         /* synthesized cue styling: classic, competitive, minimal, retro, dyinglight (keeps custom URLs) */
    audioListener: 'camera',      /* listener origin in spatial/immersive modes: displayed camera vs active multibox unit */
    audioMono: false,             /* accessibility: center spatial audio and avoid HRTF widening */
    splitMergeSound: false,       /* confirmed own cell split and merge cues */
    eatKillSound: false,          /* confirmed eat/kill and visible virus cues */
    questCompletionSound: false,  /* confirmed official quest completion */
    gameOverSound: false,         /* confirmed last living player's death on official Agar.io */
    massMilestoneSound: false,    /* chimes when crossing major mass milestones */
    teammatePingSound: false,     /* directional cue for incoming teammate tactical commands */
    directionalTeamAlerts: true,  /* team alert sounds (commands, tactical pings) come from the teammate's side of the screen */
    playerSwapSound: false,       /* cue when Multibox switches the controlled player */
    mobileVibration: true,        /* physical vibration on supported mobile browsers only */
    //
    leftClick: 'hk-macroFeed',
    rightClick: 'hk-split',
    middleClick: 'hk-multiboxswap',
    mouse4Click: 'hk-doubleSplit',
    mouse5Click: 'hk-split16',
    /* accessibility (LMexpress/modules/accessibility.js); 1 / false = unchanged */
    a11yTextScale: 1,             /* menu text size */
    a11yHudTextScale: 1,          /* HUD text size, on top of hudScale */
    hexColorFields: false,        /* a HEX text field in every in-game colour picker (owner order 2026-12-15) */
    /* the Dying Light expansion (LMexpress/utils/dyinglight.js, its banner in the Tools tab); no menu switch.
     * It replaces the old stored flag dyinglight1load (moved once by LMexpress.js) */
    dyingLight: false,
    /* its controls under the banner while it is on: how much happens (competitive: a fixed scene,
     * no surprises), the level of its own sounds (times the Gameplay channel), the 10 minute day and
     * night scenes, the rare scares (a shadow at the edge of the screen) */
    dyingLightIntensity: 'immersive',
    dyingLightVolume: 1,
    dyingLightCycle: true,
    dyingLightScares: true,
    /* OBS statistics output (LMexpress/modules/obs-stats.js, its panel opens from the link at the end of
     * Settings > Stats): only what its capture window shows and how. No setting starts it (only its
     * Start button), so an import, profile, preset or cloud sync never opens or feeds a window */
    obsStatsFields: 'mass,rank,cells,time',
    obsStatsLayout: 'row',
    obsStatsBg: 'green',
    obsStatsFontSize: 32,
    obsStatsOther: false,
    /* Music FX (#243, LMexpress/modules/musicfx.js, Settings > Chat & Audio): off by default. None of these starts
     * the radio (only the switch's click and the panel's Play do), so an import, profile or sync never plays it */
    musicFx: false,
    musicFxStyle: 'spectrum',
    musicFxColor: 'pink',
    musicFxIntensity: 0.7,
    musicFxVolume: 0.5,
    musicFxMuted: false,
    musicFxShowOthers: true,
    //
    FacebookIDs: ''
};
/* The shipped gameplay defaults, frozen before anything loads or changes a setting: the
 * schema that stored and imported settings are checked against. (Comparing with
 * defaultmapsettings itself compared with whatever had been loaded into it.) */
/** @type {Readonly<LmSettingsValues>} */
var LM_SETTINGS_DEFAULTS: Readonly<LmSettingsValues> = Object.freeze(Object.assign({}, defaultmapsettings));
/* The schema of the gameplay settings: one entry per setting of defaultmapsettings, its one
 * definition next to the default.
 *   owner      the feature that owns the setting (its Settings section, or the module)
 *   consumers  the files that use it at runtime (file name without .js; a path from LMexpress/
 *              where two files share a name); developers/tests/settings.js fails for a setting
 *              nothing uses, a listed file that no longer uses it, a file that reads it
 *              (defaultmapsettings.x) without being listed, and a setting read but not listed here
 *   range      [min, max, step] (step 0 = any value in the range) of a number setting
 *   choices    the valid values of a setting that is one of a list
 *   from       old keys folded into it once on load and import (lmFoldLegacySettings and the
 *              other folds below; dyinglight1load: LMexpress.js; the old mouse switches:
 *              hotkeys-setup.js migrateMouseControls)
 *   alias      a copy kept for scripts and older versions that follows that setting
 *   menu       the Settings dropdown of a setting that is one of a few values (application.addChoiceBox):
 *              each value it offers (as text, in menu order) with the text key of its name; every one is
 *              a valid value (settings.js checks it); a valid value it leaves out is not offered (webgpu)
 * The text key of a setting's own label is settings.<key> (textLanguage[key], the dropdown's title).
 * range and choices are the one rule for loading, importing, profiles, the Theme Workshop, the
 * cloud download and the sliders (application.addSliderBox builds its range from it), so a value
 * the slider cannot show (fps limit -1, mass format 1.7) never reaches the game. Ranges and steps
 * are those of the menu sliders (the gamepad ones: LMexpress/modules/gamepad-ui.js). Every number
 * setting has a range or choices. */
/** @type {Readonly<Record<LmSettingKey, LmSettingRule>>} */
var LM_SETTINGS_SCHEMA: Readonly<Record<LmSettingKey, LmSettingRule>> = Object.freeze({
    webgl2Acceleration: { owner: 'graphics', alias: 'renderBackend', consumers: ['render-backend-pref'] },
    jellyPhisycs: { owner: 'graphics', alias: 'cellPhysicsMode', consumers: ['app-menu-build', 'render-2d-pixi-removed', 'render-el-map', 'render-pixi-cells', 'render-scene-gate', 'render-pixi-skin-gpu', 'render-pixi-shape-pack', 'map-settings', 'cell-model'] },
    menuSounds: { owner: 'sounds', consumers: ['app-audio', 'app-ui-bindings'] },
    cellPhysicsMode: { owner: 'graphics', choices: ['classic', 'jelly', 'liquid'], menu: { classic: 'settings.cellPhysicsClassic', jelly: 'settings.jellyPhisycs', liquid: 'settings.cellPhysicsLiquid' }, from: ['jellyPhisycs'], consumers: ['app-menu', 'app-menu-build', 'map-settings', 'setting-writer', 'render-2d-pixi-removed', 'render-el-map', 'render-pixi-cells', 'render-pixi-shape-pack', 'render-pixi-skin-gpu', 'render-scene-gate', 'cell-model', 'mergetimer'] },
    accessoryPhysics: { owner: 'effects', consumers: ['cell-accessory', 'app-menu-build', 'map-settings'] },
    _accPhysOn: { owner: 'effects', consumers: ['map-settings'] },
    graphics3d: { owner: 'graphics', consumers: ['render-pixi-cells', 'render-pixi-init', 'app-menu-build', 'mergetimer', 'render-2d-borders-food', 'render-2d-pixi-draw', 'render-2d-pixi-removed'] },
    virusSound: { owner: 'sounds', from: ['virusPopSound', 'virusEatSound'], consumers: ['app-core', 'app-menu-build', 'render-pixi-cell-pack', 'map-settings', 'cell-labels', 'agar-world-updates'] },
    virusFeedSound: { owner: 'sounds', consumers: ['app-audio', 'render-pixi-cell-pack', 'cell-labels'] },
    onlineStatus: { owner: 'helpers', consumers: ['app-menu', 'app-theme-apply'] },
    potionsDrinker: { owner: 'mass', consumers: ['runtime-globals'] },
    autobrewing: { owner: 'mass', consumers: ['app-menu', 'potions', 'economy-handlers'] },
    autoOpenFullPotions: { owner: 'mass', consumers: ['app-menu', 'potions', 'economy-handlers'] },
    autoSkipBrewTokens: { owner: 'mass', consumers: ['app-menu', 'potions', 'economy-handlers'] },
    quickResp: { owner: 'respawn', consumers: ['app-respawn', 'gamepad', 'hotkeysCommand', 'LMmobile'] },
    autoResp: { owner: 'respawn', consumers: ['app-menu-visibility', 'app-respawn', 'app-menu', 'app-life-events', 'mb-players', 'spect', 'unit-spawn', 'ws-spawn', 'packet-dispatcher', 'hotkeysCommand', 'proto-arena'] },
    deathParticles: { owner: 'effects', consumers: ['render-pixi-deathfx'] },
    eatPulse: { owner: 'effects', consumers: ['map-settings', 'render-pixi-deathfx', 'agar-world-updates'] },
    clanTrophyReports: { owner: 'daily trophies (challenges/core/live-game, clan-ffa)', consumers: ['live-game'] },
    animatedRainbowColor: { owner: 'cells', consumers: ['app-visual-controls', 'app-menu', 'app-menu-build', 'map-settings'] },
    autoZoom: { owner: 'camera', consumers: ['app-visibility', 'render-frame', 'world-state'] },
    highDPI: { owner: 'graphics', consumers: ['app-menu', 'app-minimap', 'render-scene-gate', 'map-settings'] },
    _hiDpiOn: { owner: 'graphics', consumers: ['map-settings'] },
    glAntialias: { owner: 'graphics', consumers: ['app-menu', 'render-pixi-init', 'map-settings', 'render-backend-pref'] },
    pixiRenderer: { owner: 'graphics', alias: 'renderBackend', consumers: ['render-backend-pref'] },
    /* one choice for the renderer (owner decision D7, #74 PX-09); webgpu stays out of the menu until
     * WebGPU measurably wins, the page address (?renderer=webgpu) or an import can still ask for it */
    renderBackend: { owner: 'graphics', choices: ['auto', 'webgl', 'webgpu', 'canvas'], menu: { auto: 'settings.renderBackendAuto', webgl: 'settings.renderBackendWebgl', canvas: 'settings.renderBackendCanvas' }, from: ['pixiRenderer', 'webgl2Acceleration'], consumers: ['render-backend-pref', 'setting-writer'] },
    fpsLimit: { owner: 'graphics', range: [0, 240, 10], consumers: ['map-settings', 'render-2d-overlays'] },
    reducedMotion: { owner: 'expanding land', consumers: ['app-menu-build', 'musicfx', 'render-frame-layers', 'render-pixi-deathfx', 'smalltools', 'standby-server', 'utils/dyinglight'] },
    autoHideNames: { owner: 'names', consumers: ['render-frame', 'render-scene-gate', 'render-pixi-label-atlas', 'cell-model', 'cell-labels'] },
    autoHideMass: { owner: 'mass', consumers: ['app-menu-build', 'render-scene-gate', 'render-pixi-label-atlas', 'cell-model', 'cell-labels'] },
    autoHideFood: { owner: 'food', consumers: ['app-menu', 'app-play-controls', 'app-play-entry', 'render-2d-borders-food'] },
    autoHideFoodOnZoom: { owner: 'food', consumers: ['render-2d-borders-food'] },
    noNames: { owner: 'names', consumers: ['app-visibility', 'app-menu-panels', 'app-menu-build', 'render-frame', 'render-scene-gate', 'render-pixi-label-atlas', 'cell-model', 'cell-labels'] },
    optimizedNames: { owner: 'names', consumers: ['render-frame', 'cell-labels'] },
    hideMyName: { owner: 'names', consumers: ['render-scene-gate', 'render-pixi-label-atlas', 'cell-model', 'cell-labels'] },
    hideTeammatesNames: { owner: 'names', consumers: ['app-menu-build', 'cell-labels'] },
    showMass: { owner: 'mass', consumers: ['app-visibility', 'app-menu-panels', 'app-menu-build', 'render-2d-pixi-removed', 'render-scene-gate', 'render-pixi-label-atlas', 'cell-model', 'cell-labels', 'hotkeysCommand'] },
    showChat: { owner: 'chat', consumers: ['app-menu-build', 'frame-step', 'render-scene-gate', 'cell-labels'] },
    showChatMyOwn: { owner: 'chat', consumers: ['frame-step'] },
    oneColoredSpectator: { owner: 'multibox', consumers: ['runtime-globals'] },
    multiBoxShadow: { owner: 'multibox', consumers: ['app-menu', 'app-ui-bindings', 'app-profiles', 'app-skin-upload', 'runtime-globals', 'render-2d-pixi-removed', 'cell-model'] },
    mbInactive: { owner: 'multibox', choices: ['target', 'move', 'stay'], menu: { target: 'settings.mbInactiveTarget', move: 'settings.mbInactiveMove', stay: 'settings.mbInactiveStay' }, from: ['multiKeepMoving', 'mbFreeze'], consumers: ['app-menu-build', 'map-settings'] },
    spectFollowViews: { owner: 'multibox', choices: [0, 1, 4], menu: { 0: 'settings.spectFollowOff', 1: 'settings.spectFollow1', 4: 'settings.spectFollow4' }, consumers: ['app-menu-build', 'spect-controller'] },
    middleMultiView: { owner: 'multibox', consumers: ['render-frame', 'hotkeysCommand'] },
    middleMultiViewWhenClose: { owner: 'multibox', consumers: ['app-menu-build', 'render-frame'] },
    /* how many players Add Player may open, the main one included (lmMbCapacity); it opens no
     * connection itself, so a saved or imported value never does either. #240 (owner 2026-12-14): up
     * to the slot count (the profile count, lmMbSlotCount, 54 at most); the default stays 2 */
    multiboxAmount: { owner: 'multibox', range: [2, 54, 1], consumers: ['app-menu', 'mb-players'] },
    mbSwitchAfterDeath: { owner: 'multibox', consumers: ['app-menu-build', 'app-life-events', 'mb-players', 'private-world-updates'] },
    mbAutoRespawn: { owner: 'multibox', consumers: ['app-respawn', 'app-menu', 'app-menu-build', 'app-life-events', 'mb-players', 'spect', 'unit-spawn', 'ws-spawn'] },
    cameraSmoothLerp: { owner: 'multibox', consumers: ['app-menu-build', 'render-frame'] },
    mbSkipCameraScroll: { owner: 'multibox', consumers: ['render-frame'] },
    mbOffscreenArrows: { owner: 'multibox', consumers: ['hudhelpers'] },
    mbOffscreenDistance: { owner: 'multibox', consumers: ['hudhelpers'] },
    centerWeightCamera: { owner: 'camera', consumers: ['render-frame'] },
    mergeTimer: { owner: 'merge timer (engine/mergetimer)', from: ['optimizedMass'], consumers: ['anti', 'map-settings', 'mergetimer'] }, /* the merge text and rings ask MergeTimerController.secondsOn (#266 FX-RENDER-23) */
    shortMass: { owner: 'mass', alias: 'massFormat', consumers: ['render-frame', 'render-pixi-label-atlas', 'map-settings', 'cell-labels', 'agar-world-updates', 'private-world-updates', 'senpa', 'spect', 'director', 'hudhelpers'] },
    cellContours: { owner: 'cells', consumers: ['render-2d-pixi-removed', 'render-pixi-cell-pack', 'render-scene-gate', 'render-pixi-cells', 'cell-model'] },
    virMassShots: { owner: 'mass', alias: 'virMassType', consumers: ['render-frame', 'render-scene-gate', 'render-pixi-label-atlas', 'render-pixi-cell-pack', 'cell-labels', 'map-settings', 'agar-world-updates', 'private-world-updates', 'senpa', 'spect'] },
    virMassType: { owner: 'mass', choices: [0, 1, 2, 3], menu: { 0: 'settings.virMassOff', 1: 'settings.virMassFull', 2: 'settings.virMassShort', 3: 'settings.virMassSimple' }, consumers: ['app-menu', 'app-menu-build', 'cell-labels'] },
    hideMyMass: { owner: 'mass', consumers: ['app-menu-build', 'render-scene-gate', 'render-pixi-label-atlas', 'cell-model', 'cell-labels'] },
    hideEnemiesMass: { owner: 'mass', consumers: ['app-menu-build', 'render-scene-gate', 'render-pixi-label-atlas', 'cell-model', 'cell-labels'] },
    vanillaSkins: { owner: 'skins', consumers: ['app-visibility', 'app-visual-controls', 'app-menu', 'app-profile-identity', 'app-menu-build', 'app-skin-lookup', 'runtime-globals', 'gui-context-chat'] },
    ownVanillaSkin: { owner: 'skins', consumers: ['app-menu-build', 'app-life-events', 'app-profile-identity', 'app-skin-lookup', 'runtime-globals'] },
    customSkins: { owner: 'skins', consumers: ['app-visibility', 'app-menu-build', 'app-skin-lookup', 'runtime-globals', 'render-2d-pixi-removed', 'render-scene-gate', 'render-pixi-label-atlas', 'cell-model', 'cell-labels'] },
    noSkins: { owner: 'skins', consumers: ['app-visibility', 'app-menu-build', 'camera-skins'] },
    noColors: { owner: 'cells', consumers: ['app-core', 'app-menu-build', 'runtime-globals'] },
    gifSkins: { owner: 'skins', consumers: ['render-pixi-cell-pack', 'map-settings'] },
    videoSkins: { owner: 'skins', consumers: ['app-menu-build', 'render-2d-pixi-removed', 'render-pixi-cell-pack', 'render-pixi-skin-gpu', 'map-settings', 'cell-model', 'dom-setup', 'camera-skins'] },
    videoDestorted: { owner: 'skins', consumers: ['app-menu-build', 'render-2d-pixi-removed', 'render-pixi-skin-gpu', 'cell-model'] },
    videoSkinsMusic2: { owner: 'skins', consumers: ['app-menu-build', 'video-skins'] },
    videoOthersSkinSoundLevelproportion: { owner: 'skins', consumers: ['app-menu-build', 'video-skins'] },
    imgurProxy: { owner: 'skins', consumers: ['skinresolver', 'app-chat-upload'] },
    myTransparentSkin: { owner: 'cells', consumers: ['render-pixi-cell-pack', 'render-scene-gate', 'render-pixi-label-atlas', 'cell-model'] },
    myCustomColor: { owner: 'cells', consumers: ['app-menu', 'runtime-globals', 'agar-world-updates', 'own-cell-lifecycle', 'spect'] },
    transparentCells: { owner: 'cells', consumers: ['render-pixi-cell-pack', 'render-scene-gate', 'render-pixi-cells', 'cell-model'] },
    transparentViruses: { owner: 'cells', consumers: ['render-pixi-cell-pack', 'render-pixi-cells', 'cell-model'] },
    transparentSkins: { owner: 'cells', consumers: ['render-pixi-cell-pack', 'render-scene-gate', 'render-pixi-label-atlas', 'cell-model'] },
    showGrid: { owner: 'map', consumers: ['app-visibility', 'render-frame', 'render-pixi-land-pack', 'hotkeysCommand', 'hudeditor-ui'] },
    showBgSectors: { owner: 'map', consumers: ['app-visibility', 'render-frame', 'render-pixi-land-pack', 'map-settings', 'hotkeysCommand'] },
    showCustomMapBg: { owner: 'map', consumers: ['app-visibility', 'render-frame-layers', 'render-2d-map'] },
    customBgSectorsSymbol: { owner: 'map', consumers: ['render-2d-borders-food', 'render-pixi-land-pack'] },
    showMapBorders: { owner: 'map', consumers: ['app-menu-build', 'render-frame', 'render-pixi-land-pack'] },
    showGhostCells: { owner: 'helpers', consumers: ['app-visibility', 'map-settings', 'render-2d-overlays'] },
    ghostCellsNames: { owner: 'helpers', consumers: ['render-2d-overlays'] },
    showCellShadows: { owner: 'cells', consumers: ['render-2d-pixi-removed', 'render-scene-gate', 'render-pixi-cells', 'cell-model'] },
    /* a single split is just the split key: a saved 1 is read as 2 */
    lineSplitCount: { owner: 'line split', range: [2, 4, 1], consumers: ['aim-controller'] },
    lineSplitHold: { owner: 'line split', range: [0, 3000, 100], consumers: ['aim-controller'] },
    starburstSpokes: { owner: 'line split', range: [2, 4, 1], consumers: ['aim-controller'] },
    stickyCell: { owner: 'hotkeys', consumers: ['app-menu', 'hotkeys-setup', 'input-handlers', 'render-2d-guides', 'render-scene-gate'] },
    gamepadDeadzone: { owner: 'gamepad (engine/gamepad, modules/gamepad-ui)', range: [0.05, 0.5, 0.01], consumers: ['gamepad', 'gamepad-ui'] },
    gamepadMoveRange: { owner: 'gamepad (engine/gamepad, modules/gamepad-ui)', range: [0.15, 1, 0.01], consumers: ['gamepad', 'gamepad-ui'] },
    gamepadMoveCurve: { owner: 'gamepad (engine/gamepad, modules/gamepad-ui)', range: [0.5, 3, 0.1], consumers: ['gamepad', 'gamepad-ui'] },
    gamepadZoomSens: { owner: 'gamepad (engine/gamepad, modules/gamepad-ui)', range: [0.2, 4, 0.1], consumers: ['gamepad', 'gamepad-ui'] },
    gamepadTrigger: { owner: 'gamepad (engine/gamepad, modules/gamepad-ui)', range: [0.1, 0.95, 0.05], consumers: ['gamepad', 'gamepad-ui'] },
    gamepadInvertX: { owner: 'gamepad (engine/gamepad, modules/gamepad-ui)', consumers: ['gamepad', 'gamepad-ui'] },
    gamepadInvertY: { owner: 'gamepad (engine/gamepad, modules/gamepad-ui)', consumers: ['gamepad', 'gamepad-ui'] },
    gamepadInvertZoom: { owner: 'gamepad (engine/gamepad, modules/gamepad-ui)', consumers: ['gamepad', 'gamepad-ui'] },
    gamepadVibrate: { owner: 'gamepad (engine/gamepad, modules/gamepad-ui)', consumers: ['gamepad', 'gamepad-ui'] },
    showMiniMap: { owner: 'minimap', consumers: ['app-visibility', 'app-menu', 'app-menu-build', 'app-skin-upload', 'hotkeysCommand'] },
    showMiniMapGrid: { owner: 'minimap', consumers: ['app-menu', 'app-minimap', 'render-2d-borders-food'] },
    showMiniMapGuides: { owner: 'minimap', consumers: ['app-visibility', 'app-menu-build', 'app-minimap', 'hotkeysCommand'] },
    showExtraMiniMapGuides: { owner: 'minimap', consumers: ['app-menu-build', 'app-minimap'] },
    showMiniMapGhostCells: { owner: 'minimap', consumers: ['app-menu-build', 'app-minimap'] },
    showMiniMapTrail: { owner: 'minimap', consumers: ['app-menu', 'app-minimap', 'app-menu-build', 'app-skin-upload'] },
    showMiniMapViews: { owner: 'minimap', consumers: ['app-menu-build', 'app-minimap'] },
    showMiniMapDrawings: { owner: 'minimap', consumers: ['app-menu-build', 'app-minimap'] },
    oneColoredTeammates: { owner: 'minimap', consumers: ['app-menu-build', 'gui-context-chat'] },
    rainbowFood: { owner: 'food', consumers: ['render-2d-borders-food', 'render-pixi-land-pack', 'spect'] },
    oppColors: { owner: 'helpers', consumers: ['app-visibility', 'app-menu-build', 'app-minimap', 'render-2d-pixi-removed', 'render-scene-gate', 'player-metrics'] },
    oppRings: { owner: 'helpers', consumers: ['app-visibility', 'app-menu-build', 'app-minimap', 'render-2d-pixi-removed', 'render-2d-guides', 'render-scene-gate', 'player-metrics'] },
    virColors: { owner: 'helpers', consumers: ['app-menu-build', 'render-2d-pixi-removed', 'render-pixi-cell-pack', 'cell-model'] },
    splitRange: { owner: 'helpers', consumers: ['app-visibility', 'app-menu-build', 'app-minimap', 'render-2d-guides', 'player-metrics'] },
    mbMultiSplitRange: { owner: 'helpers', consumers: ['render-2d-guides'] },
    qdsplitRange: { owner: 'helpers', consumers: ['render-2d-rings', 'cell-model'] },
    sdsplitRange: { owner: 'helpers', consumers: ['render-2d-rings'] },
    tripleSplitRange: { owner: 'helpers', consumers: ['render-2d-guides', 'player-metrics'] },
    hudMoveDir: { owner: 'hud helpers (modules/hudhelpers)', consumers: ['hudhelpers'] },
    hudMergeSound: { owner: 'hud helpers (modules/hudhelpers)', consumers: ['app-menu-build', 'app-audio', 'hudhelpers', 'mergetimer'] },
    hudRelativeMass: { owner: 'hud helpers (modules/hudhelpers)', consumers: ['app-menu-build', 'render-scene-gate', 'render-pixi-label-atlas', 'cell-labels', 'hudhelpers'] },
    hudEdgeTeammates: { owner: 'hud helpers (modules/hudhelpers)', consumers: ['hudhelpers'] },
    hudEdgeThreats: { owner: 'hud helpers (modules/hudhelpers)', consumers: ['hudhelpers'] },
    /* 0 ("as Short mass") of older versions is folded before the check (lmFoldLegacySettings) */
    massFormat: { owner: 'mass', range: [1, 3, 1], menu: { 1: 'pkg.mg.massExact', 2: 'pkg.mg.massShort', 3: 'pkg.mg.massAuto' }, from: ['shortMass'], consumers: ['app-menu', 'app-minimap', 'app-menu-build', 'render-scene-gate', 'render-pixi-label-atlas', 'map-settings', 'cell-labels', 'match-results', 'hudhelpers', 'setting-writer'] },
    virusesRange: { owner: 'helpers', consumers: ['app-menu-build', 'render-frame', 'agar-world-updates', 'private-world-updates', 'senpa', 'spect'] },
    namesStroke: { owner: 'names', consumers: ['render-2d-overlays', 'render-frame', 'render-scene-gate', 'render-pixi-label-atlas', 'cell-labels'] },
    fitLongNames: { owner: 'names', consumers: ['render-pixi-label-atlas', 'render-2d-overlays', 'cell-labels'] },
    massStroke: { owner: 'mass', consumers: ['render-frame', 'render-scene-gate', 'render-pixi-label-atlas', 'cell-labels'] },
    bubbleCursorTracker: { owner: 'helpers', consumers: ['app-menu', 'render-2d-guides', 'render-frame-layers', 'map-settings'] },
    bubbleInd: { owner: 'helpers', consumers: ['app-menu-build', 'render-2d-guides'] },
    cursorTracking: { owner: 'helpers', from: ['bubbleCursorTracker'], consumers: ['app-menu', 'render-2d-guides', 'render-frame-layers', 'map-settings'] },
    mbMultiCursorTracking: { owner: 'helpers', consumers: ['render-2d-guides'] },
    spawnWaveEffect: { owner: 'helpers', consumers: ['render-el-map'] },
    fakeDetector: { owner: 'helpers', consumers: ['leaderboard'] },
    settingsAutoSync: { owner: 'settings', consumers: ['settings-io', 'app-menu', 'settings-sync-frame', 'map-settings'] },
    legendRanking: { owner: 'legend-legacy', consumers: ['legend-legacy', 'analytics', 'app-menu', 'app-menu-build'] },
    errorReports: { owner: 'private-rooms', consumers: ['private-rooms', 'app-menu', 'app-menu-build'] },
    FBTracking: { owner: 'helpers', consumers: ['render-2d-pixi-removed', 'packet-dispatcher', 'render-scene-gate', 'render-pixi-label-atlas', 'cell-model', 'cell-labels', 'leaderboard'] },
    teammatesInd: { owner: 'helpers', consumers: ['app-visibility', 'app-menu-build', 'render-2d-pixi-removed', 'render-scene-gate', 'render-pixi-label-atlas', 'cell-model'] },
    mouseSplit: { owner: 'hotkeys (old mouse switches, read once)', consumers: ['hotkeys-setup'] },
    mouseFeed: { owner: 'hotkeys (old mouse switches, read once)', consumers: ['hotkeys-setup'] },
    mouseWheelClick: { owner: 'hotkeys (old mouse switches, read once)', consumers: ['hotkeys-setup'] },
    mouseCommand4: { owner: 'hotkeys (old mouse switches, read once)', consumers: ['hotkeys-setup'] },
    mouseCommand5: { owner: 'hotkeys (old mouse switches, read once)', consumers: ['hotkeys-setup'] },
    disableChat: { owner: 'chat', consumers: ['app-chat-upload', 'app-chat-state', 'app-menu', 'packet-dispatcher', 'frame-step', 'render-scene-gate', 'cell-labels'] },
    coloredNicks: { owner: 'chat', consumers: ['app-chat-upload'] },
    hideChat: { owner: 'chat', consumers: ['app-chat-upload', 'app-chat-state', 'app-menu', 'hotkeysCommand', 'replaystudio-cine'] },
    chatSounds: { owner: 'chat', consumers: ['app-chat-upload', 'app-menu', 'app-ui-bindings', 'app-audio', 'map-settings'] },
    voiceMicrophone: { owner: 'team voice', consumers: ['voice-room'] },
    voiceSpeaker: { owner: 'team voice', consumers: ['voice-room'] },
    voiceShowSpeaking: { owner: 'team voice', consumers: ['voice-room', 'frame-step', 'app-hud'] },
    chatEmoticons: { owner: 'chat', consumers: ['app-chat-upload'] },
    showChatBox: { owner: 'chat', consumers: ['app-chat-upload', 'app-chat-state', 'app-menu'] },
    showChatTranslation: { owner: 'chat translation (modules/i18n/chat-translation)', consumers: ['chat-translation'] },
    translateChatBubbles: { owner: 'chat translation (modules/i18n/chat-translation)', consumers: ['chat-translation', 'app-chat-upload'] },
    hidecountry: { owner: 'chat', consumers: ['app-menu-build', 'snez-relay'] },
    showChatImages: { owner: 'chat', consumers: ['app-chat-upload', 'app-menu-build'] },
    showChatVideos: { owner: 'chat', consumers: ['app-chat-upload', 'app-menu-build'] },
    showTop5: { owner: 'hud', consumers: ['app-hud', 'app-visibility', 'app-menu', 'app-menu-build', 'hotkeysCommand'] },
    showShortcuts: { owner: 'hud', consumers: ['app-visibility', 'app-menu', 'app-settings-storage', 'boot-state', 'server-search'] },
    showEverything: { owner: 'hud', consumers: ['app-visibility', 'app-menu', 'chat-embeds', 'server-search', 'app-skin-upload'] },
    showTargeting: { owner: 'hud', consumers: ['app-hud', 'app-visibility', 'app-menu', 'app-menu-build', 'app-ui-bindings', 'app-targeting', 'app-minimap'] },
    showLbData: { owner: 'hud', consumers: ['app-menu-build', 'leaderboard'] },
    showLbSectors: { owner: 'hud', consumers: ['leaderboard'] },
    showLbTotal: { owner: 'hud', consumers: ['leaderboard'] },
    showLbBots: { owner: 'hud', consumers: ['leaderboard'] },
    lbRightAlign: { owner: 'hud', consumers: ['app-menu-panels'] },
    lbHideBots: { owner: 'hud', consumers: ['leaderboard'] },
    lbPassToast: { owner: 'hud', consumers: ['leaderboard'] },
    showTime: { owner: 'stats', consumers: ['app-hud', 'app-visibility', 'app-menu', 'app-menu-build', 'app-skin-upload', 'hotkeysCommand', 'dom-setup'] },
    timeHudTemplate: { owner: 'stats', choices: ['', '%H:%i:%s', '%Y-%m-%d %H:%i:%s', '%d.%m.%Y, %H:%i:%s', '%m/%d/%Y %h:%i:%s %A', '%d/%m/%Y %h:%i:%s %A'], menu: { '': 'settings.timeFmtDefault', '%H:%i:%s': 'settings.timeFmtClock', '%Y-%m-%d %H:%i:%s': 'settings.timeFmtIso', '%d.%m.%Y, %H:%i:%s': 'settings.timeFmtEu', '%m/%d/%Y %h:%i:%s %A': 'settings.timeFmtUs', '%d/%m/%Y %h:%i:%s %A': 'settings.timeFmtUk' }, consumers: ['app-hud', 'app-menu'] },
    showDevConsole: { owner: 'stats', consumers: ['app-hud', 'app-menu-build', 'proto-account', 'profiler'] },
    centeredLb: { owner: 'hud', consumers: ['app-visual-controls', 'app-menu'] },
    tweenMaxEffect: { owner: 'hud', consumers: ['app-visual-controls', 'app-menu', 'app-menu-build'] },
    top5skins: { owner: 'hud', consumers: ['app-hud', 'app-menu-build'] },
    massUpdateInterval: { owner: 'mass', range: [0, 700, 25], consumers: ['cell-labels', 'render-pixi-label-atlas'] },
    showStats: { owner: 'stats', consumers: ['app-hud', 'app-visibility', 'app-menu', 'app-menu-build', 'hotkeysCommand', 'admin', 'LMmobile'] },
    showStatsMass: { owner: 'stats', consumers: ['app-hud', 'app-menu-build'] },
    showStatsESTE: { owner: 'stats', consumers: ['app-hud', 'app-menu-build'] },
    showStatsEMTE: { owner: 'stats', consumers: ['app-hud', 'app-menu-build'] },
    showStatsMTE: { owner: 'stats', consumers: ['app-hud', 'app-menu-build'] },
    showStatsTTE: { owner: 'stats', consumers: ['app-hud', 'app-menu-build'] },
    showStatsPTE: { owner: 'stats', consumers: ['app-hud', 'app-menu-build'] },
    showStatsSTE: { owner: 'stats', consumers: ['app-hud', 'app-menu-build', 'app-minimap'] },
    showStatsN16: { owner: 'stats', consumers: ['app-hud', 'app-menu-build'] },
    showStatsWorldSize: { owner: 'expanding land', consumers: ['app-hud', 'app-menu-build'] },
    showStatsDecayInfo: { owner: 'expanding land', consumers: ['app-hud', 'app-menu-build'] },
    showStatsFPS: { owner: 'stats', consumers: ['app-hud', 'app-menu-build', 'utils/dyinglight'] },
    showStatsPING: { owner: 'stats', consumers: ['app-hud', 'app-menu-build'] },
    showStatsScore: { owner: 'stats', consumers: ['app-hud', 'app-menu-build'] },
    showStatsAlive: { owner: 'stats', consumers: ['app-hud', 'app-menu-build'] },
    mergeRings: { owner: 'merge', consumers: ['render-2d-guides', 'render-frame-layers', 'map-settings', 'mergetimer'] },
    mentionNotify: { owner: 'chat', consumers: ['app-chat-upload', 'app-menu'] },
    chatShowId: { owner: 'chat', consumers: ['app-chat-upload'] },
    rainbowMapBorders: { owner: 'map', consumers: ['app-menu-build', 'private-rooms'] },
    hudBlur: { owner: 'hud', range: [0, 8, 1], consumers: ['app-hud', 'map-settings'] },
    showStatsPPS: { owner: 'stats', consumers: ['app-hud', 'app-menu-build'] },
    showStatsFrameTime: { owner: 'stats', consumers: ['app-hud', 'app-menu-build'] },
    showStatsServerHz: { owner: 'expanding land', consumers: ['app-hud', 'app-menu-build'] },
    blockPopups: { owner: 'extras', consumers: ['app-visual-controls', 'app-menu', 'app-ui-bindings'] },
    gameOverStats: { owner: 'death recap (modules/deathrecap)', consumers: ['app-respawn', 'app-menu', 'app-menu-visibility', 'core-init', 'proto-arena', 'deathrecap'] },
    coachToast: { owner: 'coach (modules/analytics)', consumers: ['analytics'] },
    /* the one Streamer Mode's state (#195, owner decision 2026-12-12): LM.ui.streamer saves and shows it */
    streamMode: { owner: 'Streamer Mode (modules/ui/mini-scripts)', consumers: ['mini-scripts', 'app-menu', 'app-menu-build', 'snez-relay', 'utils/dyinglight'] },
    hideSkinUrl: { owner: 'stream mode', consumers: ['app-menu', 'app-ui-bindings', 'app-menu-panels', 'snez-relay'] },
    showQuickMenu: { owner: 'menu', consumers: ['app-menu', 'app-menu-panels'] },
    showQuickBots: { owner: 'menu', consumers: ['app-menu', 'app-menu-panels', 'gui-context-chat'] },
    showSkinsPanel: { owner: 'menu', consumers: ['app-menu', 'app-ui-bindings', 'app-play-controls'] },
    hideUserForms: { owner: 'menu', consumers: ['app-menu'] },
    animation: { owner: 'graphics', range: [5, 200, 1], consumers: ['app-ui-bindings', 'cell-motion', 'mb-twins'] },
    macroFeeding: { owner: 'macros', range: [1, 160, 1], consumers: ['app-input-actions'] },
    macroSplitDelay: { owner: 'macros', range: [20, 120, 1], consumers: ['history-badges'] },
    macroPopSplitDelay: { owner: 'macros', range: [100, 400, 10], consumers: ['history-badges'] },
    /* no menu control: the size ratio that makes a cell edible (4/3) and its inverse */
    dominationRate: { owner: 'helpers', range: [1, 4, 0], consumers: ['player-metrics', 'runtime-globals'] },
    dominatedRate: { owner: 'helpers', range: [0.25, 1, 0], consumers: ['player-metrics', 'runtime-globals'] },
    profileNumber: { owner: 'profiles', range: [10, 54, 1], consumers: ['app-menu', 'app-profiles', 'mb-players'] },
    suckAnimation: { owner: 'graphics', consumers: ['app-menu-build', 'map-settings', 'cell-motion'] },
    virusSpikes: { owner: 'mass', consumers: ['render-2d-pixi-removed', 'render-pixi-cell-pack', 'render-pixi-cells', 'cell-model', 'render-2d-pixi-draw'] },
    virusGlow: { owner: 'cells', consumers: ['map-settings', 'render-2d-pixi-removed', 'render-pixi-cell-pack', 'render-pixi-cells', 'render-scene-gate', 'cell-model', 'render-2d-pixi-draw'] },
    borderGlow: { owner: 'map', consumers: ['render-2d-borders-food', 'render-pixi-land-pack', 'render-frame', 'map-settings'] },
    zoomSpeedValue2: { owner: 'camera', range: [-0.9, 0.9, 0.01], consumers: ['world-init'] },
    cameraSmoothness: { owner: 'camera', range: [0, 10, 0.1], consumers: ['render-frame'] },
    cameraOriginalFeel: { owner: 'camera', consumers: ['render-frame'] },
    videoSkinSoundLevel: { owner: 'skins', range: [0, 1, 0.01], from: ['volVideo'], consumers: ['app-menu-build', 'map-settings', 'video-skins'] },
    leaderboardlimit: { owner: 'leaderboard', range: [10, 30, 5], consumers: ['leaderboard'] },
    teamboardlimit: { owner: 'leaderboard', range: [5, 40, 5], consumers: ['app-hud'] },
    messageSound: { owner: 'sounds', consumers: ['app-chat-upload', 'app-core', 'app-menu', 'app-audio', 'themeworkshop', 'LanguagePackHandler'] },
    commandSound: { owner: 'sounds', consumers: ['app-chat-upload', 'app-core', 'app-menu', 'app-audio', 'themeworkshop', 'LanguagePackHandler'] },
    virusSoundurl: { owner: 'sounds', consumers: ['app-core', 'app-menu', 'app-menu-build', 'app-audio', 'render-pixi-cell-pack', 'cell-labels', 'agar-world-updates', 'themeworkshop', 'LanguagePackHandler'] },
    notificationCentre: { owner: 'notifications (modules/notifications)', consumers: ['notifications'] },
    x16Sound: { owner: 'sounds', consumers: ['app-menu', 'app-audio', 'mb-camera-hud'] },
    non16Sound: { owner: 'sounds', consumers: ['app-menu', 'app-audio', 'mb-camera-hud'] },
    volMaster: { owner: 'sounds', range: [0, 1, 0.01], consumers: ['musicfx', 'notifications', 'utils/dyinglight', 'video-skins'] },
    volChat: { owner: 'sounds', range: [0, 1, 0.01], consumers: ['app-menu-build', 'app-audio', 'notifications'] },
    volCommands: { owner: 'sounds', range: [0, 1, 0.01], consumers: ['app-menu-build', 'app-audio', 'notifications'] },
    volGameplay: { owner: 'sounds', range: [0, 1, 0.01], consumers: ['app-audio', 'notifications', 'utils/dyinglight'] },
    volNotifications: { owner: 'sounds', range: [0, 1, 0.01], consumers: ['app-audio', 'notifications'] },
    audioDucking: { owner: 'sounds', consumers: ['notifications'] },
    audioProfile: { owner: 'sounds', choices: ['classic', 'spatial', 'immersive'], menu: { classic: 'settings.audioProfileClassic', spatial: 'settings.audioProfileSpatial', immersive: 'settings.audioProfileImmersive' }, consumers: ['app-audio'] },
    audioPack: { owner: 'sounds', choices: ['classic', 'competitive', 'minimal', 'retro', 'dyinglight'], menu: { classic: 'settings.audioPackClassic', competitive: 'settings.audioPackCompetitive', minimal: 'settings.audioPackMinimal', retro: 'settings.audioPackRetro', dyinglight: 'settings.audioPackDyinglight' }, consumers: ['app-audio'] },
    audioListener: { owner: 'sounds', choices: ['camera', 'unit'], menu: { camera: 'settings.audioListenerCamera', unit: 'settings.audioListenerUnit' }, consumers: ['app-audio'] },
    audioMono: { owner: 'sounds', consumers: ['app-audio'] },
    splitMergeSound: { owner: 'sounds', consumers: ['agar-world-updates', 'player-metrics'] },
    eatKillSound: { owner: 'sounds', consumers: ['agar-world-updates'] },
    gameOverSound: { owner: 'sounds', consumers: ['app-audio'] },
    questCompletionSound: { owner: 'sounds', consumers: ['app-audio'] },
    massMilestoneSound: { owner: 'sounds', consumers: ['player-metrics'] },
    teammatePingSound: { owner: 'sounds', consumers: ['app-chat-upload', 'app-ppv7'] },
    directionalTeamAlerts: { owner: 'sounds', consumers: ['app-audio'] },
    mobileVibration: { owner: 'sounds', consumers: ['LMmobile'] },
    playerSwapSound: { owner: 'sounds', consumers: ['app-audio'] },
    leftClick: { owner: 'hotkeys (mouse buttons)', from: ['mouseSplit'], consumers: ['hotkeys-setup'] },
    rightClick: { owner: 'hotkeys (mouse buttons)', from: ['mouseFeed'], consumers: ['hotkeys-setup'] },
    middleClick: { owner: 'hotkeys (mouse buttons)', from: ['mouseWheelClick'], consumers: ['hotkeys-setup'] },
    mouse4Click: { owner: 'hotkeys (mouse buttons)', from: ['mouseCommand4'], consumers: ['hotkeys-setup'] },
    mouse5Click: { owner: 'hotkeys (mouse buttons)', from: ['mouseCommand5'], consumers: ['hotkeys-setup'] },
    a11yTextScale: { owner: 'accessibility (modules/accessibility)', range: [1, 1.6, 0.05], consumers: ['accessibility'] },
    a11yHudTextScale: { owner: 'accessibility (modules/accessibility)', range: [1, 1.6, 0.05], consumers: ['app-theme-controls', 'accessibility'] },
    hexColorFields: { owner: 'accessibility (the in-game colour pickers: app-theme-controls)', consumers: ['app-theme-controls', 'app-menu'] },
    dyingLight: { owner: 'dying light (modules/dyinglight)', from: ['dyinglight1load'], consumers: ['modules/dyinglight/dyinglight', 'utils/dyinglight'] },
    dyingLightIntensity: { owner: 'dying light (modules/dyinglight)', choices: ['competitive', 'immersive', 'nightmare'], consumers: ['modules/dyinglight/dyinglight', 'utils/dyinglight'] },
    dyingLightVolume: { owner: 'dying light (modules/dyinglight)', range: [0, 1, 0.05], consumers: ['modules/dyinglight/dyinglight', 'utils/dyinglight'] },
    dyingLightCycle: { owner: 'dying light (modules/dyinglight)', consumers: ['replay-recorder', 'modules/dyinglight/dyinglight', 'utils/dyinglight'] },
    dyingLightScares: { owner: 'dying light (modules/dyinglight)', consumers: ['modules/dyinglight/dyinglight', 'utils/dyinglight'] },
    /* the field list is checked by obs-stats.js itself (known fields only, each once) */
    obsStatsFields: { owner: 'OBS statistics output (modules/obs-stats)', consumers: ['obs-stats'] },
    obsStatsLayout: { owner: 'OBS statistics output (modules/obs-stats)', choices: ['row', 'stack', 'minimal'], consumers: ['obs-stats'] },
    obsStatsBg: { owner: 'OBS statistics output (modules/obs-stats)', choices: ['green', 'magenta', 'black', 'theme'], consumers: ['obs-stats'] },
    obsStatsFontSize: { owner: 'OBS statistics output (modules/obs-stats)', range: [12, 96, 1], consumers: ['obs-stats'] },
    obsStatsOther: { owner: 'OBS statistics output (modules/obs-stats)', consumers: ['obs-stats'] },
    musicFx: { owner: 'Music FX (modules/musicfx)', consumers: ['musicfx'] },
    musicFxStyle: { owner: 'Music FX (modules/musicfx)', choices: ['spectrum', 'pulse', 'particles'], menu: { spectrum: 'settings.musicFxStyleSpectrum', pulse: 'settings.musicFxStylePulse', particles: 'settings.musicFxStyleParticles' }, consumers: ['app-menu-build', 'musicfx'] },
    musicFxColor: { owner: 'Music FX (modules/musicfx)', choices: ['pink', 'cyan', 'gold', 'green', 'orange', 'purple', 'white', 'team'], menu: { pink: 'settings.musicFxColorPink', cyan: 'settings.musicFxColorCyan', gold: 'settings.musicFxColorGold', green: 'settings.musicFxColorGreen', orange: 'settings.musicFxColorOrange', purple: 'settings.musicFxColorPurple', white: 'settings.musicFxColorWhite', team: 'settings.musicFxColorTeam' }, consumers: ['app-menu-build', 'musicfx'] },
    musicFxIntensity: { owner: 'Music FX (modules/musicfx)', range: [0.2, 1, 0.05], consumers: ['musicfx'] },
    musicFxVolume: { owner: 'Music FX (modules/musicfx)', range: [0, 1, 0.05], consumers: ['musicfx'] },
    musicFxMuted: { owner: 'Music FX (modules/musicfx)', consumers: ['musicfx'] },
    musicFxShowOthers: { owner: 'Music FX (modules/musicfx)', consumers: ['musicfx'] },
    FacebookIDs: { owner: 'social (Facebook friends)', consumers: ['app-core', 'app-targeting', 'ws-actions', 'smalltools'] }
});
/* the number of decimals of a step or bound (0.05 -> 2), to drop float noise after snapping */
/** @param {number} x @returns {number} */
function lmSchemaDecimals(x: number): number {
    var s = String(x), e = s.indexOf('e-');
    if (e >= 0) return parseInt(s.slice(e + 2), 10) || 0;
    var d = s.indexOf('.');
    return d < 0 ? 0 : s.length - d - 1;
}
/* A number put on its range and step the way an <input type=range> shows it: clamped,
 * then the nearest step counted from min (never above the last step inside max). */
/** @param {readonly [number, number, number]} r [min, max, step] @param {number} n @returns {number} */
function lmSchemaFit(r: readonly [number, number, number], n: number): number {
    var min = r[0], max = r[1], step = r[2];
    if (n < min) n = min;
    if (n > max) n = max;
    if (!(step > 0)) return n;
    var dec = Math.max(lmSchemaDecimals(step), lmSchemaDecimals(min));
    var last = Math.floor((max - min) / step + 1e-9);
    var q = Math.min(last, Math.max(0, Math.round((n - min) / step)));
    return Number((min + q * step).toFixed(dec));
}
/** @param {unknown} value @returns {boolean | undefined} */
function lmSchemaBoolean(value: unknown): boolean | undefined {
    if (typeof value === 'boolean') return value;
    if (value === 'true') return true;
    if (value === 'false') return false;
    return undefined;
}
/** @param {unknown} value @returns {number | undefined} */
function lmSchemaNumber(value: unknown): number | undefined {
    var n = typeof value === 'number' ? value : (typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN);
    return Number.isFinite(n) ? n : undefined;
}
/* A stored/imported value for a gameplay setting, made to fit the setting, or undefined
 * when it cannot be used (the default stays). "true"/"false" and numeric strings from old
 * saves are converted; NaN/Infinity and values outside a list of choices are refused; a
 * number outside its range or between steps is brought onto it (LM_SETTINGS_SCHEMA). */
/**
 * @template {LmSettingKey} K
 * @overload
 * @param {K} key
 * @param {unknown} value
 * @returns {LmSettingsValues[K] | undefined}
 */
/**
 * @overload
 * @param {string} key
 * @param {unknown} value
 * @returns {boolean | number | string | undefined}
 */
/**
 * @param {string} key
 * @param {unknown} value
 * @returns {unknown}
 */
function lmSettingValue<K extends LmSettingKey>(key: K, value: unknown): LmSettingsValues[K] | undefined;
function lmSettingValue(key: string, value: unknown): unknown;
function lmSettingValue(key: string, value: unknown): unknown {
    var s: LmSetting | null = lmSetting(key);
    return s ? s.fit(value) : undefined;
}
/* #253 Workstream D: one gameplay setting as its definition (LM_SETTINGS_DEFAULTS and LM_SETTINGS_SCHEMA) and
 * its two values: saved() the player's value (what a save, the export and the dropdowns keep: lmSettingsUserView)
 * and effective() the value the game uses now (defaultmapsettings, where an owner's override may force another
 * for a while: lmSettingsOverride). fit() is the one validation (lmSettingValue is its wrapper); a write goes
 * through lmSettingWrite (setting-writer.js), effects and the save stay with their owners. One instance per
 * key, from lmSetting(key); the public globals (defaultmapsettings, LM_SETTINGS_SCHEMA, lmSettingValue) stay.
 * #267: typed by its key (K): fit / orDefault / effective / saved give that setting's value type
 * (LmSettingsValues[K]), not unknown; lmSetting('autoResp').effective() is a boolean. */
class LmSetting<K extends LmSettingKey = LmSettingKey> {
    readonly key: K;
    readonly rule: LmSettingRule | null;
    constructor(key: K) {
        this.key = key;
        this.rule = Object.prototype.hasOwnProperty.call(LM_SETTINGS_SCHEMA, key) ? LM_SETTINGS_SCHEMA[key] : null;
    }
    /* the shipped default */
    get def(): LmSettingsValues[K] { return LM_SETTINGS_DEFAULTS[this.key]; }
    /* [min, max, step] of a number setting with a range, else null */
    get range(): readonly [number, number, number] | null { return this.rule && Array.isArray(this.rule.range) ? this.rule.range : null; }
    /* the Settings dropdown: [value as text, text key of its name] in menu order, else null */
    menuEntries(): [string, string][] | null {
        var m = this.rule && this.rule.menu;
        return m ? Object.keys(m).map(function (v): [string, string] { return [v, m![v]!]; }) : null;
    }
    /* A stored/imported value made to fit the setting, or undefined when it cannot be used (the default
     * stays). "true"/"false" and numeric strings from old saves are converted; NaN/Infinity and values
     * outside a list of choices are refused; a number outside its range or between steps is brought onto it. */
    fit(value: unknown): LmSettingsValues[K] | undefined {
        return this.fitAny(value) as LmSettingsValues[K] | undefined; /* fitAny returns a value of the default's type: K's */
    }
    /* fit's checks by the type of the default (boolean, number, string, else the same type) */
    private fitAny(value: unknown): unknown {
        var def: unknown = this.def, rule = this.rule;
        if (typeof def === 'boolean') return lmSchemaBoolean(value);
        if (typeof def === 'number') {
            var n = lmSchemaNumber(value);
            if (n === undefined) return undefined;
            if (rule && rule.choices) return rule.choices.indexOf(n) >= 0 ? n : undefined;
            return rule && rule.range ? lmSchemaFit(rule.range, n) : n;
        }
        if (typeof def === 'string') {
            if (typeof value !== 'string') return undefined;
            if (rule && rule.choices) return rule.choices.indexOf(value) >= 0 ? value : undefined;
            /* an old sound address (moved or deleted file, theme-presets.js lmAssetAddress, which loads
             * first): where it is served now */
            return typeof lmAssetAddress === 'function' ? lmAssetAddress(value) : value;
        }
        return typeof value === typeof def ? value : undefined;
    }
    /* #253 RECHECK-253-03: value as the setting keeps it when the setting takes it unchanged, else undefined: a
     * numeric string of a number setting counts as its number ("2" is 2), while a blank, malformed, off-range or
     * off-step value is refused instead of being brought onto the range (a script's dropdown choice) */
    exact(value: unknown): unknown {
        var f = this.fit(value);
        if (f === undefined) return undefined;
        return f === (typeof this.def === 'number' ? lmSchemaNumber(value) : value) ? f : undefined;
    }
    /* value made to fit the setting, else the default: what a reader that needs a usable value takes (a
     * value a script wrote unchecked, a missing one) */
    orDefault(value: unknown): LmSettingsValues[K] {
        var f = this.fit(value);
        return f !== undefined ? f : this.def;
    }
    /* the value the game uses now (an override's forced value while one holds the key) */
    effective(): LmSettingsValues[K] { return defaultmapsettings[this.key]; }
    /* the player's value: the one a save keeps (the live one while no override holds the key) */
    saved(): LmSettingsValues[K] { return lmSettingsUserView()[this.key]; }
}
var _lmSettingDefs: Record<string, LmSetting> = Object.create(null) as Record<string, LmSetting>;
/* the definition of gameplay setting key (typed by it), or null for a key that is no setting */
function lmSetting<K extends LmSettingKey>(key: K): LmSetting<K>;
function lmSetting(key: string): LmSetting | null;
function lmSetting(key: string): LmSetting | null {
    if (!Object.prototype.hasOwnProperty.call(LM_SETTINGS_DEFAULTS, key)) return null;
    return _lmSettingDefs[key] || (_lmSettingDefs[key] = new LmSetting(key as LmSettingKey));
}
/* #203: the Tools tab button Show / Hide Shortcuts (localStorage SHOSHOBtn: "true" shown, "false" hidden; never
 * pressed: hidden) became Settings > HUD "Show Shortcuts", on by default. A stored set from before it (no
 * showShortcuts) with a stored button value gets the row shown once (owner decision 2026-12-12): the old
 * loader's double click at every language pack load left "false" for players who never chose it, so a stored
 * "false" is no choice. The setting is saved then, so a later switch-off in Settings > HUD stays. The old key
 * stays (it follows the setting: app-visibility.js setShortcutsRow), as Theme > HUD Rounded corners took MAINBTBtn.
 * s: the stored or imported gameplay settings; legacy: SHOSHOBtn's value. True when s changed. */
/** @param {LmStoredSettings | null | undefined} s @param {unknown} legacy @returns {boolean} */
function lmFoldShortcutsRow(s: LmStoredSettings | null | undefined, legacy: unknown): boolean {
    if (!s || typeof s !== 'object' || Object.prototype.hasOwnProperty.call(s, 'showShortcuts') || (legacy !== 'true' && legacy !== 'false')) return false;
    s['showShortcuts'] = true;
    return true;
}
/* Existing legacy readers accept non-null objects (including arrays in some unselected
 * import sections). Root storage/import validation and selected-section validation decide
 * separately whether arrays are allowed. This view grants no trusted value types. */
function lmStoredObjectView(value: unknown): value is LmStoredSettings {
    return !!value && typeof value === 'object';
}
/* "Video skins volume" (volVideo, Settings > Sounds) was a second slider for the video skin
 * volume, multiplied with "Video skin sound level" (Settings > Skins). One slider stays: a stored
 * or imported volVideo is folded into the level once, so the video skins keep their loudness.
 * Returns true when the object had volVideo (it is removed). */
/** @param {LmStoredSettings | null | undefined} s @returns {boolean} */
function lmFoldVideoVolume(s: LmStoredSettings | null | undefined): boolean {
    if (!s || typeof s !== 'object' || !Object.prototype.hasOwnProperty.call(s, 'volVideo')) return false;
    var raw = s['volVideo'];
    var f = typeof raw === 'number' ? raw : (typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN);
    delete s['volVideo'];
    if (!Number.isFinite(f) || f >= 1) return true;
    var lv = lmSettingValue('videoSkinSoundLevel', s['videoSkinSoundLevel']);
    if (lv === undefined) lv = LM_SETTINGS_DEFAULTS.videoSkinSoundLevel;
    /* the schema gives videoSkinSoundLevel a range */
    s['videoSkinSoundLevel'] = lmSchemaFit(/** @type {readonly [number, number, number]} */ ((LM_SETTINGS_SCHEMA.videoSkinSoundLevel.range) as readonly [number, number, number]), lv * Math.max(0, f));
    return true;
}
/* the names of settings for a message (their Settings label, else the key), HTML-escaped: & < > as before (_lmG1e, " ' ` kept) */
/** @param {string[]} keys @returns {string} */
function lmSettingNames(keys: string[]): string {
    return keys.map(function (k) {
        var t = typeof textLanguage !== 'undefined' && textLanguage[k];
        return _lmG1e(String(typeof t === 'string' && t ? t : k).replace(/<[^>]*>/g, '').trim()).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#96;/g, '`');
    }).join(', ');
}
/* Settings that became one choice: "Short mass" and "Mass format" are massFormat (1 exact, 2 12.3k,
 * 3 auto; the 0 of older versions meant "as Short mass"). The old key stays as a copy that follows
 * the choice (scripts and older versions read it). A stored, imported or profile set from before
 * gets its choice from the old key once, before the values are checked; then the copy is
 * written from the choice. The same for the renderer (lmFoldRenderBackend, render-backend-pref.js).
 * The same for the cell physics (lmFoldCellPhysics). Also folds the old video volume and the virus pop / eat sounds, and takes the one-time High DPI
 * step (lmFoldHiDpiOn; undo: the preset Undo copy that belongs to s) and the one-time Accessory physics step
 * (lmFoldAccessoryOn).
 * Returns true when s changed. */
/** @param {LmStoredSettings | null | undefined} s @param {unknown} [undo] @returns {boolean} */
function lmFoldLegacySettings(s: LmStoredSettings | null | undefined, undo?: unknown): boolean {
    if (!s || typeof s !== 'object') return false;
    /** @param {string} k */
    var has = function (k: string) { return Object.prototype.hasOwnProperty.call(s, k); };
    var was = JSON.stringify([s['massFormat'], s['shortMass']]);
    var changed = lmFoldVideoVolume(s);
    // Retired transport: discard old settings on load/import.
    if (has('relayDeltaV7')) {
        delete s['relayDeltaV7'];
        changed = true;
    }
    /* Live camera skins are always shown (owner 2026-12-16): the old opt-in "Show teammates' live camera skins"
     * (cameraSkinsReceive) is dropped quietly from a stored, imported or profile set */
    if (has('cameraSkinsReceive')) {
        delete s['cameraSkinsReceive'];
        changed = true;
    }
    /* AgarTool team is always on (on agar.io, with or without a clan tag, modules/agartool.js): the old switch
     * "AgarTool team" (agarToolTeam) is dropped quietly from a stored, imported or profile set */
    if (has('agarToolTeam')) {
        delete s['agarToolTeam'];
        changed = true;
    }
    /* Agarbot.ovh team is always on too (on agar.io, modules/ovh.js): its old switch "Agarbot.ovh team"
     * (ovhTeam) is dropped quietly the same way */
    if (has('ovhTeam')) {
        delete s['ovhTeam'];
        changed = true;
    }
    if (lmFoldHiDpiOn(s, undo)) changed = true;
    if (lmFoldAccessoryOn(s)) changed = true;
    /* the bubble tracker is the bubble look of Cursor tracking now; older versions drew it on its
     * own: such a set gets Cursor tracking on, so the same bubble is drawn (and nothing else) */
    if (has('bubbleCursorTracker') && lmSettingValue('bubbleCursorTracker', s['bubbleCursorTracker']) === true
        && (!has('cursorTracking') || lmSettingValue('cursorTracking', s['cursorTracking']) !== true)) {
        s['cursorTracking'] = true;
        changed = true;
    }
    if (lmFoldClickFollow(s)) changed = true;
    if (lmFoldMbInactive(s)) changed = true;
    /* "Optimized mass (+/-2%) OR Merge timer" is now only the merge timer (mergeTimer): a saved
     * optimizedMass off was the timer on */
    if (has('optimizedMass')) {
        if (!has('mergeTimer')) s['mergeTimer'] = s['optimizedMass'] === false || s['optimizedMass'] === 'false';
        delete s['optimizedMass'];
        changed = true;
    }
    /* the seconds merge timer and the merge progress rings are one or the other: an older set
     * with both on (they ran together before) keeps the timer, which is what is drawn */
    if (has('mergeTimer') && lmSettingValue('mergeTimer', s['mergeTimer']) === true
        && (!has('mergeRings') || lmSettingValue('mergeRings', s['mergeRings']) !== false)) {
        s['mergeRings'] = false;
        changed = true;
    }
    /* the virus pop / eat sounds are part of the virus sound: either one on turns it on, once
     * (older saves kept "true" / "false" strings) */
    if (has('virusPopSound') || has('virusEatSound')) {
        if (s['virusPopSound'] === true || s['virusPopSound'] === 'true' || s['virusEatSound'] === true || s['virusEatSound'] === 'true') s['virusSound'] = true;
        delete s['virusPopSound'];
        delete s['virusEatSound'];
        changed = true;
    }
    if (lmFoldSettingsAliases(s)) changed = true;
    return changed || JSON.stringify([s['massFormat'], s['shortMass']]) !== was;
}
/* The alias-only fold is shared by the settings owner and versioned sync. It must not read or write storage. */
function lmFoldSettingsAliases(s: LmStoredSettings, quiet?: boolean): boolean {
    var has = function (k: string) { return Object.prototype.hasOwnProperty.call(s, k); };
    var was = JSON.stringify([s['massFormat'], s['shortMass']]), changed = false;
    if (has('massFormat') || has('shortMass')) {
        var mf = has('massFormat') ? (typeof s['massFormat'] === 'number' ? s['massFormat'] : (typeof s['massFormat'] === 'string' && s['massFormat'].trim() !== '' ? Number(s['massFormat']) : NaN)) : NaN;
        /* no mode or 0 ("as Short mass", also what an unusable value fell back to): the switch decides */
        if (!Number.isFinite(mf) || mf < 0.5) {
            var sm = has('shortMass') ? lmSettingValue('shortMass', s['shortMass']) : undefined;
            s['massFormat'] = (sm === undefined ? LM_SETTINGS_DEFAULTS.shortMass : sm) ? 2 : 1;
        }
        var mfOk = lmSettingValue('massFormat', s['massFormat']);
        if (mfOk !== undefined) s['shortMass'] = mfOk === 2;
    }
    if (has('virMassShots') || has('virMassType')) {
        if (!has('virMassType')) {
            var vs = lmSettingValue('virMassShots', s['virMassShots']);
            if (vs !== undefined) {
                s['virMassType'] = vs ? 2 : 1;
                changed = true;
            }
        }
        var vtOk = lmSettingValue('virMassType', s['virMassType']);
        if (vtOk !== undefined && s['virMassShots'] !== (vtOk === 2)) {
            s['virMassShots'] = vtOk === 2;
            changed = true;
        }
    }
    if (lmFoldRenderBackend(s, quiet)) changed = true;
    if (lmFoldCellPhysics(s)) changed = true;
    return changed || JSON.stringify([s['massFormat'], s['shortMass']]) !== was;
}
/* Cell physics (#126): "Jelly physics" (jellyPhisycs) became one choice of three, cellPhysicsMode
 * (classic, jelly, liquid). The choice a stored, imported, profile or Undo set s holds: a valid
 * cellPhysicsMode, else its old switch (true or "true" jelly, false or "false" classic), else
 * undefined (neither key, or neither usable). */
/** @param {LmStoredSettings} s @returns {LmSettingsValues['cellPhysicsMode'] | undefined} */
function lmCellPhysicsOf(s: LmStoredSettings): LmSettingsValues['cellPhysicsMode'] | undefined {
    var own = Object.prototype.hasOwnProperty;
    var m = own.call(s, 'cellPhysicsMode') ? lmSettingValue('cellPhysicsMode', s['cellPhysicsMode']) : undefined;
    if (m !== undefined || !own.call(s, 'jellyPhisycs')) return m;
    var j = lmSchemaBoolean(s['jellyPhisycs']);
    return j === undefined ? undefined : j ? 'jelly' : 'classic';
}
/* The cell physics part of lmFoldLegacySettings: a set with either key gets the choice (a valid
 * cellPhysicsMode wins over the old switch; neither usable: jelly, the default) and the old switch as
 * its copy (cellPhysicsMode === 'jelly'). A set without both keys (a partial import, an Undo copy of
 * other settings) is left as it is. Returns true when s changed. */
/** @param {LmStoredSettings} s @returns {boolean} */
function lmFoldCellPhysics(s: LmStoredSettings): boolean {
    var own = Object.prototype.hasOwnProperty;
    if (!own.call(s, 'cellPhysicsMode') && !own.call(s, 'jellyPhisycs')) return false;
    var m = lmCellPhysicsOf(s) || LM_SETTINGS_DEFAULTS.cellPhysicsMode, j = m === 'jelly';
    if (s['cellPhysicsMode'] === m && s['jellyPhisycs'] === j) return false;
    s['cellPhysicsMode'] = m;
    s['jellyPhisycs'] = j;
    return true;
}
/* The choice a write of the old switch jellyPhisycs gives (setSettings, lmSettingSet: a script, an older
 * import or Undo copy; now: the choice in effect): true selects Jelly, false Classic while Jelly is the
 * choice and else changes nothing (Classic and Liquid both have it false, so it never turns Liquid into
 * Classic). undefined: not a switch value (refused). */
/** @param {unknown} value @param {LmSettingsValues['cellPhysicsMode']} now @returns {LmSettingsValues['cellPhysicsMode'] | undefined} */
function lmCellPhysicsFromJelly(value: unknown, now: LmSettingsValues['cellPhysicsMode']): LmSettingsValues['cellPhysicsMode'] | undefined {
    var j = lmSchemaBoolean(value);
    if (j === undefined) return undefined;
    return j ? 'jelly' : now === 'jelly' ? 'classic' : now;
}
/* Rolling the settings history back (settings-io.js rollbackHistory) over an entry from before the
 * choice: it changed only the old switch, so the choice it restores is the one that switch gave (true
 * Jelly, false Classic), not the default or a later Liquid. diff: the entry's changes ([before, after]
 * per key); cur: the gameplay settings being rolled back; del: their keys going back to the default. */
/** @param {Record<string, unknown>} diff @param {Record<string, unknown>} cur @param {Record<string, boolean>} del */
function lmCellPhysicsRollback(diff: Record<string, unknown>, cur: Record<string, unknown>, del: Record<string, boolean>): void {
    var own = Object.prototype.hasOwnProperty, pair = own.call(diff, 'jellyPhisycs') ? diff['jellyPhisycs'] : undefined;
    if (!Array.isArray(pair) || own.call(diff, 'cellPhysicsMode')) return;
    var j = lmSchemaBoolean(pair[0]);
    if (j === undefined) return;
    cur['cellPhysicsMode'] = j ? 'jelly' : 'classic';
    delete del['cellPhysicsMode'];
}
/* The cell physics a frame runs (#126, render-frame.js _lmFrameJelly): the choice, Liquid for every
 * player who picks it (owner decision); the old switch decides Jelly or Classic otherwise, as it
 * always did for scripts and tests that set it directly. */
/** @param {LmSettingsValues} s @returns {'classic' | 'jelly' | 'liquid'} */
function lmCellPhysicsLive(s: LmSettingsValues): 'classic' | 'jelly' | 'liquid' {
    if (s.cellPhysicsMode === 'liquid') return 'liquid';
    return s.jellyPhisycs ? 'jelly' : 'classic';
}
/* The values of the Battery saver preset (Settings > Presets: application.lmPresets.battery, app-menu.js
 * takes them from here), read by lmFoldHiDpiOn on load and import as well. */
/** @type {Readonly<Record<string, boolean | number | string>>} */
var LM_PRESET_BATTERY: Readonly<Record<string, boolean | number | string>> = Object.freeze({ fpsLimit: 60, cellPhysicsMode: 'classic', videoSkins: false, gifSkins: false, animatedRainbowColor: false, rainbowMapBorders: false, borderGlow: false, virusGlow: false, suckAnimation: false, showGhostCells: false, hudBlur: 0, highDPI: false, showBgSectors: false });
/* High DPI (highDPI) was off by default and is on now; every save holds every setting, so an older
 * save has it off mostly because that was the default. Once per stored or imported set (one without
 * the mark _hiDpiOn; the step sets it, and every save writes it after, as defaultmapsettings has it
 * on, so a High DPI the player turns off later stays off), a saved off (false or "false") is turned
 * on, unless:
 *   - Performance mode was on in it: performanceMode on (an import), or the mark lmEndPerfMode set
 *     on load when its backup put High DPI back (or left it as the mode saved it);
 *   - a preset Undo copy (undo: the copy that belongs to s; omitted: the stored lmPresetUndo) holds
 *     highDPI: only the Battery saver preset sets it, so the off is the preset's, whatever it was before;
 *   - it has the Battery saver look: more than half of the preset's keys whose preset value differs
 *     from the shipped default (fpsLimit 60, jelly physics, video skins and suck animation off; High
 *     DPI itself not counted) are stored with the preset's value.
 * A set with High DPI on or without it is left as it is (without it, the default, on, applies).
 * Returns true when s changed (the mark is set whenever the step decides). */
/** @param {LmStoredSettings | null | undefined} s @param {unknown} [undo] @returns {boolean} */
function lmFoldHiDpiOn(s: LmStoredSettings | null | undefined, undo?: unknown): boolean {
    if (!s || typeof s !== 'object' || Object.prototype.hasOwnProperty.call(s, '_hiDpiOn') || !(s['highDPI'] === false || s['highDPI'] === 'false')) return false;
    s['_hiDpiOn'] = true;
    if (s['performanceMode'] === true || s['performanceMode'] === 'true') return true;
    if (undo === undefined) { try { undo = JSON.parse((window.lmStore || window.localStorage).getItem('lmPresetUndo') || 'null'); } catch (e) { undo = null; } }
    if (undo && typeof undo === 'object' && Object.prototype.hasOwnProperty.call(undo, 'highDPI')) return true;
    var n = 0, same = 0;
    for (var k in LM_PRESET_BATTERY) {
        var v = LM_PRESET_BATTERY[k];
        if (k === 'highDPI' || !Object.prototype.hasOwnProperty.call(LM_SETTINGS_DEFAULTS, k) || /** @type {Record<string, unknown>} */ ((LM_SETTINGS_DEFAULTS) as Record<string, unknown>)[k] === v) continue;
        n++;
        /* the cell physics as the set holds it: its choice, or the old Jelly physics switch of an older save */
        if (k === 'cellPhysicsMode' ? lmCellPhysicsOf(s) === v : Object.prototype.hasOwnProperty.call(s, k) && lmSettingValue(k, s[k]) === v) same++;
    }
    if (!(n > 0 && same * 2 > n)) s['highDPI'] = true;
    return true;
}
/* Accessory physics (accessoryPhysics, #208) was off by default and is on now (owner 2026-12-13); every save
 * holds every setting, so an older save has it off because that was the default. Once per stored or imported
 * set (one without the mark _accPhysOn; the step sets it, and every save writes it after, as defaultmapsettings
 * has it on, so an Accessory physics the player turns off later stays off), a saved off (false or "false") is
 * turned on. A set with it on or without it is left as it is (without it, the default, on, applies).
 * Returns true when s changed. */
/** @param {LmStoredSettings | null | undefined} s @returns {boolean} */
function lmFoldAccessoryOn(s: LmStoredSettings | null | undefined): boolean {
    if (!s || typeof s !== 'object' || Object.prototype.hasOwnProperty.call(s, '_accPhysOn') || !(s['accessoryPhysics'] === false || s['accessoryPhysics'] === 'false')) return false;
    s['_accPhysOn'] = true;
    s['accessoryPhysics'] = true;
    return true;
}
/* "Inactive unit keeps moving" (multiKeepMoving, on by default) and "Freeze inactive multibox unit"
 * (mbFreeze, off) are one choice now, mbInactive. An inactive player kept moving only with the
 * first on and the second off; any other combination (both on as well) held it where it was. A
 * stored, imported or profile set (or a preset's Undo copy) gets the choice it had, a missing old
 * key counting as its default, unless it already has a valid mbInactive; the old keys go.
 * Returns true when s had one of them. */
/** @param {LmStoredSettings | null | undefined} s @returns {boolean} */
function lmFoldMbInactive(s: LmStoredSettings | null | undefined): boolean {
    if (!s || typeof s !== 'object') return false;
    /** @param {string} k */
    var has = function (k: string) { return Object.prototype.hasOwnProperty.call(s, k); };
    if (!has('multiKeepMoving') && !has('mbFreeze')) return false;
    if (!has('mbInactive') || lmSettingValue('mbInactive', s['mbInactive']) === undefined) {
        var keep = !(s['multiKeepMoving'] === false || s['multiKeepMoving'] === 'false');
        var freeze = s['mbFreeze'] === true || s['mbFreeze'] === 'true';
        s['mbInactive'] = keep && !freeze ? 'move' : 'stay';
    }
    delete s['multiKeepMoving'];
    delete s['mbFreeze'];
    return true;
}
/* Whether a multibox player you do not control moves at all (Keep moving or Move to last target)
 * or holds where it is (Stay still); lmMbInactiveMode below says which. */
function lmMbInactiveMoves() {
    return lmMbInactiveMode() !== 'stay';
}
/* "Inactive players", the one rule for the inactive main player (LM.sendPosition) and the inactive
 * units (spect.js sendCursor); read on every send, so a change applies at once. 'move' (Keep moving,
 * the shipped choice, also for any other value): runs on by the offset of its last aim from its
 * centre; 'target' (Move to last target): goes to the map point of its last aim while you controlled
 * it and stays there; 'stay' (Stay still): holds on its centre.
 * @returns {'target' | 'move' | 'stay'} */
function lmMbInactiveMode() {
    var v = typeof defaultmapsettings !== 'undefined' && defaultmapsettings ? defaultmapsettings.mbInactive : undefined;
    return v === 'target' || v === 'stay' ? v : 'move';
}
/* The HUD editor (Theme > HUD > Edit HUD, LMexpress/modules/hudeditor.js) is the one place for HUD
 * positions: Settings > HUD "Game stats position" (statsPosition; before it the switches fpsAtTop
 * and statsAtCenter) and Theme > Chat "Chat Position" (chatPos, the corner of the popups) are gone.
 * A saved place other than the default goes once into the active HUD layout: it is left in
 * lmHudAdopt as { box: entry as the editor stores it } and hudeditor.js takes it. The old keys are
 * removed from the stored set s (theme: the theme settings). Returns true when s had one. */
var LM_HUD_ADOPT_KEY = 'lmHudAdopt';
/** @param {LmStoredSettings | null | undefined} s @param {boolean} [theme] @param {boolean} [strict] @param {{get: (key: string) => string | null, set: (key: string, value: string) => void}} [transaction] @returns {boolean} */
function lmHudAdoptOld(s: LmStoredSettings | null | undefined, theme?: boolean, strict?: boolean, transaction?: { get: (key: string) => string | null; set: (key: string, value: string) => void }): boolean {
    if (!s || typeof s !== 'object') return false;
    /** @param {string} k */
    var has = function (k: string) { return Object.prototype.hasOwnProperty.call(s, k); };
    var keys = theme ? ['chatPos'] : ['statsPosition', 'fpsAtTop', 'statsAtCenter'];
    if (!keys.some(has)) return false;
    var id = theme ? 'popups' : 'stats', e = null;
    if (theme) {
        /* the toastr corners (lib/toastr.min.css): 12 px from both edges; bottom left was the default */
        if (s['chatPos'] === 'topleft') e = { h: 'l', x: 12, v: 't', y: 12, s: 1 };
        else if (s['chatPos'] === 'topright') e = { h: 'r', x: 12, v: 't', y: 12, s: 1 };
        else if (s['chatPos'] === 'bottomright') e = { h: 'r', x: 12, v: 'b', y: 12, s: 1 };
    } else {
        var pos = s['statsPosition'];
        if (pos !== 'top' && pos !== 'bottom' && pos !== 'center') {
            /* older sets: the two switches (the centre won over the top) */
            var top = !(s['fpsAtTop'] === false || s['fpsAtTop'] === 'false');
            var cen = s['statsAtCenter'] === true || s['statsAtCenter'] === 'true';
            pos = cen ? 'center' : top ? 'top' : 'bottom';
        }
        /* 10 px from the left (or centred) and from the bottom (as the old #stats-hud and .hud-bottom styles did);
         * a touch-only phone (LMmobile.js, loaded as play.html decides) draws the line 4 px from the
         * left at 0.75 */
        var ph = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(any-hover: hover)').matches);
        var sx = ph ? 4 : 10, sc = ph ? 0.75 : 1;
        if (pos === 'bottom') e = { h: 'l', x: sx, v: 'b', y: 10, s: sc };
        else if (pos === 'center') e = { h: 'c', x: 0, v: 'b', y: 10, s: sc };
    }
    if (e) {
        try {
            var qText = transaction ? transaction.get(LM_HUD_ADOPT_KEY) : (window.lmStore || window.localStorage).getItem(LM_HUD_ADOPT_KEY);
            /* a refused read throws (strict: the caller pauses the save); damaged text is replaced, as
             * the editor drops it (hudeditor.js adoptPending): it paused the gameplay or theme save
             * of the session and refused an import of an older export */
            var q: { [id: string]: unknown } | null = null;
            try { q = JSON.parse(qText || '{}'); } catch (eP) { q = null; }
            if (!q || typeof q !== 'object' || Array.isArray(q)) q = {};
            q[id] = e;
            if (transaction) transaction.set(LM_HUD_ADOPT_KEY, JSON.stringify(q));
            else (window.lmStore || window.localStorage).setItem(LM_HUD_ADOPT_KEY, JSON.stringify(q));
        } catch (eQ) { if (strict || transaction) throw eQ; }
        if (!transaction && window.LMHudEditor && typeof window.LMHudEditor.adoptPending === 'function') { try { window.LMHudEditor.adoptPending(); } catch (eA) { } }
    }
    keys.forEach(function (k) { delete s[k]; });
    return true;
}
/* The spectate follows (a player cell, a leaderboard mass, the Expanding Land minimap) are always
 * on: the old "Click to follow" switch (clickSpectate) and the two before it (lbClickSpectate,
 * minimapClickSpectate) are dropped quietly from a stored, imported or profile set.
 * Returns true when the object had one of them. */
/** @param {LmStoredSettings | null | undefined} s @returns {boolean} */
function lmFoldClickFollow(s: LmStoredSettings | null | undefined): boolean {
    if (!s || typeof s !== 'object') return false;
    var had = false;
    ['clickSpectate', 'lbClickSpectate', 'minimapClickSpectate'].forEach(function (k) {
        if (Object.prototype.hasOwnProperty.call(s, k)) { delete s[k]; had = true; }
    });
    return had;
}
/* Performance mode, its automatic choice (Adaptive performance) and the Performance diagnostics
 * window are gone. A stored set saved with the mode on had the effects it turns off saved as off,
 * their earlier values kept in lmPerfBackup: they are put back once, as turning the mode off did.
 * The stored keys of the three (that copy, the window's place, the old network history) are
 * removed. s: the stored gameplay settings or null. Runs before lmFoldLegacySettings on load: a set
 * with the mode on gets the High DPI mark (_hiDpiOn), so the one-time High DPI step
 * (lmFoldHiDpiOn) keeps the High DPI put back from the copy, or left as the mode saved it.
 * Returns true when s changed. */
/** @param {LmStoredSettings | null | undefined} s @returns {boolean} */
function lmEndPerfMode(s: LmStoredSettings | null | undefined): boolean {
    /* bak: the parsed lmPerfBackup (JSON boundary, checked below) */
    var bak = /** @type {unknown} */ ((null) as unknown), changed = false;
    var rawBackup = window.localStorage.getItem('lmPerfBackup');
    try { bak = JSON.parse(rawBackup || 'null'); } catch (e) { bak = null; }
    if (s && typeof s === 'object' && !Array.isArray(s)) {
        /* older saves kept "true" / "false" strings */
        if ((s['performanceMode'] === true || s['performanceMode'] === 'true') && !Object.prototype.hasOwnProperty.call(s, '_hiDpiOn')) s['_hiDpiOn'] = true;
        if ((s['performanceMode'] === true || s['performanceMode'] === 'true') && bak && typeof bak === 'object' && !Array.isArray(bak)) {
            ['jellyPhisycs', 'videoSkins', 'highDPI', 'showBgSectors', 'animatedRainbowColor', 'borderGlow', 'suckAnimation', 'eatPulse', 'glAntialias'].forEach(function (k) {
                if (!Object.prototype.hasOwnProperty.call(bak, k)) return;
                var bv = (bak as Record<string, unknown>)[k] === 'true' ? true : (bak as Record<string, unknown>)[k] === 'false' ? false : (bak as Record<string, unknown>)[k];
                if (typeof bv === 'boolean') s[k] = bv;
            });
        }
        ['performanceMode', 'adaptivePerf'].forEach(function (k) {
            if (Object.prototype.hasOwnProperty.call(s, k)) { delete s[k]; changed = true; }
        });
    }
    // loadSettings owns cleanup, after the migrated primary record is saved.
    return changed;
}
/* Hotkey commands merged into others: "Go to zoom bookmark 1-3" are the zoom level hotkeys 1-3,
 * "Screenshot mode" is Show/hide HUD. An old command's key goes to the new one when that has no
 * key of its own, else it is free again; the key of a removed command (Hotkey conflicts; Save the
 * current zoom as zoom level 1-5; Skin collections, part of the
 * player profiles now; the Command Centre, deleted; next / previous profile and Undo profile, deleted
 * with the settings profiles; the instant replay; Switch server [public/private], whose private relay never had an address; Show/hide quest, whose box nothing filled; the old Multibox toggle back;
 * Open the Lab; the keys that only opened a window or a panel or switched a rarely changed setting
 * (their window, panel or switch stays); Reconnect to the previous server and the later Previous / Next server; the Settings profiles
 * window, deleted with the settings profiles; Show / hide performance diagnostics and the net graph
 * before it, deleted with the diagnostics window; Open the notification centre, whose bell
 * stays; the director, ping, enlarge minimap, screenshot, precision zoom, practice and
 * command 31-50 keys; In-game spectator, private minimap, the targeting keys, quit game,
 * hide teammates' names and transparent skins, whose buttons and switches stay) is free.
 * For the stored hotkeys (loadHotkeys). Returns true when map changed. */
/** @param {Record<string, unknown> | null | undefined} map the stored hotkeys (key -> command) @returns {boolean} */
function lmRenameOldHotkeys(map: Record<string, unknown> | null | undefined): boolean {
    if (!map || typeof map !== 'object' || Array.isArray(map)) return false;
    var gone = /^hk-(?:lmLab|analytics|performanceMode|perfDiag|netGraph|mergeRings|el(?:Leagues|Shop|Challenges|Potions|ClaimAll)|replay(?:Pause|Faster|Slower|Fwd|Back|Studio)|gamepadWindow|lmProfilesWindow|copyServerLink|chatSounds|lmPlugins|hudEditor|prevServer|server(?:Prev|Next)|notifCentre|bigMinimap|ping(?:Help|Danger|GoHere|Virus)|director|dir(?:Auto|Broadcast|WatchNext|WatchPrev|WatchAdd|MarkSave|Mark[1-5])|screenshot(?:Capture|Tool)|precisionZoom|practice|comm(?:3[1-9]|4[0-9]|50)|show(?:IngameSpectator|Targeting)|privateMiniMap|(?:set|cancel)Targeting|changeTarget|quitGame|hideTeammatesNames|transparentSkins)$/;
    /** @param {string} k */
    var own = function (k: string) { return Object.prototype.hasOwnProperty.call(map, k); };
    /** @param {string} cmd */
    var bound = function (cmd: string) {
        for (var x in map) if (own(x) && x !== 'spec-messageKey' && x !== 'spec-freeSpectate' && map[x] === cmd) return true;
        return false;
    };
    var changed = false;
    /* Clean non-string values and Object.prototype keys before scanning for command collisions. */
    for (var ck in map) {
        if (!own(ck)) continue;
        if (typeof map[ck] !== 'string' || Object.prototype.hasOwnProperty.call(Object.prototype, ck)) {
            delete map[ck];
            changed = true;
        }
    }
    for (var k in map) {
        if (!own(k) || k === 'spec-messageKey' || k === 'spec-freeSpectate') continue;
        var v = map[k], to = '', z;
        if (typeof v !== 'string') continue;
        if (v === 'hk-hotkeyConflicts' || v === 'hk-skinCollections' || v === 'hk-commandCentre' || v === 'hk-mbRings' || /^hk-zoomSave[1-5]$/.test(v) || /^hk-(lmProfile(Next|Prev|Undo)|instantReplay|switchServerMode|showQuest|multiboxback)$/.test(v) || gone.test(v)) { delete map[k]; changed = true; continue; }
        /* camera lock (removed) */
        if (v === 'hk-cameraLock') { delete map[k]; changed = true; continue; }
        /* removed: the custom macros */
        if (/^hk-customMacro[1-3]$/.test(v)) { delete map[k]; changed = true; continue; }
        /* the Theme workshop hotkey (removed: the window opens from its button in the Theme tab) */
        if (v === 'hk-lmThemeWorkshop') { delete map[k]; changed = true; continue; }
        if ((z = /^hk-zoomRecall([1-3])$/.exec(v))) to = 'hk-zoom' + z[1];
        else if (v === 'hk-screenshotMode') to = 'hk-showHUD';
        if (!to) continue;
        if (bound(to)) delete map[k]; else map[k] = to;
        changed = true;
    }
    return changed;
}
/* The Game Over card and match history name only a confirmed final eater or
 * the server's explicit death report. An earlier attacker is not a confirmed killer.
 * Following additionally requires a witnessed cell incarnation and finite death position. */
/** @param {number} [now] @returns {LmKillerShown | null} */
function lmKillerShown(now?: number): LmKillerShown | null {
    now = now || Date.now();
    var lm = window.legendmod, k = lm && lm._lmKiller;
    if (!(k && now >= (k.at || 0) && now - (k.at || 0) < 15000 &&
        (k.seq === undefined || k.seq === (lm._connectSeq || 0)) &&
        (k.life === undefined || k.life === (lm._lmLife || 0)))) k = null;
    /* Agar.io's exact final eat and Expanding Land's server report both have an
     * authoritative cell id; don't promote a recap/name match to a follow target. */
    if (k && (k.server || (k.finalEat && k.seq === (lm._connectSeq || 0) && k.life === (lm._lmLife || 0)))) {
        var watchable = !k.virus && !!k.cellRef && k.coordRev === (lm._lmCoordRev || 0) &&
            Number.isFinite(k.x) && Number.isFinite(k.y);
        return { nick: String(k.nick || ''), virus: !!k.virus, mass: Number(k.mass) || 0, cellId: watchable ? k.cellId : undefined };
    }
    return null;
}
/* S5: one place announces gameplay setting changes. Every path that changes one (switch,
 * slider, text box, select, hotkey toggle, preset, gamepad, import of a part) saves
 * through application.saveSettings(defaultmapsettings, 'ogarioSettings'); the save compares
 * the player's values with the last saved ones and sends one 'settingsChange' per changed key. A slider is announced
 * when its debounced save runs (it rests or is released), not on every step; an unchanged
 * value is not announced. */
/** @type {Record<string, unknown> | null} */
var _lmSettingsSeen: Record<string, unknown> | null = null, _lmSettingsBy = /** @type {Record<string, number>} */ (({}) as Record<string, number>), _lmSettingsRun = 0;
/* true while a change is in effect but the browser storage refused to keep it (the next save
 * writes every setting again) */
var _lmSettingsUnsaved = false;
function lmSettingsUserView(): LmSettingsValues {
    return typeof lmSettingsOverrideView === 'function' ? lmSettingsOverrideView() : defaultmapsettings; /* STATE-10: setting-writer.js */
}
/** @param {LmSettingsValues} view */
function lmSettingsCommit(view: LmSettingsValues) {
    var seen = _lmSettingsSeen, k, v;
    if (!seen) {
        seen = _lmSettingsSeen = {};
        /* k: a key of LM_SETTINGS_DEFAULTS, here and below */
        for (k in LM_SETTINGS_DEFAULTS) seen[k] = view[/** @type {LmSettingKey} */ ((k) as LmSettingKey)];
        return;
    }
    /* keys and values are taken before any listener runs: one that changes a setting saves
     * again, and that save announces its own change. _lmSettingsBy names the save that took a
     * key's value last, so this one skips a key a listener's save announced anew meanwhile
     * (its last event is then the value now, not this save's older one) */
    /* pairs: key, value */
    var changed = /** @type {(string | number | boolean)[] | null} */ ((null) as (string | number | boolean)[] | null), run = ++_lmSettingsRun;
    for (k in LM_SETTINGS_DEFAULTS) {
        v = view[/** @type {LmSettingKey} */ ((k) as LmSettingKey)];
        if (seen[k] !== v && (v === v || seen[k] === seen[k])) { seen[k] = v; _lmSettingsBy[k] = run; (changed || (changed = [])).push(k, v); }
    }
    if (!changed || !window.LMEvents || !window.LMEvents._has('settingsChange')) return;
    for (var i = 0; i < changed.length; i += 2) {
        v = changed[i + 1];
        /* the even places hold the keys */
        if (_lmSettingsBy[/** @type {string} */ ((changed[i]) as string)] !== run) continue;
        /* text is cut to 500 characters for plugins (LMEvents.md); Legend Mod's own listeners
         * read the whole value from the settings */
        if (typeof v === 'boolean' || typeof v === 'number' || typeof v === 'string') {
            window.LMEvents.emit('settingsChange', { key: /** @type {LmSettingKey} */ ((changed[i]) as LmSettingKey), value: typeof v === 'string' ? v.slice(0, 500) : v });
        }
    }
}
/* #212 two tabs of the site: the stores written as one whole object (ogarioSettings, ogarioThemeSettings,
 * ogarioHotkeys) were written whole by each tab, so the tab that saved last put its older copy over every
 * change of the other. Their save owners (saveSettings, saveThemeSettings, _lmCommitBindings) note the
 * stored text and this tab's rows (a value's JSON text; a command's keys for the hotkeys) when they read
 * or write the store (lmBagNote), read the store again on a save and write lmBagText: the whole object as
 * before while the store still holds the text the tab noted (one tab: the same bytes), else the stored copy
 * with only the rows this tab changed since then put over it, so the tab that changes a row last wins that
 * row. Synchronous: one more read of the key, nothing waits; a refused write notes nothing, so the next
 * save still writes this tab's changes. Review: a stored key this tab does not know stays (extra) unless
 * its load retired it (drop, lmBagLoad); an explicit replacement marks its rows as this tab's (touch,
 * lmBagTouch); a merged save's history counts from the stored copy (lmBagHistory). */
/** @type {Record<string, LmBagSeen>} the store as this tab last read or wrote it */
var _lmBagSeen: Record<string, LmBagSeen> = Object.create(null) as Record<string, LmBagSeen>;
/** the rows of a flat object: each key's JSON text (a value JSON leaves out has none) */
function lmBagRows(obj: object | null): Record<string, string> {
    var rows = Object.create(null) as Record<string, string>;
    if (!obj) return rows;
    /* any plain object: its own keys are read only */
    var o = obj as Readonly<Record<string, unknown>>, keys = Object.keys(o);
    for (var i = 0; i < keys.length; i++) {
        var j = JSON.stringify(o[keys[i]]);
        if (j !== undefined) rows[keys[i]] = j;
    }
    return rows;
}
/** raw: the store's text now (null: none); rows: this tab's rows; kept: the store holds rows of another tab
 * (a whole write would put this tab's over them); gone: rows a removal elsewhere took away (a Restore);
 * extra: the unknown keys the write put back (undefined: as before). What the load retired stays retired;
 * an explicit action's rows (lmBagTouch) were written. */
function lmBagNote(name: string, raw: string | null, rows: Record<string, string>, kept?: boolean, gone?: Record<string, true> | null, extra?: Record<string, unknown> | null) {
    var prev = _lmBagSeen[name];
    _lmBagSeen[name] = { raw: raw, rows: rows, kept: !!kept, gone: gone || null, extra: extra !== undefined ? extra : prev ? prev.extra : null, drop: prev ? prev.drop : null, touch: null };
}
/* #212 review (finding 1): the note of a load. raw: the exact text the load read (or its migration wrote), never a
 * second read: another tab's write in between would be taken for the one this tab's values came from (finding 3);
 * loaded: the stored object as the owner kept it after its own folds (null: none or not an object); its keys that
 * this tab's view lacks are a newer version's and are written back as they are (lmBagText), unless the owner retired
 * them: retired, its static list (LM_THEME_RETIRED), and the keys its folds took out of the stored object (gone from
 * loaded but in the text). */
function lmBagLoad(name: string, raw: string | null, rows: Record<string, string>, loaded: object | null, retired?: ReadonlyArray<string> | null) {
    var drop: Record<string, true> | null = null, extra: Record<string, unknown> | null = null, k: string, i: number;
    var mark = function (key: string) { (drop || (drop = Object.create(null) as Record<string, true>))[key] = true; };
    if (retired) for (i = 0; i < retired.length; i++) mark(retired[i]);
    var was: unknown = null;
    if (raw !== null) { try { was = JSON.parse(raw); } catch (e) { was = null; } }
    var have = loaded as Readonly<Record<string, unknown>> | null;
    if (was && typeof was === 'object' && !Array.isArray(was)) {
        for (k in was) if (Object.prototype.hasOwnProperty.call(was, k) && !(have && Object.prototype.hasOwnProperty.call(have, k)) && !Object.prototype.hasOwnProperty.call(rows, k)) mark(k);
    }
    if (have && typeof have === 'object' && !Array.isArray(have)) {
        for (k in have) {
            if (!Object.prototype.hasOwnProperty.call(have, k) || Object.prototype.hasOwnProperty.call(rows, k) || (drop && drop[k]) || JSON.stringify(have[k]) === undefined) continue;
            (extra || (extra = Object.create(null) as Record<string, unknown>))[k] = have[k];
        }
    }
    _lmBagSeen[name] = { raw: raw, rows: rows, kept: false, gone: null, extra: extra, drop: drop, touch: null };
}
/* #212 review (finding 4): an explicit action (a reset, a preset, an import, a Theme Workshop theme) replaced these
 * rows (none given: every row); the next save writes them as this tab has them even when they equal what it last read
 * (a merge would otherwise keep another tab's newer row the action meant to replace). Kept until a save is written. */
function lmBagTouch(name: string, keys?: ReadonlyArray<string> | null) {
    var seen = _lmBagSeen[name];
    if (!seen || seen.touch === true) return;
    if (!keys) { seen.touch = true; return; }
    var t = seen.touch || (seen.touch = Object.create(null) as Record<string, true>);
    for (var i = 0; i < keys.length; i++) t[keys[i]] = true;
}
/* #301: the gameplay register projection uses the same schema and alias rules as the
 * local owner. It neither touches live settings nor reads migration state from storage. */
function lmSyncV2GameplayPolicy(): LmSyncGameplayPolicy {
    var own = Object.prototype.hasOwnProperty;
    var rules = window.lmStoreRules;
    var groups: Readonly<Record<string, readonly [LmSettingKey, LmSettingKey]>> = {
        'settings.mergeDisplay': ['mergeTimer', 'mergeRings'],
        'settings.cursorDisplay': ['cursorTracking', 'bubbleCursorTracker']
    };
    var rowFor = function (k: string): string | null {
        var def = lmSetting(k);
        if (!def || !def.rule || k.charAt(0) === '_' || k === 'settingsAutoSync' || k === 'profileNumber' ||
            k === 'FacebookIDs' || k === 'messageSound' || k === 'commandSound' || k === 'virusSoundurl' ||
            (rules.isSecret(k) && k !== 'autoSkipBrewTokens')) return null;
        if (def.rule.alias) k = def.rule.alias;
        for (var group of Object.keys(groups)) if (groups[group]!.indexOf(k as LmSettingKey) >= 0) return group;
        return 'settings.' + k;
    };
    var readBag = function (raw: string | null | undefined): LmStoredSettings | null {
        if (raw === null || raw === undefined) return Object.create(null) as LmStoredSettings;
        if (!rules.usable('ogarioSettings', raw)) return null;
        return JSON.parse(raw) as LmStoredSettings;
    };
    var projectBag = function (raw: string | null | undefined): Record<string, string> | null {
        var bag = readBag(raw);
        if (!bag) return null;
        lmFoldSettingsAliases(bag, true);
        var out: Record<string, string> = Object.create(null);
        for (var k of Object.keys(bag).sort()) {
            var row = rowFor(k);
            if (!row || row !== 'settings.' + k || own.call(groups, row)) continue;
            var value = lmSettingValue(k, bag[k]);
            if (value !== undefined) out[row] = JSON.stringify(value);
        }
        for (var g of Object.keys(groups)) {
            var pair = groups[g]!;
            if (!own.call(bag, pair[0]) && !own.call(bag, pair[1])) continue;
            var a = lmSettingValue(pair[0], bag[pair[0]]);
            var b = lmSettingValue(pair[1], bag[pair[1]]);
            var first = a === undefined ? LM_SETTINGS_DEFAULTS[pair[0]] : a;
            var second = b === undefined ? LM_SETTINGS_DEFAULTS[pair[1]] : b;
            if (g === 'settings.mergeDisplay' && first === true) second = false;
            if (g === 'settings.cursorDisplay' && second === true) first = true;
            out[g] = JSON.stringify([first, second]);
        }
        return out;
    };
    var fit = function (row: string, value: string | null): boolean {
        if (row.indexOf('settings.') !== 0) return false;
        try {
            if (own.call(groups, row)) {
                if (value === null) return true;
                var pair: unknown = JSON.parse(value);
                if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'boolean' || typeof pair[1] !== 'boolean' ||
                    JSON.stringify(pair) !== value) return false;
                return row === 'settings.mergeDisplay' ? !(pair[0] && pair[1]) : !pair[1] || pair[0];
            }
            var key = row.slice(9);
            if (rowFor(key) !== row) return false;
            if (value === null) return true;
            var v = lmSettingValue(key, JSON.parse(value));
            return v !== undefined && JSON.stringify(v) === value;
        } catch (e) { return false; }
    };
    var defaults = projectBag(JSON.stringify(LM_SETTINGS_DEFAULTS))!;
    var materialize = function (raw: string | null, state: LmSyncState, changed: readonly string[]): string | null {
        var bag = readBag(raw);
        if (!bag) return null;
        for (var row of changed) {
            var r = state.rows[row];
            if (!r || !fit(row, r.value)) return null;
            var keys = groups[row] || [row.slice(9)];
            var values: unknown[] = r.value === null ? [] : own.call(groups, row) ?
                JSON.parse(r.value) as unknown[] : [JSON.parse(r.value)];
            for (var i = 0; i < keys.length; i++) {
                var k = keys[i]!;
                if (r.value === null) {
                    delete bag[k];
                    var aliases = LM_SETTING_COPIES[k];
                    if (aliases) for (var alias of Object.keys(aliases)) delete bag[alias];
                } else {
                    bag[k] = values[i];
                    lmSettingCopiesSync(bag as unknown as LmSettingsValues, [k]);
                    if (k === 'highDPI') bag['_hiDpiOn'] = true;
                    if (k === 'accessoryPhysics') bag['_accPhysOn'] = true;
                }
            }
        }
        return JSON.stringify(bag);
    };
    return { fit: fit, project: sections => projectBag(sections['ogarioSettings']),
        defaults: defaults, rowFor: rowFor, materialize: materialize };
}
/* #301 Stage 10b.3a: the two existing local sections admitted by the v2
 * document transaction. A file import may replace Undo (absence clears it
 * by the original export contract); absence of mobile preferences keeps them.
 * Other extras must wait for their own storage and live owners. */
function lmSyncV2PlanGameplayExtras(source: LmStoredSettings): { updates: Record<string, string | null>; refused: string[] } {
    var updates: Record<string, string | null> = Object.create(null), refused: string[] = [];
    var own = Object.prototype.hasOwnProperty;
    for (var entry of LM_EXPORT_KEYS) {
        var key = entry.key, present = own.call(source, key);
        if (key !== 'lmPresetUndo' && key !== 'lm-mobile-prefs') {
            if (present) refused.push(key);
            continue;
        }
        if (!present) {
            if (entry.clear) updates[key] = null;
            continue;
        }
        var value = source[key];
        /* The preset owner copies into ordinary objects. Never import keys
         * that can shadow object methods; malformed supplied data is not an
         * intentional omission. The owner still validates individual values. */
        if (!lmImportFits(entry, value) || Object.keys(value as object).some(k => own.call(Object.prototype,k) || k === 'prototype')) {
            refused.push(key);
            continue;
        }
        var raw = JSON.stringify(value);
        if (!window.lmStoreRules.usable(key, raw)) { refused.push(key); continue; }
        updates[key] = raw;
    }
    return { updates: updates, refused: refused };
}
/* Shared owners for the per-section v2 import quadruples (Plan / Import / Apply /
 * ImportWithLive). Sections differ in policy, live refresher and extras; these
 * helpers hold only the steps that were identical in every section. */
/* Project a validated partial bag through a section policy into explicit rows. */
function lmSyncV2PolicyRows(policy: LmSyncGameplayPolicy, name: string, clean: LmStoredSettings): Record<string, LmSyncRegister> | null {
    var projected = policy.project({ [name]: JSON.stringify(clean) });
    if (!projected) return null;
    var rows: Record<string, LmSyncRegister> = Object.create(null);
    for (var projectedRow of Object.keys(projected)) {
        var valueText = projected[projectedRow]!;
        if (!policy.fit(projectedRow, valueText)) return null;
        rows[projectedRow] = { stamp: null, value: valueText };
    }
    return rows;
}
/* Durable commit of a planned import: snapshot, plan against it, commit the
 * planned sections with their explicit revisions. */
function lmSyncV2CommitPlanned<P extends { explicit: string[] }>(plan: (snap: LmSyncStorageSnapshot) => P | null,
    sections: (p: P) => Record<string, string | null>): P | null {
    var store = window.lmStore;
    if (!store) return null;
    try {
        var snap = store.syncV2Snapshot();
        if (!snap) return null;
        var p = plan(snap);
        return p && lmSyncV2CommitLocal(snap, sections(p), p.explicit) ? p : null;
    } catch (e) { return null; }
}
/* After a live apply: rows the import did not select must be unchanged. */
function lmSyncV2OnlySelectedChanged(policy: LmSyncGameplayPolicy, rows: Record<string, string>,
    before: Record<string, string>, selected: ReadonlySet<string>): boolean {
    for (var k of Object.keys(rows)) {
        var keyRow = policy.rowFor(k);
        if ((!keyRow || !selected.has(keyRow)) && rows[k] !== before[k]) return false;
    }
    return true;
}
/* Adopt the committed bag as the live baseline: keys the bag lacks are gone. */
function lmSyncV2AdoptBag(name: string, text: string, bag: LmStoredSettings, rows: Record<string, string>) {
    var gone: Record<string, true> = Object.create(null);
    for (var k of Object.keys(rows)) if (!Object.prototype.hasOwnProperty.call(bag, k)) gone[k] = true;
    lmBagLoad(name, text, rows, bag);
    lmBagNote(name, text, rows, true, gone);
}
/* #301 Stage 10b: prepare an explicit partial gameplay import against the latest
 * durable bag. This owner is not installed in the import dispatcher yet: local
 * extras, preset Undo and live application must join the rollout before activation.
 * Invalid/unconverted keys are reported; they never become default choices. */
function lmSyncV2PlanGameplayImport(snap: LmSyncStorageSnapshot, values: Record<string, unknown>, source?: LmStoredSettings):
    { text: string; explicit: string[]; refused: string[]; localUpdates: Record<string, string | null>; refusedExtras: string[]; changedLocal: string[] } | null {
    if (!values || typeof values !== 'object' || Array.isArray(values)) return null;
    var name = 'ogarioSettings', policy = lmSyncV2GameplayPolicy(), own = Object.prototype.hasOwnProperty;
    var before = policy.project(snap.sections);
    if (!before) return null;
    var clean: LmStoredSettings = Object.create(null), refused: string[] = [];
    /* an older export's volVideo, multiKeepMoving and mbFreeze are the retired switches of
     * videoSkinSoundLevel and mbInactive: fold them like a load does, so the import keeps their meaning */
    var folded: Record<string, unknown> = Object.assign(Object.create(null), values);
    lmFoldVideoVolume(folded as LmStoredSettings);
    lmFoldMbInactive(folded as LmStoredSettings);
    values = folded;
    for (var k of Object.keys(values)) {
        var row = policy.rowFor(k), value = row ? lmSettingValue(k, values[k]) : undefined;
        if (!row || value === undefined) { refused.push(k); continue; }
        clean[k] = value;
    }
    if (source && lmStoredObjectView(source['legendSettings']) && !own.call(values, 'showShortcuts')) {
        lmFoldShortcutsRow(clean, (source['legendSettings'] as Record<string, unknown>)['SHOSHOBtn']);
    }
    /* Fold only validated supplied aliases, never an omitted value from the live tab.
     * Legacy migration flags, HUD placement and profile/extras have separate owners. */
    lmFoldSettingsAliases(clean, true);
    var rows = lmSyncV2PolicyRows(policy, name, clean);
    if (!rows) return null;
    /* A partial coupled-group import is a choice of its named member.
     * Complete the pair from durable state (or the shipped default if absent),
     * then apply the same implications as the existing live setting owners. */
    for (var group of ['settings.cursorDisplay', 'settings.mergeDisplay']) {
        if (!own.call(rows, group)) continue;
        var keys = group === 'settings.cursorDisplay' ? ['cursorTracking','bubbleCursorTracker'] : ['mergeTimer','mergeRings'];
        var current = JSON.parse(before[group] ?? policy.defaults![group]!) as [boolean, boolean];
        var first = own.call(clean, keys[0]!), second = own.call(clean, keys[1]!);
        var pair: [boolean, boolean] = [first ? clean[keys[0]!] as boolean : current[0],
            second ? clean[keys[1]!] as boolean : current[1]];
        if (group === 'settings.cursorDisplay') {
            if (first && !second && !pair[0]) pair[1] = false;
            else if (pair[1]) pair[0] = true;
        } else {
            if (second && !first && pair[1]) pair[0] = false;
            else if (pair[0]) pair[1] = false;
        }
        rows[group] = { stamp: null, value: JSON.stringify(pair) };
    }
    var explicit = Object.keys(rows).sort();
    if (!explicit.length) return null;
    var text = policy.materialize(snap.sections[name] ?? null, { v: 2, rows: rows }, explicit);
    if (text === null) return null;
    var extras = source === undefined ? { updates: {}, refused: [] as string[] } : lmSyncV2PlanGameplayExtras(source);
    var changedLocal: string[] = [];
    for (var lk of Object.keys(extras.updates)) {
        if ((snap.sections[lk] ?? null) !== extras.updates[lk]) changedLocal.push(lk);
    }
    return { text: text, explicit: explicit, refused: refused, localUpdates: extras.updates, refusedExtras: extras.refused, changedLocal: changedLocal };
}
/* Durable gameplay-row owner, exercised in isolation until the import lifecycle
 * can coordinate local sections and apply committed choices without a second save. */
function lmSyncV2ImportGameplay(values: Record<string, unknown>, source?: LmStoredSettings): ReturnType<typeof lmSyncV2PlanGameplayImport> {
    return lmSyncV2CommitPlanned(snap => lmSyncV2PlanGameplayImport(snap, values, source),
        plan => ({ ogarioSettings: plan.text, ...plan.localUpdates }));
}
/* #301 Stage 10b.2/10b.3b: apply only committed canonical gameplay choices and
 * refresh admitted local extras without a second ordinary save. Not installed
 * in the public importer until the remaining scopes and migrations are wired.
 * A failed live effect cannot roll back durable revision metadata. */
function lmSyncV2ApplyGameplayImport(app: LmApplication, plan: NonNullable<ReturnType<typeof lmSyncV2PlanGameplayImport>>,
    outcome?: { need: string[]; failed: string[] }): boolean {
    var store = window.lmStore, name = 'ogarioSettings';
    var wasBatch = app._lmBatchSave, wasImporting = app._lmImporting;
    var own = Object.prototype.hasOwnProperty;
    var push = (list: string[] | undefined, key: string) => { if (list && list.indexOf(key) === -1) list.push(key); };
    app._lmSettingsReadBlocked = true;
    try {
        var snap = store?.syncV2Snapshot();
        if (!snap || snap.sections[name] !== plan.text || !snap.metadata || !plan.explicit.length) return false;
        for (var lk of Object.keys(plan.localUpdates)) {
            if ((snap.sections[lk] ?? null) !== plan.localUpdates[lk]) return false;
        }
        var policy = lmSyncV2GameplayPolicy(), projection = policy.project(snap.sections);
        if (!projection) return false;
        var bag = JSON.parse(plan.text) as LmStoredSettings, selected = new Set(plan.explicit);
        var keys: string[] = [];
        for (var row of selected) {
            if (!own.call(projection, row) || !policy.fit(row, projection[row]!)) return false;
            if (row === 'settings.cursorDisplay') keys.push('cursorTracking','bubbleCursorTracker');
            else if (row === 'settings.mergeDisplay') keys.push('mergeTimer','mergeRings');
            else {
                var key = row.slice(9);
                if (policy.rowFor(key) !== row) return false;
                keys.push(key);
            }
        }
        if (keys.some(k => k === 'multiboxAmount' || k === 'multiBoxShadow' || k === 'errorReports')) return false;
        var before = lmBagRows(lmSettingsUserView()), aa = false;
        app._lmBatchSave = true;
        app._lmImporting = true;
        for (var k of keys) {
            var value = lmSettingValue(k, bag[k]);
            if (value === undefined) return false;
            /* A repeated saved choice must not disturb a temporary forced value. */
            if (JSON.stringify(value) !== lmBagRows(lmSettingsUserView())[k]) {
                app.setSettings(k, value);
                if (k === 'glAntialias') aa = true;
            }
        }
        var view = lmSettingsUserView(), rows = lmBagRows(view);
        var actual = policy.project({ [name]: JSON.stringify(view) });
        if (!actual || plan.explicit.some(k => actual![k] !== projection![k])) return false;
        if (!lmSyncV2OnlySelectedChanged(policy, rows, before, selected)) return false;
        /* The live tab may still hold unrelated older values. */
        lmSyncV2AdoptBag(name, plan.text, bag, rows);
        lmSettingsCommit(view);
        if (aa) {
            var aaSt = 'reload';
            try { if (typeof window.lmGlAAState === 'function') aaSt = window.lmGlAAState(); } catch (e) { }
            if (aaSt === 'reload') push(outcome?.need, 'glAntialias');
            else if (aaSt === 'refused') push(outcome?.failed, 'glAntialias');
        }
        if (own.call(plan.localUpdates, 'lmPresetUndo') && typeof app._lmPresetUndoSync === 'function') {
            try { app._lmPresetUndoSync(); } catch (e) { push(outcome?.need, 'lmPresetUndo'); }
        }
        if (plan.changedLocal.indexOf('lm-mobile-prefs') !== -1) {
            var mh = window._lmMobileHost;
            if (mh) {
                if (typeof mh.reloadPrefs === 'function') {
                    try { mh.reloadPrefs(); } catch (e) { push(outcome?.need, 'lm-mobile-prefs'); }
                } else {
                    push(outcome?.need, 'lm-mobile-prefs');
                }
            }
        }
        var after = store!.syncV2Snapshot();
        if (!after || after.metadata !== snap.metadata || after.sections[name] !== plan.text) return false;
        for (var lk of Object.keys(plan.localUpdates)) {
            if ((after.sections[lk] ?? null) !== plan.localUpdates[lk]) return false;
        }
        app._lmSettingsReadBlocked = false;
        _lmSettingsUnsaved = false;
        return true;
    } catch (e) { return false; }
    finally {
        app._lmBatchSave = wasBatch;
        if (wasImporting === undefined) delete app._lmImporting;
        else app._lmImporting = wasImporting;
    }
}
/* Flush pending gameplay edits first, then use the durable owner. The caller
 * must report refused fields, reload needs and a committed-but-not-applied result. */
function lmSyncV2ImportGameplayWithLive(app: LmApplication, values: Record<string, unknown>, source?: LmStoredSettings):
    { plan: NonNullable<ReturnType<typeof lmSyncV2PlanGameplayImport>>; applied: boolean; need: string[]; failed: string[] } | null {
    if (!values || typeof values !== 'object' || Array.isArray(values) ||
        app._lmSettingsReadBlocked || app._lmSettingsLoadPending || app._lmBatchSave) return null;
    try {
        if (app._lmSettingsSaveT != null || _lmSettingsUnsaved) {
            if (app.saveSettings(defaultmapsettings, 'ogarioSettings') === false || _lmSettingsUnsaved || app._lmSettingsSaveT != null) return null;
        }
        var clean: Record<string, unknown> = Object.create(null), deferred: string[] = [];
        for (var k of Object.keys(values)) {
            if (k === 'multiboxAmount' || k === 'multiBoxShadow' || k === 'errorReports') deferred.push(k);
            else clean[k] = values[k];
        }
        var plan = lmSyncV2ImportGameplay(clean, source);
        if (!plan) return null;
        plan.refused = plan.refused.concat(deferred);
        var outcome = { need: [] as string[], failed: [] as string[] };
        return { plan: plan, applied: lmSyncV2ApplyGameplayImport(app, plan, outcome), need: outcome.need, failed: outcome.failed };
    } catch (e) { return null; }
}
/* #301 Stage 10c: prepare an explicit partial theme import against the latest
 * durable bag. Derived fields, raw HUD mirrors, custom URLs and invalid choices
 * are reported and never overwrite omitted peer choices or future keys. */
function lmSyncV2PlanThemeImport(snap: LmSyncStorageSnapshot, values: Record<string, unknown>, source?: LmStoredSettings):
    { text: string; explicit: string[]; refused: string[]; glowClamped: boolean } | null {
    if (!values || typeof values !== 'object' || Array.isArray(values)) return null;
    var name = 'ogarioThemeSettings', policy = lmSyncV2ThemePolicy(), own = Object.prototype.hasOwnProperty;
    var before = policy.project(snap.sections);
    if (!before) return null;
    var glowClamped = own.call(values, 'borderGlowSize') && (lmSchemaNumber(values['borderGlowSize']) || 0) > 40;
    var clean: LmStoredSettings = Object.create(null), refused: string[] = [];
    for (var k of Object.keys(values)) {
        var row = policy.rowFor(k), value = row === 'theme.' + k ? lmThemeValue(k, values[k]) : undefined;
        if (!row || value === undefined) { refused.push(k); continue; }
        clean[k] = value;
    }
    if (source !== undefined) {
        if (!own.call(values, 'hudRoundedCorners')) {
            var mb = lmStoredObjectView(source['legendSettings']) ? (source['legendSettings'] as Record<string, unknown>)['MAINBTBtn'] : null;
            if (mb === 'true' || mb === 'false') clean['hudRoundedCorners'] = mb === 'true';
        }
        if (typeof lmThemeInherit === 'function') lmThemeInherit(values, clean);
    }
    var rows = lmSyncV2PolicyRows(policy, name, clean);
    if (!rows) return null;
    var explicit = Object.keys(rows).sort();
    if (!explicit.length) return null;
    var text = policy.materialize(snap.sections[name] ?? null, { v: 2, rows: rows }, explicit);
    return text === null ? null : { text: text, explicit: explicit, refused: refused, glowClamped: glowClamped };
}
function lmSyncV2ImportTheme(values: Record<string, unknown>, source?: LmStoredSettings): ReturnType<typeof lmSyncV2PlanThemeImport> {
    return lmSyncV2CommitPlanned(snap => lmSyncV2PlanThemeImport(snap, values, source),
        plan => ({ ogarioThemeSettings: plan.text }));
}
/* #301 Stage 10c: apply only committed canonical theme choices via lmThemeApply
 * without a redundant ordinary save. Failed live effects keep theme saves blocked. */
function lmSyncV2ApplyThemeImport(settings: LmSettingsTheme, plan: NonNullable<ReturnType<typeof lmSyncV2PlanThemeImport>>): boolean {
    var store = window.lmStore, name = 'ogarioThemeSettings';
    var own = Object.prototype.hasOwnProperty;
    settings._lmThemeReadBlocked = true;
    try {
        var snap = store?.syncV2Snapshot();
        if (!snap || snap.sections[name] !== plan.text || !snap.metadata || !plan.explicit.length) return false;
        var policy = lmSyncV2ThemePolicy(), projection = policy.project(snap.sections);
        if (!projection) return false;
        var bag = JSON.parse(plan.text) as LmStoredSettings, selected = new Set(plan.explicit);
        var keys: string[] = [];
        for (var row of selected) {
            if (!own.call(projection, row) || !policy.fit(row, projection[row]!)) return false;
            var key = row.slice(6);
            if (policy.rowFor(key) !== row) return false;
            keys.push(key);
        }
        var before = lmBagRows(defaultSettings);
        var changes: Record<string, unknown> = Object.create(null);
        for (var k of keys) {
            var value = lmThemeValue(k, bag[k]);
            if (value === undefined) return false;
            if (JSON.stringify(value) !== before[k]) {
                changes[k] = value;
                if (k === 'miniMapWidth' && own.call(bag, 'miniMapTop')) changes['miniMapTop'] = bag['miniMapTop'];
                if (k.slice(-4) === 'Font') {
                    if (own.call(bag, k + 'Family')) changes[k + 'Family'] = bag[k + 'Family'];
                    if (own.call(bag, k + 'Weight')) changes[k + 'Weight'] = bag[k + 'Weight'];
                }
            }
        }
        var changeKeys = Object.keys(changes);
        if (changeKeys.length) {
            var appliedKeys = settings.lmThemeApply(changes, 'as-is');
            if (appliedKeys.length !== changeKeys.length) return false;
        }
        var rows = lmBagRows(defaultSettings);
        var actual = policy.project({ [name]: JSON.stringify(defaultSettings) });
        if (!actual || plan.explicit.some(k => actual![k] !== projection![k])) return false;
        if (!lmSyncV2OnlySelectedChanged(policy, rows, before, selected)) return false;
        lmSyncV2AdoptBag(name, plan.text, bag, rows);
        var after = store!.syncV2Snapshot();
        if (!after || after.metadata !== snap.metadata || after.sections[name] !== plan.text) return false;
        settings._lmThemeReadBlocked = false;
        return true;
    } catch (e) { return false; }
}
function lmSyncV2ImportThemeWithLive(settings: LmSettingsTheme, values: Record<string, unknown>, source?: LmStoredSettings):
    { plan: NonNullable<ReturnType<typeof lmSyncV2PlanThemeImport>>; applied: boolean } | null {
    if (!values || typeof values !== 'object' || Array.isArray(values) ||
        settings._lmThemeReadBlocked || settings._lmThemeLoadPending ||
        (typeof settings._lmThemeSaveGate === 'function' && settings._lmThemeSaveGate() === false)) return null;
    try {
        if (typeof settings.lmFlushThemeSave === 'function') settings.lmFlushThemeSave();
        var plan = lmSyncV2ImportTheme(values, source);
        if (!plan) return null;
        return { plan: plan, applied: lmSyncV2ApplyThemeImport(settings, plan) };
    } catch (e) { return null; }
}
/* #301 Stage 11b: import non-replicated local theme resource URLs / teammate colour
 * into ogarioThemeSettings without stamping or perturbing synced theme.* registers. */
function lmSyncV2ImportThemeLocalKeys(settings: LmSettingsTheme, values: Record<string, unknown>):
    { applied: boolean; updated: string[]; refused: string[] } | null {
    var store = window.lmStore, name = 'ogarioThemeSettings';
    if (!store || !values || typeof values !== 'object' || Array.isArray(values) ||
        settings._lmThemeReadBlocked || settings._lmThemeLoadPending ||
        (typeof settings._lmThemeSaveGate === 'function' && settings._lmThemeSaveGate() === false)) return null;
    var own = Object.prototype.hasOwnProperty;
    var isLocalThemeKey = (k: string): boolean =>
        k === 'lbTeammateColor' || /^(?:menuBg|customBackground|customMapLogo|customCursor|commanderImage.*)$/.test(k);
    try {
        if (typeof settings.lmFlushThemeSave === 'function') settings.lmFlushThemeSave();
        var snap = store.syncV2Snapshot();
        if (!snap) return null;
        var bagRaw: unknown = snap.sections[name] == null ? {} : JSON.parse(snap.sections[name]!);
        if (!bagRaw || typeof bagRaw !== 'object' || Array.isArray(bagRaw)) return null;
        var nextBag: LmStoredSettings = Object.create(null);
        for (var ek of Object.keys(bagRaw as Record<string, unknown>)) {
            if (!own.call(Object.prototype, ek) && ek !== 'prototype') nextBag[ek] = (bagRaw as LmStoredSettings)[ek];
        }
        var updated: string[] = [], refused: string[] = [], changes: Record<string, unknown> = Object.create(null);
        for (var k of Object.keys(values)) {
            if (!isLocalThemeKey(k)) continue;
            if (own.call(Object.prototype, k) || k === 'prototype') { refused.push(k); continue; }
            var v = lmThemeValue(k, values[k]);
            if (v === undefined) { refused.push(k); continue; }
            nextBag[k] = v;
            updated.push(k);
            changes[k] = v;
        }
        if (!updated.length) return { applied: true, updated: updated, refused: refused };
        var nextText = JSON.stringify(nextBag);
        if (!window.lmStoreRules.usable(name, nextText)) return null;
        if (!lmSyncV2CommitLocal(snap, { [name]: nextText }, [])) return null;
        settings._lmThemeReadBlocked = true;
        try {
            var afterCommit = store.syncV2Snapshot();
            if (!afterCommit || afterCommit.sections[name] !== nextText) return { applied: false, updated: updated, refused: refused };
            var chKeys = Object.keys(changes);
            var appliedKeys = chKeys.length ? settings.lmThemeApply(changes, 'as-is') : [];
            if (appliedKeys.length !== chKeys.length) return { applied: false, updated: updated, refused: refused };
            var rows = lmBagRows(defaultSettings);
            var gone: Record<string, true> = Object.create(null);
            for (var rk of Object.keys(rows)) if (!own.call(nextBag, rk)) gone[rk] = true;
            lmBagLoad(name, nextText, rows, nextBag);
            lmBagNote(name, nextText, rows, true, gone);
            settings._lmThemeReadBlocked = false;
            return { applied: true, updated: updated, refused: refused };
        } catch (eApply) {
            return { applied: false, updated: updated, refused: refused };
        }
    } catch (e) { return null; }
}
/* #301: bindings and known inventory are one row. Binding insertion order is
 * significant (first chat and free-spectate key); inventory order is not. */
function lmSyncV2InputPolicy(): LmSyncStoragePolicy {
    var rules = window.lmStoreRules, binding = 'input.bindings';
    var command = (k: string) => /^comm(?:[0-9]|[1-4][0-9]|50)$/.test(k);
    var defaults: Record<string, string> = Object.create(null);
    if (typeof textLanguage !== 'undefined') for (var i = 0; i <= 50; i++) {
        var k = 'comm' + i, v = textLanguage[k];
        if (typeof v === 'string' && v !== 'undefined') defaults['commands.' + k] = JSON.stringify(v);
    }
    var pair = (map: string | null, known: string | null): string | null => {
        if (map === null && known === null) return null;
        if ((map !== null && !rules.usable('ogarioHotkeys', map)) ||
            (known !== null && !rules.usable('ogarioHotkeysKnown', known))) return null;
        return JSON.stringify([map === null ? null : JSON.parse(map),
            known === null ? null : Array.from(new Set(JSON.parse(known) as string[])).sort()]);
    };
    return { defaults: defaults, fit: (k, value) => {
        try {
            if (k === binding) {
                if (value === null) return true;
                var data: unknown = JSON.parse(value);
                if (!Array.isArray(data) || data.length !== 2) return false;
                return pair(data[0] === null ? null : JSON.stringify(data[0]),
                    data[1] === null ? null : JSON.stringify(data[1])) === value;
            }
            if (k.indexOf('commands.') !== 0 || !command(k.slice(9))) return false;
            if (value === null) return true;
            var v: unknown = JSON.parse(value);
            return typeof v === 'string' && v !== 'undefined' && JSON.stringify(v) === value;
        } catch (e) { return false; }
    }, project: sections => {
        var out: Record<string, string> = Object.create(null);
        var map = sections['ogarioHotkeys'] ?? null, known = sections['ogarioHotkeysKnown'] ?? null;
        var p = pair(map, known);
        if (p !== null) out[binding] = p;
        else if (map !== null || known !== null) return null;
        var raw = sections['ogarioCommands'];
        if (raw != null) {
            if (!rules.usable('ogarioCommands', raw)) return null;
            var bag = JSON.parse(raw) as Record<string, string>;
            for (var k of Object.keys(bag).sort()) if (command(k) && bag[k] !== 'undefined')
                out['commands.' + k] = JSON.stringify(bag[k]);
        }
        return out;
    } };
}
/* #301: reuse the existing hotkey owner merge and preserve the inventory of
 * commands unknown to an older tab. No separate write or intermediate flush. */
function lmSyncV2SaveBindings(view: Record<string, string>, rows: Record<string, string>, known: readonly string[],
    merge: (stored: Record<string, unknown> | null, seen: LmBagSeen, knownRaw: string | null) => LmBagWrite): LmSyncBindingsWrite | null {
    var store = window.lmStore;
    if (!store) return null;
    try {
        var snap = store.syncV2Snapshot();
        if (!snap) return null;
        var name = 'ogarioHotkeys', raw = snap.sections[name] ?? null, oldKnown = snap.sections['ogarioHotkeysKnown'] ?? null;
        var w = lmBagText(name, raw, view, rows, (stored, seen) => merge(stored, seen, oldKnown));
        var previous = oldKnown === null ? [] : JSON.parse(oldKnown) as string[];
        var inventory = JSON.stringify(Array.from(new Set(previous.concat(Array.from(known)))));
        var next = w.text ?? raw;
        var seen = _lmBagSeen[name], explicit = !!seen && Array.from(new Set(Object.keys(seen.rows).concat(Object.keys(rows))))
            .some(k => lmBagMine(seen, rows, k));
        if (!lmSyncV2CommitLocal(snap, { [name]: next, ogarioHotkeysKnown: inventory }, explicit ? ['input.bindings'] : [])) return null;
        return { write: w, values: [next, inventory], before: [raw, oldKnown] };
    } catch (e) { return null; }
}
/* #301 Stage 10d: versioned hotkey bindings import and live application owners.
 * Validates imported bindings, applies owner normalization on an isolated draft
 * before commit, updates ogarioHotkeys + ogarioHotkeysKnown together, and blocks
 * stale saves if UI refresh fails after commit. */
function lmSyncV2PlanBindingsImport(snap: LmSyncStorageSnapshot, values: Record<string, unknown>,
    importedKnown?: unknown, normalize?: (draft: Record<string, string>) => void,
    currentCommands?: Record<string, { defaultKey?: string }>):
    { text: string; knownText: string; explicit: string[]; refused: string[] } | null {
    if (!values || typeof values !== 'object' || Array.isArray(values)) return null;
    var own = Object.prototype.hasOwnProperty;
    var h: Record<string, string> = {}, refused: string[] = [];
    for (var k of Object.keys(values)) {
        var v = values[k];
        if (typeof v !== 'string' || own.call(Object.prototype, k) || k === 'prototype') {
            refused.push(k);
            continue;
        }
        h[k] = v;
    }
    lmRenameOldHotkeys(h);
    var cmds = currentCommands || (typeof window !== 'undefined' ? window.hotkeysCommand : undefined);
    if (Array.isArray(importedKnown) && cmds && typeof cmds === 'object') {
        var knownMap: Record<string, boolean> = Object.create(null);
        var bound: Record<string, boolean> = Object.create(null);
        for (var kc of importedKnown) if (typeof kc === 'string') knownMap[kc] = true;
        for (var key in h) if (own.call(h, key) && key !== '' && key !== 'spec-messageKey' && key !== 'spec-freeSpectate') bound[h[key]!] = true;
        for (var c in cmds) {
            if (!own.call(cmds, c) || knownMap[c] || bound[c]) continue;
            var dk = cmds[c] && cmds[c].defaultKey;
            if (typeof dk === 'string' && dk && !own.call(h, dk)) h[dk] = c;
        }
    }
    if (normalize) normalize(h);
    if (!Object.keys(h).length) return null;
    var oldKnown = snap.sections['ogarioHotkeysKnown'] ?? null;
    var previous = oldKnown === null ? [] : JSON.parse(oldKnown) as string[];
    var nextKnownList = Array.from(new Set(previous.concat(cmds && typeof cmds === 'object' ? Object.keys(cmds) : [])));
    var text = JSON.stringify(h), inventory = JSON.stringify(nextKnownList);
    var pairText = JSON.stringify([h, nextKnownList.slice().sort()]);
    if (!lmSyncV2InputPolicy().fit('input.bindings', pairText)) return null;
    if (!window.lmStoreRules.usable('ogarioHotkeys', text) || !window.lmStoreRules.usable('ogarioHotkeysKnown', inventory)) return null;
    return { text: text, knownText: inventory, explicit: ['input.bindings'], refused: refused };
}
function lmSyncV2ImportBindings(values: Record<string, unknown>, importedKnown?: unknown,
    normalize?: (draft: Record<string, string>) => void, currentCommands?: Record<string, { defaultKey?: string }>):
    ReturnType<typeof lmSyncV2PlanBindingsImport> {
    return lmSyncV2CommitPlanned(snap => lmSyncV2PlanBindingsImport(snap, values, importedKnown, normalize, currentCommands),
        plan => ({ ogarioHotkeys: plan.text, ogarioHotkeysKnown: plan.knownText }));
}
function lmSyncV2ApplyBindingsImport(hs: LmHotkeysSetup, plan: NonNullable<ReturnType<typeof lmSyncV2PlanBindingsImport>>): boolean {
    var store = window.lmStore;
    hs._lmHotkeysReadBlocked = true;
    try {
        var snap = store?.syncV2Snapshot();
        if (!snap || snap.sections['ogarioHotkeys'] !== plan.text || snap.sections['ogarioHotkeysKnown'] !== plan.knownText || !snap.metadata) return false;
        window.hotkeys = JSON.parse(plan.text);
        lmBagNote('ogarioHotkeys', plan.text, hs._lmHotkeyRows(window.hotkeys), true, null);
        if (typeof hs.refreshHotkeysMenu === 'function') hs.refreshHotkeysMenu();
        var after = store!.syncV2Snapshot();
        if (!after || after.metadata !== snap.metadata || after.sections['ogarioHotkeys'] !== plan.text ||
            after.sections['ogarioHotkeysKnown'] !== plan.knownText) return false;
        hs._lmHotkeysReadBlocked = false;
        return true;
    } catch (e) { return false; }
}
function lmSyncV2ImportBindingsWithLive(hs: LmHotkeysSetup, values: Record<string, unknown>, importedKnown?: unknown):
    { plan: NonNullable<ReturnType<typeof lmSyncV2PlanBindingsImport>>; applied: boolean } | null {
    if (!values || typeof values !== 'object' || Array.isArray(values) ||
        hs._lmHotkeysReadBlocked || hs._lmHotkeysLoadPending) return null;
    try {
        if (typeof hs.flushSave === 'function') hs.flushSave();
        if (hs._lmSaveFailed) return null;
        var legacyFree = !Array.isArray(importedKnown) || importedKnown.indexOf('hk-freeSpectate') === -1;
        var plan = lmSyncV2ImportBindings(values, importedKnown, draft => {
            var prior = window.hotkeys;
            window.hotkeys = draft;
            try {
                if (typeof hs.migrateBrowserSpecificHotkeys === 'function') hs.migrateBrowserSpecificHotkeys();
                if (typeof hs.syncMessageKey === 'function') hs.syncMessageKey();
                if (typeof hs.migrateMouseControls === 'function') hs.migrateMouseControls();
                if (typeof hs.normalizeFreeSpectate === 'function') hs.normalizeFreeSpectate(legacyFree);
            } finally {
                window.hotkeys = prior;
            }
        });
        if (!plan) return null;
        return { plan: plan, applied: lmSyncV2ApplyBindingsImport(hs, plan) };
    } catch (e) { return null; }
}
/* #301: command imports are deliberate partial edits, as the live import owner
 * merges supplied commands into the current map. Preserve omitted/unknown local
 * rows, and publish imported supported choices with their durable revisions. */
function lmSyncV2ImportCommands(values: Record<string, unknown>): string | null {
    var store = window.lmStore;
    if (!store) return null;
    try {
        var snap = store.syncV2Snapshot();
        if (!snap) return null;
        var name = 'ogarioCommands', policy = lmSyncV2InputPolicy();
        var merged = JSON.parse(snap.sections[name] ?? '{}') as Record<string, string>;
        var explicit: string[] = [];
        for (var k of Object.keys(values)) {
            var row = 'commands.' + k, value = values[k];
            if (typeof value !== 'string' || !policy.fit(row, JSON.stringify(value))) continue;
            merged[k] = value;
            explicit.push(row);
        }
        if (!explicit.length) return null;
        var raw = JSON.stringify(merged);
        return lmSyncV2CommitLocal(snap, { [name]: raw }, explicit) ? raw : null;
    } catch (e) { return null; }
}
/* #301 Stage 11a: coordinate pending command flush and live input refresh
 * with committed canonical command rows, retaining read-block on UI failure. */
function lmSyncV2ApplyCommandsImport(app: LmApplication, hs: LmHotkeysSetup, committed: string): boolean {
    var store = window.lmStore;
    hs._lmCommandsReadBlocked = true;
    try {
        var snap = store?.syncV2Snapshot();
        if (!snap || !snap.metadata || snap.sections['ogarioCommands'] !== committed) return false;
        app._lmImportCommandsLive(committed);
        var after = store!.syncV2Snapshot();
        if (!after || after.metadata !== snap.metadata || after.sections['ogarioCommands'] !== committed) return false;
        hs._lmCommandsReadBlocked = false;
        return true;
    } catch (e) { return false; }
}
function lmSyncV2ImportCommandsWithLive(app: LmApplication, hs: LmHotkeysSetup, values: unknown):
    { committed: string; applied: boolean } | null {
    if (!values || typeof values !== 'object' || Array.isArray(values) ||
        hs._lmCommandsReadBlocked || hs._lmHotkeysLoadPending || hs._lmSaveFailed) return null;
    try {
        if (typeof hs.flushSave === 'function') hs.flushSave();
        if (hs._lmSaveFailed) return null;
        var committed = lmSyncV2ImportCommands(values as Record<string, unknown>);
        if (committed === null) return null;
        return { committed: committed, applied: lmSyncV2ApplyCommandsImport(app, hs, committed) };
    } catch (e) { return null; }
}
function lmSyncV2SaveCommands(view: Record<string, string>, rows: Record<string, string>): LmSyncCommandsWrite | null {
    var store = window.lmStore;
    if (!store) return null;
    try {
        var snap = store.syncV2Snapshot();
        if (!snap) return null;
        var name = 'ogarioCommands', raw = snap.sections[name] ?? null;
        var w = lmBagText(name, raw, view, rows), seen = _lmBagSeen[name];
        if (w.text === null) return { write: w, before: raw };
        var policy = lmSyncV2InputPolicy(), explicit: string[] = [], materialized: string[] = [];
        var merged = JSON.parse(w.text) as Record<string, string>, old = JSON.parse(raw || '{}') as Record<string, string>;
        for (var k of Object.keys(rows)) {
            var row = 'commands.' + k;
            if (!policy.fit(row, rows[k]!)) continue;
            var touched = lmBagTouched(name, k);
            var changed = !!seen && lmBagMine(seen, rows, k);
            /* A localized default is not an edit to a stored choice. The actual
             * input handler marks even an explicit edit back to its default. */
            if (!touched && policy.defaults && rows[k] === policy.defaults[row]) {
                if (Object.prototype.hasOwnProperty.call(old, k) && old[k] !== merged[k]) merged[k] = old[k]!;
                if (old[k] === undefined) materialized.push(row);
            } else if (touched || changed) explicit.push(row);
        }
        w.text = JSON.stringify(merged);
        if (w.obj) for (var k of Object.keys(w.obj)) w.obj[k] = merged[k];
        for (var k of Object.keys(rows)) if (JSON.stringify(merged[k]) !== rows[k]) w.kept = true;
        if (!lmSyncV2CommitLocal(snap, { [name]: w.text }, explicit, materialized)) return null;
        return { write: w, before: raw };
    } catch (e) { return null; }
}
/* #301: a visible profile list is a single register, never a merge by index.
 * Only the four profile-owner fields previously used by the game are replicated.
 * Hidden profiles, local selections and account mappings remain local. */
function lmSyncV2ProfileScalePolicy(): LmSyncStoragePolicy {
    var profileRow = 'profiles.visible', scaleRow = 'display.scale';
    var projectProfiles = (raw: string | null | undefined): string | null => {
        if (raw == null) return null;
        var list: unknown = JSON.parse(raw);
        if (!Array.isArray(list) || lmSettingValue('profileNumber', list.length) !== list.length) return null;
        var out: Array<{ nick: string; clanTag: string; skinURL: string; color: string }> = [];
        for (var item of list as unknown[]) {
            if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
            var p = item as Record<string, unknown>;
            if (typeof p['nick'] !== 'string' || typeof p['clanTag'] !== 'string' ||
                typeof p['skinURL'] !== 'string' || typeof p['color'] !== 'string' ||
                !/^(#[0-9a-fA-F]{6})?$/.test(p['color'])) return null;
            out.push({ nick: p['nick'], clanTag: p['clanTag'], skinURL: p['skinURL'], color: p['color'] });
        }
        return JSON.stringify([out.length, out]);
    };
    var projectScale = (raw: string | null | undefined): string | null => {
        if (raw == null) return null;
        var v = Number(JSON.parse(raw));
        return isFinite(v) && v > 0 ? JSON.stringify(v) : null;
    };
    return { fit: (k, v) => {
        try {
            if (k === scaleRow) return v === null || projectScale(v) === v;
            if (k !== profileRow || v === null) return false;
            var pair: unknown = JSON.parse(v);
            return Array.isArray(pair) && pair.length === 2 && Array.isArray(pair[1]) &&
                pair[0] === pair[1].length && projectProfiles(JSON.stringify(pair[1])) === v;
        } catch (e) { return false; }
    }, project: sections => {
        var out: Record<string, string> = Object.create(null);
        /* Old damaged values stay local until the existing load owner repairs them. */
        try {
            var p = projectProfiles(sections['ogarioPlayerProfiles']);
            if (p !== null) out[profileRow] = p;
        } catch (e) { }
        try {
            var s = projectScale(sections['scale_setting']);
            if (s !== null) out[scaleRow] = s;
        } catch (e) { }
        return out;
    } };
}
/* #301: local scale is the saved choice, never the temporary power cap. */
function lmSyncV2SaveScale(raw: string): boolean {
    var store = window.lmStore;
    if (!store) return false;
    try {
        var snap = store.syncV2Snapshot(), policy = lmSyncV2ProfileScalePolicy();
        if (!snap || !policy.fit('display.scale', raw)) return false;
        return lmSyncV2CommitLocal(snap, { scale_setting: raw }, ['display.scale']);
    } catch (e) { return false; }
}
function lmSyncV2ImportScale(raw: unknown): { text: string; changed: boolean } | null {
    var store = window.lmStore;
    if (!store) return null;
    try {
        var parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (typeof parsed !== 'number' || !isFinite(parsed) || parsed <= 0) return null;
        var text = JSON.stringify(parsed);
        if (!lmSyncV2ProfileScalePolicy().fit('display.scale', text)) return null;
        var snap = store.syncV2Snapshot();
        if (!snap) return null;
        var before = snap.sections['scale_setting'] ?? null;
        return lmSyncV2SaveScale(text) ? { text: text, changed: before !== text } : null;
    } catch (e) { return null; }
}
/* #301: the existing partition owner supplies its exact prior values, including
 * selections and any local account-remapping step. Document-owned values and
 * the profile revision commit together. The separate account key is never put
 * into metadata; keep the existing compare-before-write/conditional rollback. */
function lmSyncV2SaveProfilePlan(plan: readonly LmProfileWrite[], explicit: boolean): boolean {
    var store = window.lmStore;
    if (!store) return false;
    var external: LmProfileWrite | null = null, wrote = false, source: LmSyncStorageSnapshot | null = null;
    try {
        var snap = store.syncV2Snapshot();
        if (!snap) return false;
        source = snap;
        var updates: Record<string, string | null> = Object.create(null);
        var allowed = ['ogarioPlayerProfiles', 'ogarioPlayerProfilesExtra', 'ogarioSettings',
            'ogarioSelectedProfile', 'ogarioSelectedOldProfile', 'lmMbProfileSlots'];
        for (var entry of plan) {
            if (entry.key === 'lmMbProfileAcc') {
                if (external || window.localStorage.getItem(entry.key) !== entry.raw) return false;
                external = entry;
                continue;
            }
            if (allowed.indexOf(entry.key) < 0 || snap.sections[entry.key] !== entry.raw ||
                Object.prototype.hasOwnProperty.call(updates, entry.key)) return false;
            updates[entry.key] = entry.text;
        }
        var target = updates['ogarioPlayerProfiles'] ?? null;
        if (target === null) return false;
        var list: unknown = JSON.parse(target);
        if (!Array.isArray(list) || lmSettingValue('profileNumber', list.length) !== list.length) return false;
        var settings: unknown = JSON.parse(updates['ogarioSettings'] ?? snap.sections['ogarioSettings'] ?? '{}');
        if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return false;
        var bag = settings as Record<string, unknown>;
        if (Object.prototype.hasOwnProperty.call(updates, 'ogarioSettings') && bag['profileNumber'] !== list.length) return false;
        bag['profileNumber'] = list.length;
        updates['ogarioSettings'] = JSON.stringify(bag);
        var projected = lmSyncV2ProfileScalePolicy().project(updates);
        if (!projected || !projected['profiles.visible']) return false;
        if (external && external.raw !== external.text) {
            if (window.localStorage.getItem(external.key) !== external.raw) return false;
            window.localStorage.setItem(external.key, external.text);
            wrote = true;
            if (window.localStorage.getItem(external.key) !== external.text) throw Error('Profile account step refused');
        }
        if (lmSyncV2CommitLocal(snap, updates, explicit ? ['profiles.visible'] : [])) return true;
    } catch (e) { }
    /* A refused readback can follow a successful physical commit. Never restore
     * account assignments onto a list that actually changed, or on unknown state. */
    if (wrote && external) try {
        var now = store.syncV2Snapshot();
        if (now && source && now.sections['ogarioPlayerProfiles'] === source.sections['ogarioPlayerProfiles'] &&
            now.sections['ogarioPlayerProfilesExtra'] === source.sections['ogarioPlayerProfilesExtra'] &&
            window.localStorage.getItem(external.key) === external.text) {
            if (external.raw === null) window.localStorage.removeItem(external.key);
            else window.localStorage.setItem(external.key, external.raw);
        }
    } catch (e) { }
    return false;
}
/* #301 Stage 10e: prepare an explicit visible profile-list import against the latest
 * durable snapshot, pairing count and optional validated slot assignments while keeping
 * account mappings outside the replicated register and clearing stale foreign links on commit. */
function lmSyncV2PlanProfileImport(snap: LmSyncStorageSnapshot, values: unknown, source?: LmStoredSettings):
    { text: string; settingsText: string; slotText: string | null; adoptSlots: boolean;
      selText: string | null; oldSelText: string | null; count: number;
      refused: string[]; writes: LmProfileWrite[]; localKeys: string[] } | null {
    if (!Array.isArray(values) || lmSettingValue('profileNumber', values.length) !== values.length) return null;
    var own = Object.prototype.hasOwnProperty;
    var out: Array<{ nick: string; clanTag: string; skinURL: string; color: string }> = [];
    for (var item of values as unknown[]) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
        var p = item as Record<string, unknown>;
        if (Object.keys(p).some(k => own.call(Object.prototype, k) || k === 'prototype')) return null;
        if (typeof p['nick'] !== 'string' || typeof p['clanTag'] !== 'string' ||
            typeof p['skinURL'] !== 'string' || typeof p['color'] !== 'string' ||
            !/^(#[0-9a-fA-F]{6})?$/.test(p['color'])) return null;
        out.push({ nick: p['nick'], clanTag: p['clanTag'], skinURL: p['skinURL'], color: p['color'] });
    }
    var text = JSON.stringify(out), policy = lmSyncV2ProfileScalePolicy();
    if (!policy.fit('profiles.visible', JSON.stringify([out.length, out])) ||
        !window.lmStoreRules.usable('ogarioPlayerProfiles', text)) return null;
    var bagRaw: unknown = snap.sections['ogarioSettings'] == null ? {} : JSON.parse(snap.sections['ogarioSettings']!);
    if (!bagRaw || typeof bagRaw !== 'object' || Array.isArray(bagRaw)) return null;
    var nextBag: LmStoredSettings = Object.create(null);
    for (var k of Object.keys(bagRaw as Record<string, unknown>)) {
        if (!own.call(Object.prototype, k) && k !== 'prototype') nextBag[k] = (bagRaw as LmStoredSettings)[k];
    }
    nextBag['profileNumber'] = out.length;
    var settingsText = JSON.stringify(nextBag);
    if (!window.lmStoreRules.usable('ogarioSettings', settingsText)) return null;
    var writes: LmProfileWrite[] = [
        { key: 'ogarioPlayerProfiles', raw: snap.sections['ogarioPlayerProfiles'] ?? null, text: text },
        { key: 'ogarioPlayerProfilesExtra', raw: snap.sections['ogarioPlayerProfilesExtra'] ?? null, text: '[]' },
        { key: 'ogarioSettings', raw: snap.sections['ogarioSettings'] ?? null, text: settingsText }
    ];
    var refused: string[] = [], localKeys: string[] = [];
    var slotText: string | null = null, adoptSlots = false, selText: string | null = null, oldSelText: string | null = null;
    if (source && own.call(source, 'lmMbProfileSlots')) {
        var slotEntry = LM_EXPORT_KEYS.find(e => e.key === 'lmMbProfileSlots');
        var slotVal = source['lmMbProfileSlots'];
        if (!slotEntry || !lmImportFits(slotEntry, slotVal) ||
            Object.keys(slotVal as object).some(sk => own.call(Object.prototype, sk) || sk === 'prototype')) {
            refused.push('lmMbProfileSlots');
        } else {
            var packed = lmMbSlotsPack((slotVal as { slots: unknown[] }).slots), packedText = JSON.stringify(packed);
            if (!window.lmStoreRules.usable('lmMbProfileSlots', packedText)) {
                refused.push('lmMbProfileSlots');
            } else {
                slotText = packedText;
                adoptSlots = true;
                localKeys.push('lmMbProfileSlots');
                writes.push({ key: 'lmMbProfileSlots', raw: snap.sections['lmMbProfileSlots'] ?? null, text: packedText });
                var slots = lmMbSlotsRead(packed, out.length);
                if (slots && slots[0] != null && slots[1] != null && slots[0] !== slots[1]) {
                    var s0 = String(slots[0]), s1 = String(slots[1]);
                    if (window.lmStoreRules.usable('ogarioSelectedProfile', s0) && window.lmStoreRules.usable('ogarioSelectedOldProfile', s1)) {
                        selText = s0;
                        oldSelText = s1;
                        writes.push({ key: 'ogarioSelectedProfile', raw: snap.sections['ogarioSelectedProfile'] ?? null, text: s0 });
                        writes.push({ key: 'ogarioSelectedOldProfile', raw: snap.sections['ogarioSelectedOldProfile'] ?? null, text: s1 });
                        localKeys.push('ogarioSelectedProfile', 'ogarioSelectedOldProfile');
                    }
                }
            }
        }
    }
    return { text: text, settingsText: settingsText, slotText: slotText, adoptSlots: adoptSlots,
        selText: selText, oldSelText: oldSelText, count: out.length, refused: refused, writes: writes, localKeys: localKeys };
}
function lmSyncV2ImportProfiles(values: unknown, source?: LmStoredSettings):
    ReturnType<typeof lmSyncV2PlanProfileImport> {
    var store = window.lmStore;
    if (!store) return null;
    try {
        var snap = store.syncV2Snapshot();
        if (!snap) return null;
        var plan = lmSyncV2PlanProfileImport(snap, values, source);
        if (!plan) return null;
        var writes = plan.writes.slice();
        if (typeof window.lmMbPaccForeignText === 'function') {
            var step = window.lmMbPaccForeignText(0, 0, false);
            if (!step) return null;
            if (step.key && typeof step.prev === 'string') {
                writes.push({ key: step.key, raw: step.prev, text: step.next === null ? '{"v":1,"b":{}}' : step.next });
            }
        }
        return lmSyncV2SaveProfilePlan(writes, true) ? plan : null;
    } catch (e) { return null; }
}
function lmSyncV2ApplyProfileImport(app: LmApplication, plan: NonNullable<ReturnType<typeof lmSyncV2PlanProfileImport>>): boolean {
    var store = window.lmStore, wasBatch = app._lmBatchSave, wasImporting = app._lmImporting;
    var wasProfilesPending = app._lmImportProfilesPending, wasSlotsPending = app._lmImportSlotsPending;
    var applied = false;
    app._lmSettingsReadBlocked = true;
    try {
        if (app._lmProfileWriteBlocked) return false;
        var snap = store?.syncV2Snapshot();
        if (!snap || !snap.metadata || snap.sections['ogarioPlayerProfiles'] !== plan.text ||
            snap.sections['ogarioPlayerProfilesExtra'] !== '[]' || snap.sections['ogarioSettings'] !== plan.settingsText) return false;
        if (plan.slotText !== null && snap.sections['lmMbProfileSlots'] !== plan.slotText) return false;
        if ((plan.selText !== null && snap.sections['ogarioSelectedProfile'] !== plan.selText) ||
            (plan.oldSelText !== null && snap.sections['ogarioSelectedOldProfile'] !== plan.oldSelText)) return false;
        app._lmBatchSave = true;
        app._lmImporting = true;
        app._lmImportProfilesPending = true;
        app._lmImportSlotsPending = plan.adoptSlots;
        lmSettingSet('profileNumber', plan.count, 'import', false);
        if (typeof app._lmSliderShow === 'function') app._lmSliderShow('profileNumber', plan.count, true);
        if (typeof app._lmImportProfilesLive === 'function' && app._lmImportProfilesLive(plan.adoptSlots, true, true) === false) return false;
        var bag = JSON.parse(plan.settingsText) as LmStoredSettings;
        var view = lmSettingsUserView(), rows = lmBagRows(view);
        lmSyncV2AdoptBag('ogarioSettings', plan.settingsText, bag, rows);
        lmSettingsCommit(view);
        lmBagNote('ogarioPlayerProfiles', plan.text, {});
        var after = store!.syncV2Snapshot();
        if (!after || after.metadata !== snap.metadata || after.sections['ogarioPlayerProfiles'] !== plan.text ||
            after.sections['ogarioPlayerProfilesExtra'] !== '[]' || after.sections['ogarioSettings'] !== plan.settingsText) return false;
        if (plan.slotText !== null && after.sections['lmMbProfileSlots'] !== plan.slotText) return false;
        if ((plan.selText !== null && after.sections['ogarioSelectedProfile'] !== plan.selText) ||
            (plan.oldSelText !== null && after.sections['ogarioSelectedOldProfile'] !== plan.oldSelText)) return false;
        applied = true;
        app._lmSettingsReadBlocked = false;
        _lmSettingsUnsaved = false;
        return true;
    } catch (e) { return false; }
    finally {
        app._lmBatchSave = wasBatch;
        if (wasImporting === undefined) delete app._lmImporting;
        else app._lmImporting = wasImporting;
        app._lmImportProfilesPending = wasProfilesPending;
        app._lmImportSlotsPending = wasSlotsPending;
        if (!applied) app._lmProfileWriteBlocked = true;
    }
}
function lmSyncV2ImportProfilesWithLive(app: LmApplication, values: unknown, source?: LmStoredSettings):
    { plan: NonNullable<ReturnType<typeof lmSyncV2PlanProfileImport>>; applied: boolean } | null {
    if (!Array.isArray(values) || app._lmProfileWriteBlocked || app._lmSettingsReadBlocked ||
        app._lmSettingsLoadPending || app._lmBatchSave) return null;
    try {
        if (app._lmSettingsSaveT != null || _lmSettingsUnsaved) {
            if (app.saveSettings(window.defaultmapsettings, 'ogarioSettings') === false || _lmSettingsUnsaved || app._lmSettingsSaveT != null) return null;
        }
        var plan = lmSyncV2ImportProfiles(values, source);
        if (!plan) return null;
        return { plan: plan, applied: lmSyncV2ApplyProfileImport(app, plan) };
    } catch (e) { return null; }
}
/* #301 Stage 11b: standalone multibox slot-list import when profiles themselves
 * remain untouched, keeping lmMbProfileSlots + P1/P2 selection outside sync metadata. */
function lmSyncV2ImportProfileSlotsWithLive(app: LmApplication, source: LmStoredSettings):
    { slotText: string; applied: boolean } | null {
    var store = window.lmStore, own = Object.prototype.hasOwnProperty;
    if (!store || !source || typeof source !== 'object' || Array.isArray(source) ||
        app._lmProfileWriteBlocked || !own.call(source, 'lmMbProfileSlots')) return null;
    try {
        var slotEntry = LM_EXPORT_KEYS.find(e => e.key === 'lmMbProfileSlots');
        var slotVal = source['lmMbProfileSlots'];
        if (!slotEntry || !lmImportFits(slotEntry, slotVal) ||
            Object.keys(slotVal as object).some(sk => own.call(Object.prototype, sk) || sk === 'prototype')) return null;
        var snap = store.syncV2Snapshot();
        if (!snap) return null;
        var packed = lmMbSlotsPack((slotVal as { slots: unknown[] }).slots), packedText = JSON.stringify(packed);
        if (!window.lmStoreRules.usable('lmMbProfileSlots', packedText)) return null;
        var listLen = lmSettingValue('profileNumber', window.defaultmapsettings?.profileNumber);
        try {
            var curList = JSON.parse(snap.sections['ogarioPlayerProfiles'] || 'null');
            if (Array.isArray(curList) && lmSettingValue('profileNumber', curList.length) === curList.length) listLen = curList.length;
        } catch (eP) { }
        var updates: Record<string, string | null> = { lmMbProfileSlots: packedText };
        var slots = lmMbSlotsRead(packed, typeof listLen === 'number' ? listLen : 10);
        if (slots && slots[0] != null && slots[1] != null && slots[0] !== slots[1]) {
            var s0 = String(slots[0]), s1 = String(slots[1]);
            if (window.lmStoreRules.usable('ogarioSelectedProfile', s0) && window.lmStoreRules.usable('ogarioSelectedOldProfile', s1)) {
                updates['ogarioSelectedProfile'] = s0;
                updates['ogarioSelectedOldProfile'] = s1;
            }
        }
        if (!lmSyncV2CommitLocal(snap, updates, [])) return null;
        var wasOld = app._lmMbWas, keepSlots = app.mbSlots;
        var wasSlotsPending = app._lmImportSlotsPending;
        try {
            app._lmImportSlotsPending = true;
            app._lmMbWas = typeof lmMbPlayers !== 'undefined' && lmMbPlayers && typeof lmMbProfilesNow === 'function' ? lmMbProfilesNow([]) : null;
            if (app._lmMbSlotsLoad(true, packed)) {
                app.setProfile();
                if (window.defaultmapsettings?.multiBoxShadow && typeof app.setProfileboxShadow === 'function') app.setProfileboxShadow();
            } else {
                app.mbSlots = Array.isArray(keepSlots) ? keepSlots : [];
                app.setProfile();
                if (window.defaultmapsettings?.multiBoxShadow && typeof app.setProfileboxShadow === 'function') app.setProfileboxShadow();
            }
            return { slotText: packedText, applied: true };
        } catch (eLive) {
            app._lmProfileStorageFailed();
            return { slotText: packedText, applied: false };
        } finally {
            app._lmImportSlotsPending = wasSlotsPending;
            if (wasOld === undefined) delete app._lmMbWas;
            else app._lmMbWas = wasOld;
        }
    } catch (e) { return null; }
}
/* #301: raw language stays compatible with pre-store boot and the extension.
 * A missing choice is not a browser default; only the selector creates an edit. */
function lmSyncV2LanguagePolicy(): LmSyncStoragePolicy {
    var fit = (k: string, value: string | null): boolean =>
        k === 'locale.language' && typeof value === 'string' && /^(?:[1-9]|1[0-6])$/.test(value);
    return { fit: fit, project: sections => {
        var out: Record<string, string> = Object.create(null);
        var raw = sections['languagemod'] ?? null;
        if (fit('locale.language', raw)) out['locale.language'] = raw!;
        return out;
    } };
}
/* Transport must not export or acknowledge a stale language register. A raw
 * value from an older page lacks provenance; an explicit choice resolves it. */
function lmSyncV2LanguageConflict(snap: LmSyncStorageSnapshot): boolean {
    if (snap.metadata === null) return false;
    try {
        var policy = lmSyncV2CompositePolicy(), rows = policy.project(snap.sections);
        var meta = JSON.parse(snap.metadata) as LmSyncStorageMeta;
        var state = window.lmStoreRules.syncV2.read(meta.state, policy.fit);
        if (!state || !rows) return true;
        var prior = state.rows['locale.language'];
        return !!prior && prior.value !== rows['locale.language'];
    } catch (e) { return true; }
}
function lmSyncV2SaveLanguage(raw: string): boolean {
    var store = window.lmStore;
    if (!store || !lmSyncV2LanguagePolicy().fit('locale.language', raw)) return false;
    try {
        var snap = store.syncV2Snapshot();
        if (!snap) return false;
        var before = snap.sections['languagemod'] ?? null;
        if (!lmSyncV2CommitLocal(snap, { languagemod: raw }, ['locale.language'])) return false;
        if (before !== raw && window.LM && window.LM.settings && typeof window.LM.settings.syncPushNow === 'function') {
            window.LM.settings.syncPushNow(false);
        }
        return true;
    } catch (e) { return false; }
}
/* #301 Stage 11a: validate and import explicit language choice without restamping
 * matching values, then update live localization without overwriting v2 metadata. */
function lmSyncV2ImportLanguage(raw: unknown): { value: string; changed: boolean } | null {
    var store = window.lmStore;
    if (!store || (typeof raw !== 'string' && (typeof raw !== 'number' || !isFinite(raw)))) return null;
    var text = String(raw);
    if (!lmSyncV2LanguagePolicy().fit('locale.language', text)) return null;
    if (window.LMi18n && typeof window.LMi18n.code === 'function' && !window.LMi18n.code(text)) return null;
    try {
        var snap = store.syncV2Snapshot();
        if (!snap) return null;
        var before = snap.sections['languagemod'] ?? null;
        if (before === text && !lmSyncV2LanguageConflict(snap)) return { value: text, changed: false };
        if (!lmSyncV2SaveLanguage(text)) return null;
        var after = store.syncV2Snapshot();
        return !!after && after.sections['languagemod'] === text ? { value: text, changed: before !== text } : null;
    } catch (e) { return null; }
}
function lmSyncV2ImportLanguageWithLive(raw: unknown): { value: string; changed: boolean; applied: boolean } | null {
    var plan = lmSyncV2ImportLanguage(raw);
    if (!plan) return null;
    if (!plan.changed) return { value: plan.value, changed: false, applied: true };
    try {
        if (typeof window.$ === 'function' && $('#legendlanguages').length) {
            $('#legendlanguages').val(plan.value);
            if (typeof window.changeModLanguage === 'function') window.changeModLanguage(false);
        } else if (window.LMi18n && typeof window.LMi18n.setLang === 'function') {
            if (window.LMi18n.setLang(plan.value, { save: false }) === false) {
                return { value: plan.value, changed: true, applied: false };
            }
        }
        var cur = window.lmStore?.syncV2Snapshot()?.sections['languagemod'];
        return { value: plan.value, changed: true, applied: cur === plan.value };
    } catch (e) { return { value: plan.value, changed: true, applied: false }; }
}
/* #301 Stage 11b: coordinate remaining LM_EXPORT_KEYS local sections & legacy HUD
 * adoption inside versioned v2 store transactions without mutating sync registers. */
function lmSyncV2PlanLocalExtras(source: LmStoredSettings, exclude?: readonly string[]):
    { updates: Record<string, string>; before: Record<string, string | null>; refused: string[]; changedLocal: string[] } | null {
    var st = window.lmStore || window.localStorage;
    if (!st || !source || typeof source !== 'object' || Array.isArray(source)) return null;
    var own = Object.prototype.hasOwnProperty;
    var skip = new Set<string>(['lmPresetUndo', 'lm-mobile-prefs', 'lmMbProfileSlots']);
    if (exclude) for (var ex of exclude) skip.add(ex);
    var updates: Record<string, string> = Object.create(null);
    var before: Record<string, string | null> = Object.create(null);
    var refused: string[] = [], changedLocal: string[] = [];
    for (var entry of LM_EXPORT_KEYS) {
        var key = entry.key;
        if (skip.has(key) || !own.call(source, key)) continue;
        var val = source[key];
        if (!lmImportFits(entry, val)) { refused.push(key); continue; }
        if (typeof val === 'object' && val !== null && !Array.isArray(val) &&
            Object.keys(val as object).some(k => own.call(Object.prototype, k) || k === 'prototype')) {
            refused.push(key);
            continue;
        }
        var curRaw = st.getItem(key);
        var outVal: unknown = val;
        if (entry.only && entry.type === 'o') {
            var cur: unknown = null;
            try { cur = JSON.parse(curRaw || 'null'); } catch (eP) { cur = null; }
            var merged: Record<string, unknown> = Object.create(null);
            if (lmExportFits(entry, cur) && cur && typeof cur === 'object' && !Array.isArray(cur)) {
                for (var ck of Object.keys(cur as Record<string, unknown>)) {
                    if (!own.call(Object.prototype, ck) && ck !== 'prototype') merged[ck] = (cur as Record<string, unknown>)[ck];
                }
            }
            var picked = lmExportPick(entry, val);
            if (picked && typeof picked === 'object' && !Array.isArray(picked)) {
                for (var pk of Object.keys(picked as Record<string, unknown>)) {
                    if (!own.call(Object.prototype, pk) && pk !== 'prototype') merged[pk] = (picked as Record<string, unknown>)[pk];
                }
            }
            outVal = merged;
        }
        var raw = entry.type === 's' ? (outVal as string) : JSON.stringify(outVal);
        if (!window.lmStoreRules.usable(key, raw)) { refused.push(key); continue; }
        before[key] = curRaw;
        updates[key] = raw;
        if (curRaw !== raw) changedLocal.push(key);
    }
    return { updates: updates, before: before, refused: refused, changedLocal: changedLocal };
}
function lmSyncV2ImportLocalExtrasWithLive(app: LmApplication, source: LmStoredSettings, exclude?: readonly string[]):
    { changedLocal: string[]; refused: string[]; need: string[]; failed: string[] } | null {
    var st = window.lmStore || window.localStorage;
    if (!st) return null;
    var plan: ReturnType<typeof lmSyncV2PlanLocalExtras> = null;
    var written: string[] = [];
    try {
        if (window.lmStore && !window.lmStore.flush()) return null;
        plan = lmSyncV2PlanLocalExtras(source, exclude);
        if (!plan) return null;
        var updateKeys = Object.keys(plan.updates);
        if (updateKeys.length) {
            try {
                for (var uk of updateKeys) {
                    st.setItem(uk, plan.updates[uk]!);
                    written.push(uk);
                }
                if (window.lmStore && !window.lmStore.flush()) throw new Error('Storage refused local extras');
            } catch (eWrite) {
                for (var wi = written.length - 1; wi >= 0; wi--) {
                    var rk = written[wi]!, prev = plan.before[rk] ?? null;
                    try { if (prev === null) st.removeItem(rk); else st.setItem(rk, prev); } catch (eRb) { }
                }
                if (window.lmStore) try { window.lmStore.flush(); } catch (eRf) { }
                return null;
            }
        }
        var need: string[] = [], failed: string[] = [];
        var pushNeed = (k: string) => { if (need.indexOf(k) === -1) need.push(k); };
        var isChanged = (k: string) => plan!.changedLocal.indexOf(k) !== -1;
        var MH = window._lmMobileHost, ME = window.LMMobileEditor;
        if (isChanged('lm-mobile-layouts') && MH) {
            if (ME && typeof ME.reload === 'function') { try { ME.reload(); } catch (e) { pushNeed('lm-mobile-layouts'); } }
            else pushNeed('lm-mobile-layouts');
        }
        var NF = window.LMNotifications;
        if (isChanged('lmNotificationPrefs') && NF) {
            if (typeof NF.reloadPrefs === 'function') { try { NF.reloadPrefs(); } catch (e) { pushNeed('lmNotificationPrefs'); } }
            else pushNeed('lmNotificationPrefs');
        }
        var PR = window.LMPractice;
        if ((isChanged('lmPracticeCfg') || isChanged('lmPracticeStore')) && PR) {
            if (typeof PR.reloadCfg === 'function') { try { PR.reloadCfg(); } catch (e) { pushNeed('lmPracticeCfg'); } }
            else pushNeed('lmPracticeCfg');
        }
        var HE = window.LMHudEditor;
        if (isChanged('lmHudLayouts') && HE) {
            if (HE._internal && typeof HE._internal.reset === 'function' && typeof HE.applyLayout === 'function') {
                try { HE._internal.reset(); HE.applyLayout(HE.active(), true); } catch (e) { pushNeed('lmHudLayouts'); }
            } else pushNeed('lmHudLayouts');
        }
        ['lmGamepad', 'prefix', 'lang', 'lm-director', 'lm-director-bookmarks', 'lm-director-watch', 'isActualUsingSpecialEffectsSkin'].forEach(k => {
            if (isChanged(k)) pushNeed(k);
        });
        if (Object.prototype.hasOwnProperty.call(plan.updates, 'lmSkinCollections')) {
            if (app._lmProfileWriteBlocked) failed.push('lmSkinCollections');
            else {
                try {
                    if (typeof app._lmImportProfilesLive === 'function' && (app._lmImportProfilesLive() === false || app._lmSkinColWait)) {
                        failed.push('lmSkinCollections');
                    }
                } catch (eSc) {
                    app._lmProfileStorageFailed();
                    failed.push('lmSkinCollections');
                }
            }
        }
        return { changedLocal: plan.changedLocal, refused: plan.refused, need: need, failed: failed };
    } catch (e) { return null; }
}
function lmSyncV2AdoptLegacyHud(oldSettings?: LmStoredSettings | null, oldTheme?: LmStoredSettings | null): boolean {
    var st = window.lmStore || window.localStorage;
    if (!st) return false;
    var prev: string | null = null, wrote = false;
    try {
        if (window.lmStore && !window.lmStore.flush()) return false;
        var cur: string | null = st.getItem('lmHudAdopt'), next: string | null = null;
        prev = cur;
        var hudTx = {
            get: (_k: string) => cur,
            set: (_k: string, v: string) => { cur = v; next = v; }
        };
        if (oldSettings) lmHudAdoptOld(Object.assign(Object.create(null), oldSettings), false, true, hudTx);
        if (oldTheme) lmHudAdoptOld(Object.assign(Object.create(null), oldTheme), true, true, hudTx);
        if (next === null) return true;
        if (!window.lmStoreRules.usable('lmHudAdopt', next)) return false;
        st.setItem('lmHudAdopt', next);
        wrote = true;
        if (window.lmStore && !window.lmStore.flush()) throw new Error('Storage refused HUD adopt');
        if (window.LMHudEditor && typeof window.LMHudEditor.adoptPending === 'function') {
            try { window.LMHudEditor.adoptPending(); } catch (eA) { }
        }
        return true;
    } catch (e) {
        if (wrote) {
            try { if (prev === null) st.removeItem('lmHudAdopt'); else st.setItem('lmHudAdopt', prev); } catch (eRb) { }
            if (window.lmStore) try { window.lmStore.flush(); } catch (eRf) { }
        }
        return false;
    }
}
/* #301 Stage 11c: coordinate all converted v2 import owners, local resources,
 * scalar language/scale, and legacy HUD adoption across a full export file. */
function lmSyncV2ImportBundle(app: LmApplication, importValue: LmStoredSettings, selected: ReadonlyArray<string>,
    opts?: { hs?: LmHotkeysSetup; settings?: LmSettingsTheme }):
    { refused: string[]; need: string[]; failed: string[]; imported: string[]; glowClamped: boolean; rbNote: boolean } | null {
    if (!importValue || typeof importValue !== 'object' || Array.isArray(importValue)) return null;
    if (window.LMThemeWorkshop && typeof window.LMThemeWorkshop.settle === 'function') {
        try { window.LMThemeWorkshop.settle(); } catch (eTw) { }
    }
    var own = Object.prototype.hasOwnProperty;
    var want = new Set<string>(selected);
    var refused: string[] = [], need: string[] = [], failed: string[] = [], imported: string[] = [];
    var pushU = (list: string[], key: string) => { if (list.indexOf(key) === -1) list.push(key); };
    var glowClamped = false, rbNote = false;
    var oldSettings: LmStoredSettings | null = null, oldTheme: LmStoredSettings | null = null;
    var hsObj = opts?.hs || window.legendmod6 || window.hotkeysSetup;
    var themeObj = opts?.settings || window.Settings;

    if (want.has('ogarioThemeSettings') && own.call(importValue, 'ogarioThemeSettings')) {
        var tv = importValue['ogarioThemeSettings'];
        if (!tv || typeof tv !== 'object' || Array.isArray(tv) || !themeObj) {
            pushU(refused, 'ogarioThemeSettings');
        } else {
            var tSynced = lmSyncV2ImportThemeWithLive(themeObj, tv as Record<string, unknown>, importValue);
            var tLocal = lmSyncV2ImportThemeLocalKeys(themeObj, tv as Record<string, unknown>);
            if (!tSynced && (!tLocal || !tLocal.updated.length)) {
                pushU(refused, 'ogarioThemeSettings');
            } else {
                imported.push('ogarioThemeSettings');
                oldTheme = tv as LmStoredSettings;
                if (tSynced) {
                    if (tSynced.plan.glowClamped) glowClamped = true;
                    if (!tSynced.applied) { pushU(failed, 'theme'); pushU(need, 'theme'); }
                }
                if (tLocal && !tLocal.applied) { pushU(failed, 'theme'); pushU(need, 'theme'); }
            }
        }
    }

    if (want.has('ogarioPlayerProfiles') && own.call(importValue, 'ogarioPlayerProfiles')) {
        var pv = importValue['ogarioPlayerProfiles'];
        if (!Array.isArray(pv)) {
            pushU(refused, 'ogarioPlayerProfiles');
        } else {
            var pRes = lmSyncV2ImportProfilesWithLive(app, pv, importValue);
            if (!pRes) {
                pushU(refused, 'ogarioPlayerProfiles');
            } else {
                imported.push('ogarioPlayerProfiles');
                if (!pRes.applied) { pushU(failed, 'ogarioPlayerProfiles'); pushU(need, 'ogarioPlayerProfiles'); }
            }
        }
    } else if (own.call(importValue, 'lmMbProfileSlots')) {
        var slRes = lmSyncV2ImportProfileSlotsWithLive(app, importValue);
        if (!slRes || !slRes.applied) { pushU(failed, 'lmMbProfileSlots'); pushU(need, 'lmMbProfileSlots'); }
    }

    if (want.has('ogarioSettings') && own.call(importValue, 'ogarioSettings')) {
        var sv = importValue['ogarioSettings'];
        if (!sv || typeof sv !== 'object' || Array.isArray(sv)) {
            pushU(refused, 'ogarioSettings');
        } else {
            var svObj = sv as Record<string, unknown>;
            var gRes = lmSyncV2ImportGameplayWithLive(app, svObj, importValue);
            var rbLegacy = !own.call(svObj, 'renderBackend') && own.call(svObj, 'pixiRenderer') &&
                lmSchemaBoolean(svObj['pixiRenderer']) === false &&
                (!own.call(svObj, 'webgl2Acceleration') || lmSchemaBoolean(svObj['webgl2Acceleration']) !== false);
            if (typeof lmRenderBackendNote === 'function') try { if (lmRenderBackendNote()) rbNote = true; } catch (eRb) { }
            if (rbLegacy && gRes) rbNote = true;
            if (!gRes) {
                pushU(refused, 'ogarioSettings');
            } else {
                imported.push('ogarioSettings');
                oldSettings = sv as LmStoredSettings;
                for (var nk of gRes.need) pushU(need, nk);
                for (var fk of gRes.failed) { pushU(failed, fk); pushU(need, fk); }
                if (!gRes.applied) { pushU(failed, 'ogarioSettings'); pushU(need, 'ogarioSettings'); }
                var afterHooks: Record<string, LmAppSetter> = { streamMode: 'setStreamMode', hideChat: 'setHideChat' };
                for (var ak of Object.keys(afterHooks)) {
                    if (gRes.plan.explicit.indexOf('settings.' + ak) === -1) continue;
                    var hook = afterHooks[ak]!;
                    if (typeof app[hook] === 'function') {
                        try { (app[hook] as () => void)(); } catch (eAk) { pushU(failed, ak); pushU(need, ak); }
                    }
                }
            }
        }
    }

    if (want.has('ogarioHotkeys') && own.call(importValue, 'ogarioHotkeys')) {
        var hv = importValue['ogarioHotkeys'];
        if (!hv || typeof hv !== 'object' || Array.isArray(hv) || !hsObj) {
            pushU(refused, 'ogarioHotkeys');
        } else {
            var hRes = lmSyncV2ImportBindingsWithLive(hsObj, hv as Record<string, unknown>, importValue['ogarioHotkeysKnown']);
            if (!hRes) {
                pushU(refused, 'ogarioHotkeys');
            } else {
                imported.push('ogarioHotkeys');
                if (!hRes.applied) { pushU(failed, 'ogarioHotkeys'); pushU(need, 'ogarioHotkeys'); }
            }
        }
    }

    if (want.has('ogarioCommands') && own.call(importValue, 'ogarioCommands')) {
        var cv = importValue['ogarioCommands'];
        if (!cv || typeof cv !== 'object' || Array.isArray(cv) || !hsObj) {
            pushU(refused, 'ogarioCommands');
        } else {
            var cRes = lmSyncV2ImportCommandsWithLive(app, hsObj, cv);
            if (!cRes) {
                pushU(refused, 'ogarioCommands');
            } else {
                imported.push('ogarioCommands');
                if (!cRes.applied) { pushU(failed, 'ogarioCommands'); pushU(need, 'ogarioCommands'); }
            }
        }
    }

    var exRes = lmSyncV2ImportLocalExtrasWithLive(app, importValue, imported.indexOf('ogarioPlayerProfiles') !== -1 ? ['lmSkinCollections'] : undefined);
    if (exRes) {
        for (var enk of exRes.need) pushU(need, enk);
        for (var efk of exRes.failed) { pushU(failed, efk); pushU(need, efk); }
    }
    if (own.call(importValue, 'scale_setting')) lmSyncV2ImportScale(importValue['scale_setting']);
    var impLang = lmStoredObjectView(importValue['legendSettings']) && own.call(importValue['legendSettings'], 'languagemod')
        ? (importValue['legendSettings'] as Record<string, unknown>)['languagemod']
        : own.call(importValue, 'languagemod') ? importValue['languagemod'] : undefined;
    if (impLang !== undefined) {
        var lRes = lmSyncV2ImportLanguageWithLive(impLang);
        if (lRes && !lRes.applied) { pushU(failed, 'languagemod'); pushU(need, 'languagemod'); }
    }
    if (!lmSyncV2AdoptLegacyHud(oldSettings, oldTheme)) { pushU(failed, 'lmHudAdopt'); pushU(need, 'lmHudAdopt'); }
    return { refused: refused, need: need, failed: failed, imported: imported, glowClamped: glowClamped, rbNote: rbNote };
}
/* #301: all owners share one metadata document and logical counter. */
function lmSyncV2CompositePolicy(): LmSyncStoragePolicy {
    var parts: LmSyncStoragePolicy[] = [lmSyncV2GameplayPolicy(), lmSyncV2InputPolicy(), lmSyncV2ProfileScalePolicy(), lmSyncV2LanguagePolicy()];
    if (typeof lmSyncV2ThemePolicy === 'function') parts.push(lmSyncV2ThemePolicy());
    var defaults: Record<string, string> = Object.create(null);
    for (var p of parts) Object.assign(defaults, p.defaults);
    return {
        fit: (k, v) => parts.some(p => p.fit(k, v)),
        defaults: defaults,
        project: sections => {
            var out: Record<string, string> = Object.create(null);
            for (var p of parts) {
                var rows = p.project(sections);
                if (!rows) return null;
                for (var k of Object.keys(rows)) {
                    if (Object.prototype.hasOwnProperty.call(out, k)) return null;
                    out[k] = rows[k]!;
                }
            }
            return out;
        }
    };
}
interface LmSyncV2RemotePackage {
    meta: LmSyncStorageMeta;
    sections: Record<string, string>;
}
interface LmSyncV2RemoteMergePlan {
    replica: string;
    state: LmSyncState;
    updates: Record<string, string | null>;
    changed: string[];
    legacyConflicts: string[];
    noop: boolean;
}
function lmSyncV2ReadLocal(snap: LmSyncStorageSnapshot, fit: LmSyncValueCheck): { replica: string; prior: LmSyncState | null } | null {
    try {
        if (snap.metadata !== null) {
            var meta = JSON.parse(snap.metadata) as LmSyncStorageMeta;
            if (!meta || meta.v !== 2 || typeof meta.replica !== 'string' || !/^[a-f0-9]{32}$/.test(meta.replica)) return null;
            var prior = window.lmStoreRules.syncV2.read(meta.state, fit);
            return prior ? { replica: meta.replica, prior: prior } : null;
        }
        var bytes = window.crypto.getRandomValues(new Uint8Array(16));
        return { replica: Array.from(bytes, b => b.toString(16).padStart(2, '0')).join(''), prior: null };
    } catch (e) { return null; }
}
function lmSyncV2StateSections(state: LmSyncState, gamePolicy: LmSyncGameplayPolicy,
    themePolicy?: LmSyncGameplayPolicy): Record<string, string> | null {
    try {
        var out: Record<string, string> = Object.create(null);
        var keys = Object.keys(state.rows);
        var gameRows = keys.filter(k => k.indexOf('settings.') === 0 && state.rows[k]?.value !== null);
        var profileReg = state.rows['profiles.visible'];
        var visibleCount: number | null = null;
        if (profileReg && profileReg.value !== null) {
            var pair = JSON.parse(profileReg.value) as [number, unknown[]];
            visibleCount = pair[0];
            out['ogarioPlayerProfiles'] = JSON.stringify(pair[1]);
        }
        if (gameRows.length || visibleCount !== null) {
            var gameJson = gamePolicy.materialize(null, state, gameRows);
            if (gameJson === null) return null;
            if (visibleCount !== null) {
                var gameBag = JSON.parse(gameJson) as Record<string, unknown>;
                gameBag['profileNumber'] = visibleCount;
                gameJson = JSON.stringify(gameBag);
            }
            out['ogarioSettings'] = gameJson;
        }
        var themeRows = keys.filter(k => k.indexOf('theme.') === 0 && state.rows[k]?.value !== null);
        if (themeRows.length && themePolicy) {
            var themeJson = themePolicy.materialize(null, state, themeRows);
            if (themeJson === null) return null;
            out['ogarioThemeSettings'] = themeJson;
        }
        var hkReg = state.rows['input.bindings'];
        if (hkReg && hkReg.value !== null) {
            var hkPair = JSON.parse(hkReg.value) as [Record<string, unknown> | null, string[] | null];
            if (hkPair[0] !== null) out['ogarioHotkeys'] = JSON.stringify(hkPair[0]);
            if (hkPair[1] !== null) out['ogarioHotkeysKnown'] = JSON.stringify(hkPair[1]);
        }
        var cmdRows = keys.filter(k => k.indexOf('commands.') === 0 && state.rows[k]?.value !== null).sort();
        if (cmdRows.length) {
            var cmdBag = Object.create(null) as Record<string, unknown>;
            for (var cr of cmdRows) cmdBag[cr.slice(9)] = JSON.parse(state.rows[cr]!.value!);
            out['ogarioCommands'] = JSON.stringify(cmdBag);
        }
        var scaleReg = state.rows['display.scale'];
        if (scaleReg && scaleReg.value !== null) out['scale_setting'] = scaleReg.value;
        var langReg = state.rows['locale.language'];
        if (langReg && langReg.value !== null) out['languagemod'] = langReg.value;
        return out;
    } catch (e) { return null; }
}
/* #301 Stage 12a: export canonical sync state + safe materialized sections, withholding
 * local-only secrets/extras and unresolved stale language conflicts. */
function lmSyncV2ExportRemote(snap?: LmSyncStorageSnapshot | null): LmSyncV2RemotePackage | null {
    var store = window.lmStore, rules = window.lmStoreRules;
    if (!store || !rules) return null;
    try {
        var source = snap || store.syncV2Snapshot();
        if (!source) return null;
        var gamePolicy = lmSyncV2GameplayPolicy();
        var themePolicy = typeof lmSyncV2ThemePolicy === 'function' ? lmSyncV2ThemePolicy() : undefined;
        var policy = lmSyncV2CompositePolicy();
        var local = lmSyncV2ReadLocal(source, policy.fit);
        var projected = policy.project(source.sections);
        if (!local || !projected) return null;
        var base = local.prior || rules.syncV2.seed(projected, policy.fit);
        if (!base) return null;
        var rows: Record<string, LmSyncRegister> = Object.create(null);
        var skipLang = source.metadata !== null && lmSyncV2LanguageConflict(source);
        for (var k of Object.keys(base.rows)) {
            if (skipLang && k === 'locale.language') continue;
            var r = base.rows[k]!;
            rows[k] = { stamp: r.stamp ? [r.stamp[0], r.stamp[1]] : null, value: r.value };
        }
        var state: LmSyncState = { v: 2, rows: rows };
        var sections = lmSyncV2StateSections(state, gamePolicy, themePolicy);
        if (!sections) return null;
        var refused = rules.refused(sections, Object.keys(sections), store.limits);
        if (!refused || Object.keys(refused).some(rk => !!refused![rk])) return null;
        return { meta: { v: 2, replica: local.replica, state: state }, sections: sections };
    } catch (e) { return null; }
}
/* #301 Stage 12a: validate remote v2 metadata + optional sections, compute LWW merge
 * with local registers, and materialize only changed rows without touching local keys. */
function lmSyncV2PlanRemoteMerge(snap: LmSyncStorageSnapshot, remoteMeta: unknown,
    remoteSections?: Readonly<Record<string, string>> | null): LmSyncV2RemoteMergePlan | null {
    var rules = window.lmStoreRules;
    if (!rules || !remoteMeta || typeof remoteMeta !== 'object' || Array.isArray(remoteMeta)) return null;
    try {
        var rm = remoteMeta as LmSyncStorageMeta;
        if (rm.v !== 2 || typeof rm.replica !== 'string' || !/^[a-f0-9]{32}$/.test(rm.replica)) return null;
        var gamePolicy = lmSyncV2GameplayPolicy();
        var themePolicy = typeof lmSyncV2ThemePolicy === 'function' ? lmSyncV2ThemePolicy() : undefined;
        var policy = lmSyncV2CompositePolicy();
        var remoteState = rules.syncV2.read(rm.state, policy.fit);
        if (!remoteState) return null;
        var own = Object.prototype.hasOwnProperty;
        var syncKeys = ['ogarioSettings', 'ogarioThemeSettings', 'ogarioHotkeys', 'ogarioHotkeysKnown',
            'ogarioCommands', 'ogarioPlayerProfiles', 'scale_setting', 'languagemod'];
        if (remoteSections !== undefined && remoteSections !== null) {
            if (typeof remoteSections !== 'object' || Array.isArray(remoteSections)) return null;
            for (var rsk of Object.keys(remoteSections)) {
                if (own.call(Object.prototype, rsk) || rsk === 'prototype' || rules.isSecret(rsk)) return null;
            }
            var refused = rules.refused(remoteSections, syncKeys, window.lmStore?.limits);
            if (!refused || syncKeys.some(sk => !!refused![sk])) return null;
            var cleanRemote: Record<string, string | null> = Object.create(null);
            for (var sk of syncKeys) if (own.call(remoteSections, sk)) cleanRemote[sk] = remoteSections[sk]!;
            var rp = policy.project(cleanRemote);
            if (!rp) return null;
            for (var rr of Object.keys(remoteState.rows)) {
                var rv = remoteState.rows[rr]!.value;
                if (rv === null) { if (own.call(rp, rr)) return null; }
                else if (rp[rr] !== rv) return null;
            }
            for (var pk of Object.keys(rp)) {
                if (!remoteState.rows[pk] || remoteState.rows[pk]!.value !== rp[pk]) return null;
            }
        }
        var local = lmSyncV2ReadLocal(snap, policy.fit);
        var projectedLocal = policy.project(snap.sections);
        if (!local || !projectedLocal) return null;
        var localState = local.prior || rules.syncV2.seed(projectedLocal, policy.fit);
        if (!localState) return null;
        var merged = rules.syncV2.merge(localState, remoteState, policy.fit);
        if (!merged) return null;
        var changed = merged.changed.slice();
        var noop = changed.length === 0 && (!!local.prior ? JSON.stringify(merged.state) === JSON.stringify(local.prior) : Object.keys(merged.state.rows).length === 0);
        if (noop) return { replica: local.replica, state: merged.state, updates: Object.create(null), changed: changed, legacyConflicts: merged.legacyConflicts, noop: true };
        var matUpdates = lmSyncV2MaterializeUpdates(snap, merged.state, changed, gamePolicy, themePolicy);
        if (!matUpdates) return null;
        return { replica: local.replica, state: merged.state, updates: matUpdates, changed: changed, legacyConflicts: merged.legacyConflicts, noop: false };
    } catch (e) { return null; }
}
/* Materialize changed canonical sync registers into stored section updates while preserving local-only keys. */
function lmSyncV2MaterializeUpdates(snap: LmSyncStorageSnapshot, state: LmSyncState, changed: readonly string[],
    gamePolicy: LmSyncGameplayPolicy, themePolicy?: LmSyncGameplayPolicy): Record<string, string | null> | null {
    var own = Object.prototype.hasOwnProperty;
    var updates: Record<string, string | null> = Object.create(null);
    var gameChanged = changed.filter(r => r.indexOf('settings.') === 0);
    if (gameChanged.length) {
        var nextGame = gamePolicy.materialize(snap.sections['ogarioSettings'] ?? null, state, gameChanged);
        if (nextGame === null) return null;
        updates['ogarioSettings'] = nextGame;
    }
    var themeChanged = changed.filter(r => r.indexOf('theme.') === 0);
    if (themeChanged.length) {
        if (!themePolicy) return null;
        var nextTheme = themePolicy.materialize(snap.sections['ogarioThemeSettings'] ?? null, state, themeChanged);
        if (nextTheme === null) return null;
        updates['ogarioThemeSettings'] = nextTheme;
    }
    var cmdChanged = changed.filter(r => r.indexOf('commands.') === 0);
    if (cmdChanged.length) {
        var rawCmd = snap.sections['ogarioCommands'];
        var cmdObj = Object.create(null) as Record<string, unknown>;
        if (rawCmd != null) {
            var parsedCmd: unknown = JSON.parse(rawCmd);
            if (!parsedCmd || typeof parsedCmd !== 'object' || Array.isArray(parsedCmd)) return null;
            for (var ck of Object.keys(parsedCmd as Record<string, unknown>)) {
                if (!own.call(Object.prototype, ck) && ck !== 'prototype') cmdObj[ck] = (parsedCmd as Record<string, unknown>)[ck];
            }
        }
        for (var cr of cmdChanged) {
            var cKey = cr.slice(9), reg = state.rows[cr]!;
            if (reg.value === null) delete cmdObj[cKey];
            else cmdObj[cKey] = JSON.parse(reg.value);
        }
        updates['ogarioCommands'] = Object.keys(cmdObj).length ? JSON.stringify(cmdObj) : null;
    }
    if (changed.indexOf('input.bindings') >= 0) {
        var hkReg = state.rows['input.bindings']!;
        if (hkReg.value === null) {
            updates['ogarioHotkeys'] = null;
            updates['ogarioHotkeysKnown'] = null;
        } else {
            var hkPair = JSON.parse(hkReg.value) as [Record<string, unknown> | null, string[] | null];
            updates['ogarioHotkeys'] = hkPair[0] === null ? null : JSON.stringify(hkPair[0]);
            updates['ogarioHotkeysKnown'] = hkPair[1] === null ? null : JSON.stringify(hkPair[1]);
        }
    }
    if (changed.indexOf('profiles.visible') >= 0) {
        var pReg = state.rows['profiles.visible']!;
        if (pReg.value === null) return null;
        var pPair = JSON.parse(pReg.value) as [number, unknown[]];
        updates['ogarioPlayerProfiles'] = JSON.stringify(pPair[1]);
        var baseSettingsRaw = own.call(updates, 'ogarioSettings') ? updates['ogarioSettings']! : (snap.sections['ogarioSettings'] ?? null);
        var settingsObj: Record<string, unknown> = baseSettingsRaw != null ? (JSON.parse(baseSettingsRaw) as Record<string, unknown>) : {};
        settingsObj['profileNumber'] = pPair[0];
        updates['ogarioSettings'] = JSON.stringify(settingsObj);
    }
    if (changed.indexOf('display.scale') >= 0) {
        var sReg = state.rows['display.scale']!;
        updates['scale_setting'] = sReg.value === null ? null : sReg.value;
    }
    if (changed.indexOf('locale.language') >= 0) {
        var lReg = state.rows['locale.language']!;
        if (lReg.value === null) return null;
        updates['languagemod'] = lReg.value;
    }
    return updates;
}
function lmSyncV2CommitWithPacc(snap: LmSyncStorageSnapshot, nextProfilesText: string | null | undefined,
    hasProfiles: boolean, doCommit: () => boolean): { ok: boolean; badInput?: boolean } {
    var paccStep: LmMbPaccListStep | null = null;
    var accArea = window.lmStore || window.localStorage;
    if (hasProfiles && typeof window.lmMbPaccForeignText === 'function') {
        var beforeLen = 0, afterLen = 0;
        try {
            var rawBefore = snap.sections['ogarioPlayerProfiles'];
            if (rawBefore) { var pb: unknown = JSON.parse(rawBefore); if (Array.isArray(pb)) beforeLen = pb.length; }
        } catch (eB) { }
        try {
            if (nextProfilesText) { var pa: unknown = JSON.parse(nextProfilesText); if (Array.isArray(pa)) afterLen = pa.length; }
        } catch (eA) { return { ok: false, badInput: true }; }
        paccStep = window.lmMbPaccForeignText(beforeLen, afterLen, true);
        if (!paccStep) return { ok: false };
        if (paccStep.key !== undefined) {
            try {
                if (paccStep.next === null) accArea.removeItem(paccStep.key);
                else accArea.setItem(paccStep.key, paccStep.next);
            } catch (ePacc) { return { ok: false }; }
        }
    }
    var ok = false;
    try { ok = doCommit(); } catch (eCommit) { ok = false; }
    if (!ok && paccStep && paccStep.key !== undefined) {
        try {
            if (accArea.getItem('ogarioPlayerProfiles') !== nextProfilesText &&
                accArea.getItem(paccStep.key) === paccStep.next) {
                accArea.setItem(paccStep.key, paccStep.prev);
            }
        } catch (eRb) { }
    }
    return { ok: ok };
}
/* #301: the player's one-time "Choose source" for registers both sites hold unversioned and different: the chosen
 * side's value is stamped as one explicit edit of this replica (the other side adopts it as any later edit). */
function lmSyncV2PlanLegacyChoice(snap: LmSyncStorageSnapshot, plan: LmSyncV2RemoteMergePlan, remoteMeta: LmSyncStorageMeta,
    side: 'local' | 'remote'): LmSyncV2RemoteMergePlan | null {
    try {
        var policy = lmSyncV2CompositePolicy();
        var remote = window.lmStoreRules.syncV2.read(remoteMeta.state, policy.fit);
        if (!remote) return null;
        var keys = plan.legacyConflicts, picks: Record<string, string | null> = Object.create(null);
        for (var k of keys) picks[k] = (side === 'remote' ? remote : plan.state).rows[k]!.value;
        var state = window.lmStoreRules.syncV2.edit(plan.state, plan.replica, picks, policy.fit, keys);
        if (!state) return null;
        var changed = plan.changed.concat(keys.filter(k => plan.state.rows[k]!.value !== picks[k]));
        var updates = lmSyncV2MaterializeUpdates(snap, state, changed, lmSyncV2GameplayPolicy(),
            typeof lmSyncV2ThemePolicy === 'function' ? lmSyncV2ThemePolicy() : undefined);
        return updates ? { replica: plan.replica, state: state, updates: updates, changed: changed, legacyConflicts: keys, noop: false } : null;
    } catch (e) { return null; }
}
/* #301 Stage 12a: atomically pull-commit merged remote state with foreign profile account cleanup. */
function lmSyncV2CommitRemote(remoteMeta: unknown, remoteSections?: Readonly<Record<string, string>> | null, resolve?: 'local' | 'remote'):
    { applied: boolean; changed: string[]; legacyConflicts: string[]; noop: boolean } | null {
    var store = window.lmStore, rules = window.lmStoreRules;
    if (!store || !rules) return null;
    var snap = store.syncV2Snapshot();
    if (!snap) return null;
    var plan = lmSyncV2PlanRemoteMerge(snap, remoteMeta, remoteSections);
    if (!plan) return null;
    if (resolve && plan.legacyConflicts.length) {
        plan = lmSyncV2PlanLegacyChoice(snap, plan, remoteMeta as LmSyncStorageMeta, resolve);
        if (!plan) return null;
    }
    if (plan.noop) return { applied: true, changed: [], legacyConflicts: plan.legacyConflicts, noop: true };
    var hasProfiles = Object.prototype.hasOwnProperty.call(plan.updates, 'ogarioPlayerProfiles');
    var res = lmSyncV2CommitWithPacc(snap, plan.updates['ogarioPlayerProfiles'], hasProfiles, function () {
        return store!.syncV2Commit(snap!, plan!.updates, { v: 2, replica: plan!.replica, state: plan!.state }, lmSyncV2CompositePolicy(), true);
    });
    if (res.badInput) return null;
    return { applied: res.ok, changed: res.ok ? plan.changed : [], legacyConflicts: plan.legacyConflicts, noop: false };
}
/* #301 Stage 12b: adopt a validated legacy v1 peer payload into local v2 registers atomically
 * so mixed v1/v2 origins converge without leaving _lmSyncV2 stale relative to sections. */
function lmSyncV2CommitLegacyPull(remoteSections: Readonly<Record<string, string>>):
    { applied: boolean; changed: string[]; noop: boolean } | null {
    var store = window.lmStore, rules = window.lmStoreRules;
    if (!store || !rules || !remoteSections || typeof remoteSections !== 'object' || Array.isArray(remoteSections)) return null;
    try {
        var own = Object.prototype.hasOwnProperty;
        var syncKeys = ['ogarioSettings', 'ogarioThemeSettings', 'ogarioHotkeys', 'ogarioHotkeysKnown',
            'ogarioCommands', 'ogarioPlayerProfiles', 'scale_setting', 'languagemod'];
        var refused = rules.refused(remoteSections, syncKeys, store.limits);
        if (!refused) return null;
        var clean: Record<string, string | null> = Object.create(null);
        for (var sk of syncKeys) {
            if (!refused[sk] && own.call(remoteSections, sk) && typeof remoteSections[sk] === 'string') clean[sk] = remoteSections[sk]!;
        }
        if (!Object.keys(clean).length) return { applied: true, changed: [], noop: true };
        var snap = store.syncV2Snapshot();
        if (!snap) return null;
        var gamePolicy = lmSyncV2GameplayPolicy();
        var themePolicy = typeof lmSyncV2ThemePolicy === 'function' ? lmSyncV2ThemePolicy() : undefined;
        var policy = lmSyncV2CompositePolicy();
        var before = policy.project(snap.sections), incoming = policy.project(clean);
        if (!before || !incoming) return null;
        var synthRows: Record<string, LmSyncRegister> = Object.create(null);
        var changed: string[] = [], reset: string[] = [];
        var diffPrefix = function (prefix: string) {
            var seen = Object.create(null) as Record<string, true>;
            for (var bk of Object.keys(before!)) if (bk.indexOf(prefix) === 0) seen[bk] = true;
            for (var ik of Object.keys(incoming!)) if (ik.indexOf(prefix) === 0) seen[ik] = true;
            for (var rk of Object.keys(seen)) {
                var nv = own.call(incoming!, rk) ? incoming![rk]! : null;
                var bv = own.call(before!, rk) ? before![rk]! : null;
                if (nv === bv) continue;
                changed.push(rk);
                if (nv === null) reset.push(rk);
                synthRows[rk] = { stamp: null, value: nv };
            }
        };
        if (own.call(clean, 'ogarioSettings')) diffPrefix('settings.');
        if (own.call(clean, 'ogarioThemeSettings')) diffPrefix('theme.');
        if (own.call(clean, 'ogarioCommands')) diffPrefix('commands.');
        if (own.call(clean, 'ogarioHotkeys') || own.call(clean, 'ogarioHotkeysKnown')) {
            var inv = own.call(incoming, 'input.bindings') ? incoming['input.bindings']! : null;
            var ibv = own.call(before, 'input.bindings') ? before['input.bindings']! : null;
            if (inv !== ibv) {
                changed.push('input.bindings');
                if (inv === null) reset.push('input.bindings');
                synthRows['input.bindings'] = { stamp: null, value: inv };
            }
        }
        if (own.call(clean, 'ogarioPlayerProfiles') && own.call(incoming, 'profiles.visible')) {
            if (incoming['profiles.visible'] !== before['profiles.visible']) {
                changed.push('profiles.visible');
                synthRows['profiles.visible'] = { stamp: null, value: incoming['profiles.visible']! };
            }
        }
        if (own.call(clean, 'scale_setting')) {
            var sv = own.call(incoming, 'display.scale') ? incoming['display.scale']! : null;
            if (sv !== (before['display.scale'] ?? null)) {
                changed.push('display.scale');
                if (sv === null) reset.push('display.scale');
                synthRows['display.scale'] = { stamp: null, value: sv };
            }
        }
        if (own.call(clean, 'languagemod') && own.call(incoming, 'locale.language')) {
            if (incoming['locale.language'] !== before['locale.language']) {
                changed.push('locale.language');
                synthRows['locale.language'] = { stamp: null, value: incoming['locale.language']! };
            }
        }
        if (!changed.length) return { applied: true, changed: [], noop: true };
        var updates = lmSyncV2MaterializeUpdates(snap, { v: 2, rows: synthRows }, changed, gamePolicy, themePolicy);
        if (!updates) return null;
        var hasProfiles = own.call(updates, 'ogarioPlayerProfiles');
        var res = lmSyncV2CommitWithPacc(snap, updates['ogarioPlayerProfiles'], hasProfiles, function () {
            return lmSyncV2CommitLocal(snap!, updates!, changed, undefined, reset);
        });
        if (res.badInput) return null;
        return { applied: res.ok, changed: res.ok ? changed : [], noop: false };
    } catch (e) { return null; }
}
(function () {
    var lm = window.LM || (window.LM = {});
    var s = lm.settings || (lm.settings = {});
    s.syncV2CommitHistory = lmSyncV2CommitHistory;
    s.syncV2SaveLanguage = lmSyncV2SaveLanguage;
    s.syncV2ResetStored = lmSyncV2ResetStored;
    s.syncV2SaveProfilePlan = lmSyncV2SaveProfilePlan;
    s.syncV2SaveScale = lmSyncV2SaveScale;
    s.syncV2SaveBindings = lmSyncV2SaveBindings;
    s.syncV2ImportCommands = lmSyncV2ImportCommands;
    s.syncV2ImportBundle = lmSyncV2ImportBundle;
    s.syncV2SaveCommands = lmSyncV2SaveCommands;
    s.syncV2SaveGameplay = lmSyncV2SaveGameplay;
    s.syncV2SaveTheme = lmSyncV2SaveTheme;
    s.syncV2ExportRemote = lmSyncV2ExportRemote;
    s.syncV2CommitRemote = lmSyncV2CommitRemote;
    s.syncV2CommitLegacyPull = lmSyncV2CommitLegacyPull;
})();
function lmSyncV2CommitLocal(snap: LmSyncStorageSnapshot, updates: Record<string, string | null>,
    explicit: readonly string[], legacyMaterialized?: readonly string[], reset?: readonly string[]): boolean {
    var store = window.lmStore;
    if (!store || !window.lmStoreRules) return false;
    try {
        var policy = lmSyncV2CompositePolicy(), core = window.lmStoreRules.syncV2;
        var before = policy.project(snap.sections), after = policy.project({ ...snap.sections, ...updates });
        if (!before || !after) return false;
        var local = lmSyncV2ReadLocal(snap, policy.fit);
        if (!local) return false;
        var replica = local.replica, prior = local.prior;
        var priorLanguage = prior?.rows['locale.language'];
        var resolvingLanguage = false;
        if (priorLanguage && priorLanguage.value !== before['locale.language']) {
            /* Do not stamp a legacy raw write as a local edit. Keep the old
             * register for unrelated owners and expose the conflict to sync. */
            if (priorLanguage.value === null) return false;
            before = { ...before, 'locale.language': priorLanguage.value };
            resolvingLanguage = Object.prototype.hasOwnProperty.call(updates, 'languagemod') && explicit.indexOf('locale.language') >= 0;
            if (!resolvingLanguage) after = { ...after, 'locale.language': priorLanguage.value };
        }
        var next = core.capture(prior, replica, before, after, policy.fit, policy.defaults, explicit, legacyMaterialized, reset);
        if (next && resolvingLanguage && next.rows['locale.language']?.stamp &&
            JSON.stringify(next.rows['locale.language']) === JSON.stringify(priorLanguage)) {
            next = core.edit(next, replica, { 'locale.language': after['locale.language']! }, policy.fit, undefined, ['locale.language']);
        }
        return !!next && store.syncV2Commit(snap, updates, { v: 2, replica: replica, state: next }, policy, true);
    } catch (e) { return false; }
}
/* #301: history restores are explicit row decisions, not ordinary autosaves.
 * Keep history consumption and all changed bags in one durable transaction. */
function lmSyncV2CommitHistory(snap: LmSyncStorageSnapshot, updates: Record<string, string | null>,
    touched: Partial<Record<LmSettingsHistoryBag, string[]>>): boolean {
    try {
        var own = Object.prototype.hasOwnProperty;
        var allowed = ['ogarioSettings','ogarioThemeSettings','ogarioHotkeys','ogarioHotkeysKnown','lmSettingsHistory',
            'minimapbckimg','leadbimg','teambimg','canvasbimg','leadbtext','teambtext'];
        if (!own.call(updates, 'lmSettingsHistory') || Object.keys(updates).some(k => allowed.indexOf(k) < 0)) return false;
        var explicit = new Set<string>(), reset = new Set<string>();
        var policies: [LmSettingsHistoryBag, LmSyncGameplayPolicy][] = [
            ['ogarioSettings',lmSyncV2GameplayPolicy()], ['ogarioThemeSettings',lmSyncV2ThemePolicy()]
        ];
        for (var entry of policies) {
            var name = entry[0], policy = entry[1], keys = touched[name];
            if (!own.call(updates, name)) continue;
            if (!keys || updates[name] === null) return false;
            var old = JSON.parse(snap.sections[name] || '{}') as Record<string, unknown>;
            var target = JSON.parse(updates[name]!) as Record<string, unknown>;
            /* Preserve internal migration markers outside the history view. */
            for (var k of Object.keys(old)) if (k.charAt(0) === '_') target[k] = old[k];
            /* Changing the profile count needs the partition owner, not a history bag write. */
            if (name === 'ogarioSettings' && old['profileNumber'] !== target['profileNumber']) return false;
            /* A deleted canonical setting must not be reconstructed from a stale
             * alias copy. Remove the entire register's copies before projecting. */
            for (var key of keys) {
                var row = policy.rowFor(key);
                if (!row || own.call(target, key) || row !== (name === 'ogarioSettings' ? 'settings.' : 'theme.') + key) continue;
                var removed: Record<string, LmSyncRegister> = Object.create(null);
                removed[row] = { stamp: null, value: null };
                var clean = policy.materialize(JSON.stringify(target), { v: 2, rows: removed }, [row]);
                if (clean === null) return false;
                target = JSON.parse(clean) as Record<string, unknown>;
            }
            var raw = JSON.stringify(target), projected = policy.project({ [name]: raw });
            if (!projected) return false;
            var rows: Record<string, LmSyncRegister> = Object.create(null);
            for (var key of keys) {
                var row = policy.rowFor(key);
                if (!row) continue;
                explicit.add(row);
                var value = projected[row] ?? null;
                rows[row] = { stamp: null, value: value };
                if (value === null) reset.add(row);
            }
            var fitted = policy.materialize(raw, { v: 2, rows: rows }, Object.keys(rows));
            if (fitted === null) return false;
            updates[name] = fitted;
        }
        if (own.call(updates,'ogarioHotkeys')) {
            if (!touched.ogarioHotkeys || updates['ogarioHotkeys'] === null) return false;
            updates['ogarioHotkeysKnown'] = snap.sections['ogarioHotkeysKnown'] ?? null;
            explicit.add('input.bindings');
        }
        return lmSyncV2CommitLocal(snap, updates, Array.from(explicit), undefined, Array.from(reset));
    } catch (e) { return false; }
}
/* #301: an explicit Restore is a reset even if no record exists yet.
 * Record deletion decisions for every supported row; never infer a newer
 * preference from defaults reconstructed on the next boot. */
function lmSyncV2ResetStored(keys: readonly string[]): boolean {
    var store = window.lmStore;
    if (!store) return false;
    var game = keys[0] === 'ogarioSettings', theme = keys[0] === 'ogarioThemeSettings';
    var expected = game ? ['ogarioSettings','lmPresetUndo','dyinglight1load','lm-mobile-prefs'] :
        ['ogarioThemeSettings','MAINBTBtn'];
    if ((!game && !theme) || JSON.stringify(keys) !== JSON.stringify(expected)) return false;
    var source: LmSyncStorageSnapshot | null = null, oldFlag: string | null = null, removed = false;
    var flag = game ? 'dyinglight1load' : 'MAINBTBtn';
    try {
        source = store.syncV2Snapshot();
        if (!source) return false;
        var policy = lmSyncV2CompositePolicy(), owner = game ? lmSyncV2GameplayPolicy() : lmSyncV2ThemePolicy();
        var rows = owner.project(source.sections);
        if (!rows || !owner.defaults) return false;
        var prefix = game ? 'settings.' : 'theme.';
        var reset = new Set(Object.keys(owner.defaults).concat(Object.keys(rows)));
        if (source.metadata !== null) {
            var meta = JSON.parse(source.metadata) as LmSyncStorageMeta;
            var state = window.lmStoreRules.syncV2.read(meta.state, policy.fit);
            if (!state) return false;
            for (var k of Object.keys(state.rows)) if (k.indexOf(prefix) === 0) reset.add(k);
        }
        var updates: Record<string, string | null> = Object.create(null);
        if (game) {
            var saved = JSON.parse(source.sections['ogarioSettings'] || '{}') as LmStoredSettings;
            var keep: LmStoredSettings = {};
            if (saved['settingsAutoSync'] === false || defaultmapsettings.settingsAutoSync === false) keep['settingsAutoSync'] = false;
            var rawList = source.sections['ogarioPlayerProfiles'];
            if (rawList != null) {
                var list: unknown = JSON.parse(rawList);
                if (!Array.isArray(list) || lmSettingValue('profileNumber', list.length) !== list.length) return false;
                keep['profileNumber'] = list.length;
            }
            updates['ogarioSettings'] = Object.keys(keep).length ? JSON.stringify(keep) : null;
            updates['lmPresetUndo'] = null;
            updates['lm-mobile-prefs'] = null;
        } else updates['ogarioThemeSettings'] = null;
        /* The retired raw flag is outside lmStore. Remove it first; if the
         * document refuses the reset, restore only while the original document
         * state is still present and the flag has not been replaced. */
        oldFlag = window.localStorage.getItem(flag);
        if (oldFlag !== null) {
            window.localStorage.removeItem(flag);
            removed = true;
            if (window.localStorage.getItem(flag) !== null) throw Error('Legacy reset flag refused');
        }
        if (lmSyncV2CommitLocal(source, updates, [], undefined, Array.from(reset).sort())) return true;
    } catch (e) { }
    if (removed && source && oldFlag !== null) try {
        var now = store.syncV2Snapshot();
        if (now && now.metadata === source.metadata &&
            Object.keys(source.sections).every(k => now!.sections[k] === source!.sections[k]) &&
            window.localStorage.getItem(flag) === null) window.localStorage.setItem(flag, oldFlag);
    } catch (e) { }
    return false;
}
/* #301: the gameplay save owner can commit its merged bag and its revisions together.
 * The v2 transport will install this adapter; the legacy protocol never calls it. */
function lmSyncV2SaveGameplay(view: LmSettingsValues, rows: Record<string, string>,
    extraLocal?: { updates: Record<string, string | null>; expected?: Record<string, string | null | undefined> }): LmBagWrite | null {
    var store = window.lmStore;
    if (!store || !window.lmStoreRules) return null;
    try {
        var snap = store.syncV2Snapshot();
        if (!snap) return null;
        var name = 'ogarioSettings', raw = snap.sections[name] || null;
        var policy = lmSyncV2GameplayPolicy();
        var before = policy.project(snap.sections);
        if (!before) return null;
        var w = lmBagText(name, raw, view, rows);
        if (w.text === null) return w;
        var seen = _lmBagSeen[name], explicit: string[] = [], changedGroups = new Set<string>();
        var local = policy.project({ [name]: JSON.stringify(view) });
        var merged = policy.project({ [name]: w.text });
        if (!local || !merged) return null;
        for (var k of Object.keys(rows)) {
            var row = policy.rowFor(k);
            if (!row) continue;
            if (lmBagTouched(name, k) && explicit.indexOf(row) < 0) explicit.push(row);
            if ((!seen || lmBagMine(seen, rows, k)) &&
                (row === 'settings.mergeDisplay' || row === 'settings.cursorDisplay')) changedGroups.add(row);
        }
        /* The existing bag merge preserves untouched rows. Coupled display choices must
         * take both members from the same edit, and old alias copies follow the choice. */
        var groupRows: Record<string, LmSyncRegister> = Object.create(null);
        for (var group of ['settings.mergeDisplay', 'settings.cursorDisplay']) {
            var value = changedGroups.has(group) ? local[group] : before[group] || merged[group];
            if (value !== undefined) groupRows[group] = { stamp: null, value: value };
        }
        var normalized = policy.materialize(w.text, { v: 2, rows: groupRows }, Object.keys(groupRows));
        if (normalized === null) return null;
        var bag = JSON.parse(normalized) as LmStoredSettings;
        lmFoldSettingsAliases(bag, true);
        w.text = JSON.stringify(bag);
        if (w.obj) for (var key of Object.keys(w.obj)) {
            if (Object.prototype.hasOwnProperty.call(bag, key)) w.obj[key] = bag[key];
            else delete w.obj[key];
        }
        for (var key of Object.keys(rows)) if (JSON.stringify(bag[key]) !== rows[key]) w.kept = true;
        var updates: Record<string, string | null> = { [name]: w.text };
        if (extraLocal) {
            if (extraLocal.expected) for (var ek of Object.keys(extraLocal.expected)) {
                if ((snap.sections[ek] ?? null) !== extraLocal.expected[ek]) return null;
            }
            for (var uk of Object.keys(extraLocal.updates)) {
                if (uk === 'lmPresetUndo' || uk === 'lm-mobile-prefs') updates[uk] = extraLocal.updates[uk]!;
            }
        }
        if (!lmSyncV2CommitLocal(snap, updates, explicit)) return null;
        return w;
    } catch (e) { return null; }
}
/* #301: opt-in theme save adapter, installed with v2 only. The existing HUD
 * owner owns its separate raw keys and rolls them back on a refused document commit. */
function lmSyncV2SaveTheme(view: LmThemeValues, rows: Record<string, string>, keep: (plan: LmSyncHudPlan) => (() => void)): LmBagWrite | null {
    var store = window.lmStore;
    if (!store || !window.lmStoreRules) return null;
    var undo: (() => void) | null = null;
    try {
        var snap = store.syncV2Snapshot();
        if (!snap) return null;
        var name = 'ogarioThemeSettings', raw = snap.sections[name] || null;
        var policy = lmSyncV2ThemePolicy(), before = policy.project(snap.sections);
        if (!before) return null;
        var w = lmBagText(name, raw, view, rows);
        var updates: Record<string, string | null> = Object.create(null);
        var plan: LmSyncHudPlan = { sections: snap.sections, updates: updates };
        if (w.text === null) {
            undo = keep(plan);
            if (Object.keys(updates).length && !lmSyncV2CommitLocal(snap, updates, [])) { undo(); return null; }
            return w;
        }
        var seen = _lmBagSeen[name], explicit: string[] = [], materialized: string[] = [];
        var local = policy.project({ [name]: JSON.stringify(view) });
        var merged = policy.project({ [name]: w.text });
        if (!local || !merged) return null;
        var groupRows: Record<string, LmSyncRegister> = Object.create(null), changed = new Set<string>();
        for (var k of Object.keys(rows)) {
            var row = policy.rowFor(k);
            if (!row) continue;
            if (lmBagTouched(name, k) && explicit.indexOf(row) < 0) explicit.push(row);
            if (!seen || lmBagMine(seen, rows, k)) changed.add(row);
        }
        for (var group of ['theme.namesFont','theme.massFont','theme.sectorsFont','theme.hudFont','theme.miniMapFont','theme.miniMapNickFont','theme.miniMapWidth']) {
            var value = changed.has(group) ? local[group] : before[group] || merged[group];
            if (value !== undefined) groupRows[group] = { stamp: null, value: value };
        }
        var normalized = policy.materialize(w.text, { v: 2, rows: groupRows }, Object.keys(groupRows));
        if (normalized === null) return null;
        w.text = normalized;
        var bag = JSON.parse(normalized) as Record<string, unknown>;
        if (w.obj) for (var key of Object.keys(w.obj)) {
            if (Object.prototype.hasOwnProperty.call(bag, key)) w.obj[key] = bag[key];
            else delete w.obj[key];
        }
        for (var key of Object.keys(rows)) if (JSON.stringify(bag[key]) !== rows[key]) w.kept = true;
        var after = policy.project({ [name]: w.text });
        if (!after) return null;
        /* A loaded inherited value is not a new edit when the first save materializes it. */
        for (var key of Object.keys(after)) if (before[key] === undefined && !changed.has(key)) materialized.push(key);
        undo = keep(plan);
        updates[name] = w.text;
        if (!lmSyncV2CommitLocal(snap, updates, explicit, materialized)) { undo(); return null; }
        return w;
    } catch (e) { if (undo) undo(); return null; }
}
/* #212: the row is this tab's: changed since it last read or wrote the store, or written by an explicit action */
function lmBagMine(seen: LmBagSeen, rows: Readonly<Record<string, string>>, k: string): boolean {
    return rows[k] !== seen.rows[k] || seen.touch === true || (!!seen.touch && seen.touch[k] === true);
}
/* #276 A5-PERSIST-14: the row was written by an explicit action (lmBagTouch) not saved yet; for a key an owner keeps
 * beside the store (settings-theme.js _lmHudKeep, the HUD pictures' own keys) */
function lmBagTouched(name: string, k: string): boolean {
    var seen = _lmBagSeen[name];
    return !!seen && (seen.touch === true || (!!seen.touch && seen.touch[k] === true));
}
/** The text a save writes (null: nothing to write). raw: the store as just read; view: this tab's object and
 * rows its rows; merge: the owner's own (the hotkeys), else the flat one: a row this tab changed is its own,
 * another the stored one; a key the stored copy lacks (a version without it) this tab's, unless a removal
 * took it away; a stored key this tab does not know (a newer version's) stays as it is unless this tab
 * retired it. A store that is gone (a Restore in another tab) gets this tab's changed rows only, a damaged
 * one this tab's object. */
function lmBagText(name: string, raw: string | null, viewObj: object, rows: Record<string, string>, merge?: LmBagMerge): LmBagWrite {
    var seen = _lmBagSeen[name];
    /* any plain object: its own keys are read only */
    var view = viewObj as Readonly<Record<string, unknown>>, own = Object.prototype.hasOwnProperty, k: string, i: number;
    if (!seen || (raw === seen.raw && !seen.kept)) {
        var ex = seen && !merge ? seen.extra : null;
        if (!ex) return { text: JSON.stringify(viewObj), kept: false, gone: null, extra: null };
        /* the unknown keys the store holds after this tab's, as the store had them */
        var whole = Object.create(null) as Record<string, unknown>;
        for (k in view) if (own.call(view, k)) whole[k] = view[k];
        for (k in ex) if (!own.call(view, k)) whole[k] = ex[k];
        return { text: JSON.stringify(whole), kept: false, gone: null, extra: ex };
    }
    var stored: Record<string, unknown> | null = null;
    if (raw !== null) {
        var parsed: unknown = null;
        try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
        stored = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
    }
    if (merge) {
        var mw = merge(stored, seen);
        if (stored) mw.base = stored;
        return mw;
    }
    var out = Object.create(null) as Record<string, unknown>, kept = false, n = 0;
    /* the history's view of the write: this tab's keys only (lmBagHistory) */
    var base = Object.create(null) as Record<string, unknown>, obj = Object.create(null) as Record<string, unknown>;
    var gone = stored === null || seen.gone ? Object.create(null) as Record<string, true> : null;
    var keys = Object.keys(view);
    for (i = 0; i < keys.length; i++) {
        k = keys[i];
        var j = rows[k];
        if (stored && own.call(stored, k)) base[k] = stored[k];
        if (lmBagMine(seen, rows, k)) {
            if (j !== undefined) { out[k] = view[k]; n++; }
        } else if (stored && own.call(stored, k)) {
            out[k] = stored[k]; n++;
            if (!kept && JSON.stringify(stored[k]) !== j) kept = true;
        } else if (gone && (stored === null || (seen.gone && seen.gone[k]))) {
            if (j !== undefined) { gone[k] = true; kept = true; }
        } else if (j !== undefined) { out[k] = view[k]; n++; }
        if (own.call(out, k)) obj[k] = out[k];
    }
    /* #212 review (finding 1): a stored key this tab does not know stays, after this tab's keys */
    var extra: Record<string, unknown> | null = null;
    if (stored) {
        for (k in stored) {
            if (!own.call(stored, k) || own.call(view, k) || (seen.drop && seen.drop[k])) continue;
            out[k] = stored[k];
            (extra || (extra = Object.create(null) as Record<string, unknown>))[k] = stored[k];
        }
    }
    /* the keys in this tab's order, as JSON.stringify(view) has them */
    var text = stored === null && !n ? null : JSON.stringify(out);
    var w: LmBagWrite = { text: text, kept: kept, gone: gone, extra: extra };
    if (stored) { w.base = base; w.obj = obj; }
    return w;
}
/* #212 review (finding 5): the settings history of a save (settings-io.js recordHistory): a write that merged another
 * tab's rows records the change from the stored object it was put over to the object written, so an entry's "before"
 * is what was really stored and another tab's rows are no change of this one; any other write this tab's view, as
 * before. */
function lmBagHistory(bag: LmSettingsHistoryBag, w: LmBagWrite, view: object) {
    var io = window.LM && window.LM.settings;
    if (!io || typeof io.recordHistory !== 'function') return;
    if (w.base && w.text !== null) {
        var cur: unknown = w.obj;
        if (!cur) { try { cur = JSON.parse(w.text); } catch (e) { cur = null; } }
        if (cur && typeof cur === 'object') { io.recordHistory(bag, cur, true, w.base); return; }
    }
    io.recordHistory(bag, view, true);
}
/** The rows of a collection (the named HUD and touch layouts), for an owner's merge of lmBagText: stored and view
 * map a row's key to its value (a layout under its name, a field under its own key), storedRows / rows their rows,
 * seen the store as this tab last read or wrote it, tomb the rows this tab deleted this session (key: the row it
 * had then; kept in memory only), touched the rows an explicit action of this save wrote (a Save of a layout, a
 * choice of the active one), which are its own even when they equal what this tab had (a Save of the old content
 * after another tab changed it). A row this tab changed, added or deleted since then is its own; any other row is
 * the stored one, so a row this tab has unchanged that the store lacks was deleted in another tab and stays
 * deleted. A stored row this tab deleted earlier this session that is back unchanged (an older version's whole
 * save) stays deleted too; changed there since, it is the other tab's. The stored rows keep their order, this
 * tab's new ones follow. */
function lmBagMergeRows(stored: Record<string, unknown>, storedRows: Record<string, string>, view: Record<string, unknown>, rows: Record<string, string>, seen: LmBagSeen, tomb: Record<string, string> | null, touched?: ReadonlyArray<string>): Record<string, unknown> {
    var out = Object.create(null) as Record<string, unknown>, sk = Object.keys(stored), vk = Object.keys(view), i, k;
    var mine = function (key: string) { return lmBagMine(seen, rows, key) || (!!touched && touched.indexOf(key) >= 0); };
    for (i = 0; i < sk.length; i++) {
        k = sk[i];
        if (mine(k)) { if (rows[k] !== undefined) out[k] = view[k]; }
        else if (rows[k] !== undefined || !tomb || tomb[k] !== storedRows[k]) out[k] = stored[k];
    }
    for (i = 0; i < vk.length; i++) {
        k = vk[i];
        if (!Object.prototype.hasOwnProperty.call(stored, k) && mine(k)) out[k] = view[k];
    }
    return out;
}
/* The settings export carries these stored keys with the gameplay settings: the configuration of
 * the phone controls, the gamepad and the add-on windows. Configuration only: never game history,
 * statistics, recordings, backups, secrets or plugin code; the exceptions the owner chose (#212,
 * 2026-12-12) are the Director's watch list, the chosen special effect and the Practice bests. type: 'o' an object, 'a' an
 * array, 's' plain text (not JSON; max: its longest length, re: its form); clear: the import removes it when the export has none (it described the settings being
 * replaced). Each module checks the value again when it reads it. need (#212): the fields without which
 * its owner reads the value as empty (the owner's own check, cleanConfig, cleanStore, cleanRadial ...:
 * the feature scripts load on demand, so the registry carries it); an import that lacks one is refused
 * for that key alone, before anything is written, and the device keeps its data. check (#212): the
 * owner's own rule for the whole value, at the import (refused alone as need) and the export; lax: a
 * stored value that does not fit is left out of the export instead of failing it (keys that an export
 * never carried before, so a damaged one never stops the others). entries (#212 review): the owner's rule for
 * each entry of a collection, at the import only (lmTwThemesFit ...): a value with an entry its owner drops is
 * refused for that key alone; the export carries the stored value as before. */
/** @type {LmExportKey[]} */
var LM_EXPORT_KEYS: LmExportKey[] = [
    { key: 'lmPresetUndo', type: 'o', clear: true },
    { key: 'lm-mobile-prefs', type: 'o' },
    { key: 'lmGamepad', type: 'o', need: { map: 'o' }, entries: lmPadMapFits },
    { key: 'lm-mobile-layouts', type: 'o', entries: lmTouchLayoutsFit },
    { key: 'lmHudLayouts', type: 'o', need: { list: 'a' }, entries: lmHudLayoutsFit },
    { key: 'lmThemeWorkshop', type: 'o', need: { themes: 'a' }, entries: lmTwThemesFit },     /* the Theme workshop's saved themes (LMexpress/modules/themeworkshop.js) */
    { key: 'lm-director', type: 'o' },
    { key: 'lm-director-bookmarks', type: 'a', entries: lmMarksFit },
    { key: 'lmPracticeCfg', type: 'o' },
    /* Analytics: the Coach's objectives (LMexpress/modules/analytics.js) */
    { key: 'lmAnalyticsGoals', type: 'o', need: { v: 1 } },
    /* the small tools (LMexpress/modules/smalltools.js): the radial menu's commands and the
     * screenshot options */
    { key: 'lmRadialMenu', type: 'o', need: { items: 'a' }, entries: lmRadialFits },
    /* importOnly: the old skin collections are player profiles now (lmMergeSkinCollections after
     * the import's reload); an older export still brings its skins in, a new one has none */
    { key: 'lmSkinCollections', type: 'o', importOnly: true, need: { items: 'o' } },
    { key: 'lmSmallTools', type: 'o', need: { shot: 'o' } },
    /* the muted notification categories (the read mark and the list filter stay on the device) */
    { key: 'lmNotificationPrefs', type: 'o', only: ['muted'], need: { muted: 'o' } },
    /* Settings > Voice (LMexpress/modules/voice/voice-chat.js): the chat prefix and the speech language */
    { key: 'prefix', type: 's', max: 32 },
    { key: 'lang', type: 's', max: 16, re: /^(?:default|[A-Za-z]{2,3}(?:-[A-Za-z]{2,4})?)$/ },
    /* the Multibox players' profiles (P1..P6, lmMbSlotsPack): profile numbers only, never a
     * connection, a login or a game; an older export has none and the device keeps its own */
    { key: 'lmMbProfileSlots', type: 'o', only: ['v', 'slots'], need: { slots: 'a' }, entries: lmMbSlotsFit },
    /* #212 portability (owner decision 2026-12-12). The Director's watch list (LMexpress/modules/director.js
     * parseWatch: nicks of at most 60 characters, at most 20, read once at its load) */
    { key: 'lm-director-watch', type: 'a', lax: true, check: lmWatchFits },
    /* the special effect chosen in the Shop (shopscript.js; one or two effect names, as
     * application._lmIsSpfxFormatValid): whether this account may use it is checked again when it is
     * read (team-panels.js), so an import never grants one */
    { key: 'isActualUsingSpecialEffectsSkin', type: 's', max: 65, re: /^[A-Za-z0-9_]{1,32}(?:;[A-Za-z0-9_]{1,32})?$/, lax: true },
    /* the Practice bests (practice-sim.js validateStore: { v: 1, best: { arena: record }, hist }): the
     * records and their ghosts; the run history stays on the device */
    { key: 'lmPracticeStore', type: 'o', only: ['v', 'best'], need: { v: 1, best: 'o' }, lax: true, check: lmPracticeBestsFit }
];
/* #212: an imported or stored watch list the Director keeps (parseWatch drops what is not a nick) */
/** @param {unknown} v @returns {boolean} */
function lmWatchFits(v: unknown): boolean {
    return Array.isArray(v) && v.length <= 20 && v.every(function (n) { return typeof n === 'string' && n.trim() !== '' && n.length <= 60; });
}
/* #212 review (finding 2): the owners' rules for a collection's entries, at the import boundary. Each check refuses a
 * value with an entry its owner drops as unusable when it reads the store (themeworkshop.js cleanEntry, hudeditor.js
 * and LMmobile-editor.js cleanStore, smalltools.js cleanRadial, gamepad.js cleanAction, director.js validBookmark,
 * lmMbSlotsPack): written, such an import replaced the saved collection with fewer entries or none (the review's
 * { v: 1, themes: [null] }). The feature scripts load on demand, so the registry carries the rules; settings.js
 * runs each one against its owner's real cleaner. An empty collection is a legitimate replacement; entries the
 * owner only merges (a repeated name) or leaves out past its limit are not refused. */
/** @param {unknown} v @returns {v is Record<string, unknown>} */
function lmIsRec(v: unknown): v is Record<string, unknown> { return !!v && typeof v === 'object' && !Array.isArray(v); }
/* a saved Theme Workshop theme: its id, and a theme with a value the theme schema takes */
/** @param {unknown} v @returns {boolean} */
function lmTwThemesFit(v: unknown): boolean {
    var list = lmIsRec(v) ? v['themes'] : null;
    return Array.isArray(list) && list.every(function (e) {
        if (!lmIsRec(e) || typeof e['id'] !== 'string' || !/^[a-z0-9]{1,24}$/.test(e['id'])) return false;
        var body = e['body'], th = lmIsRec(body) ? body['theme'] : null;
        if (!lmIsRec(th)) return false;
        const t: Record<string, unknown> = th, keys = Object.keys(t);
        return keys.length <= 600 && keys.some(function (k) { return typeof lmThemeValue !== 'function' || lmThemeValue(k, t[k]) !== undefined; });
    });
}
/* a layout name as the HUD editor keeps it (cleanName: not empty once control characters, < > and repeated spaces go) */
/** @param {unknown} n @returns {boolean} */
function lmLayoutNameFits(n: unknown): boolean {
    return typeof n === 'string' && n.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim() !== '';
}
/** @param {unknown} v @returns {boolean} */
function lmHudLayoutsFit(v: unknown): boolean {
    var list = lmIsRec(v) ? v['list'] : null;
    return Array.isArray(list) && list.every(function (l) { return lmIsRec(l) && lmLayoutNameFits(l['name']); });
}
/* the touch controls of LMmobile-editor.js CONTROLS (1: the joystick, a zone with a size); settings.js keeps them equal */
var LM_TOUCH_CONTROL_IDS: Record<string, number> = { joystick: 1, split: 0, feed: 0, x4: 0, x16: 0, multibox: 0, q1: 0, q2: 0, q3: 0, q4: 0, chat: 0, ping: 0, tactical: 0, voiceTactical: 0,
    wave: 0, minimapDraw: 0, autoplay: 0, pause: 0, rewind: 0, forward: 0, zoomIn: 0, zoomOut: 0, freeSpec: 0, respawn: 0, menu: 0 };
/* a number as the editor's num() reads it: a finite number or a numeric string */
/** @param {unknown} v @returns {boolean} */
function lmTouchNum(v: unknown): boolean {
    v = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
    return typeof v === 'number' && isFinite(v);
}
/* one orientation as the editor's cleanLayout keeps it: none (null or absent), or controls of which at least one is kept
 * (a known control with cx and cy, the joystick also w and h); anything else reads as no layout and would replace a saved one */
/** @param {unknown} l @returns {boolean} */
function lmTouchLayoutFits(l: unknown): boolean {
    if (l === null || l === undefined) return true;
    var c = lmIsRec(l) ? l['controls'] : null;
    if (!lmIsRec(c)) return false;
    const ctl: Record<string, unknown> = c;
    return Object.keys(ctl).some(function (id) {
        var e = ctl[id];
        return Object.prototype.hasOwnProperty.call(LM_TOUCH_CONTROL_IDS, id) && lmIsRec(e) && lmTouchNum(e['cx']) && lmTouchNum(e['cy']) &&
            (!LM_TOUCH_CONTROL_IDS[id] || (lmTouchNum(e['w']) && lmTouchNum(e['h'])));
    });
}
/* the named touch layouts the editor keeps (LMmobile-editor.js MAX_NAMED; settings.js keeps them equal) */
var LM_TOUCH_MAX_NAMED = 12;
/* a named layout's name as the editor's cleanName keeps it (at most 24 characters, no __proto__ / constructor / prototype), or null */
/** @param {string} k @returns {string | null} */
function lmTouchLayoutName(k: string): string | null {
    var n = k.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
    return !n || n.length > 24 || n === '__proto__' || n === 'constructor' || n === 'prototype' ? null : n;
}
/* the named touch layouts as the editor's cleanStore keeps every one of them (#212 F04): at most 12, a name it keeps
 * that no other entry also cleans to, and each orientation kept; the current layout too (#212 F06): none (absent or null,
 * an orientation null: the default controls) or an object whose every orientation the editor keeps */
/** @param {unknown} v @returns {boolean} */
function lmTouchLayoutsFit(v: unknown): boolean {
    if (!lmIsRec(v)) return false;
    var cur = v['current'];
    if (cur !== undefined && cur !== null && (!lmIsRec(cur) || !lmTouchLayoutFits(cur['landscape']) || !lmTouchLayoutFits(cur['portrait']))) return false;
    var named = v['named'];
    if (named === undefined) return true;
    if (!lmIsRec(named)) return false;
    const nm: Record<string, unknown> = named, keys = Object.keys(nm), seen: Record<string, number> = {};
    return keys.length <= LM_TOUCH_MAX_NAMED && keys.every(function (k) {
        var n = lmTouchLayoutName(k), e = nm[k];
        if (n === null || !lmIsRec(e)) return false;
        if (Object.prototype.hasOwnProperty.call(seen, n)) return false;
        seen[n] = 1;
        return lmTouchLayoutFits(e['landscape']) && lmTouchLayoutFits(e['portrait']);
    });
}
/* how many named layouts of a set the editor's cleanStore keeps when it has room (#212 F03): the entries that are objects
 * under a name it keeps, the first of the names that clean to one; a set over LM_TOUCH_MAX_NAMED loses the rest */
/** @param {unknown} named @returns {number} */
function lmTouchNamedKept(named: unknown): number {
    if (!lmIsRec(named)) return 0;
    const nm: Record<string, unknown> = named, seen: Record<string, number> = {};
    var kept = 0;
    Object.keys(nm).forEach(function (k) {
        var n = lmTouchLayoutName(k);
        if (n === null || !lmIsRec(nm[k]) || Object.prototype.hasOwnProperty.call(seen, n)) return;
        seen[n] = 1;
        kept++;
    });
    return kept;
}
/* the radial menu's commands: hotkey ids, never the ring itself */
/** @param {unknown} v @returns {boolean} */
function lmRadialFits(v: unknown): boolean {
    var items = lmIsRec(v) ? v['items'] : null;
    return Array.isArray(items) && items.every(function (id) { return typeof id === 'string' && /^hk-[A-Za-z0-9_-]{1,40}$/.test(id) && id !== 'hk-radialMenu'; });
}
/* the gamepad buttons: an action gamepad.js cleanAction stores (an older version's own action names too) */
/** @param {unknown} v @returns {boolean} */
function lmPadMapFits(v: unknown): boolean {
    var map = lmIsRec(v) ? v['map'] : null;
    if (!lmIsRec(map)) return false;
    const m: Record<string, unknown> = map, old = { split: 1, feed: 1, doubleSplit: 1, split16: 1, multiboxSwap: 1, respawn: 1 };
    return Object.keys(m).every(function (k) {
        var a = m[k];
        return typeof a === 'string' && (a === 'none' || a === 'menu' || Object.prototype.hasOwnProperty.call(old, a) || /^hk-[A-Za-z0-9_-]{1,40}$/.test(a));
    });
}
/* the Director's bookmarks (director.js validBookmark: a place, a zoom of 0 or 0.01 to 40, an orientation 0 to 3) */
/** @param {unknown} v @returns {boolean} */
function lmMarksFit(v: unknown): boolean {
    var fin = function (x: unknown): x is number { return typeof x === 'number' && isFinite(x); };
    return Array.isArray(v) && v.every(function (b) {
        if (!lmIsRec(b) || !fin(b['x']) || !fin(b['y']) || Math.abs(b['x']) > 1e6 || Math.abs(b['y']) > 1e6) return false;
        var z = b['zoom'] == null ? 0 : b['zoom'], r = b['vnr'];
        return fin(z) && (z === 0 || (z >= 0.01 && z <= 40)) && (r == null || r === 0 || r === 1 || r === 2 || r === 3);
    });
}
/* the Multibox players' profiles: a profile's place (a whole number below 1000) or none */
/** @param {unknown} v @returns {boolean} */
function lmMbSlotsFit(v: unknown): boolean {
    var slots = lmIsRec(v) ? v['slots'] : null;
    return Array.isArray(slots) && slots.every(function (x) { return x === null || (typeof x === 'number' && x >= 0 && x < 1000 && x === Math.floor(x)); });
}
/* #212: Practice bests whose every record validateStore keeps (a score and a time; at most 24) */
/** @param {unknown} v @returns {boolean} */
function lmPracticeBestsFit(v: unknown): boolean {
    var best = v && typeof v === 'object' ? (v as Record<string, unknown>)['best'] : null;
    if (!best || typeof best !== 'object' || Array.isArray(best)) return false;
    var keys = Object.keys(best);
    return keys.length <= 24 && keys.every(function (k) {
        var b = (best as Record<string, unknown>)[k];
        if (!b || typeof b !== 'object' || Array.isArray(b)) return false;
        var s = (b as Record<string, unknown>)['s'], t = (b as Record<string, unknown>)['t'];
        return typeof s === 'number' && isFinite(s) && s >= 0 && s <= 1e7 && typeof t === 'number' && isFinite(t) && t >= 0;
    });
}
/* The profile of each Multibox player, kept as 'lmMbProfileSlots': { v: 1, slots: [P1, P2 ... P6] },
 * a profile's place in the profile list or null (none chosen). The players have no other identity
 * than their slot and the profiles none than their place (the list only grows or shrinks at its
 * end: a lower profile count moves the last ones aside and a higher one brings them back there).
 * Preferences only: no socket, life, mass or generation, and loading it opens nothing. P1 and P2
 * are also the saved pair (ogarioSelectedProfile / ogarioSelectedOldProfile) older versions read. */
/** @param {unknown} slots @returns {{ v: number, slots: (number | null)[] }} */
function lmMbSlotsPack(slots: unknown): { v: number, slots: (number | null)[] } {
    var max = typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6, out = [], last = 0, i, v;
    for (i = 0; i < max; i++) {
        v = Array.isArray(slots) ? slots[i] : null;
        v = typeof v === 'number' && v >= 0 && v < 1000 && v === Math.floor(v) ? v : null;
        out.push(v);
        if (v !== null) last = i + 1;
    }
    return { v: 1, slots: out.slice(0, last) };
}
/* the stored value (any value) as the slots (P1 at 0), each a profile of the n there are or null;
 * null when nothing usable is stored (none yet: the saved pair is P1 / P2) */
/** @param {unknown} raw the stored value (JSON boundary, checked below) @param {number} n the profile count @returns {(ProfileId | null)[] | null} */
function lmMbSlotsRead(raw: unknown, n: number): (ProfileId | null)[] | null {
    if (!raw || typeof raw !== 'object' || !Array.isArray((raw as {slots: unknown[]}).slots)) return null;
    var s = lmMbSlotsPack((raw as {slots: unknown[]}).slots).slots;
    /* a null place compares as 0 (below n) and stays null */
    for (var i = 0; i < s.length; i++) if (!(/** @type {number} */ ((s[i]) as number) < n)) s[i] = null;
    /* each one a profile of the n there are (or null) */
    return /** @type {(ProfileId | null)[]} */ ((s) as (ProfileId | null)[]);
}
/** @param {LmExportKey} e @param {unknown} v @returns {boolean} */
function lmExportFits(e: LmExportKey, v: unknown): boolean {
    if (e.type === 's') return typeof v === 'string' && v.length <= e.max && (!e.re || e.re.test(v));
    return e.type === 'a' ? Array.isArray(v) : !!v && typeof v === 'object' && !Array.isArray(v);
}
/* an imported value fits its key and has the fields its owner needs (LM_EXPORT_KEYS need, #212) */
/** @param {LmExportKey} e @param {unknown} v the imported value (JSON boundary) @returns {boolean} */
function lmImportFits(e: LmExportKey, v: unknown): boolean {
    if (!lmExportFits(e, v) || (e.check && !e.check(v)) || (e.entries && !e.entries(v))) return false;
    var need = e.need;
    if (!need) return true;
    return Object.keys(need).every(function (f) {
        var w = need![f], x = (v as Record<string, unknown>)[f];
        return w === 'a' ? Array.isArray(x) : w === 'o' ? !!x && typeof x === 'object' && !Array.isArray(x) : x === w;
    });
}
/** @param {LmExportKey} e @param {unknown} v a value lmExportFits took (JSON boundary: parsed storage or import) @returns {unknown} */
function lmExportPick(e: LmExportKey, v: unknown): unknown {
    if (!e.only) return v;
    /** @type {Record<string, unknown>} */
    var out: Record<string, unknown> = {};
    e.only.forEach(function (f) { if (Object.prototype.hasOwnProperty.call(v, f)) out[f] = (v as Record<string, unknown>)[f]; });
    return out;
}
/* the registered keys found in storage ls, as { key: value } */
/** @param {Storage} ls @param {boolean} [strict] @returns {Record<string, unknown>} */
function lmExportExtras(ls: Pick<Storage, 'getItem'>, strict?: boolean): Record<string, unknown> {
    /** @type {Record<string, unknown>} */
    var out: Record<string, unknown> = {};
    LM_EXPORT_KEYS.forEach(function (e) {
        if (e.importOnly) return;
        try {
            var raw = ls.getItem(e.key);
            var v = e.type === 's' ? raw : JSON.parse(raw || 'null');
            if (lmExportFits(e, v) && (!e.check || e.check(v))) out[e.key] = lmExportPick(e, v);
            else if (strict && raw !== null && !e.lax) throw new Error('Invalid stored export value');
        } catch (err) { if (strict && !e.lax) throw err; }
    });
    return out;
}
/* writes the registered keys of an import through set(key, text) / remove(key) (the import's
 * transaction); step(key) names the key being written, for the error message; get(key) reads the
 * stored text (default localStorage) for the keys exported in part */
/**
 * @param {LmStoredSettings} src the parsed import
 * @param {(key: string, text: string) => void} set
 * @param {(key: string) => void} remove
 * @param {(key: string) => void} [step]
 * @param {(key: string) => string | null} [get]
 */
function lmImportExtras(src: LmStoredSettings, set: (key: string, text: string) => void, remove: (key: string) => void, step?: (key: string) => void, get?: (key: string) => string | null) {
    LM_EXPORT_KEYS.forEach(function (e) {
        if (step) step(e.key);
        var v = Object.prototype.hasOwnProperty.call(src, e.key) ? src[e.key] : undefined;
        /* a value its owner would read as empty is refused (need): this key stays as it is */
        if (lmImportFits(e, v)) {
            /* in part: the imported fields over this device's value (its other fields stay) */
            if (e.only) {
                var cur = null;
                // Read failures must abort the owning transaction, not erase unexported fields.
                var raw = get ? get(e.key) : (window.lmStore || window.localStorage).getItem(e.key);
                try { cur = JSON.parse(raw || 'null'); } catch (err) { }
                v = Object.assign(lmExportFits(e, cur) ? cur : {}, lmExportPick(e, v));
            }
            set(e.key, e.type === 's' ? v as string : JSON.stringify(v));
        } else if (e.clear) remove(e.key);
    });
}
/* The move of the old Skin collections window
 * (lmSkinCollections: folders, tags and favourites of skin links) into the profiles. The fav field
 * that profiles saved with the removed favourite stars may still have is ignored and dropped at the
 * load (loadProfiles). */
/* a skin link as it is compared: trimmed, not too long, printable */
/** @param {string | null | undefined} u @returns {string} */
function lmSkinLinkKey(u: string | null | undefined): string {
    if (typeof u !== 'string') return '';
    u = u.trim();
    return u && u.length <= 600 && !/[\u0000-\u001f\u007f<>"]/.test(u) ? u : '';
}
/* a profile that holds nothing of the player's: no skin, no clan tag, its default name */
/** @param {LmPlayerProfile | null | undefined} p @returns {boolean} */
function lmProfileUnused(p: LmPlayerProfile | null | undefined): boolean {
    return !!p && typeof p === 'object' && p.skinURL === '' && !p.clanTag &&
        (p.nick === '' || /^Profile #\d+$/.test(p.nick));
}
/* The skin links kept in the old Skin collections (raw: the parsed lmSkinCollections, any value)
 * into the player profiles (list) and the hidden ones (extra: ogarioPlayerProfilesExtra, the
 * profiles above the profile count). A link no profile has becomes a profile: an unused one of the
 * list first (not those in keep: the selected ones), else a new hidden one; its folder or first tag
 * is its nick, else the default one; the old favourites get the visible profiles first. Folders,
 * tags and favourite marks go. list and extra change in place; running it again adds nothing.
 * Returns { added, hidden }. */
/**
 * @param {unknown} raw the parsed lmSkinCollections (JSON boundary, checked below)
 * @param {LmPlayerProfile[]} list
 * @param {LmPlayerProfile[]} extra
 * @param {(number | null)[]} keep (null: a Multibox slot without a profile)
 * @param {string} color
 * @returns {{ added: number, hidden: number }}
 */
function lmMergeSkinCollections(raw: unknown, list: LmPlayerProfile[], extra: LmPlayerProfile[], keep: (number | null)[], color: string): { added: number, hidden: number } {
    var res = { added: 0, hidden: 0 };
    /** @param {object} o @param {string} k */
    var own = function (o: object, k: string) { return Object.prototype.hasOwnProperty.call(o, k); };
    var items = raw && typeof raw === 'object' && (raw as Record<string, unknown>)['items'] && typeof (raw as Record<string, unknown>)['items'] === 'object' && !Array.isArray((raw as Record<string, unknown>)['items']) ? (raw as Record<string, unknown>)['items'] : null;
    if (!items || !Array.isArray(list) || !Array.isArray(extra)) return res;
    if (!Array.isArray(keep)) keep = [];
    var at = /** @type {Record<string, LmPlayerProfile>} */ (({}) as Record<string, LmPlayerProfile>), free = /** @type {number[]} */ (([]) as number[]), todo = /** @type {{ url: string, it: LmOldSkinItem, fav: boolean, n: number }[]} */ (([]) as { url: string, it: LmOldSkinItem, fav: boolean, n: number }[]);
    list.concat(extra).forEach(function (p) {
        var k = p && typeof p === 'object' ? lmSkinLinkKey(p.skinURL) : '';
        if (k && !own(at, k)) at[k] = p;
    });
    list.forEach(function (p, i) { if (keep.indexOf(i) < 0 && lmProfileUnused(p)) free.push(i); });
    /** @param {LmOldSkinItem} it */
    var name = function (it: LmOldSkinItem) {
        var n = typeof it.f === 'string' && it.f.trim() ? it.f : Array.isArray(it.t) && typeof it.t[0] === 'string' ? it.t[0] : '';
        return n.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 15);
    };
    /* the old window kept at most 500 */
    Object.keys(items as object).slice(0, 500).forEach(function (k, n) {
        var url = lmSkinLinkKey(k), it = (items as Record<string, unknown>)[k];
        if (url && it && typeof it === 'object' && !Array.isArray(it)) todo.push({ url: url, it: it as LmOldSkinItem, fav: (it as LmOldSkinItem).s === true, n: n });
    });
    /* the favourites first: they get the visible profiles */
    todo.sort(function (a, b) { return (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || a.n - b.n; });
    todo.forEach(function (x) {
        var p = own(at, x.url) ? at[x.url] : null;
        if (p) return;
        /* free.length checked */
        var slot = free.length ? /** @type {number} */ ((free.shift()) as number) : -1, nick = name(x.it);
        if (slot >= 0) p = list[slot];
        else { p = { nick: '', clanTag: '', skinURL: '', color: color }; extra.push(p); res.hidden++; }
        p.nick = nick || 'Profile #' + (slot >= 0 ? slot + 1 : list.length + extra.length);
        p.skinURL = x.url;
        at[x.url] = p;
        res.added++;
    });
    return res;
}
/* ─── §3.3 profiles — Player Profile Storage ─── */
/** @type {LmPlayerProfile[]} */
var profiles: LmPlayerProfile[] = [];
var ogarcopythelb = {
    nick: 'I<3Legendmod',
    clanTag: '?',
    skinURL: '',
    color: defaultSettings.mainColor
};


var lang = (window.LMi18n && window.LMi18n.lang()) || 'en';
userLanguage = window.navigator.language || window.navigator.userLanguage;
/* The labels in the language chosen in Choose Language (localStorage 'languagemod'), English under them
 * for any label not translated yet. Quick chat commands (comm0..comm50) are sent to teammates: they stay
 * English in every language but Polish (settings.json has them so). */
/** @param {string} [code] @returns {Record<string, string>} */
function _lmBuildLabels(code?: string): Record<string, string> {
    return window.LMi18n ? window.LMi18n.prefixed('settings.', code || lang) : {};
}
window._lmBuildLabels = _lmBuildLabels;
var textLanguage = _lmBuildLabels(lang);
if (!textLanguage) textLanguage = displayText['en'] || {};
displayText[lang] = textLanguage;
/* Expose textLanguage globally so hotkeysCommand.js (loaded as a separate <script>) and the modules can
 * read the labels. A language change updates this same object (rows built later, hotkey names and
 * tooltips read it anew); the rows already built are renamed by the handlers below. */
window.textLanguage = textLanguage;
if (window.LMi18n) window.LMi18n.onChange(/** @param {string} code */ function (code: string) {
    var fresh = _lmBuildLabels(code), k;
    for (k in fresh) if (fresh.hasOwnProperty(k) && !/^comm\d+$/.test(k)) textLanguage[k] = fresh[k];
    lang = code;
});
/* Choose Language: the Theme tab rows take the new names at once, each by its own setting (its colour,
 * font, list, field or slider id); LMexpress/utils/LanguagePackHandler.js named them by row position, which
 * gave rows the names of other settings. */
if (window.LMi18n) window.LMi18n.onChange(function () {
    if (typeof $ !== 'function') return;
    /* a name written with ": " before its value keeps it (Theme > HUD text size lost it) */
    /** @param {Element} el @param {string} s */
    var name = function (el: Element, s: string) {
        /* nodeType 3: a text node, its nodeValue is its text */
        for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && /\S/.test(/** @type {string} */ ((n.nodeValue) as string))) { n.nodeValue = /:\s*$/.test(/** @type {string} */ ((n.nodeValue) as string)) && !/:\s*$/.test(s) ? s + ': ' : s; return; }
        el.insertBefore(document.createTextNode(s), el.firstChild);
    };
    $('#theme .color-box, #theme .font-box, #theme .preset-box, #theme .input-box, #theme .slider-box, #theme .lm-theme-switch').each(/** @this {HTMLElement} */ function (this: HTMLElement) {
        var t = this.querySelector('.title-box, .value-label, .lm-theme-switch-name'), f = this.querySelector('input[id], select[id]');
        if (!t || !f || t.hasAttribute('data-i18n')) return;
        var s = textLanguage[f.id.replace(/-slider$/, '')];
        if (typeof s === 'string' && s) name(t, s);
    });
    /* the rest of the Settings tab that is not a switch, slider or heading (renamed below by
     * data-lm-key): the text fields and lists with a name (Hide chat messages containing, Snapped
     * directions), the notes, the search box; they kept the language the menu
     * was built in until a reload */
    /** @param {string} k */
    var own = function (k: string) { var s = k && textLanguage[k]; return typeof s === 'string' && s ? s : ''; };
    $('#og-options .options-box .input-box').each(/** @this {HTMLElement} */ function (this: HTMLElement) {
        var t = this.querySelector('.title-box'), f = this.querySelector('input[id], select[id]'), s;
        if (t && f && !t.hasAttribute('data-i18n') && (s = own(f.id.replace(/-select$/, '')))) name(t, s);
    });
    if (window.lmT) $('#lm-settings-search').attr('placeholder', '\uD83D\uDD0D ' + window.lmT('searchSettings'));
    /* the "Needs: ..." / "Not available on this server" notes under the rows */
    if (window.application && typeof application._lmDepRefresh === 'function') application._lmDepRefresh();
});
/* Choose Language: the Settings tab's switches, sliders and section headings take the new names at once
 * (they kept the language they were built in until a reload, and the language pack handler's English
 * replacements stayed after a switch back). Only rows built from their own setting's name carry
 * data-lm-key (addOptions, addOptionTo, addSliderBox); the text before the switch or the ": " stays. */
if (window.LMi18n) window.LMi18n.onChange(function () {
    var root = document.getElementById('og-options');
    if (!root) return;
    var rows = root.querySelectorAll('[data-lm-key]');
    for (var i = 0; i < rows.length; i++) {
        /* the rows were found by [data-lm-key] */
        var s = textLanguage[/** @type {string} */ ((rows[i].getAttribute('data-lm-key')) as string)];
        if (typeof s !== 'string' || !s || s.indexOf('<') >= 0) continue;
        /* nodeType 3: a text node, its nodeValue is its text; the pattern matches every text */
        for (var n = rows[i].firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && /\S/.test(/** @type {string} */ ((n.nodeValue) as string))) {
            var m = /** @type {RegExpExecArray} */ ((/^(\s*)[\s\S]*?(\s*:?\s*)$/.exec(/** @type {string} */ ((n.nodeValue) as string))) as RegExpExecArray);
            n.nodeValue = m[1] + s + m[2];
            break;
        }
    }
});

defineChatCommand();
function defineChatCommand() {
    window.chatCommand = {
        comm0: textLanguage['comm0'],
        comm1: textLanguage['comm1'],
        comm2: textLanguage['comm2'],
        comm3: textLanguage['comm3'],
        comm4: textLanguage['comm4'],
        comm5: textLanguage['comm5'],
        comm6: textLanguage['comm6'],
        comm7: textLanguage['comm7'],
        comm8: textLanguage['comm8'],
        comm9: textLanguage['comm9'],
        comm10: textLanguage['comm10'],
        comm11: textLanguage['comm11'],
        comm12: textLanguage['comm12'],
        comm13: textLanguage['comm13'],
        comm14: textLanguage['comm14'],
        comm15: textLanguage['comm15'],
        comm16: textLanguage['comm16'],
        comm17: textLanguage['comm17'],
        comm18: textLanguage['comm18'],
        comm19: textLanguage['comm19'],
        comm20: textLanguage['comm20'],
        comm21: textLanguage['comm21'],
        comm22: textLanguage['comm22'],
        comm23: textLanguage['comm23'],
        comm24: textLanguage['comm24'],
        comm25: textLanguage['comm25'],
        comm26: textLanguage['comm26'],
        comm27: textLanguage['comm27'],
        comm28: textLanguage['comm28'],
        comm29: textLanguage['comm29'],
        comm30: textLanguage['comm30'],
        comm31: textLanguage['comm31'],
        comm32: textLanguage['comm32'],
        comm33: textLanguage['comm33'],
        comm34: textLanguage['comm34'],
        comm35: textLanguage['comm35'],
        comm36: textLanguage['comm36'],
        comm37: textLanguage['comm37'],
        comm38: textLanguage['comm38'],
        comm39: textLanguage['comm39'],
        comm40: textLanguage['comm40'],
        comm41: textLanguage['comm41'],
        comm42: textLanguage['comm42'],
        comm43: textLanguage['comm43'],
        comm44: textLanguage['comm44'],
        comm45: textLanguage['comm45'],
        comm46: textLanguage['comm46'],
        comm47: textLanguage['comm47'],
        comm48: textLanguage['comm48'],
        comm49: textLanguage['comm49'],
        comm50: textLanguage['comm50']
    }
}
/* The first entry of the FB friends list (LM.fbOnline) with this id, as list.find(e => e.id === id),
 * from an index made once per list: opcode 5 builds a new list, a reset empties it, so the index is
 * made again when the list or its length changes. Leaderboard and cell records asked with a scan each. */
/** @type {{ list: ArrayLike<LmFbFriend> | null, n: number, map: Map<unknown, LmFbFriend> | null }} */
var _lmFbIdx: { list: ArrayLike<LmFbFriend> | null, n: number, map: Map<unknown, LmFbFriend> | null } = { list: null, n: -1, map: null };
/** @param {ArrayLike<LmFbFriend> | null | undefined} list @param {unknown} id @returns {LmFbFriend | undefined} */
function _lmFbFriend(list: ArrayLike<LmFbFriend> | null | undefined, id: unknown): LmFbFriend | undefined {
    if (!list || !list.length || id !== id) return undefined;
    var x = _lmFbIdx;
    if (x.list !== list || x.n !== list.length) {
        var m = new Map();
        for (var i = 0; i < list.length; i++) if (list[i] && !m.has(list[i].id)) m.set(list[i].id, list[i]);
        x.list = list;
        x.n = list.length;
        x.map = m;
    }
    /* made above whenever the list or its length changed */
    return /** @type {Map<unknown, LmFbFriend>} */ ((x.map) as Map<unknown, LmFbFriend>).get(id);
}
//var thelegendmodproject = function(t, e, i) {
window._lmCore_map_settings = true;
