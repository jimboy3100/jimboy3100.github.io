// @ts-check
/* gui-context-chat.js — GUI bot events, context menus, animated skin scheduler, consoleNotice, param utils.
 * Extracted from LMexpress/engine/ogario.v4.js (L90992-L91793).
 */

/* setGUIEvents runs once the Bots panel is built: its elements are there (LmBotsPanelId) */
function setGUIEvents() {
    document.getElementById('botsAmount').addEventListener('keypress', e => {
        e.preventDefault()
    })
    /* the bot server address is gone: forget one saved before */
    try { localStorage.removeItem('localstoredBotsRemoteIP') } catch (e) { }
    /* a blocked storage throws: null, as nothing stored (a throw stopped this boot step). Inline:
     * ogario.v4.js can load this file before utils/_namespace.js (window.lmUtil) */
    var storedbotsname: string | null = null, storedbotsamount: string | number | null = null;
    try {
        storedbotsname = localStorage.getItem("localStoredBotsName");
        storedbotsamount = localStorage.getItem("localStoredBotsAmount");
    } catch (e) { }
    if (storedbotsname == null || storedbotsname === "") {
        storedbotsname = "Legendmod|ml";
    }
    window.bots.nameLM = storedbotsname;
    $('#botsNameLM').val(storedbotsname)
    if (storedbotsamount == null || storedbotsamount === "") {
        storedbotsamount = window._lmBotsMax;

    }
    /* localStorage returns a string; "50" + 20 would concatenate to "5020". A value saved before
       the 20 limit (50, 190) is brought down to 20. */
    window.bots.amount = window._lmBotsClampAmount(storedbotsamount);
    $('#botsAmount').val(window.bots.amount)
    document.getElementById('botsNameLM').addEventListener('change', /** @this {HTMLInputElement} */ function (this: HTMLInputElement) {
        document.getElementById('botsNameLM').value = document.getElementById('botsNameLM').value.replace(/[^\x20-\x7E]/g, '');
        window.bots.nameLM = this.value
        /* a full or blocked storage: the name is used, not kept (inline try: see above) */
        try { localStorage.setItem('localStoredBotsName', window.bots.nameLM) } catch (e) { }
    })
    document.getElementById('botsAmount').addEventListener('change', /** @this {HTMLInputElement} */ function (this: HTMLInputElement) {
        /* Update first, then save the new value (it used to save the previous one). */
        window.bots.amount = window._lmBotsClampAmount(this.value)
        /* the number as text: what the value setter and setItem made of it */
        if (String(this.value) !== String(window.bots.amount)) this.value = String(window.bots.amount)
        try { localStorage.setItem('localStoredBotsAmount', String(window.bots.amount)) } catch (e) { }
    })
    /* Start: one click. Checks first, then connects to the bots when needed (browser worker or
       the bot server of the address field: connectionBots.ensure) and starts once connected
       (onopen runs botsStart again). Double clicks: the Start button is hidden from the first
       click (Stop instead) and a Start already waiting for the connection is not repeated. */
    function botsStart() {
        var cb = window.connectionBots
        var _lmRawT = function (key: string, en: string, vars?: unknown[]): string {
            var s = (window.lmT && window.lmT(key, vars)) || ''
            if (!s || s === key) {
                s = en
                if (vars) {
                    for (var vi = 0; vi < vars.length; vi++) s = s.replace('{' + vi + '}', String(vars[vi]))
                }
            }
            return String(s)
        }
        /** @param {string} msg */
        var refuse = function (msg: string) {
            toastr.info('<b>[' + _lmG1e(Premadeletter123) + ']:</b> ' + _lmG1e(msg))
            cb.buttons(false)
        }
        if (window.userBots.startedBots && !cb.stopping() || window.userBots.startSent) {
            toastr.info('<b>[' + _lmG1e(Premadeletter123) + ']:</b> ' + _lmTH('game2.brBotsRunning', 'Bots already running'))
            return
        }
        if (cb.pending === 'start') return
        if (!legendmod.ws || !window.EnvConfig.configVersion || !window.master.clientVersion) return refuse(_lmRawT('game2.brNoGameServer', 'Not connected to game server'))
        /* delt.io: no bots there (owner 2026-12-15, protocols/deltio.js noAuto) */
        if (window.lmDeltio && window.lmDeltio.noAuto('bots')) return refuse(lmT('game2.deltioNoAuto'))
        /* The bots join agar.io game servers only (they need its connection key); every agar.io mode. */
        if (!legendmod.integrity) return refuse(_lmRawT('game1.bots.agarOnly', 'The bots work on agar.io servers only.'))
        if (!window.bots.amount) return refuse(lmT('game2.botsAmount'))
        /* players + bots + 1 (the player) stay at most 180 (the whole agar.io leaderboard is every player) */
        var _lmBotsTotal = (legendmod.leaderboard && legendmod.leaderboard.length) || 0
        var _lmBotsRoom = window._lmBotsServerMax - _lmBotsTotal - 1
        if (_lmBotsRoom < 1) return refuse(_lmRawT('pkg.bots.serverFull', 'This server has {0} players: bots are added only while players, bots and you stay at most {1}.', [_lmBotsTotal, window._lmBotsServerMax]))
        if (typeof window._brResetFill === 'function') window._brResetFill()
        cb.buttons(true)
        /* the previous bots are still stopping: start when they have (message 2) */
        if (cb.stopping()) { cb.pending = 'start'; return }
        if (!cb.ensure('start')) return
        /* Clamp this session only: the saved amount stays what the user typed. */
        var _lmBotsN = Math.max(1, Math.min(window._lmBotsClampAmount(window.bots.amount), _lmBotsRoom));
        window.userBots.startSent = true
        /* this session replaces bots still waiting to follow from the previous server */
        if (typeof window._lmBotsForget === 'function') window._lmBotsForget()
        window.userBots.sessionAmount = _lmBotsN
        cb.send(window.buffers.startBots(legendmod.ws, window.gameBots.protocolVersion, window.gameBots.clientVersion, window.userBots.isAlive, _lmBotsUtf8Raw(window.bots.nameLM), _lmBotsN))
        if (legendmod.gameMode != ":party") cb.send(window.buffers.sendMode(_lmBotsUtf8Raw(ogarcopythelb && ogarcopythelb.nick)))
        _lmPublishBotsPresence()
    }
    function _lmBotsUtf8Raw(s: unknown): string {
        var str = String(s == null ? '' : s);
        try {
            return window.unescape(window.encodeURIComponent(str));
        } catch (_e) {
            if (typeof TextEncoder === 'function') {
                var bytes = new TextEncoder().encode(str), out = '';
                for (var bi = 0; bi < bytes.length; bi++) out += String.fromCharCode(bytes[bi]);
                return out;
            }
            return str;
        }
    }
    window._lmBotsStart = botsStart
    document.getElementById('startBots').addEventListener('click', () => botsStart())
    document.getElementById('stopBots').addEventListener('click', () => {
        window._lmBotsStop()
    })
    /* the Bots AI line switches the AI (Enter / Space too) */
    var aiLine = document.getElementById('aiTextBots')
    aiLine.addEventListener('click', () => { window._lmBotsAiToggle() })
    aiLine.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); window._lmBotsAiToggle() }
    })
    window._lmBotsAiShow()

    /* "On this server": the players of the game server. agar.io sends the whole leaderboard (every
       player in the arena, opcode 53), so it is counted like the leaderboard footer: a name that
       appears more than twice is a group of bots. Battle Royale: the lobby's player count (178).
       No capacity: agar.io sends none, so none is made up. Other servers: their board is a top 10 only. */
    function botsServerPlayersText() {
        var lm = window.legendmod
        if (!lm || !lm.ws) return lmT('game1.bots.waiting')
        if (!lm.integrity) return '-'
        /**
         * @param {number} n
         * @param {string} one
         * @param {string} many
         */
        var count = function (n: number, one: string, many: string) { return lmT(n === 1 ? one : many, [n]) }
        if (lm.gameMode === ':battleroyale') {
            var brN = lm.battleRoyale && lm.battleRoyale.players
            return brN ? count(brN, 'game2.sbPlayer', 'game2.sbPlayers') : lmT('game1.bots.waiting')
        }
        var lb = lm.leaderboard || []
        if (!lb.length) return lmT('game1.bots.waiting')
        var seen: Record<string, number> = Object.create(null), bots = 0, i
        for (i = 0; i < lb.length; i++) { var k = '#' + (lb[i] && lb[i].nick); seen[k] = (seen[k] || 0) + 1 }
        for (var name in seen) if (seen[name] > 2) bots += seen[name]
        return count(lb.length - bots, 'game2.sbPlayer', 'game2.sbPlayers') + (bots > 0 ? ' · ' + count(bots, 'game2.sbBot', 'game2.sbBots') : '')
    }
    window._lmBotsServerPlayersText = botsServerPlayersText
    /* No timer: written when the panel opens (applyQuickPanels), on every leaderboard and Battle
       Royale lobby update of the main connection (handleLeaderboard) and on a server switch.
       While the panel is closed nothing is done (its flag equals what is shown). */
    window._lmBotsServerPlayersRefresh = function () {
        if (!defaultmapsettings.showQuickBots) return
        var el = document.getElementById('botsServerPlayers')
        if (!el) return
        var text = botsServerPlayersText()
        if (el.textContent !== text) el.textContent = text
    }

    /* ─── Battle Royale lobby fill ─── */
    window._brFilling = false

    function _lmPublishBotsPresence(): void {
        var ub = window.userBots, cb = window.connectionBots
        var on = !!(
            (ub && (ub.startedBots || ub.startSent || ((ub.spawned || 0) > 0))) ||
            (cb && (cb.pending === 'start' || cb.pending === 'fill' || !!cb.live)) ||
            !!window._brFilling
        )
        if (window.LM) {
            window.LM.presenceFeatures = window.LM.presenceFeatures || {}
            window.LM.presenceFeatures.bots = on
        }
        if (window._lmHooks) window._lmHooks.emit('presenceFeatures', { bots: on })
    }

    /* No timer: runs on every Battle Royale lobby packet of the main connection (176 countdown,
       177 battle begun, 178 lobby players, 180 end), when our bots' count changes (bot messages
       2 and 4, Stop, the bot connection closing) and on a server or mode switch (syncQuickPanels). */
    function brUpdateSection() {
        _lmPublishBotsPresence()
        var sec = document.getElementById('brBotsSection')
        if (!sec) return
        var isBR = legendmod.gameMode === ':battleroyale'
        sec.style.display = isBR ? '' : 'none'
        if (!isBR) { brStopFilling(); return }
        var br = legendmod.battleRoyale
        if (window._brFilling && br.started) {
            /* the battle has begun (177): the bots of the fill leave; during the countdown (176) they stay so it is not cancelled */
            toastr.success('<b>[' + _lmG1e(Premadeletter123) + ']:</b> ' + _lmTH('game2.brGameStarted', 'BR game started!'))
            brStopFilling()
        }
        var status = document.getElementById('brLobbyStatus')
        if (!status) return
        /* 178 sends the players of the lobby before the battle too; 176 = countdown, 177 = battle begun. */
        var text
        if (br.players || br.started || br.countdown) {
            var stateStr = br.started ? _lmMhT('game2.brStateInGame', 'In game') : br.countdown ? _lmMhT('game2.brStateStarting', 'Starting') : _lmMhT('game2.brStateWaiting', 'Waiting')
            /* our bots in the lobby: the spawned bots of this session (message 4), never more than the lobby */
            var ours = window.userBots.startedBots || window.userBots.startSent ? Math.min(window.userBots.spawned || 0, br.players || 0) : 0
            text = ours > 0
                ? _lmMhT('game2.brPlayersBots', 'Players: {0} ({1} real + {2} bots) | State: {3}').replace('{0}', br.players).replace('{1}', /** @type {unknown} replace() makes the count a string */ ((br.players - ours) as unknown as string)).replace('{2}', /** @type {unknown} replace() makes the count a string */ ((ours) as unknown as string)).replace('{3}', stateStr)
                : _lmMhT('game2.brPlayers', 'Players: {0} | State: {1}').replace('{0}', br.players).replace('{1}', stateStr)
        } else {
            text = _lmMhT('game2.brNotInLobby', 'Not in lobby yet')
        }
        /* a live line: a language change must not put the first "Waiting for lobby data" back
           over it (data-i18n); the language change rewrites it here instead (LMi18n.onChange) */
        if (status.removeAttribute) status.removeAttribute('data-i18n')
        if (status.textContent !== text) status.textContent = text
    }

    /* Forget a fill (its buttons) without touching the bots: after Stop bots, a manual
       Start or the end of the session, so the end of a fill can never stop bots started by hand. */
    function brResetFill() {
        if (window.connectionBots.pending === 'fill') window.connectionBots.pending = null
        if (!window._brFilling) return false
        window._brFilling = false
        var fillBtn = document.getElementById('brFillLobby')
        var stopBtn = document.getElementById('brStopFill')
        if (fillBtn) fillBtn.style.display = ''
        if (stopBtn) stopBtn.style.display = 'none'
        return true
    }
    function brStopFilling() {
        // Stop the bots of this fill, also while they are still starting (no-op when no fill runs)
        if (brResetFill()) window._lmBotsStop()
    }
    window._brStopFilling = brStopFilling
    window._brResetFill = brResetFill

    /* Fill lobby: one click. Like Start, it connects through connectionBots.ensure('fill') and
       runs again once connected (onopen); every check is made again then. */
    function brFill() {
        var cb = window.connectionBots
        if (cb.pending === 'fill') return
        if (legendmod.gameMode !== ':battleroyale') {
            toastr.warning('<b>[' + _lmG1e(Premadeletter123) + ']:</b> ' + _lmTH('game2.brModeRequired', 'Battle Royale mode required'))
            return
        }
        if (!legendmod.integrity) {
            toastr.info('<b>[' + _lmG1e(Premadeletter123) + ']:</b> ' + _lmTH('game1.bots.agarOnly', 'The bots work on agar.io servers only.'))
            return
        }
        if (!legendmod.ws || !window.EnvConfig.configVersion || !window.master.clientVersion) {
            toastr.warning('<b>[' + _lmG1e(Premadeletter123) + ']:</b> ' + _lmTH('game2.brNoGameServer', 'Not connected to game server'))
            return
        }
        /* delt.io: no bots there (owner 2026-12-15, protocols/deltio.js noAuto) */
        if (window.lmDeltio && window.lmDeltio.noAuto('bots')) {
            toastr.warning('<b>[' + _lmG1e(Premadeletter123) + ']:</b> ' + _lmG1e(lmT('game2.deltioNoAuto')))
            return
        }
        if (window.userBots.startedBots && !cb.stopping() || window.userBots.startSent || cb.pending === 'start') {
            toastr.info('<b>[' + _lmG1e(Premadeletter123) + ']:</b> ' + _lmTH('game2.brBotsRunning', 'Bots already running'))
            return
        }

        var br = legendmod.battleRoyale
        // Only while the lobby waits: not during the countdown (176) or the battle (177)
        if (br.started || br.countdown) {
            toastr.warning('<b>[' + _lmG1e(Premadeletter123) + ']:</b> ' + _lmTH('game2.brNotWaiting', 'Lobby is not in waiting state'))
            return
        }
        if (!br.players) {
            toastr.info('<b>[' + _lmG1e(Premadeletter123) + ']:</b> ' + _lmTH('game2.brWaitingData', 'Waiting for lobby data…'))
            return
        }
        // Lobby size: the fewest players a countdown started with here (learned), else 15
        var currentPlayers = br.players || 0
        var brRequired = 15
        try { var _lmBrL = parseInt(/** @type {string} parseInt(null) is NaN: no value */ (((window.lmStore || window.localStorage).getItem('lmBrStartPlayers')) as string), 10); if (_lmBrL >= 2 && _lmBrL <= 200) brRequired = _lmBrL } catch (e) { }
        var needed = brRequired - currentPlayers
        if (needed <= 0) {
            toastr.info('<b>[' + _lmG1e(Premadeletter123) + ']:</b> ' + _lmG1e(_lmMhT('game2.brLobbyFull', 'Lobby already has {0} players')).replace('{0}', _lmG1e(String(currentPlayers))))
            return
        }
        /* players + bots + 1 (the player) stay at most 180 */
        needed = Math.min(needed, window._lmBotsServerMax - currentPlayers - 1)
        if (needed < 1) {
            toastr.info('<b>[' + _lmG1e(Premadeletter123) + ']:</b> ' + _lmG1e(_lmMhT('game2.brLobbyFull', 'Lobby already has {0} players')).replace('{0}', _lmG1e(String(currentPlayers))))
            return
        }
        /* the previous bots are still stopping (Stop fill, the battle began, a server switch):
           the bot core would drop this start, so it fills when they have stopped (message 2) */
        if (cb.stopping()) {
            cb.pending = 'fill'
            toastr.info('<b>[' + _lmG1e(Premadeletter123) + ']:</b> ' + lmT('game1.bots.stopping'))
            return
        }
        if (!cb.ensure('fill')) {
            toastr.info('<b>[' + _lmG1e(Premadeletter123) + ']:</b> ' + _lmTH('game2.brConnecting', 'Connecting to bot server…'))
            return
        }
        /* This session only: the user's own bot amount setting is not changed. */
        window.userBots.startSent = true
        if (typeof window._lmBotsForget === 'function') window._lmBotsForget()
        window.userBots.sessionAmount = needed
        cb.buttons(true)
        cb.send(window.buffers.startBots(
            legendmod.ws,
            window.gameBots.protocolVersion,
            window.gameBots.clientVersion,
            window.userBots.isAlive,
            _lmBotsUtf8Raw(window.bots.nameLM),
            needed
        ))
        cb.send(window.buffers.sendMode(_lmBotsUtf8Raw(ogarcopythelb && ogarcopythelb.nick)))

        window._brFilling = true
        _lmPublishBotsPresence()
        var brFillBtn = document.getElementById('brFillLobby')
        var brStopBtn = document.getElementById('brStopFill')
        if (brFillBtn) brFillBtn.style.display = 'none'
        if (brStopBtn) brStopBtn.style.display = ''
        toastr.info('<b>[' + _lmG1e(Premadeletter123) + ']:</b> ' + _lmG1e(_lmMhT('game2.brFilling', 'Filling BR lobby with {0} bots…')).replace('{0}', _lmG1e(String(needed))))

        /* No watcher timer: the fill stops when the battle begins or the mode changes (brUpdateSection,
           run by the lobby packets and the server switch) and when the bot connection closes (onclose). */
        brUpdateSection()
    }
    window._lmBrFill = brFill
    window._brUpdateSection = brUpdateSection
    /* no timer rewrites the lobby line: a language change does */
    if (window.LMi18n && typeof window.LMi18n.onChange === 'function') window.LMi18n.onChange(function () { brUpdateSection() })
    document.getElementById('brFillLobby').addEventListener('click', () => brFill())

    document.getElementById('brStopFill').addEventListener('click', brStopFilling)
    brUpdateSection()
}


