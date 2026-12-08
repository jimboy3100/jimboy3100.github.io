// ==UserScript==
// @name         Send Agario SIP To Discord
// @namespace    http://tampermonkey.net/
// @version      1.94
// @description  Gets the agario server IP link and posts it to discord
// @author       σмg ι ℓσνє уσυ! Published by Jimboy3100
// @match        http://agar.io/*
// @match        https://agar.io/*
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @grant        GM_registerMenuCommand
// @connect      agar.io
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
 */
function _lmDiscordT(key: string, fallback: string) {
	var value = typeof window.lmT === 'function' ? window.lmT(key) : key;
	return value === key ? fallback : value;
}

function displayDiscordNotification() {
	var discText = _lmDiscordT('discord.sent', '<b>[SERVER]</b>: Server Sent to Discord.');

	if (window.messageone == "0" || window.messageone == "1") { //IF using Legend Mod
		toastr["info"](discText).css("width", "300px");
	} else {
		$('body').append('<div id="serverDiscord" class="agario-panel" style="position:fixed;width:18%;height:10%;right:0;background-color: rgba(0,0,255,0.5);z-index:100;"><div style="float: center;color: white;"><h3>' + discText + '</h2></div></div>');
		setTimeout(function() {
			$('#serverDiscord').remove();
		}, 1000);
	}
}

var previousUrl = "";

/* Callbacks waiting for the next WebSocket send. The hook is installed once and removed on the
 * first send: a second webhook used to wrap the first wrapper, which then stayed installed and
 * posted again on the next send. */
/** @type {((serverlinks: string) => void)[]} */
var _lmSipPending: ((serverlinks: string) => void)[] = [];

/** @param {(serverlinks: string) => void} fun */
function popAgarURL(fun: (serverlinks: string) => void) {
	_lmSipPending.push(fun);
	if (_lmSipPending.length > 1) return;
	var a = WebSocket.prototype.send;
	window.__WS_send = WebSocket.prototype.send
	WebSocket.prototype.send = /** @this {WebSocket} @param {string | ArrayBufferLike | Blob | ArrayBufferView} b */ function(this: WebSocket, b: string | ArrayBufferLike | Blob | ArrayBufferView) {
		WebSocket.prototype.send = a;
		var pending = _lmSipPending;
		_lmSipPending = [];
		/** @type {string | null} */
		var serverlinks: string | null = null;
		var vanilla; /* never set: the Vanilla branch below is not taken (kept as it was) */
		var ogartest: string = $('#menu-footer').text();
		try {
			var d = /[^:\/]+\.agar\.io/.exec(this.url);
			//var c = /((?:[0-9]{1,3}(?:\.|\-)){1,3}[0-9]{1,3})(?:.*?)?(\:[0-9]{1,5})/,
			//d = c.exec(this.url);
			//ogario support
			/** @type {string | null} (the same variable, declared again) */
			var serverlinks: string | null;
			if (window.messageone == "0" || window.messageone == "1") { //IF using Legend Mod
				serverlinks = window.location.href + "&?pass=" + $("#clantag").val();
			} else if ($("#connect").hasClass("agartoolbtn")) { //IF using Agar Tools
				serverlinks = "https://agar.io/?sip=" + "live-arena-" + $("#server").val() + ".agar.io";
			} else if (vanilla != null) { //IF using Vanilla
				var maketheserver: string = $("#btn-dc-input").val(); /* #btn-dc-input is a text input */
				maketheserver = maketheserver.split('live', 2).pop()!; /* split() gives at least one part */
				maketheserver = 'live' + maketheserver;
				maketheserver = maketheserver.replace(':80', '');
				serverlinks = "https://agar.io/?sip=" + maketheserver;
			} else if (~ogartest.indexOf("ogario")) {
				serverlinks = "https://agar.io/?sip=" + "live-arena-" + $("#server-token").val() + ".agar.io" + "&?pass=" + $("#clantag").val();
			} else if (d) { /* not an *.agar.io socket: no link (it threw on null) */
				serverlinks = "https://agar.io/?sip=" + d[0];
			}
			//console.log(serverlinks);
			//ally support
			//    var serverlinks="https://agar.io/?sip="+d[1].replace(/-/g,'.')+d[2]+" = regular";
			//    if( $('#btn-dc-input').length )         // use this if you are using id to check
			//   {
			//        serverlinks += "\r\n"+$('#btn-dc-input')[0].value+" = Ally"+"\r\n";
			//    }
		} catch (e) {
			console.log('exception: ' + /** @type {Error} */ ((e) as Error).message); /* read as an Error, as before */
		}
		if (serverlinks != null) pending.forEach(function(f) {
			try { f(/** @type {string} */ ((serverlinks) as string)); } catch (e) { console.log('exception: ' + /** @type {Error} */ ((e) as Error).message); } /* serverlinks: checked above; e read as an Error, as before */
		});
		return a.apply(this, [b]);
	};
}

