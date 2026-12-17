// @ts-check
/* theme-presets.js — Theme presets, defaultSettings, LM_THEME_SCHEMA, the Expanding Land teams board (its Teams state and chat helpers: world/el-teams.js; the death FX: render/render-pixi-deathfx.js).
 * Extracted from LMexpress/engine/ogario.v4.js (L21966-L24324).
 */
window.playerCellsId = [];
/* core.registerSkin's skins by name: a map (a name such as "length" threw on an Array) */
window.customskinsarray = Object.create(null);
function LowerCase(str: string): string {
    return str.toLowerCase();
}
window.tempAnimatedCoolArray = [];
var legendflags = ["author of agar.io", "author of lm", "yugoslavia", "virgil", "vaseline", "the hood", "targaryen", "tajikistan", "slovakia", "sherbert", "scott", "peter", "pepsi", "nose", "nivea", "legend mod", "legend clan", "kennedy", "kayo", "john", "israel", "illuminati", "heisenberg", "gordon", "eye of sauron", "dollar", "coca cola", "brian", "bread", "beavis", "bart", "baghdadi", "alaska", "alan", "8 ball",
    "zelda", "yoda", "west wood", "weed girl", "vendetta", "taco cat", "sonic", "scar anime", "real moon", "real mars", "morgana", "monster energy", "melting moon", "mario", "luigi", "hard panda",
    "grey monster", "fantasy girl", "doraemon", "darth vader", "color pandas", "color pandas", "color lion", "chemical soldier", "cheating girl", "black sphere", "asiatic", "angry cat", "angry bear",
    "america shield", "jesse pinkman", "walter white", "argentina", "belarus", "cambodia", "isis", "jamaica", "mexico", "pakistan", "poland", "scotland", "somalia", "spain", "sweden", "switzerland", "thailand",
    "venezuela", "2ch", "4chan", "8ch", "9gag", "cameron", "irs", "receita-federal", "9gag", "agario-candle", "australia", "austria", "ayy-lmao", "bait", "bangladesh", "belgium", "berlusconi", "blatter", "boris", "bosnia",
    "botswana", "brazil", "bulgaria", "bush", "byzantium", "cambodia", "canada", "chavez", "chile", "china", "cia", "clinton", "confederate", "croatia", "cuba", "denmark", "dilma", "earth", "estonia", "european-union", "facebook",
    "facepunch", "feminism", "fidel", "finland", "france", "french-kingdom", "german-empire", "germany", "greece", "hillary", "hollande", "hungary", "imperial-japan", "india", "indiana", "iran", "iraq", "ireland", "italy", "jamaica",
    "japan", "kc", "kim-jong-un", "latvia", "lithuania", "luxembourg", "maldivas", "mars", "matriarchy", "merkel", "mexico", "nasa", "netherlands", "nigeria", "north-korea", "norway", "obama", "origin", "pakistan", "palin",
    "patriarchy", "peru", "pewdiepie", "piccolo", "pokerface", "portugal", "prodota", "prussia", "putin", "qing-dynasty", "quebec", "queen", "reddit", "romania", "mistik"
];
var emoticonicons = {
    ':)': 'smile.svg',
    ';)': 'wink.svg',
    '=)': 'smirk.svg',
    ':D': 'grin.svg',
    'X-D': 'xgrin.svg',
    '=D': 'joy.svg',
    ':(': 'sad.svg',
    ';(': 'cry.svg',
    ':P': 'tongue.svg',
    ';P': 'tonguew.svg',
    ':*': 'kiss.svg',
    '$)': 'smileh.svg',
    '<3': 'heart.svg',
    '8=)': 'cool.svg',
    ':o': 'astonished.svg',
    '(:|': 'sweat.svg',
    ':|': 'neutral.svg',
    ':\\': 'unamused.svg',
    ':@': 'pouting.svg',
    '|-)': 'sleep.svg',
    '^_^': 'relaxed.svg',
    '-_-': 'expressionless.svg',
    '$_$': 'money.svg',
    'O:)': 'angel.svg',
    '3:)': 'devil.svg',
    '(poop)': 'poo.svg',
    '(fuck)': 'finger.svg',
    '(clap)': 'clap.svg',
    '(ok)': 'ok.svg',
    '(victory)': 'victory.svg',
    '(y)': 'thumb.svg',
    '(n)': 'thumbd.svg',
    '(angry)': 'newangry.svg',
    '(clown)': 'newclown.svg',
    '(crazy)': 'newcrazy.svg',
    '(devil)': 'newdevil.svg',
    '(devil2)': 'newdevil2.svg',
    '(fb)': 'newfb.svg',
    '(google)': 'newgplus.svg',
    '(ghost)': 'newghost.svg',
    '(heel)': 'newheel.svg',
    '(kiss)': 'newkiss.svg',
    '(lipstick)': 'newlipstick.svg',
    '(teacher)': 'newteacher.svg',
    '(together)': 'newtogether.svg',
    '(toothy)': 'newtoothy.svg',
    '(baby)': 'newbaby.svg',
    '(wow)': 'newwow.svg'
}
/* Settings, theme and hotkey labels: the "settings." texts of developers/i18n/src/settings.json
 * (languages/lm-<code>.js). displayText.en is the English set: the fallback of _lmMenuText.
 * textLanguage (below) is the chosen language. */