/**
 * A teammate on the minimap and the team list (application.teamPlayers).
 * @constructor
 * @param {number | string} envId
 * @param {string} cb nick
 * @param {string} i skin id
 * @param {string} s skin URL
 */
interface minimapCell { id: string | number; nick: string; skinID: string; skinURL: string; lbgpi: number; x: number; y: number; lastX: number; lastY: number; positionInitialized: boolean; _lmPosAt?: number; _elRawCoords?: boolean; mass: number; clanTag: string; color: string | null; customColor: string; alive: boolean; updateTime: number | null; pi2: number; _nickCache: HTMLCanvasElement | null; _nickCacheKey: string | null; setColor(i: unknown, inRevIdx: unknown): void; setPosition(px: number, py: number): void; _buildNickCacheKey(): string; _renderNickCache(): void; drawPosition(options: CanvasRenderingContext2D, margin: number, mult: number, startcode: unknown, endcode: unknown, value: string): boolean; }
function minimapCell(this: minimapCell, envId: number | string, cb: string, i: string, s: string) {
    this.id = envId;
    this.nick = cb;
    this.skinID = i;
    this.skinURL = s;
    this.lbgpi = -1; //Sonia4

    /*
     * Raw target position (set by server updates).
     * These are the "ground truth" coordinates.
     */
    this.x = 0;
    this.y = 0;

    /*
     * Animated display position (what we actually render).
     * Lerps toward x/y each frame for smooth movement.
     */
    this.lastX = 0;
    this.lastY = 0;

    /*
     * Flag: false until first real position arrives.
     * Prevents the initial lerp-from-origin jump.
     */
    this.positionInitialized = false;

    this.mass = 0;
    this.clanTag = "";
    /** @type {string | null} */
    this.color = null;
    this.customColor = defaultSettings.miniMapTeammatesColor;
    this.alive = false;
    /** @type {number | null} */
    this.updateTime = null;
    this.pi2 = 2 * Math.PI;

    /*
     * Nick canvas cache.
     * Stores a pre-rendered offscreen canvas of the nick text
     * so we don't call fillText/strokeText every frame.
     */
    /** @type {HTMLCanvasElement | null} */
    this._nickCache = null;     /* offscreen canvas */
    /** @type {string | null} */
    this._nickCacheKey = null;  /* cache invalidation key */

    /**
     * @this {minimapCell}
     * @param {unknown} i
     * @param {unknown} inRevIdx
     */
    this.setColor = function (this: minimapCell, i: unknown, inRevIdx: unknown) {
        /*
         * Colors come from other players over the team relay and are later
         * inserted into HTML style attributes (teamboard, colored chat nicks).
         * Accept only #rgb / #rrggbb so a crafted value cannot break out.
         */
        /**
         * @param {unknown} value
         * @returns {value is string}
         */
        var isHexColor = function (value: unknown): value is string {
            return typeof value === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value);
        };
        /* the white of a teammate that sent no colour is for the minimap and team list only:
         * _lmColorSent says the colour is the teammate's own, so only then it colours cells */
        if (isHexColor(i)) /** @type {{ _lmColorSent?: boolean }} a field the team colour code reads */ ((this) as { _lmColorSent?: boolean })._lmColorSent = true;
        this.color = isHexColor(i) ? i : (this.color || '#ffffff');
        if (isHexColor(inRevIdx) && 7 === inRevIdx.length) {
            this.customColor = inRevIdx;
        }
    };

    /*
     * Set raw target position.
     * On the very first update, snap animated position
     * to the target immediately (no lerp from 0,0).
     */
    /**
     * @this {minimapCell}
     * @param {number} px
     * @param {number} py
     */
    this.setPosition = function (this: minimapCell, px: number, py: number) {
        this.x = px;
        this.y = py;
        /* when this position was observed (#228 TT-R08: the target's position expires by it; a record
         * without a position, which refreshes updateTime, does not change it) */
        this._lmPosAt = Date.now();
        /* Expanding Land: a teammate that ever reports a negative coordinate sends raw centred coordinates (another
         * client); decided here, where his positions are taken, for the minimap, the arrows and Team Target alike
         * (#257 TT-R13: the minimap's drawing loop decided it, so whether the minimap was drawing changed it) */
        if ((px < 0 || py < 0) && window.legendmod && window.legendmod.isLegendWorld) this._elRawCoords = true;
        if (!this.positionInitialized) {
            this.lastX = px;
            this.lastY = py;
            this.positionInitialized = true;
        }
    };

    /*
     * Build a cache key from all settings that affect
     * the nick text appearance.  If anything changes
     * the cached canvas is invalidated.
     */
    /** @this {minimapCell} */
    this._buildNickCacheKey = function (this: minimapCell) {
        return (
            this.nick + '|' +
            defaultSettings.miniMapNickFontWeight + '|' +
            defaultSettings.miniMapNickSize + '|' +
            defaultSettings.miniMapNickFontFamily + '|' +
            defaultSettings.miniMapNickStrokeSize + '|' +
            defaultSettings.miniMapNickStrokeColor + '|' +
            defaultSettings.miniMapNickColor
        );
    };

    /*
     * Render the nick text to an offscreen canvas.
     * Called only when the cache key changes.
     */
    /** @this {minimapCell} */
    this._renderNickCache = function (this: minimapCell) {
        var key = this._buildNickCacheKey();
        if (this._nickCacheKey === key && this._nickCache) {
            return;
        }
        this._nickCacheKey = key;

        var font =
            defaultSettings.miniMapNickFontWeight +
            ' ' +
            defaultSettings.miniMapNickSize +
            'px ' +
            defaultSettings.miniMapNickFontFamily;

        /* Measure text width on a temporary context */
        /* the measuring context is kept on the constructor (minimapCell._measureCtx); a 2d context
         * of a new canvas is never null */
        if (!/** @type {LmMinimapCellCtor} */ ((minimapCell) as LmMinimapCellCtor)._measureCtx) {
            var mc = document.createElement('canvas');
            mc.width = 1;
            mc.height = 1;
            /** @type {LmMinimapCellCtor} */ ((minimapCell) as LmMinimapCellCtor)._measureCtx = /** @type {CanvasRenderingContext2D} */ ((mc.getContext('2d')) as CanvasRenderingContext2D);
        }
        /** @type {CanvasRenderingContext2D} */ ((/** @type {LmMinimapCellCtor} */ ((minimapCell) as LmMinimapCellCtor)._measureCtx) as CanvasRenderingContext2D).font = font;
        var metrics = /** @type {CanvasRenderingContext2D} */ ((/** @type {LmMinimapCellCtor} */ ((minimapCell) as LmMinimapCellCtor)._measureCtx) as CanvasRenderingContext2D).measureText(this.nick);
        var textWidth = Math.ceil(metrics.width);
        var strokePad = defaultSettings.miniMapNickStrokeSize || 0;
        var fontSize = defaultSettings.miniMapNickSize || 10;

        var cw = textWidth + strokePad * 2 + 4;
        var ch = fontSize + strokePad * 2 + 4;

        if (!this._nickCache) {
            this._nickCache = document.createElement('canvas');
        }
        this._nickCache.width = cw;
        this._nickCache.height = ch;
        var ctx = /** @type {CanvasRenderingContext2D} a 2d context of a canvas is never null */ ((this._nickCache.getContext('2d')) as CanvasRenderingContext2D);

        ctx.font = font;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        var cx = cw / 2;
        var cy = ch / 2;

        if (strokePad > 0) {
            ctx.lineWidth = strokePad;
            ctx.strokeStyle = defaultSettings.miniMapNickStrokeColor;
            ctx.strokeText(this.nick, cx, cy);
        }

        ctx.fillStyle = defaultSettings.miniMapNickColor;
        ctx.fillText(this.nick, cx, cy);
    };

    /**
     * @this {minimapCell}
     * @param {CanvasRenderingContext2D} options the minimap's context
     * @param {number} margin
     * @param {number} mult
     * @param {unknown} startcode
     * @param {unknown} endcode
     * @param {string} value the dot colour
     */
    this.drawPosition = function (this: minimapCell, options: CanvasRenderingContext2D, margin: number, mult: number, startcode: unknown, endcode: unknown, value: string): boolean {
        /* true: the dot was drawn (#257 TT-R16: the selected teammate's ring goes only around a drawn dot) */
        if (!(!this.alive || startcode && endcode && this.id != endcode)) {

            /*
             * Smooth interpolation: lerp animated position
             * toward raw target at ~97% per frame.
             */
            /* 1/30 per 33 ms tick trailed about a second behind (positions arrive once a
             * second) and slid across the map after a respawn: 20% per tick, and jump when the
             * teammate moved more than 2000 units (respawn / teleport). */
            var _lmMdx = this.x - this.lastX, _lmMdy = this.y - this.lastY;
            if (!isFinite(_lmMdx) || !isFinite(_lmMdy) || _lmMdx * _lmMdx + _lmMdy * _lmMdy > 4000000) {
                this.lastX = this.x;
                this.lastY = this.y;
            } else {
                this.lastX += _lmMdx * 0.2;
                this.lastY += _lmMdy * 0.2;
            }

            var w = (this.lastX + margin) * mult;
            var h = (this.lastY + margin) * mult;
            /* Cull against the real minimap size (the slider allows 120-400 px). */
            var _lmMapSize = window.legendmod && window.legendmod.mapSize;
            var _lmLimit = _lmMapSize > 0 ? mult * _lmMapSize + 10 : 170;
            if (w < -10 || w > _lmLimit || h < -10 || h > _lmLimit) return false;

            /*
             * Draw nick from cached offscreen canvas.
             */
            if (this.nick.length > 0) {
                this._renderNickCache();
                if (this._nickCache && this._nickCache.width > 0) {
                    var nickY = h - (2 * defaultSettings.miniMapTeammatesSize + 2);
                    options.drawImage(
                        this._nickCache,
                        w - this._nickCache.width / 2,
                        nickY - this._nickCache.height / 2
                    );
                }
            }

            /* Draw teammate dot */
            options.beginPath();
            options.arc(w, h, defaultSettings.miniMapTeammatesSize, 0, this.pi2, false);
            options.closePath();
            if (defaultmapsettings.oneColoredTeammates) {
                options.fillStyle = defaultSettings.miniMapTeammatesColor;
            } else {
                options.fillStyle = value;
            }
            options.fill();
            return true;
        }
        return false;
    };
}


