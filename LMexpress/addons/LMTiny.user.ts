// ==UserScript==
// @name        LM Tiny OpenScourse
// @namespace   LM Tiny OpenScourse Script
// @description Autospawn + Autoclick Coin + Profiles + Macros + Name Copier + Server Reloader + Arrow Movement Keys + Spectate Mode + More!
// @version     1.1
// @author      Jimboy3100
// @icon        https://jimboy3100.github.io/LMexpress/assets/icons/CropedImage128.gif
// @include     http://agar.io/*
// @include     https://agar.io/*
// @grant       none
// ==/UserScript==

(function() {
	'use strict';

	interface TinyMouseEv {
		clientX: number;
		clientY: number;
	}
	interface TinyKeyEv {
		which?: number;
		keyCode: number;
		ctrlKey?: boolean;
		altKey?: boolean;
		shiftKey?: boolean;
		preventDefault(): void;
	}
	interface TinyClickEv {
		preventDefault(): void;
	}

	var stylesLegendModConsole1 = [
		'background: linear-gradient(#D33106, #571402)'
		, 'border: 1px solid #3E0E02'
		, 'color: #99c2ff'
		, 'display: block'
		, 'text-shadow: 0 1px 0 rgba(0, 0, 0, 0.3)'
		, 'box-shadow: 0 1px 0 rgba(255, 255, 255, 0.4) inset, 0 5px 3px -5px rgba(0, 0, 0, 0.5), 0 -13px 5px -10px rgba(255, 255, 255, 0.4) inset'
		, 'line-height: 40px'
		, 'text-align: center'
		, 'font-weight: bold'
	].join(';');
	var stylesLegendModConsole2 = [
		'background: linear-gradient(grey, black)'
		, 'border: 1px solid #3E0E02'
		, 'color: #FFFFFF'
		, 'display: block'
		, 'text-shadow: 0 1px 0 rgba(0, 0, 0, 0.3)'
		, 'box-shadow: 0 1px 0 rgba(255, 255, 255, 0.4) inset, 0 5px 3px -5px rgba(0, 0, 0, 0.5), 0 -13px 5px -10px rgba(255, 255, 255, 0.4) inset'
		//    , 'line-height: 40px'
		, 'text-align: center'
		//    , 'font-weight: bold'
	].join(';');

	if(window.top != window.self || (window.iAgar && window.iAgar.enabled)) { if(window.iAgar && Array.isArray(iAgar?.versions)) iAgar!.versions.push('script-local'); return; }
	if(!window.iAgar) window.iAgar = { enabled: true, versions: ['script-local'] };

	/* fn runs when one of the elements of selector (those there now, as jQuery .on bound them)
	 * goes from hidden to shown ('show') or shown to hidden ('hide'): its style/class changes are
	 * watched, so nothing of jQuery is replaced (#133 K10) */
	var _tinyVisObservers: MutationObserver[] = [];
	function _tinyOnVisibility(selector: string, which: 'show' | 'hide', fn: () => void): void {
		var els = document.querySelectorAll(selector);
		for (var i = 0; i < els.length; i++) {
			(function(el: HTMLElement) {
				var shown = function(): boolean { return el.style.display !== 'none' && !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length); };
				var was = shown();
				var obs = new MutationObserver(function() {
					var now = shown();
					if (now === was) return;
					was = now;
					if (now === (which === 'show')) { try { fn(); } catch (e) { console.warn('[LMTiny] visibility handler failed', e); } }
				});
				obs.observe(el, { attributes: true, attributeFilter: ['style', 'class'] });
				_tinyVisObservers.push(obs);
			})(els[i] as HTMLElement);
		}
	}
	var _tinyBeforeUnload = function(ev: BeforeUnloadEvent): string | undefined {
		if (!overlaysOpened) {
			ev.preventDefault();
			ev.returnValue = 'Quit game?';
			return 'Quit game?';
		}
		return undefined;
	};
	function _tinyLsGet(key: string): string | null {
		try { return localStorage.getItem(key); } catch (_e) { return null; }
	}
	function _tinyLsSet(key: string, val: string): boolean {
		try { localStorage.setItem(key, val); return true; } catch (_e) { return false; }
	}
	function _tinyLsRemove(key: string): boolean {
		try { localStorage.removeItem(key); return true; } catch (_e) { return false; }
	}
	function _tinyParseProfile(raw: string | null): Record<string, string | boolean | undefined> | null {
		if (!raw) return null;
		try {
			var parsed = JSON.parse(raw) as unknown;
			if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
			return parsed as Record<string, string | boolean | undefined>;
		} catch (_e) {
			return null;
		}
	}
	/* the R / T macros still running (setIntervalX): stopped with the held keys (#133 D1) */
	var _tinyMacroTimers = new Set<number>();
	/* the action each held key started (keyCode -> action id): its keyup ends that one, also after a rebind */
	var _tinyHeldAct: Record<number, string> = {};
	function _tinyReleaseHeldKeys(): void {
		keysHold = {};
		_tinyHeldAct = {};
		if (ejectorLoop) {
			clearInterval(ejectorLoop);
			ejectorLoop = null;
		}
		_tinyMacroTimers.forEach(function(id) { window.clearInterval(id); });
		_tinyMacroTimers.clear();
	}
	/* #272: LM Tiny's keys: one map for its actions and the two game keys its macros press. Each action has a default
	 * and the player's own key (saved in tinyKeys); a key belongs to one action (given to another, the action that had
	 * it loses it); while a key is being chosen Backspace or Delete unbinds and Esc keeps the old one. */
	interface TinyKeyAct { id: string; def: string; label: string; out?: boolean }
	var TINY_ACTS: TinyKeyAct[] = [
		{ id: 'list', def: '`', label: 'Toggle selectable leaderboard list' },
		{ id: 'eject', def: 'E', label: 'Shoot mass cont.' },
		{ id: 'feed7', def: 'R', label: 'Shoot mass 7 times' },
		{ id: 'split4', def: 'T', label: 'Split into 16 pieces' },
		{ id: 'stop', def: 'S', label: 'Stop movement' },
		{ id: 'skins', def: 'V', label: 'Skin panel' },
		{ id: 'shop', def: 'B', label: 'Shop panel' },
		{ id: 'xp', def: 'N', label: 'XP Boost panel' },
		{ id: 'mass', def: 'M', label: 'Mass Boost panel' },
		{ id: 'coins', def: ',', label: 'Free coins panel' },
		{ id: 'up', def: 'UP', label: 'Move up' }, { id: 'left', def: 'LEFT', label: 'Move left' },
		{ id: 'down', def: 'DOWN', label: 'Move down' }, { id: 'right', def: 'RIGHT', label: 'Move right' },
		{ id: 'up2', def: 'I', label: 'Move up (2)' }, { id: 'left2', def: 'J', label: 'Move left (2)' },
		{ id: 'down2', def: 'K', label: 'Move down (2)' }, { id: 'right2', def: 'L', label: 'Move right (2)' },
		{ id: 'feedOut', def: 'W', label: "Game's feed key", out: true },
		{ id: 'splitOut', def: 'SPACE', label: "Game's split key", out: true }
	];
	for (var _tinyN = 1; _tinyN <= 10; _tinyN++) TINY_ACTS.push({ id: 'copy' + _tinyN, def: String(_tinyN % 10), label: 'Copy leaderboard name #' + _tinyN });
	var TINY_NAMES: Record<number, string> = { 32: 'SPACE', 13: 'ENTER', 27: 'ESC', 8: 'BACKSPACE', 46: 'DEL', 9: 'TAB', 37: 'LEFT', 38: 'UP', 39: 'RIGHT', 40: 'DOWN',
		188: ',', 190: '.', 191: '/', 192: '`', 219: '[', 220: '\\', 221: ']', 186: ';', 222: "'" };
	/* a key press's name (CTRL+ / ALT+ / SHIFT+ and the key), '' for a bare modifier */
	function _tinyKeyName(e: TinyKeyEv): string {
		var kc = e.which || e.keyCode, k = kc >= 65 && kc <= 90 || kc >= 48 && kc <= 57 ? String.fromCharCode(kc) : (TINY_NAMES[kc] || '');
		if (!k) return '';
		return (e.ctrlKey ? 'CTRL+' : '') + (e.altKey ? 'ALT+' : '') + (e.shiftKey ? 'SHIFT+' : '') + k;
	}
	var tinyKeys: Record<string, string> = {};
	function _tinyKeysLoad(): void {
		var saved: Record<string, unknown> = {};
		try { var v = JSON.parse(_tinyLsGet('tinyKeys') || '{}') as unknown; if (v && typeof v === 'object' && !Array.isArray(v)) saved = v as Record<string, unknown>; } catch (_e) { }
		var next: Record<string, string> = {}, used: Record<string, string> = {};
		TINY_ACTS.forEach(function(a) {
			var k = Object.prototype.hasOwnProperty.call(saved, a.id) && typeof saved[a.id] === 'string' ? String(saved[a.id]) : a.def;
			/* a key saved twice stays with the first action (the list order), the later one is unbound */
			if (k && !a.out) { if (used[k]) k = ''; else used[k] = a.id; }
			next[a.id] = k;
		});
		tinyKeys = next;
	}
	/* the action a key name runs ('' none) */
	function _tinyKeyAction(name: string): string {
		if (!name) return '';
		for (var i = 0; i < TINY_ACTS.length; i++) if (!TINY_ACTS[i]!.out && tinyKeys[TINY_ACTS[i]!.id] === name) return TINY_ACTS[i]!.id;
		return '';
	}
	/* gives the key to the action ('' unbinds); returns the action that lost it ('' none) */
	function _tinyKeySet(id: string, key: string): string {
		var lost = '', act = TINY_ACTS.filter(function(a) { return a.id === id; })[0];
		if (!act) return '';
		if (key && !act.out) TINY_ACTS.forEach(function(a) { if (!a.out && a.id !== id && tinyKeys[a.id] === key) { tinyKeys[a.id] = ''; lost = a.id; } });
		tinyKeys[id] = key;
		_tinyLsSet('tinyKeys', JSON.stringify(tinyKeys));
		return lost;
	}
	/* a game key the macros press, as its keyCode (0: unbound or no code here) */
	function _tinyOutCode(id: string): number {
		var k = tinyKeys[id] || '';
		if (/^[A-Z0-9]$/.test(k)) return k.charCodeAt(0);
		for (var c in TINY_NAMES) if (TINY_NAMES[c] === k) return +c;
		return 0;
	}
	function _tinyPressGameKey(id: string): void {
		var code = _tinyOutCode(id);
		if (!code) return;
		if (window.onkeydown) (window.onkeydown as unknown as (ev: { keyCode: number }) => void)({ keyCode: code });
		if (window.onkeyup) (window.onkeyup as unknown as (ev: { keyCode: number }) => void)({ keyCode: code });
	}
	_tinyKeysLoad();
	/* the action whose key is being chosen ('' none) */
	var _tinyCapture = '';
	function _tinyRenderKeys(): void {
		var box = document.getElementById('tinyKeys');
		if (!box) return;
		box.textContent = '';
		var host = box;
		TINY_ACTS.forEach(function(a) {
			var row = document.createElement('span'), b = document.createElement('b');
			b.setAttribute('data-tiny-act', a.id);
			b.style.cssText = 'background-color:#333;color:#EEE;padding:1px 5px;border-radius:3px;min-width:20px;display:inline-block;margin:1px 4px 1px 0;text-align:center;cursor:pointer;';
			b.textContent = _tinyCapture === a.id ? 'press a key…' : (tinyKeys[a.id] || '—');
			row.style.cssText = 'display:inline-block;min-width:150px;';
			row.appendChild(b);
			row.appendChild(document.createTextNode(a.label));
			host.appendChild(row);
		});
	}
	/* a key pressed while choosing: Esc keeps the old key, Backspace / Delete unbinds, another key is given */
	function _tinyCaptureKey(e: TinyKeyEv): void {
		var name = _tinyKeyName(e);
		if (!name) return;
		e.preventDefault();
		var id = _tinyCapture;
		_tinyCapture = '';
		if (name !== 'ESC') _tinyKeySet(id, name === 'BACKSPACE' || name === 'DEL' ? '' : name);
		_tinyRenderKeys();
	}
	function _tinyGetCanvas(): HTMLElement | null {
		return document.getElementById('canvas');
	}
	function _tinyGetOpenFlChild(): HTMLElement | null {
		var openfl = document.getElementById('openfl-content');
		return openfl && openfl.children && openfl.children.length ? openfl.children[0] as HTMLElement : null;
	}

	var lastEdit = 1465120103810;
	var profileOptions: Record<string, string | boolean | undefined> = {};
	var topPlayers: string[] = [], allPlayers: string[] = [], keysHold: Record<number, boolean> = {};
	var partyCode = location.href.indexOf('#') != -1 ? location.href : '';
	var loopCount = 0, overlaysOpened = true, gameLoaded = false, coinFirstClick = false;
	var ejectorLoop: ReturnType<typeof setInterval> | null = null;
	var _tinyLogicTimer: ReturnType<typeof setInterval> | null = null;
	var _tinyIsHydrating = false;

	$(document).ready(function() {
		_tinyOnVisibility('#blocker', 'hide', function() {
			if(gameLoaded) setTimeout(onRoomLoad, 800);
			else setTimeout(onGameLoad, 1800);
			gameLoaded = true;
		});
		setTimeout(function() {
			if(!gameLoaded) $('#region').val('EU-London').change();
		}, 30000);
		editOverlays();
		hookOverlays();
		hookKeys();
		window.addEventListener('blur', _tinyReleaseHeldKeys);
		document.addEventListener('visibilitychange', function() {
			if (document.hidden) _tinyReleaseHeldKeys();
		});
		window.addEventListener('pagehide', function(ev: PageTransitionEvent) {
			_tinyReleaseHeldKeys();
			if (!ev.persisted) {
				if (_tinyLogicTimer) { clearInterval(_tinyLogicTimer); _tinyLogicTimer = null; }
				window.removeEventListener('beforeunload', _tinyBeforeUnload);
				_tinyVisObservers.forEach(function(o) { o.disconnect(); });
				_tinyVisObservers = [];
			}
		});
		$('#yt-subscribe').remove();

		var url = window.location.href;
		var botsenabled = getParameterByName("bots", url);
		if (botsenabled=="YES"){
			setTimeout(function() {
				if ($("#optnSpawn").is(':checked')==false){
					$("#optnSpawn").click();
				}
				if ($("#optnMove").is(':checked')==false){
					$("#optnMove").click();
				}
				$(".btn.btn-play-guest.btn-success").click();
			}, 4000);
		}
	});

	function editOverlays(): void {
		$('#leftPanel, #mainPanel, #rightPanel').css({ 'cursor': 'unset' });
		$('#mainPanel').parent().after('<div style="position: absolute; display: inline-block; margin: 2px 0px 0px 2px;"><div id="as0" style="display: none; margin-bottom: 4px;"></div><div id="as1" style="display: none;"></div><div id="as2"></div><div id="as3" style="position: absolute; left: -546px; top: -94px;"></div></div>');
		$('button[data-itr="page_play"]').css({ 'width': '230px' }).attr('onclick', 'if(!window.holdOffSpawn) MC.setNick(document.getElementById(\'nick\').value); return false;');
		$('button[data-itr="page_play_as_guest"]').css({ 'width': '112px' });
		$('button[data-itr="page_login_and_play"]').css({ 'width': '112px' }).after('<button id="joinNewRoom" title="Join new room" style="width: 40px; display: block; float: right;" class="btn btn-success btn-refresh"><i class="glyphicon glyphicon-refresh"></i></button>');

		$('#nick').before('<div id="profiles" style="margin-bottom: 6px;"><span>Profiles: </span></div>');
		for(var i = 0; i <= 10; i++) { $('#profiles').append('<button data-title="Loading profile..." class="btn" style="margin-left: 1.3px; padding: 0px 5px; border: none;">' + (i ? i : 'Default') + '</button>'); }

		$('#settings').before('<hr style="margin-top: 10px; margin-bottom: 10px;">');
		$('#options').css({ 'margin-top': '16px' })
			.append('<div>Action on room join:<select id="optnOnJoin" style="margin: 0px 6px"><option value="">Do nothing</option><option value="spawn">Spawn</option><option value="spec">Join spectator</option></select></div>')
			.append('<div><label><input id="optnSpawn" type="checkbox">Auto respawn</label></div>')
			.append('<div><label><input id="optnCoin" type="checkbox">Click coin every</label><input id="optnCoin_Interval" type="number" min="1" value="16" disabled="disabled" style="margin: 0px 6px; width: 50px;"><span>min</span></div>')
			.append('<div><label><input id="optnMove" type="checkbox">Randomized movement every</label><input id="optnMove_Interval" type="number" min="1" value="5" disabled="disabled" style="margin: 0px 6px; width: 50px;"><span>sec</span></div>');

		var addedOptions = $('#options div');
		for(var j = 0; j < addedOptions.length; j++) {
			addedOptions.eq(j).css({ 'width': '282px', 'margin': '2px 0px' });
			if(j === 0) addedOptions.eq(j).css({ 'border-top': '1px dashed', 'margin-top': '10px', 'padding-top': '10px' });
		}

		$('#instructions')
			.html('<div style="text-align: center;"><strong>Instructions</strong>Move your mouse to control your cell<br>Press <b>Space</b> to split<br>Press <b>W</b> to eject some mass</div><hr style="margin: 10px 0px;">')
			.append('<div><strong>Ingame Shortcuts / Macros</strong><small>Click a key to change it</small><div id="tinyKeys"></div></div>')
			.after('<div style="font-size: 75%; float: right; margin-bottom: 6px !important;">Part of the Legend Mod Project. <a href="#" class="modInfo-toggler">More Info</a></div>');
		$('#instructions div').css({ 'color': '#555', 'padding': '0px 10px', 'font-size': '12px', 'margin': '12px 0px' });
		$('#instructions strong').css({ 'color': '#333', 'display': 'block', 'margin-bottom': '6px', 'text-align': 'center', 'font-size': '16px' });
		$('#instructions b').css({ 'background-color': '#333', 'color': '#EEE', 'padding': '1px 5px', 'border-radius': '3px', 'min-width': '20px', 'display': 'inline-block', 'margin': '1px 0px', 'text-align': 'center' });
		$('#instructions span').css({ 'display': 'inline-block', 'min-width': '150px' });
		_tinyRenderKeys();
		$(document).on('click', '[data-tiny-act]', function(this: HTMLElement, ev: TinyClickEv) {
			ev.preventDefault();
			var id = this.getAttribute('data-tiny-act') || '';
			_tinyCapture = _tinyCapture === id ? '' : id;
			_tinyRenderKeys();
		});

		$('footer.tosBox.left').removeClass('left').addClass('gamemodes').css({ 'position': 'absolute', 'bottom': '32px', 'right': '0px', 'font-size': '12px', 'background-color': '#3071A9', 'border-radius': '15px 0px 0px 15px', 'padding-left': '18px' });
		$('footer.tosBox.right').removeClass('right').addClass('tos').css({ 'position': 'absolute', 'bottom': '2px', 'right': '0px', 'font-size': '12px', 'background-color': '#3071A9', 'border-radius': '15px 0px 0px 15px', 'padding-left': '18px' })
			.after('<footer class="tosBox homepage" style="position: absolute; bottom: 0px; right: 280px; background-color: #398439; border-radius: 5px 5px 0px 0px;"><a href="https://legendmod.joomla.com/en/" target="_blank">Homepage</a></footer>');
		$('footer a').css({ 'color': '#FFF' });

		$('footer').eq(0).before('<div id="toolTip" style="position: absolute; display: none; transform: translate(-50%, -100%); background-color: #222; color: #EEE; text-align: center; padding: 2px 6px; border-radius: 3px;"></div><div id="modInfo"><div id="modInfo-header"><button class="modInfo-toggler">&#x2716;</button><h2>Script Info</h2><span title="' + Date() + '">Last update: ' + timeSince(lastEdit) + ' ago</span></div><div id="modInfo-content"></div><div id="modInfo-footer"></div></div>');
		$('#modInfo').css({ 'display': 'none', 'width': '820px', 'height': '500px', 'padding': '0px 20px', 'position': 'absolute', 'top': '50%', 'left': '50%', 'transform': 'translate(-50%, -50%)', 'background-color': '#123', 'color': '#AAA', 'border': '1px solid #000000', 'border-radius': '12px', 'box-shadow': '0px 0px 100px #012 inset' });
		$('#modInfo-header').css({ 'font-family': 'Consolas', 'color': '#EEE', 'padding': '20px 0px', 'text-align': 'center', 'border-bottom': '2px solid #28B', 'position': 'relative' });
		$('#modInfo-header button').css({ 'float': 'right', 'color': '#AAA', 'border': 'none', 'background-color': 'rgba(0, 0, 0, 0.3)', 'position': 'absolute', 'top': '10', 'right': '0' });
		$('#modInfo-header h2').css({ 'margin': '0px' });
		$('#modInfo-header span').css({ 'font-size': '80%', 'color': '#999' });
		$('#modInfo-content').css({ 'font-family': 'Tahoma, sans-serif', 'width': '780px', 'height': '338px', 'overflow': 'auto', 'margin': '20px 0px' });
		$('#modInfo-footer').css({ 'font-size': '80%' });
		$('#modInfo-content').html('<div id="modInfo-content-features"><span style="color: #EEE;">Features</span><ul><li>Auto respawn<li>Auto click hourly coin - clicks at set interval<li>Auto-save settings<li>Profiles - you can save 10 different profiles each with their own settings<li>Reload server button<li>Various macros/shortcuts<li>Join room action - choose between do nothing, spawn, or join spectator<li>List and copy player names<li>Arrow movement keys (IJKL keys also work)<li>Randomize movement - move randomly at set interval<li>Confirm dialog on logout and closing/reloading tab<li>Hide ads and promos<li>...more will be added on updates</ul></div>\
<div id="modInfo-content-changelogs"><span style="color: #EEE;">Changelog</span> <a href="#" class="modInfoChangelog-toggler" style="font-size: 11px;">Show</a><div style="display: none; width: 90%; background: rgba(0,0,0,0.3); font-size: 11px; padding: 10px"><ul style="padding-left: 20px;">\
<li>2016-06-26 - Added new feature: Arrow movement keys (IJKL keys also work)</li><li>2016-07-10<ul><li>Added new feature: Copy leaderboard player names (use key 1-0)<li>Added shortcut to display selectable leaderboard list (key ~)</ul></li><li>2016-06-22 - Profile buttons now diplay region, game mode and name when you hover over them</li><li>2016-06-04<ul><li>Fixed pressing "login to play" button making overlay close if you have autospawn enabled<li>You will also click coin when you start the game if you have the autoclick coin enabled<li>Added delay before applying profile settings just to be safe</ul></li>\
<li>2016-06-03 - Rewrote most of the codes</li><li>2016-05-27<ul><li>Changed source code location</li><li>Added auto-click hourly coin feature</li><li>Auto movement and autoclick coin interval now can be set</li></ul></li><li>2016-05-24 - Fixed broken stop moving and random moving function. The \'go to map center\' function is still broken though.</li><li>2016-05-23<ul><li>Opening free coins panel will automatically clicks the get coins button<li>Replaced promo banner with google ads banner</ul></li><li>2016-04-20 - Added profiles - you can save 10 different profiles each with their own settings</li><li>2016-04-06 - Changed leaderboard text to show what mode it currently is</li><li>2016-03-23<ul><li>Added confirm box on clicking log out button<li>Refresh server button now also works in party mode</li></li></ul></li><li>2016-03-01<ul><li>Made all panels opened with the ingame shortcut to be semi-transparent</li><li>Added new feature - Press , to open free coin panel</li><li>Added new feature - Spectator Mode - You will be put into spectatormode when you join a server</li></ul></li>\
<li>2015-02-19<ul><li>Added new feature - Press V to open skin panel</li><li>Added new feature - Press B to open shop panel</li><li>Added new feature - Press M to open mass boost panel</li><li>Added new feature - Press N to open xp panel</li><li>Removed checkboxes for ingame shortcut features - they are now not toggle-able</li><li>Reworked instruction UI</li></ul></li><li>2015-12-29<ul><li>Added new feature - Press R to eject mass 7 times</li><li>Added new fature - Press T to split 4 times</li></ul></li><li>2015-12-26<ul><li>Moved connecting panel to top right corner of the screen</li><li>Added region and gamemode info on connecting panel</li></ul></li><li>2015-12-24 - Added new feature - Acid mode</li><li>2015-12-23 - Resized stats panel to exclude ads height</li>\
<li>2015-12-22<ul><li>Added new feature - Press S key to stop movement</li><li>Added new feature - Press C to go to the center of the map</li><li>Added new feature - Randomize movement - change direction every 5 seconds</li></ul></li><li>2015-12-18 - Added changelog into the info panel</li><li>2015-12-16 - Added info panel</li><li>2015-12-13 - Fixed gamemode not always changing to the saved value</li><li>2015-12-11 - Fixed not being able to spectate</li><li>2015-12-09 - Script is now hosted on pastebin to make updating easy</li><li>2015-12-08<ul><li>Fixed overlay not displayed on center y-axis</li><li>Updated link for update script url</li><li>Added donate button in the footer</li></ul></li>\
<li>2015-12-06<ul><li>Added promo hiding</li><li>Stylized footer and moved it to the right</li></ul></li><li>2015-12-05<ul><li>Rewrote code to use jQuery</li><li>Fixed auto spawn not working for guest players</li><li>Added ads hiding feature</li><li>Added instruction for "hold E to W"</li><li>Added link to this page</li><li>Stylized instructions a little bit</li></ul></li><li>2015-12-02 - Added refresh server button</li><li>2015-12-01<ul><li>Fixed button style on chrome</li><li>Added "hold E to W" function</li><li>Removed debugging alert message</li></ul></li><li>2015-11-30 - Fixed auto spawn checkbox not working</li><li>2015-11-29 - Initial release</li></ul></div></div>');
		$('#modInfo-footer').html('<a href="https://legendmod.joomla.com/en/" target="_blank">Homepage</a> - <a href="https://github.com/jimboy3100/jimboy3100.github.io/blob/master/LMexpress/addons/LMTiny.user.js/" target="_blank">Source Code</a> - <a href="#" onclick="$(\'#donate-mod input[name=submit]\').click(); return false;">Donate</a>');
		$('#overlays').after('<div id="playerListBox" style="display: none; z-index: 201; position: absolute; top: 10px; left: 10px; opacity: 0.9; background-color: #000; padding: 8px; border-radius: 6px;"><a href="#" style="position: absolute; top: 0px; right: 0px;">&times;</a><a href="#">Leaderboard</a><a href="#">All Players</a><textarea rows="10" cols="50" readonly="readonly" wrap="off" style="display: block; border: none; padding: 8px 0px 8px 8px;"></textarea></div>');

		$('#playerListBox a').css({ 'text-decoration': 'none', 'color': '#FFF', 'display': 'inline-block', 'padding': '2px 12px', 'border-radius': '4px 4px 0px 0px' });
		$('#playerListBox a').eq(0).css({ 'position': 'absolute', 'top': '-2px', 'right': '6px', 'font-size': '20px', 'padding': '0' });
		$('#playerListBox a').eq(1).css({ 'background-color': '#FFF', 'color': '#000' });

		$('#advertisement, #agario-web-incentive, .agario-promo, .diep-cross, .us-elections').hide().css({ 'visibility': 'hidden' });
		$('#region').val('').css({ 'display': 'block' });
		$('#adsBottom').remove();
		setTimeout(function() { $('#___ytsubscribe_0').css({ 'width': '112px' }); }, 12000);
	}

	function hookOverlays(): void {
		$('#freeCoins').on('click', function() { getCoin(); });
		$('button[data-itr="page_play"]').on('click', function() { overlaysOpened = false; });
		$('button[data-itr="page_play_as_guest"]').on('click', function() { overlaysOpened = false; });
		$('button[data-itr="page_spectate"]').on('click', function() { overlaysOpened = true; });
		$('span[data-itr="page_menu_login_facebook"]').parent().on('click', function() { localStorage.setItem('loginType', 'facebook'); });
		$('span[data-itr="page_menu_login_google"]').parent().on('click', function() { localStorage.setItem('loginType', 'google'); });
		$('button[data-itr="page_logout"]').removeAttr('onclick').on('click', function() {
			var lg = confirm('Logout?');
			if(lg) {
				var w = window as unknown as { logout?: () => void };
				if (typeof w.logout === 'function') w.logout();
				localStorage.removeItem('loginType');
			}
		});
		$('#joinNewRoom').on('click', function() {
			var q = $('#gamemode').val() as string;
			if(q == ':party') $('button[data-itr="page_create_party"]').click();
			else {
				$('#gamemode').val(':party').change();
				$('#gamemode').val(q).change();
			}
		});
		$('#playerListBox a').on('click', function(this: HTMLElement) {
			var curLink = $(this).index();
			if(curLink) {
				$('#playerListBox a').css({ 'background-color': 'transparent', 'color': '#FFF' });
				$(this).css({ 'background-color': '#FFF', 'color': '#000' });
				populatePlayerList(curLink);
			}
			else {
				if($(this).parent().is(':hidden')) $('#playerListBox a').eq(1).click();
				$(this).parent().fadeToggle(200);
			}
			return false;
		});
		$('#profiles button').on('mouseover', function(this: HTMLElement, e: TinyMouseEv) { $('#toolTip').html($(this).attr('data-title') || '').css({ 'display': 'block', 'top': e.clientY - 20, 'left': e.clientX }); });
		$('#profiles button').on('mouseout', function() { $('#toolTip').css({ 'display': 'none' }); });
		$('.modInfo-toggler').on('click', function(e: TinyClickEv) { $('#modInfo').fadeToggle(); e.preventDefault(); });
		$('.modInfoChangelog-toggler').on('click', function(this: HTMLElement, e: TinyClickEv) { $(this).next().slideToggle(); e.preventDefault(); });
		/* the elements' own style/class changes tell when they were shown or hidden (after any
		 * animation), instead of a wrapper on every jQuery .show()/.hide() of the page (#133 K10) */
		_tinyOnVisibility('#openfl-content', 'hide', function() {
			setTimeout(function() {
				$('#openfl-content').css({ 'opacity': '1' });
				$('#openfl-overlay').css({ 'pointer-events': '' });
			}, 10);
		});
		_tinyOnVisibility('#advertisement, #agario-web-incentive, .agario-promo, .diep-cross, .us-elections, .agario-promo-container, #mcbanners-container', 'show', function() {
			setTimeout(function() { $('#advertisement, #agario-web-incentive, .agario-promo, .diep-cross, .us-elections, .agario-promo-container, #mcbanners-container').hide(); }, 50);
		});
		$('#rightPanel').css({ 'left': '300px' });
		$('#helloContainer').css({ 'top': '70px' });

		var overlaysEl = document.getElementById('overlays');
		if (overlaysEl) {
			var aDisplay = '';
			var observer2 = new MutationObserver(function(changes) {
				changes.forEach(function(change) {
					var disp = (change.target as HTMLElement).style.display;
					if(disp != aDisplay) {
						adData.afkLoop = 0;
						if(disp != 'none') {
							overlaysOpened = true;
							_tinyReleaseHeldKeys();
							window.removeEventListener('beforeunload', _tinyBeforeUnload);
							if(window.iAgar && iAgar?.debug) console.log('DEBUG: overlays opened');
							loadTrDiv();
						}
						else {
							overlaysOpened = false;
							window.addEventListener('beforeunload', _tinyBeforeUnload);
							if(window.iAgar && iAgar?.debug) console.log('DEBUG: overlays closed');
							if(window.googletag) googletag!.pubads().clear();
							var as1 = document.getElementById('as1');
							if(as1) as1.innerHTML = '';
						}
					}
					aDisplay = disp;
				});
			});
			observer2.observe(overlaysEl, { attributes: true, attributeFilter: ['style'] });
		}

		var helloEl = document.getElementById('helloContainer');
		if (helloEl) {
			var observer = new MutationObserver(function(changes) {
				changes.forEach(function(change) {
					var target = change.target as HTMLElement;
					var topInt = parseInt(target.style.top, 10);
					if(!topInt) target.style.top = '70px';
				});
			});
			observer.observe(helloEl, { attributes: true, attributeFilter: ['style'] });
		}
	}

	function respawnPlayer(): void { if (typeof MC !== 'undefined' && MC && typeof MC.setNick === 'function') MC.setNick($('#nick').val()); }
	function onGameLoad(): void {
		if(_tinyLsGet('loginType') && $('#helloContainer').attr('data-logged-in') == '0') {
			if(_tinyLsGet('loginType') == 'facebook') { $('span[data-itr="page_menu_login_facebook"]').parent().click(); $('span[data-itr="page_menu_login_facebook"]').parent().click(); }
			else { $('span[data-itr="page_menu_login_google"]').parent().click(); $('span[data-itr="page_menu_login_google"]').parent().click(); }
		}
		handleOptions();
		if (!_tinyLogicTimer) _tinyLogicTimer = setInterval(logicLoop, 1000);
		if(_tinyLsGet('activeProfile') === null) _tinyLsSet('activeProfile', '0');
		var idx = parseInt(_tinyLsGet('activeProfile') || '0', 10);
		if (!Number.isFinite(idx) || idx < 0 || idx > 10) idx = 0;
		$('#profiles button').eq(idx).click();
		$('#helloContainer').css({ 'top': '70px' });
		updateProfileTitle();
	}
	function onRoomLoad(): void {
		/* a new room (server switch): nothing held or queued from the old one goes on (#133 D1) */
		_tinyReleaseHeldKeys();
		if(!window.MC || !window.MC._server || window.MC._server.status.indexOf('CONNECTED') == -1) return;
		if(profileOptions['optnOnJoin'] == 'spawn') $('button[data-itr="page_play"]').click();
		else if(profileOptions['optnOnJoin'] == 'spec') $('button[data-itr="page_spectate"]').click();
		topPlayers = [];
		allPlayers = [];
	}

	function updateProfileTitle(p?: string | number | null): void {
		var n: number, m: number;
		if(p === undefined || p === null) { n = 0; m = 10; }
		else {
			var parsed = parseInt(String(p), 10);
			if (!Number.isFinite(parsed) || parsed < 0 || parsed > 10) return;
			n = parsed; m = parsed;
		}
		for(var i = n; i <= m; i++) {
			var temp = _tinyParseProfile(_tinyLsGet('rprofile' + i));
			if(temp === null) $('#profiles button').eq(i).attr('data-title', 'Empty profile');
			else {
				var x = '', y = '', z = typeof temp['nick'] === 'string' ? temp['nick'].replace(/[<>&"']/g, '') : '';
				$('#region option').each(function(this: HTMLElement) { if($(this).val() == temp!['region']) x = $(this).text().split(' (')[0]; });
				$('#gamemode option').each(function(this: HTMLElement, e: number) { if($(this).val() == temp!['gamemode']) y = '<span style="font-weight: bold; color: ' + (e === 0 ? '#3F3' : e == 1 ? '#3AF' : e == 2 ? '#F33' : '#A3F') + ';">' + $(this).text() + '</span>'; });
				$('#profiles button').eq(i).attr('data-title', x + ' - ' + y + '<br>' + z);
			}
		}
	}

	function logicLoop(): void {
		loopCount++; adData.afkLoop++;
		$('button[data-itr="page_spectate"]').removeAttr('disabled');
		var ovEl = document.getElementById('overlays');
		if(adData.afkLoop % 10 == 9 && ovEl && ovEl.style.display != 'none') { if(window.googletag) googletag!.pubads().clear(); loadTrDiv(); }
		var coinInt = parseInt(String($('#optnCoin_Interval').val()), 10);
		if(profileOptions['optnCoin'] && Number.isFinite(coinInt) && coinInt > 0 && loopCount % (coinInt * 60) === 0) showPanel(5);
		var moveInt = parseInt(String($('#optnMove_Interval').val()), 10);
		if(profileOptions['optnMove'] && Number.isFinite(moveInt) && moveInt > 0 && loopCount % moveInt === 0) simulateMove(Math.random() * innerWidth, Math.random() * innerHeight, _tinyGetCanvas());
		if(!coinFirstClick) {
			if(profileOptions['optnCoin'] && $('#coins-blocker').css('display') == 'none') {
				coinFirstClick = true;
				setTimeout(function() { showPanel(5); }, 1600);
				setTimeout(function() { if($('#openfl-content').is(':visible')) { $('#openfl-content, #openfl-overlay').hide(); } }, 5600);
			}
		}
	}

	function hookKeys(): void {
		/* Standalone Tiny's keys are its own map (tinyKeys, click a key in the instructions to change it). When full
		 * Legend Mod is active, its Hotkeys window owns the keyboard exclusively: no Tiny key acts beside it (#272) */
		var legendOwnsKeys = function() {
			return !!(window._lmInputHandlersBound && window.hotkeysSetup) || !!(document.documentElement && document.documentElement.hasAttribute('data-lm-hotkeys'));
		};
		$(document).on('keyup', function(e: TinyKeyEv) {
			if (legendOwnsKeys()) { _tinyReleaseHeldKeys(); return; }
			var key = e.which || e.keyCode;
			keysHold[key] = false;
			/* the action this key's press started ends (also after a rebind meanwhile) */
			var act = _tinyHeldAct[key];
			delete _tinyHeldAct[key];
			if (act === 'eject') {
				if (ejectorLoop) clearInterval(ejectorLoop);
				ejectorLoop = null;
			}
			else if (act && _tinyMoveActs[act]) handleMovementKeys();
		});

		$(document).on('keydown', function(e: TinyKeyEv) {
			if (_tinyCapture) { _tinyCaptureKey(e); return; }
			if (legendOwnsKeys()) { _tinyReleaseHeldKeys(); return; }
			var key = e.which || e.keyCode;
			var ae = document.activeElement as HTMLElement | null;
			var inEditable = !!(ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT' || ae.isContentEditable));
			if (inEditable) return;
			var spKeys = e.ctrlKey || e.altKey || e.shiftKey;
			/* agar.io's own Esc opens its menu: the held macros end (the game's key, not one of Tiny's) */
			if (key == 27 && !spKeys && $('#overlays').is(':hidden')) {
				overlaysOpened = true;
				_tinyReleaseHeldKeys();
			}
			var act = _tinyKeyAction(_tinyKeyName(e));
			if (!act || keysHold[key]) return;
			keysHold[key] = true;
			_tinyHeldAct[key] = act;
			/* the leaderboard list and the name copies work with the menu shown too, the macros only while playing */
			if (act === 'list') { $('#playerListBox a').eq(0).click(); return; }
			if (/^copy\d+$/.test(act)) {
				var playerPos = parseInt(act.slice(4), 10) - 1;
				if(topPlayers[playerPos] !== undefined) {
					var newName = topPlayers[playerPos];
					var cnfrm = confirm('Copy "' + newName + '" to current profile?');
					if(cnfrm) $('#nick').val(newName).change();
				}
				return;
			}
			if (!$('#overlays').is(':hidden')) return;
			if (act === 'eject') {
				if(!ejectorLoop) ejectorLoop = setInterval(function() { _tinyPressGameKey('feedOut'); }, 10);
			}
			else if (act === 'feed7') setIntervalX(function() { _tinyPressGameKey('feedOut'); }, 120, 7);
			else if (act === 'split4') setIntervalX(function() { _tinyPressGameKey('splitOut'); }, 60, 4);
			else if (act === 'stop') {
				var cEl = _tinyGetCanvas();
				if (cEl) cEl.dispatchEvent(new MouseEvent('mousemove', { 'clientX': window.innerWidth / 2, 'clientY': window.innerHeight / 2 }));
			}
			else if (act === 'skins') showPanel(2);
			else if (act === 'shop') showPanel(1);
			else if (act === 'xp') showPanel(3);
			else if (act === 'mass') showPanel(4);
			else if (act === 'coins') showPanel(5);
			else if (_tinyMoveActs[act]) handleMovementKeys();
		});
	}

	/* the movement actions (two keys each by default: the arrows and IJKL) */
	var _tinyMoveActs: Record<string, boolean> = { up: true, left: true, down: true, right: true, up2: true, left2: true, down2: true, right2: true };
	function _tinyMoveHeld(dir: string): boolean {
		for (var k in _tinyHeldAct) if (keysHold[+k] && (_tinyHeldAct[k] === dir || _tinyHeldAct[k] === dir + '2')) return true;
		return false;
	}
	function handleMovementKeys(): void {
		var left = _tinyMoveHeld('left'), up = _tinyMoveHeld('up'), right = _tinyMoveHeld('right'), down = _tinyMoveHeld('down');
		var cEl = _tinyGetCanvas();
		if (!cEl) return;
		var point = [ window.innerWidth / 2, window.innerHeight / 2 ];
		if(left) point[0] -= 1000;
		if(up) point[1] -= 1000;
		if(right) point[0] += 1000;
		if(down) point[1] += 1000;
		cEl.dispatchEvent(new MouseEvent('mousemove', { 'clientX': point[0], 'clientY': point[1] }));
	}

	function populatePlayerList(curTab: number): void {
		var playerList = '';
		if(curTab == 1) for(var i = 0; i < topPlayers.length; i++) playerList += (i + 1) + '. ' + topPlayers[i] + (i == topPlayers.length - 1 ? '' : '\n');
		else if(curTab == 2) for(var i = 0; i < allPlayers.length; i++) playerList += (i + 1) + '. ' + allPlayers[i] + (i == allPlayers.length - 1 ? '' : '\n');
		$('#playerListBox textarea').val(playerList);
	}

	function handleOptions(): void {
		var profiles = $('#profiles button');
		var checkboxes = $('#options input[type="checkbox"]');
		var textfields = $('#nick, #gamemode, #region, #quality, #optnOnJoin, #optnCoin_Interval, #optnMove_Interval');

		checkboxes.on('change', function(this: HTMLElement) {
			var optnID = $(this).attr('id') || '';
			var optnEnabled = $(this).is(':checked');
			profileOptions[optnID] = optnEnabled;
			if(optnID == 'optnCoin') {
				if(optnEnabled) $('#optnCoin_Interval').removeAttr('disabled');
				else $('#optnCoin_Interval').attr('disabled', 'disabled');
			}
			else if(optnID == 'optnMove') {
				if(optnEnabled) $('#optnMove_Interval').removeAttr('disabled');
				else $('#optnMove_Interval').attr('disabled', 'disabled');
			}
			if (!_tinyIsHydrating) {
				var curIdx = _tinyLsGet('activeProfile') || '0';
				_tinyLsSet('rprofile' + curIdx, JSON.stringify(profileOptions));
				updateProfileTitle(curIdx);
			}
		});
		textfields.on('change', function(this: HTMLElement) {
			var optnID = $(this).attr('id') || '';
			var optnValue = String($(this).val() || '');
			var minAttr = $(this).attr('min');
			var maxAttr = $(this).attr('max');
			if (optnID === 'optnCoin_Interval' || optnID === 'optnMove_Interval') {
				var minN = parseInt(minAttr || '1', 10);
				var maxN = maxAttr ? parseInt(maxAttr, 10) : 10000;
				if (!Number.isFinite(minN)) minN = 1;
				if (!Number.isFinite(maxN)) maxN = 10000;
				var trimmed = optnValue.trim();
				var numVal = /^[+-]?\d+$/.test(trimmed) ? parseInt(trimmed, 10) : NaN;
				if (!Number.isFinite(numVal)) numVal = minN;
				var clamped = Math.max(minN, Math.min(maxN, numVal));
				if (String(clamped) !== optnValue) {
					optnValue = String(clamped);
					$(this).val(optnValue);
				}
			}
			profileOptions[optnID] = optnValue;
			if (!_tinyIsHydrating) {
				var curIdx = _tinyLsGet('activeProfile') || '0';
				_tinyLsSet('rprofile' + curIdx, JSON.stringify(profileOptions));
				updateProfileTitle(curIdx);
			}
			if(optnID == 'optnCoin_Interval') loopCount = 0;
		});

		profiles.on('click', function(this: HTMLElement) {
			var parsedSlot = parseInt($(this).text(), 10);
			var curProfile = (Number.isFinite(parsedSlot) && parsedSlot >= 0 && parsedSlot <= 10) ? parsedSlot : 0;
			var storedProfile = _tinyParseProfile(_tinyLsGet('rprofile' + curProfile));
			var profileExist = !!(storedProfile && Object.keys(storedProfile).length > 0);
			var nextProfile: Record<string, string | boolean | undefined> = profileExist ? storedProfile! : {};

			profiles.css({ 'background-color': '#222', 'color': '#EEE' });
			$(this).css({ 'background-color': '#D22' });
			profileOptions = nextProfile;

			_tinyIsHydrating = true;
			var migratedLegacy = false;
			try {
				checkboxes.each(function(this: HTMLElement) {
					var optnID = $(this).attr('id') || '';
					var want = profileExist ? Boolean(nextProfile[optnID] === true) : false;
					nextProfile[optnID] = want;
					var cur = $(this).is(':checked');
					if (cur !== want) {
						$(this).prop('checked', want).trigger('change');
					}
				});
				textfields.each(function(this: HTMLElement) {
					var optnID = $(this).attr('id') || '';
					var optnValue = String($(this).val() || '');
					if (!profileExist) {
						if (optnID == 'nick') {
							var legacyObj = _tinyParseProfile(_tinyLsGet('profile' + curProfile));
							if (legacyObj && typeof legacyObj['nick'] === 'string') {
								$(this).val(legacyObj['nick']);
								migratedLegacy = true;
							} else {
								$(this).val('jimboy3100.github.io');
							}
						} else if (optnID == 'optnCoin_Interval' || optnID == 'optnMove_Interval') {
							var defMin = $(this).attr('min') || '1';
							$(this).val(defMin);
						} else {
							var firstOpt = $(this).find('option').first().val();
							if (firstOpt !== undefined) $(this).val(String(firstOpt));
						}
						nextProfile[optnID] = String($(this).val() || '');
					} else if (nextProfile[optnID] !== undefined && String(nextProfile[optnID]) !== optnValue) {
						$(this).val(String(nextProfile[optnID])).trigger('change');
					} else {
						nextProfile[optnID] = optnValue;
					}
				});
			} finally {
				_tinyIsHydrating = false;
			}

			if($('#gamemode').val() == ':party') {
				if(partyCode) {
					$('#cancel-party-btn').click();
					setTimeout(function() {
						$('#joinPartyToken').val(partyCode);
						$('#join-party-btn').click();
					}, 500);
				}
				else $('button[data-itr="page_create_party"]').click();
			}
			else if(window.location.href.indexOf('#') != -1) $('#cancel-party-btn').click();

			if (_tinyLsSet('rprofile' + curProfile, JSON.stringify(profileOptions))) {
				_tinyLsSet('activeProfile', String(curProfile));
				if (migratedLegacy) _tinyLsRemove('profile' + curProfile);
			}
			updateProfileTitle(curProfile);
		});
	}

	interface TinyAdData {
		check: number;
		count: number;
		time: number;
		time2: number;
		afkLoop: number;
		main: LmGoogleSlot[];
		alt: LmGoogleSlot[];
		all: LmGoogleSlot[];
		adsense: number;
		loaded: boolean;
		fetched: number;
		done: number;
		adBlock?: boolean;
	}

	var adData: TinyAdData = { check: 0, count: 0, time: 0, time2: 0, afkLoop: 0, main: [], alt: [], all: [], adsense: 2, loaded: false, fetched: 0, done: 0 };
	function loadTrDiv(): void {
		if(typeof googletag == 'undefined' || googletag.cmd.length === 0 || !googletag.apiReady || !document.getElementById('as0')) { if(adData.check <= 55) { if(adData.check == 55) disableAutoSpawn(); setTimeout(loadTrDiv, 200); adData.check++; return; } }
		adData.count++;
		/* window.googletag: after the 56 tries above it can still be missing (an ad blocker), and a
		 * bare googletag then threw a ReferenceError (in the overlay observer too, which then missed
		 * the overlay's next change) */
		var gt = window.googletag;
		if(adData.count == 1 && gt) {
			var gt1 = gt;
			gt1.cmd.push(function() {
				var asd0 = gt1.defineSlot('/55407423/any300x250', [300, 250], 'as0').addService(gt1.pubads());
				var asd1 = gt1.defineSlot('/55407423/any336x280', [336, 280], 'as1').addService(gt1.pubads());
				var asd2 = gt1.defineSlot('/55407423/any300x600', [300, 600], 'as2').addService(gt1.pubads());
				var asd3 = gt1.defineSlot('/55407423/any728x90', [728, 90], 'as3').addService(gt1.pubads());
				adData.main = [ asd0, asd3 ]; adData.alt = [ asd2, asd3 ]; adData.all = [ asd0, asd1, asd2, asd3 ];
				gt1.pubads().enableSingleRequest(); gt1.pubads().disableInitialLoad(); gt1.enableServices();
				gt1.display('as0'); gt1.display('as1'); gt1.display('as2'); gt1.display('as3');
				gt1.pubads().addEventListener('slotRenderEnded', function(ev) { if(adData.all.indexOf(ev.slot) == -1) return; adData.loaded = true; if(!ev.isEmpty) { adData.fetched++; if(window.iAgar && iAgar?.debug) console.log('DEBUG: ad fetched: ' + adData.fetched); } });
				gt1.pubads().addEventListener('impressionViewable', function(ev) { if(adData.all.indexOf(ev.slot) == -1) return; window.holdOffSpawn = false; adData.done++; adData.time2 = Date.now(); if(window.iAgar && iAgar?.debug) console.log('DEBUG: ad done: ' + adData.done); });
			});
		}
		if(adData.count == adData.adsense && gt) {
			gt.cmd.push(function() { adData.main.splice(1, 0, adData.all[1]); });
		}
		else if(adData.count < adData.adsense && adData.count % 2) {
			var ael = document.getElementById('as1');
			if (ael) {
				ael.innerHTML = '<ins class="adsbygoogle" style="display: inline-block; width: 300px; height: 250px;" data-ad-client="ca-pub-8318511014856551" data-ad-slot="2742443229"></ins>';
				var script = document.createElement('script'); script.async = true; script.src = '//pagead2.googlesyndication.com/pagead/js/adsbygoogle.js'; ael.appendChild(script);
				var script2 = document.createElement('script'); script2.innerHTML = '(adsbygoogle = window.adsbygoogle || []).push({});'; ael.appendChild(script2);
			}
		}
		var ass = document.querySelectorAll('#as0, #as1, #as2');
		for(var i = 0; i < ass.length; i++) {
			var asEl = ass[i] as HTMLElement;
			asEl.style.display = asEl.style.display == 'none' ? 'block' : 'none';
		}
		adData.loaded = false; adData.fetched = 0; adData.done = 0; adData.time = Date.now();
		setTimeout(function() { var gtNow = window.googletag; if (gtNow) gtNow.cmd.push(function() { gtNow!.pubads().refresh(adData.count % 2 ? adData.main : adData.alt); }); }, 0);
		if(!adData.adBlock) checkSwift();
	} loadTrDiv();

	function checkSwift(): void {
		window.holdOffSpawn = true;
		var q = document.querySelector('#as1 iframe') as HTMLIFrameElement | null, qDone = false;
		if(adData.count < adData.adsense && q && !q.src) {
			var qq = q.contentDocument;
			if (qq) {
				if(window.iAgar && iAgar?.debug && !qDone) console.log(qq.readyState);
				if(qq.readyState == 'complete') qDone = true;
			}
		} else qDone = true;
		if((adData.loaded && adData.done == adData.fetched && qDone) || Date.now() - adData.time >= 8000) {
			window.holdOffSpawn = false;
			setTimeout(function() { if(profileOptions['optnSpawn'] && !overlaysOpened) respawnPlayer(); if(window.iAgar && iAgar?.debug) console.log('DEBUG: all done - ' + (Date.now() - adData.time2) + 'ms ----------------'); }, 777);
		}
		else {
			var ov = document.getElementById('overlays');
			if (ov && ov.style.display != 'none') setTimeout(checkSwift, 100);
		}
	}

	function disableAutoSpawn(): void {
		adData.adBlock = true; var el = document.getElementById('optnSpawn'); if(!el) return;
		el.setAttribute('disabled', 'disabled');
		if (el.nextSibling) el.nextSibling.textContent += ' (disabled for Adblock users)';
		if (el.parentElement) {
			el.parentElement.setAttribute('title', 'Auto-respawn disabled for Adblock users');
			el.parentElement.style.color = '#F22';
		}
	}

	function getCoin(): void {
		var xPoses = [ -200, 192, 192, 192, 232 ];
		var yPoses = [ 30, -208, -160, -150, -62 ];
		var delays = [ 500, 1700, 1750, 1800, 2000 ];
		for(var i = 0; i < xPoses.length; i++) {
			(function(j: number) {
				setTimeout(function() { simulateClick(window.innerWidth / 2 + xPoses[j], window.innerHeight / 2 + yPoses[j], _tinyGetOpenFlChild()); }, delays[j]);
			})(i);
		}
	}

	function showPanel(x: number): void {
		$('#openfl-content').css({ 'opacity' : '0.30' });
		$('#openfl-overlay').css({ 'pointer-events' : 'none' });
		if(x == 1) $('#openShopBtn').click();
		else if(x == 2) $('#skinButton').click();
		else if(x == 3) $('#boostButton').click();
		else if(x == 4) $('#massButton').click();
		else if(x == 5) $('#freeCoins').click();
	}

	function simulateMove(x: number, y: number, el?: Element | null): void {
		if(!el) el = document.elementFromPoint(x, y);
		var ev = new MouseEvent('mousemove', { 'clientX': x, 'clientY': y });
		if (el) el.dispatchEvent(ev);
	}

	function simulateClick(x: number, y: number, el?: Element | null): void {
		if(!el) el = document.elementFromPoint(x, y);
		if (!el) return;
		var ev = new MouseEvent('mousedown', { 'clientX': x, 'clientY': y }); el.dispatchEvent(ev);
		ev = new MouseEvent('mouseup', { 'clientX': x, 'clientY': y }); el.dispatchEvent(ev);
	}

	function setIntervalX(callback: () => void, delay: number, repetitions: number): void {
		var x = 0;
		var intervalID = window.setInterval(function () {
			callback();
			if(++x === repetitions) { window.clearInterval(intervalID); _tinyMacroTimers.delete(intervalID); }
		}, delay);
		_tinyMacroTimers.add(intervalID);
	}

	function timeSince(date: number): string {
		var seconds = Math.floor((Date.now() - date) / 1000);
		var interval = Math.floor(seconds / 31536000);
		if(interval > 1) return interval + ' years'; interval = Math.floor(seconds / 2592000);
		if(interval > 1) return interval + ' months'; interval = Math.floor(seconds / 86400);
		if(interval > 1) return interval + ' days'; interval = Math.floor(seconds / 3600);
		if(interval > 1) return interval + ' hours'; interval = Math.floor(seconds / 60);
		if(interval > 1) return interval + ' minutes';
		return Math.floor(seconds) + ' seconds';
	}

	var _tinyAllPlayersSet: Record<string, boolean> = Object.create(null);
	function _tinyAddPlayer(name: string): void {
		if (!name || name.length > 64 || _tinyAllPlayersSet[name]) return;
		if (allPlayers.length >= 200) {
			var removed = allPlayers.shift();
			if (removed) delete _tinyAllPlayersSet[removed];
		}
		_tinyAllPlayersSet[name] = true;
		allPlayers.push(name);
	}
	function canvasModding(): void {
		var fillSym = Symbol.for('lmTinyCanvasWrapped');
		var proto = CanvasRenderingContext2D.prototype as unknown as Record<string, unknown> & Record<symbol, unknown>;
		if (proto[fillSym]) return;
		proto[fillSym] = true;
		var proxiedFillText = CanvasRenderingContext2D.prototype.fillText;
		var proxiedStrokeText = CanvasRenderingContext2D.prototype.strokeText;
		CanvasRenderingContext2D.prototype.fillText = function(this: CanvasRenderingContext2D): void {
			var args = arguments as unknown as [string, number, number, number?];
			var gameCanvas = _tinyGetCanvas();
			if (this.canvas === gameCanvas) {
				if(args[0] == 'Leaderboard') {
					args[0] = 'jimboy3100.github.io';
					topPlayers = [];
				}
				else if(typeof args[0] === 'string' && parseInt(args[0], 10) >= 1 && parseInt(args[0], 10) <= 10) {
					var rank = parseInt(args[0], 10);
					if(rank <= 9 && args[0][1] == '.' || rank == 10 && args[0][2] == '.') {
						var tempName = args[0].substr(rank == 10 ? 4 : 3);
						topPlayers[rank - 1] = tempName;
						_tinyAddPlayer(tempName);
					}
				}
			}
			return proxiedFillText.apply(this, args);
		};
		CanvasRenderingContext2D.prototype.strokeText = function(this: CanvasRenderingContext2D): void {
			var args = arguments as unknown as [string, number, number, number?];
			var gameCanvas = _tinyGetCanvas();
			if (this.canvas === gameCanvas && typeof args[0] === 'string' && args[0].trim() && isNaN(args[0] as unknown as number)) {
				_tinyAddPlayer(args[0]);
			}
			return proxiedStrokeText.apply(this, args);
		};
	}
	canvasModding();

	document.title = "Legend mod";
	setTimeout(function () {
		document.title = "Legend mod";
	}, 700);
	setTimeout(function () {
		document.title = "Legend mod";
		(function() {
			var link = (document.querySelector("link[rel*='icon']") || document.createElement('link')) as HTMLLinkElement;
			link.type = 'image/x-icon';
			link.rel = 'shortcut icon';
			link.href = 'https://jimboy3100.github.io/LMexpress/assets/icons/icon32croped.ico.gif';
			document.getElementsByTagName('head')[0].appendChild(link);
		})();
	}, 1300);

	setTimeout(function() {
		console.group('%cLegend Tiny OpenSource%c  %chttp://www.jimboy3100.github.io',stylesLegendModConsole1, 'font-size: 48px; background: url(https://jimboy3100.github.io/LMexpress/assets/icons/icon48.png) no-repeat' , stylesLegendModConsole1);
		console.group("Part of");
		console.log('%cThe Legend mod Project™', stylesLegendModConsole2);
		console.groupEnd();
		console.group("Mod developed by");
		console.log('%c℄🌀Jimboy3100', stylesLegendModConsole2);
		console.groupEnd();
		console.groupEnd();
	}, 6000);

	function getParameterByName(name: string, url?: string | null): string | null {
		if (!url) url = window.location.href;
		name = name.replace(/[\[\]]/g, "\\$&");
		var regex = new RegExp("[?&]" + name + "(=([^&#]*)|&|#|$)"),
			results = regex.exec(url);
		if (!results) return null;
		if (!results[2]) return '';
		return decodeURIComponent(results[2].replace(/\+/g, " "));
	}

})();