var displayText: Record<string, Record<string, string>> = { en: window.LMi18n ? window.LMi18n.prefixed('settings.', 'en') : {} };
var themePresets = {
    legendv2: {
        name: 'Legend v2',
        darkTheme: true,
        mainColor: '#01d9cc',
        bgColor: '#000a11',
        bordersColor: '#01d9cc',
        gridColor: '#00243e',
        sectorsColor: '#00243e',
        namesColor: '#ffffff',
        namesStrokeColor: '#000000',
        massColor: '#ffffff',
        massStrokeColor: '#000000',
        virusColor: '#002f52',
        virusStrokeColor: '#00b9e8',
        virusGlowColor: '#fff',
        mVirusColor: '#ce6363',
        mVirusStrokeColor: '#b95959',
        foodColor: '#5000ff',
        teammatesIndColor: '#ffffff',
        cursorTrackingColor: '#ffffff',
        splitRangeColor: '#ffffff',
        enemyBSTEDColor: '#8000ff', //Sonia2
        enemyBTSTEColor: '#8000ff',
        enemyEqualColor: '#FFDC00',
        enemyBSTEColor: '#BE00FF', //Sonia2
        enemyBColor: '#FF0A00', //Sonia2
        enemySColor: '#00C8FF', //Sonia2
        enemySSTEColor: '#048245', //Sonia2
        enemySSTEDColor: '#64FF00', //Sonia2
        safeAreaColor: '#ffffff',
        dangerAreaColor: '#bf00aa',
        namesFont: 'ubuntu-bold',
        massFont: 'ubuntu-bold',
        sectorsFont: 'ubuntu',
        namesScale: 1,
        massScale: 3,
        foodSize: 5,
        bordersWidth: 40,
        sectorsWidth: 40,
        sectorsFontSize: 1200,
        cellsAlpha: 1,
        skinsAlpha: 1,
        virusAlpha: 0.25,
        textAlpha: 1,
        backgroundAlpha: 0.6,
        virusStrokeSize: 20,
        virusGlowSize: 14,
        cursorTrackingSize: 2,
        rainbowMapBordersSpeed: 1,
        borderGlowSize: 14,
        graphics: 'high',
        indicators: 'normal',
        menuMainColor: '#01d9cc',
        menuBtnTextColor: '#ffffff',
        menuPanelColor: '#00243e',
        menuPanelColor2: '#002f52',
        menuTextColor: '#ffffff',
        menuTextColor2: '#8096a7',
        btn1Color: '#018cf6',
        btn1Color2: '#0176ce',
        btn2Color: '#00b9e8',
        btn2Color2: '#0099c0',
        btn3Color: '#8d5fe6',
        btn3Color2: '#814ee3',
        btn4Color: '#bf00aa',
        btn4Color2: '#a80096',
        menuBg: 'https://www.legendmod.ml/LMexpress/assets/icons/static/img/pattern.png',
        menuOpacity: 0.96,
        hudMainColor: '#01d9cc',
        hudColor: 'rgba(0,0,0,0.4)',
        hudTextColor: '#ffffff',
        statsHudColor: '#ffffff',
        timeHudColor: '#01d9cc',
        top5MassColor: '#bf00aa',
        lbMeColor: '#bf00aa',
        lbTeammateColor: '#018cf6', //is a crack for delta
        lbTeammateColor2: '#018cf6',
        hudFont: 'ubuntu-bold',
        hudScale: 1,
        messageColor: 'rgba(0,0,0,0.4)',
        messageTextColor: '#ffffff',
        messageTimeColor: '#018cf6',
        messageNickColor: '#01d9cc',
        commandsColor: 'rgba(191,0,170,0.9)',
        commandsTextColor: '#ffffff',
        commandsTimeColor: '#bf00aa',
        commandsNickColor: '#ffffff',
        chatBoxColor: 'rgba(0,0,0,0.4)',
        chatScale: 1,
    chatTextScale: 1,
        miniMapSectorsColor: '#ffffff',
        miniMapSectorColor: '#01d9cc',
        miniMapGuidesColor: '#bf00aa',
        miniMapNickColor: '#ffffff',
        miniMapNickStrokeColor: '#000000',
        miniMapMyCellColor: '#ffffff',
        miniMapMyCellStrokeColor: '#bf00aa',
        miniMapTeammatesColor: '#01d9cc',
        miniMapDeathLocationColor: '#bf00aa',
        miniMapFont: 'ubuntu-bold',
        miniMapNickFont: 'ubuntu-bold',
        miniMapWidth: 240,
        miniMapSectorsOpacity: 0.1,
        miniMapNickSize: 11,
        miniMapNickStrokeSize: 2,
        miniMapMyCellSize: 7.5,
        miniMapMyCellStrokeSize: 4,
        miniMapTeammatesSize: 5.5,
        customBackground: '',
        customCursor: 'https://www.legendmod.ml/LMexpress/assets/cursors/cursor_02.cur'
    },
    legendv1: {
        name: 'Legend v1',
        darkTheme: true,
        mainColor: '#ff7800',
        bgColor: '#111111',
        bordersColor: '#ff7800',
        gridColor: '#292929',
        sectorsColor: '#292929',
        namesColor: '#ffffff',
        namesStrokeColor: '#000000',
        massColor: '#ffffff',
        massStrokeColor: '#000000',
        virusColor: '#666666',
        virusStrokeColor: '#666666',
        mVirusColor: '#ce6363',
        mVirusStrokeColor: '#b95959',
        foodColor: '#e16400',
        hudMainColor: '#ff7800',
        statsHudColor: '#ff7800',
        top5MassColor: '#ff7800',
        timeHudColor: '#ff7800',
        messageNickColor: '#ff7800',
        commandsColor: 'rgba(255,120,0,0.9)',
        commandsTimeColor: '#ff7800',
        commandsTextColor: '#ffffff',
        miniMapSectorsColor: '#ffffff',
        miniMapSectorColor: '#ff7800',
        miniMapGuidesColor: '#ff7800',
        miniMapMyCellColor: '#ffffff',
        miniMapMyCellStrokeColor: '#ff7800',
        miniMapTeammatesColor: '#ff7800',
        miniMapDeathLocationColor: '#ff7800',
        miniMapSectorsOpacity: 0.1
    },
    legendoriginal: {
        name: 'Legend Original',
        darkTheme: true,
        mainColor: '#b5a642',
        bgColor: '#000000',
        bordersColor: '#b5a642',
        gridColor: '#111111',
        sectorsColor: '#111111',
        namesColor: '#ffffff',
        namesStrokeColor: '#000000',
        massColor: '#ffffff',
        massStrokeColor: '#000000',
        virusColor: '#666666',
        virusStrokeColor: '#666666',
        mVirusColor: '#ce6363',
        mVirusStrokeColor: '#b95959',
        foodColor: '#998c36',
        hudMainColor: '#b5a642',
        statsHudColor: '#b5a642',
        top5MassColor: '#b5a642',
        timeHudColor: '#b5a642',
        messageNickColor: '#b5a642',
        commandsColor: 'rgba(181,166,66,0.9)',
        commandsTimeColor: '#b5a642',
        commandsTextColor: '#ffffff',
        miniMapSectorsColor: '#ffffff',
        miniMapSectorColor: '#b5a642',
        miniMapGuidesColor: '#b5a642',
        miniMapMyCellColor: '#ffffff',
        miniMapMyCellStrokeColor: '#b5a642',
        miniMapTeammatesColor: '#b5a642',
        miniMapDeathLocationColor: '#b5a642',
        miniMapSectorsOpacity: 0.1
    },
    crazystyle2: {
        name: 'Crazy Style 2',
        darkTheme: true,
        mainColor: '#01d9cc',
        bgColor: '#000000',
        bordersColor: '#ffffff',
        gridColor: '#00243e',
        sectorsColor: '#00243e',
        namesColor: '#ffffff',
        namesStrokeColor: '#000000',
        massColor: '#ffffff',
        massStrokeColor: '#000000',
        virusColor: '#3b3b3b',
        virusStrokeColor: '#ffffff',
        mVirusColor: '#ce6363',
        mVirusStrokeColor: '#b95959',
        foodColor: '#5000ff',
        teammatesIndColor: '#ffffff',
        cursorTrackingColor: '#ffffff',
        splitRangeColor: '#ffffff',
        safeAreaColor: '#ffffff',
        dangerAreaColor: '#bf00aa',
        massScale: 4,
        foodSize: 1,
        bordersWidth: 40,
        sectorsWidth: 40,
        sectorsFontSize: 1200,
        cellsAlpha: 1,
        skinsAlpha: 1,
        virusAlpha: 0.4,
        textAlpha: 1,
        backgroundAlpha: 0.6,
        virusStrokeSize: 20,
        virusGlowSize: 14,
        cursorTrackingSize: 2,
        rainbowMapBordersSpeed: 1,
        borderGlowSize: 14,
        graphics: 'high',
        menuMainColor: '#fc0079',
        menuBtnTextColor: '#ffffff',
        menuPanelColor: '#050008',
        menuPanelColor2: '#1d0526',
        menuTextColor: '#ffffff',
        menuTextColor2: '#65458f',
        btn1Color: '#4f0242',
        btn1Color2: '#3b0431',
        btn2Color: '#6b0036',
        btn2Color2: '#4d0227',
        btn3Color: '#aa084e',
        btn3Color2: '#80063b',
        btn4Color: '#aa084e',
        btn4Color2: '#8a063f',
        menuBg: 'https://www.legendmod.ml/LMexpress/assets/icons/static/img/pattern.png',
        menuOpacity: 1,
        hudMainColor: '#5974ff',
        hudColor: 'rgba(36,36,36,0.49)',
        hudTextColor: '#ffffff',
        statsHudColor: '#ffffff',
        timeHudColor: '#737373',
        top5MassColor: '#1fe000',
        lbMeColor: '#bf00aa',
        lbTeammateColor: '#018cf6',
        lbTeammateColor2: '#018cf6',
        hudScale: 1,
        messageColor: 'rgba(0,0,0,0.4)',
        messageTextColor: '#e8e8e8',
        messageTimeColor: '#545454',
        messageNickColor: '#05ff00',
        commandsColor: 'rgba(36,36,36,0.9)',
        commandsTextColor: '#ffffff',
        commandsTimeColor: '#545454',
        commandsNickColor: '#ffffff',
        chatBoxColor: 'rgba(0,0,0,0.4)',
        chatScale: 1,
    chatTextScale: 1,
        miniMapSectorsColor: '#ffffff',
        miniMapSectorColor: '#000000',
        miniMapGuidesColor: '#ff00a8',
        miniMapNickColor: '#ffffff',
        miniMapNickStrokeColor: '#4d4d4d',
        miniMapMyCellColor: '#f0ff3d',
        miniMapMyCellStrokeColor: '#acba07',
        miniMapTeammatesColor: '#305eff',
        miniMapDeathLocationColor: '#2b2b2b',
        miniMapWidth: 250,
        miniMapSectorsOpacity: 0.1,
        miniMapNickSize: 9,
        miniMapNickStrokeSize: 0,
        miniMapMyCellSize: 5,
        miniMapMyCellStrokeSize: 0,
        miniMapTeammatesSize: 5,
        customBackground: '',
        customCursor: 'https://www.legendmod.ml/LMexpress/assets/cursors/cursor_01.cur'
    },
    crazystyle: {
        name: 'Crazy Style 1',
        darkTheme: true,
        mainColor: '#651fff',
        bgColor: '#000000',
        bordersColor: '#ffffff',
        gridColor: '#111111',
        sectorsColor: '#111111',
        namesColor: '#ffffff',
        namesStrokeColor: '#000000',
        massColor: '#ffffff',
        massStrokeColor: '#000000',
        virusColor: '#666666',
        virusStrokeColor: '#666666',
        mVirusColor: '#ce6363',
        mVirusStrokeColor: '#b95959',
        foodColor: '#651fff',
        hudMainColor: '#651fff',
        statsHudColor: '#651fff',
        top5MassColor: '#651fff',
        timeHudColor: '#651fff',
        messageNickColor: '#651fff',
        commandsColor: 'rgba(101,31,255,0.9)',
        commandsTimeColor: '#651fff',
        commandsTextColor: '#ffffff',
        miniMapSectorsColor: '#ffffff',
        miniMapSectorColor: '#651fff',
        miniMapGuidesColor: '#651fff',
        miniMapMyCellColor: '#ffffff',
        miniMapMyCellStrokeColor: '#651fff',
        miniMapTeammatesColor: '#651fff',
        miniMapDeathLocationColor: '#651fff',
        miniMapSectorsOpacity: 0.1
    },
    agariolight: {
        get name() { return lmT('game1.preset.agarLight'); },
        darkTheme: false,
        mainColor: '#ffffff',
        bgColor: '#f2fbff',
        bordersColor: '#858a8c',
        gridColor: '#ced6d9',
        sectorsColor: '#ced6d9',
        namesColor: '#ffffff',
        namesStrokeColor: '#000000',
        massColor: '#ffffff',
        massStrokeColor: '#000000',
        virusColor: '#33ff33',
        virusStrokeColor: '#2de52d',
        mVirusColor: '#ce6363',
        mVirusStrokeColor: '#b95959',
        foodColor: '#2de52d',
        hudMainColor: '#ffffff',
        statsHudColor: '#ffffff',
        top5MassColor: '#ffffff',
        timeHudColor: '#ffffff',
        messageNickColor: '#ffffff',
        commandsColor: 'rgba(255,255,255,0.9)',
        commandsTimeColor: '#ffffff',
        commandsTextColor: '#000000',
        miniMapSectorsColor: '#ffffff',
        miniMapSectorColor: '#ffffff',
        miniMapGuidesColor: '#ffffff',
        miniMapMyCellColor: '#ffffff',
        miniMapMyCellStrokeColor: '#ffffff',
        miniMapTeammatesColor: '#ffffff',
        miniMapDeathLocationColor: '#ffffff',
        miniMapSectorsOpacity: 0.25
    },
    agariodark: {
        get name() { return lmT('game1.preset.agarDark'); },
        darkTheme: true,
        mainColor: '#ffffff',
        bgColor: '#111111',
        bordersColor: '#999999',
        gridColor: '#333333',
        sectorsColor: '#333333',
        namesColor: '#ffffff',
        namesStrokeColor: '#000000',
        massColor: '#ffffff',
        massStrokeColor: '#000000',
        virusColor: '#33ff33',
        virusStrokeColor: '#2de52d',
        mVirusColor: '#ce6363',
        mVirusStrokeColor: '#b95959',
        foodColor: '#2de52d',
        hudMainColor: '#ffffff',
        statsHudColor: '#ffffff',
        top5MassColor: '#ffffff',
        timeHudColor: '#ffffff',
        messageNickColor: '#ffffff',
        commandsColor: 'rgba(255,255,255,0.9)',
        commandsTimeColor: '#ffffff',
        commandsTextColor: '#ffffff',
        miniMapSectorsColor: '#ffffff',
        miniMapSectorColor: '#ffffff',
        miniMapGuidesColor: '#ffffff',
        miniMapMyCellColor: '#ffffff',
        miniMapMyCellStrokeColor: '#ffffff',
        miniMapTeammatesColor: '#ffffff',
        miniMapDeathLocationColor: '#ffffff',
        miniMapSectorsOpacity: 0.1
    },
    colorblind: {
        /* Okabe-Ito palette: enemy sizes stay apart for red-green and blue-yellow
         * colour blindness; opaque HUD, white virus outline, bigger minimap marks */
        get name() { return lmT('game1.preset.colourBlind'); },
        darkTheme: true,
        mainColor: '#56b4e9',
        bgColor: '#000000',
        bordersColor: '#ffffff',
        gridColor: '#333333',
        sectorsColor: '#333333',
        namesColor: '#ffffff',
        namesStrokeColor: '#000000',
        massColor: '#ffffff',
        massStrokeColor: '#000000',
        virusColor: '#000000',
        virusStrokeColor: '#ffffff',
        virusGlowColor: '#ffffff',
        mVirusColor: '#cc79a7',
        mVirusStrokeColor: '#ffffff',
        foodColor: '#f0e442',
        teammatesIndColor: '#ffffff',
        cursorTrackingColor: '#ffffff',
        splitRangeColor: '#ffffff',
        enemyBSTEDColor: '#cc79a7',
        enemyBTSTEColor: '#cc79a7',
        enemyEqualColor: '#FFDC00',
        enemyBSTEColor: '#d55e00',
        enemyBColor: '#e69f00',
        enemySColor: '#56b4e9',
        enemySSTEColor: '#0072b2',
        enemySSTEDColor: '#009e73',
        safeAreaColor: '#009e73',
        dangerAreaColor: '#d55e00',
        namesFont: 'ubuntu-bold',
        massFont: 'ubuntu-bold',
        sectorsFont: 'ubuntu',
        namesScale: 1,
        massScale: 3,
        foodSize: 5,
        bordersWidth: 40,
        sectorsWidth: 40,
        sectorsFontSize: 1200,
        cellsAlpha: 1,
        skinsAlpha: 1,
        virusAlpha: 0.6,
        textAlpha: 1,
        backgroundAlpha: 0.6,
        virusStrokeSize: 24,
        virusGlowSize: 14,
        cursorTrackingSize: 2,
        rainbowMapBordersSpeed: 1,
        borderGlowSize: 14,
        graphics: 'high',
        indicators: 'normal',
        menuMainColor: '#56b4e9',
        menuBtnTextColor: '#ffffff',
        menuPanelColor: '#000000',
        menuPanelColor2: '#1a1a1a',
        menuTextColor: '#ffffff',
        menuTextColor2: '#cccccc',
        btn1Color: '#0072b2',
        btn1Color2: '#005a8c',
        btn2Color: '#009e73',
        btn2Color2: '#007d5b',
        btn3Color: '#cc79a7',
        btn3Color2: '#b5628f',
        btn4Color: '#d55e00',
        btn4Color2: '#b34f00',
        menuBg: 'https://www.legendmod.ml/LMexpress/assets/icons/static/img/pattern.png',
        menuOpacity: 1,
        hudMainColor: '#56b4e9',
        hudColor: 'rgba(0,0,0,1)',
        hudTextColor: '#ffffff',
        statsHudColor: '#ffffff',
        timeHudColor: '#f0e442',
        top5MassColor: '#e69f00',
        lbMeColor: '#f0e442',
        lbTeammateColor: '#56b4e9',
        lbTeammateColor2: '#56b4e9',
        hudFont: 'ubuntu-bold',
        hudScale: 1,
        messageColor: 'rgba(0,0,0,0.9)',
        messageTextColor: '#ffffff',
        messageTimeColor: '#56b4e9',
        messageNickColor: '#f0e442',
        commandsColor: 'rgba(0,114,178,0.95)',
        commandsTextColor: '#ffffff',
        commandsTimeColor: '#f0e442',
        commandsNickColor: '#ffffff',
        chatBoxColor: 'rgba(0,0,0,0.9)',
        chatScale: 1,
    chatTextScale: 1,
        miniMapSectorsColor: '#ffffff',
        miniMapSectorColor: '#56b4e9',
        miniMapGuidesColor: '#e69f00',
        miniMapNickColor: '#ffffff',
        miniMapNickStrokeColor: '#000000',
        miniMapMyCellColor: '#f0e442',
        miniMapMyCellStrokeColor: '#000000',
        miniMapTeammatesColor: '#56b4e9',
        miniMapDeathLocationColor: '#d55e00',
        miniMapFont: 'ubuntu-bold',
        miniMapNickFont: 'ubuntu-bold',
        miniMapWidth: 240,
        miniMapSectorsOpacity: 0.2,
        miniMapNickSize: 14,
        miniMapNickStrokeSize: 3,
        miniMapMyCellSize: 10,
        miniMapMyCellStrokeSize: 4,
        miniMapTeammatesSize: 7.5,
        customBackground: '',
        customCursor: 'https://www.legendmod.ml/LMexpress/assets/cursors/cursor_02.cur'
    }
}
var themeMenus = {
    legendv2: {
        name: 'Legend v2',
        menuMainColor: '#01d9cc',
        menuBtnTextColor: '#ffffff',
        menuPanelColor: '#00243e',
        menuPanelColor2: '#002f52',
        menuTextColor: '#ffffff',
        menuTextColor2: '#8096a7',
        btn1Color: '#018cf6',
        btn1Color2: '#0176ce',
        btn2Color: '#00b9e8',
        btn2Color2: '#0099c0',
        btn3Color: '#8d5fe6',
        btn3Color2: '#814ee3',
        btn4Color: '#f300d8',
        btn4Color2: '#df00c6',
        menuBg: 'https://www.legendmod.ml/LMexpress/assets/icons/static/img/pattern.png'
    },
    legendv1: {
        name: 'Legend v1',
        menuMainColor: '#ff7800',
        menuBtnTextColor: '#ffffff',
        menuPanelColor: '#222222',
        menuPanelColor2: '#333333',
        menuTextColor: '#bbbbbb',
        menuTextColor2: '#bbbbbb',
        btn1Color: '#428bca',
        btn1Color2: '#3071a9',
        btn2Color: '#5cb85c',
        btn2Color2: '#449d44',
        btn3Color: '#f0ad4e',
        btn3Color2: '#ec971f',
        btn4Color: '#d9534f',
        btn4Color2: '#c9302c',
        menuBg: ''
    },
    agario: {
        name: 'Agar.io',
        menuMainColor: '#5bc0de',
        menuBtnTextColor: '#ffffff',
        menuPanelColor: '#ffffff',
        menuPanelColor2: '#cccccc',
        menuTextColor: '#333333',
        menuTextColor2: '#999999',
        btn1Color: '#428bca',
        btn1Color2: '#3071a9',
        btn2Color: '#5cb85c',
        btn2Color2: '#449d44',
        btn3Color: '#f0ad4e',
        btn3Color2: '#ec971f',
        btn4Color: '#d9534f',
        btn4Color2: '#c9302c',
        menuBg: ''
    }
}
var graphicMenus: Record<string, { readonly name: string }> = {
    high: {
        get name() { return lmT('game1.preset.high'); }
    },
    medium: {
        get name() { return lmT('game1.preset.medium'); }
    },
    low: {
        get name() { return lmT('game1.preset.low'); }
    },
    very_low: {
        get name() { return lmT('game1.preset.veryLow'); }
    }
}
var indicatorMenus: Record<string, { readonly name: string }> = {
    normal: {
        get name() { return lmT('game1.preset.normal'); }
    },
    heart: {
        get name() { return lmT('game1.preset.heart'); }
    },
    smile: {
        get name() { return lmT('game1.preset.smile'); }
    }
}
/* The theme selects built from these maps (graphics, indicators) take the names of the
 * newly chosen language at once (the names are getters on lmT) */