function lmCtxItem(icon: string, key: string, action: () => void) {
    return {
        'icon': icon,
        /* #200: the item has its Font Awesome icon, so the symbol the ping texts start with for the chat
         * (✚ ⚠ ➜ ✹, game1.ping.*) is left out here instead of showing two icons */
        get name() { return lmT(key).replace(/^[\u2190-\u21FF\u2600-\u27BF]\s*/, ''); },
        action: action
    };
}
/* #200 review UI200-R03: the vendor menu writes the item names once, when it is made; each open writes them
 * again from the items' getters, so the menu is in the language of now (a language change, no reload) */
function lmCtxFresh(m: ContextMenu, items: ReadonlyArray<{ readonly name: string }>) {
    var spans = m.menu ? m.menu.querySelectorAll('.context-menu-default-text') : null;
    if (!spans) return;
    for (var i = 0; i < spans.length && i < items.length; i++) {
        var t = items[i]!.name;
        if (spans[i]!.textContent !== t) spans[i]!.textContent = t;
    }
}
/* #200 review 7657309104 UI200-R03: the vendor's show() only moves the menu back by its own size when it would pass
 * the right or bottom edge, so near the other edge, or with a box wider than the space on both sides, it went off
 * screen (left -30 at x 150 on a 320 px screen). After each show the menu is measured at the page's left edge (its
 * natural width; ogario.v3.css lets a long label wrap only past the screen width) and placed by the same rule, then
 * kept inside the visible page with an 8 px margin; a menu taller than the screen scrolls inside. Page coordinates
 * (pageX / pageY, the menu is position:absolute in the body) */
