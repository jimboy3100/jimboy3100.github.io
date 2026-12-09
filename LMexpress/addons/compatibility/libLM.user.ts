// ==UserScript==
// @name         lib Legend Mod
// @namespace    Legend mod agar.io socket
// @version      0.9
// @description  client side handler of communication socket
// @author       You
// @match        https://jimboy3100.github.io/play*
// @match        https://www.legendmod.ml/play*
// @grant        none
// ==/UserScript==

	var my = {
		"name": "lib Legend Mod",
		"log": function(msg: string): void{ console.log(this.name + ":"+ msg); }
	} as LibLmApi;
	/* the settings live on the library object itself; window.stat (a generic name another script
	 * can own) is set only when it is free, for old readers, and never read back here (#133 G4) */
	if (window.stat === undefined) window.stat = my;
	Object.assign(my, {
        //'publicIP': "wss://wss.ogario.eu:3443",
        'publicIP': "wss://chat.delt.io/ws", /* Legend Mod relay (snez.org:8080 is gone) */
		"miniMapTeammatesColor": "#01d9cc",
	});
	//var cfg = {}, cfg_org = {
	//};
	my.log("start");
	var lib_ogar: LibLmApi = my;

	// =====  Test driverー  =====

	if(/legendmod\.ml\/ogario/.test(location.href)){
		//setTimeout(init_html, 100);
		loadScript("https://ajax.googleapis.com/ajax/libs/jquery/1.8.0/jquery.min.js", init_html);
	}
	function init_html(): void{
		$('body').html(''+
			'<input type="text" id="tag" placeholder="Tag" style="width:5em;" />'+
			'<input type="text" id="nick" placeholder="Nick" style="width:15em;" autofocus="" />'+
			'<input type="text" id="token" placeholder="server token" style="width:10em;" />'+
			'<select name="socket" id="websocket">'+
			'<option value="snez">snez</option>'+
			'<option value="ogario">ogario</option>'+
			'</select>'+
			'<button id="connect" type="submit" onclick="">Connect</button>'+
			'<button id="close" type="submit" onclick="">Close</button>'+
			'<br/><input type="text" id="message" placeholder="chat message" style="width:30em;" />'+
			'<button id="send" type="submit" onclick="">Send</button>'+
			'&nbsp;<button id="users" type="submit" onclick="">Users</button>'+
			'<div id="user_list"></div>'+
			'<br/><textarea id="chat" cols="60" rows="10" ></textarea>'+
			'');
		$('#websocket').click(function(){
			if ($('#websocket').val()=="snez") my.publicIP = "wss://chat.delt.io/ws"
			else if ($('#websocket').val()=="ogario") my.publicIP = "wss://wss.ogario.eu:3443"
		});
		//window.ogario;
		var winOgar = window as unknown as { ogario: LibLmInstance | null };
		$('#connect').click(function(){
			var opt: LibLmConnectOptions = {
				"tag": $('#tag').val() as string,
				"nick": $('#nick').val() as string,
				"serverToken": $('#token').val() as string,
			};
			opt.ws = 'ws://live-arena-'+ opt.serverToken +'.agar.io:80';
			winOgar.ogario = lib_ogar.create(opt);
			winOgar.ogario.onchat = function(ev: LibLmChatEvent){
				var chatElem = $('#chat').get(0) as HTMLTextAreaElement;
				var sep = ((chatElem.value == "") ? "" : "\n");
				//chatElem.value += sep + (escapeHtml(ev.nick) +": "+ escapeHtml(ev.message));
				if (ev.message.includes("Welcome! You are connected to the OGARio")){
				ev.message="Welcome to Legend Mod";
				}
				chatElem.value += sep + ev.nick +": "+ ev.message;
			};
		});
		$('#close').click(function(){
			if (winOgar.ogario) {
				winOgar.ogario.disconnect();
				winOgar.ogario = null;
			}
		});
		$('#send').click(function(){
			var message = $('#message').val() as string;
			if(winOgar.ogario){
				winOgar.ogario.chatSend(message);
			}
		});
        $('#users').click(function(){
			if(! winOgar.ogario){ return; }
			var user_txt = "";
			winOgar.ogario.getPlayerList().forEach(function(player){
				user_txt += '<br/>'+ player.mass +" "+ escapeHtml(player.nick);
			});
			$('#user_list').html(user_txt);
		});
	}

	// =====  External functions  =====
	// Obtain connection parameters from the screen
	my.getOptFromWindow = function(opt_?: LibLmConnectOptions): LibLmConnectOptions{
		var opt: LibLmConnectOptions = opt_ || {}, out: LibLmConnectOptions = opt;
		out.nick = opt.nick || getValue('#nick') || "";
		out.tag = opt.tag || getValue('#clantag', '#tag', '#psk') || "";
		out.serverToken = opt.serverToken
			 || getValue('#server-token', '#server')
			|| getToken() || "";
		out.gameMode = opt.gameMode || getValue('#gamemode') || "";
		out.partyToken = opt.partyToken || getValue('#party-token') || "";
		// * Legend is #nick, #tag, #token, #gamemode
		//	AgarTool is #nick, #psk, #server, #gamemode
		//	"vanilla tool" is #nick, #psk, (#btn-dc-input) #gamemode
		function getValue(...selectors: string[]): string | null{
			for(;;){
				var selector = selectors.shift();
				if(! selector){
					return null;
				}
				var elem = document.querySelector(selector) as HTMLInputElement | HTMLSelectElement | null;
				if(elem && elem.value){
					return elem.value;
				}
			}
		}
		function getToken(): string | null{	// for "vanilla tool"
			var elem = document.querySelector("#btn-dc-input") as HTMLInputElement | null;
			if(! elem){ return null; }
			var found = elem.value.match(/live-arena-([\w\d]+)/);
			if(! found){ return null; }
			return	found[0];
		}
		return out;
	};

	// =====  Legend Mod Class Definition  =====
	type LibLmSkinState = { state: 'loading' | 'converting' | 'ready' | 'failed'; attempts: number; nextRetryAt: number; _attempt?: number; _cancel?: (() => void) | undefined };
	interface LibLmInternalInstance extends LibLmInstance {
		_connGen?: number;
		_skinProcessing?: boolean;
		_skinMeta?: Record<string, LibLmSkinState>;
		_skinOrder?: string[];
	}
	function Tan1LibOgar(this: LibLmInternalInstance, opt_?: LibLmConnectOptions): void{
		//this.opt = my.getOptFromWindow(opt_);
		var dummyCallback = function(){};
		Object.assign(this, {
			"onchat": dummyCallback,
		}, my.getOptFromWindow(opt_), {
			"teamPlayers": [],
			"parties": [],
			"customSkinsMap": Object.create(null) as Record<string, string>,
			"customSkinsCache": Object.create(null) as Record<string, HTMLImageElement>,
			"cacheQueue": [],
			"_connGen": 0,
			"_skinProcessing": false,
			"_skinMeta": Object.create(null) as Record<string, LibLmSkinState>,
		});
	}
	var prot = Tan1LibOgar.prototype as LibLmInternalInstance;
	my.create = function(opt_?: LibLmConnectOptions): LibLmInstance{
		var ogar = new (Tan1LibOgar as unknown as new (opt?: LibLmConnectOptions) => LibLmInternalInstance)(opt_);
		var connGen = (ogar._connGen = (ogar._connGen || 0) + 1);
		var ws = new WebSocket(my.publicIP!);
		ogar.socket = ws;
		ws.onopen = function() {
			if (ogar._connGen !== connGen || ogar.socket !== ws) return;
			my.log("Socket open");
			var sndBuf = ogar.createView(0x3);
			sndBuf.setUint8(0x0, 0x0);
			sndBuf.setUint16(0x1, 0x191, !0x0);
			ogar.sendBuffer(sndBuf);
			ogar.sendPartyData();
        };
		ws.onmessage = function(event: MessageEvent<ArrayBuffer | Blob>){
			if (ogar._connGen !== connGen || ogar.socket !== ws) return;
			ogar.handleMessage(event);
		};
		ws.onclose = function() {
			if (ogar._connGen !== connGen || ogar.socket !== ws) return;
			ogar.flushData();
			my.log("Socket close");
		};
		ws.onerror = function() {
			if (ogar._connGen !== connGen || ogar.socket !== ws) return;
			ogar.flushData();
			my.log("Socket error");
        };
		return	ogar;
	};
	prot.disconnect = function(){
		this._connGen = (this._connGen || 0) + 1;
		var ws = this.socket;
		if(ws){
			ws.onopen = null;
			ws.onmessage = null;
			ws.onclose = null;
			ws.onerror = null;
			try { ws.close(); } catch (_e) { }
			delete this.socket;
		}
		this.flushData();
	};
	prot.getPlayerList = function(){
		var timeLate = Date.now() - 0x7d0;
		return	this.teamPlayers
			.filter(function(x){
				return x.alive && x.updateTime !== null && x.updateTime > timeLate && x.mass > 0;
			}).sort(function(x, y){return y.mass - x.mass;});
	};

	// =====  Legend Mod Receive Handler  =====
	prot.handleMessage = function(event){
		var ogar = this;
		var connGen = ogar._connGen || 0;
		var sock = ogar.socket;
		if (!event || event.data == null) return;
		if (event.data instanceof ArrayBuffer || ArrayBuffer.prototype.isPrototypeOf(event.data)){
			return ogar.readMessage(new DataView(event.data as ArrayBuffer));
		}
		if (typeof Blob !== 'undefined' && !(event.data instanceof Blob)) {
			return;
		}
		var fr = new FileReader();
		fr.onload = function(){
			if ((ogar._connGen || 0) !== connGen || ogar.socket !== sock) return;
			if (!(fr.result instanceof ArrayBuffer)) return;
			return ogar.readMessage(new DataView(fr.result));
		};
		fr.onerror = function(){
			my.log("message convert error");
		};
		fr.readAsArrayBuffer(event.data as Blob);
	};
	prot.readMessage = function(rcvBuf){
		if (!rcvBuf || rcvBuf.byteLength < 1) return;
        var msgcode = rcvBuf.getUint8(0x0);
		switch (msgcode) {
		  case 0x0:
			if (rcvBuf.byteLength < 5) return;
			this.playerID = rcvBuf.getUint32(0x1, !0x0);
			my.log("got playerID="+ this.playerID);
			break;
		  case 0x1:
			my.log("request sendPlayerUpdate");
			this.sendPlayerUpdate();
			break;
		  case 0x14:
			this.updateTeamPlayer(rcvBuf);
			break;
		  case 0x1e:
			this.updateTeamPlayerPosition(rcvBuf);
			break;
		  case 0x60:
			if (this.updateParties(rcvBuf) !== false) {
				this.displayParties();
			}
			break;
		  case 0x64:
			if (rcvBuf.byteLength < 10 || ((rcvBuf.byteLength - 10) % 2) !== 0) return;
			my.log("readChatMessage");
			this.readChatMessage(rcvBuf);
			break;
          default:
			my.log("unknown message code=0x"+ msgcode.toString(16));
			break;
		}
	};

	// =====  Legend Mod reception processing  =====
	prot.updateTeamPlayer = function(rcvBuf){
		if (!rcvBuf || rcvBuf.byteLength < 13) return;
		var teamPlayerID = rcvBuf.getUint32(1, true);
		var bufPos = 0x5;
		function strFromBuf(): string | null {
			var value = "";
			while (bufPos + 2 <= rcvBuf.byteLength) {
				var code = rcvBuf.getUint16(bufPos, true);
				bufPos += 2;
				if (code === 0) return value;
				value += String.fromCharCode(code);
			}
			return null;
		}
		var teamPlayerNick = strFromBuf();
		var rawSkin = strFromBuf();
		var setColor = strFromBuf();
		var playerColor = strFromBuf();
		if (teamPlayerNick === null || rawSkin === null || setColor === null || playerColor === null) return;
		var skinURL = this.checkSkinURL(rawSkin);
		var skinID = ":party" === this.gameMode
			? teamPlayerNick + playerColor : teamPlayerNick;
		var teamPlayerIdx = this.checkPlayerID(teamPlayerID);
		if(null !== teamPlayerIdx){
			this.teamPlayers[teamPlayerIdx].nick = teamPlayerNick;
			this.teamPlayers[teamPlayerIdx].skinID = skinID;
			this.teamPlayers[teamPlayerIdx].skinURL = skinURL;
			this.teamPlayers[teamPlayerIdx].setColor(setColor);
		}else if(teamPlayerID){
			/* id 0 (a sender before its relay id) is no player: checkPlayerID(0) never finds it, so each
			 * one added an entry, and at the cap of 256 these pushed real teammates out */
			if (this.teamPlayers.length >= 256) {
				var cutoff = Date.now() - 60000;
				this.teamPlayers = this.teamPlayers.filter(function(p) {
					return p.alive || (p.updateTime !== null && p.updateTime > cutoff);
				});
				if (this.teamPlayers.length >= 256) this.teamPlayers.shift();
			}
			var teamPlayerObj = new (function(
					this: LibLmTeamPlayer, teamPlayerID: number, teamPlayerNick: string, skinID: string, skinURL: string){
				this.id = teamPlayerID;
				this.nick = teamPlayerNick;
				this.skinID = skinID;
				this.skinURL = skinURL;
				this.x = 0x0;
				this.y = 0x0;
				this.lastX = 0x0;
				this.lastY = 0x0;
				this.mass = 0x0;
				this.clanTag = '';
				this.color = my.miniMapTeammatesColor!;
				this.alive = false;
				this.updateTime = null;
				this.pi2 = 0x2 * Math.PI;
				this.setColor = function(nextColor: string) {
					if(0x7 == nextColor.length){
						this.color = nextColor;
					}
				};
			} as unknown as new (teamPlayerID: number, teamPlayerNick: string, skinID: string, skinURL: string) => LibLmTeamPlayer)(teamPlayerID, teamPlayerNick, skinID, skinURL);
			teamPlayerObj.setColor(setColor);
			this.teamPlayers.push(teamPlayerObj);
		}
		this.cacheCustomSkin(teamPlayerNick, playerColor, skinURL);
	};
	prot.updateTeamPlayerPosition = function(rcvBuf){
		if (!rcvBuf || rcvBuf.byteLength < 17) return;
		const teamPlayerID = rcvBuf.getUint32(0x1, !0x0);
		const teamPlayerIdx = this.checkPlayerID(teamPlayerID);
        if(null === teamPlayerIdx){
			return;
		}
		const teamPlayerX = rcvBuf.getInt32(0x5, !0x0);
		const teamPlayerY = rcvBuf.getInt32(0x9, !0x0);
		const teamPlayerMass = rcvBuf.getUint32(0xd, !0x0);
		if(teamPlayerMass > 0x57e40){	// 0x57e40 = 360000
			return;
		}
		var teamPlayerObj = this.teamPlayers[teamPlayerIdx];
		teamPlayerObj.x = teamPlayerX;
		teamPlayerObj.y = teamPlayerY;
		teamPlayerObj.mass = teamPlayerMass;
		teamPlayerObj.alive = !0x0;
		teamPlayerObj.updateTime = Date.now();
		//this.targeting && this.targetID && teamPlayerID == this.targetID && this.updateTarget(teamPlayerObj.nick, teamPlayerObj.skinURL, teamPlayerX, teamPlayerY, teamPlayerMass);
	};
	//prot.updateTarget = function(nick, skinURL, teamPlayerX, teamPlayerY, teamPlayerMass){
	//	// dummy
	//};
	prot.checkPlayerID = function(teamPlayerID){
		if(teamPlayerID){
			for(var idx = 0x0; idx < this.teamPlayers.length; idx++){
				if(this.teamPlayers[idx].id == teamPlayerID){
					return idx;
				}
			}
		}
		return null;
	};
	prot.updateParties = function(rcvBuf){
		if (!rcvBuf || rcvBuf.byteLength < 2) return false;
		var partyNum = rcvBuf.getUint8(0x1);
		var bufIdx = 0x2;
		var nextParties: string[] = [];
		for(var strIdx = 0x0; strIdx < partyNum; strIdx++){
			var partyName = '';
			var terminated = false;
			while (bufIdx + 2 <= rcvBuf.byteLength) {
				var charCode = rcvBuf.getUint16(bufIdx, !0x0);
				bufIdx += 0x2;
				if(0x0 === charCode){
					terminated = true;
					break;
				}
				partyName += String.fromCharCode(charCode);
			}
			if (!terminated) return false;
			nextParties.push(partyName);
		}
		this.parties = nextParties;
		return true;
	};
	prot.displayParties = function(){
		// dummy
	};
	prot.readChatMessage = function(rcvBuf){
		var mcode = rcvBuf.getUint8(0x1);
		var senderID = rcvBuf.getUint32(0x2, !0x0);
		var reciverID = rcvBuf.getUint32(0x6, !0x0);
		var msg = "";
		for(var idx = 0xa; idx + 1 < rcvBuf.byteLength; idx += 2){
			var charCode = rcvBuf.getUint16(idx, !0x0);
			if(0 === charCode){
				break;
			}
			msg += String.fromCharCode(charCode);
		}
		//var senderIdx = this.checkPlayerID(senderID);
		//var nick = ((null === senderIdx) ? "no name"
		//	: this.teamPlayers[senderIdx].nick);
		//own.displayChatMessage(date, mcode, senderID, msg);
		var nick = "no name";
		var msgOrg = msg;
		var msgRe = /([\s\S]*?): ([\s\S]*)/.exec(msg);
		if(msgRe){
			nick = msgRe[1];
			msg = msgRe[2];
		}
		my.log("readChatMessage msg="+ msgOrg);
		//if(this.onchat){
			this.onchat({
				"nick": nick,
				"message": msg,
				"mcode": mcode,
				"senderID": senderID,
				"reciverID": reciverID,
				"isCommand": (mcode == 0x66),
				"messageOriginal": msgOrg,
			});
		//}
	};

	// =====  Legend transmission processing  =====
	prot.sendPartyData = function(opt_){
		var fake = Object.assign({
			"tag": "",
			"partyToken": "",
			"serverToken": "",
			"nick": "",
			"skinURL": "",
		}, this, opt_ || {});
		//prot.sendPlayerClanTag();
		//prot.sendPartyToken();
		//prot.sendServerToken();
		//prot.sendPlayerNick();
		//prot.sendPlayerSkinURL();
		this.sendPlayerData(0xb,  "lastSentClanTag", fake.tag);
		this.sendPlayerData(0xf,  "lastSentPartyToken", fake.partyToken);
		this.sendPlayerData(0x10, "lastSentServerToken", fake.serverToken);
		this.sendPlayerData(0xa,  "lastSentNick", fake.nick);
		this.sendPlayerData(0xc,  "lastSentSkinURL", fake.skinURL);
	};
	prot.sendPlayerData = function(code, last, value){
		var ok = this.sendBuffer(this.strToBuff(code, value)) === true;
		if (ok) this[last] = value;
		return ok;
	};
	prot.sendPlayerUpdate = function(opt_){
		var fake = Object.assign({
			"nick": "",
			"skinURL": "",
			"color": "#01d9cc",
			"playerColor": "#01d9cc",
		}, this, opt_ || {});
		var sNick = String(fake.nick || "");
		var sSkin = String(fake.skinURL || "");
		var sCol = String(fake.color || "");
		var sPCol = String(fake.playerColor || "");
		const bufsize = 13 + 2 * (sNick.length + sSkin.length + sCol.length + sPCol.length);
		var sndBuf = this.createView(bufsize);
		sndBuf.setUint8(0x0, 0x14);
		sndBuf.setUint32(0x1, fake.playerID || 0, !0x0);
		var bufidx = 0x5;
		addString(sNick);
		addString(sSkin);
		addString(sCol);
		addString(sPCol);
		var sent = this.sendBuffer(sndBuf) === true;
		function addString(value: string): void{
			for(var idx = 0; idx < value.length; idx ++){
				sndBuf.setUint16(bufidx, value.charCodeAt(idx), !0x0);
				bufidx += 2;
			}
			sndBuf.setUint16(bufidx, 0x0, !0x0);
			bufidx += 2;
		}
		my.log("sendPlayerUpdate"+
			" nick='"+ sNick +"'"+
			" skinURL='"+ sSkin +"'"+
			" color='"+ sCol +"'"+
			" playerColor='"+ sPCol +"'");
		return sent;
	};
	prot.sendPlayerPosition = function(playerX, playerY, playerMass){
		var sndBuf = this.createView(0x11);
		sndBuf.setUint8(0x0, 0x1e);
		sndBuf.setUint32(0x1, this.playerID || 0, !0x0);
		sndBuf.setInt32(0x5, playerX, !0x0);
		sndBuf.setInt32(0x9, playerY, !0x0);
		sndBuf.setUint32(0xd, playerMass, !0x0);
		return this.sendBuffer(sndBuf) === true;
	};

	// Send chat
	// [Caution] If playerID and nick do not correspond, it will be played on the receiving side
	prot.chatSend = function(message, opt_){
		var fake = Object.assign({
			"mcode": 0x65,		// 0x65: General, 0x66: Command
			"reciverID": 0,
		}, this, opt_ || {});
		var msg = fake.nick +': '+ message;
		var buf = this.createView(0xa + 2 * msg.length);
		buf.setUint8(0x0, 0x64);
		buf.setUint8(0x1, fake.mcode);
		buf.setUint32(0x2, fake.playerID || 0, !0x0);
		buf.setUint32(0x6, fake.reciverID, !0x0);
		for(var idx = 0; idx < msg.length; idx ++){
			buf.setUint16(0xa + 2 * idx, msg.charCodeAt(idx), !0x0);
		}// There is no character string termination
		return this.sendBuffer(buf) === true;
	};

	// =====  Legend Mod auxiliary processing  =====
	// Returns the argument if it is valid as the URL of the custom skin, otherwise returns the empty string
	prot.checkSkinURL = function(skinURL) {
		return /^https?:\/\/i\.(?:imgur|hizliresim)\.com\/\w{6,8}\.(?:jpg|jpeg|png)\??\d*$/i.test(skinURL) ? skinURL : '';
	};

	// Cache custom skins
	prot.cacheCustomSkin = function(nick, playerColor, skinURL){
		var skinID = ":party" === this.gameMode ? nick + playerColor : nick;
		if(! skinURL){
			delete this.customSkinsMap[skinID];
			return;
		}
		this.customSkinsMap[skinID] = skinURL;
		var order = this._skinOrder;
		if (order) {
			var curIdx = order.indexOf(skinURL);
			if (curIdx >= 0 && curIdx < order.length - 1) { order.splice(curIdx, 1); order.push(skinURL); }
		}
		var metaMap = this._skinMeta || (this._skinMeta = Object.create(null) as Record<string, LibLmSkinState>);
		var meta = Object.prototype.hasOwnProperty.call(metaMap, skinURL) ? metaMap[skinURL] : undefined;
		if (meta) {
			if (meta.state === 'loading' || meta.state === 'converting' || meta.state === 'ready') return;
			if (meta.state === 'failed' && (meta.attempts >= 3 || Date.now() < meta.nextRetryAt)) return;
		}
		this.loadSkin(this.customSkinsCache, skinURL);
	};
	prot.getCustomSkin = function(nick, playerColor) {
		var skinID = ":party" === this.gameMode ? nick + playerColor : nick;
		return Object.prototype.hasOwnProperty.call(this.customSkinsMap, skinID)
			? this.getCachedSkin(this.customSkinsCache, this.customSkinsMap[skinID]) : null;
	};
	function _lmMarkSkinFailed(meta: LibLmSkinState | undefined): void {
		if (!meta) return;
		meta.state = 'failed';
		meta.attempts++;
		meta.nextRetryAt = Date.now() + 30000;
	}
	function _lmEvictSkinKey(skinsCache: Record<string, HTMLImageElement>, metaMap: Record<string, LibLmSkinState>, old: string, queue?: string[]): void {
		var oldMeta = Object.prototype.hasOwnProperty.call(metaMap, old) ? metaMap[old] : undefined;
		if (oldMeta && typeof oldMeta._cancel === 'function') { try { oldMeta._cancel(); } catch (_cErr) { } oldMeta._cancel = undefined; }
		if (queue) {
			var qIdx = queue.indexOf(old);
			if (qIdx !== -1) queue.splice(qIdx, 1);
		}
		delete skinsCache[old];
		delete skinsCache[old + "_cached"];
		delete metaMap[old];
	}
	prot.loadSkin = function(skinsCache, skinURL) {
        var ogar = this;
        var connGen = ogar._connGen || 0;
        var metaMap = ogar._skinMeta || (ogar._skinMeta = Object.create(null) as Record<string, LibLmSkinState>);
        var prevMeta = Object.prototype.hasOwnProperty.call(metaMap, skinURL) ? metaMap[skinURL] : undefined;
        if (prevMeta && typeof prevMeta._cancel === 'function') { try { prevMeta._cancel(); } catch (_cPrev) { } prevMeta._cancel = undefined; }
        var meta: LibLmSkinState = prevMeta || { state: 'loading', attempts: 0, nextRetryAt: 0 };
        meta.state = 'loading';
        var attemptSeq = ++_lmSkinAttemptSeq;
        metaMap[skinURL] = meta;

        /* Enforce strict 300-skin ceiling: evict unreferenced oldest first, then oldest referenced LRU if still > 300 (#133 R4). */
        var order = ogar._skinOrder || (ogar._skinOrder = []);
        var existingIdx = order.indexOf(skinURL);
        if (existingIdx !== -1) order.splice(existingIdx, 1);
        order.push(skinURL);
        if (order.length > 300) {
            var inUse: Record<string, boolean> = Object.create(null) as Record<string, boolean>;
            for (var sid in ogar.customSkinsMap) inUse[ogar.customSkinsMap[sid]] = true;
            for (var oi = 0; oi < order.length && order.length > 300; oi++) {
                var old = order[oi];
                if (old === skinURL || inUse[old]) continue;
                _lmEvictSkinKey(skinsCache, metaMap, old, ogar.cacheQueue);
                order.splice(oi, 1);
                oi--;
            }
            for (var o2 = 0; o2 < order.length && order.length > 300; ) {
                var oldest = order[o2];
                if (oldest === skinURL) { o2++; continue; }
                _lmEvictSkinKey(skinsCache, metaMap, oldest, ogar.cacheQueue);
                order.splice(o2, 1);
            }
        }

        var img = new Image();
        skinsCache[skinURL] = img;
		img.crossOrigin = "Anonymous";
		var isCurrent = function (): boolean {
			return (ogar._connGen || 0) === connGen && skinsCache[skinURL] === img && metaMap[skinURL] === meta && meta._attempt === attemptSeq;
		};
		meta._attempt = attemptSeq;
		var rawSettled = false;
		var timer: ReturnType<typeof setTimeout> | null = setTimeout(function() {
			timer = null;
			if (rawSettled || !isCurrent()) return;
			rawSettled = true;
			img.onload = null;
			img.onerror = null;
			try { img.src = ''; } catch (_tErr) { }
			meta._cancel = undefined;
			if (meta.state === 'loading') _lmMarkSkinFailed(meta);
		}, 10000);
		meta._cancel = function (): void {
			rawSettled = true;
			if (timer) { clearTimeout(timer); timer = null; }
			img.onload = null;
			img.onerror = null;
			try { img.src = ''; } catch (_sErr) { }
		};
		img.onerror = function() {
			if (rawSettled) return;
			rawSettled = true;
			if (timer) { clearTimeout(timer); timer = null; }
			img.onload = null;
			img.onerror = null;
			if (!isCurrent()) return;
			_lmMarkSkinFailed(meta);
		};
		img.onload = function(){
			if (rawSettled) return;
			rawSettled = true;
			if (timer) { clearTimeout(timer); timer = null; }
			img.onload = null;
			img.onerror = null;
			if (!isCurrent()) return;
			if(img.complete && img.width > 0 && img.height > 0 && img.width <= 0x7d0 && img.height <= 0x7d0){
				/* Hold 'converting' until cacheSkin finishes valid canvas conversion (#133 R5/S5). */
				meta.state = 'converting';
				if (ogar.cacheQueue.indexOf(skinURL) === -1) ogar.cacheQueue.push(skinURL);
				if(!ogar._skinProcessing){
					ogar.cacheSkin(ogar.customSkinsCache);
				}
			} else {
				_lmMarkSkinFailed(meta);
			}
		};
		img.src = skinURL;
	};
	var _lmSkinAttemptSeq = 0;
	prot.cacheSkin = function(skinsCache){
		if (this._skinProcessing) return;
		this._skinProcessing = true;
		var selfLib = this;
		var connGen = this._connGen || 0;
		var targetCache = skinsCache || this.customSkinsCache;
		var metaMap = this._skinMeta;
		try {
			while (this.cacheQueue.length > 0) {
				var skinURL = this.cacheQueue.shift();
				if (!skinURL) continue;
				var meta = metaMap && Object.prototype.hasOwnProperty.call(metaMap, skinURL) ? metaMap[skinURL] : undefined;
				var rawImg = targetCache[skinURL];
				var rawAttempt = meta ? meta._attempt : undefined;
				if (!rawImg || !rawImg.width || !rawImg.height) {
					_lmMarkSkinFailed(meta);
					continue;
				}
				var canvas: HTMLCanvasElement | null = document.createElement("canvas");
				try {
					canvas.width = 0x200;
					canvas.height = 0x200;
					var skinCxt = canvas.getContext('2d');
					if (!skinCxt) {
						_lmMarkSkinFailed(meta);
						continue;
					}
					skinCxt.beginPath();
					skinCxt.arc(0x100, 0x100, 0x100, 0x0, 0x2 * Math.PI, !0x1);
					skinCxt.clip();
					skinCxt.drawImage(rawImg, 0x0, 0x0, 0x200, 0x200);
					var cachedImg = new Image();
					var dataUrl = canvas.toDataURL();
					(function (urlKey: string, m: LibLmSkinState | undefined, raw: HTMLImageElement, seq: number | undefined, outImg: HTMLImageElement): void {
						var settled = false;
						var convTimer: ReturnType<typeof setTimeout> | null = null;
						var finishConv = function (ok: boolean): void {
							if (settled) return;
							settled = true;
							if (convTimer) { clearTimeout(convTimer); convTimer = null; }
							outImg.onload = null;
							outImg.onerror = null;
							var alive = (selfLib._connGen || 0) === connGen && targetCache[urlKey] === raw && (!m || (metaMap && metaMap[urlKey] === m && m._attempt === seq));
							if (!alive) {
								if (targetCache[urlKey + "_cached"] === outImg) delete targetCache[urlKey + "_cached"];
								return;
							}
							if (ok && outImg.width > 0) {
								targetCache[urlKey + "_cached"] = outImg;
								if (m) m.state = 'ready';
							} else {
								if (targetCache[urlKey + "_cached"] === outImg) delete targetCache[urlKey + "_cached"];
								try { outImg.src = ''; } catch (_cErr) { }
								_lmMarkSkinFailed(m);
							}
						};
						convTimer = setTimeout(function () { convTimer = null; finishConv(false); }, 10000);
						if (m) {
							m._cancel = function (): void {
								settled = true;
								if (convTimer) { clearTimeout(convTimer); convTimer = null; }
								outImg.onload = null;
								outImg.onerror = null;
								try { outImg.src = ''; } catch (_c2) { }
							};
						}
						outImg.onload = function () { finishConv(true); };
						outImg.onerror = function () { finishConv(false); };
						outImg.src = dataUrl;
						if (outImg.complete && outImg.width > 0) finishConv(true);
					})(skinURL, meta, rawImg, rawAttempt, cachedImg);
				} catch (_convErr) {
					_lmMarkSkinFailed(meta);
				} finally {
					canvas = null;
				}
			}
		} finally {
			this._skinProcessing = false;
		}
	};
	prot.getCachedSkin = function(skinsCache, skinURL) {
		var key = skinURL + "_cached";
		var skinImg = Object.prototype.hasOwnProperty.call(skinsCache, key) ? skinsCache[key] : undefined;
		return skinImg && skinImg.complete && skinImg.width ? skinImg : null;
	};

	// =====  General-purpose communication processing  =====
	prot.flushData = function(){
		this._connGen = (this._connGen || 0) + 1;
		var mm = this._skinMeta;
		if (mm) {
			for (var k in mm) {
				var entry = mm[k];
				if (entry && typeof entry._cancel === 'function') { try { entry._cancel(); } catch (_fc) { } entry._cancel = undefined; }
			}
		}
		if (this.cacheQueue) this.cacheQueue.length = 0;
		this.playerID = 0;
		this.teamPlayers = [];
		this.parties = [];
		this.customSkinsMap = Object.create(null) as Record<string, string>;
		this.cacheQueue = [];
		this._skinProcessing = false;
		delete this.lastSentClanTag;
		delete this.lastSentPartyToken;
		delete this.lastSentServerToken;
		delete this.lastSentNick;
		delete this.lastSentSkinURL;
	};
	prot.strToBuff = function (code, value){
		var sVal = String(value || "");
		var sndBuf = prot.createView(1 + 2 * sVal.length);
        sndBuf.setUint8(0, code);
        for (var idx = 0; idx < sVal.length; idx ++){
            sndBuf.setUint16(1 + 2 * idx, sVal.charCodeAt(idx), !0x0);
        }// I do not want to output the terminating NULL character
        return sndBuf;
	};
	prot.sendBuffer = function(buf){
		if(! this.isConnected()){
			my.log("socket is not open");
			return false;
		}
		var payload = (buf.byteOffset === 0 && buf.byteLength === buf.buffer.byteLength)
			? buf.buffer
			: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
		try {
			this.socket!.send(payload);
			return true;
		} catch (_e) {
			return false;
		}
	};
	prot.createView = function(bufsize){
		return new DataView(new ArrayBuffer(bufsize));
	};
	prot.isConnected = function(){
		return Boolean(this.socket && this.socket.readyState === WebSocket.OPEN);
	};
	// =====  Other general-purpose processing  =====
	function loadScript(url: string, callback?: () => void): void{
		var script = document.createElement("script");
		script.type = "text/javascript";
		script.src = url;
		if(typeof callback !== 'undefined'){
			script.onload = callback;
		}
		document.head.appendChild(script);
	}
	function escapeHtml(e: string): string {
		return e.replace(/&/g, "&amp;")
			.replace(/</g, "&lt;")
			.replace(/>/g, "&gt;")
			.replace(/"/g, "&quot;")
			.replace(/'/g, "&#039;");
	}