if (window.LMi18n && typeof window.LMi18n.onChange === 'function') window.LMi18n.onChange(function () {
    if (typeof $ !== 'function') return;
     (([['graphics', graphicMenus], ['indicators', indicatorMenus]]) as [string, Record<string, { readonly name: string }>][]).forEach(function (p) {
        for (var k in p[1]) if (Object.prototype.hasOwnProperty.call(p[1], k)) $('#' + p[0] + ' option[value="' + k + '"]').text(p[1][k].name);
    });
});
/* the entities of application.escapeHTML (app-menu-visibility.js):
 * LM.utils.escapeHtml's for & < > " ' (not `), and '/' as &#x2F;. A global table that this file sets before the
 * modules load (the owner has no table to take), so it stays here */
var escapeChar = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;', '/': '&#x2F;' }; /* owner: modules/utils/html-escape.js */
/* ═══════════════════════════════════════════════════════════════════════════════
 * §3  DEFAULT SETTINGS
 * ═══════════════════════════════════════════════════════════════════════════════ */
/* lm-color-value:begin */
/* #276 THEME-R03: the one colour contract of Legend Mod. The theme import and storage (lmThemeValue), the runtime
 * CSS (_lmCssVal), the Theme Workshop and this bridge take exactly: #RGB, #RGBA, #RRGGBB, #RRGGBBAA; a CSS colour
 * name of LM_COLOR_NAMES (any letter case); rgb() / rgba() with three numbers 0-255 or three percentages 0-100%
 * and an optional alpha 0-1 or 0%-100% (comma form, or space form with / before the alpha). Anything else
 * (#12345, #1234567, notacolor, rgb(1,2), rgb(300,0,0), hsl()) is no colour: the caller keeps its current value
 * or default and never reads it as another colour. Canonical here (the web pages and the game load no common
 * file): node developers/loader/build.js --core copies this region into engine/core/settings/theme-presets.ts. */
