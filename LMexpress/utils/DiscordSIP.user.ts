// ==UserScript==
// @name         Send Agario SIP To Discord
// @namespace    http://tampermonkey.net/
// @version      1.95
// @description  Gets the agario server IP link and posts it to discord
// @author       σмg ι ℓσνє уσυ! Published by Jimboy3100
// @match        http://agar.io/*
// @match        https://agar.io/*
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @grant        GM_registerMenuCommand
// @connect      agar.io
// @connect      discord.com
// @connect      discordapp.com
// @connect      ptb.discord.com
// @connect      canary.discord.com
// ==/UserScript==
// @ts-check

///////////////////////////////////////////////////////////////////////////////////////////////
//Written by σмg ι ℓσνє уσυ! (Joe Bigglesworth), published by Jimboy3100 on general form
//Put your webhook for generalChannel and serverChannel (2nd webhook) for the script to work

/** @type {string | null} (a saved webhook: localStorage) */
var generalChannel: string | null = ""; /* your own webhook URL; none is built in */
/** @type {string | null} */
var serverChannel: string | null = "";
///////////////////////////////////////////////////////////////////////////////////////////////

window.messageone;
var discordcodetosend;

/**
 * @param {string} key
 * @param {string} fallback
 * @param {Array<string | number>} [vars] values for {0} {1} (lmT's placeholders, also filled in the fallback)
 */
function _lmDiscordT(key: string, fallback: string, vars?: Array<string | number>) {
	var value = typeof window.lmT === 'function' ? window.lmT(key, vars) : key;
	if (value !== key) return value;
	return vars ? fallback.replace(/\{(\d+)\}/g, function(m: string, i: string) { var v = vars[+i]; return v == null ? m : String(v); }) : fallback;
}

function displayDiscordNotification(kind?: 'info' | 'warning' | 'error', msg?: string) {
	var discText = msg || _lmDiscordT('discord.sent', '<b>[SERVER]</b>: Server Sent to Discord.');
	var level = kind || 'info';
	if ((window.messageone == "0" || window.messageone == "1") && typeof toastr !== 'undefined' && toastr) { //IF using Legend Mod
		var fn = typeof toastr[level] === 'function' ? toastr[level] : toastr["info"];
		fn(discText).css("width", "300px");
	} else {
		$('#serverDiscord').remove();
		var bg = level === 'error' ? 'rgba(180,0,0,0.85)' : level === 'warning' ? 'rgba(180,110,0,0.85)' : 'rgba(0,0,255,0.65)';
		$('body').append('<div id="serverDiscord" class="agario-panel" style="position:fixed;width:22%;min-height:8%;right:10px;top:10px;padding:8px;background-color:' + bg + ';z-index:10000;"><div style="text-align:center;color:white;"><h4 style="margin:0;"></h4></div></div>');
		$('#serverDiscord h4').text(String(discText).replace(/<[^>]+>/g, ''));
		setTimeout(function() {
			$('#serverDiscord').remove();
		}, 2000);
	}
}

var previousUrl = "";

type SipCallback = (serverlinks: string | null, errReason?: string) => void;
var _lmSipPending: SipCallback[] = [];
var _lmSipTimer: ReturnType<typeof setTimeout> | null = null;
var _lmSipWrapper: WebSocket['send'] | null = null;
var _lmSipOrigSend: WebSocket['send'] | null = null;