function lmCtxPlace(m: ContextMenu, x: number, y: number) {
    var el = m.menu as HTMLElement | null | undefined;
    if (!el || !el.style) return;
    var pad = 8, sx = window.pageXOffset || 0, sy = window.pageYOffset || 0, w = window.innerWidth, h = window.innerHeight;
    el.style.maxHeight = '';
    el.style.overflowY = '';
    el.style.left = sx + 'px';
    el.style.top = sy + 'px';
    var mw = el.offsetWidth, mh = el.offsetHeight;
    if (mh > h - 2 * pad) { mh = Math.max(0, h - 2 * pad); el.style.maxHeight = mh + 'px'; el.style.overflowY = 'auto'; }
    var left = x + mw > sx + w - pad ? x - mw : x, top = y + mh > sy + h - pad ? y - mh : y;
    left = Math.max(sx + pad, Math.min(left, sx + w - pad - mw));
    top = Math.max(sy + pad, Math.min(top, sy + h - pad - mh));
    el.style.left = left + 'px';
    el.style.top = top + 'px';
}
const menuLeftItems = [
        lmCtxItem('bullseye', 'settings.hk-wave', () => { leftClickWave(); }),
        lmCtxItem('download', 'game2.ctxAttack', () => { leftClickAttack(); }),
        lmCtxItem('question', 'game2.ctxFight', () => { leftClickFight(); }),
        lmCtxItem('exclamation-triangle', 'game2.ctxRun', () => { leftClickRun(); }),
        lmCtxItem('life-ring', 'game1.ping.help', () => { sendTeamContextCmd(5); }),
        lmCtxItem('exclamation-circle', 'game1.ping.danger', () => { sendTeamContextCmd(6); }),
        lmCtxItem('map-marker', 'game1.ping.goHere', () => { sendTeamContextCmd(7); }),
        lmCtxItem('bomb', 'game1.ping.virusHere', () => { sendTeamContextCmd(8); })
    ];