/**
 * @param {string | null} url
 * @returns {url is string}
 */
function _lmIsDiscordWebhook(url: string | null): url is string {
	return /^https:\/\/(discord|discordapp|ptb\.discord|canary\.discord)\.com\/api\/webhooks\//i.test(String(url || ''));
}

/* one post per configured webhook per click; nothing (and no "sent" toast) without a webhook */
function _lmPostServerToDiscord() {
	if (window.messageone == "0" || window.messageone == "1") { //IF using Legend Mod: the webhooks saved now
		generalChannel = localStorage.getItem("discwebhook1");
		serverChannel = localStorage.getItem("discwebhook2");
	}
	var sent = false;
	if (_lmIsDiscordWebhook(serverChannel)) {
		postToDiscord(serverChannel, false);
		sent = true;
	}
	if (_lmIsDiscordWebhook(generalChannel) && generalChannel !== serverChannel) {
		postToDiscord(generalChannel, true);
		sent = true;
	}
	if (sent) displayDiscordNotification();
}

/**
 * @param {string | null} discordUrl
 * @param {boolean} isGeneralChannel
 */
function postToDiscord(discordUrl: string | null, isGeneralChannel: boolean) {
	/* An empty optional webhook (null) made xhr.open POST the team password and
	 * profile to <origin>/null; only post to real Discord webhook URLs. */
	if (!_lmIsDiscordWebhook(discordUrl)) {
		console.log('discord url skipped (not a webhook): ' + discordUrl);
		return;
	}
	popAgarURL(function(serverlinks) {
		//hack to prevent strange post duplication bug
		//if (previousUrl!=discordUrl) {
		// Sending and receiving data in JSON format using POST mothod
		//
		var xhr = new XMLHttpRequest();
		var url = discordUrl;
		console.log('discord url: ' + url);
		xhr.open("POST", url, true);
		xhr.setRequestHeader("Content-type", "application/json");
		xhr.onreadystatechange = function() {
			if (xhr.readyState == 4 && xhr.status == 200) {
				/*window.idkwhatthisis=xhr.responseText;
				var json = JSON.parse(xhr.responseText);
				console.log(json.email + ", " + json.password);*/
			}
		};
		var nick: HTMLInputElement[] = $.find('#nick'); /* #nick is the nick <input> */
		//  console.log('nick: '+nick[0].value);
		var discordMsg = "\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\r\n" + "Poster: " + nick[0].value + "\r\n\r\n" + serverlinks;
		if (isGeneralChannel) {
			//discordMsg+="\r\n@everyone";
			//discordMsg+="\r\nAlso posted in #serverlinks";
			discordMsg += "\r\n";
		}
		var discordskintosend;
		if ($("#skin").length) {
			discordskintosend = $("#skin").val()
		}
		var discordtagtosend;
		if ($("#clantag").length) {
			discordtagtosend = $("#clantag").val()
		}
		var discordregiontosend;
		var discordmodetosend;
		if ($("#region").length && $("#gamemode").length) {
			discordregiontosend = $("#region").val()
			discordmodetosend = $("#gamemode").val()
		}

		var discregmod = discordregiontosend + discordmodetosend;
		var discordtop;
		if (window.messageone == "0" || window.messageone == "1") {
			discordtop = $("#leaderboard-positions").text()
		}
		var discordimageuser;
		if ($(".agario-profile-picture").length) {
			discordimageuser = $(".agario-profile-picture").attr('src');
		}
		if (discordtagtosend && discordtagtosend != "") {
			discordcodetosend = {
				//"username": "Agario to Discord Webhook",
				//"avatar_url": "https://jimboy3100.github.io/LMexpress/assets/icons/CropedImage128.gif",
				//  "content": discordMsg,
				"embeds": [{
					"author": {
						"name": nick[0].value,
						"url": serverlinks,
						"icon_url": discordimageuser
					},
					"title": serverlinks,
					"url": serverlinks,
					//      "description": "[Click here]("+serverlinks+")",
					"color": 15258703,
					"fields": [{
							"name": "Tag / Password",
							"value": discordtagtosend,
							"inline": true
						},
						{
							"name": "Region / Mode",
							"value": discregmod,
							"inline": true
						},
						{
							"name": "Leaderboard",
							"value": discordtop
						}
					],
					"thumbnail": {
						"url": discordskintosend
					},
					"image": {
						"url": "https://upload.wikimedia.org/wikipedia/commons/5/5a/A_picture_from_China_every_day_108.jpg"
					},
					"footer": {
						"text": "* Discord webhook by Legend mod for agario",
					}
				}]
			}
		} else {
			discordcodetosend = {
				//"username": "Agario to Discord Webhook",
				//"avatar_url": "https://jimboy3100.github.io/LMexpress/assets/icons/CropedImage128.gif",
				//  "content": discordMsg,
				"embeds": [{
					"author": {
						"name": nick[0].value,
						"url": serverlinks,
						"icon_url": discordimageuser
					},
					"title": "Join my agario server",
					"url": serverlinks,
					//      "description": "[Click here]("+serverlinks+")",
					"color": 15258703,
					"fields": [{
							"name": "Region / Mode",
							"value": discregmod,
						},
						{
							"name": "Leaderboard",
							"value": discordtop
						}
					],
					"thumbnail": {
						"url": discordskintosend
					},
					"image": {
						"url": "https://upload.wikimedia.org/wikipedia/commons/5/5a/A_picture_from_China_every_day_108.jpg"
					},
					"footer": {
						"text": "* Discord webhook by Legend mod for agario",
					}
				}]
			}
		}

		var data = JSON.stringify(discordcodetosend);
		//var data = JSON.stringify({"content":serverlinks});
		xhr.send(data);
		console.log('Formatted Serverlinks:');
		console.log(serverlinks);
		//}
		previousUrl = discordUrl;
	});
}


