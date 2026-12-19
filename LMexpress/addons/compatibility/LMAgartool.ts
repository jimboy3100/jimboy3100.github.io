/*************
* Legend mod Project by Jimboy3100   email:jimboy3100@hotmail.com
* Universal Compatibility tools
* Semiversion 12h
*************/

//1.1
(function() {
    'use strict';

    interface At2oCfg {
        user_show: boolean;
        minimap_show: boolean;
        ogar_prefix: string;
        ogar_color: string;
        update_interval: number;
        tgar_prefix: string;
        tgar_color?: string;
        tgar_user: boolean;
        ogar_skinURL: string;
        chat_close: boolean;
        chat_unpause: boolean;
        chat_vcenter: boolean;
        chat_alt: boolean;
        chat_ctrlalt: boolean;
        chat_ctrl: boolean;
        chat_slim: boolean;
        chat_emoticon: boolean;
        chat_image: boolean;
        chat_video: boolean;
    }
    interface At2oStat {
        AgarToolVersion: number;
        AgarToolServer: string;
        minimapBalls: Record<string, unknown>;
        socketIoURL: string;
        minimapNickFont: string;
        minimapNickColor: string;
        minimapNickStrokeColor: string;
        minimapNickStrokeSize: number;
        minimapTop: number;
        minimapTeammatesSize: number;
        minimapOffsetX: number;
        minimapOffsetY?: number;
        chatColorNorm: string;
        chatColorCommand: string;
        mapSize: number;
        mapOffset: number;
        darkThemeHudCss: { color: string };
        darkThemeControllerCss: { color: string };
        messageBoxCss: Array<{ bottom: string }>;
        chatTableSlimCss: Array<{ "border-spacing": string }>;
        pi2: number;
        keyCodeEnter: number;
        keyCodeA: number;
        keyCodeR: number;
        keyCodeS: number;
        capture?: boolean;
        initialized?: boolean;
        ogar?: LibLmInstance | null;
        update_timerid?: number | null;
        alive?: boolean;
        obs_chat?: MutationObserver;
        chatIdx?: number;
    }
    interface At2oChatFlag {
        clear?: boolean;
        noClose?: boolean;
    }
    interface At2oMy {
        name: string;
        log(msg: string): void;
        tool_symbol: string;
        pre_loop_timeout?: number;
        capture_start(): void;
        capture_end(): void;
        capture_init(): void;
        update(): void;
        config(): void;
        config_init(): void;
        config_cancel(): void;
        config_apply(): void;
        document_keydown(event: KeyboardEvent): false | undefined;
        chatSend(flg_?: At2oChatFlag): boolean;
        chatClose(): void;
        chatCancel(event: Event): false;
        chatObserver_start(): void;
        chatObserver_stop(): void;
        chatParse_imgRe: RegExp;
        chatParse_videoRe: RegExp;
        chatParse_emoticon: Record<string, string>;
        chatParse(msg: string): string;
        isConnected(): WebSocket | boolean | null | undefined;
        ogarAlive(alive: boolean): void;
        ogarReposition(): void;
        tgarChatAdd(ev: LibLmChatEvent): void;
        tgarMinimapUpdate(): void;
        tgarIsAlive(): boolean;
        ogarGetMapSize(): number;
        ogarGetMapOffset(): number;
        cfg_save(): Partial<At2oCfg>;
        cfg_load(cfg_new: Partial<At2oCfg>): void;
        storage_getValue(name: string, defval_: string): string;
        storage_setValue(name: string, value: string): void;
    }
    interface AgarToolGlobal {
        settings?: { checkboxes?: { darkTheme?: boolean } };
        stopMovement?: boolean;
        realPlayerX: number;
        realPlayerY: number;
        isAlive: boolean;
    }
    interface At2oWindow {
        AgarTool?: AgarToolGlobal;
        lib_ogar?: LibLmApi;
        at2o?: { my: At2oMy; stat: At2oStat; cfg: At2oCfg };
        writeChatMessage?: unknown;
        emojiHandler?: Array<{ emojioneArea: { getText(): string; setText(text: string): void } }>;
        ogario?: { mapSize: number; mapOffset: number };
        localStorage: Storage;
    }

    var global = (window.unsafeWindow || window) as unknown as At2oWindow;
    var my = {
        "name": "Agario Tool -> Legend Mod",
        "log": function(msg: string){ console.log(this.name + ":"+ msg); },
        "tool_symbol": "L.M"
    } as At2oMy;
    var stat: At2oStat = {
        "AgarToolVersion": 5,
        "AgarToolServer": "wss://minimap.agartool.io:9000",
        minimapBalls: {},
        "socketIoURL": "https://jimboy3100.github.io/LMexpress/addons/compatibility/socket-io.min.js",
        // ---- Legend Mod settings  -----
        "minimapNickFont": "700 11px Ubuntu",
        "minimapNickColor": "#ffffff",
        "minimapNickStrokeColor": "#000000",
        "minimapNickStrokeSize": 0x2,
        "minimapTop": 0x18,
        "minimapTeammatesSize": 5.5,
        //"minimapTeammatesColor": "#F03A17",
        //"minimapOffsetX": 0.5,
        //"minimapOffsetY": 0x18 + 9.5, // miniMapTop + 9.5
        "minimapOffsetX": 71,
		"chatColorNorm": "#FFFF00",
		"chatColorCommand": "#FF4400",
        // -----  for Legend Mod Ver.4  ----
        "mapSize": 14142, // ogario.mapSize,
        "mapOffset": 7071, // ogario.mapOffset,
        // -----  style  -----
		"darkThemeHudCss": {"color": "#C0C0C0"},
		"darkThemeControllerCss": {"color": "#E0E0E0"},
        "messageBoxCss": [{"bottom":"13px"},{"bottom": "40%"}],
		"chatTableSlimCss": [{"border-spacing":"0 8px"},{"border-spacing":"0 2px"}],
        // -----  other  -----
        "pi2": 0x2 * Math.PI,
        "keyCodeEnter": 13, // Enter
        "keyCodeA": 65, // 'A'
        "keyCodeR": 82, // 'R'
        "keyCodeS": 83, // 'S'
    };
    var cfg = {} as At2oCfg, cfg_org: At2oCfg = {
        "user_show": true,
        "minimap_show": true,
        "ogar_prefix": "L.M",
        "ogar_color": "#8C81C7",
        "update_interval": 1000,
        "tgar_prefix": "ⓐ",
        "tgar_user": true,
        "ogar_skinURL": "",
        "chat_close": false,
        "chat_unpause": true,
        "chat_vcenter": false,
        "chat_alt": true,
        "chat_ctrlalt": true,
        "chat_ctrl": true,
		"chat_slim": false,
		"chat_emoticon": true,
		"chat_image": true,
		"chat_video": false,
    };
    var preLoopTries = 0;
    var preLoopTimer: ReturnType<typeof setTimeout> | null = null;
    function pre_loop(): void{
        preLoopTries++;
        // At this point jQuery can not be used
        if(! document.getElementById("chatMessagesContainer")
				|| ! document.getElementById("settingsButton")
				|| ! global.AgarTool
				|| ! global.AgarTool.settings
				|| ! global.AgarTool.settings.checkboxes){
            if (preLoopTries >= 90) return;
            my.pre_loop_timeout = Math.min(2000, (my.pre_loop_timeout || 500) + 500);
            preLoopTimer = setTimeout(pre_loop, my.pre_loop_timeout);
            my.log("wait for AgarTool load");
            return;
        }
		loadScript("https://jimboy3100.github.io/LMexpress/addons/compatibility/libLM.user.js", initialize);
    }
    window.addEventListener('pagehide', function(ev: PageTransitionEvent){
        if (!ev.persisted && preLoopTimer) { clearTimeout(preLoopTimer); preLoopTimer = null; }
    });
    pre_loop();

    function _parseStoredCfg(): Partial<At2oCfg> {
        try {
            var parsed = JSON.parse(my.storage_getValue("config", '{}')) as unknown;
            return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed as Partial<At2oCfg> : {};
        } catch (_e) {
            return {};
        }
    }
    function _clampUpdateInterval(rawVal: unknown): number {
        var n = Number(rawVal);
        return (Number.isFinite(n) && n >= 100) ? Math.min(30000, Math.round(n)) : cfg_org.update_interval;
    }

    function initialize(): void{
		if (stat.initialized || (global as unknown as { __at2oLoaded?: boolean }).__at2oLoaded) return;
		(global as unknown as { __at2oLoaded?: boolean }).__at2oLoaded = true;
		$.extend(cfg, cfg_org, _parseStoredCfg());
		cfg.update_interval = _clampUpdateInterval(cfg.update_interval);
        global.at2o = {my:my, stat:stat, cfg:cfg};
        var local_style = '';
        local_style += '#at2o-hud {';
        local_style +=     ' font-size: 80%; pointer-events: auto;';
        local_style += '}';
        local_style += '#at2o-hud * {';
        local_style +=     ' user-select: auto!important;';
        local_style += '}';
        local_style += '#at2o-cfg-dlg {';
        //local_style +=     ' border-radius:0; font-size: 80%; padding: 2px 10px; position: fixed;';
        //local_style +=     ' pointer-events: auto; background-color: rgba(32,32,32,0.4); color: #ffffff;';
        //local_style +=     ' overflow: hidden;';
        local_style += '}';
        local_style += '#at2o-cfg-dlg * {';
        local_style +=     ' width: auto; user-select: auto!important; pointer-events: auto;';
		//local_style +=     ' position: relative; float: initial;';
		//local_style +=     ' display: run-in;'; // NG
		local_style += '}';
		local_style += '#at2o-cfg-dlg input {';
		//local_style +=     ' background-color: rgba(0,0,0,0.4); color: #ffffff;';
		local_style += '}';
		local_style += '.at2o-emoticon {';
		local_style +=     ' width: 1.25em; height: auto; vertical-align: middle;';
		local_style += '}';
		$("head").append('<style>\n'+ local_style +'\n</style>');
		$("#messageTempContainer").append(''+
			'<div id="at2o-hud">'+
				'<div id="at2o-top5" style="padding-left: 1em;"></div>'+
			'</div>');
		$("#connect").after(''+
			'<div id="at2o-controller">Universal:'+
			  '<span id="at2o-capture"><img src="https://jimboy3100.github.io/LMexpress/assets/icons/icon16.png" alt="icon16.png"></span>'+
			  '<span id="at2o-config">⚙</span>'+
			'</div>');
		try{
			if(global.AgarTool && global.AgarTool.settings && global.AgarTool.settings.checkboxes && global.AgarTool.settings.checkboxes.darkTheme){
				$("#at2o-hud").css(stat.darkThemeHudCss);
				//$("#at2o-controller").css(stat.darkThemeControllerCss);
			}
		}catch(e){}
		// Prevent mouse click from propagating
		$("#at2o-controller").mousedown(function(){ return false;});
		$("#at2o-capture").click(function(){
			my.log("capture_click");
			if(!stat.capture){
				my.capture_start();
			}else{
				my.capture_end();
			}
		});
		$("#at2o-config").click(my.config);
		my.config_apply();
		// --- Reconnect ---
		//$("#settingsButton").after(''+	// $("#connect").before
		$("#server").css("width", "100px"); //added
		$("#server").after(''+
			'<button id="at2o-reconnect" class="btn btn-primary"'+
			' style="float:left;">🎲</button>'+
			'').css('width', '50%');
        $("#at2o-reconnect").click(function(){
			my.log("reconnect_click");
	        if(MC && MC.reconnect){
				MC.reconnect();
			}
		});
		// --- chat close ---
		if(cfg.chat_close && !document.getElementById('at2o-menu-chat-close')){
			$("#message-menu").append('<a href="#" id="at2o-menu-chat-close" style="float:right;">X</a>');
			$("#at2o-menu-chat-close").click(function(){
				my.chatClose();
			});
		}
		stat.initialized = true;
		$(".emojionearea-button").before(''+
			'<div style="position: absolute;right: 30px;top:4px;">'+
				'<span id="at2o-chat-close" title="emergency close">✕</span>'+
				'&nbsp;'+
				'<span id="at2o-chat-send" title="Send to Legend Mod">L.M</span>'+
			'</div>');
		$("#at2o-chat-send").mousedown(function(){
			my.chatSend({"clear": true});
		});
		$("#at2o-chat-close").mousedown(function(event: Event){
			my.chatClose();
			return my.chatCancel(event);
		});
	}
	var minimapClearedOnce = false;
	my.capture_start = function(){
		if (stat.ogar || stat.update_timerid != null) {
			my.capture_end();
		}
		if (!global.lib_ogar || typeof global.lib_ogar.create !== 'function') {
			my.log('lib_ogar not available');
			return;
		}
		if($("#at2o-minimap").length){
			$("#at2o-minimap").show();
		}else{
			my.capture_init();
		}
		minimapClearedOnce = false;
		// Connection
		let tgar_prefix = (cfg.ogar_skinURL ? "" : cfg.tgar_prefix);
		var opt: LibLmConnectOptions = {
			"tag": $('#tag').val() as string,
			"nick": tgar_prefix + ($('#nick').val() as string),
			"serverToken": $('#server').val() as string,
			"skinURL": cfg.ogar_skinURL,
		};
		var ogar = global.lib_ogar.create(opt);
		stat.ogar = ogar;
		ogar.onchat = function(ev: LibLmChatEvent){
			my.tgarChatAdd(ev);
		};
		stat.capture = true;
		/* "connected" only once this capture's socket is open; until then the button shows it is
		 * connecting, and a socket that closes first puts it back to disconnected (#133 G5). One that
		 * closes later ends the capture too: it showed "connected" and sent to the closed socket on
		 * every update ("socket is not open" each second) */
		var markConnected = function(): void {
			if (stat.ogar !== ogar || !stat.capture) return;
			$("#at2o-capture").removeClass("disconnected connecting").addClass("connected").text('🔙');
		};
		var sock = ogar.socket;
		if (sock && typeof sock.addEventListener === 'function') {
			sock.addEventListener('close', function(){
				if (stat.ogar === ogar && stat.capture) my.capture_end();
			});
		}
		if (sock && sock.readyState === 1) markConnected();
		else if (sock && typeof sock.addEventListener === 'function') {
			$("#at2o-capture").removeClass("disconnected connected").addClass("connecting").text('…');
			sock.addEventListener('open', markConnected);
		} else markConnected();
        stat.update_timerid = setInterval(my.update, _clampUpdateInterval(cfg.update_interval));
    };
    my.capture_end = function(){
        stat.capture = false;
        $("#at2o-capture").removeClass("connected connecting").addClass("disconnected")
            .html('<img src="https://jimboy3100.github.io/LMexpress/assets/icons/icon16.png" alt="icon16.png">');
        if (stat.update_timerid != null) clearInterval(stat.update_timerid);
        stat.update_timerid = null;
        $('#at2o-top5').html('');
        $("#at2o-minimap").hide();
        if (stat.ogar) {
            stat.ogar.disconnect();
            stat.ogar = null;
        }
        minimapClearedOnce = false;
    };
    my.capture_init = function(){
        //$("#message-menu").append('<a href="#" id="at2o-message" style="float:right;">'+ my.tool_symbol +'</a>');
        //$("#at2o-message").click(my.chatSend);
        // minimap
        var minimap = $("#minimap");
        /* its CSS size: once drawn, the backing store (the attributes) is at the screen's pixel ratio */
        var minimapEl = minimap[0] as HTMLCanvasElement | undefined;
        var minimapWidth = (minimapEl && parseFloat(minimapEl.style.width)) || Number(minimap.attr('width'));
        var minimapHeight = (minimapEl && parseFloat(minimapEl.style.height)) || Number(minimap.attr('height'));
		minimap.before('<canvas id="at2o-minimap"'+
			' style="position: absolute;bottom: 0px;right: 0px;"'+
			' width="'+ minimapWidth +'" height="'+ minimapHeight +'">');
        //stat.minimapOffsetX = stat.minimapOffsetY + minimapHeight - minimapWidth;
    };
    my.update = function(){
        var tgarAlive = my.tgarIsAlive();
        if(tgarAlive != stat.alive){
            my.ogarAlive(tgarAlive);
        }
        if(stat.alive){
            my.ogarReposition();
        }
        my.tgarMinimapUpdate();
    };

    // -----  Configuration  -----
    my.config = function(){
        my.log("config_click2");
        if(!($('#at2o-cfg-start').length)){
            my.config_init();
        }
        my.cfg_load(cfg);
        //$("#at2o-cfg-dlg").show();
        //$("#overlays").show();
    };
    my.config_init = function(){
        //$("#overlays").append('<div id="at2o-cfg-dlg"'+
        $("#at2o-controller").after(''+
			'<hr id="at2o-cfg-start" />'+ my.name+ '<br/>'+
			''+
            '&nbsp;&nbsp;&nbsp;Update frequency [milliseconds]:<input type="text" data-at2o-config="update_interval" style="width:6em;"/>'+
            '<br/>Legend Mod Obtained from'+
            '<br/>&nbsp;<label><input type="checkbox" data-at2o-config="user_show"/>user list</label>'+
            '<br/>&nbsp;<label><input type="checkbox" data-at2o-config="minimap_show"/>minimap</label>'+
              '&nbsp;Prefix:<input type="text" data-at2o-config="ogar_prefix" style="width:4em;"/>'+
              '&nbsp;&nbsp;color:<input type="text" data-at2o-config="ogar_color" style="width:6em;"/>'+
            //    '<span class="input-group-addon"><i id="tgar_color" style="background-color: rgb(0, 0, 0);"></i></span>'+
            '<br/>Sent to Legend Mod'+
            '<br/>&nbsp;<label><input type="checkbox" data-at2o-config="tgar_user"/>user info</label>'+
              '&nbsp;Prefix:<input type="text" data-at2o-config="tgar_prefix" style="width:4em;"/>'+
              '<br/>&nbsp;skin:<input type="text" data-at2o-config="ogar_skinURL" style="width:20em;"/>'+
            '<br/>Chat option'+
              '<br/>&nbsp;<label><input type="checkbox" data-at2o-config="chat_close"/>close</label>'+
                '&nbsp;<label><input type="checkbox" data-at2o-config="chat_unpause"/>unpause</label>'+
                '&nbsp;<label><input type="checkbox" data-at2o-config="chat_vcenter"/>vcenter</label>'+
                '&nbsp;<label><input type="checkbox" data-at2o-config="chat_slim"/>slim</label>'+
              '<br/>&nbsp;<label><input type="checkbox" data-at2o-config="chat_emoticon"/>emoticon</label>'+
                '&nbsp;<label><input type="checkbox" data-at2o-config="chat_image"/>image</label>'+
                '&nbsp;<label><input type="checkbox" data-at2o-config="chat_video"/>video</label>'+
			  '<br/>&nbsp;<label><input type="checkbox" data-at2o-config="chat_alt"/>Alt→T</label>'+
                '&nbsp;<label><input type="checkbox" data-at2o-config="chat_ctrlalt"/>Ctrl+Alt→O+T</label>'+
                '&nbsp;<label><input type="checkbox" data-at2o-config="chat_ctrl"/>Ctrl→Close</label>'+
            '<br/>&nbsp;&nbsp;* Changes will be reflected after restart'+
			''+
			'<br/>'+
              '&nbsp;<span id="at2o-cfg-default" class="btn btn-primary">DEFAULT</span>'+
              '&nbsp;<span id="at2o-cfg-ok" class="btn btn-success">OK</span>'+
              '&nbsp;<span id="at2o-cfg-cancel" class="btn btn-danger">CANCEL</span>'+
			''+
		    '<hr id="at2o-cfg-end" />');
		//$("#at2o-cfg-dlg").mousedown(function(event){ return false;});
        $("#at2o-cfg-default").click(function(){
            my.cfg_load(cfg_org);
        });
        $("#at2o-cfg-ok").click(function(){
			cfg = my.cfg_save() as At2oCfg;
			cfg.update_interval = _clampUpdateInterval(cfg.update_interval);
			my.storage_setValue("config", JSON.stringify(cfg));
			my.config_cancel();
			my.config_apply();
		});
		$("#at2o-cfg-cancel").click(function(){
			my.config_cancel();
		});
		my.config_cancel = function(){
			//$("#overlays").hide();
			//$("#at2o-cfg-dlg").hide();
			let elem: ChildNode | null = $("#at2o-cfg-start").get(0) || null;
			if (!elem || !elem.parentNode) return;
			let elemParent = elem.parentNode;
			let delList: ChildNode[] = [elem];
			for(;;){
				elem = elem.nextSibling;
				if(!elem){
					return;
				}
				delList.push(elem);
				if((elem as Element).id == "at2o-cfg-end"){
					delList.forEach(function(elemDel){
						elemParent.removeChild(elemDel);
					});
					return;
				}
			}
		};
		//$("#tgar_color").colorpicker({'format': 'hex'}).on('changeColor.colorpicker', function(event){
		//    var id = event.target.id;
		//    $('[data-at2o-config="'+ id +'"]').val(event.color.toHex());
		//    event.target.style.backgroundColor = event.color.toRGB();
		//});
	};
	my.config_apply = function(){
		if(!cfg.tgar_user && stat.ogar){
			try { stat.ogar.sendPlayerPosition(0, 0, 0); } catch (_ePos) { }
		}
		$(".enterChatMsg").css(stat.messageBoxCss[cfg.chat_vcenter ? 1: 0]);
		$("#messageTableComplete, #messageTableTemp")
			.css(stat.chatTableSlimCss[cfg.chat_slim ? 1 : 0]);
		if(cfg.chat_slim){
			my.chatObserver_start();
		}else{
			my.chatObserver_stop();
		}
	};

    // -----  chat  -----
	my.document_keydown = function(event: KeyboardEvent){
		if(! stat.initialized){
			return false;
		}
		var modify = (event.altKey ? "a" : "")+
			(event.ctrlKey ? "c" : "")+
			(event.metaKey ? "m" : "")+
			(event.shiftKey ? "s" : "");
		//my.log("keydown which="+ event.which +", modify="+ modify);
		if(event.which != stat.keyCodeEnter || !global.writeChatMessage){
			return;
		}
		if(event.keyCode === stat.keyCodeEnter){
			if(modify === "a" && cfg.chat_alt){
				/* Only clear unsent draft when chatSend confirmed delivery (#133 R6). */
				if (my.chatSend()) return my.chatCancel(event);
				event.preventDefault();
				event.stopPropagation();
				return false;
			}else if(modify === "ac" && cfg.chat_ctrlalt){
				//my.chatSend({"tgar":true});
				//return false;
				my.chatSend({"noClose": true});
				return;
			}else if(modify === "c" && cfg.chat_ctrl){
				my.chatClose();
				return my.chatCancel(event);
			}
		}
		return; // Pass the processing to another handler
	};
		document.addEventListener('keydown', my.document_keydown, true);
		window.addEventListener('pagehide', function (ev: PageTransitionEvent) {
			if (!ev.persisted) {
				if (stat.update_timerid != null) { clearInterval(stat.update_timerid); stat.update_timerid = null; }
				document.removeEventListener('keydown', my.document_keydown, true);
			}
		});
	my.chatSend = function(flg_?: At2oChatFlag): boolean {
		var flg: At2oChatFlag = flg_ || {};
		if(! my.isConnected()){
			return false;
		}
		var handler = global.emojiHandler && global.emojiHandler[0] && global.emojiHandler[0].emojioneArea;
		var msg = handler ? String(handler.getText() || '') : '';
		var accepted = false;
		if(msg.length && stat.ogar){
			accepted = stat.ogar.chatSend('[Legend Mod/Agar tool]' + msg) !== false;
		}
		if(!accepted){
			return false;
		}
		if(flg.clear && handler){
			handler.setText("");
		}
		if(! flg.noClose){
			$("#chatInputHolder").hide();
		}
		return true;
	};
	my.chatClose = function(){
		$("#chatInputHolder").hide();
		if(cfg.chat_unpause && global.AgarTool && global.AgarTool.stopMovement){
			global.AgarTool.stopMovement = false;
		}
	};
	my.chatCancel = function(event: Event){
		var handler = global.emojiHandler && global.emojiHandler[0] && global.emojiHandler[0].emojioneArea;
		if (handler) handler.setText("");
		event.preventDefault();
		event.stopPropagation();
		return false;
	};
	var obsChatGen = 0;
	var obsRetryTimer: ReturnType<typeof setTimeout> | null = null;
	my.chatObserver_start = function(){
		if(stat.obs_chat){
			return;
		}
		var myGen = ++obsChatGen;
		var obs = new MutationObserver((mutations: MutationRecord[]) => {
			if (obs !== stat.obs_chat || myGen !== obsChatGen) return;
			my.log("hist changed");
			mutations.forEach((mutation) => {
				for(let node of mutation.addedNodes){
					$(node).css('height', '');
				}
			});
		});
		stat.obs_chat = obs;
		$("#messageTableComplete, #messageTableTemp")
			.each(function(this: HTMLTableElement){
			var table = this;
			obs.observe(table, {"childList": true});
			var tries = 0;
			do_observe();
			function do_observe(): void{
				if (obs !== stat.obs_chat || myGen !== obsChatGen || !table.isConnected) return;
				if(table.tBodies.length == 0){
					if (++tries < 20) obsRetryTimer = setTimeout(do_observe, 500);
				}else{
					let tbody = table.tBodies[0];
					obs.observe(tbody, {"childList": true});
					$(tbody).children("tr").css('height', '');
				}
			}
		});
	};
	my.chatObserver_stop = function(){
		obsChatGen++;
		if (obsRetryTimer) { clearTimeout(obsRetryTimer); obsRetryTimer = null; }
		if(stat.obs_chat){
			stat.obs_chat.disconnect();
			delete stat.obs_chat;
		}
	};
	my.chatParse_imgRe = /\[img\](https?:\/\/i\.(?:imgur|hizliresim)\.com\/\w{6,8}\.(?:jpg|jpeg|png|gif)\??\d*)\[\/img\]/i;
	my.chatParse_videoRe = /\[yt\]([\w-]{11})\[\/yt\]/i;
	my.chatParse_emoticon = {
		':)': "smile.svg",
		';)': "wink.svg",
		'=)': "smirk.svg",
		':D': "grin.svg",
		'X-D': "xgrin.svg",
		'=D': "joy.svg",
		':(': "sad.svg",
		';(': "cry.svg",
		':P': "tongue.svg",
		';P': "tonguew.svg",
		':*': "kiss.svg",
		'$)': 'smileh.svg',
		'<3': "heart.svg",
		'8=)': "cool.svg",
		':o': "astonished.svg",
		'(:|': "sweat.svg",
		':|': "neutral.svg",
		':\\': "unamused.svg",
		':@': "pouting.svg",
		'|-)': "sleep.svg",
		'^_^': "relaxed.svg",
		'-_-': 'expressionless.svg',
		'$_$': "money.svg",
		'O:)': "angel.svg",
		'3:)': 'devil.svg',
		'(poop)': 'poo.svg',
		'(fuck)': "finger.svg",
		'(clap)': 'clap.svg',
		'(ok)': "ok.svg",
		'(victory)': 'victory.svg',
		'(y)': "thumb.svg",
		'(n)': 'thumbd.svg'
	};
	my.chatParse = function(msg: string){
		var imgRs = my.chatParse_imgRe.exec(msg);
		if(imgRs){
			if(cfg.chat_image){
				return '<img src="' + imgRs[1] + '" style="width:100%;border:none;">';
			}else{
				return "[IMG]";
			}
		}
		var videoRs = my.chatParse_videoRe.exec(msg);
		if(videoRs){
			if(cfg.chat_video){
				return '<iframe width="100%" style="aspect-ratio:16/9;border:0;" src="https://www.youtube.com/embed/'+
					videoRs[1] + '?autoplay=1&amp;rel=0&amp;playsinline=1" title="YouTube video player" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen loading="lazy" frameborder="0"></iframe>';
			}else{
				return "[VIDEO]";
			}
		}
		msg = escapeHtml(msg);
		if(cfg.chat_emoticon){
			msg = msg.replace(/\&lt\;3/g, '<3')
				.replace(/(&(?:#x?[0-9a-fA-F]+|[a-zA-Z]+);|O\:\)|3\:\)|8\=\)|\:\)|\;\)|\=\)|\:D|X\-D|\=D|\:\(|\;\(|\:P|\;P|\:\*|\$\)|\<3|\:o|\(\:\||\:\||\:\\|\:\@|\|\-\)|\^\_\^|\-\_\-|\$\_\$|\(poop\)|\(fuck\)|\(clap\)|\(ok\)|\(victory\)|\(y\)|\(n\))/g,
					function(match: string) {
						/* an entity of escapeHtml (&quot; &#039;) is kept whole: its ";" is not a wink */
						if (match.charAt(0) === '&') return match;
						return '<img src="https://www.legendmod.ml/LMexpress/assets/icons/emoticons/' + my.chatParse_emoticon[match] + '" alt="' + match + '" class="at2o-emoticon">';
			});
		}
		return msg;
	};

	// =====  Legend Mod communication processing / connection  =====
	my.isConnected = function(){
		return	stat.ogar && stat.ogar.isConnected();
	};
	// =====  Agar Tool communication processing / processing  =====
	my.ogarAlive = function(alive: boolean){
		stat.alive = alive;
		if(cfg.tgar_user){
			//my.log("alive -> "+ stat.alive +" name="+ cfg.ogar_prefix + stat.nick);
			if(stat.alive){
			//	stat.alive = my.sendMinimapServerCommand({
			//		name: "alive",
			//		playerName: cfg.ogar_prefix + stat.nick
			//	});
			//	//my.log("alive >>"+ stat.alive);
			}else{
			//	my.sendMinimapServerCommand({
			//		name: "dead"
			//	});
				stat.ogar!.sendPlayerPosition(0, 0, 0);
			}
		}
	};
	my.ogarReposition = function(){
		if(!cfg.tgar_user || !stat.ogar || !global.AgarTool){
			return;
		}
		stat.ogar.sendPlayerPosition(global.AgarTool.realPlayerX, global.AgarTool.realPlayerY, 1);
	};

    // =====  Legend Mod Processing  ======
    my.tgarChatAdd = function(ev: LibLmChatEvent){
		stat.chatIdx = (stat.chatIdx ? stat.chatIdx + 1 : 1);
		let chatID = "at2o-chat-"+ stat.chatIdx;
		let chatBorderColor = (ev.isCommand ? stat.chatColorCommand : stat.chatColorNorm);
		let trStyle = 'color:#FFF;background-color:rgba(0,0,0,0.4);';
		if(! cfg.chat_slim){
			trStyle = 'height:40px;'+ trStyle;
		}

		if (ev.message.includes("Welcome! You are connected to the OGARio")){
		if ($("#at2o-controller").hasClass("OnceUsed")==false){
		ev.message="[SERVER]: Agar Tool and Legend Mod connected. Use L.M button on chat box to send to Legend Mod";
		$("#at2o-controller").addClass("OnceUsed");
		}
		else{
		ev.message="Applying changes to communication...";
		}
		}
//		ev.message='[Legend Mod/Agar tools]'+ev.message;
		let msg = my.chatParse(ev.message);
		let htmlTd = '<td style="padding-left:8px;padding-right:8px">'
			+ '<b><span class="playerNameInMsg">' + escapeHtml(ev.nick)
			+ '</span></b></td>'
			+ '<td style="border-left: solid '+ chatBorderColor
				+';padding-left: 8px;padding-right:8px;'
				+'vertical-align:middle;width:260px;max-width:260px;'
				+'word-wrap: break-word;">'
				+ msg + '</td>';
		let htmlTmp = '<tr id="' + chatID + '" style="'+ trStyle +'">'
			+ htmlTd +'</tr>';
		let htmlCmp = '<tr style="'+ trStyle +'">'
			+ htmlTd +'</tr>';
		$("#messageTableTemp").append(htmlTmp);
		$("#messageTableComplete").append(htmlCmp);
		/* the full history keeps the last 200 lines (it grew for the whole session) */
		$("#messageTableComplete tr").slice(0, -200).remove();
		var msgCont = document.getElementById("messageCompleteContainer");
		if (msgCont) {
			var scrollTop = msgCont.scrollHeight - ($("#messageCompleteContainer").height() || 0);
			msgCont.scrollTop = scrollTop;
			$("#messageCompleteContainer").perfectScrollbar("update");
		}
		setTimeout(function(){
			$("#" + chatID).fadeOut(100, function(){
				$("#" + chatID).remove();
			});
		}, 5e3);
    };
    my.tgarMinimapUpdate = function(){
		let ogar = stat.ogar;
		if(! ogar){
			return;
		}
		let players = ogar.getPlayerList();
		if (cfg.user_show) {
			var user_txt = players.length === 0 ? "no tgar user" : players.map(function(player) {
				return player.mass + " " + escapeHtml(player.nick);
			}).join('<br/>');
			$('#at2o-top5').html(user_txt);
		} else {
			$('#at2o-top5').html('');
		}
		var minimap_elem = document.getElementById("at2o-minimap") as HTMLCanvasElement | null;
		if (!minimap_elem) return;
		var minimapWidth = minimap_elem.width;
		var minimapHeight = minimap_elem.height;
		if (!(Number.isFinite(minimapWidth) && minimapWidth > 0 && Number.isFinite(minimapHeight) && minimapHeight > 0)) return;
		var ctx = minimap_elem.getContext('2d');
		if (!ctx) return;
		if (!cfg.minimap_show) {
			if (!minimapClearedOnce) {
				ctx.clearRect(0, 0, minimapWidth, minimapHeight);
				minimapClearedOnce = true;
			}
			return;
		}
		minimapClearedOnce = false;
		var minimapMulti = (minimapWidth - 0x12) / my.ogarGetMapSize();
		var mapOffset = my.ogarGetMapOffset();
		stat.minimapOffsetX = 0x12 / 2;
		stat.minimapOffsetY = stat.minimapOffsetX + (minimapHeight - minimapWidth);
		var mapOffsetX = stat.minimapOffsetX;
		var mapOffsetY = stat.minimapOffsetY;
		var mapOffsetT = -(0x2 * stat.minimapTeammatesSize + 2);
		ctx.clearRect(0, 0, minimapWidth, minimapHeight);
		ctx.font = stat.minimapNickFont;
		for(let idx = 0; idx < players.length; idx++){
			var player = players[idx];
			var name = cfg.ogar_prefix + player.nick;
			var mapX = (player.x + mapOffset) * minimapMulti + mapOffsetX;
			var mapY = (player.y + mapOffset) * minimapMulti + mapOffsetY;
			ctx.textAlign = 'center';
			ctx.lineWidth = stat.minimapNickStrokeSize;
			ctx.strokeStyle = stat.minimapNickStrokeColor;
			ctx.strokeText(name, mapX, mapY + mapOffsetT);
			ctx.fillStyle = cfg.tgar_color || '#ffffff';
			ctx.fillText(name, mapX, mapY + mapOffsetT);
			ctx.beginPath();
			ctx.arc(mapX, mapY, stat.minimapTeammatesSize, 0x0, stat.pi2, !0x1);
			ctx.closePath();
			ctx.fillStyle = player.color;
			ctx.fill();
		}
	};
	// --- for Agar Tool ----
	my.tgarIsAlive = function(){
		return global.AgarTool ? global.AgarTool.isAlive : false;
	};
	my.ogarGetMapSize = function(){
		return global.ogario ? global.ogario.mapSize : stat.mapSize;
	};
	my.ogarGetMapOffset = function(){
		return global.ogario ? global.ogario.mapOffset : stat.mapOffset;
	};

	// =====  Other processing ======
	my.cfg_save = function(): Partial<At2oCfg>{
		var cfg_new: Record<string, string | boolean> = {};
		$('[data-at2o-config]').each(function(this: HTMLElement){
			var elem = $(this);
			var type = elem.prop('type');
			var name = elem.attr('data-at2o-config');
			var value: string | boolean;
			if(type === "checkbox"){
				value = Boolean(elem.prop('checked'));
			}else{
				value = String($(this).val() || '');
			}
			if(name) cfg_new[name] = value;
		});
		return cfg_new as Partial<At2oCfg>;
	};
	my.cfg_load = function(cfg_new: Partial<At2oCfg>){
		var raw = cfg_new as Record<string, string | number | boolean | undefined>;
		$('[data-at2o-config]').each(function(this: HTMLElement){
			var elem = $(this);
			var type = elem.prop('type');
			var name = elem.attr('data-at2o-config');
			if(name && Object.prototype.hasOwnProperty.call(raw, name)){
				var value = raw[name];
				if(type === "checkbox"){
					elem.prop('checked', Boolean(value));
				}else{
					$(this).val(value !== undefined ? String(value) : '');
				}
			}
		});
	};
	my.storage_getValue = function(name: string, defval_: string){
		try {
			return global.localStorage[my.name +"_"+ name] || defval_;
		} catch (_e) {
			return defval_;
		}
	};
	my.storage_setValue = function(name: string, value: string){
		try {
			global.localStorage[my.name +"_"+ name] = value;
		} catch (_e) { }
	};

	function loadScript(url: string, callback?: () => void): void{
		var script = document.createElement("script");
		script.type = "text/javascript";
		script.src = url;
		if(typeof callback !== 'undefined'){
			script.onload = callback;
		}
		script.onerror = function(){
			my.log('Failed to load dependency: ' + url);
		};
		(document.head || document.body).appendChild(script);
	}
	function escapeHtml(e: string): string {
		return e.replace(/&/g, "&amp;")
			.replace(/</g, "&lt;")
			.replace(/>/g, "&gt;")
			.replace(/"/g, "&quot;")
			.replace(/'/g, "&#039;");
	}
})();

(function() {
setTimeout(function() {
/* Removed: the Play click sent the nick, server, password, user id and the geobytes city, country and IP
 * (a JSONP whose result has no responseJSON, so every click threw) to https://jimboy3100.github.io/AN?,
 * a page that does not exist. */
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
console.group('%cAgar Tool⇒Legend Mod%c  %chttp://www.jimboy3100.github.io',stylesLegendModConsole1, 'font-size: 48px; background: url(https://jimboy3100.github.io/LMexpress/assets/icons/icon48.png) no-repeat' , stylesLegendModConsole1);
    console.group("Part of");
		console.log('%cThe Legend mod Project™', stylesLegendModConsole2);
    console.groupEnd();
    console.group("Mod developed by");
		console.log('%c℄🌀Jimboy3100', stylesLegendModConsole2);
    console.groupEnd();
	console.groupEnd();
console.groupEnd();
}, 8000);
setTimeout(function() {
if (typeof MC === 'undefined' || !MC) return;
if (typeof MC.onConnect === 'function' && !(MC.onConnect as unknown as { __at2oWrapped?: boolean }).__at2oWrapped) {
    var origOnConnect = MC.onConnect as (...args: unknown[]) => unknown;
    MC.onConnect2 = origOnConnect;
    var wrappedOnConnect = function(this: unknown): unknown {
        var ret = origOnConnect.apply(this, arguments as unknown as unknown[]);
        try { restartAt2oCapture(); } catch (_e) { }
        return ret;
    };
    (wrappedOnConnect as unknown as { __at2oWrapped?: boolean }).__at2oWrapped = true;
    MC.onConnect = wrappedOnConnect;
}
$('#tag').blur(function() {
			restartAt2oCapture();
        });
}, 1500);
var reconnTimer: ReturnType<typeof setTimeout> | null = null;
function restartAt2oCapture(): void{
if (reconnTimer) clearTimeout(reconnTimer);
reconnTimer = setTimeout(function() {
    reconnTimer = null;
    var at2oWin = (window.unsafeWindow || window) as unknown as {
        at2o?: { my: { capture_end(): void; capture_start(): void }; stat: { capture?: boolean } };
    };
    if (at2oWin.at2o && at2oWin.at2o.stat && at2oWin.at2o.stat.capture) {
        at2oWin.at2o.my.capture_end();
        at2oWin.at2o.my.capture_start();
    }
}, 50);
}
})();