const menuLeft = new ContextMenu({
    'theme': 'default', // or 'blue'
    'items': menuLeftItems
});
const menuLeft4Items = [{
        'icon': 'download',
        get name() { return lmT('game2.ctxOpen'); },
        action: () => {
            leftClickOpen3()
            menuLeft4.hide();
        }
    }];
const menuLeft4 = new ContextMenu({
    'theme': 'default', // or 'blue'
    'items': menuLeft4Items
});

function leftClickOpen3() {
    var skinEl = document.getElementById("skin") as HTMLInputElement | null;
    if (!skinEl || !skinEl.value) return;
    var parsed: URL;
    try { parsed = new URL(skinEl.value); } catch (_e) { return; }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return;
    var host = parsed.hostname.toLowerCase();
    if (!host.endsWith('.github.io')) return;
    var ghUser = host.slice(0, -'.github.io'.length);
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(ghUser)) return;
    var temp12 = "https://github.com/" + encodeURIComponent(ghUser) + "/" + encodeURIComponent(ghUser) + ".github.io/blob/master" + parsed.pathname;
    window.open(temp12, '_blank', 'noopener,noreferrer');
}

interface LmCtxOwner {
    sess: string;
    seq: number;
    sock: unknown;
    ws: unknown;
    life: number;
    mbKey: string;
    quad: number;
    clan: string;
    mode: string;
    x: number;
    y: number;
}
var _lmCtxOwner: LmCtxOwner | null = null;
var _lmCtxOpenTimer: ReturnType<typeof setTimeout> | null = null;

function cancelContextOpen() {
    if (_lmCtxOpenTimer !== null) clearTimeout(_lmCtxOpenTimer);
    _lmCtxOpenTimer = null;
    _lmCtxOwner = null;
}

function captureContextOwner(sess: string, x: number, y: number): LmCtxOwner {
    var au = typeof window.lmActiveUnit === 'function' ? window.lmActiveUnit(true) : null;
    return {
        sess: sess,
        seq: legendmod._connectSeq || 0,
        sock: legendmod.socket || null,
        ws: (typeof application !== 'undefined' && application && application.ws) || legendmod.ws || '',
        life: legendmod._lmLife || 0,
        mbKey: au ? String(au.slotId || 0) + ':' + String(au.gen || 0) + ':' + String(au.life || 0) + ':' + String(au.lifeGen || 0) : '',
        quad: typeof legendmod.vnr === 'number' ? legendmod.vnr : -1,
        clan: String((typeof application !== 'undefined' && application && application.lastSentClanTag) || ''),
        mode: String(legendmod.gameMode || ''),
        x: x,
        y: y
    };
}

function contextOwnerCurrent(o: LmCtxOwner | null): boolean {
    if (!o) return false;
    var curSess = typeof lmSessionType === 'function' ? lmSessionType() : '';
    var _lmCtxUnit = typeof window.lmActiveUnit === 'function' ? window.lmActiveUnit(true) : null;
    var canControl = _lmCtxUnit ? !!_lmCtxUnit.alive :
        !!(legendmod.play || (typeof lmMbAlive === 'function' && typeof lmMbFocused === 'function' && lmMbAlive(lmMbFocused())));
    if (curSess === 'practice' || curSess === 'replay' || !canControl) return false;
    if ((legendmod._connectSeq || 0) !== o.seq || (legendmod.socket || null) !== o.sock || curSess !== o.sess) return false;
    if ((!o.mbKey || o.mbKey.indexOf('1:') === 0) && (legendmod._lmLife || 0) !== o.life) return false;
    var curWs = (typeof application !== 'undefined' && application && application.ws) || legendmod.ws || '';
    if (curWs !== o.ws) return false;
    var curQuad = typeof legendmod.vnr === 'number' ? legendmod.vnr : -1;
    if (curQuad !== o.quad) return false;
    var curClan = String((typeof application !== 'undefined' && application && application.lastSentClanTag) || '');
    if (curClan !== o.clan) return false;
    if (String(legendmod.gameMode || '') !== o.mode) return false;
    if (typeof window.lmActiveUnit === 'function') {
        var curAu = window.lmActiveUnit(true);
        var curMb = curAu ? String(curAu.slotId || 0) + ':' + String(curAu.gen || 0) + ':' + String(curAu.life || 0) + ':' + String(curAu.lifeGen || 0) : '';
        if (curMb !== o.mbKey) return false;
    }
    return true;
}

