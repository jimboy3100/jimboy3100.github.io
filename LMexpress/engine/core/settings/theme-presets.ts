// @ts-check
/* theme-presets.js — Theme presets, defaultSettings, LM_THEME_SCHEMA, particle & EL death visuals.
 * Extracted from LMexpress/engine/ogario.v4.js (L21966-L24324).
 */
window.playerCellsId = [];
/* core.registerSkin's skins by name: a map (a name such as "length" threw on an Array) */
window.customskinsarray = Object.create(null);
//window.counterCell=0;
//window.customskinsname;
//window.customskinsurl;
/*core.registerSkin('fly', null, 'https://i.imgur.com/poFMdZd.png', 1, null)
core.registerSkin = function(a, b, c, d, e){
    window.customskinsname=a;
    window.customskinsurl=c;
}
*/
function UpperCase(str: string): string {
    return str.toUpperCase();
}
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
/* the entities of application.escapeHTML (app-menu-visibility.js) and of the hotkey chat texts (hotkeys-setup.js):
 * LM.utils.escapeHtml's for & < > " ' (not `), and '/' as &#x2F;. A global table that this file sets before the
 * modules load (the owner has no table to take), so it stays here */
var escapeChar = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;', '/': '&#x2F;' }; /* owner: modules/utils/html-escape.js */
/* ═══════════════════════════════════════════════════════════════════════════════
 * §3  DEFAULT SETTINGS
 * ═══════════════════════════════════════════════════════════════════════════════ */
/* Theme values as CSS custom properties: windows and modules use var(--lm-x, fallback) so they
 * follow the theme and update live when it changes. This is the one set, all on :root, written by
 * the Settings setters below (setMenu..., setHud...):
 *   menu: --lm-mc accent, --lm-pc / --lm-pc2 panels, --lm-tc / --lm-tc2 text, --lm-op opacity,
 *         --lm-menu-bg image, --lm-btn-tc button text, --lm-btn1..4 buttons, --lm-btn1b..4b hover
 *   HUD:  --lm-hud-mc, --lm-hud-bg, --lm-hud-tc, --lm-hud-font, --lm-hud-fw, --lm-hud-scale, --lm-hud-fs
 *   corners: --lm-radius (windows, panels), --lm-radius-s (their buttons, fields): Theme > HUD
 *         "Rounded corners" (hudRoundedCorners; rounded, 10px, by default), setHudCorners
 * lib/lm-theme-bridge.js uses the same names on Legend web pages.
 * Values come from imported settings, so only colour characters pass. */
