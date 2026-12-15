// @ts-check
//v1.3j
        keyBlind = {};
        hotkeys = {};
        /* Guard: textLanguage is exposed from ogario.v4.js via window.textLanguage;
         * fall back to empty object so label lookups return undefined (the UI shows
         * the key name) instead of crashing with "Cannot read properties of undefined". */
        if (typeof textLanguage === 'undefined' || textLanguage === null || textLanguage === undefined) {
            textLanguage = window.textLanguage || {};
        }
        if (typeof chatCommand === 'undefined') chatCommand = {};
        /* the bots' commands act on the server that has them (#266 FX-INPUT-12: one test, it was copied into each command) */
        function _lmBotsServer(): boolean {
            return !!(window.legendmod && legendmod.ws && legendmod.ws.includes("imsolo.pro") && application);
        }
        /* the menu opened by hand: the player's, no unit's spawn hides it (the death menu's latch, Spect.beforecalculation) */
        function _lmOpenMenuByHand(): void {
            if (!application) return;
            if (application._lmMbMenuByHand) application._lmMbMenuByHand();
            /* the player's own request: shown at once, not put off like the automatic death menu (#270 RESP-08) */
            application.showMenu(0, 'user');
        }
        /* #272: the Replay Studio cine editor's keys (they were K, [, ], Delete / Backspace and Space inside the editor
         * only, K beside Ghost Cell Info): Hotkeys window commands, run while the editor is shown */
        function _lmCineKey(action: string): void {
            var rs = window.LMReplayStudio, cine = rs && rs.cine;
            if (cine && typeof cine.key === 'function') cine.key(action);
        }
        hotkeysCommand = {
            'hk-feed': {
                get label() { return lmT('settings.hk-feed'); },
                defaultKey: 'W',
                keyDown() {
                    application && application.feed();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-macroFeed': {
                get label() { return lmT('settings.hk-macroFeed'); },
                defaultKey: 'E',
                keyDown() {
                    application && application.macroFeed(!0);
                },
                keyUp() {
                    application && application.macroFeed(!1);
                },
                type: 'normal'
            },
            'hk-macroFeedPerm': {
                get label() { return lmT('settings.hk-macroFeedPerm'); },
                defaultKey: 'CTRL+E',
                keyDown() {;
                    application && application.macroFeedPerm(!0);
                },
                type: 'normal'
            },
            'hk-split': {
                get label() { return lmT('settings.hk-split'); },
                defaultKey: 'SPACE',
                keyDown() {
                    application && application.split();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-doubleSplit': {
                get label() { return lmT('settings.hk-doubleSplit'); },
                defaultKey: 'Q',
                keyDown() {
                    application && application.doubleSplit();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-tripleSplit': {
                get label() { return lmT('settings.hk-tripleSplit'); },
                defaultKey: '',
                keyDown() {
                    application && application.tripleSplit();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-popSplit': {
                get label() { return lmT('game2.hkPopSplit'); },
                defaultKey: 'ALT+Q',
                keyDown() {
                    application && application.popSplit();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-split16': {
                get label() { return lmT('settings.hk-split16'); },
                defaultKey: 'SHIFT',
                keyDown() {
                    application && application.split16();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-crazyDoubleSplit': {
                get label() { return lmT('settings.hk-crazyDoubleSplit'); },
                defaultKey: '',
                keyDown() {
                    application && application.crazyDoubleSplit();
                },
                keyUp: null,
                type: 'normal'
            },
            /* Locks the aim on one line and splits (settings: Line Split section).
             * No default key: E, the old standalone script's key, is macro feed here. */
            'hk-lineSplit': {
                get label() {
                    return lmT('settings.hk-lineSplit');
                },
                defaultKey: '',
                keyDown() {
                    var game = window.legendmod;
                    if (game && typeof game.lineSplit === 'function') {
                        game.lineSplit();
                    }
                },
                keyUp: null,
                type: 'normal'
            },
            /* Splits once per spoke, the aim turned to the next spoke each time (settings: Line
             * Split section, "Starburst spokes"). No default key. */
            'hk-starburst': {
                get label() {
                    return lmT('settings.hk-starburst');
                },
                defaultKey: '',
                keyDown() {
                    var game = window.legendmod;
                    if (game && typeof game.starburst === 'function') {
                        game.starburst();
                    }
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-pause': {
                get label() { return lmT('settings.hk-pause'); },
                defaultKey: 'R',
                keyDown() {
                    application && application.setPause();
                },
                keyUp: null,
                type: 'normal'
            },
			'hk-dance': {
				get label() { return lmT('settings.hk-dance'); },
				defaultKey: 'ALT+R',
				keyDown() {
				application && application.dance(true);
				},
				keyUp() {
				/* the input owner runs this on Dance's last release (input-handlers _lmCommandUp, #146 B62, #266 FX-INPUT-02); a
				 * focus change stops it directly (_lmFocusInputEnd) */
				application && application.dance(false);
				},
				type: 'normal'
			},
			'hk-middleMultiView': {
				get label() {
					return lmT('settings.hk-middleMultiView');
				},
				defaultKey: '',
				keyDown() {
					if (!application || typeof defaultmapsettings === 'undefined') return;
					/* one write through setSettings, as the other setting toggles (#266 FX-UI-30: no write, then a put-back and
					 * a second write through syncHotkeyOption, which stays for older scripts) */
					application._lmSetSoon('middleMultiView', !defaultmapsettings.middleMultiView);
				},
				keyUp: null,
				type: 'normal'
			},
			'hk-specNextTop': {
				get label() {
					return lmT('settings.hk-specNextTop');
				},
				defaultKey: '',
				keyDown() {
					/* while spectating: steps the followed player through the leaderboard ghost cells,
					 * wrapping around; from the follow camera or World Spectate it switches to free
					 * spectate first (_lmSpecFree), as a leaderboard click does */
					var lm = window.legendmod;
					if (!lm || lm.play || typeof lm._lmSpecFree !== 'function') return;
					var n = lm.ghostCells ? lm.ghostCells.length : 0;
					if (!n || !lm._lmSpecFree()) return;
					lm._lmSpecLb = lm._lmSpecLb == null ? 0 : (lm._lmSpecLb + 1) % n;
					/* a rank of the list, not a clicked row's player (_lmSpecLbGhost) */
					lm._lmSpecLbRow = lm._lmSpecLbPt = null;
					lm._lmSpecCell = null; /* one follow at a time */
				},
				keyUp: null,
				type: 'normal'
			},
			'hk-scanTrick': {
				get label() {
					return lmT('settings.hk-scanTrick');
				},
				defaultKey: 'N',
				keyDown() {
					var game = window.legendmod || window.LM;
					if (game && typeof game.setScanTrickHeld === 'function') {
						game.setScanTrickHeld(true);
					}
				},
				keyUp() {
					var game = window.legendmod || window.LM;
					if (game && typeof game.setScanTrickHeld === 'function') {
						game.setScanTrickHeld(false);
					}
				},
				type: 'normal'
			},
			/* Small tools (LMexpress/modules/smalltools.js), no default keys. Radial menu: hold, point, release */
			'hk-radialMenu': {
				get label() {
					return lmT('settings.hk-radialMenu');
				},
				defaultKey: '',
				keyDown() {
					if (window.LMSmallTools && typeof window.LMSmallTools['radialDown'] === 'function') window.LMSmallTools['radialDown']();
				},
				keyUp() {
					if (window.LMSmallTools && typeof window.LMSmallTools['radialUp'] === 'function') window.LMSmallTools['radialUp']();
				},
				type: 'normal'
			},
			'hk-radialEditor': {
				get label() {
					return lmT('settings.hk-radialEditor');
				},
				defaultKey: '',
				keyDown() {
					if (window.LMSmallTools && typeof window.LMSmallTools['toggle'] === 'function') window.LMSmallTools['toggle']('radial');
				},
				keyUp: null,
				type: 'normal'
			},
			'hk-limitposition': {
				get label() {
					return lmT('settings.hk-limitposition');
				},
				defaultKey: '',
				keyDown() {
				application && application.limitPosition(true);
				},
				keyUp() {
				application && application.limitPosition(false);
				},
				type: 'normal'
			},
            'hk-multiboxswap': {
                get label() { return lmT('settings.hk-multiboxswap'); },
                defaultKey: 'TAB',
                keyDown() {
                    application && application.multiboxswap();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-multiboxFollowMouse': {
                get label() { return lmT('settings.hk-multiboxFollowMouse'); },
                defaultKey: '',
                keyDown() {
                    application && application.multiboxFollowMouse();
                },
                keyUp: null,
                type: 'normal'
            },
            /* multibox off: the other players close, Full Map stays, back to P1 (application.mbDisable) */
            'hk-multiboxOff': {
                get label() { return lmT('settings.hk-multiboxOff'); },
                defaultKey: '',
                keyDown() {
                    application && typeof application.mbDisable === 'function' && application.mbDisable();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-showTop5': {
                get label() { return lmT('settings.hk-showTop5'); },
                defaultKey: 'T',
                keyDown() {
                    application && application.setShowTop5();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-showTime': {
                get label() { return lmT('settings.hk-showTime'); },
                defaultKey: 'ALT+T',
                keyDown() {
                    application && application.setShowTime();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-showSplitRange': {
                get label() { return lmT('settings.hk-showSplitRange'); },
                defaultKey: 'U',
                keyDown() {
                    application && application.setShowSplitRange();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-showSplitInd': {
                get label() { return lmT('settings.hk-showSplitInd'); },
                defaultKey: 'I',
                keyDown() {
                    application && application.setShowSplitInd();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-showTeammatesInd': {
                get label() { return lmT('settings.hk-showTeammatesInd'); },
                defaultKey: 'ALT+I',
                keyDown() {
                    application && application.setShowTeammatesInd();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-showOppColors': {
                get label() { return lmT('settings.hk-showOppColors'); },
                defaultKey: 'O',
                keyDown() {
                    application && application.setShowOppColors();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-toggleSkins': {
                get label() { return lmT('settings.hk-toggleSkins'); },
                defaultKey: 'A',
                keyDown() {
                    application && application.toggleSkins();
                    /* say which mode this press entered */
                    application && application.skinsModeMsg && application.skinsModeMsg(true);
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-showSkins': {
                get label() { return lmT('settings.hk-showSkins'); },
                defaultKey: 'S',
                keyDown() {
                    application && application.setShowSkins();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-showStats': {
                get label() { return lmT('settings.hk-showStats'); },
                defaultKey: 'ALT+S',
                keyDown() {
                    application && application.setShowStats();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-toggleCells': {
                get label() { return lmT('settings.hk-toggleCells'); },
                defaultKey: 'D',
                keyDown() {
                    application && application.toggleCells();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-showFood': {
                get label() { return lmT('settings.hk-showFood'); },
                defaultKey: 'F',
                keyDown() {
                    application && application.setShowFood();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-showGrid': {
                get label() { return lmT('settings.hk-showGrid'); },
                defaultKey: 'G',
                keyDown() {
                    application && application.setShowGrid();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-showMiniMapGuides': {
                get label() { return lmT('settings.hk-showMiniMapGuides'); },
                defaultKey: 'ALT+G',
                keyDown() {
                    application && application.setShowMiniMapGuides();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-hideChat': {
                get label() { return lmT('settings.hk-hideChat'); },
                defaultKey: 'H',
                keyDown() {
                    application && application.hideChat();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-showHUD': {
                get label() { return lmT('settings.hk-showHUD'); },
                defaultKey: 'ALT+H',
                keyDown() {
                    application && application.setShowHUD();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-copyLb': {
                get label() { return lmT('settings.hk-copyLb'); },
                defaultKey: 'L',
                keyDown() {
                    application && application.copyLb();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-showLb': {
                get label() { return lmT('settings.hk-showLb'); },
                defaultKey: 'ALT+L',
                keyDown() {
                    application && application.setShowLb();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-toggleAutoZoom': {
                get label() { return lmT('settings.hk-toggleAutoZoom'); },
                defaultKey: '',
                keyDown() {
                    application && application.toggleAutoZoom();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-resetZoom': {
                get label() { return lmT('settings.hk-resetZoom'); },
                defaultKey: 'Z',
                keyDown() {
                    application && application.resetZoom(!0);
                },
                keyUp() {
                    application && application.resetZoom(!1);
                },
                type: 'normal'
            },
            'hk-toggleDeath': {
                get label() { return lmT('settings.hk-toggleDeath'); },
                defaultKey: 'X',
                keyDown() {
                    application && application.toggleDeath();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-clearChat': {
                get label() { return lmT('settings.hk-clearChat'); },
                defaultKey: 'C',
                keyDown() {
                    application && application.displayChatHistory(!0);
                },
                keyUp() {
                    application && application.displayChatHistory(!1);
                },
                type: 'normal'
            },
            'hk-showBgSectors': {
                get label() { return lmT('settings.hk-showBgSectors'); },
                defaultKey: 'B',
                keyDown() {
                    application && application.setShowBgSectors();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-customMapTexture': {
                get label() { return lmT('settings.hk-customMapTexture'); },
                defaultKey: '',
                keyDown() {
                    application && application.toggleCustomMapBg();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-hideBots': {
                get label() { return lmT('settings.hk-hideBots'); },
                defaultKey: 'ALT+B',
                keyDown() {
                    application && application.setHideSmallBots();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-showNames': {
                get label() { return lmT('settings.hk-showNames'); },
                defaultKey: '',
                keyDown() {
                    application && application.setShowNames();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-showMass': {
                get label() { return lmT('settings.hk-showMass'); },
                defaultKey: 'M',
                keyDown() {
                    application && application.setShowMass();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-showMiniMap': {
                get label() { return lmT('settings.hk-showMiniMap'); },
                defaultKey: 'ALT+M',
                keyDown() {
                    application && application.setShowMiniMap();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-chatMessage': {
                get label() { return lmT('settings.hk-chatMessage'); },
                defaultKey: 'ENTER',
                keyDown() {
                    application && application.enterChatMessage();
                },
                keyUp: null,
                type: 'special'
            },
            'hk-quickResp': {
                get label() { return lmT('settings.hk-quickResp'); },
                defaultKey: 'TILDE',
                keyDown() {
                    application && application.quickResp();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-autoResp': {
                get label() { return lmT('settings.hk-autoResp'); },
                defaultKey: '',
                keyDown() {
                    application && application.toggleAutoResp();
                },
                keyUp: null,
                type: 'normal'
            },
            /* the server search panel (the menu's search button, #searchShortcut); Backspace opened it from a
             * listener of its own (event-bindings.js), now a key of this window like every other binding */
            'hk-serverSearch': {
                get label() { return lmT('settings.hk-serverSearch'); },
                defaultKey: 'BACKSPACE',
                keyDown() {
                    $('#searchShortcut').click();
                },
                keyUp: null,
                type: 'normal'
            },
            /* #233 (owner 2026-12-14: "the esc-close itself i would like it as hotkey"): the key that closes the
             * Legend Mod window in front, one per press, and opens the menu when no window takes the press. Owner
             * 2026-12-15: no reserved keys, Escape is only this command's default (another command may take it, this
             * one may have another key). Its key press is the close route's first (modal-chrome.js, on window before
             * the game's keys); a press the route lets through reaches the key handler, which runs keyPress (the
             * menu). A mouse or gamepad button bound to it is one press of the route (LM.ui.closePress, #266
             * FX-INPUT-06), then the menu when it closed nothing. */
            'hk-closeWindow': {
                get label() { return lmT('settings.hk-closeWindow'); },
                get desc() { return lmT('settings.hk-closeWindowDesc'); },
                defaultKey: 'ESC',
                keyDown() {
                    var u = window.LM && window.LM.ui;
                    if (u && typeof u.closePress === 'function' && u.closePress()) return;
                    _lmOpenMenuByHand();
                },
                keyPress() {
                    _lmOpenMenuByHand();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-cineAddKey': {
                get label() { return lmT('settings.hk-cineAddKey'); },
                defaultKey: 'ALT+K',
                keyDown() { _lmCineKey('addKey'); },
                keyUp: null,
                type: 'normal'
            },
            'hk-cineNudgeBack': {
                get label() { return lmT('settings.hk-cineNudgeBack'); },
                defaultKey: '[',
                keyDown() { _lmCineKey('nudgeBack'); },
                keyUp: null,
                type: 'normal'
            },
            'hk-cineNudgeFwd': {
                get label() { return lmT('settings.hk-cineNudgeFwd'); },
                defaultKey: ']',
                keyDown() { _lmCineKey('nudgeFwd'); },
                keyUp: null,
                type: 'normal'
            },
            'hk-cineNudgeBackBig': {
                get label() { return lmT('settings.hk-cineNudgeBackBig'); },
                defaultKey: 'ALT+[',
                keyDown() { _lmCineKey('nudgeBackBig'); },
                keyUp: null,
                type: 'normal'
            },
            'hk-cineNudgeFwdBig': {
                get label() { return lmT('settings.hk-cineNudgeFwdBig'); },
                defaultKey: 'ALT+]',
                keyDown() { _lmCineKey('nudgeFwdBig'); },
                keyUp: null,
                type: 'normal'
            },
            'hk-cineDeleteKey': {
                get label() { return lmT('settings.hk-cineDeleteKey'); },
                defaultKey: 'ALT+DEL',
                keyDown() { _lmCineKey('deleteKey'); },
                keyUp: null,
                type: 'normal'
            },
            'hk-cinePreview': {
                get label() { return lmT('settings.hk-cinePreview'); },
                defaultKey: 'ALT+P',
                keyDown() { _lmCineKey('preview'); },
                keyUp: null,
                type: 'normal'
            },
            'hk-wave': {
                get label() { return lmT('settings.hk-wave'); },
                defaultKey: '',
                keyDown() {
                    application && application.sendTeamWave && application.sendTeamWave();
                },
                keyUp: null,
                type: 'normal'
            },
            /* draw mode for the team minimap drawings (app-minimap.js lmMdToggle); unbound by default */
            'hk-minimapDraw': {
                get label() { return lmT('settings.hk-minimapDraw'); },
                defaultKey: '',
                keyDown() {
                    application && application.lmMdToggle && application.lmMdToggle();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-zoom1': {
                get label() { return lmT('settings.hk-zoomLevel') + ' 1'; },
                defaultKey: 'ALT+1',
                keyDown() {
                    application && application.setZoom(0.5);
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-zoom2': {
                get label() { return lmT('settings.hk-zoomLevel') + ' 2'; },
                defaultKey: 'ALT+2',
                keyDown() {
                    application && application.setZoom(0.25);
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-zoom3': {
                get label() { return lmT('settings.hk-zoomLevel') + ' 3'; },
                defaultKey: 'ALT+3',
                keyDown() {
                    application && application.setZoom(0.125);
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-zoom4': {
                get label() { return lmT('settings.hk-zoomLevel') + ' 4'; },
                defaultKey: 'ALT+4',
                keyDown() {
                    application && application.setZoom(0.075);
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-zoom5': {
                get label() { return lmT('settings.hk-zoomLevel') + ' 5'; },
                defaultKey: 'ALT+5',
                keyDown() {
                    application && application.setZoom(0.05);
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-voiceChat': {
                get label() { return lmT('settings.hk-voiceChat'); },
                defaultKey: '=',
                keyDown() {
                    //application && application.enterChatMessage();
                    //if ($('#message-box').css('display') == 'block') {
                    $(".voice-start.icon-mic").click();
                    //}
                },
                keyUp: null,
                type: 'special'
            },
            'hk-GhostCellsInfo': {
                get label() { return lmT('settings.hk-GhostCellsInfo'); },
                defaultKey: 'K',
                keyDown() {
                    application && application.setShowGhostCellsInfo();
                },
                keyUp: null,
                type: 'special'
            },
            'hk-Autoplay': {
                get label() { return lmT('settings.hk-Autoplay'); },
                defaultKey: 'J',
                keyDown() {
                    application && application.setAutoPlay();
                },
                keyUp: null,
                type: 'special'
            },
            /* Free Spectate is one ordinary Hotkeys command. Its legacy storage field
             * spec-freeSpectate is only a mirror for older clients, never a second binding. */
            'hk-freeSpectate': {
                get label() { return lmT('settings.hk-freeSpectate'); },
                defaultKey: 'F8',
                keyDown() {
                    var lm = window.legendmod;
                    if (!lm || lm.play || typeof lmMultiboxControlledPlayer !== 'function' || lmMultiboxControlledPlayer() !== 1) return;
                    if (window.core && typeof window.core.specialOn === 'function') window.core.specialOn();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-showSpectator': {
                get label() { return lmT('settings.hk-showSpectator'); },
                defaultKey: 'V',
                keyDown() {
                    application && application.setShowFullSpectator();
                },
                keyUp: null,
                type: 'normal'
            },
            /* the In-game Spectator's camera: follow the server's chosen player or steer it with the cursor */
            'hk-ingameSpectatorMode': {
                get label() { return lmT('settings.hk-ingameSpectatorMode'); },
                defaultKey: '',
                keyDown() {
                    application && application.changeSpectatorMode();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-bots-ai': {
                get label() { return lmT('settings.hk-bots-ai'); },
                defaultKey: '', // 'P' was its old key; no default now (other commands use it)
                keyDown() {
                    if (typeof window._lmBotsAiToggle === 'function') window._lmBotsAiToggle()
                },
                keyUp: null,
                type: 'normal'
            },
            /* (second, identical 'hk-macroFeed' entry removed: duplicate key, the first one stays) */
            'hk-bots-macrofeed': {
                get label() { return lmT('settings.hk-bots-macrofeed'); },
                defaultKey: '',
                keyDown() {
                    //if (window.userBots.startedBots && window.userBots.isAlive) window.connectionBots.send(new Uint8Array([3]).buffer)
					if (_lmBotsServer()) {
						application.macrobotFeed(!0);
						//application.Botseject();
					}
                },
                keyUp(){
					if (_lmBotsServer()) application.macrobotFeed(!1);
				},
                type: 'normal'
            },
            'hk-bots-feed': {
                get label() { return lmT('settings.hk-bots-feed'); },
                defaultKey: '', // 'L' is already the Copy LB default; a later duplicate overwrote it
                keyDown() {
                    if (window.userBots && window.userBots.startedBots && window.userBots.isAlive) window.connectionBots.send(new Uint8Array([3]).buffer)
					else if (_lmBotsServer()) application.Botseject();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-bots-split': {
                get label() { return lmT('settings.hk-bots-split'); },
                defaultKey: '', // 'M' is already the Show mass default
                keyDown() {
                    if (window.userBots && window.userBots.startedBots && window.userBots.isAlive) window.connectionBots.send(new Uint8Array([2]).buffer);
					else if (_lmBotsServer()) application.Botsplit();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-doubleBotSplit': {
                get label() { return lmT('settings.hk-doubleBotSplit'); },
                defaultKey: '',
                keyDown() {
                    if (_lmBotsServer()) application.doubleBotSplit();
                },
                keyUp: null,
                type: 'normal'
            },
            /* #233: 3 bot splits (4 are 'hk-splitBot16') */
            'hk-tripleBotSplit': {
                get label() { return lmT('settings.hk-tripleBotSplit'); },
                defaultKey: '',
                keyDown() {
                    if (_lmBotsServer()) application.tripleBotSplit();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-popBotSplit': {
                get label() { return lmT('game2.hkPopBotSplit'); },
                defaultKey: '',
                keyDown() {
                    if (_lmBotsServer()) application.popBotSplit();
                },
                keyUp: null,
                type: 'normal'
            },
            'hk-splitBot16': {
                get label() { return lmT('settings.hk-splitBot16'); },
                defaultKey: '',
                keyDown() {
                    if (_lmBotsServer()) application.splitBot16();
                },
                keyUp: null,
                type: 'normal'
            },
            /* #233: 5 bot splits */
            'hk-splitBot32': {
                get label() { return lmT('settings.hk-splitBot32'); },
                defaultKey: '',
                keyDown() {
                    if (_lmBotsServer()) application.splitBot32();
                },
                keyUp: null,
                type: 'normal'
            },
            /* a quick chat row's name is its command text now (read when asked, as the other labels): the
             * text read when this file loaded (the default) named the row in the "lost its key" notice
             * and the settings history after the player changed it */
            'hk-comm1': {
                get label() { return chatCommand['comm1']; },
                defaultKey: '1',
                keyDown() {
                    application && application.sendCommand(1);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm2': {
                get label() { return chatCommand['comm2']; },
                defaultKey: '2',
                keyDown() {
                    application && application.sendCommand(2);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm3': {
                get label() { return chatCommand['comm3']; },
                defaultKey: '3',
                keyDown() {
                    application && application.sendCommand(3);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm4': {
                get label() { return chatCommand['comm4']; },
                defaultKey: '4',
                keyDown() {
                    application && application.sendCommand(4);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm5': {
                get label() { return chatCommand['comm5']; },
                defaultKey: '5',
                keyDown() {
                    application && application.sendCommand(5);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm6': {
                get label() { return chatCommand['comm6']; },
                defaultKey: '6',
                keyDown() {
                    application && application.sendCommand(6);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm7': {
                get label() { return chatCommand['comm7']; },
                defaultKey: '7',
                keyDown() {
                    application && application.sendCommand(7);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm8': {
                get label() { return chatCommand['comm8']; },
                defaultKey: '8',
                keyDown() {
                    application && application.sendCommand(8);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm9': {
                get label() { return chatCommand['comm9']; },
                defaultKey: '9',
                keyDown() {
                    application && application.sendCommand(9);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm0': {
                get label() { return chatCommand['comm0']; },
                defaultKey: '0',
                keyDown() {
                    application && application.sendCommand(0);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm10': {
                get label() { return chatCommand['comm10']; },
                defaultKey: 'MOUSE WHEEL', // i18n-ok: a key name, stored in the hotkey settings
                keyDown() {
                    application && application.sendCommand(10);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm11': {
                get label() { return chatCommand['comm11']; },
                defaultKey: 'LEFT',
                keyDown() {
                    application && application.sendCommand(11);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm12': {
                get label() { return chatCommand['comm12']; },
                defaultKey: 'UP',
                keyDown() {
                    application && application.sendCommand(12);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm13': {
                get label() { return chatCommand['comm13']; },
                defaultKey: 'RIGHT',
                keyDown() {
                    application && application.sendCommand(13);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm14': {
                get label() { return chatCommand['comm14']; },
                defaultKey: 'DOWN',
                keyDown() {
                    application && application.sendCommand(14);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm15': {
                get label() { return chatCommand['comm15']; },
                defaultKey: 'CTRL+1',
                keyDown() {
                    application && application.sendCommand(15);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm16': {
                get label() { return chatCommand['comm16']; },
                defaultKey: 'CTRL+2',
                keyDown() {
                    application && application.sendCommand(16);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm17': {
                get label() { return chatCommand['comm17']; },
                defaultKey: 'CTRL+3',
                keyDown() {
                    application && application.sendCommand(17);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm18': {
                get label() { return chatCommand['comm18']; },
                defaultKey: 'CTRL+4',
                keyDown() {
                    application && application.sendCommand(18);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm19': {
                get label() { return chatCommand['comm19']; },
                defaultKey: 'CTRL+5',
                keyDown() {
                    application && application.sendCommand(19);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm20': {
                get label() { return chatCommand['comm20']; },
                defaultKey: 'CTRL+7',
                keyDown() {
                    application && application.sendCommand(20);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm21': {
                get label() { return chatCommand['comm21']; },
                defaultKey: 'CTRL+8',
                keyDown() {
                    application && application.sendCommand(21);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm22': {
                get label() { return chatCommand['comm22']; },
                defaultKey: 'CTRL+9',
                keyDown() {
                    application && application.sendCommand(22);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm23': {
                get label() { return chatCommand['comm23']; },
                defaultKey: 'CTRL+0',
                keyDown() {
                    application && application.sendCommand(23);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm24': {
                get label() { return chatCommand['comm24']; },
                defaultKey: 'CTRL+Z',
                keyDown() {
                    application && application.sendCommand(24);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm25': {
                get label() { return chatCommand['comm25']; },
                defaultKey: 'CTRL+X',
                keyDown() {
                    application && application.sendCommand(25);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm26': {
                get label() { return chatCommand['comm26']; },
                defaultKey: 'CTRL+Q',
                keyDown() {
                    application && application.sendCommand(26);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm27': {
                get label() { return chatCommand['comm27']; },
                defaultKey: 'CTRL+M',
                keyDown() {
                    application && application.sendCommand(27);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm28': {
                get label() { return chatCommand['comm28']; },
                defaultKey: 'CTRL+B',
                keyDown() {
                    application && application.sendCommand(28);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm29': {
                get label() { return chatCommand['comm29']; },
                defaultKey: 'CTRL+L',
                keyDown() {
                    application && application.sendCommand(29);
                },
                keyUp: null,
                type: 'command'
            },
            'hk-comm30': {
                get label() { return chatCommand['comm30']; },
                defaultKey: 'CTRL+D',
                keyDown() {
                    application && application.sendCommand(30);
                },
                keyUp: null,
                type: 'command'
            },
        } satisfies Record<string, LmHotkeyCommand>;
        /* "Go to zoom bookmark 1-3" (removed) were the zoom level hotkeys 1-3: a mouse button, gamepad button
         * or radial menu still naming them runs the zoom level (not listed: not
         * enumerable). Keyboard keys bound to them are moved in loadHotkeys (ogario.v4.js). */
        [1, 2, 3].forEach(function (n) {
            Object.defineProperty(hotkeysCommand, 'hk-zoomRecall' + n, { value: hotkeysCommand['hk-zoom' + n], enumerable: false, configurable: true });
        });
        /* "Screenshot mode" is part of Show/hide HUD (Alt+H) now: a mouse button, gamepad button or radial
         * menu still naming it hides the HUD the same way (not listed). Its
         * keyboard key moves in loadHotkeys (ogario.v4.js). */
        Object.defineProperty(hotkeysCommand, 'hk-screenshotMode', { value: hotkeysCommand['hk-showHUD'], enumerable: false, configurable: true });