function sendTeamContextCmd(pingType: number) {
    var captured = _lmCtxOwner;
    var ownerOk = contextOwnerCurrent(captured);
    _lmCtxOwner = null;
    hideContextMenu();
    if (!ownerOk || !captured || typeof application === 'undefined' || !application) return;
    /* the exact spot captured when the context menu opened */
    if (pingType === 4) {
        if (typeof application.sendTeamWave === 'function') {
            application.sendTeamWave(captured.x, captured.y);
        }
        return;
    }
    if (typeof application.sendTeamPing === 'function') {
        application.sendTeamPing(pingType, captured.x, captured.y);
    }
}

function leftClickWave() {
    sendTeamContextCmd(4);
}

function leftClickAttack() {
    sendTeamContextCmd(9);
}

function leftClickFight() {
    sendTeamContextCmd(10);
}

function leftClickRun() {
    sendTeamContextCmd(11);
}

/** @param {MouseEvent} evt */
function openContextMenu(evt: MouseEvent) {
    /* not while the right button runs a hotkey (mouse feed/menu conflict) */
    var _lmHk = window.hotkeys || {};
    /* not in Practice or a replay: Attack, Fight and Run sent that world's point to the team relay,
     * which no teammate's server has (a practice position is never sent to teammates) */
    var _lmSess = typeof lmSessionType === 'function' ? lmSessionType() : '';
    var _lmCtxUnit = typeof window.lmActiveUnit === 'function' ? window.lmActiveUnit(true) : null;
    var _lmCtxCanControl = _lmCtxUnit ? !!_lmCtxUnit.alive :
        !!(legendmod.play || (typeof lmMbAlive === 'function' && typeof lmMbFocused === 'function' && lmMbAlive(lmMbFocused())));
    /* every game mode: it was party only on agar.io (a teammate there could draw the map mirrored);
     * Rotate Map aligns Legend Mod teammates (opcode 43, application.updatevnr) and the point goes
     * out in world units of the frame they align to */
    if (_lmSess !== 'practice' && _lmSess !== 'replay' && _lmCtxCanControl && !$("#overlays:hover").length && !_lmHk['MOUSE RIGHT']) {
        var cx = legendmod.cursorX, cy = legendmod.cursorY;
        if (!Number.isFinite(cx) || !Number.isFinite(cy)) return;
        evt.preventDefault();
        window._lmContextMenuX = cx;
        window._lmContextMenuY = cy;
        var captured = captureContextOwner(_lmSess, cx, cy);
        if (typeof _lmCtxOpenTimer !== 'undefined' && _lmCtxOpenTimer !== null) {
            clearTimeout(_lmCtxOpenTimer);
            _lmCtxOpenTimer = null;
        }
        if (typeof _lmCtxOwner !== 'undefined') _lmCtxOwner = captured;
        const time = menuLeft.isOpen() ? 100 : 0;
        menuLeft.hide();
        var tid = setTimeout(() => {
            if (typeof _lmCtxOpenTimer !== 'undefined' && _lmCtxOpenTimer === tid) _lmCtxOpenTimer = null;
            if (!contextOwnerCurrent(captured) || (typeof _lmCtxOwner !== 'undefined' && _lmCtxOwner !== captured)) {
                if (typeof _lmCtxOwner !== 'undefined' && _lmCtxOwner === captured) _lmCtxOwner = null;
                return;
            }
            lmCtxFresh(menuLeft, menuLeftItems);
            menuLeft.show(evt.pageX, evt.pageY);
            lmCtxPlace(menuLeft, evt.pageX, evt.pageY);
        }, time);
        if (typeof _lmCtxOpenTimer !== 'undefined') _lmCtxOpenTimer = tid;
        window.canvasElem.addEventListener('click', hideContextMenu, false);
    }
}

var _lmCtx4OpenTimer: ReturnType<typeof setTimeout> | null = null;

/** @param {MouseEvent} evt */
function openContextMenu4(evt: MouseEvent) {
    var skinEl = /** @type {HTMLInputElement | null} */ ((document.getElementById("skin")) as HTMLInputElement | null);
    if (skinEl && skinEl.value.includes('.github.io/')) {
        evt.preventDefault();
        if (_lmCtx4OpenTimer !== null) { clearTimeout(_lmCtx4OpenTimer); _lmCtx4OpenTimer = null; }
        const time = menuLeft4.isOpen() ? 100 : 0;
        menuLeft4.hide();
        var tid = setTimeout(() => {
            if (_lmCtx4OpenTimer === tid) _lmCtx4OpenTimer = null;
            lmCtxFresh(menuLeft4, menuLeft4Items);
            menuLeft4.show(evt.pageX, evt.pageY);
            lmCtxPlace(menuLeft4, evt.pageX, evt.pageY);
        }, time);
        _lmCtx4OpenTimer = tid;
        skinEl.addEventListener('click', hideContextMenu4, false);
    }
}

/** @param {Event} [_evt] */
function hideContextMenu(_evt?: Event) {
    cancelContextOpen();
    menuLeft.hide();
    window.canvasElem.removeEventListener('click', hideContextMenu);
}

/** @param {Event} [_evt] */
function hideContextMenu4(_evt?: Event) {
    if (_lmCtx4OpenTimer !== null) { clearTimeout(_lmCtx4OpenTimer); _lmCtx4OpenTimer = null; }
    menuLeft4.hide();
    var skinEl = /** @type {HTMLInputElement | null} */ ((document.getElementById("skin")) as HTMLInputElement | null);
    if (skinEl) skinEl.removeEventListener('click', hideContextMenu4);
}
//Animated Skins
/* Legacy animated PNG skins (animatedskins: nick -> { color, frames: [{ id, delay in s }] }, from
 * LMexpress) for the nicks on the leaderboard. One time based scheduler with one pending timer:
 * a cycle starts every max(longest animation of this cycle, 1 s) and reads the leaderboard again;
 * each tick shows, for every animated nick, the frame that is due now and skips frames that are
 * already over (a timer that comes late after a main thread stall loads one frame, not every
 * missed one). Frame k shows after the sum of the delays of frames 0..k, as before. Every restart
 * (setVanillaSkins: option switched, connect) and stop starts a new generation: a callback of an
 * older one does nothing. Was: one timeout per frame per nick, never cancelled, so a restart
 * doubled the pending frames and switching the option off left them all running. */
/** @returns {LmAnimSkinsState} */
function lmAnimSkinsState(): LmAnimSkinsState {
    return window._lmAnimSkins || (window._lmAnimSkins = { gen: 0, timer: null, t0: 0, period: 0, jobs: [] });
}
function animateSkinsStop() {
    var A = lmAnimSkinsState();
    A.gen++;
    if (A.timer != null) clearTimeout(A.timer);
    A.timer = null;
    A.jobs = [];
    window.animateSkinsTimer = null;
    window.anualTop = 0;
}
function animateSkincheck() {
    var A = lmAnimSkinsState();
    animateSkinsStop();
    lmAnimSkinsCycle(A, A.gen, Date.now());
}
/* a new cycle: the animated nicks on the leaderboard now (each once) and their frame times */
/**
 * @param {LmAnimSkinsState} A
 * @param {number} gen
 * @param {number} now
 */