function _lmCssVal(v: unknown, d: string): string {
    var s = String(v == null ? '' : v).replace(/[^#a-zA-Z0-9(),.%\s+-]/g, '').trim();
    return s || d;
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
var _lmThemeOv: { owner: string, map: Record<string, string>, eff?: Record<string, unknown>, base?: object } | null = null;
function lmThemeEffective() {
    if (!_lmThemeOv) return defaultSettings;
    /* one view per override (canvas painters ask every frame); it reads the rest from the
     * current defaultSettings, a new one only if that object was replaced */
    var o = _lmThemeOv.eff;
    if (o && _lmThemeOv.base === defaultSettings) return o;
    o =  ((Object.create(defaultSettings)) as Record<string, unknown>);
    for (var k in _lmThemeOv.map) o[k] = _lmThemeOv.map[k];
    _lmThemeOv.eff = o;
    _lmThemeOv.base = defaultSettings;
    return o;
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
var defaultSettings: any = {
    checkonetimeLc2: false,
    darkTheme: true,
    mainColor: '#651fff',
    bgColor: '#000000',
    bordersColor: '#999fbd',
    borderGlowColor: "#ffffff",
    gridColor: '#08151d',
    sectorsColor: '#00243e',
    namesColor: '#ffffff',
    namesStrokeColor: '#000000',
    massColor: '#ffffff',
    massStrokeColor: '#000000',
    virusColor: '#282a33',
    virusStrokeColor: '#47517a',
    mVirusColor: '#ce6363',
    mVirusStrokeColor: '#b95959',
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
    customCursor: 'https://www.legendmod.ml/LMexpress/assets/cursors/cursor_02.cur',
    /* Theme > HUD: rounded menu and HUD corners (was the Tools tab button Rounded / Square HUD) */
    hudRoundedCorners: true
}
/* The shipped theme defaults, frozen before the stored theme is loaded: the schema for
 * stored and imported theme values (see LM_SETTINGS_DEFAULTS for the gameplay ones). */
var LM_THEME_DEFAULTS = Object.freeze(Object.assign({}, defaultSettings));
/* A colour value as the colour boxes store it (#hex, rgb()/rgba() or a colour name): colours end
 * up in CSS and in inline style attributes of HTML strings (shop, chat, extended UI). */
var LM_THEME_COLOR = /^(#[0-9a-f]{3,8}|rgba?\([0-9.,%\s]+\)|[a-z]+)$/i;
/* The valid theme values, as LM_SETTINGS_SCHEMA is for the gameplay settings: [min, max, step]
 * (step 0 = any value in the range), { choices: [...] } or { color: true }. It is the one schema
 * for loading, importing, the Theme Workshop, the theme presets and the Theme
 * tab sliders (Settings.addSliderBox builds its range from it). Ranges and steps are those of the
 * Theme tab sliders, the lists those of its selects. */
var LM_THEME_SCHEMA: Readonly<Record<string, LmThemeRule>> = (function () {
    var fonts = Object.freeze(['ubuntu', 'ubuntu-bold', 'roboto', 'roboto-bold', 'oswald', 'oswald-bold', 'shojumaru', 'shojumaru-bold', 'allura', 'allura-bold']);
    var families = Object.freeze(['Ubuntu', 'Roboto', 'Oswald', 'Shojumaru', 'Allura']);
    var keys = function (m: object) { return Object.freeze(Object.keys(m)); };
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
        virusStrokeSize: [2, 40, 1],
        bordersWidth: [2, 200, 2],
        borderGlowSize: [0, 40, 1],
        virusGlowSize: [0, 40, 1],
        sectorsWidth: [2, 200, 2],
        cellsAlpha: [0.01, 1, 0.01],
        skinsAlpha: [0.01, 1, 0.01],
        virusAlpha: [0, 1, 0.01],
        textAlpha: [0.1, 1, 0.01],
        ghostCellsAlpha: [0.01, 1, 0.01],
        menuOpacity: [0.1, 1, 0.01],
        /* the Theme tab slider shows 0.5 up to a top that is lower on small screens (setThemeMenu),
         * in 0.01 steps; the phone's two-finger HUD zoom (LMmobile.js) sets any value from 0.3, and
         * a larger value saved on another device stays */
        hudScale: [0.3, 1.5, 0],
        chatScale: [1, 2, 0.01],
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
        var d = LM_THEME_DEFAULTS[k];
        if (k !== 'lbTeammateColor' && typeof d === 'string' && /^(#|rgba?\()/i.test(d)) s[k] = { color: true };
    }
    for (k in s) Object.freeze(s[k]);
    return Object.freeze(s);
})();
/* A stored/imported theme value made to fit the setting (LM_THEME_SCHEMA), or undefined when it
 * cannot be used (the default stays): numeric strings converted, NaN and Infinity refused, a
 * number outside its range or between steps brought onto it (lmSchemaFit, as for the gameplay
 * settings), a value outside a list of choices or a colour that is not a plain colour refused. */
/* * * */
function lmThemeValue(key: string, value: unknown): boolean | number | string | undefined;
function lmThemeValue(key: string, value: unknown): unknown {
    if (!Object.prototype.hasOwnProperty.call(LM_THEME_DEFAULTS, key)) return undefined;
    var def = LM_THEME_DEFAULTS[key];
    var rule = Object.prototype.hasOwnProperty.call(LM_THEME_SCHEMA, key) ? LM_THEME_SCHEMA[key] : null;
    if (typeof def === 'number') {
        var n = lmSchemaNumber(value);
        if (n === undefined) return undefined;
        /* an array rule: [min, max, step] */
        return Array.isArray(rule) ? lmSchemaFit(((rule) as readonly [number, number, number]), n) : n;
    }
    if (typeof def === 'string') {
        if (typeof value !== 'string') return undefined;
        /* files moved into LMexpress/ on 2026-11-29 under the same names (cursors/ -> assets/cursors/,
         * banners/dyinglight/ -> assets/dyinglight/, banners/ -> assets/icons/): saved themes and imported
         * settings may still hold the old address, which is gone */
        var s = value.replace(/^(https?:\/\/(?:www\.)?(?:legendmod\.ml|jimboy3100\.github\.io))\/(cursors|banners\/dyinglight|banners)\//,
            function (m: string, site: string, dir: string) { return site + '/LMexpress/assets/' + (dir === 'banners' ? 'icons' : dir === 'cursors' ? 'cursors' : 'dyinglight') + '/'; })
            /* the old OGARio host (cdn.ogario.ovh) no longer resolves: its cursors 01-42 and the menu
             * pattern have local copies under the same names */
            .replace(/^https?:\/\/cdn\.ogario\.ovh\/static\/img\/(?:cursors\/(cursor_(?:0[1-9]|[1-3]\d|4[0-2])\.cur)|pattern\.png)$/,
                function (m: string, cur: string) { return 'https://www.legendmod.ml/LMexpress/assets/' + (cur ? 'cursors/' + cur : 'icons/static/img/pattern.png'); });
        if (rule && rule.choices) return rule.choices.indexOf(s) >= 0 ? s : undefined;
        if (rule && rule.color) return LM_THEME_COLOR.test(s) ? s : undefined;
        if (/^(?:menuBg|customBackground|customCursor|commanderImage.*)$/.test(key) && s && _lmCssUrl(s) === 'none') return undefined;
        return s;
    }
    if (typeof def === 'boolean') return lmSchemaBoolean(value);
    return typeof value === typeof def ? value : undefined;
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
//cimg7 = new Image;
//cimg7.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconLcForCanvas.png';
/* the icon name: window[val] and assets/icons/<val>.png; producer-owned certificate for B43 static PNGs */
var loadIconSpecialSkins: (val: string) => void = function (val: string): void {
    loadIconSpecialSkins(val);
};
var lmSpecialStaticReady: (name: string, img: unknown) => boolean = function (name: string, img: unknown): boolean {
    return lmSpecialStaticReady(name, img);
};
(function () {
    interface LmSpecialStaticAsset {
        readonly w: number;
        readonly h: number;
        readonly blob: string;
    }
    interface LmSpecialStaticOwner {
        readonly name: string;
        readonly url: string;
        readonly asset: LmSpecialStaticAsset;
    }
    var lmSpecialStaticAssets: Readonly<Record<string, LmSpecialStaticAsset>> = Object.freeze({
        iconSpecialSkinEffectsHat3: { w: 640, h: 640, blob: 'b94b42c3dea7d309db0c35efb9621ec005966a2c' },
        iconSpecialSkinEffectsCrown: { w: 512, h: 512, blob: 'f3e5db647f032dbbca3d9aa4c86ecfd1aca1f9d6' },
        iconSpecialSkinEffectsGladiator: { w: 969, h: 914, blob: 'aa3ef9beb1c64c20f85d66a1e04716327fc44c3b' },
        iconSpecialSkinEffectsBabyBoss: { w: 621, h: 733, blob: '93a9b398ef768312613df315387749941601c5b9' },
        iconSpecialSkinEffectsHero1: { w: 944, h: 1080, blob: 'a10937f2f6eb88578ee70cc1d251339a9be52006' },
        iconSpecialSkinEffectsBabyBoss1: { w: 1262, h: 1812, blob: '299d0916b7559f96976eb17d9ab9a68fb3e4f8a5' },
        iconSpecialSkinEffectsPanicAtDisco: { w: 835, h: 442, blob: '5da3448dcb08d2218060ca49bc5d164c6d7d1ba6' }
    });
    var lmSpecialStaticOwners = new WeakMap<HTMLImageElement, LmSpecialStaticOwner>();
    var ICON_URL_BASE = 'https://www.legendmod.ml/LMexpress/assets/icons/';

    function registerStaticOwner(val: string, image: HTMLImageElement): void {
        var a = Object.prototype.hasOwnProperty.call(lmSpecialStaticAssets, val)
            ? lmSpecialStaticAssets[val] : undefined;
        if (a) lmSpecialStaticOwners.set(image, { name: val, url: ICON_URL_BASE + val + '.png', asset: a });
    }

    window.loadIconSpecialSkins = loadIconSpecialSkins = function loadIconSpecialSkins(val: string) {
        var image = new Image();
        window[val] = image;
        image.crossOrigin = 'anonymous';
        registerStaticOwner(val, image);
        image.src = 'https://www.legendmod.ml/LMexpress/assets/icons/' + val + '.png';
    };

    lmSpecialStaticReady = function lmSpecialStaticReady(name: string, img: unknown): boolean {
        if (typeof HTMLImageElement !== 'function' ||
            !(img instanceof HTMLImageElement) ||
            window[name] !== img ||
            !img.complete ||
            img.crossOrigin !== 'anonymous') {
            return false;
        }
        var owner = lmSpecialStaticOwners.get(img);
        if (!owner || owner.name !== name ||
            img.src !== owner.url ||
            (img.currentSrc || img.src) !== owner.url) {
            return false;
        }
        return img.naturalWidth === owner.asset.w &&
            img.naturalHeight === owner.asset.h;
    };
})();
/*
iconSpecialSkinEffectsCrown = new Image;
iconSpecialSkinEffectsCrown.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsCrown.png';
iconSpecialSkinEffectsMask = new Image;
iconSpecialSkinEffectsMask.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsMask.png';
iconSpecialSkinEffectsHat3 = new Image;
iconSpecialSkinEffectsHat3.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsHat3.png';
iconSpecialSkinEffectsVip = new Image;
iconSpecialSkinEffectsVip.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsVip.png';
iconSpecialSkinEffectsDdev = new Image;
iconSpecialSkinEffectsDdev.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsDdev.png';
iconSpecialSkinEffectsSunGlasses = new Image;
iconSpecialSkinEffectsSunGlasses.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsSunGlasses.png';
iconSpecialSkinEffectsYoutube = new Image;
iconSpecialSkinEffectsYoutube.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsYoutube.png';
iconSpecialSkinEffectsJellyFish = new Image;
iconSpecialSkinEffectsJellyFish.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsJellyFish.png';
iconSpecialSkinEffectsModerator = new Image;
iconSpecialSkinEffectsModerator.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsModerator.png';
iconSpecialSkinEffectsUSA = new Image;
iconSpecialSkinEffectsUSA.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsUSA.png';
iconSpecialSkinEffectsHeart = new Image;
iconSpecialSkinEffectsHeart.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsHeart.png';
iconSpecialSkinEffectsSword = new Image;
iconSpecialSkinEffectsSword.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsSword.png';
iconSpecialSkinEffectsSmoke = new Image;
iconSpecialSkinEffectsSmoke.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsSmoke.png';
iconSpecialSkinEffectsLegendclan = new Image;
iconSpecialSkinEffectsLegendclan.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsLegendclan.png';
iconSpecialSkinEffectsLegendclan2 = new Image;
iconSpecialSkinEffectsLegendclan2.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsLegendclan2.png';
iconSpecialSkinEffectsShiro = new Image;
iconSpecialSkinEffectsShiro.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsShiro.png';
iconSpecialSkinEffectsBird = new Image;
iconSpecialSkinEffectsBird.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsBird.png';
iconSpecialSkinEffectsButterfly = new Image;
iconSpecialSkinEffectsButterfly.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsButterfly.png';
iconSpecialSkinEffectsMouse = new Image;
iconSpecialSkinEffectsMouse.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsMouse.png';
iconSpecialSkinEffectsTurtle = new Image;
iconSpecialSkinEffectsTurtle.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsTurtle.png';
iconSpecialSkinEffectsAbsolutVodka = new Image;
iconSpecialSkinEffectsAbsolutVodka.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsAbsolutVodka.png';
iconSpecialSkinEffectsChemistry = new Image;
iconSpecialSkinEffectsChemistry.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsChemistry.png';
iconSpecialSkinEffectsJapan = new Image;
iconSpecialSkinEffectsJapan.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsJapan.png';
iconSpecialSkinEffectsJapan2 = new Image;
iconSpecialSkinEffectsJapan2.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsJapan2.png';
iconSpecialSkinEffectsKebab = new Image;
iconSpecialSkinEffectsKebab.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsKebab.png';
iconSpecialSkinEffectsMeditation = new Image;
iconSpecialSkinEffectsMeditation.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsMeditation.png';
iconSpecialSkinEffectsSplash = new Image;
iconSpecialSkinEffectsSplash.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsSplash.png';
iconSpecialSkinEffectsByzantium = new Image;
iconSpecialSkinEffectsByzantium.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsByzantium.png';
iconSpecialSkinEffectsClose = new Image;
iconSpecialSkinEffectsClose.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsClose.png';
iconSpecialSkinEffectsEarth = new Image;
iconSpecialSkinEffectsEarth.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsEarth.png';
iconSpecialSkinEffectsFootStep = new Image;
iconSpecialSkinEffectsFootStep.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsFootStep.png';
iconSpecialSkinEffectsForward = new Image;
iconSpecialSkinEffectsForward.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsForward.png';
iconSpecialSkinEffectsFriendsForever = new Image;
iconSpecialSkinEffectsFriendsForever.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsFriendsForever.png';
iconSpecialSkinEffectsFriendsForever2 = new Image;
iconSpecialSkinEffectsFriendsForever2.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsFriendsForever2.png';
iconSpecialSkinEffectsFriendsForever3 = new Image;
iconSpecialSkinEffectsFriendsForever3.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsFriendsForever3.png';
iconSpecialSkinEffectsPolice = new Image;
iconSpecialSkinEffectsPolice.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsPolice.png';
iconSpecialSkinEffectsPolice2 = new Image;
iconSpecialSkinEffectsPolice2.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsPolice2.png';
iconSpecialSkinEffectsUnrest = new Image;
iconSpecialSkinEffectsUnrest.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsUnrest.png';
iconSpecialSkinEffectsEagle = new Image;
iconSpecialSkinEffectsEagle.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsEagle.png';
iconSpecialSkinEffectsBobMarley = new Image;
iconSpecialSkinEffectsBobMarley.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsBobMarley.png';
iconSpecialSkinEffectsEinstein = new Image;
iconSpecialSkinEffectsEinstein.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsEinstein.png';
iconSpecialSkinEffectsDeadTable = new Image;
iconSpecialSkinEffectsDeadTable.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsDeadTable.png';
iconSpecialSkinEffectsBabyBoss = new Image;
iconSpecialSkinEffectsBabyBoss.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsBabyBoss.png';
iconSpecialSkinEffectsBabyBoss1 = new Image;
iconSpecialSkinEffectsBabyBoss1.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsBabyBoss1.png';
iconSpecialSkinEffectsGladiator = new Image;
iconSpecialSkinEffectsGladiator.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsGladiator.png';
iconSpecialSkinEffectsHero = new Image;
iconSpecialSkinEffectsHero.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsHero.png';
iconSpecialSkinEffectsHero1 = new Image;
iconSpecialSkinEffectsHero1.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsHero1.png';
iconSpecialSkinEffectsHero2 = new Image;
iconSpecialSkinEffectsHero2.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsHero2.png';
iconSpecialSkinEffectsKey = new Image;
iconSpecialSkinEffectsKey.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsKey.png';
iconSpecialSkinEffectsMetalOfHonor = new Image;
iconSpecialSkinEffectsMetalOfHonor.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsMetalOfHonor.png';
iconSpecialSkinEffectsPeaceMaker = new Image;
iconSpecialSkinEffectsPeaceMaker.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsPeaceMaker.png';
iconSpecialSkinEffectsSurvivor = new Image;
iconSpecialSkinEffectsSurvivor.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsSurvivor.png';
iconSpecialSkinEffectsTiger = new Image;
iconSpecialSkinEffectsTiger.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsTiger.png';
iconSpecialSkinEffectsPanicAtDisco = new Image;
iconSpecialSkinEffectsPanicAtDisco.src = 'https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsPanicAtDisco.png';
*/
/* ═══════════════════════════════════════════════════════════════════════
 * §3.1a  Death Particle Burst System
 * ═══════════════════════════════════════════════════════════════════════
 * Cosmetic particle FX when a non-food cell is eaten.
 * - _deathParticles[]   : live particle pool (pruned each frame)
 * - _spawnDeathBurst()  : called from eat-event parsers
 * - _getParticleBlob()  : returns a pre-rendered radial-gradient canvas
 * - _EAT_PULSE_*        : config for the eater scale-pulse effect
 */
var _DEATH_PARTICLE_COUNT = 10;       /* fragments per death */
var _DEATH_PARTICLE_SPEED = 350;      /* px/s max radial velocity */
var _DEATH_PARTICLE_DURATION = 350;   /* ms lifespan */
var _DEATH_PARTICLE_SIZE_RATIO = 0.18;/* fraction of victim radius */
var _EAT_PULSE_DURATION = 150;        /* ms for eater size overshoot */
var _EAT_PULSE_MAGNITUDE = 0.08;      /* 8% radius increase at peak */
/* ── Screen Shake (Expanding Land death) ── */
var _SCREEN_SHAKE_DURATION = 300;     /* ms */
var _SCREEN_SHAKE_AMPLITUDE = 8;      /* max px offset (world-space) */
var _screenShakeStart = 0;
/* ── Death Slow-Mo (Expanding Land) ── */
var _DEATH_SLOWMO_ANIM = 600;         /* ms — stretched eat animation for dying cell (vs normal 120) */
var _deathParticles: LmDeathParticle[] = [];
/*
 * =====================================================================
 * EXPANDING LAND — GUARANTEED SCREEN-SPACE DEATH CINEMATIC
 * =====================================================================
 *
 * The server may remove/flush the complete world on death.
 *
 * Therefore the FINAL local-player death FX must NOT depend on:
 *
 *      LM.cells
 *      LM.indexedCells
 *      LM.removedCells
 *      current camera after death
 *      WebGL/Canvas z-order
 *
 * We remember the last live player in SCREEN COORDINATES and render the
 * death cinematic on overlayCanvas, which is above Canvas + WebGL.
 */
var _elDeathVisual: LmElDeathVisual | null =
    null;
/* Expanding Land Teams: SetBorder (opcode 64) carries a u32 gameType after the four
 * doubles (0 = FFA, 1 = Teams). On Teams the connection uses LM's ':teams' display
 * (pie, team colours); every Expanding Land check still goes through serverType and
 * isLegendWorld, which stay set. Bound to the socket, so a new connection starts clean. */
/* Expanding Land Teams sends no player leaderboard (only the 0x32 team shares), so the
 * Leaderboard box stayed empty: list the teams there, biggest first, own team in the
 * "me" colour. Server team order: red, green, blue. Own team = the dominant channel of
 * the own cell colour (the server paints each player in the team colour). */
/* X position of the team pie (CSS px). On Expanding Land Teams the Leaderboard box lists the
 * team shares, so the pie goes left of that box instead of over it; other servers keep the
 * top-right corner. The box position is read at most twice a second (no layout every frame). */
var _lmPieBox = { at: 0, left: 0 };
function _lmPieX(defaultX: number, pieWidth: number): number {
    try {
        if (!window.legendmod || !_lmElTeamsActive(window.legendmod)) return defaultX;
        var now = Date.now();
        if (now - _lmPieBox.at > 500) {
            _lmPieBox.at = now;
            var hud = document.getElementById('leaderboard-hud');
            var r = hud ? hud.getBoundingClientRect() : null; /* fixed element: offsetParent is always null */
            _lmPieBox.left = r && r.width > 0 && r.height > 0 ? r.left : 0;
        }
        if (!_lmPieBox.left) return defaultX;
        return Math.max(10, Math.min(defaultX, _lmPieBox.left - pieWidth - 10));
    } catch (e) { return defaultX; }
}
function _lmElTeamsBoard(client: LmElClient): void {
    try {
        var pie = client && client.pieChart;
        if (!pie || !pie.length || !window.application || typeof application.displayLeaderboard !== 'function') return;
        var cols = ['#df0000', '#00df00', '#0000df'];
        var mine = -1, pc = client.play && client.playerCells && client.playerCells[0];
        var hx = pc && /^#?([0-9a-f]{6})$/i.exec(String(pc.color || ''));
        if (hx) {
            var v = parseInt(hx[1], 16), ch = [(v >> 16) & 255, (v >> 8) & 255, v & 255];
            var hi = ch[0] >= ch[1] && ch[0] >= ch[2] ? 0 : ch[1] >= ch[2] ? 1 : 2;
            var rest = Math.max(ch[(hi + 1) % 3], ch[(hi + 2) % 3]);
            if (ch[hi] - rest >= 60 && hi < pie.length) mine = hi;
        }
        var shares: readonly number[] = pie; /* the checked array (the sort callback cannot see pie's narrowing) */
        var order: number[] = [];
        for (var i = 0; i < pie.length; i++) order.push(i);
        order.sort(function (a, b) { return shares[b] - shares[a]; });
        var html = '';
        for (var k = 0; k < order.length; k++) {
            var ti = order[k];
            html += '<span' + (ti === mine ? ' class="me"' : '') + '>' + (k + 1) + '. <i style="font-style:normal;color:' + cols[ti % 3] + '">\u25CF</i> ' + /* <i>: every span in the box is a block */ /* i18n-ok: a coloured dot symbol */
                Math.round((+pie[ti] || 0) * 100) + '%</span>';
        }
        application.displayLeaderboard(html);
    } catch (e) { }
}
function _lmElTeamsActive(client: LmElClient | null | undefined): boolean {
    return !!(client && client.socket && client._lmElTeamsSocket === client.socket &&
        (client.serverType === 'expandingland' || client.isLegendWorld === true));
}
/* Expanding Land chat (opcode 99) carries the sender's name, flags and the colour of one of their
 * cells, but no player or cell id (LegendWorld pkt_chat_message). A guest with no nick is sent as
 * the placeholder "An unnamed cell" (a logged-in player without a nick gets the account name, on
 * the cells too). Nothing tells which cells are a guest's, so such lines get a translated label in
 * the chat box and popups and are never drawn over a cell (else a player really named "An unnamed
 * cell" would show every guest's lines). Returns the label, or null for any other sender. */
var LM_EL_UNNAMED_SENDER = 'An unnamed cell';
function _lmElChatSender(name: string, official: unknown, isLegendWorld: unknown): string | null {
    if (!isLegendWorld || official || name !== LM_EL_UNNAMED_SENDER) return null;
    var label = typeof lmT === 'function' ? lmT('pkg.z2.unnamedSender') : '';
    return label && label !== 'pkg.z2.unnamedSender' ? label : name;
}
/* "An unnamed cell: text" with the label in front instead (other lines unchanged) */
function _lmElChatRelabel(line: string, label: string | null): string {
    var pre = LM_EL_UNNAMED_SENDER + ': ';
    return label && line.indexOf(pre) === 0 ? label + ': ' + line.slice(pre.length) : line;
}
/* Expanding Land team chat (opcode 202, no public chat 99): with a clan tag (same-tag players),
 * or in Teams mode without one (the server sends it to your own team) */
function _lmElTeamChat(client: LmElClient | null | undefined): boolean {
    return !!(client && client.isLegendWorld && ((ogarcopythelb.clanTag && ogarcopythelb.clanTag.length > 0) || _lmElTeamsActive(client)));
}
function _isExpandingLandClient(
    client: LmElClient | null | undefined
): boolean {
    return !!(
        client &&
        (
            client.serverType ===
                'expandingland' ||
            client.isLegendWorld ===
                true ||
            client.gameMode ===
                ':expandingland'
        )
    );
}
function _elCanDrawImageNode(
    node: LmElImageNodeLike | null | undefined
): boolean {
    if (!node) {
        return false;
    }
    /*
     * Video skin.
     */
    if (
        typeof node.readyState ===
            'number' &&
        typeof node.videoWidth ===
            'number'
    ) {
        return (
            node.readyState >= 2 &&
            node.videoWidth > 0
        );
    }
    /*
     * Image / canvas.
     */
    return !!(
        Number(
            node.naturalWidth
        ) ||
        Number(
            node.videoWidth
        ) ||
        Number(
            node.width
        )
    );
}
function _elResolveDeathSkinNode(
    cell: LmElCell | null
): LmElSkinNode | null {
    if (
        !cell ||
        !cell.targetNick ||
        typeof application ===
            'undefined' ||
        !application ||
        typeof application
            .getCustomSkin !==
            'function'
    ) {
        return null;
    }
    try {
        var node =
            application
                .getCustomSkin(
                    cell.targetNick,
                    cell.color,
                    cell.skin
                );
        return _elCanDrawImageNode(
            node
        )
            ? node
            : null;
    }
    catch (error) {
        return null;
    }
}
function _elScreenSnapshotForCell(
    cell: LmElCell | null,
    renderer: LmElRenderView | null
): LmElDeathPiece | null {
    if (
        !cell ||
        !renderer
    ) {
        return null;
    }
    var scale =
        Number(
            renderer.scale
        ) > 0
            ? Number(
                renderer.scale
            )
            : 1;
    var camX =
        Number.isFinite(
            Number(
                renderer.camX
            )
        )
            ? Number(
                renderer.camX
            )
            : 0;
    var camY =
        Number.isFinite(
            Number(
                renderer.camY
            )
        )
            ? Number(
                renderer.camY
            )
            : 0;
    var width =
        Number(
            renderer.canvasWidth
        ) ||
        window.innerWidth ||
        1;
    var height =
        Number(
            renderer.canvasHeight
        ) ||
        window.innerHeight ||
        1;
    return {
        id:
            cell.id,
        screenX:
            (
                Number(
                    cell.x
                ) -
                camX
            ) *
                scale +
            width *
                0.5,
        screenY:
            (
                Number(
                    cell.y
                ) -
                camY
            ) *
                scale +
            height *
                0.5,
        screenR:
            Math.max(
                1,
                Number(
                    cell.size ||
                    0
                ) *
                    scale
            ),
        worldX:
            Number(
                cell.x
            ) || 0,
        worldY:
            Number(
                cell.y
            ) || 0,
        worldR:
            Number(
                cell.size
            ) || 0,
        color:
            (
                typeof cell.color ===
                    'string' &&
                cell.color
            )
                ? cell.color
                : '#808080',
        skinNode:
            _elResolveDeathSkinNode(
                cell
            )
    };
}
/*
 * Remember the player every live frame BEFORE a death packet is capable
 * of deleting the player's cells.
 */
function _rememberExpandingLandPlayerVisual(
    client: LmElClient | null | undefined
): void {
    if (
        !client ||
        !_isExpandingLandClient(
            client
        ) ||
        !client.play ||
        !client.playerCells ||
        !client.playerCells.length ||
        !window.drawRender
    ) {
        return;
    }
    var renderer =
        window.drawRender;
    var pieces: LmElDeathPiece[] =
        [];
    var largestCell: LmElCell | null =
        null;
    for (
        var i = 0;
        i <
            client.playerCells.length;
        i++
    ) {
        var playerCell =
            client.playerCells[
                i
            ];
        if (
            !playerCell ||
            playerCell.removed ||
            playerCell.isFood ||
            playerCell.isEjected
        ) {
            continue;
        }
        var snapshot =
            _elScreenSnapshotForCell(
                playerCell,
                renderer
            );
        if (!snapshot) {
            continue;
        }
        pieces.push(
            snapshot
        );
        if (
            !largestCell ||
            Number(
                playerCell.size
            ) >
                Number(
                    largestCell.size
                )
        ) {
            largestCell =
                playerCell;
        }
    }
    if (
        !pieces.length ||
        !largestCell
    ) {
        return;
    }
    /*
     * Search for the most plausible eater WHILE the live world still
     * exists.
     */
    var eaterCell: LmElCell | null =
        null;
    var bestDistSq =
        Infinity;
    for (
        var j = 0;
        client.cells &&
        j < client.cells.length;
        j++
    ) {
        var candidate =
            client.cells[
                j
            ];
        if (
            !candidate ||
            candidate ===
                largestCell ||
            candidate.removed ||
            candidate.invisible ||
            candidate.isFood ||
            candidate.isEjected ||
            candidate.isVirus ||
            candidate.isPlayerCell ||
            candidate.isPlayerCellMulti ||
            Number(
                candidate.size
            ) <=
                Number(
                    largestCell.size
                ) *
                    1.10
        ) {
            continue;
        }
        var dx =
            Number(
                candidate.x
            ) -
            Number(
                largestCell.x
            );
        var dy =
            Number(
                candidate.y
            ) -
            Number(
                largestCell.y
            );
        var distSq =
            dx *
                dx +
            dy *
                dy;
        var maxDistance =
            Number(
                candidate.size
            ) +
            Number(
                largestCell.size
            ) *
                1.75;
        if (
            distSq >
            maxDistance *
                maxDistance
        ) {
            continue;
        }
        if (
            distSq <
            bestDistSq
        ) {
            bestDistSq =
                distSq;
            eaterCell =
                candidate;
        }
    }
    client
        ._elLastPlayerVisualSnapshot =
        {
            capturedAt:
                Date.now(),
            pieces:
                pieces,
            eater:
                eaterCell
                    ? _elScreenSnapshotForCell(
                        eaterCell,
                        renderer
                    )
                    : null
        };
}
/*
 * Start the guaranteed top-layer death effect.
 *
 * This may be called from:
 *
 *      protobuf Game Over
 *      eat-pair
 *      final remove-list condition
 *
 * Duplicate calls are ignored.
 */
function _startExpandingLandDeathVisual(
    client: LmElClient | null | undefined,
    reason?: string
): boolean {
    if (
        /* none for a death Replay Studio handles again to rebuild (lmReplayChatCut) */
        window._lmReplayQuiet ||
        !client ||
        !_isExpandingLandClient(
            client
        ) ||
        !window.drawRender
    ) {
        return false;
    }
    var now =
        Date.now();
    /*
     * One cinematic per death.
     */
    if (
        _elDeathVisual &&
        _elDeathVisual.active &&
        now -
            _elDeathVisual
                .startTime <
            _DEATH_SLOWMO_ANIM +
                150
    ) {
        return true;
    }
    /*
     * If Game Over arrived before opcode 16, the player still exists.
     * Capture it immediately.
     */
    _rememberExpandingLandPlayerVisual(
        client
    );
    var remembered =
        client
            ._elLastPlayerVisualSnapshot;
    var renderer =
        window.drawRender;
    /*
     * LAST RESORT.
     *
     * A valid player death must never again result in ZERO visible FX.
     *
     * If packet ordering somehow prevented us from obtaining a cell
     * snapshot, render a fallback at the camera center.
     */
    if (
        !remembered ||
        !remembered.pieces ||
        !remembered.pieces.length ||
        now -
            Number(
                remembered
                    .capturedAt ||
                0
            ) >
            2000
    ) {
        var fallbackScale =
            Number(
                renderer.scale
            ) > 0
                ? Number(
                    renderer.scale
                )
                : 1;
        remembered =
            {
                capturedAt:
                    now,
                pieces:
                    [
                        {
                            id:
                                0,
                            screenX:
                                (
                                    Number(
                                        renderer
                                            .canvasWidth
                                    ) ||
                                    window.innerWidth ||
                                    1
                                ) *
                                    0.5,
                            screenY:
                                (
                                    Number(
                                        renderer
                                            .canvasHeight
                                    ) ||
                                    window.innerHeight ||
                                    1
                                ) *
                                    0.5,
                            screenR:
                                Math.max(
                                    24,
                                    Math.min(
                                        140,
                                        Number(
                                            client
                                                .playerSize ||
                                            60
                                        ) *
                                            fallbackScale
                                    )
                                ),
                            color:
                                client.playerColor ||
                                '#808080',
                            skinNode:
                                null
                        }
                    ],
                eater:
                    null
            };
    }
    var pieces: LmElDeathPiece[] =
        [];
    var largestPiece: LmElDeathPiece | null =
        null;
    for (
        var k = 0;
        k <
            remembered.pieces.length;
        k++
    ) {
        var src =
            remembered.pieces[
                k
            ];
        var piece =
            {
                id:
                    src.id,
                screenX:
                    src.screenX,
                screenY:
                    src.screenY,
                screenR:
                    src.screenR,
                color:
                    src.color,
                skinNode:
                    src.skinNode
            };
        pieces.push(
            piece
        );
        if (
            !largestPiece ||
            piece.screenR >
                largestPiece.screenR
        ) {
            largestPiece =
                piece;
        }
    }
    var eater =
        remembered.eater
            ? {
                id:
                    remembered
                        .eater
                        .id,
                screenX:
                    remembered
                        .eater
                        .screenX,
                screenY:
                    remembered
                        .eater
                        .screenY,
                screenR:
                    remembered
                        .eater
                        .screenR,
                color:
                    remembered
                        .eater
                        .color,
                skinNode:
                    remembered
                        .eater
                        .skinNode
            }
            : null;
    /* remembered.pieces is never empty here (checked above, or the one fallback piece), so the
     * loop has set largestPiece (the casts below) */
    var targetX =
        eater
            ? eater.screenX
            :  ((largestPiece) as LmElDeathPiece)
                .screenX;
    var targetY =
        eater
            ? eater.screenY
            :  ((largestPiece) as LmElDeathPiece)
                .screenY;
    var particles: LmDeathParticle[] =
        [];
    if (
        typeof defaultmapsettings ===
            'undefined' ||
        defaultmapsettings
            .deathParticles !==
            false
    ) {
        var baseR =
            Math.max(
                3,
                Math.min(
                    28, ((largestPiece) as LmElDeathPiece)
                        .screenR *
                        _DEATH_PARTICLE_SIZE_RATIO
                )
            );
        for (
            var p = 0;
            p <
                _DEATH_PARTICLE_COUNT;
            p++
        ) {
            var angle =
                Math.random() *
                Math.PI *
                2;
            var speed =
                _DEATH_PARTICLE_SPEED *
                (
                    0.45 +
                    Math.random() *
                        0.55
                );
            particles.push(
                {
                    x:
                         ((largestPiece) as LmElDeathPiece)
                            .screenX,
                    y:
                         ((largestPiece) as LmElDeathPiece)
                            .screenY,
                    vx:
                        Math.cos(
                            angle
                        ) *
                        speed,
                    vy:
                        Math.sin(
                            angle
                        ) *
                        speed,
                    r:
                        baseR *
                        (
                            0.65 +
                            Math.random() *
                                0.70
                        ),
                    color:
                         ((largestPiece) as LmElDeathPiece)
                            .color ||
                        '#808080',
                    duration:
                        _DEATH_PARTICLE_DURATION *
                        (
                            0.85 +
                            Math.random() *
                                0.30
                        )
                }
            );
        }
    }
    /*
     * The overlay owns the final player's particle burst.
     *
     * Throw away lower world-space particles so we cannot get a duplicate
     * burst underneath the guaranteed overlay.
     */
    _deathParticles.length =
        0;
    _elDeathVisual =
        {
            active:
                true,
            startTime:
                now,
            duration:
                _DEATH_SLOWMO_ANIM,
            pieces:
                pieces,
            eater:
                eater,
            targetX:
                targetX,
            targetY:
                targetY,
            particles:
                particles,
            reason:
                reason ||
                'death'
        };
    /*
     * Also pulse the real surviving eater when it is still available.
     */
    if (eater && client.indexedCells) {
        var liveEater = client.indexedCells[eater.id];
        if (liveEater && defaultmapsettings.eatPulse !== false) {
            liveEater._eatPulseTime = now;
        }
    }
    /*
     * COMPLETE render-stack shake.
     */
    _screenShakeStart =
        now;
    /*
     * Nothing from the death UI is permitted to appear before 650 ms.
     */
    window
        ._elDeathUiLockedUntil =
        Math.max(
            Number(
                window
                    ._elDeathUiLockedUntil
            ) ||
                0,
            now +
                _DEATH_SLOWMO_ANIM +
                50
        );
    console.log(
        '[EL DEATH FX] guaranteed cinematic started',
        {
            reason:
                _elDeathVisual
                    .reason,
            pieces:
                pieces.length,
            eaterId:
                eater
                    ? eater.id
                    : null
        }
    );
    return true;
}
function _drawExpandingLandDeathSnapshotCell(
    ctx: CanvasRenderingContext2D,
    snapshot: LmElDeathPiece,
    x: number,
    y: number,
    radius: number,
    alpha: number
): void {
    if (
        !ctx ||
        !snapshot ||
        radius <= 0 ||
        alpha <= 0
    ) {
        return;
    }
    ctx.save();
    ctx.globalAlpha =
        Math.max(
            0,
            Math.min(
                1,
                alpha
            )
        );
    /*
     * Always draw a real color body first.
     *
     * A skin failure must NEVER make the cinematic cell transparent.
     */
    ctx.beginPath();
    ctx.arc(
        x,
        y,
        radius,
        0,
        Math.PI *
            2
    );
    ctx.fillStyle =
        snapshot.color ||
        '#808080';
    ctx.fill();
    /*
     * Optional skin.
     */
    if (
        snapshot.skinNode &&
        _elCanDrawImageNode(
            snapshot.skinNode
        )
    ) {
        try {
            ctx.save();
            ctx.beginPath();
            ctx.arc(
                x,
                y,
                radius,
                0,
                Math.PI *
                    2
            );
            ctx.clip();
            ctx.drawImage(
                snapshot.skinNode,
                x -
                    radius,
                y -
                    radius,
                radius *
                    2,
                radius *
                    2
            );
            ctx.restore();
        }
        catch (error) {
            /*
             * Color body already exists.
             */
        }
    }
    ctx.restore();
}
/* Pre-rendered blob cache — one tiny canvas per colour. */
var _particleBlobCache: Record<string, HTMLCanvasElement> = {};
function _getParticleBlob(color: string): HTMLCanvasElement {
    if (_particleBlobCache[color]) return _particleBlobCache[color];
    var sz = 32;
    var c = document.createElement('canvas');
    c.width = c.height = sz;
    /* a new canvas: its first getContext('2d') is never null */
    var cx =  ((c.getContext('2d')) as CanvasRenderingContext2D);
    var g = cx.createRadialGradient(sz / 2, sz / 2, 0, sz / 2, sz / 2, sz / 2);
    g.addColorStop(0, color);
    g.addColorStop(0.6, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    cx.fillStyle = g;
    cx.beginPath();
    cx.arc(sz / 2, sz / 2, sz / 2, 0, Math.PI * 2);
    cx.fill();
    /* Limit cache to ~100 entries */
    var keys = Object.keys(_particleBlobCache);
    if (keys.length > 100) delete _particleBlobCache[keys[0]];
    _particleBlobCache[color] = c;
    return c;
}
function _spawnDeathBurst(wx: number, wy: number, victimSize: number, victimColor: string, keepColour?: boolean): void {
    if (defaultmapsettings.reducedMotion) return;
    /*
     * During the final Expanding Land local-player cinematic, the dedicated
     * top overlay owns the particle burst.
     */
    if (
        _elDeathVisual &&
        _elDeathVisual.active &&
        _isExpandingLandClient(
            typeof LM !==
                'undefined'
                ? LM
                : null
        )
    ) {
        return;
    }
    if (
        !defaultmapsettings
            .deathParticles
    ) {
        return;
    }
    var col = victimColor || '#808080';
    /* Dying Light on: its few colours instead of the victim's (a virus keeps its own); the same
     * count and cap */
    var _dlPal = null;
    if (_lmDl && !keepColour && _lmDlApi && typeof _lmDlApi.particlePalette === 'function') {
        try { _dlPal = _lmDlApi.particlePalette(); } catch (e) { _dlPal = null; }
        if (!_dlPal || !_dlPal.length) _dlPal = null;
    }
    var baseR = victimSize * _DEATH_PARTICLE_SIZE_RATIO;
    for (var i = 0; i < _DEATH_PARTICLE_COUNT; i++) {
        var angle = Math.random() * Math.PI * 2;
        var speed = _DEATH_PARTICLE_SPEED * (0.4 + Math.random() * 0.6);
        _deathParticles.push({
            x: wx,
            y: wy,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            r: baseR * (0.6 + Math.random() * 0.8),
            color: _dlPal ? _dlPal[i % _dlPal.length] : col,
            born: Date.now(),
            duration: _DEATH_PARTICLE_DURATION * (0.7 + Math.random() * 0.6)
        });
    }
    /* Hard cap to avoid runaway memory in mass-eat scenarios */
    if (_deathParticles.length > 300) {
        _deathParticles.splice(0, _deathParticles.length - 300);
    }
}
/* ─── §3.2 defaultmapsettings — Gameplay Toggles ─── */
window._lmCore_theme_presets = true;