function _lmSafeLsGet(key: string): string | null {
	try { return localStorage.getItem(key); } catch (_e) { return null; }
}
function _lmSafeVal(selector: string): string {
	try {
		var el = $(selector);
		if (!el || !el.length) return '';
		var v = el.val();
		return v == null ? '' : String(v).trim();
	} catch (_e) { return ''; }
}
function _lmIsAgarSocketUrl(raw: unknown): boolean {
	try {
		var u = new URL(String(raw || ''));
		return /(^|\.)(agar\.io|agario\.miniclippt\.com)$/i.test(u.hostname);
	} catch (_e) {
		return /[^:\/]+\.(agar\.io|agario\.miniclippt\.com)/i.test(String(raw || ''));
	}
}
function _lmSharePassAllowed(): boolean {
	return _lmSafeLsGet('lmDiscordSharePass') !== '0';
}
function _lmBuildLmJoinLink(): string | null {
	var baseHref = String(window.location.href || '');
	var ws = (window.legendmod && (window.legendmod as { ws?: string }).ws) ? String((window.legendmod as { ws?: string }).ws) : '';
	var tok = _lmSafeVal('#server-token');
	if (!ws && !tok && !/[?&]\??(?:sip|r)=/i.test(baseHref)) return null;
	var tag = _lmSharePassAllowed() ? _lmSafeVal('#clantag') : '';
	if (!tag) return baseHref;
	if (/[?&]\??pass=/i.test(baseHref)) return baseHref;
	return baseHref + '&?pass=' + encodeURIComponent(tag);
}
function _lmResolveLinkFromSocket(socketUrl: unknown): string | null {
	try {
		var ogartest = '';
		try { ogartest = $('#menu-footer').text(); } catch (_e) { }
		if (window.messageone == "0" || window.messageone == "1") {
			return _lmBuildLmJoinLink();
		} else if ($("#connect").hasClass("agartoolbtn")) {
			var atSrv = _lmSafeVal('#server');
			if (!atSrv) return null;
			return "https://agar.io/?sip=" + encodeURIComponent("live-arena-" + atSrv + ".agar.io");
		} else if ($("#btn-dc-input").length && _lmSafeVal('#btn-dc-input')) {
			var maketheserver = _lmSafeVal('#btn-dc-input');
			maketheserver = maketheserver.split('live', 2).pop()!;
			maketheserver = 'live' + maketheserver;
			maketheserver = maketheserver.replace(':80', '');
			return "https://agar.io/?sip=" + encodeURIComponent(maketheserver);
		} else if (~ogartest.indexOf("ogario")) {
			var ogTok = _lmSafeVal('#server-token');
			if (!ogTok) return null;
			var tag = _lmSharePassAllowed() ? _lmSafeVal('#clantag') : '';
			return "https://agar.io/?sip=" + encodeURIComponent("live-arena-" + ogTok + ".agar.io") + (tag ? "&?pass=" + encodeURIComponent(tag) : "");
		} else {
			var d = /[^:\/]+\.agar\.io/.exec(String(socketUrl || ''));
			if (d) return "https://agar.io/?sip=" + encodeURIComponent(d[0]);
		}
	} catch (e) {
		console.log('exception: ' + (e instanceof Error ? e.message : String(e)));
	}
	return null;
}
function _lmFlushSipPending(serverlinks: string | null, errReason?: string): void {
	if (_lmSipTimer !== null) {
		clearTimeout(_lmSipTimer);
		_lmSipTimer = null;
	}
	if (_lmSipWrapper && _lmSipOrigSend && WebSocket.prototype.send === _lmSipWrapper) {
		WebSocket.prototype.send = _lmSipOrigSend;
	}
	_lmSipWrapper = null;
	_lmSipOrigSend = null;
	var pending = _lmSipPending;
	_lmSipPending = [];
	pending.forEach(function(f) {
		try { f(serverlinks, errReason); } catch (e) { console.log('exception: ' + (e instanceof Error ? e.message : String(e))); }
	});
}

function popAgarURL(fun: SipCallback) {
	if (window.messageone == "0" || window.messageone == "1") {
		var syncLink = _lmBuildLmJoinLink();
		if (syncLink) {
			try { fun(syncLink); } catch (e) { console.log('exception: ' + (e instanceof Error ? e.message : String(e))); }
			return;
		}
	}
	_lmSipPending.push(fun);
	if (_lmSipPending.length > 1) return;
	var origSend = WebSocket.prototype.send;
	_lmSipOrigSend = origSend;
	window.__WS_send = origSend;
	_lmSipTimer = setTimeout(function() {
		_lmFlushSipPending(null, 'No active Agar.io server connection detected.');
	}, 5000);
	var wrappedSend: WebSocket['send'] = function(this: WebSocket, _b: string | ArrayBufferLike | Blob | ArrayBufferView) {
		var sendResult: unknown;
		var sendThrew = false;
		var sendErr: unknown;
		try {
			sendResult = origSend.apply(this, arguments as unknown as [string | ArrayBufferLike | Blob | ArrayBufferView]);
		} catch (e) {
			sendThrew = true;
			sendErr = e;
		}
		try {
			if (!sendThrew && _lmIsAgarSocketUrl(this && this.url)) {
				var resolved = _lmResolveLinkFromSocket(this.url);
				_lmFlushSipPending(resolved, resolved ? undefined : 'Could not determine server link.');
			}
		} catch (e) {
			console.log('exception: ' + (e instanceof Error ? e.message : String(e)));
		}
		if (sendThrew) throw sendErr;
		return sendResult as undefined;
	};
	_lmSipWrapper = wrappedSend;
	WebSocket.prototype.send = wrappedSend;
}