function lmAnimSkinsCycle(A: LmAnimSkinsState, gen: number, now: number) {
    var /** @type {LmAnimSkinJob[]} */ jobs: LmAnimSkinJob[] = [], /** @type {Record<string, number>} */ seen: Record<string, number> = {}, top = 0, i, f;
    var lb = typeof legendmod !== 'undefined' && legendmod ? legendmod.leaderboard : null;
    var defs = typeof animatedskins !== 'undefined' && animatedskins ? animatedskins : null;
    for (i = 0; defs && lb && i < lb.length; i++) {
        var nick = lb[i] && lb[i].nick;
        if (typeof nick !== 'string' || seen[nick] === 1 || !Object.prototype.hasOwnProperty.call(defs, nick)) continue;
        var sk = defs[nick];
        if (!sk || !sk.frames || !sk.frames.length) continue;
        seen[nick] = 1;
        var at = [], sum = 0, n = Math.min(sk.frames.length, 500);
        for (f = 0; f < n; f++) {
            var d = +(sk.frames[f] && sk.frames[f].delay);
            sum += d > 0 && d < 60 ? d * 1000 : 0;
            at.push(sum);
        }
        jobs.push({ nick: nick, skin: sk, at: at, shown: -1 });
        if (sum > top) top = sum;
    }
    /* the longest animation of this cycle (was the longest ever seen, never reset) */
    window.anualTop = top;
    window.preSetanimateSkincheck = top;
    A.jobs = jobs;
    A.t0 = now;
    A.period = Math.max(top, 1000);
    lmAnimSkinsTick(A, gen);
}
/**
 * @param {LmAnimSkinsState} A
 * @param {number} gen
 */
function lmAnimSkinsTick(A: LmAnimSkinsState, gen: number) {
    if (gen !== A.gen) return;
    A.timer = null;
    if (typeof defaultmapsettings !== 'undefined' && !defaultmapsettings.vanillaSkins) { animateSkinsStop(); return; }
    var now = Date.now(), el = now - A.t0, next = A.period;
    for (var i = 0; i < A.jobs.length; i++) {
        var j = A.jobs[i], k = j.shown;
        while (k + 1 < j.at.length && j.at[k + 1] <= el) k++;
        if (k > j.shown) {
            j.shown = k;
            lmAnimSkinsShow(j, k);
        }
        if (k + 1 < j.at.length && j.at[k + 1] < next) next = j.at[k + 1];
    }
    if (el >= A.period) {
        lmAnimSkinsCycle(A, gen, now);
        return;
    }
    A.timer = setTimeout(function () { lmAnimSkinsTick(A, gen); }, Math.max(16, next - el));
    window.animateSkinsTimer = A.timer;
}
/**
 * @param {LmAnimSkinJob} j
 * @param {number} k
 */
function lmAnimSkinsShow(j: LmAnimSkinJob, k: number) {
    var fr = j.skin.frames[k];
    if (!fr || !fr.id) return;
    /* the definition was replaced (animateCustomSkin): the next cycle uses the new one */
    if (typeof animatedskins === 'undefined' || !animatedskins || animatedskins[j.nick] !== j.skin) return;
    /* nothing to see in a hidden tab: no image loads (the next frame after it shows again) */
    if (typeof document !== 'undefined' && document && document.hidden) return;
    application.cacheCustomSkin(j.nick, j.skin.color, "https://i.imgur.com/" + fr.id + ".png");
}

/**
 * @param {string} nick
 * @param {string} id
 */
function animateCustomSkin(nick: string, id: string) {
    if (typeof animatedskins === 'undefined' || !animatedskins) return;
    /* Optimised: build a by-id index on first call so we avoid scanning
     * every key in animatedskins (O(n)) every 10 seconds.  The index is
     * invalidated if animatedskins is reassigned. */
    /* the index is kept on the function itself (animateCustomSkin._idx / _src) */
    if (!/** @type {LmAnimateCustomSkinFn} */ ((animateCustomSkin) as LmAnimateCustomSkinFn)._idx || /** @type {LmAnimateCustomSkinFn} */ ((animateCustomSkin) as LmAnimateCustomSkinFn)._src !== animatedskins) {
        /** @type {LmAnimateCustomSkinFn} */ ((animateCustomSkin) as LmAnimateCustomSkinFn)._src = animatedskins;
        /* no prototype: the id comes from a teammate ("constructor" found Object) */
        var idx: Record<string, LmAnimatedSkin> = Object.create(null);
        var keys = Object.keys(animatedskins);
        for (var i = 0; i < keys.length; i++) {
            var entry = animatedskins[keys[i]];
            if (entry && entry.id) idx[entry.id] = entry;
        }
        /** @type {LmAnimateCustomSkinFn} */ ((animateCustomSkin) as LmAnimateCustomSkinFn)._idx = idx;
    }
    var match = /** @type {Record<string, LmAnimatedSkin>} set just above */ ((/** @type {LmAnimateCustomSkinFn} */ ((animateCustomSkin) as LmAnimateCustomSkinFn)._idx) as Record<string, LmAnimatedSkin>)[id];
    /* a nick matching "__proto__" or Object.prototype keys would replace/shadow Object prototype properties instead of adding a skin */
    if (match && nick !== '__proto__' && nick !== 'constructor' && nick !== 'prototype' && !Object.prototype.hasOwnProperty.call(Object.prototype, nick)) animatedskins[nick] = match;
}

function PreLcCelebration() {
    /* #138: its own clock and guard (not checkonetimeLc2); it never throws into the boot step */
    try { LmModAnniversaryCelebration(Date.now()); } catch (e) { console.warn('[LM] anniversary banner', e); }
    if (defaultSettings.checkonetimeLc2 === false) {
        var checkdate;
        /** @type {LmDateMmDd} legacy prototype extension */ ((Date.prototype) as LmDateMmDd).yyyymmdd = function () {
            //var yyyy = this.getFullYear().toString();
            var mm = (this.getMonth() + 1).toString(); // getMonth() is zero-based
            var dd = this.getDate().toString();
            //return yyyy + "/" + (mm[1] ? mm : "0" + mm[0]) + "/" + (dd[1] ? dd : "0" + dd[0]); // padding
            return (mm[1] ? mm : "0" + mm[0]) + "/" + (dd[1] ? dd : "0" + dd[0]); // padding
        };
        var date = new Date();
        checkdate = /** @type {LmDateMmDd} */ ((date) as LmDateMmDd).yyyymmdd();
        if (checkdate === "11/12") {
            LcCelebration();
            window.celebrationDay = "LcDay"
        }
        else if (checkdate === "12/31" || checkdate === "01/01") { // yyyymmdd() zero-pads
            window.celebrationDay = "NewYear"
        }
        else if (checkdate === "11/26") {
            window.celebrationDay = "ThanksGiving"
        }
        else if (checkdate === "12/25" || checkdate === "12/24") {
            window.celebrationDay = "Christmas"
        }
        else if (checkdate === "07/04") {
            window.celebrationDay = "4July"
        }
    }
}