var LM_COLOR_NAMES: readonly string[] = ('transparent aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown ' +
    'burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray ' +
    'darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue ' +
    'darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite ' +
    'forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory ' +
    'khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen ' +
    'lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime ' +
    'limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue ' +
    'mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive ' +
    'olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum ' +
    'powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue ' +
    'slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke ' +
    'yellow yellowgreen').split(' ');
function lmIsColor(v: unknown): boolean {
    if (typeof v !== 'string' || v.length > 64) return false;
    if (/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v)) return true;
    if (/^[a-z]{3,20}$/i.test(v)) return LM_COLOR_NAMES.indexOf(v.toLowerCase()) >= 0;
    var m = /^rgba?\(\s*([^()]*?)\s*\)$/i.exec(v);
    if (!m) return false;
    var body = m[1]!, parts: string[], alpha: string | undefined;
    if (body.indexOf(',') >= 0) {
        parts = body.split(/\s*,\s*/);
        if (parts.length === 4) alpha = parts.pop();
    } else {
        var slash = body.split(/\s*\/\s*/);
        if (slash.length > 2) return false;
        parts = slash[0]!.split(/\s+/);
        alpha = slash[1];
    }
    if (parts.length !== 3) return false;
    var pct = /%$/.test(parts[0]!);
    for (var i = 0; i < 3; i++) {
        var c = /^(\d+(?:\.\d+)?|\.\d+)(%?)$/.exec(parts[i]!);
        if (!c || (c[2] === '%') !== pct || +c[1]! > (pct ? 100 : 255)) return false;
    }
    if (alpha === undefined) return true;
    var a = /^(\d+(?:\.\d+)?|\.\d+)(%?)$/.exec(alpha);
    return !!a && +a[1]! <= (a[2] === '%' ? 100 : 1);
}
/* lm-color-value:end */
/* Theme values as CSS custom properties: windows and modules use var(--lm-x, fallback) so they
 * follow the theme and update live when it changes. This is the one set, all on :root, written by
 * the Settings setters below (setMenu..., setHud...):
 *   menu: --lm-mc accent, --lm-pc / --lm-pc2 panels, --lm-tc / --lm-tc2 text, --lm-op opacity,
 *         --lm-menu-bg image, --lm-btn-tc button text, --lm-btn1..4 buttons, --lm-btn1b..4b hover
 *   HUD:  --lm-hud-mc, --lm-hud-bg, --lm-hud-tc, --lm-hud-font, --lm-hud-fw, --lm-hud-scale, --lm-hud-fs
 *   corners: --lm-radius (windows, panels), --lm-radius-s (their buttons, fields): Theme > HUD
 *         "Rounded corners" (hudRoundedCorners; rounded, 10px, by default), setHudCorners
 * lib/lm-theme-bridge.js uses the same names on Legend web pages.
 * Values come from imported settings, so only a colour of the one colour contract (lmIsColor) passes; any other
 * value gives the default d as it is, never a colour made of its remaining characters (#276 THEME-R03). */
function _lmCssVal(v: unknown, d: string): string {
    var s = String(v == null ? '' : v).trim();
    return lmIsColor(s) ? s : d;
}
function _lmCssNum(v: unknown, lo: number, hi: number, d: number): number {
    /* parseFloat reads any value as its text */
    var n = parseFloat(((v) as string));
    return isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
}
function _lmCssUrl(u: unknown): string {
    if (typeof u !== 'string') return 'none';
    var s = u.trim();
    if (!s || /[\u0000-\u001f\u007f\\]/.test(s)) return 'none';
    // Relative asset links, HTTP(S), object URLs and image data remain valid.
    // Reject other explicit schemes rather than rewriting the destination.
    if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^(?:https?:|blob:|data:image\/)/i.test(s)) return 'none';
    // Quoted CSS URLs can retain spaces and parentheses (including signed URLs).
    return 'url("' + s.replace(/"/g, '\\"') + '")';
}
/* Theme colours an expansion (Dying Light) shows for a while: resolved on top of the player's
 * theme (defaultSettings) by the menu, HUD and Game Over colours and the Legend pages opened
 * from the mod (lmThemeData in LMexpress.js, for that page only), never saved, exported or shown
 * in the Theme pickers, so turning it off shows the CURRENT theme again.
 * lmThemeOverride(owner, { key: colour }) sets them (null clears that owner's) and repaints. */