(function() {
	'use strict';
	setTimeout(function() {
		if (window.messageone == "0" || window.messageone == "1") {
			generalChannel = localStorage.getItem("discwebhook1");
			serverChannel = localStorage.getItem("discwebhook2");
		}
		var r = $('<button/>', {
			text: _lmDiscordT('discord.post', 'Post Server IP to Discord'),
			'data-i18n': 'discord.post',
			id: 'lm-discord-post-server',
			class: 'btn btn-primary btn',
			style: 'width: 100%;margin-top: 0px'
		});
		if (window.discordsip == null) {
			window.discordsip = true;
			var a: HTMLElement[] | LmJQuery;
			if (window.messageone == "0" || window.messageone == "1") {
				a = $.find('#agario-main-buttons');
				//a[0].append($('<br/>')[0]);
				a[0].append(r[0]);
				//a[0].append($('<br/>')[0]);
			} else {
				a = $('#title');
				a.before(r[0]);
				a.remove();
			}
			if (window.LMi18n) window.LMi18n.apply(r[0]);
			(r[0] as HTMLButtonElement).onclick = function() { /* r is the <button> made above */

				_lmPostServerToDiscord();
			};
		}
		// menu function
		/* the userscript manager's function (@grant); a var here hid it, so the command never registered */
		if (typeof GM_registerMenuCommand === 'function') {
			GM_registerMenuCommand(_lmDiscordT('discord.postAgar', 'Post Agar Server IP to Discord'), function() {
				_lmPostServerToDiscord();
			}, 'r');
		}
	}, 4000);

})();