/* #138: Legend Mod's tenth anniversary (first commit 19 February 2017, 05:06 Greek time). The in-game
 * banner (LMexpress/utils/ModAnniversary/ModAnniversaryBanner.js) shows only on 19 February 2027 in Greek
 * time (Europe/Athens, UTC+02:00 in February): the half-open UTC interval below, the same moment on every
 * device whatever its time zone, with no local month/day and no Date.prototype change. It never repeats
 * (2028 is not a tenth anniversary). The news page news/legend-mod-10-years.html stays up on every day. */
var LM_MOD_ANNIVERSARY = { start: Date.UTC(2027, 1, 18, 22, 0, 0), end: Date.UTC(2027, 1, 19, 22, 0, 0) };
/** @param {number} now ms since 1970 (UTC) */
function isLegendModTenthAnniversary(now: number): boolean {
    return now >= LM_MOD_ANNIVERSARY.start && now < LM_MOD_ANNIVERSARY.end;
}
/* once per page (PreLcCelebration). On the day: the banner script through the shared loader, which
 * loads it once; the script waits for a safe menu itself and checks the date again before it shows
 * anything. Before the day: one timer to the start, only when it is under 24 days away (a setTimeout
 * delay is 32-bit), so a page left open across midnight loads it then; a timer that fires early sets
 * the next one (one at a time). Nothing waits for it, and a failed download only logs. */
/** @param {number} now ms since 1970 (UTC) */
function LmModAnniversaryCelebration(now: number) {
    if (now >= LM_MOD_ANNIVERSARY.end) return;
    if (!isLegendModTenthAnniversary(now)) {
        var wait = LM_MOD_ANNIVERSARY.start - now;
        if (wait < 2073600000) setTimeout(function () { LmModAnniversaryCelebration(Date.now()); }, wait);
        return;
    }
    var L = window._lmLoader;
    if (!L || typeof L.load !== 'function') return;
    L.load('modAnniversary', 'https://www.legendmod.ml/LMexpress/utils/ModAnniversary/ModAnniversaryBanner.js?v=' + (window.OgVer || '')).catch(function (e) {
        console.warn('[LM] anniversary banner not loaded', e);
    });
}

function LcCelebration() {
    /* once per boot (PreLcCelebration); L.script is in every loader's bootstrap */
    var L = window._lmLoader;
    if (L && L.script) L.script('https://www.legendmod.ml/LMexpress/utils/LcHistory/LcHistoryBanner.js?v=' + (window.OgVer || ''), false);
    defaultSettings.checkonetimeLc2 = true;
}
var stylesLegendModConsole1 = [
    'background: linear-gradient(#D33106, #571402)', 'border: 1px solid #3E0E02', 'color: #99c2ff', 'display: block', 'text-shadow: 0 1px 0 rgba(0, 0, 0, 0.3)', 'box-shadow: 0 1px 0 rgba(255, 255, 255, 0.4) inset, 0 5px 3px -5px rgba(0, 0, 0, 0.5), 0 -13px 5px -10px rgba(255, 255, 255, 0.4) inset', 'line-height: 40px', 'text-align: center', 'font-weight: bold'
].join(';');
var stylesLegendModConsole2 = [
    'background: linear-gradient(grey, black)', 'border: 1px solid #3E0E02', 'color: #FFFFFF', 'display: block', 'text-shadow: 0 1px 0 rgba(0, 0, 0, 0.3)', 'box-shadow: 0 1px 0 rgba(255, 255, 255, 0.4) inset, 0 5px 3px -5px rgba(0, 0, 0, 0.5), 0 -13px 5px -10px rgba(255, 255, 255, 0.4) inset', 'text-align: center'
].join(';');

function consoleNotice() {
    console.groupCollapsed('%cLegend express%c  %chttps://jimboy3100.github.io', stylesLegendModConsole1, 'font-size: 48px; background: url(https://www.legendmod.ml/LMexpress/assets/icons/icon48.png) no-repeat', stylesLegendModConsole1);
    console.groupCollapsed("Part of");
    console.log('%cThe Legend mod Project™', stylesLegendModConsole2);
    console.groupEnd();
    console.groupCollapsed("Mod developed by");
    console.log('%cjimboy3100.github.io', stylesLegendModConsole2);
    console.groupEnd();
    console.groupEnd();
}

/**
 * @param {string} name
 * @param {string} [url]
 */
function getParameterByName(name: string, url?: string) {
    if (!url) url = window.location.href;
    name = name.replace(/[\[\]]/g, "\\$&");
    var regex = new RegExp("[?&]" + name + "(=([^&#]*)|&|#|$)"),
        results = regex.exec(url);
    if (!results) return null;
    if (!results[2]) return '';
    /* a stray "%" (for example in a clan tag inside a shared link) threw URIError here,
     * which stopped the code that read the link from loading */
    try {
        return decodeURIComponent(results[2].replace(/\+/g, " "));
    } catch (e) {
        return results[2].replace(/\+/g, " ");
    }
}

/** @param {number} num */
function kFormatter(num: number) {
    return num > 999 ? (num / 1000).toFixed(1) + "k" : num;
}

/* Chat box: Up/Down recall your last sent messages. Only when the box is empty or still
 * shows a recalled message unchanged, so arrows keep working while you edit text. */
$(document).on('keydown', '#message', /** @this {HTMLInputElement} @param {KeyboardEvent} e */ function (this: HTMLInputElement, e: KeyboardEvent) {
    if (e.keyCode !== 38 && e.keyCode !== 40) return;
    /* the saved lines too (_lmSentHistory reads them once), so Up works right after a reload */
    var app = window.application, h = app && (typeof app._lmSentHistory === 'function' ? app._lmSentHistory() : app._lmSentHist);
    if (!h || !h.length) return;
    var v = this.value, idx = app._lmSentIdx;
    if (v !== '' && !(idx != null && h[idx] === v)) return;
    if (v === '' || idx == null) idx = h.length;
    idx += e.keyCode === 38 ? -1 : 1;
    e.preventDefault();
    if (idx < 0) idx = 0;
    if (idx >= h.length) { app._lmSentIdx = null; this.value = ''; return; }
    app._lmSentIdx = idx;
    this.value = h[idx];
    try { this.setSelectionRange(this.value.length, this.value.length); } catch (e2) { }
});
/* Chat box: click a nick to put it into the message box (to answer someone). A click that
 * selects text is left alone. */
$(document).on('click', '#chat-box .message-nick, #chat-box .command-nick', /** @this {HTMLElement} */ function (this: HTMLElement) {
    try {
        var sel = window.getSelection && String(window.getSelection());
        if (sel) return;
        var nick = String($(this).text() || '').replace(/:\s*$/, '').trim();
        if (!nick) return;
        var box = $('#message-box'), msg = $('#message');
        if (!box.length || !msg.length) return;
        if (!box.is(':visible') && window.application && typeof application.enterChatMessage === 'function') application.enterChatMessage();
        var v = String(msg.val() || '');
        /* the box's 80-character limit (maxlength), as the emoji picker keeps it: a value set by script
         * is not cut, so a nick added to a long line sent more than 80 characters */
        var next = (v && !/\s$/.test(v) ? v + ' ' : v) + nick + ' ';
        var inp = msg[0] as HTMLInputElement | undefined, max = inp ? inp.maxLength : -1;
        if (max > 0 && next.length > max) { msg.focus(); return; }
        msg.val(next).focus();
    } catch (e) { }
});
window._lmCore_gui_context_chat = true;
