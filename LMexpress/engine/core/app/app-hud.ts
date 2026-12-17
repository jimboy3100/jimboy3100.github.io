// @ts-check
/* app-hud.js — The HUD: leaderboard, stats, clock, leaderboard layout, parties and top 5
 * (displayLeaderboard .. _lmTop5Write).
 * Moved unchanged out of LMexpress/engine/core/app/app-core.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-visual-controls.js, so the application object
 * keeps its member order. After it, the page side of the Expanding Land Teams board (ARCH-A14b).
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var drawRender = window.drawRender;
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {
        displayLeaderboard(position, data = '') {
            if (!this.leaderboardPositionsHUD) {
                return;
            }
            /* Unchanged leaderboard: skip the two innerHTML rewrites (runs on every packet) */
            /* cache lives on the element, so a rebuilt HUD element always gets its first write */
            if (this.leaderboardPositionsHUD._lmHtml !== position) {
                this.leaderboardPositionsHUD.innerHTML = position;
                this.leaderboardPositionsHUD._lmHtml = position;
                this._lmLbApplyRows();
            }
            this.displayLeaderboardData(data);
        },
        /* Ghost-data-only refresh: updates only the mass/sector column without
         * touching the name column. Called from opcode 69 (ghost list) so
         * newly resolved identities show immediately. */
        displayLeaderboardData(data) {
            if (!this.leaderboardDataHUD) return;
            if (this.leaderboardDataHUD._lmHtml !== data) {
                this.leaderboardDataHUD.innerHTML = data;
                this.leaderboardDataHUD._lmHtml = data;
                this._lmLbApplyRows();
            }
        },
        /* #266 FX-UI-09: the compact leaderboard's row limit (LMmobile, Settings > Mobile / Touch: 5, then 10 after
         * a tap, 0: every row), applied by the writer of the rows right after each write: the names
         * (#leaderboard-positions) and the mass/sector column (#leaderboard-data) show the same rows; your own rows
         * (class "me": your place lower down, the player / bot count) stay. A tap shows more (no row is out of reach).
         * An observer of the leaderboard hid the rows again after every write. */
        _lmLbSetRows(limit) {
            var n = Math.max(0, Math.floor(Number(limit) || 0));
            if (this._lmLbRowLimit === n) return;
            this._lmLbRowLimit = n;
            this._lmLbApplyRows();
        },
        _lmLbApplyRows() {
            var pos = this.leaderboardPositionsHUD, dta = this.leaderboardDataHUD, limit = this._lmLbRowLimit || 0;
            if (!pos) return;
            /* nothing limited and nothing hidden before: the rows were just written, as they are */
            if (!limit && !this._lmLbRowsHid) return;
            this._lmLbRowsHid = !!limit;
            /* the rows are the columns' span children */
            var spans = function (el: Element | null): HTMLElement[] {
                return el ? Array.prototype.filter.call(el.children, function (c: Element) { return c.tagName === 'SPAN'; }) as HTMLElement[] : [];
            };
            var posRows = spans(pos), dtaRows = spans(dta);
            for (var ri = 0; ri < posRows.length; ri++) {
                var row = posRows[ri]!;
                var dsp = limit && ri >= limit && !row.classList.contains('me') ? 'none' : '';
                if (row.style.display !== dsp) row.style.display = dsp;
                var d = dtaRows[ri];
                if (d && d.style.display !== dsp) d.style.display = dsp;
            }
        },
        /* #266 FX-UI-10: the phone's full stats line, opened and folded by a tap on the phone stats (LMmobile) or the
         * multibox button: one owner of that state. <html> carries lm-stats-open, which the phone stylesheet reads
         * (folded: hidden; open: shown above the teamboard); displayStats builds the line at once. The two tap
         * handlers each wrote an inline !important display and z-index, and displayStats read that inline display.
         * open: the state wanted (none: the other one). Returns it. */
        _lmStatsToggle(open) {
            this._lmStatsOpen = open === undefined ? !this._lmStatsOpen : !!open;
            if (document.documentElement) document.documentElement.classList.toggle('lm-stats-open', this._lmStatsOpen);
            this.displayStats();
            return this._lmStatsOpen;
        },
        /* the 'm:ss' time alive of a player for the stats line (lmTimeAlive; n: its own-cell count) */
        _lmAliveText(p, n) {
            /* n undefined: lmTimeAlive only reads it */
            var s = Math.floor(lmTimeAlive(p, /** @type {number} */ ((n) as number)) / 1000);
            return '\u23F1 ' + Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
        },
        displayStats() {
            if (defaultmapsettings.showStats) {
                if (!this._displayStatsInterval) {
                    var app = this;
                    this._displayStatsInterval = setInterval(function () {
                        /* nothing to see in a hidden tab (the clock's G13 check) */
                        if (document.hidden) return;
                        app.displayStats();
                    }, 250);
                }
                /* A phone hides this line (LMmobile's phone stylesheet, #lm-mobile-css[data-lm-phone],
                 * display:none!important) until its stats are tapped (_lmStatsToggle, below: <html> gets
                 * lm-stats-open) and displayStats runs at once: no build or write while it is folded away, unless the
                 * HUD editor is open (it measures the line). The multibox roster box is still painted (its
                 * phone toggle). A touch laptop gets #lm-mobile-css without the phone HUD: its desktop
                 * line stays shown and keeps updating. */
                var statsEd = window.LMHudEditor;
                if (this.statsHUD && !this._lmStatsOpen && document.querySelector('#lm-mobile-css[data-lm-phone]')
                    && !(statsEd && typeof statsEd.isEditing === 'function' && statsEd.isEditing())) {
                    if (legendmod.multiBoxPlayerExists || this._lmMbRosterEl) this._lmMbRosterPaint(legendmod.multiBoxPlayerExists ? this._lmMbRosterHtml() : '');
                    return;
                }
                var t = '';
                /* a multibox unit's time alive runs from its first own cell to its death or lost
                 * socket (spect.js _lmAdoptOwn / terminate), whether this line is shown or not */
                /* the unit you control, resolved once per refresh (no cache kept between refreshes) */
                var controlledUnit = window.multiboxPlayerEnabled ? getActiveSpect(window.multiboxPlayerEnabled) : null;
                if (controlledUnit) {
                    if (defaultmapsettings.showStatsMass && controlledUnit.playerMass) {
                        //t += textLanguage.mass + ': ' + i.playerMass + ' | '
                        t = _lmStatsAdd(t, Languageletter49 + ': ' + controlledUnit.playerMass)
                    }
                    if (defaultmapsettings.showStatsScore && controlledUnit.playerScore) {
                        t = _lmStatsAdd(t, Languageletter366 + ': ' + controlledUnit.playerScore)
                    }
                    /* the controlled unit's own time alive */
                    if (defaultmapsettings.showStatsAlive && controlledUnit._lmAliveAt && !controlledUnit._lmAliveEnd) {
                        t = _lmStatsAdd(t, this._lmAliveText(controlledUnit));
                    }
                    if (defaultmapsettings.showStatsN16 && controlledUnit.playerSplitCells) {
                        /* the piece limit of the unit's own connection (app-cell-style.js lmMaxPlayerCells);
                         * ~ when it is inferred, not the configured one (lmMaxPlayerCellsKnown) */
                        t = _lmStatsAdd(t, controlledUnit.playerSplitCells + '/' + (this.lmMaxPlayerCellsKnown(controlledUnit) ? '' : '~') + this.lmMaxPlayerCells(controlledUnit))
                    }
                    if (defaultmapsettings.showStatsESTE && controlledUnit.BSTE) {
                        t = _lmStatsAdd(t, '◎◎➛◉: ' + controlledUnit.BSTE) //Sonia6
                    }
                    if (defaultmapsettings.showStatsEMTE && controlledUnit.BMTE) {
                        t = _lmStatsAdd(t, '◎➛◉: ' + controlledUnit.BMTE) //Sonia6
                    }
                    if (defaultmapsettings.showStatsMTE && controlledUnit.MTE) {
                        t = _lmStatsAdd(t, '◉➛◎: ' + controlledUnit.MTE) //Sonia6
                    }
                    if (defaultmapsettings.showStatsSTE && controlledUnit.STE) {
                        t = _lmStatsAdd(t, '◉◉➛◎: ' + controlledUnit.STE) //Sonia6
                    }
                    if (defaultmapsettings.showStatsTTE && controlledUnit.TTE) {
                        t = _lmStatsAdd(t, '◉➚◉: ' + controlledUnit.TTE) //Sonia6
                    }
                    if (defaultmapsettings.showStatsPTE && controlledUnit.PTE) {
                        t = _lmStatsAdd(t, '➚◎➘: ' + controlledUnit.PTE) //Sonia6
                    }
                } else if (ogario.play) {
                    if (defaultmapsettings.showStatsMass && ogario.playerMass) {
                        //t += textLanguage.mass + ': ' + i.playerMass + ' | '
                        t = _lmStatsAdd(t, Languageletter49 + ': ' + ogario.playerMass)
                    }

                    if (defaultmapsettings.showStatsScore && ogario.playerScore) {
                        t = _lmStatsAdd(t, Languageletter366 + ': ' + ogario.playerScore)
                    }
                    /* from the first own cell; nothing before it (spawning, spectating, menu) */
                    if (defaultmapsettings.showStatsAlive && ogario.playerCells && ogario.playerCells.length) {
                        t = _lmStatsAdd(t, this._lmAliveText(ogario));
                    }
                    if (defaultmapsettings.showStatsN16 && ogario.playerSplitCells) {
                        t = _lmStatsAdd(t, ogario.playerSplitCells + '/' + (this.lmMaxPlayerCellsKnown(ogario) ? '' : '~') + this.lmMaxPlayerCells(ogario))
                    }
                    if (defaultmapsettings.showStatsESTE && ogario.BSTE) {
                        t = _lmStatsAdd(t, '◎◎➛◉: ' + ogario.BSTE) //Sonia6
                    }
                    if (defaultmapsettings.showStatsEMTE && ogario.BMTE) {
                        t = _lmStatsAdd(t, '◎➛◉: ' + ogario.BMTE) //Sonia6
                    }
                    if (defaultmapsettings.showStatsMTE && ogario.MTE) {
                        t = _lmStatsAdd(t, '◉➛◎: ' + ogario.MTE) //Sonia6
                    }
                    if (defaultmapsettings.showStatsSTE && ogario.STE) {
                        t = _lmStatsAdd(t, '◉◉➛◎: ' + ogario.STE) //Sonia6
                    }
                    if (defaultmapsettings.showStatsTTE && ogario.TTE) {
                        t = _lmStatsAdd(t, '◉➚◉: ' + ogario.TTE) //Sonia6
                    }
                    if (defaultmapsettings.showStatsPTE && ogario.PTE) {
                        t = _lmStatsAdd(t, '➚◎➘: ' + ogario.PTE) //Sonia6
                    }
                }
                if (defaultmapsettings.showStatsWorldSize && LM.isLegendWorld && LM.mapTier >= 0) {
                    var tierLabel = '🌎: ' + lmT('game1.hud.tier', LM.mapTier);
                    if (LM.mapEvent && LM.mapEvent.active) {
                        if (LM.mapEvent.phase === 1) tierLabel += ' +++';
                        else if (LM.mapEvent.phase === 2) tierLabel += ' -';
                        else if (LM.mapEvent.phase === 3) tierLabel += ' --';
                        else if (LM.mapEvent.phase === 4) tierLabel += ' ---';
                    }
                    t = _lmStatsAdd(t, tierLabel);
                }
                var _sHz = ogario.serverHz || LM.serverHz || 0;
                if (defaultmapsettings.showStatsServerHz && _sHz > 0) {
                    var hzColor = _sHz >= 25 ? '#4f4' : _sHz >= 20 ? '#ff0' : '#f44';
                    t = _lmStatsAdd(t, '⚡ Hz: <span style="color:' + hzColor + '">' + _sHz + '</span>'); /* i18n-ok: Hz, a unit */
                }
                /* the decay of the player you control is its own (a unit's opcode 203, spect.ts
                 * _lmElDecay): a unit's missing, stale (over 5 s) or dead-life stats show none, never
                 * the main player's */
                var di = window.multiboxPlayerEnabled
                    ? (controlledUnit && controlledUnit.active && controlledUnit._lmElDecayAt && Date.now() - controlledUnit._lmElDecayAt <= 5000 ? controlledUnit._lmElDecay : null)
                    : LM.decayInfo;
                if (defaultmapsettings.showStatsDecayInfo && LM.isLegendWorld && di && di.active) {
                    var atStr = '';

                    /* Server sends:
                     *   di.decayScore  = base decay rate ×100  (e.g. 80 = 0.80%)
                     *   di.multiplier  = effective multiplier ×100  (e.g. 100 = 1.00×,
                     *                    150 = 1.50× when anti has built up)
                     *   di.decayIntervalSecs = interval in seconds (e.g. 4)
                     * Show: "−0.80%/4s" baseline, orange badge if multiplier > 1× */
                    var basePct = ((di.decayScore || 0) / 100).toFixed(2);
                    var mult = (di.multiplier || 0) / 100;   // e.g. 1.00, 1.50

                    var _decayInt = (di.decayIntervalSecs || 0) > 0 ? '/' + di.decayIntervalSecs + 's' : '';
                    if (mult > 1.005) {
                        /* Anti is active — show effective (amplified) decay rate */
                        var effectivePct = (parseFloat(basePct) * mult).toFixed(2);
                        atStr += '<span style="color:#ff4c4c">\u2697 ' + _lmG1e(lmT('game1.hud.anti')) + ' \u2212' + effectivePct + '%' + _decayInt + ' (' + mult.toFixed(2) + '\u00d7)</span>';
                    } else {
                        /* Normal decay — just baseline */
                        atStr += '\u221e \u2212' + basePct + '%' + _decayInt;
                    }

                    if (di.inDangerZone) {
                        atStr += ' | <span style="color:#ff4c4c">\u26a0 ' + _lmG1e(lmT('game1.hud.zone')) + ' ' + di.dangerPhaseSecs + 's</span>';
                    }

                    t = _lmStatsAdd(t, atStr);
                }
                if (defaultmapsettings.showDevConsole && defaultmapsettings.showStatsFPS) {
                    var color = '';
                    /* a string once render-frame.js has averaged it (toFixed) */
                    var renderAvg = Number(drawRender.averageRenderTime);
                    if (renderAvg > 70) color = 'color:red'
                    else if (renderAvg > 50) color = 'color:yellow'
                    else if (renderAvg <= 50) color = 'color:green'
                    t = _lmStatsAdd(t, '💻: <span style=' + color + '>' + drawRender.averageRenderTime + '%</span>');
                }
                if (defaultmapsettings.showStatsFPS) {
                    /* FPS: 60 by default; with showStatsFrameTime the frame time in its place: the average
                     * over the frames counted in the last second (countFps), e.g. 16.7 ms; -- until the
                     * first second is counted */
                    if (defaultmapsettings.showStatsFrameTime) t = _lmStatsAdd(t, drawRender.fps > 0 ? (1000 / drawRender.fps).toFixed(1) + ' ms' : '-- ms');
                    else t = _lmStatsAdd(t, 'FPS: ' + drawRender.fps);
                }
                if (defaultmapsettings.showStatsPING) {
                    var activeSpect = typeof spects !== 'undefined' ? controlledUnit : null;
                    /* #210 SET-R03: a unit's ping is its own only as a measurement of its current connection: pingAt
                     * (performance.now() of the pong) after its socket opened (_openedAt), at most 9000 ms old (as the
                     * main ping's ? mark) and the socket open. No unit measures one today (a unit sends no ping): a
                     * value without pingAt has unknown freshness, and one of a closed, reconnected or silent unit is
                     * old; neither is shown as the unit's (the main connection's then, named PING P1, below) */
                    var unitPing = !!(activeSpect && activeSpect.ping != null && typeof activeSpect.pingAt === 'number' &&
                        activeSpect.pingAt > (activeSpect._openedAt || 0) && performance.now() - activeSpect.pingAt <= 9000 &&
                        typeof activeSpect.isSocketOpen === 'function' && activeSpect.isSocketOpen());
                    var currentPing = unitPing && activeSpect ? activeSpect.ping : drawRender.ping;
                    /* no ping while a replay plays: its recorded pongs answer no ping of this page
                     * (they read e.g. 31349 ms); AP-03: ~ when the main ping is approximate (a pong
                     * without an id, matched to the only ping waiting); ? when the main ping is stale:
                     * ReqPing goes out every 3000 ms (pingInterval), so no pong for 9000 ms (pingAt)
                     * is three missed in a row and the value is an old one. (The ±jitter of the last
                     * round trips still feeds the server browser's ping column; it is not shown here.) */
                    /* a controlled unit without a ping of its own (an agar.io unit measures none): the
                     * main connection's, named as such (PING P1), with its ~ and ? marks; never shown as
                     * the unit's own (#210 SET-R03) */
                    if (currentPing && !(typeof lmIsReplayConn === 'function' ? lmIsReplayConn(LM) : !!(LM.ws && String(LM.ws).indexOf('replay') !== -1))) {
                        t = _lmStatsAdd(t, (controlledUnit && !unitPing ? 'PING P1: ' : 'PING: ') + (drawRender.pingApprox && !unitPing ? '~' : '') + currentPing + (!unitPing && drawRender.pingAt !== undefined && drawRender.pingAt > 0 && performance.now() - drawRender.pingAt > 9000 ? '?' : '')); /* i18n-ok: PING and the slot name P1 */
                    }
                }
                if ((defaultmapsettings.showStatsFPS || defaultmapsettings.showStatsPING) && (window.multiboxPlayerEnabled || legendmod.multiBoxPlayerExists)) {
                    /* [MB slot/players]: the slot of the player you control (P1 the main one) and how
                     * many players are open, in that player's colour */
                    var _lmMbSl = window.multiboxPlayerEnabled ? lmMultiboxControlledPlayer() : 1;
                    t = _lmStatsAdd(t, '<span style="color:' + (lmMbSlotColor(_lmMbSl) || '#fff') + ';font-weight:bold">[MB ' + _lmMbSl + '/' + (lmMbUnits(_lmMbList).length + 1) + ']</span>');
                }
                if (defaultmapsettings.showStatsPPS && LM.pps > 0) {
                    var color = '';
                    if (LM.pps < 23 || LM.pps > 29) color = 'color:#ff4c4c';
                    if (LM.pps < 20 || LM.pps > 32) color = 'color:red';
                    /* the main connection's packet rate: a unit counts none, so while one is controlled
                     * it is named P1's (#210 SET-R04) */
                    t = _lmStatsAdd(t, (controlledUnit ? 'PPS P1: ' : 'PPS: ') + '<span style="' + color + '">' + LM.pps + '</span>'); /* i18n-ok: PPS (packets per second), a technical abbreviation, and the slot name P1 */
                }
                /* Runs every 250 ms: skip the HTML re-parse when the text has not changed. */
                if (this._statsHUDLastHTML !== t || this._statsHUDLastEl !== this.statsHUD) {
                    this.statsHUD.innerHTML = t;
                    this._statsHUDLastHTML = t;
                    this._statsHUDLastEl = this.statsHUD;
                }
                /* the multibox roster: its own box under this line (MB3, _lmMbRosterPaint) */
                if (legendmod.multiBoxPlayerExists || this._lmMbRosterEl) this._lmMbRosterPaint(legendmod.multiBoxPlayerExists ? this._lmMbRosterHtml() : '');
                //this.statsHUD.textContent = t;

            } else {
                $('#stats-hud').hide();
                if (this._lmMbMobileRoster && legendmod.multiBoxPlayerExists) this._lmMbRosterPaint(this._lmMbRosterHtml());
                else if (this._lmMbRosterEl) this._lmMbRosterPaint('');
                if (this._displayStatsInterval) {
                    clearInterval(this._displayStatsInterval);
                    this._displayStatsInterval = null;
                }
            }
        },
        /* "HUD background blur": frosted-glass panels (leaderboard, minimap, stats, team...) */
        applyHudBlur() {
            /* the schema's range and default (#253 Workstream D: lmSetting) */
            var hb = lmSetting('hudBlur'), px = hb ? Number(hb.orDefault(defaultmapsettings.hudBlur)) : 0;
            var st = document.getElementById('lm-hud-blur');
            /* the style found in the page has a parent */
            if (!px) { if (st) /** @type {Node} */ ((st.parentNode) as Node).removeChild(st); return; }
            if (!st) { st = document.createElement('style'); st.id = 'lm-hud-blur'; document.head.appendChild(st); }
            var css = '.hud,.hud-b,.hud-c{-webkit-backdrop-filter:blur(' + px + 'px);backdrop-filter:blur(' + px + 'px)}';
            if (st.textContent !== css) st.textContent = css;
        },
        displayTime() {
            if (defaultmapsettings.showTime) {
                var now = new Date();
                var tpl = defaultmapsettings.timeHudTemplate ? String(defaultmapsettings.timeHudTemplate) : '';
                var txt = tpl ? _lmFormatTimeTemplate(tpl, now) : now.toLocaleString();
                if (this.timeHUD.textContent !== txt) this.timeHUD.textContent = txt;
                /* the clock's place (_lmClockClear reads the layout; 115 G13: it ran on every tick): on
                 * its first show; the leaderboard / minimap / clock / window size watch (_lmLbFitWatch)
                 * places it at once. A tick still does when there is no watch (no ResizeObserver), when
                 * something marked it (_lmLbFit: setHudScale, a HUD layout change), when a HUD layout owns
                 * the leaderboard or the minimap (it moves them without a size change), when its base top
                 * changed or its inline place is not the one it wrote */
                var t = this.timeHUD;
                if (!this._displayTimeInterval || !this._lmLbFitRo || this._lmClockDirty || window._lmClockTop !== this._lmClockBase ||
                    t.style.top !== this._lmClockTopW || t.style.right !== this._lmClockRightW ||
                    (window.LMHudEditor && typeof window.LMHudEditor.owns === 'function' && (window.LMHudEditor.owns('leaderboard') || window.LMHudEditor.owns('minimap')))) this._lmClockClear();
                if (!this._displayTimeInterval) {
                    var app = this;
                    this._displayTimeInterval = setInterval(function () {
                        /* hidden tab: no text, no layout; the visibility resume refits the HUD and the
                         * next visible tick writes the time */
                        if (document.hidden) return;
                        app.displayTime();
                    }, 1000);
                }
            } else {
                $('#time-hud').hide();
                if (this._displayTimeInterval) {
                    clearInterval(this._displayTimeInterval);
                    this._displayTimeInterval = null;
                }
            }
        },
        /* The clock goes in the gap between the leaderboard (its rows, its Players / Bots / Total line
         * and its action row are all inside #leaderboard-hud) and the minimap's button rows (shortcuts,
         * timer, images...): just below the leaderboard, so it follows its real height (a fixed top drew
         * it over a long leaderboard's last lines). Without a shown leaderboard it keeps its own top
         * (setHudScale), moved up just above the minimap's rows when they would cover it. When the gap
         * is too small it goes next to the minimap on its left. A HUD layout that places the clock keeps
         * its place. Runs on the clock's first show, from the size watch and on the ticks displayTime
         * lets through. A run that placed it keeps what it wrote and its base top (displayTime compares
         * them). */
        _lmClockClear() {
            var self = this;
            var run = function () {
                var t = self.timeHUD, mm = document.getElementById('minimap-hud');
                if (!t || !mm || t.style.display === 'none') return;
                if (window.LMHudEditor && typeof window.LMHudEditor.owns === 'function' && window.LMHudEditor.owns('time')) {
                    /* #276 A4-HUD-01: a layout that places the clock takes it from behind the leaderboard (this fit's own
                     * z-index, which the layout's rules do not set) */
                    if (t.style.zIndex === '-1') t.style.zIndex = '';
                    return;
                }
                /* phones place the clock themselves (LMmobile.js, loaded for touch-only devices like this) */
                /* an old browser may have no matchMedia */
                if (self._lmClockPhone === undefined) self._lmClockPhone = !!(/** @type {Window['matchMedia'] | undefined} */ ((window.matchMedia) as Window['matchMedia'] | undefined) && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-hover: hover)').matches);
                if (self._lmClockPhone) return;
                var base = window._lmClockTop;
                if (base === undefined || !(base >= 0)) return;
                if (!t.getClientRects().length) return;
                var top = base, right = '', m = mm.getBoundingClientRect(), tr = t.getBoundingClientRect(), h = t.offsetHeight;
                var lb = document.getElementById('leaderboard-hud'), lbBottom = 0;
                if (lb && lb.getClientRects().length) {
                    /* only a leaderboard above the clock's column counts (a HUD layout may move it away); the
                     * column is the clock's own, or the minimap's while the clock is moved next to it */
                    var lr = lb.getBoundingClientRect(), col = t.style.right && m.width ? m : tr;
                    if (lr.height && lr.left < col.right && lr.right > col.left) lbBottom = Math.ceil(lr.bottom);
                }
                if (lbBottom) top = lbBottom + 4;
                if (m.height && mm.getClientRects().length) {
                    /* #276 A4-HUD-01: only the minimap and rows under the clock's column (a layout may move the minimap to
                     * another column: the clock then stays below the leaderboard) */
                    var rowsTop = self._lmMmRowsTop(mm, m, tr);
                    /* always just above the minimap's button rows (the shortcut row), never beside the minimap
                     * (owner 2026-12-15): _lmLbFit keeps the clock's height free under the leaderboard */
                    if (top + h + 4 > rowsTop) top = Math.max(0, Math.floor(rowsTop - h - 4));
                }
                /* no room left under the leaderboard (it is already drawn at its smallest): the clock goes behind it
                 * (owner 2026-12-15), inside #overlays-hud's own stacking layer, never beside the minimap */
                var behind = lbBottom > 0 && top < lbBottom + 4 ? '-1' : '';
                if (t.style.zIndex !== behind) t.style.zIndex = behind;
                if (t.style.top !== top + 'px') t.style.top = top + 'px';
                if (t.style.right !== right) t.style.right = right;
                self._lmClockDirty = false;
                self._lmClockBase = base;
                self._lmClockTopW = t.style.top;
                self._lmClockRightW = t.style.right;
            };
            if (typeof this._lmHudWithoutTilt === 'function') this._lmHudWithoutTilt(run);
            else run();
        },
        /* the top of the minimap with the button rows shown above it (shortcuts, timer, images...); with col, only
         * what is under that column (Infinity: nothing) */
        _lmMmRowsTop(mm, m, col) {
            var across = function (q: { left: number, right: number }) { return !col || (q.left < col.right && q.right > col.left); };
            var rowsTop = across(m) ? m.top : Infinity;
            for (var c = mm.firstElementChild; c; c = c.nextElementSibling) {
                /* the minimap's rows are HTML elements */
                if (/** @type {HTMLElement} */ ((c) as HTMLElement).offsetTop >= 0 || !c.getClientRects().length) continue;
                var r = c.getBoundingClientRect();
                if (r.height && r.top < rowsTop && across(r)) rowsTop = r.top;
            }
            return rowsTop;
        },
        /* A long leaderboard (20 rows on a 768 px high window, e.g. on Expanding Land) reached down over
         * the minimap and its button rows: then it is drawn smaller from its top right corner until it
         * ends above them (at most down to half the HUD scale; it is never hidden), and at the HUD scale
         * again once it fits. A HUD layout that moves the leaderboard or the minimap keeps its own place
         * and size; phones fit their leaderboard themselves (LMmobile.js). Runs when the leaderboard, the
         * minimap or the window changes size and with setHudScale, never per frame. */
        _lmLbFit() {
            var self = this;
            var run = function () {
                /* the clock's place may change with it: its next tick places it (displayTime) */
                self._lmClockDirty = true;
                var lb = document.getElementById('leaderboard-hud'), mm = document.getElementById('minimap-hud');
                if (!lb || lb.style.getPropertyPriority('transform') === 'important') return;
                /* an old browser may have no matchMedia */
                if (self._lmClockPhone === undefined) self._lmClockPhone = !!(/** @type {Window['matchMedia'] | undefined} */ ((window.matchMedia) as Window['matchMedia'] | undefined) && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-hover: hover)').matches);
                if (self._lmClockPhone) return;
                self._lmLbFitWatch(lb, mm);
                var hs = _lmHudScaleNow(), s = hs, ed = window.LMHudEditor;
                var owned = ed && typeof ed.owns === 'function' && (ed.owns('leaderboard') || ed.owns('minimap'));
                if (!owned && mm && lb.getClientRects().length && mm.getClientRects().length) {
                    var r = lb.getBoundingClientRect(), m = mm.getBoundingClientRect(), oh = lb.offsetHeight;
                    if (oh && m.height && r.left < m.right && r.right > m.left) {
                        var room = self._lmMmRowsTop(mm, m) - 6 - r.top;
                        /* a shown clock the layout does not place goes between the leaderboard and the shortcut row
                         * (owner 2026-12-15): its height is kept free under the leaderboard */
                        var tc = self.timeHUD;
                        if (tc && tc.style.display !== 'none' && tc.getClientRects().length && !(ed && typeof ed.owns === 'function' && ed.owns('time'))) room -= tc.offsetHeight + 4;
                        if (oh * hs > room) s = Math.max(hs / 2, Math.floor(room / oh * 1000) / 1000);
                    }
                }
                var v = 'scale(' + s + ')';
                if (lb.style.transform !== v) lb.style.transform = v;
            };
            if (typeof this._lmHudWithoutTilt === 'function') this._lmHudWithoutTilt(run);
            else run();
        },
        /* once: a size change of the leaderboard (rows), the minimap or its button rows, the clock or
         * the window refits it in the next frame (the scale itself changes no observed size) and places
         * a shown clock after it (115 G13: the clock's tick no longer does every second) */
        _lmLbFitWatch(lb, mm) {
            if (this._lmLbFitRo || typeof ResizeObserver !== 'function') return;
            var app = this, raf = 0;
            var queue = function () {
                if (raf) return;
                raf = requestAnimationFrame(function () { raf = 0; app._lmLbFit(); if (defaultmapsettings.showTime) app._lmClockClear(); });
            };
            this._lmLbFitRo = new ResizeObserver(queue);
            this._lmLbFitRo.observe(lb);
            if (this.timeHUD) this._lmLbFitRo.observe(this.timeHUD);
            if (mm) {
                this._lmLbFitRo.observe(mm);
                for (var c = mm.firstElementChild; c; c = c.nextElementSibling) this._lmLbFitRo.observe(c);
                /* the button rows (shortcuts, images...) are added to the minimap later
                 * (LMexpress): watched once added, so showing or hiding one refits the leaderboard */
                if (typeof MutationObserver === 'function') {
                    var ro = this._lmLbFitRo;
                    new MutationObserver(function (list) {
                        for (var i = 0; i < list.length; i++) {
                            for (var n = list[i].addedNodes, k = 0; k < n.length; k++) if (n[k].nodeType === 1) ro.observe(/** @type {Element} */ ((n[k]) as Element));
                        }
                        queue();
                    }).observe(mm, { childList: true });
                }
            }
            window.addEventListener('resize', queue);
        },
        displayParties() {
            if (!this.activeParties) return;
            var parties = Array.isArray(this.parties) ? this.parties : [];
            this.activeParties.textContent = '';
            var doc = this.activeParties.ownerDocument || document;
            var frag = doc.createDocumentFragment();
            for (let i = 0; i < parties.length; i++) {
                const token = String(parties[i] == null ? '' : parties[i]);
                if (!token) continue;
                const li = doc.createElement('li');
                const link = doc.createElement('a');
                const safeHref = 'https://agar.io/#' + encodeURIComponent(token);
                link.href = safeHref;
                link.textContent = safeHref;
                link.addEventListener('click', function (ev) {
                    if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
                    $('#party-token').val(token);
                    $('#join-party-btn-2').click();
                });
                li.appendChild(link);
                frag.appendChild(li);
            }
            if (!frag.childNodes.length) {
                this.activeParties.className = 'no-parties';
                return;
            }
            this.activeParties.className = '';
            this.activeParties.appendChild(frag);
        },
        /* The sector cell of a teamboard row (both list styles of displayTop5). The ghost named so by its
         * list's rows (predictedGhostCells, handleLeaderboard), not by the current board's row of its rank,
         * and only when exactly one ghost has the teammate's nick: of two players of that name the first of
         * the list was shown, so the sector followed the list's order (#146 LM-TEAM-01). A teammate without a
         * nick has no ghost of its own; an expired ghost list (pgExpired, LB-R11) is not read. Otherwise the
         * teammate's own position by the rules below, nothing when none applies. */
        _lmTop5SectorHtml(p, pgExpired) {
            var ghost: { x: number, y: number } | null = null, found = 0, mateCount = 0;
            /* #255 R17: a row of more than one player (his total, _lmSlots) is placed by his record (the player he
             * controls), never by a ghost of his nick: that nick may name another of his players */
            var multi = !!(p._lmSlots && p._lmSlots.length > 1);
            for (var mt = 0; p.nick && mt < this.top5.length; mt++) {
                if (this.top5[mt] && this.top5[mt].nick === p.nick) mateCount++;
            }
            for (var et = 0; !pgExpired && !multi && p.nick && mateCount <= 1 && et < legendmod.ghostCells.length; et++) {
                var g = window.predictedGhostCells[et];
                if (g && p.nick === g.nick) { ghost = g; found++; }
            }
            var cell = function (s: string) { return '<span class="hud-main-color">[' + s + ']</span>'; };
            if (mateCount <= 1 && found === 1 && ghost) return cell(this.calculateMapSector(ghost.x + legendmod.mapOffsetX, ghost.y + legendmod.mapOffsetY));
            /* temporary socket 3 */
            if (p.lbgpi === -2 && p.temp === true) return cell('Temp. Socket');
            /* the place the minimap draws the teammate's dot from (_lmTgSeen, the one rule of the minimap dot and Team
             * Target: observed, not a frame AgarTool / Agarbot.ovh has not verified, #255 R37) gives the row its sector;
             * none without it, the row and its mass stay. Owner screenshot 2026-12-16: two rows of one nick (no ghost
             * of their own) with an unknown quadrant (lbgpi -1) had their minimap dots but no sector on the list */
            if (!this._lmTgSeen(p)) return '';
            /* #270: Expanding Land's raw centred coordinates (a negative one, or a teammate the minimap marked _elRawCoords)
             * are local ones, as the minimap, the arrows and Team Target take them (_lmTargetLocal): his row showed a
             * sector half a map off (or A1) */
            return cell(this.calculateMapSector(p.x, p.y, !!legendmod.isLegendWorld && (p.x < 0 || p.y < 0 || !!p._elRawCoords)));
        },
        /* Legend Voice, show who is speaking: a small mark after a teammate's nick while voice-room.js
         * publishes that nick as speaking (received audio level only; muted, chat-muted and deafened
         * peers are left out there). Only for a nick exactly one row of the list has; never in Replay
         * nor from a list not published for 2 s. voice-room.js redraws the list when the set changes. */
        _lmTop5SpeakingHtml(p) {
            if (!p.nick || defaultmapsettings.voiceShowSpeaking === false ||
                window._lmReplayQuiet || (typeof window.lmReplayActive === 'function' && window.lmReplayActive())) return '';
            var voice = window.LM && window.LM.voice;
            var list = voice && voice.remoteSpeakers;
            var at = (voice && voice.remoteSpeakersAt) || 0, now = Date.now();
            if (!list || !list.length || now < at || now - at >= 2000) return '';
            var speaking = false;
            /* #255 R38: by the speaker's own sample as the mark on his cells (lmWorldVoiceWaves: none missing, from the
             * future or 1.5 s old), not by the list's time alone */
            var waves = typeof lmWorldVoiceWaves === 'function' ? lmWorldVoiceWaves : null;
            for (var i = 0; i < list.length && !speaking; i++) speaking = list[i]!.nick === p.nick && (!waves || waves(list[i]!, now) > 0);
            if (!speaking) return '';
            var rows = 0;
            for (var r = 0; r < this.top5.length; r++) {
                if (this.top5[r] && this.top5[r].nick === p.nick) rows++;
            }
            if (rows !== 1) return '';
            var label = this.escapeHTML(lmT('lmx.vr.speaking'));
            return ' <span class="lm-voice-speaking" style="color: #8ee6a5" title="' + label + '" aria-label="' + label + '">\u{1F3A4}</span>';
        },
        displayTop5() {
            if (defaultmapsettings.top5skins != true) {
                if (defaultmapsettings.showTop5) {
                    /* LB-R11: an expired ghost list (lmGhostListExpired) may still sit in
                     * predictedGhostCells until the next refresh: its positions are not read,
                     * the teammate's own position is shown instead. Checked once per call. */
                    var lmPgExpired = typeof lmGhostListExpired === 'function' && lmGhostListExpired(window.legendmod, Date.now());
                    //console.log(.top5.length);
                    //console.log(.teamPlayers.length);
                    for (var t = '', e = 0, s = this.top5.length, o = 0, approx = false; o < s; o++) {
                        /* #255: an Agarbot.ovh mass that is not believable (shown as ?) is not counted (its 1 only keeps the
                         * row on the list) and makes the team total approximate */
                        if (this.top5[o]._lmMassUnknown) approx = true;
                        else e += this.top5[o].mass;
                        if (this.top5[o]._lmAggExact === false) approx = true;
                        /* #255 R29: the row limit holds for every row (a mass-1 row, AgarTool's or Agarbot.ovh's unknown mass,
                         * passed it); the team's total and count still take all rows */
                        if (o < defaultmapsettings.teamboardlimit) {
                            t = t + '<li style=\"height: 16px;"\><span>' + (o + 1) + '. </span>';
                            /* #257 TT-R02: the selected teammate's target icon is his row's mark (_lmTop5Selected); TT-R26: its
                             * name says whom it targets */
                            defaultmapsettings.showTargeting && (t += '<a href=\"#\" data-user-id=\"' + this.escapeHTML(this.top5[o].id) + '\" aria-label=\"' + this._lmTop5TargetLabel(o) + '\" class=\"set-target ogicon-target' +
                                (this._lmTop5Selected(this.top5[o]) ? ' lm-tgt-sel\" aria-current=\"true\" style=\"color: ' + this.escapeHTML(this._lmTop5TargetColor()) + '\"' : '\"') + '></a> ');
                            //
                            this.w = this.top5[o].x;
                            this.u = this.top5[o].y;
                            /*
                            this.w = window.legendmod.vector[window.legendmod.vnr][0] ? legendmod.translateX(this.top5[o].x) : this.top5[o].x;
                            this.u = window.legendmod.vector[window.legendmod.vnr][1] ? legendmod.translateY(this.top5[o].y) : this.top5[o].y;   
                            */
                            //
                            t = t + this._lmTop5SectorHtml(this.top5[o], lmPgExpired);
                            t += '<span class=\"top5-mass-color\">[' + this._lmTop5Mass(this.top5[o]) + ']</span> ' + this.escapeHTML(this.top5[o].nick) + this._lmTop5SpeakingHtml(this.top5[o]) + '</li>';
                        }
                    }
                    /* After the loop: inside it, s++ ran past the last entry (TypeError on
                     * top5[s]) and an empty team never cleared the list. */
                    var ownT = this._lmTop5Own();
                    if (ownT > 0) {
                        e += ownT;
                        s++;
                    }
                    this._lmTop5Write(t, e, s, approx);
                }
            }
            else {
                if (defaultmapsettings.showTop5) {
                    /* LB-R11: as above, an expired ghost list's positions are not read */
                    var lmPgExpired = typeof lmGhostListExpired === 'function' && lmGhostListExpired(window.legendmod, Date.now());
                    /* #255 R14 / #257 TT-R20: drawing changes no team state. The temporary (socket 3) teammates are listed
                     * and expired by updateTeamPlayers (lmTempTeammateExpired), as for the plain list; this style alone
                     * spliced and appended top5 on every redraw (a selection, the row limit) */
                    var t = "";
                    var e = 0;
                    var s = this.top5.length;
                    var o = 0;
                    var totalMass, barColor, textColor, approx2 = false;
                    for (; o < s; o++) {
                        /* #255: as the plain list, a mass shown as ? is not counted and makes the total approximate */
                        if (this.top5[o]._lmMassUnknown) approx2 = true;
                        else e = e + this.top5[o].mass;
                        if (this.top5[o]._lmAggExact === false) approx2 = true;
                        if (o < defaultmapsettings.teamboardlimit) {
                            var p = this.top5[o];
                            var skinUrl = this._lmTeamboardSkinUrl(p);
                            /* no skin, a blank one, one still loading or one that failed: the Legend icon,
                             * as for a player without a skin (_lmTeamboardSkinSrc) */
                            var teamboardImgSrc = (skinUrl ? this._lmTeamboardSkinSrc(skinUrl) : '') || "https://www.legendmod.ml/LMexpress/assets/icons/icon32croped.ico.gif";
                            var rowColor = typeof p.color === 'string' && LM_THEME_COLOR.test(p.color) ? p.color : 'transparent';
                            /* #257 TT-R02: the selected teammate's skin gets a ring and his nick the target mark */
                            var rowSel = this._lmTop5Selected(p);
                            /* #257 TT-R26: the row link's name says whom it targets */
                            t = t + ('<li><a href="#" id="pos-skin" class="set-target' + (rowSel ? ' lm-tgt-sel" aria-current="true' : '') + '" aria-label="' + this._lmTop5TargetLabel(o) + '" data-user-id="' + this.escapeHTML(p.id) + '" style="background-color: ' + this.escapeHTML(rowColor) +
                                (rowSel ? '; box-shadow: 0 0 0 2px ' + this.escapeHTML(this._lmTop5TargetColor()) : '') +
                                '; width: 30px; height:30px; display: inline-block;"><span style="position: absolute; margin-left: 2px; margin-top: 2px; width: 26px; height:26px; display: inline-block;" alt=""><img src="' + this.escapeHTML(teamboardImgSrc) + '" style="width: 26px; height: 26px; border-radius: 50%; object-fit: cover;" alt=""/></span></a><div style="margin-top: -30px; margin-left: 32px;">');
                            // t = t + ('<div><img src=' + teamboardskin.src + 'class="player-skin" style="border: solid 3px' + this.top5[o].color + '">' + '</a><div style="margin-top: -30px; margin-left: 32px;">');

                            /* if (defaultmapsettings["showTargeting"]) {
                              t = t + ('<a href="#" data-user-id="' + this.top5[o].id + '" class="set-target ogicon-target"></a> ');
                            } */
                            t = t + this._lmTop5SectorHtml(this.top5[o], lmPgExpired);
                            //t = t + ('<span class="hud-main-color">[' + this.calculateMapSector(this.top5[o].x, this.top5[o].y) + "]</span>");
                            //external script
                            if (!window.externalScriptMassBar[o]) window.externalScriptMassBar[o] = ""
                            // t = t + ('<span class="top5-mass-color">[' + this.shortMassFormat(this.top5[o].mass) + "]</span> " + this.escapeHTML(this.top5[o].nick) + "</div></li>" + window.externalScriptMassBar[o]);

                            let playersNickName = this.escapeHTML(this.top5[o].nick)

                            /* the team total and the bar colour are the same for every row:
                             * worked out on the first row instead of once per row */
                            if (totalMass === undefined) {
                                /* #255 R41: the bars share the known remote mass (a row of unknown mass, [?], is not in it) */
                                totalMass = this.top5.reduce((sum, r) => r._lmMassUnknown ? sum : sum + r.mass, 0);
                                /* the HUD colour as shown (an expansion's while it is on) */
                                var hudTheme = lmThemeEffective();
                                barColor = typeof hudTheme.hudMainColor === 'string' && LM_THEME_COLOR.test(hudTheme.hudMainColor) ? hudTheme.hudMainColor : '#01d9cc';
                                textColor = typeof hudTheme.hudTextColor === 'string' && LM_THEME_COLOR.test(hudTheme.hudTextColor) ? hudTheme.hudTextColor : '#ffffff';
                            }

                            t += (`<span class="top5-mass-color">
                                        [` + this._lmTop5Mass(this.top5[o]) + `]
                                        <div style="color: ` + this.escapeHTML(textColor) + `; display: inline-block">` + playersNickName + this._lmTop5SpeakingHtml(p) +
                                        (rowSel ? ' <span class="ogicon-target lm-tgt-sel" aria-hidden="true" style="color: ' + this.escapeHTML(this._lmTop5TargetColor()) + '"></span>' : '') + `</div>
                                        <div class="top5-mass-bar-container">
                                            <div class="top5-mass-bar" style="width: ` + (!p._lmMassUnknown && Number.isFinite(totalMass) && totalMass > 0 && Number.isFinite(p.mass) ? p.mass / totalMass * 100 : 0) + `%; background-color:` + this.escapeHTML(barColor) + `"></div>
                                        </div>
                                        </span>
                                    </div>`);
                        }
                    }
                    var ownS = this._lmTop5Own();
                    if (ownS > 0) {
                        e = e + ownS;
                        s++;
                    }
                    this._lmTop5Write(t, e, s, approx2);
                }
            }
        },
        /* #255 R12 (review 7720683191): a row's mass in the team list (both styles). A teammate's total of all his players
         * that is not of one proven send (_lmTeamUnitsTick: row._lmAggExact false, a held total, the newest block alone,
         * an inferred pair or an open send) gets a leading ~, as does the team total that counts it; a plain record's
         * row (no _lmAggExact) and a proven total show as before */
        /* #255 R13: our own part of the team total: the mass of all our living players (the main player while it plays and
         * each Multibox player of ours with a life, lmMbAlive / lmMbUnitValid), counted once as one owner, whichever one
         * the camera or the focus is on (before: P1's mass only, and nothing of ours once P1 died while P2 lived); 0 when
         * none lives (spectating, Practice and replays as before: no living player of ours) */
        _lmTop5Own() {
            var m = ogario.play && ogario.playerMass > 0 ? Number(ogario.playerMass) : 0;
            var list = window.spects;
            if (list && typeof lmMbAlive === 'function' && typeof lmMbUnitValid === 'function') {
                for (var i = 0; i < list.length; i++) {
                    var u = list[i];
                    if (u && lmMbAlive(u) && lmMbUnitValid(u) && Number(u.playerMass) > 0) m += Number(u.playerMass);
                }
            }
            return Number.isFinite(m) && m > 0 ? m : 0;
        },
        /* #257 TT-R26: the name of a row's target link: "Team target: 2. Nick" (its rank tells two rows of one nick apart) */
        _lmTop5TargetLabel(o) {
            var row = this.top5[o], title = typeof lmT === 'function' ? lmT('teamtarget.title') : '';
            return this.escapeHTML((typeof title === 'string' && title !== 'teamtarget.title' ? title + ': ' : '') + (o + 1) + '. ' + (row && row.nick ? row.nick : ''));
        },
        _lmTop5Mass(p) {
            if (p && p._lmMassUnknown) return '?';
            return (p && p._lmAggExact === false ? '~' : '') + this.shortMassFormat(p ? p.mass : 0);
        },
        /* #257 TT-R02: a team list row is the selected Team Target teammate's (his relay id, never his nick), while Show
         * targeting is on. Only the selection: whether targeting is on and whether his position is available are the
         * target box's (app-targeting.js) */
        _lmTop5Selected(row) {
            return !!(defaultmapsettings.showTargeting && this.targetID && row && row.id === this.targetID);
        },
        /* the mark's colour: the HUD colour as shown (the Team Target arrow's, modules/hudhelpers.js), white without one */
        _lmTop5TargetColor() {
            var th = lmThemeEffective(), c: unknown = th ? th.hudMainColor : '';
            return typeof c === 'string' && LM_THEME_COLOR.test(c) ? c : '#ffffff';
        },
        /*
         * The skin URL of a teamboard row ('' for none). First the teammate's Legend Mod skin: top5
         * entries carry it as .skin (updateTeamPlayers; the nick lookups picked another player's skin
         * when nicks repeat), then a skin set for its nick; the first value that is a loadable skin URL
         * (_lmTeamSkinUrl: a malformed one, a corrupt or cut relay text, no longer hides a good one
         * after it). Else the skin the game shows on that teammate's cells, from the cells' own resolver
         * (customSkinKey, name-only as for ghost cells): its agar.io skin id from the relay (flag 16,
         * .gameSkin), the skin last seen on its cells (nickSkinSeen, filled by the world update from the
         * skin id each cell carries), its name skin. Before, only the Legend Mod values were asked: a
         * teammate whose skin came from the game socket (an official, bought or drawn agar.io skin,
         * cached under its skin id, not its nick) showed the Legend icon although its cells had it.
         */
        /* #270 VIS-01: the cells' choice for every candidate: the relay's Legend Mod skins only with Custom
         * skins on, and a picture, never a video (an <img> shows none: the next candidate does); the names
         * through customSkinKey, which skips what may not show and keeps the name's own skin. Nothing
         * derived is written back into the row (its skinURL stays what the relay sent). */
        _lmTeamboardSkinUrl(p) {
            var ms = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null;
            var cand = !ms || ms.customSkins ? [p.skinURL, p.skin] : [];
            for (var i = 0; i < cand.length; i++) {
                var u = this._lmTeamSkinUrl(cand[i]);
                if (u && !this._lmSkinIsVideo(u)) return u;
            }
            if (!p.nick) return '';
            /* still (#276 SKIN-R09): a video is passed over for the next picture with Video skins on too */
            var key = this.customSkinKey(p.nick, p.color || null, p.gameSkin || null, true, false, null, true);
            var url = key ? this._lmTeamSkinUrl(key) : '';
            return url && !this._lmSkinIsVideo(url) ? url : '';
        },
        /*
         * The URL the teamboard <img> of a teammate's skin shows (#74 PX-SKIN-VARIANT-DEMAND D): once a
         * picture or canvas of it is ready (_lmSkinShown: it makes no thumbnail, 3), the picture's own
         * http(s) or data: URL, else the canonical key; a canvas has no complete or src, and a picture
         * read from a Blob has a revoked blob: URL. '' (the caller shows the Legend icon, as for a player
         * without a skin) for a value that is no loadable skin URL (_lmTeamSkinUrl), while the picture
         * loads and after its load failed. The download is loadSkin's (one request per URL, its negative
         * cache with the growing cooldown); the target panel does the same. Before, the URL as given went
         * into the <img> until the picture was ready: a value that never loads (a corrupt or cut relay
         * text, a 404) showed the browser's broken image, and every rewrite of the list (each mass
         * change) made a new <img> that asked the failed URL again outside that queue and cooldown.
         */
        _lmTeamboardSkinSrc(skinUrl) {
            var url = this._lmTeamSkinUrl(skinUrl);
            if (!url) return '';
            var c = this.customSkinsCache;
            /* the image is kept under the resolved key (another spelling of the same file) */
            var key = this._lmSkinCacheKey(url);
            if (!c[key]) {
                this.loadSkin(c, url);
                key = this._lmSkinCacheKey(url);
            }
            var pic = this._lmSkinShown(key);
            if (!pic || pic._failed || pic.complete === false || !((pic.naturalWidth || pic.width || 0) > 0)) {
                /* failed for CORS only (an official custom skin served without Access-Control-Allow-
                 * Origin, loadSkin's _failedSkinCors): the renderer cannot take it, but this plain <img>
                 * needs no CORS and shows it (while loadSkin asks again after its cooldown, too) */
                return this._failedSkinCors && this._failedSkinCors[key] ? key : '';
            }
            var src = c[key], own = src && typeof src.src === 'string' ? src.src : '';
            return /^(https?:\/\/|data:image\/)/i.test(own) ? own : key;
        },
        /* Teamboard DOM writes, skipped when nothing changed: rebuilding the list destroys and
         * recreates the skin images (blinking) and costs a layout each second. The totals are
         * compared with what the element shows. The list memo keeps the element it was written to (a replaced #top5-pos is
         * written again) and is stored only after the write (a write that throws is retried). */
        _lmTop5Write(html, mass, players, approx) {
            if (this._lastTop5Html !== html || this._lastTop5El !== this.top5pos) {
                /* #257 TT-R27: a row link focused from the keyboard (:focus-visible) keeps the focus across the rewrite, on the
                 * new link of the same teammate; a clicked one is let go, as before (the keys go back to the game) */
                var fid: string | null = null, ae = typeof document !== 'undefined' ? document.activeElement : null;
                if (ae && ae !== document.body && typeof this.top5pos.contains === 'function' && this.top5pos.contains(ae)) {
                    try { if (ae.matches(':focus-visible')) fid = ae.getAttribute('data-user-id'); } catch (eF) { }
                }
                this.top5pos.innerHTML = html;
                this._lastTop5Html = html;
                this._lastTop5El = this.top5pos;
                if (fid !== null) {
                    var links = this.top5pos.querySelectorAll('.set-target');
                    for (var li = 0; li < links.length; li++) {
                        if (links[li]!.getAttribute('data-user-id') === fid) { try { (links[li] as HTMLElement).focus(); } catch (eF2) { } break; }
                    }
                }
            }
            var m = (approx ? '~' : '') + String(this.shortMassFormat(mass));
            if (this.top5totalMass.textContent !== m) this.top5totalMass.textContent = m;
            var n = String(players);
            if (this.top5totalPlayers.textContent !== n) this.top5totalPlayers.textContent = n;
        },
    });
    /* The page side of the Expanding Land Teams board, moved out of settings/theme-presets.js
     * (ARCH-A14b): world/el-teams.js _lmElTeamsBoard sends the teams (elTeamsBoard hook) and touches
     * no page; listed here in the Leaderboard box, biggest first, the player's own team in the "me"
     * colour */
    function _lmElTeamsBoardHtml(rows: readonly LmElTeamsRow[]): string {
        var cols = ['#df0000', '#00df00', '#0000df'], html = '';
        for (var k = 0; k < rows.length; k++) {
            var row = rows[k];
            html += '<span' + (row.mine ? ' class="me"' : '') + '>' + (k + 1) + '. <i style="font-style:normal;color:' + cols[row.team % 3] + '">●</i> ' + /* <i>: every span in the box is a block */ /* i18n-ok: a coloured dot symbol */
                Math.round(row.share * 100) + '%</span>';
        }
        return html;
    }
    /* one item more on the stats line: the items are kept apart by one ' | ' (no separator before
     * the first item or after the last; the items shown depend on the settings and the state) */
    function _lmStatsAdd(t: string, item: string): string {
        return t ? t + ' | ' + item : item;
    }
    if (window._lmHooks) window._lmHooks.on('elTeamsBoard', function (rows) { application.displayLeaderboard(_lmElTeamsBoardHtml(rows)); });
    function _lmFormatTimeTemplate(tpl: string, d: Date): string {
        var pad = function (n: number) { return n < 10 ? '0' + n : '' + n; };
        var h24 = d.getHours(), h12 = h24 % 12 || 12, m = d.getMonth() + 1, day = d.getDate(), yr = d.getFullYear();
        var days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        return tpl.replace(/%([YymndjHhisAaDF])/g, function (_all, ch: string) {
            switch (ch) {
                case 'Y': return '' + yr;
                case 'y': return pad(yr % 100);
                case 'm': return pad(m);
                case 'n': return '' + m;
                case 'd': return pad(day);
                case 'j': return '' + day;
                case 'H': return pad(h24);
                case 'h': return pad(h12);
                case 'i': return pad(d.getMinutes());
                case 's': return pad(d.getSeconds());
                case 'A': return h24 >= 12 ? 'PM' : 'AM';
                case 'a': return h24 >= 12 ? 'pm' : 'am';
                case 'D': return days[d.getDay()];
                case 'F': return months[m - 1];
                default: return _all;
            }
        });
    }
    window._lmCore_app_hud = true;
})();
/* X position of the team pie (CSS px), for render-frame.js. On Expanding Land Teams the Leaderboard
 * box lists the team shares, so the pie goes left of that box instead of over it; other servers keep
 * the top-right corner. The box position is read at most twice a second (no layout every frame). */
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