var LM_THEME_OV_KEYS = ['menuMainColor', 'menuPanelColor', 'menuPanelColor2', 'menuTextColor', 'menuTextColor2', 'hudMainColor', 'hudColor', 'hudTextColor'];
var _lmThemeOv: { owner: string, map: Record<string, string>, eff?: LmThemeByName, base?: object } | null = null;
function lmThemeEffective(): LmThemeValues {
    if (!_lmThemeOv) return defaultSettings;
    /* one view per override (canvas painters ask every frame); it reads the rest from the
     * current defaultSettings, a new one only if that object was replaced */
    var o = _lmThemeOv.eff;
    if (o && _lmThemeOv.base === defaultSettings) return o;
    var v: LmThemeByName = Object.create(defaultSettings);
    for (var k in _lmThemeOv.map) v[k] = _lmThemeOv.map[k];
    _lmThemeOv.eff = v;
    _lmThemeOv.base = defaultSettings;
    return v;
}
function lmThemeOverride(owner: string, map?: Record<string, unknown> | null): boolean {
    if (!owner || typeof owner !== 'string') return false;
    if (map == null) {
        if (!_lmThemeOv || _lmThemeOv.owner !== owner) return false;
        _lmThemeOv = null;
    } else {
        if (_lmThemeOv && _lmThemeOv.owner !== owner) return false;
        var m =  (({}) as Record<string, string>), n = 0;
        for (var i = 0; i < LM_THEME_OV_KEYS.length; i++) {
            var k = LM_THEME_OV_KEYS[i], v = map[k];
            /* colours only: #hex, rgb() / rgba() */
            if (typeof v === 'string' && /^(#[0-9a-fA-F]{3,8}|rgba?\([0-9., ]+\))$/.test(v)) { m[k] = v; n++; }
        }
        if (!n) return false;
        _lmThemeOv = { owner: owner, map: m };
    }
    var T = window.Settings;
    try {
        if (T && typeof T.setMenuMainColor === 'function') {
            T.setMenuMainColor();
            T.setMenuPanelColor();
            T.setMenuTextColor();
            T.setHudColors();
        }
    } catch (e) { }
    return true;
}
window.lmThemeOverride = lmThemeOverride;
/* for the module windows that paint canvas / SVG with resolved theme colours */
window.lmThemeEffective = lmThemeEffective;
/* theme values, read and written by key everywhere (lm-globals.d.ts; LM_THEME_SCHEMA checks a stored value) */
var defaultSettings: LmThemeValues = {
    checkonetimeLc2: false,
    darkTheme: true,
    mainColor: '#651fff',
    bgColor: '#000000',
    bordersColor: '#999fbd',
    borderGlowColor: "#ffffff",
    /* the same blue as before, brighter: #08151d drew the grid nearly black on the black background
     * (contrast 1.02-1.10 on screen, the lines thinner than a pixel dim further), so a new player saw none */
    gridColor: '#1d3340',
    sectorsColor: '#00243e',
    namesColor: '#ffffff',
    namesStrokeColor: '#000000',
    massColor: '#ffffff',
    massStrokeColor: '#000000',
    virusColor: '#282a33',
    virusStrokeColor: '#47517a',
    mVirusColor: '#ce6363',
    mVirusStrokeColor: '#b95959',
    /* the virus stroke of "Virus colours" (setVirusStrokeColor) when your player has the most cells:
     * that virus cannot pop it, touching it only eats it (#137) */
    virusHarmlessColor: '#ff69b4',
    foodColor: '#47517a',
    teammatesIndColor: '#ffffff',
    /* the colour of each multibox player slot P1..P6 (Theme > Basic theming): its ring, minimap
     * marker, roster chip and boxes, read through lmMbSlotColor (mb-camera-hud.js); the defaults
     * are LM_MB_RING_DEFAULT_COLORS (developers/tests/overlayfx.js keeps them equal) */
    mbRingColorP1: '#FF2FD6',
    mbRingColorP2: '#00E5FF',
    mbRingColorP3: '#A855F7',
    mbRingColorP4: '#10B981',
    mbRingColorP5: '#FFB020',
    mbRingColorP6: '#FF5A36',
    cursorTrackingColor: '#ffffff',
    splitRangeColor: '#ffffff',
    enemyBSTEDColor: '#8000ff', //Sonia2
    /* #236: Opponent colours of an opponent that can triple-split you (8x your mass and more; the x4 class
     * enemyBSTEDColor had both) and of an equal one (it was a fixed '#FFDC00'): setCellOppColor, player-metrics.js.
     * A stored theme or import that has enemyBSTEDColor and not the x8 one takes its x4 colour (LM_THEME_INHERIT) */
    enemyBTSTEColor: '#8000ff',
    enemyEqualColor: '#FFDC00',
    enemyBSTEColor: '#BE00FF', //Sonia2
    enemyBColor: '#FF0A00', //Sonia2
    enemySColor: '#00C8FF', //Sonia2
    enemySSTEColor: '#048245', //Sonia2
    enemySSTEDColor: '#64FF00', //Sonia2
    ghostCellsColor: '#ffffff',
    safeAreaColor: '#ffffff',
    dangerAreaColor: '#bf00aa',
    namesFont: 'ubuntu-bold',
    namesFontFamily: 'Ubuntu',
    namesFontWeight: 700,
    massFont: 'ubuntu-bold',
    massFontFamily: 'Ubuntu',
    massFontWeight: 700,
    sectorsFont: 'ubuntu',
    sectorsFontFamily: 'Ubuntu',
    sectorsFontWeight: 400,
    sectorsX: 5,
    sectorsY: 5,
    virusSpikesRatio: 0.46,
    virusSpikesSize: 6,
    gameBrightness: 100,          /* 100 = unchanged (CSS filter on the game canvases) */
    gameSaturation: 100,
    cellBrightness: 0,
    cellSaturation: 0,
    namesScale: 1,
    massScale: 3,
    virMassScale: 3,
    strokeScale: 1,
    foodSize: 5,
    bordersWidth: 30,
    sectorsWidth: 6,
    sectorsFontSize: 820,
    cellsAlpha: 0.99,
    skinsAlpha: 0.99,
    virusAlpha: 0.35,
    textAlpha: 1,
    backgroundAlpha: 0.6,
    virusGlowColor: '#fff',
    virusGlowSize: 14,
    cursorTrackingSize: 2,
    rainbowMapBordersSpeed: 1,
    cellShadowColor: 'rgba(0,0,0,0.35)',
    cellShadowBlur: 20,
    cellShadowOffsetX: 4,
    cellShadowOffsetY: 4,
    borderGlowSize: 14,
    ghostCellsAlpha: 0.3,
    virusStrokeSize: 11,
    graphics: 'high',
    indicators: 'normal',
    menuMainColor: '#505a85',
    menuBtnTextColor: '#ffffff',
    menuPanelColor: '#282a33',
    menuPanelColor2: '#333642',
    menuTextColor: '#bbbbbb',
    menuTextColor2: '#bbbbbb',
    btn1Color: '#505a85',
    btn1Color2: '#505a85',
    btn2Color: '#6d728a',
    btn2Color2: '#505a85',
    btn3Color: '#474b5c',
    btn3Color2: '#3a3e4f',
    btn4Color: '#c9302c',
    btn4Color2: '#c9302c',
    menuBg: 'https://i.imgur.com/oNKOdq4.png',
    menuOpacity: 1,
    menuBlur: 0,
    hudTransparency: 1,
    hudMainColor: '#626fa6',
    hudColor: 'rgba(0,0,0,0.72)',
    hudTextColor: '#ffffff',
    statsHudColor: '#ffffff',
    timeHudColor: '#626fa6',
    top5MassColor: '#8a8a8a',
    lbMeColor: '#3685c5',
    lbTeammateColor: '#018cf6',
    lbTeammateColor2: '#018cf6',
    hudFont: 'roboto',
    hudFontFamily: 'Roboto',
    hudFontWeight: 400,
    hudScale: 1.1,
    messageColor: 'rgba(0,0,0,0.4)',
    messageTextColor: '#ffffff',
    messageTimeColor: '#292929',
    messageNickColor: '#626fa6',
    commandsColor: 'rgba(80,90,133,1)',
    commandsTextColor: '#ffffff',
    commandsTimeColor: '#999999',
    commandsNickColor: '#ffffff',
    chatBoxColor: 'rgba(0,0,0,0.4)',
    chatScale: 1,
    chatTextScale: 1,
    miniMapSectorsColor: '#ffffff',
    miniMapSectorColor: '#626fa6',
    miniMapGuidesColor: '#ffffff',
    miniMapNickColor: '#ffffff',
    miniMapNickStrokeColor: '#000000',
    miniMapMyCellColor: '#ffffff',
    miniMapMyCellStrokeColor: '#000000',
    miniMapTeammatesColor: '#3c8bff',
    miniMapDeathLocationColor: '#ffffff',
    miniMapGhostCellsColor: '#ffffff',
    ////
    color: "#fff",
    //commanderImage : "https://i.imgur.com/wQKUDB3.png",
    //customServerImage1: "https://www.legendmod.ml/LMexpress/assets/icons/IconCustomServer1.png",
    commanderImage: "https://www.legendmod.ml/LMexpress/assets/icons/drawCommander.png",
    commanderImage1: "https://www.legendmod.ml/LMexpress/assets/icons/drawCommander1.png",
    commanderImage2: "https://www.legendmod.ml/LMexpress/assets/icons/drawCommander2.png",
    commanderImage3: "https://www.legendmod.ml/LMexpress/assets/icons/drawCommander3.png",
    commanderImage4: "https://www.legendmod.ml/LMexpress/assets/icons/drawCommander4.png",
    commanderImage5: "https://www.legendmod.ml/LMexpress/assets/icons/drawCommander5.png",
    commanderImage6: "https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsGladiator.png", /* same picture as iconJustWatchPro.png: one download */
    commanderImageDyingLight: "https://www.legendmod.ml/LMexpress/assets/icons/icondyinglightzombie.png",
    commanderImageDyingLightvirus: "https://www.legendmod.ml/LMexpress/assets/icons/icondyinglightvirus.png",
    ////
    miniMapFont: 'roboto',
    miniMapFontFamily: 'Roboto',
    miniMapFontWeight: 400,
    miniMapNickFont: 'roboto',
    miniMapNickFontFamily: 'Roboto',
    miniMapNickFontWeight: 400,
    miniMapWidth: 222,
    miniMapTop: 22,
    miniMapSectorsOpacity: 0.1,
    miniMapNickSize: 11,
    miniMapNickStrokeSize: 0,
    miniMapMyCellSize: 5.5,
    miniMapMyCellStrokeSize: 4,
    miniMapTeammatesSize: 4,
    miniMapGhostCellsAlpha: 0.15,
    customBackground: '',
    customMapLogo: '',
    customCursor: 'https://www.legendmod.ml/LMexpress/assets/cursors/cursor_02.cur',
    /* Theme > HUD: rounded menu and HUD corners (was the Tools tab button Rounded / Square HUD) */
    hudRoundedCorners: true,
    /* #212 (owner decision 2026-12-12): the Theme > Minimap / HUD / Images pictures and the leaderboard and
     * team list titles, part of the theme (presets, the theme export, the Theme Workshop) since 2026-12;
     * each keeps its own older key too (LM_THEME_HUD_KEYS) */
    hudMinimapImage: '',
    hudLeaderboardImage: '',
    hudTeamboardImage: '',
    hudScreenImage: '',
    hudLeaderboardTitle: '',
    hudTeamboardTitle: ''
}
/* The shipped theme defaults, frozen before the stored theme is loaded: the schema for
 * stored and imported theme values (see LM_SETTINGS_DEFAULTS for the gameplay ones). A key it no
 * longer has is left out of the theme (loadThemeSettings reads only these keys, lmThemeValue refuses
 * it). A retired key (LM_THEME_RETIRED) is dropped by the next save; any other stored key this version
 * does not know (a newer version's) is written back as it is (#212 review, map-settings.js lmBagLoad). */
var LM_THEME_DEFAULTS = Object.freeze(Object.assign({}, defaultSettings));
/* Retired theme keys: a stored theme, preset or import that still holds one loads as before without it, and
 * the next save drops it. foodGlowSize (Food glow, #211 TH-R02, owner decision 2026-12-12: any glow kept the
 * food on the Canvas2D path, 2-4x slower; food is always drawn without a shadow). */
var LM_THEME_RETIRED: ReadonlyArray<string> = ['foodGlowSize'];
/* #236: a theme key that took its look from another before it existed ({ key: the key it comes from }): a stored
 * theme, import or Theme Workshop theme that names the older key and not the new one keeps its look (lmThemeInherit) */
var LM_THEME_INHERIT: Readonly<Record<string, string>> = Object.freeze({ enemyBTSTEColor: 'enemyBSTEDColor' });
/* src: the theme object as stored or imported (which keys it names); dst: where its checked values are (the same
 * object or the theme being loaded). A key of LM_THEME_INHERIT src does not name takes dst's value of the key it
 * comes from when src names that one and dst holds a usable value of it. Returns the keys it set. */
function lmThemeInherit(src: unknown, dst: Record<string, unknown>): string[] {
    var set: string[] = [];
    if (!src || typeof src !== 'object' || !dst) return set;
    for (var k in LM_THEME_INHERIT) {
        var from = LM_THEME_INHERIT[k];
        if (Object.prototype.hasOwnProperty.call(src, k) || !Object.prototype.hasOwnProperty.call(src, from)) continue;
        var v = lmThemeValue(k, dst[from]);
        if (v === undefined) continue;
        dst[k] = v;
        set.push(k);
    }
    return set;
}
/* #266 FX-SET-06: the one write of a theme value by its controls (sliders, switches, colour boxes, text
 * fields) and the import, as lmSettingWrite for the gameplay settings: fitted (lmThemeValue; a key outside
 * the theme schema is taken as it is, undefined refused), written to defaultSettings and to its copy on
 * window.ogario (older scripts read the theme there). Returns the value written, else undefined. */
function lmThemeWrite(name: string, value: unknown): unknown {
    var own = Object.prototype.hasOwnProperty;
    var v = own.call(LM_THEME_DEFAULTS, name) ? lmThemeValue(name, value) : value;
    if (v === undefined) return undefined;
    (defaultSettings as LmThemeByName)[name] = v;
    lmThemeMirror(name);
    return v;
}
/* the copy of a theme value on window.ogario, when it has one */
function lmThemeMirror(name: string): void {
    var og = window.ogario as unknown as Record<string, unknown> | undefined;
    if (og && Object.prototype.hasOwnProperty.call(og, name)) og[name] = (defaultSettings as LmThemeByName)[name];
}
/* #212: the HUD pictures and titles of the theme and the key each had before (and keeps: older versions, the
 * legendSettings export, lmHudBg and the boot fields read it). settings-theme.js owns both: the own key, when
 * it holds another usable value, wins at the load (an older version or an import of the old format wrote
 * it) and is folded into the theme; a theme save writes the own key of a value this tab changed (a preset,
 * an import, the Theme Workshop, a field). A value the theme does not take (see lmThemeValue) stays in the
 * own key only and is never written over by the theme. */
var LM_THEME_HUD_KEYS: Readonly<Record<string, string>> = Object.freeze({
    hudMinimapImage: 'minimapbckimg', hudLeaderboardImage: 'leadbimg', hudTeamboardImage: 'teambimg',
    hudScreenImage: 'canvasbimg', hudLeaderboardTitle: 'leadbtext', hudTeamboardTitle: 'teambtext'
});
/* A colour value as the colour boxes store it (#hex, rgb()/rgba() or a colour name; lmIsColor above, generated
 * from lib/lm-theme-bridge.ts): colours end up in CSS and in inline style attributes of HTML strings (shop, chat,
 * extended UI). The .test(value) form the HUD, targeting and Theme Workshop callers use. */
var LM_THEME_COLOR: { readonly test: (value: string) => boolean } = Object.freeze({ test: function (value: string): boolean { return lmIsColor(value); } });
/* The theme fonts, the one list of the font selects (addFontBox), setFontFamily and LM_THEME_SCHEMA: key is the
 * select value ('<key>' is weight 400, '<key>-bold' 700 when bold), family the CSS family setFont stores (quoted
 * when its name is no CSS identifier, so canvas font strings and the HUD CSS take it as it is), label the
 * select text. css: the Google Fonts css2 family query of a family play.html does not load at startup; it is
 * loaded only when chosen or when a font select is used (Settings._lmThemeFontLoad). VT323 (OFL) stands in for
 * VCR OSD Mono, whose licence names no right to redistribute or host it. */
var LM_THEME_FONTS: ReadonlyArray<LmThemeFont> = Object.freeze([
    { key: 'ubuntu', family: 'Ubuntu', label: 'Ubuntu', bold: true }, /* i18n-ok: font names */
    { key: 'roboto', family: 'Roboto', label: 'Roboto', bold: true }, /* i18n-ok: font names */
    { key: 'oswald', family: 'Oswald', label: 'Oswald', bold: true }, /* i18n-ok: font names */
    { key: 'shojumaru', family: 'Shojumaru', label: 'Shojumaru', bold: true }, /* i18n-ok: font names */
    { key: 'allura', family: 'Allura', label: 'Allura', bold: true }, /* i18n-ok: font names */
    { key: 'titilliumweb', family: 'Titillium Web', label: 'Titillium Web', bold: true, css: 'Titillium+Web:wght@400;700' }, /* i18n-ok: font names */
    { key: 'exo2', family: "'Exo 2'", label: 'Exo 2', bold: true, css: 'Exo+2:wght@400;700' }, /* i18n-ok: font names */
    { key: 'play', family: 'Play', label: 'Play', bold: true, css: 'Play:wght@400;700' }, /* i18n-ok: font names */
    { key: 'pressstart2p', family: "'Press Start 2P'", label: 'Press Start 2P', bold: false, css: 'Press+Start+2P' }, /* i18n-ok: font names */
    { key: 'pacifico', family: 'Pacifico', label: 'Pacifico', bold: false, css: 'Pacifico' }, /* i18n-ok: font names */
    { key: 'vt323', family: 'VT323', label: 'VT323', bold: false, css: 'VT323' } /* i18n-ok: font names */
].map(function (f: LmThemeFont) { return Object.freeze(f); }));
/* The valid theme values, as LM_SETTINGS_SCHEMA is for the gameplay settings: [min, max, step]
 * (step 0 = any value in the range), { choices: [...] } or { color: true }. It is the one schema
 * for loading, importing, the Theme Workshop, the theme presets and the Theme
 * tab sliders (Settings.addSliderBox builds its range from it). Ranges and steps are those of the
 * Theme tab sliders, the lists those of its selects. */
var LM_THEME_SCHEMA: Readonly<Record<string, LmThemeRule>> = (function () {
    var fontList: string[] = [];
    LM_THEME_FONTS.forEach(function (f) { fontList.push(f.key); if (f.bold) fontList.push(f.key + '-bold'); });
    var fonts = Object.freeze(fontList);
    var families = Object.freeze(LM_THEME_FONTS.map(function (f) { return f.family; }));
    var keys = function (m: object) { return Object.freeze(Object.keys(m)); }, byName: Readonly<LmThemeByName> = LM_THEME_DEFAULTS;
    var s: Record<string, LmThemeRule> = {
        sectorsX: [2, 10, 1],
        sectorsY: [2, 10, 1],
        sectorsFontSize: [200, 2000, 10],
        namesScale: [0.5, 2, 0.1],
        massScale: [1, 5, 1],
        virMassScale: [1, 5, 1],
        strokeScale: [1, 4, 0.1],
        foodSize: [1, 50, 1],
        virusSpikesRatio: [0.03, 0.8, 0.01],
        virusSpikesSize: [1, 60, 1],
        gameBrightness: [50, 150, 5],
        gameSaturation: [0, 200, 5],
        cellBrightness: [-100, 100, 5],
        cellSaturation: [-100, 100, 5],
        virusStrokeSize: [2, 40, 1],
        bordersWidth: [2, 200, 2],
        borderGlowSize: [0, 40, 1],
        virusGlowSize: [0, 40, 1],
        cursorTrackingSize: [2, 20, 1],
        rainbowMapBordersSpeed: [0.2, 5, 0.2],
        sectorsWidth: [2, 200, 2],
        cellsAlpha: [0.01, 1, 0.01],
        skinsAlpha: [0.01, 1, 0.01],
        virusAlpha: [0, 1, 0.01],
        textAlpha: [0.1, 1, 0.01],
        ghostCellsAlpha: [0.01, 1, 0.01],
        menuOpacity: [0.1, 1, 0.01],
        menuBlur: [0, 8, 0.5],
        hudTransparency: [0.3, 1, 0.01],
        /* the Theme tab slider shows 0.5 up to a top that is lower on small screens (setThemeMenu),
         * in 0.01 steps; the phone's two-finger HUD zoom (LMmobile.js) sets any value from 0.3, and
         * a larger value saved on another device stays */
        hudScale: [0.3, 1.5, 0],
        chatScale: [1, 2, 0.01],
        chatTextScale: [0.6, 2, 0.01],
        miniMapWidth: [120, 400, 2],
        miniMapSectorsOpacity: [0, 1, 0.01],
        miniMapNickSize: [8, 16, 1],
        miniMapNickStrokeSize: [0, 6, 1],
        miniMapMyCellSize: [4, 10, 0.5],
        miniMapMyCellStrokeSize: [0, 10, 1],
        miniMapTeammatesSize: [4, 10, 0.5],
        miniMapGhostCellsAlpha: [0.01, 1, 0.01],
        backgroundAlpha: [0, 1, 0.01],
        /* no slider: it follows the minimap width (setMiniMapWidth); the cell shadow */
        miniMapTop: [0, 200, 0],
        cellShadowBlur: [0, 100, 0],
        cellShadowOffsetX: [-50, 50, 0],
        cellShadowOffsetY: [-50, 50, 0],
        graphics: { choices: keys(graphicMenus) },
        indicators: { choices: keys(indicatorMenus) }
    };
    /* the font selects (addFontBox) and what setFont derives from them */
    ['names', 'mass', 'sectors', 'hud', 'miniMap', 'miniMapNick'].forEach(function (p) {
        s[p + 'Font'] = { choices: fonts };
        s[p + 'FontFamily'] = { choices: families };
        s[p + 'FontWeight'] = [100, 900, 100];
    });
    /* lbTeammateColor is not drawn (LMexpress reads its stored value as a marker): left as stored */
    for (var k in LM_THEME_DEFAULTS) {
        var d = byName[k];
        if (k !== 'lbTeammateColor' && typeof d === 'string' && /^(#|rgba?\()/i.test(d)) s[k] = { color: true };
    }
    for (k in s) Object.freeze(s[k]);
    return Object.freeze(s);
})();
/* The Dying Light originals deleted on 2026-12-08 (LMexpress/assets/icons/, banners/ before 2026-11-29) and
 * the optimised copy of each under LMexpress/assets/ (LMexpress/assets/icons/dyinglight/manifest.json; a
 * background: its "full" variant). The old extras/dyinglight.js (until 2026-11-28) wrote these addresses
 * into saved themes and settings: customBackground, menuBg and commandSound. */
var LM_DL_ORIGINALS: Readonly<Record<string, string>> = Object.freeze({
    'dyinglightback0.jpg': 'dyinglight/backgrounds/back0-1920.webp',
    'dyinglightback1.jpg': 'dyinglight/backgrounds/back1-1920.webp',
    'dyinglightback2.jpg': 'dyinglight/backgrounds/back2-1920.webp',
    'dyinglightback3.jpg': 'dyinglight/backgrounds/back3-1920.webp',
    'dyinglightback4.jpg': 'dyinglight/backgrounds/back4-1920.webp',
    'dyinglightback5.jpg': 'dyinglight/backgrounds/back5-1920.webp',
    'dyinglightback6.jpg': 'dyinglight/backgrounds/back6-1920.webp',
    'dyinglightback7.jpg': 'dyinglight/backgrounds/back7-1800.webp',
    'dyinglightback8.jpg': 'dyinglight/backgrounds/back8-1800.webp',
    'dyinglightback9.jpg': 'dyinglight/backgrounds/back9-1920.webp',
    'dyinglightback10.jpg': 'dyinglight/backgrounds/back10-1920.webp',
    'dyinglightback11.jpg': 'dyinglight/backgrounds/back11-1918.webp',
    'dyinglightbackhub.jpg': 'dyinglight/backgrounds/backhub-1920.webp',
    'dyinglightother1.jpg': 'dyinglight/interface/log-1200.webp',
    'dyinglightother2.jpg': 'dyinglight/interface/menu-844.webp',
    'dyinglightother3.jpg': 'dyinglight/interface/other3-585.webp',
    'dyinglightother4.jpg': 'dyinglight/interface/toast-profile-319.webp',
    'dyinglightother5.jpg': 'dyinglight/interface/other5-599.webp',
    'dyinglightother6.png': 'dyinglight/effects/handprints-200.webp',
    'dyinglightother7.jpg': 'dyinglight/interface/toast-spectate-416.webp',
    'dyinglightother8.jpg': 'dyinglight/interface/toast-signal-433.webp',
    'dyinglightbabyleaderboard.png': 'dyinglight/interface/leaderboard-498.webp',
    'dyinglingsong.wav': 'sounds/dyinglight/chime.mp3',
    'dyinglingsong2.wav': 'sounds/dyinglight/command.mp3',
    'dyinglingsong3.mp3': 'sounds/dyinglight/death-1.mp3',
    'dyinglingsong4.mp3': 'sounds/dyinglight/death-2.mp3',
    'dyinglingsong5.mp3': 'sounds/dyinglight/confirm.mp3',
    'dyinglingsong6.mp3': 'sounds/dyinglight/death-3.mp3',
    'dyinglingsong7.mp3': 'sounds/dyinglight/signal-lost.mp3',
    'dyinglighsong8.mp3': 'sounds/dyinglight/radio-profile.mp3',
    'dyinglightsong9.mp3': 'sounds/dyinglight/radio-spectate.mp3',
    'dyinglightsong10.mp3': 'sounds/dyinglight/radio-join.mp3'
});
/* The one map of old Legend Mod picture and sound addresses that stored and imported themes, settings
 * and profiles may hold, to the address that serves the file now: lmThemeValue (theme pictures),
 * lmSettingValue (the sounds) and application.checkSkinURL (skins) use it. A value that is not such an
 * address comes back unchanged. */
/** @param {string} value @returns {string} */
function lmAssetAddress(value: string): string {
    /* old addresses saved themes and imported settings may hold: files moved into LMexpress/ on 2026-11-29 under
     * the same names (cursors/ -> assets/cursors/, banners/dyinglight/ -> assets/dyinglight/, banners/ -> assets/icons/,
     * sounds/ -> assets/sounds/: the shipped messageSound, commandSound and virusSoundurl of every older version,
     * which every settings save holds) */
    return value.replace(/^(https?:\/\/(?:www\.)?(?:legendmod\.ml|jimboy3100\.github\.io))\/(cursors|banners\/dyinglight|banners|sounds)\//,
        function (_m: string, site: string, dir: string) { return site + '/LMexpress/assets/' + (dir === 'banners' ? 'icons' : dir === 'banners/dyinglight' ? 'dyinglight' : dir) + '/'; })
        /* the old OGARio host (cdn.ogario.ovh) no longer resolves: its cursors 01-42 and the menu
         * pattern have local copies under the same names */
        .replace(/^https?:\/\/cdn\.ogario\.ovh\/static\/img\/(?:cursors\/(cursor_(?:0[1-9]|[1-3]\d|4[0-2])\.cur)|pattern\.png)$/,
            function (_m: string, cur: string) { return 'https://www.legendmod.ml/LMexpress/assets/' + (cur ? 'cursors/' + cur : 'icons/static/img/pattern.png'); })
        /* duplicate pictures removed from assets/icons/ (REPO-O9; a banners/ address moved above too): the byte-identical copy that stays */
        .replace(/^(https?:\/\/(?:www\.)?(?:legendmod\.ml|jimboy3100\.github\.io)\/)LMexpress\/assets\/icons\/(iconJustWatchPro\.png|iconexpanding-land\.png|expanding-land-50bots\.png|Lcclan33\.jpg)$/, function (_m: string, site: string, n: string) {
            return site + (n === 'iconJustWatchPro.png' ? 'LMexpress/assets/icons/iconSpecialSkinEffectsGladiator.png' : n === 'Lcclan33.jpg' ? 'Lc/articles/images/indonesia-inggris.jpg' : n === 'iconexpanding-land.png' ? 'banners/iconexpanding-land.png' : 'banners/expanding-land-50bots.png'); })
        /* the Dying Light originals deleted on 2026-12-08 (LM_DL_ORIGINALS), by the full, the root-relative or
         * the relative address of either folder (a banners/ address moved above too): their optimised copy */
        .replace(/^((?:https?:\/\/(?:www\.)?(?:legendmod\.ml|jimboy3100\.github\.io))?\/?)(?:banners|LMexpress\/assets\/icons)\/(dyingl[a-z0-9]+\.(?:jpg|png|wav|mp3))$/, function (m: string, lead: string, n: string) {
            return Object.prototype.hasOwnProperty.call(LM_DL_ORIGINALS, n) ? lead + 'LMexpress/assets/' + LM_DL_ORIGINALS[n] : m; });
}
/* A stored/imported theme value made to fit the setting (LM_THEME_SCHEMA), or undefined when it
 * cannot be used (the default stays): numeric strings converted, NaN and Infinity refused, a
 * number outside its range or between steps brought onto it (lmSchemaFit, as for the gameplay
 * settings), a value outside a list of choices or a colour that is not a plain colour refused. */
/* * * */
function lmThemeValue<K extends LmThemeKey>(key: K, value: unknown): LmThemeValues[K] | undefined;
function lmThemeValue(key: string, value: unknown): boolean | number | string | undefined;
function lmThemeValue(key: string, value: unknown): unknown {
    if (!Object.prototype.hasOwnProperty.call(LM_THEME_DEFAULTS, key)) return undefined;
    var defs: Readonly<LmThemeByName> = LM_THEME_DEFAULTS, def = defs[key];
    var rule = Object.prototype.hasOwnProperty.call(LM_THEME_SCHEMA, key) ? LM_THEME_SCHEMA[key] : null;
    if (typeof def === 'number') {
        var n = lmSchemaNumber(value);
        if (n === undefined) return undefined;
        /* an array rule: [min, max, step] */
        return Array.isArray(rule) ? lmSchemaFit(((rule) as readonly [number, number, number]), n) : n;
    }
    if (typeof def === 'string') {
        if (typeof value !== 'string') return undefined;
        /* an old picture address (moved or deleted file): where it is served now */
        var s = lmAssetAddress(value);
        if (rule && rule.choices) return rule.choices.indexOf(s) >= 0 ? s : undefined;
        /* at most 60 characters, as the Theme Workshop takes (no colour value is longer): a stored or
         * imported "colour" of any length of letters or digits was kept, saved and put into the CSS */
        if (rule && rule.color) return s.length <= 60 && LM_THEME_COLOR.test(s) ? s : undefined;
        if (/^(?:menuBg|customBackground|customMapLogo|customCursor|commanderImage.*|hud(?:Minimap|Leaderboard|Teamboard|Screen)Image)$/.test(key) && s && _lmCssUrl(s) === 'none') return undefined;
        /* #212: a HUD picture of more than 8192 characters (a large data: picture) or a title of more than 200
         * is not taken into the theme (it is saved, synced and kept in the history with every change): it
         * stays in its own key only (LM_THEME_HUD_KEYS), which shows it as before */
        if (/^hud(?:Minimap|Leaderboard|Teamboard|Screen)Image$/.test(key) && s.length > 8192) return undefined;
        if (/^hud(?:Leaderboard|Teamboard)Title$/.test(key) && s.length > 200) return undefined;
        return s;
    }
    if (typeof def === 'boolean') return lmSchemaBoolean(value);
    return typeof value === typeof def ? value : undefined;
}
/* #301: theme registers use the theme owner's schema. Raw HUD mirrors and custom
 * resource addresses are deliberately outside this policy until their owners are integrated. */
function lmSyncV2ThemePolicy(): LmSyncGameplayPolicy {
    var own = Object.prototype.hasOwnProperty;
    var fonts = ['names', 'mass', 'sectors', 'hud', 'miniMap', 'miniMapNick'];
    var rowFor = function (k: string): string | null {
        if (!own.call(LM_THEME_DEFAULTS, k) || own.call(LM_THEME_HUD_KEYS, k) ||
            k === 'checkonetimeLc2' || k === 'lbTeammateColor' ||
            /^(?:menuBg|customBackground|customMapLogo|customCursor|commanderImage.*)$/.test(k)) return null;
        for (var p of fonts) if (k === p + 'Font' || k === p + 'FontFamily' || k === p + 'FontWeight') return 'theme.' + p + 'Font';
        return 'theme.' + (k === 'miniMapTop' ? 'miniMapWidth' : k);
    };
    var bagOf = function (raw: string | null | undefined): Record<string, unknown> | null {
        if (raw == null) return Object.create(null) as Record<string, unknown>;
        if (!window.lmStoreRules.usable('ogarioThemeSettings', raw)) return null;
        return JSON.parse(raw) as Record<string, unknown>;
    };
    var projectBag = function (raw: string | null | undefined): Record<string, string> | null {
        var bag = bagOf(raw);
        if (!bag) return null;
        var out: Record<string, string> = Object.create(null);
        for (var k of Object.keys(bag).sort()) {
            var row = rowFor(k);
            if (row !== 'theme.' + k) continue;
            var v = lmThemeValue(k, bag[k]);
            if (v !== undefined) out[row] = JSON.stringify(v);
        }
        return out;
    };
    var fit = function (row: string, value: string | null): boolean {
        if (row.indexOf('theme.') !== 0 || rowFor(row.slice(6)) !== row) return false;
        if (value === null) return true;
        try {
            var v = lmThemeValue(row.slice(6), JSON.parse(value));
            return v !== undefined && JSON.stringify(v) === value;
        } catch (e) { return false; }
    };
    var materialize = function (raw: string | null, state: LmSyncState, changed: readonly string[]): string | null {
        var bag = bagOf(raw);
        if (!bag) return null;
        for (var row of changed) {
            var r = state.rows[row];
            if (!r || !fit(row, r.value)) return null;
            var k = row.slice(6), font = fonts.some(p => k === p + 'Font');
            if (r.value === null) {
                delete bag[k];
                if (font) { delete bag[k + 'Family']; delete bag[k + 'Weight']; }
                if (k === 'miniMapWidth') delete bag['miniMapTop'];
            } else {
                var v: unknown = JSON.parse(r.value);
                bag[k] = v;
                if (font) {
                    var choice = String(v), f = LM_THEME_FONTS.find(f => choice === f.key || choice === f.key + '-bold');
                    if (!f) return null;
                    bag[k + 'Family'] = f.family;
                    bag[k + 'Weight'] = choice.endsWith('-bold') ? 700 : 400;
                }
                if (k === 'miniMapWidth') bag['miniMapTop'] = Math.round(20 * Number(v) / 200);
            }
        }
        return JSON.stringify(bag);
    };
    return { fit: fit, project: s => projectBag(s['ogarioThemeSettings']),
        defaults: projectBag(JSON.stringify(LM_THEME_DEFAULTS))!, rowFor: rowFor, materialize: materialize };
}
/* The one equality of theme / settings values (the import's unchanged-value skip in app-menu.js,
 * the Theme workshop's differences and preview): the same value, or two numbers less than 1e-9
 * apart (a slider's 0.30000000000000004). Not a deep equality: objects compare by reference;
 * NaN is never equal, -0 equals 0. */
function lmThemeValueEqual(a: unknown, b: unknown): boolean {
    return a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-9);
}
/* with CORS (www.legendmod.ml sends Access-Control-Allow-Origin: *): untainted, so the WebGL
 * text pass can draw the effects that use them (_lmGlFg, _lmMkClean) */
cimg2 = new Image;
cimg2.crossOrigin = 'anonymous';
cimg2.src = defaultSettings.commanderImage2;
cimg5 = new Image;
cimg5.crossOrigin = 'anonymous';
cimg5.src = defaultSettings.commanderImage5;
cimg6 = new Image;
cimg6.src = defaultSettings.commanderImage6;
/* the icon name: window[val] and assets/icons/<val>.png; producer-owned certificate for B43 static PNGs.
 * Declared here, set by the block right below before anything calls them (world/cell-model.js and
 * the render files at run time; app/app-skins.js sets neither) */
var loadIconSpecialSkins: (val: LmSpecialIconName) => void;
var lmSpecialStaticReady: (name: string, img: unknown) => boolean;
(function () {
    interface LmSpecialStaticAsset {
        readonly w: number;
        readonly h: number;
        readonly blob: string;
    }
    interface LmSpecialStaticOwner {
        readonly name: LmSpecialIconName;
        readonly url: string;
        readonly asset: LmSpecialStaticAsset;
    }
    var lmSpecialStaticAssets: Readonly<Partial<Record<LmSpecialIconName, LmSpecialStaticAsset>>> = Object.freeze({
        iconSpecialSkinEffectsHat3: { w: 640, h: 640, blob: 'b94b42c3dea7d309db0c35efb9621ec005966a2c' },
        iconSpecialSkinEffectsChristmasHat: { w: 513, h: 721, blob: 'a079c97314c8209d80a0cb6f8905e83cf57b2f73' },
        iconSpecialSkinEffectsCrown: { w: 512, h: 512, blob: 'f3e5db647f032dbbca3d9aa4c86ecfd1aca1f9d6' },
        iconSpecialSkinEffectsGladiator: { w: 969, h: 914, blob: 'aa3ef9beb1c64c20f85d66a1e04716327fc44c3b' },
        iconSpecialSkinEffectsBabyBoss: { w: 621, h: 733, blob: '93a9b398ef768312613df315387749941601c5b9' },
        iconSpecialSkinEffectsHero1: { w: 944, h: 1080, blob: 'a10937f2f6eb88578ee70cc1d251339a9be52006' },
        iconSpecialSkinEffectsBabyBoss1: { w: 1262, h: 1812, blob: '299d0916b7559f96976eb17d9ab9a68fb3e4f8a5' },
        iconSpecialSkinEffectsPanicAtDisco: { w: 835, h: 442, blob: '5da3448dcb08d2218060ca49bc5d164c6d7d1ba6' }
    });
    var lmSpecialStaticOwners = new WeakMap<HTMLImageElement, LmSpecialStaticOwner>();
    var ICON_URL_BASE = 'https://www.legendmod.ml/LMexpress/assets/icons/';

    function registerStaticOwner(val: LmSpecialIconName, image: HTMLImageElement): void {
        var a = Object.prototype.hasOwnProperty.call(lmSpecialStaticAssets, val)
            ? lmSpecialStaticAssets[val] : undefined;
        if (a) lmSpecialStaticOwners.set(image, { name: val, url: ICON_URL_BASE + val + '.png', asset: a });
    }

    window.loadIconSpecialSkins = loadIconSpecialSkins = function loadIconSpecialSkins(val: LmSpecialIconName) {
        var image = new Image();
        window[val] = image;
        image.crossOrigin = 'anonymous';
        registerStaticOwner(val, image);
        image.src = 'https://www.legendmod.ml/LMexpress/assets/icons/' + val + '.png';
    };

    lmSpecialStaticReady = function lmSpecialStaticReady(name: string, img: unknown): boolean {
        if (typeof HTMLImageElement !== 'function' ||
            !(img instanceof HTMLImageElement) ||
            !img.complete ||
            img.crossOrigin !== 'anonymous') {
            return false;
        }
        /* window[name] must still be this image: read by the owner's name, which equals name here */
        var owner = lmSpecialStaticOwners.get(img);
        if (!owner || owner.name !== name || window[owner.name] !== img ||
            img.src !== owner.url ||
            (img.currentSrc || img.src) !== owner.url) {
            return false;
        }
        return img.naturalWidth === owner.asset.w &&
            img.naturalHeight === owner.asset.h;
    };
})();
/* The death FX (particles, eat pulse and screen shake settings, the Expanding Land death cinematic):
 * render/render-pixi-deathfx.js. */
/* The Expanding Land Teams state (_lmElTeamsActive), chat helpers, _isExpandingLandClient and the
 * Teams board rows (_lmElTeamsBoard): world/el-teams.js (loaded right after this file); the board in
 * the Leaderboard box and the team pie position (_lmPieX): app/app-hud.js. */
/* ─── §3.2 defaultmapsettings — Gameplay Toggles ─── */
window._lmCore_theme_presets = true;