function _lmNormalizeDiscordWebhook(url: string | null): string | null {
	var s = String(url || '').trim();
	var m = /^https:\/\/(discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)(\/api\/webhooks\/\d+\/[A-Za-z0-9_.-]+)\/?$/i.exec(s);
	if (!m) return null;
	return 'https://' + m[1].toLowerCase() + m[2];
}
function _lmIsDiscordWebhook(url: string | null): url is string {
	return _lmNormalizeDiscordWebhook(url) !== null;
}

function _lmSafeHttpUrl(val: unknown): string | null {
	try {
		var s = String(val || '').trim();
		if (!s) return null;
		var u = new URL(s);
		return (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : null;
	} catch (_e) {
		return null;
	}
}

function _lmSendWebhookPayload(url: string, data: string, cb: (ok: boolean, status: number) => void): void {
	var settled = false;
	function done(ok: boolean, status: number): void {
		if (settled) return;
		settled = true;
		cb(ok, status);
	}
	if (typeof GM_xmlhttpRequest === 'function') {
		try {
			GM_xmlhttpRequest({
				method: "POST",
				url: url,
				headers: { "Content-Type": "application/json" },
				data: data,
				timeout: 10000,
				onload: function(res) {
					var st = res && typeof res.status === 'number' ? res.status : 0;
					done(st === 200 || st === 204, st);
				},
				onerror: function() { done(false, 0); },
				ontimeout: function() { done(false, 0); }
			});
			return;
		} catch (_e) { }
	}
	try {
		var xhr = new XMLHttpRequest();
		xhr.open("POST", url, true);
		xhr.setRequestHeader("Content-type", "application/json");
		xhr.timeout = 10000;
		xhr.onload = function() {
			done(xhr.status === 200 || xhr.status === 204, xhr.status);
		};
		xhr.onerror = function() { done(false, 0); };
		xhr.ontimeout = function() { done(false, 0); };
		xhr.send(data);
	} catch (_e) {
		done(false, 0);
	}
}

function _lmBuildDiscordPayload(serverlinks: string): Record<string, unknown> {
	var nickName = _lmSafeVal('#nick') || 'Player';
	var discordskintosend = _lmSafeHttpUrl(_lmSafeVal('#skin'));
	var discordtagtosend = _lmSharePassAllowed() ? _lmSafeVal('#clantag') : '';
	var reg = _lmSafeVal('#region');
	var mode = _lmSafeVal('#gamemode');
	var discregmod = (reg && mode) ? (reg + ' / ' + mode) : (reg || mode || '');
	var discordtop = (window.messageone == "0" || window.messageone == "1") ? ($("#leaderboard-positions").text() || '').trim() : '';
	var discordimageuser = _lmSafeHttpUrl($(".agario-profile-picture").attr('src'));

	var fields: Array<{ name: string; value: string; inline?: boolean }> = [];
	if (discordtagtosend) {
		fields.push({ name: "Tag / Password", value: discordtagtosend.slice(0, 1024), inline: true }); // i18n-ok: Discord embed posted to a shared channel, English as before
	}
	if (discregmod) {
		fields.push({ name: "Region / Mode", value: discregmod.slice(0, 1024), inline: true }); // i18n-ok: Discord embed field
	}
	if (discordtop) {
		fields.push({ name: "Leaderboard", value: discordtop.slice(0, 1024) }); // i18n-ok: Discord embed field
	}
	var author: Record<string, string> = {
		name: nickName.slice(0, 256),
		url: serverlinks
	};
	if (discordimageuser) author.icon_url = discordimageuser;

	var embed: Record<string, unknown> = {
		author: author,
		title: discordtagtosend ? serverlinks.slice(0, 256) : "Join my agario server", // i18n-ok: Discord embed title
		url: serverlinks,
		color: 15258703,
		image: { url: "https://upload.wikimedia.org/wikipedia/commons/5/5a/A_picture_from_China_every_day_108.jpg" },
		footer: { text: "* Discord webhook by Legend mod for agario" } // i18n-ok: Discord embed footer
	};
	if (fields.length) embed.fields = fields;
	if (discordskintosend) embed.thumbnail = { url: discordskintosend };
	return {
		allowed_mentions: { parse: [] },
		embeds: [embed]
	};
}

function _lmPostServerToDiscord() {
	if (window.messageone == "0" || window.messageone == "1") { //IF using Legend Mod: the webhooks saved now
		generalChannel = _lmSafeLsGet("discwebhook1");
		serverChannel = _lmSafeLsGet("discwebhook2");
	}
	var targets: string[] = [];
	var normServer = _lmNormalizeDiscordWebhook(serverChannel);
	var normGeneral = _lmNormalizeDiscordWebhook(generalChannel);
	if (normServer) targets.push(normServer);
	if (normGeneral && targets.indexOf(normGeneral) === -1) targets.push(normGeneral);
	if (!targets.length) {
		displayDiscordNotification('warning', _lmDiscordT('discord.needWebhook', '<b>[SERVER]</b>: Configure a valid https://discord.com webhook first.'));
		return;
	}
	popAgarURL(function(serverlinks, errReason) {
		if (!serverlinks) {
			displayDiscordNotification('error', '<b>[SERVER]</b>: ' + (errReason || 'No active Agar.io server found.'));
			return;
		}
		var payload = JSON.stringify(_lmBuildDiscordPayload(serverlinks));
		discordcodetosend = payload;
		var remaining = targets.length;
		var okCount = 0;
		var failCount = 0;
		targets.forEach(function(url) {
			_lmSendWebhookPayload(url, payload, function(ok) {
				if (ok) okCount++;
				else failCount++;
				remaining--;
				if (remaining === 0) {
					if (okCount > 0 && failCount === 0) displayDiscordNotification('info');
					else if (okCount > 0) displayDiscordNotification('warning', _lmDiscordT('discord.sentPartial', '<b>[SERVER]</b>: Sent to {0}/{1} Discord webhooks.', [okCount, targets.length]));
					else displayDiscordNotification('error', _lmDiscordT('discord.sendFailed', '<b>[SERVER]</b>: Failed to deliver Discord webhook.'));
				}
			});
		});
	});
}

(function() {
	'use strict';
	var menuRegistered = false;
	function ensureMenuCommand(): void {
		if (menuRegistered) return;
		if (typeof GM_registerMenuCommand === 'function') {
			menuRegistered = true;
			GM_registerMenuCommand(_lmDiscordT('discord.postAgar', 'Post Agar Server IP to Discord'), function() {
				_lmPostServerToDiscord();
			}, 'r');
		}
	}
	ensureMenuCommand();

	var attempts = 0;
	var maxAttempts = 60;
	var mountTimer: ReturnType<typeof setInterval> | null = null;
	/* after the first mount a slow check (2 s, one getElementById) puts the button back when the
	 * menu was redrawn without it; one button at most (#133 C4) */
	function watchMenu(): void {
		window.discordsip = true;
		if (mountTimer) clearInterval(mountTimer);
		mountTimer = setInterval(function() {
			if (!document.getElementById('lm-discord-post-server')) tryMount();
		}, 2000);
	}
	mountTimer = setInterval(function() {
		attempts++;
		ensureMenuCommand();
		if (tryMount()) { watchMenu(); return; }
		if (attempts >= maxAttempts && mountTimer) {
			clearInterval(mountTimer);
			mountTimer = null;
		}
	}, 500);
	/* true when the button is in the menu (it was already, or it is added now) */
	function tryMount(): boolean {
		if (document.getElementById('lm-discord-post-server')) return true;
		if (window.messageone == "0" || window.messageone == "1") {
			generalChannel = _lmSafeLsGet("discwebhook1");
			serverChannel = _lmSafeLsGet("discwebhook2");
		}
		var targetEl: Element | null = null;
		var isLm = (window.messageone == "0" || window.messageone == "1");
		if (isLm) {
			targetEl = document.getElementById('agario-main-buttons');
		} else {
			targetEl = document.getElementById('title');
		}
		if (!targetEl || !targetEl.parentNode) return false;
		var r = $('<button/>', {
			text: _lmDiscordT('discord.post', 'Post Server IP to Discord'),
			'data-i18n': 'discord.post',
			id: 'lm-discord-post-server',
			class: 'btn btn-primary btn',
			style: 'width: 100%;margin-top: 0px'
		});
		if (isLm) {
			targetEl.appendChild(r[0]);
		} else {
			targetEl.parentNode.insertBefore(r[0], targetEl);
			(targetEl as HTMLElement).style.display = 'none';
		}
		if (window.LMi18n) window.LMi18n.apply(r[0]);
		(r[0] as HTMLButtonElement).onclick = function() {
			_lmPostServerToDiscord();
		};
		return true;
	}
	window.addEventListener('pagehide', function(ev: PageTransitionEvent) {
		if (!ev.persisted && mountTimer) {
			clearInterval(mountTimer);
			mountTimer = null;
		}
	});
})();
