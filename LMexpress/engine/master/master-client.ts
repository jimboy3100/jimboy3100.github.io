// @ts-check
/* master-client.js — window.master REST API client (versioning, regions, findServer, party, XHR/token refresh).
 * Extracted from LMexpress/engine/ogario.v4.master.js (L773-L2196).
 */
(function (self) {
    if (window._lmMaster_config !== true || (window.LM && window.LM.boot && window.LM.boot.requiredFailed)) return;
    var headers = window.LMagarioheaders;
    /* the page's jQuery (any) as the field setRegionCopies / setServerToken write */
    function _lmField(sel: string): { val(value: string): unknown } { return $(sel); }
    /* the longest a forced login refresh (reason 11, 14, 15) is waited for, as One Tap's silent
     * refresh (master-oauth.js _lmGisRefresh) */
    var FORCED_REFRESH_MS = 15000;
    /* the device is offline (navigator.onLine false: Wi-Fi lost, a phone between networks, a laptop
     * asleep): a reconnect or findServer then fails at once and says nothing of the arena or the
     * master server, so it is not counted toward the new arena, the give-up or findServer's 3; one
     * quiet retry per NET_OFFLINE_RETRY_MS, and the network coming back ('online', profiler.js ->
     * _lmNetworkBack) reconnects at once */
    var NET_OFFLINE_RETRY_MS = 15000;
    function _lmSetLoggedIn(loggedIn: boolean, why: string): void {
        if (typeof window.lmIdentitySet === 'function') window.lmIdentitySet({ loggedIn: loggedIn }, why);
        else window.loggedIn = loggedIn;
    }
    function _lmRecordMasterHist(gen: unknown, tok: string): void {
        var lm = self.legendmod as unknown as { _lmAttemptHist?: string[]; _lmAttemptHistGen?: number | null } | undefined;
        if (lm && Array.isArray(lm._lmAttemptHist) && (lm._lmAttemptHistGen == null || lm._lmAttemptHistGen === gen)) {
            lm._lmAttemptHist.push(tok);
            if (lm._lmAttemptHist.length > 16) lm._lmAttemptHist.shift();
        }
    }
    self.master = {
        ws: null,
        serverIP: null,
        endpoint: null,
        region: "",
        gameMode: ":ffa",
        partyToken: "",
        findingServer: 0,
        curValidFindServer: 0,
        backoffPeriod: 500,
        intentionalDisconnect: false,
        connectionActive: false,
        pendingConnection: null,
        findServerTimer: null,
        connectionGeneration: 0,
        authGeneration: 0,
        _lmDirectGen: null,
        _lmDirectWs: null,
        _lmRealmTries: 0,
        _lmRealmToasted: false,
        _lmRealmTimer: null,
        _lmRealmAuthStep: 0,
        regionNames: {},
        context: "",
        accessToken: null,
        clientVersion: headers.client_version,
        clientVersionString: headers.client_version_string,
		xsupportprotoversion: headers.proto_version,
		protocolVersion: headers.protocolVersion,
		master_url_http: "https://" + headers.master_url,
        getClientVersion() {
            /* a blocked storage throws: null, as nothing stored (a throw here stopped the boot). Inline:
             * ogario.v4.master.js can load this file before utils/_namespace.js (window.lmUtil) */
            var storedVersionString: string | null = null, savedXProto: string | null = null, savedProtocol: string | null = null;
            try {
                storedVersionString = self.localStorage.getItem("ogarioClientVersionString");
                savedXProto = self.localStorage.getItem("ogarioXProtoVersion");
                savedProtocol = self.localStorage.getItem("ogarioProtocolVersion");
            } catch (e) { }
            if (null !== storedVersionString) {
                var parsedStoredVersion = this.parseClientVersion(storedVersionString);
                /* a version saved by an older build must not override a newer default */
                if (parsedStoredVersion != null && parsedStoredVersion < this.clientVersion) {
                    console.log("[Master] Saved client version " + storedVersionString + " is older than " + this.clientVersionString + ", using the newer one");
                } else if (storedVersionString !== null && parsedStoredVersion != null) {
                    this.clientVersionString = storedVersionString;
                    this.clientVersion = parsedStoredVersion;
                } else {
                    console.warn("[Master] Invalid saved client version was removed:", storedVersionString);
                    try { self.localStorage.removeItem("ogarioClientVersionString"); } catch (e) { }
                }
            }
            /* saved values go into a request header and the handshake: only a version
             * (15.0.3) or an integer (23); anything else is removed */
            if (null !== savedXProto) {
                if (/^\d{1,5}(\.\d{1,5}){0,3}$/.test(savedXProto)) this.xsupportprotoversion = savedXProto;
                else { try { self.localStorage.removeItem("ogarioXProtoVersion"); } catch (e) { } }
            }
            if (null !== savedProtocol) {
                if (/^\d{1,9}$/.test(savedProtocol)) this.protocolVersion = Number(savedProtocol);
                else { try { self.localStorage.removeItem("ogarioProtocolVersion"); } catch (e) { } }
            }
            var window = this;
			if (!(document.URL && (document.URL.includes('jimboy3100.github.io') || document.URL.includes('expanding.land') || document.URL.includes('legendmod.ml')))){
			setTimeout(function() {
				ajaxrequestMaster();
			}, 500);
            $.ajax("//agar.io/agario.core.js", {
                error() {},
                /* the text of agario.js */
                success(sketchContents: string) {
                    var optionMatch = sketchContents.match(/\w\[\w\+\d+>>\d\]=\w;\w+\(\w,(\d+)\);/);
                    if (optionMatch) {
                        var pluginName = optionMatch[1];
						window.setProtocolVersion(pluginName);
                    }
                },
                dataType: "text",
                method: "GET",
                cache: false,
                crossDomain: true
            });
		}
        },
        setClientVersion(clientVersion: unknown, serverVersion: string) {
            var parsedClientVersion = Number(clientVersion);
            var parsedServerVersion = this.parseClientVersion(serverVersion);
            if (!Number.isInteger(parsedClientVersion) || parsedClientVersion <= 0 || parsedServerVersion == null || parsedClientVersion !== parsedServerVersion) {
                console.warn("[Master] Rejected invalid client version:", clientVersion, serverVersion);
                return;
            }
            if (this.clientVersion != parsedClientVersion) {
                console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " Changing client version...");
                this.clientVersion = parsedClientVersion;
                this.clientVersionString = serverVersion;
                if (self.core) {
                    self.core.setClientVersion(parsedClientVersion, serverVersion);
                }
                /* a full or blocked storage keeps the version for this page only: the reconnect still runs */
                try { self.localStorage.setItem("ogarioClientVersionString", serverVersion); } catch (e) { }
                console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " setClientVersion called, reconnecting");
                this._lmVersionReconnect();
            }
        },
        setxsupportprotoversion(serverVersion: string) {
            if (this.xsupportprotoversion != serverVersion) {
                console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " Changing x-support version...");
                this.xsupportprotoversion = serverVersion;
                try { self.localStorage.setItem("ogarioXProtoVersion", serverVersion); } catch (e) { }
                console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " setxsupportprotoversion called, reconnecting");
                this._lmVersionReconnect();
            }
        },
        setProtocolVersion(serverVersion: string) {
            if (this.protocolVersion != Number(serverVersion)) {
                console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " Changing protocol version...");
                /* a number, as the saved value is read back at load (the handshake and the bots send it) */
                this.protocolVersion = Number(serverVersion);
                try { self.localStorage.setItem("ogarioProtocolVersion", serverVersion); } catch (e) { }
                console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " ProtocolVersion called, reconnecting");
                this._lmVersionReconnect();
            }
        },
        /* the same-server reconnect of a client, x-support or protocol version change. The multibox units
         * opened their sockets with the old handshake: they reopen with the new one (#137 gap 1,
         * world-session.js LM._lmMbHandshakeChanged: the next connect moves them instead of keeping them) */
        _lmVersionReconnect() {
            var lm = self.legendmod;
            if (lm && typeof lm._lmMbHandshakeChanged === 'function') lm._lmMbHandshakeChanged();
            return this.reconnect(true);
        },
        parseClientVersion(styleValue: unknown) {
            var parts =
                String(
                    styleValue == null
                        ? ""
                        : styleValue
                ).trim().split(".");
            if (parts.length !== 3) {
                return null;
            }
            var major =
                Number(parts[0]);
            var minor =
                Number(parts[1]);
            var patch =
                Number(parts[2]);
            if (
                !Number.isInteger(major) ||
                !Number.isInteger(minor) ||
                !Number.isInteger(patch) ||
                major < 0 ||
                minor < 0 ||
                patch < 0 ||
                minor > 99 ||
                patch > 99
            ) {
                return null;
            }
            return (
                10000 * major +
                100 * minor +
                patch
            );
        },
        getRegionCode() {
            var nextNodeLoc: string | null = null;
            try { nextNodeLoc = window.localStorage.getItem('location'); } catch (e) { } /* blocked: as nothing stored */
            /* "Private" (saved by older versions) is not a bouncer region. */
            if (nextNodeLoc === "Private") {
                try { window.localStorage.removeItem('location'); } catch (e) { }
                nextNodeLoc = null;
            }
            if (nextNodeLoc) {
                this.setRegion(nextNodeLoc, false);
                if (!this.checkPartyHash()) {
                    this.reconnect(false, "saved-region");
                }
                return;
            }
            var canvasLayersManager = this;
            /* The reply can come seconds later: if the player joined a server or picked a
             * region meanwhile (?sip= link, private server, region list), do not move them. */
            var regionGeneration = this.connectionGeneration;
            window.userData = $.ajax(master.master_url_http + "/getCountry", {
                beforeSend(xhr: LmJqXhr) {
                    return xhr.setRequestHeader("Accept", "text/plain"), xhr.setRequestHeader("Accept", "*/*"), xhr.setRequestHeader("Accept", "q=0.01"), xhr.setRequestHeader("Content-Type", "application/octet-stream"), xhr.setRequestHeader("x-support-proto-version", master.xsupportprotoversion), xhr.setRequestHeader("x-client-version", master.clientVersion), true;
                },
                error() {
                    /* #270 SESSION-02: a stale reply (a server joined or a region picked meanwhile) changes nothing, the
                     * region list and its stored choice included */
                    if (canvasLayersManager.connectionGeneration !== regionGeneration) return;
                    canvasLayersManager.checkRegion();
                    var selectedRegion = $("#region").val();
                    if (selectedRegion) {
                        canvasLayersManager.setRegion(selectedRegion, false);
                        if (!canvasLayersManager.checkPartyHash()) {
                            canvasLayersManager.reconnect(false, "country-request-fallback");
                        }
                    } else if (window.toastr) {
                        toastr.warning('<b>[' + _lmG1e(_lmMT('misc.login.tagMaster', 'Master')) + ']:</b> ' + _lmG1e(_lmMT('noRegion', 'Could not determine your region. Select a region manually.')));
                    }
                },
                /* the /getCountry JSON (server data) */
                success(playlistCopy: unknown) {
                /* .text(): JSON.stringify does not escape < and >. */
                $("#response").text(JSON.stringify(playlistCopy, null, 4));
                if (playlistCopy != null) {
                    /* a full storage must not stop the first connect below */
                    try { localStorage.setItem("userData", JSON.stringify(playlistCopy)); } catch (e) { }
                }
                if (canvasLayersManager.connectionGeneration !== regionGeneration) {
                    /* Still record the region (party join needs one), without reconnecting. */
                    if (!canvasLayersManager.region && playlistCopy && regionobj.hasOwnProperty((playlistCopy as {country: string}).country)) {
                        canvasLayersManager.setRegion(regionobj[(playlistCopy as {country: string}).country], false);
                    }
                    return;
                }
				if (playlistCopy){
				console.log((playlistCopy as {country: string}).country)
                canvasLayersManager.setRegionCode((playlistCopy as {country: string}).country);
				}
				else if (userData && userData.responseJSON){
					/* userData.responseJSON is already available — set region directly */
					canvasLayersManager.setRegionCode(userData.responseJSON.country);
				}
                },
                timeout: 10000,
                dataType: "json",
                method: "POST",
                processData: false,
                cache: false,
                crossDomain: true
            });
        },
        setRegionCode(segment: string) {
            if (regionobj.hasOwnProperty(segment)) {
                this.setRegion(regionobj[segment], false);
                if (!this.checkPartyHash()) {
                    this.reconnect();
                }
            }
        },
        setRegion(items: string, left?: boolean) {
            if (null == left) {
                left = true;
            }
            if (!items) {
                return;
            }
            if (this.region === items && this.connectionActive) {
                return;
            }
            this._lmResetRealmRecovery(true);
            if (typeof LM !== "undefined" && LM) lmSetLegendWorld(false, "region", LM);
            if (typeof ogario !== "undefined" && ogario) lmSetLegendWorld(false, "region", ogario);
            this.region = items;
            /* "Private" is LM's own server list (Expanding Land, Agar2, Senpa...), not an
             * agar.io region: the bouncer has no arena for it (findServer retried forever)
             * and a saved "Private" made the next page load do the same. */
            if (items === "Private") {
                return;
            }
            /* a full or blocked storage: the region holds for this page, the reconnect still runs */
            try { self.localStorage.setItem("location", items); } catch (e) { }
            if ($("#region").val() !== items) $("#region").val(items);
            if (left) {
                this.reconnect(false, "region-change");
            }
        },
        /* STATE-8: master owns the region and the server token. Besides setRegion (saves, reconnects) only
         * setRegionCopies writes a region copy, those the caller names: 'launch' window.region (r= of a link
         * or a search; null: none), 'master' master.region, 'list' #region (no change event), 'app'
         * application.region (app, else window.application). setServerToken fills #server-token. */
        setRegionCopies(region: string | null | undefined, to: LmRegionCopy[], app?: LmRegionHolder) {
            var text = region == null ? "" : region, holder: LmRegionHolder | null | undefined = app || window.application, launch: LmRegionLaunch = window;
            if (to.indexOf("launch") >= 0) launch.region = region;
            if (to.indexOf("master") >= 0) this.region = text;
            if (to.indexOf("list") >= 0) _lmField("#region").val(text);
            if (to.indexOf("app") >= 0 && holder) holder.region = text;
        },
        setServerToken(token: string) { _lmField("#server-token").val(token); },
        checkRegion() {
            var x = $("#region");
            var options = x.val();
            if (options) {
                if (options !== "Private") { try { self.localStorage.setItem("location", options); } catch (e) { } }
            } else {
                var savedLocation: string | null = null;
                try { savedLocation = self.localStorage.getItem("location"); } catch (e) { } /* blocked: as nothing stored */
                if (options = savedLocation) {
                    $("#region").val(options);
                }
            }
            if (x.val()) {
                $("#locationKnown").append(x);
            } else {
                $("#locationUnknown").append(x);
            }
        },
        refreshRegionInfo() {
            var that = this;
            /* only the newest request's counts are shown: an older reply that comes late never writes
             * over newer counts (#229 F13; the request itself ends within makeMasterSimpleRequest's 10 s) */
            var seq = this._lmInfoSeq = (this._lmInfoSeq || 0) + 1;
            this.makeMasterSimpleRequest("info", "text", /* the /info text, then its JSON (server data) */ function(data: unknown) {
                if (seq !== that._lmInfoSeq) return;
                /* a non-JSON answer (proxy/error page) left the counts stale with an exception */
                try { data = JSON.parse(data as string); } catch (e) { return; }
                var regions = data && (data as {regions?: Record<string, {numPlayers?: unknown}>}).regions;
                if (!regions) return;
                 var i: string;
                for (i in regions) {
                    if (regions.hasOwnProperty(i)) {
						var tempRegion=that.regionNames[i];
						if (that.regionNames[i] == "North America"){
							tempRegion = Premadeletter134;
						}
						else if (that.regionNames[i] == "South America"){
							tempRegion = Premadeletter135;
						}
						else if (that.regionNames[i] == "Europe"){
							tempRegion = Premadeletter136;
						}
						else if (that.regionNames[i] == "Ukraine"){
							tempRegion = Premadeletter137;
						}
						else if (that.regionNames[i] == "Turkey"){
							tempRegion = Premadeletter138;
						}
						else if (that.regionNames[i] == "East Asia"){
							tempRegion = Premadeletter139;
						}
						else if (that.regionNames[i] == "China"){
							tempRegion = Premadeletter139a;
						}
						else if (that.regionNames[i] == "Oceania"){
							tempRegion = Premadeletter140;
						}
						else if (that.regionNames[i] == " -- Select a Region -- "){
							tempRegion = Premadeletter140a;
						}
						$('#region option').filter( function(this: HTMLOptionElement) { return this.value === i; }).text(tempRegion + " (" + (regions as Record<string, {numPlayers?: unknown}>)[i].numPlayers + ")");
                    }
                }
            });
        },
        getRegionNames() {
            var PL$5 = this;
            $("#region option").each( function(this: HTMLOptionElement) {
                var bigg_id = $(this).val();
                var this_gene_data = $(this).text();
                if (!PL$5.regionNames.hasOwnProperty(bigg_id)) {
                    PL$5.regionNames[bigg_id] = this_gene_data;
                }
            });
        },
        setGameMode(val: string, opt_validate?: boolean) {
            if (null == opt_validate) {
                opt_validate = true;
            }
            if (this.gameMode === val && this.connectionActive) {
                this.applyGameMode(val);
                return;
            }
            if (opt_validate) this._lmResetRealmRecovery(true);
            if (typeof LM !== "undefined" && LM) lmSetLegendWorld(false, "mode", LM);
            if (typeof ogario !== "undefined" && ogario) lmSetLegendWorld(false, "mode", ogario);
            this.applyGameMode(val);
            lmSetGameMode.copy(val, "master", this);   /* world-state.js owns the mode (STATE-5): master's own copy */
            if (opt_validate) {
                this.reconnect(false, "mode-change");
            }
        },
        applyGameMode(value: string) {
            $("#helloContainer, #overlays-hud").attr("data-gamemode", value);
            $("#gamemode").val(value);
            if (value !== ":party") {
                this.replaceHistoryState("/#" + self.encodeURIComponent(value.replace(":", "")));
            }
        },
        handleChangeMode() {
            var n = $("#gamemode").val();
            this.setGameMode(n);
        },
        findServer(id?: string | null, params?: string | null, generation?: number | null) {
            if (generation == null) {
                generation = this.connectionGeneration;
            }
            if (generation !== this.connectionGeneration) {
                return;
            }
            if (window.legendModFromWebsite) {
                return;
            }
            if (id == null) {
                id = "";
            }
            if (params == null) {
                params = ":ffa";
            }
            var now = Date.now();
            var elapsed = now - this.findingServer;
            /* a wall clock set back since the last request (a negative time) asks now: it waited 500 ms plus the whole jump */
            if (elapsed >= 0 && elapsed < 500) {
                var options = this;
                var delay = Math.max(1, 500 - elapsed);
                clearTimeout(this.findServerTimer);
                this.findServerTimer = setTimeout(function() {
                    if (generation === options.connectionGeneration) {
                        options.findServer(id, params, generation);
                    }
                }, delay);
                return;
            }
            clearTimeout(this.findServerTimer);
            this.findServerTimer = null;
            this.findingServer = now;
            /* Like the official client: at most 3 findServer attempts per connection
             * attempt (region/mode change, reconnect). It used to retry forever. */
            if (this._lmFindGen !== generation) {
                this._lmFindGen = generation;
                this._lmFindAttempts = 0;
            }
            this._lmFindAttempts = Number(this._lmFindAttempts) + 1;
            this._lmFindGaveUp = false;
            _lmRecordMasterHist(generation, 'find-req');
            var picKey = "findServer";
            var source2;
            var container = this.setRequestMsg(id, params, null, source2);
            var options = this;
            var requestNumber = ++this.curValidFindServer;
            var requestGeneration = generation;
            this.makeMasterRequest(
                headers.endpoint_version + "/" + picKey,
                container,
                /* the master server reply (server data, checked below) */
                function(response: unknown) {
                    if (
                        requestNumber !== options.curValidFindServer ||
                        requestGeneration !== options.connectionGeneration
                    ) {
                        return;
                    }
                    var endpoint = response ?
                        (response as {endpoints?: {https?: string}}).endpoints &&
                        (response as {endpoints: {https?: string}}).endpoints.https : undefined;
                    /* The bouncer rejects an outdated x-client-version with status
                     * "invalid_client" (agario.js findServer stops there). Read the current
                     * version from agario.js once; setClientVersion() reconnects. */
                    var invalidClient = !!response && (response as {status?: unknown}).status === "invalid_client";
                    if (invalidClient) {
                        console.warn("[Master] Bouncer rejected client version " + options.clientVersion);
                        if (!options._lmVersionRefetched && typeof ajaxrequestMaster === "function") {
                            options._lmVersionRefetched = true;
                            ajaxrequestMaster();
                        }
                    }
                    if (!invalidClient && endpoint && endpoint !== "0.0.0.0:0") {
                        _lmRecordMasterHist(requestGeneration, 'find-ok');
                        options.serverIP = endpoint;
                        if ((response as {token?: string}).token != null) {
                            options.partyToken = (response as {token: string}).token;
                        }
                        options.backoffPeriod = 500;
                        options.connect(options.serverIP, requestGeneration);
                        return;
                    }
                    _lmRecordMasterHist(requestGeneration, 'find-fail');
                    if (options._lmFindGiveUp(requestGeneration)) return;
                    options.backoffPeriod = Math.min(
                        Math.max(options.backoffPeriod, 500) * 2,
                        30000
                    );
                    clearTimeout(options.findServerTimer);
                    options.findServerTimer = setTimeout(function() {
                        options.findServer(id, params, requestGeneration);
                    }, options.backoffPeriod);
                },
                function() {
                    if (requestGeneration !== options.connectionGeneration) {
                        return;
                    }
                    /* offline: the request failed on the device, not at the master server (NET_OFFLINE_RETRY_MS) */
                    if (self.navigator && self.navigator.onLine === false) {
                        options._lmNetDown = true;
                        options._lmFindAttempts = Math.max(0, Number(options._lmFindAttempts) - 1);
                    }
                    _lmRecordMasterHist(requestGeneration, 'find-fail');
                    if (options._lmFindGiveUp(requestGeneration)) return;
                    options.backoffPeriod = Math.min(
                        Math.max(options.backoffPeriod, 500) * 2,
                        30000
                    );
                    clearTimeout(options.findServerTimer);
                    options.findServerTimer = setTimeout(function() {
                        options.findServer(id, params, requestGeneration);
                    }, options.backoffPeriod);
                }
            );
        },
        /* true (and stops) after the 3rd failed findServer of this connection attempt */
        _lmFindGiveUp(generation: unknown) {
            if (this._lmFindGen !== generation || Number(this._lmFindAttempts) < 3) return false;
            clearTimeout(this.findServerTimer);
            this.findServerTimer = null;
            this.backoffPeriod = 500;
            this._lmFindGaveUp = true;
            var _oLmF = self.legendmod as unknown as { _lmLastConnDiagEv?: Record<string, unknown>; _lmLastConnDiagMasterGen?: number } | undefined;
            var _fEv = _oLmF && _oLmF._lmLastConnDiagEv;
            if (_fEv && this.connectionGeneration === generation && (_oLmF!._lmLastConnDiagMasterGen === undefined || _oLmF!._lmLastConnDiagMasterGen === generation)) {
                _oLmF!._lmLastConnDiagEv = Object.assign({}, _fEv, {
                    stop: 'find-budget',
                    discTries: Math.max(1, Math.min(99, Number(this._lmFindAttempts) || 3)),
                    discMax: 3
                });
            }
            if (self.legendmod && typeof self.legendmod._lmConnTo === "function") self.legendmod._lmConnTo('gave-up', 'master gave up', 'reconnect-wait');
            if (this._lmRealmTimer) { clearTimeout(this._lmRealmTimer); this._lmRealmTimer = null; }
            console.warn("[Master] No server found after 3 attempts");
            if ((this._lmRealmTries || 0) >= 1 && typeof this._lmShowRealmStopToast === "function") {
                this._lmShowRealmStopToast(!!(this.accessToken || this.context || window.loggedIn));
            } else if (window.toastr) {
                toastr.error('<b>[' + _lmG1e(_lmMT('misc.login.tagMaster', 'Master')) + ']:</b> ' + _lmG1e(_lmMT("noServer", "Could not find a server. Press Play, or change the region or mode, to try again.")));
            }
            return true;
        },
        setRequestMsg(args: unknown, object: unknown, source?: unknown, source2?: unknown) {
            var encodeVarint = function(target: number[], value: number) {
                value = Math.max(0, Number(value) || 0);
                do {
                    var byte = value & 127;
                    value = Math.floor(value / 128);
                    target.push(value ? byte | 128 : byte);
                } while (value);
            };
            var encodeText = function(value: unknown) {
                var text = unescape(encodeURIComponent(String(value == null ? '' : value)));
                var bytes = [];
                for (var i = 0; i < text.length; i++) bytes.push(text.charCodeAt(i));
                return bytes;
            };
            var appendBytes = function(target: number[], bytes: ArrayLike<number>) {
                for (var i = 0; i < bytes.length; i++) target.push(bytes[i]);
            };
            var appendField = function(target: number[], tag: number, bytes: ArrayLike<number>) {
                target.push(tag);
                encodeVarint(target, bytes.length);
                appendBytes(target, bytes);
            };
            /* Bouncer_request_data: 1 regionInfo {1 region, 2 gamemode},
             * 2 findServerWithFriends {2 friendFacebookId}, 3 getToken {1 token}.
             * Friends and token are top-level fields, not part of regionInfo. */
             var payload: number[] = [];
            appendField(payload, 10, encodeText(args));
            appendField(payload, 18, encodeText(object));
             var output: number[] = [];
            appendField(output, 10, payload);
            if (Array.isArray(source2) && source2.length) {
                 var friendsPayload: number[] = [];
                source2.forEach(function(element) {
                    appendField(friendsPayload, 18, encodeText(element));
                });
                appendField(output, 18, friendsPayload);
            }
            if (source != null) {
                 var sourcePayload: number[] = [];
                appendField(sourcePayload, 10, encodeText(source));
                appendField(output, 26, sourcePayload);
            }
            return new Uint8Array(output);
        },
        /* gets the reply (server data) */
        makeMasterRequest(_wid_attr: string, data: unknown, callback: (reply: unknown) => void, timeout_callback?: (xhr: unknown, status: string, errorThrown: string) => void, type?: string | null) {
            if (type == null) {
                type = "application/octet-stream";
            }
            $.ajax("https://" + headers.master_url + "/" + _wid_attr, {
                beforeSend(xhr: LmJqXhr) {
                    xhr.setRequestHeader("Accept", "text/plain, */*;q=0.01");
                    xhr.setRequestHeader("Content-Type", type);
                    xhr.setRequestHeader("x-support-proto-version", master.xsupportprotoversion);
                    xhr.setRequestHeader("x-client-version", master.clientVersion);
                    return true;
                },
                error(xhr: unknown, status: string, errorThrown: string) {
                    if (timeout_callback) {
                        timeout_callback(xhr, status, errorThrown);
                    }
                },
                success(playlistCopy: unknown) {
                    if (callback) {
                        callback(playlistCopy);
                    }
                },
                timeout: 10000,
                dataType: "json",
                method: "POST",
                data: data,
                processData: false,
                cache: false,
                crossDomain: true
            });
        },
        /* gets the reply (server data) */
        makeMasterSimpleRequest(key: string, dataType: string, success: (data: unknown) => void, error?: () => void) {
            $.ajax("https://" + headers.master_url + "/" + key, {
                beforeSend(xhr: LmJqXhr) {
                    return xhr.setRequestHeader("x-support-proto-version", master.xsupportprotoversion), xhr.setRequestHeader("x-client-version", master.clientVersion), true;
                },
                error() {
                    if (error) {
                        error();
                    }
                },
                success(nextModel: unknown) {
                    success(nextModel);
                },
                /* a request ends (error) within 10 s, as makeMasterRequest's */
                timeout: 10000,
                dataType: dataType,
                method: "GET",
                cache: false,
                crossDomain: true
            });
        },
        createParty() {
            this._lmResetRealmRecovery(true);
            this.setPartyState("3");
            /*
             * Already connected in party mode: setGameMode() returns early, so no
             * new party was ever created. Force a fresh party connection.
             */
            /* A code kept from an earlier party (left for FFA) would make
             * reconnect() rejoin that party instead of creating a new one. */
            this.partyToken = "";
            if (this.gameMode === ":party" && this.connectionActive) {
                this.applyGameMode(":party");
                this.reconnect(false, "create-party");
                return;
            }
            this.setGameMode(":party");
        },
        /* the party token or a link with it */
        joinParty(d?: string | null, joinOptions?: LmPartyJoinOptions) {
            joinOptions = joinOptions || {};
            if (window.legendModFromWebsite) {
                return false;
            }
            if (!joinOptions._lmRealmRecovery && !joinOptions.rejoin && typeof this._lmResetRealmRecovery === "function") {
                this._lmResetRealmRecovery(true);
            }
            d = String(
                d == null ? "" : d
            ).trim();
            if (d.indexOf("#") !== -1) {
                d =
                    d.substring(
                        d.lastIndexOf("#") + 1
                    );
            }
            d =
                d.replace(/^\s+|\s+$/g, "");
            if (!d) {
                this.setPartyState("6");
                if (window.toastr) toastr.warning('<b>[' + _lmG1e(_lmMT('misc.login.tagMaster', 'Master')) + ']:</b> ' + _lmG1e(_lmMT("partyToken", "Enter a valid party token.")));
                return;
            }
            var scopeHeaderOverrides =
                this;
            var previousMode = this.gameMode;
            this.setGameMode(
                ":party",
                false
            );
            this.partyToken = d;
            this.replaceHistoryState(
                "/#" +
                self.encodeURIComponent(d)
            );
            var label =
                this.setRequestMsg(
                    this.region,
                    "",
                    d
                );
            /* This join supersedes any pending findServer reply or backoff, and a newer
             * region/mode choice must win over a late getToken reply. */
            var joinGeneration = ++this.connectionGeneration;
            clearTimeout(this.findServerTimer);
            this.findServerTimer = null;
            ++this.curValidFindServer;
            this.makeMasterRequest(
                headers.endpoint_version +
                    "/getToken",
                label,
                /* the join reply (server data, checked below) */
                function(moduleParams: unknown) {
                    if (joinGeneration !== scopeHeaderOverrides.connectionGeneration) return;
                    /* The official client joins only on status "ok" (agario.js joinParty);
                     * e.g. "party_full" must not connect to the endpoint. */
                    var joinStatus = moduleParams && (moduleParams as {status?: unknown}).status;
                    if (joinStatus != null && joinStatus !== "ok") {
                        console.warn("[Master] Party join refused:", joinStatus);
                        if (window.toastr) {
                            toastr.warning(
                                '<b>[' + _lmG1e(_lmMT('misc.login.tagMaster', 'Master')) + ']:</b> ' +
                                (joinStatus === "party_full"
                                    ? _lmG1e(_lmMT("partyFull", "This party is full."))
                                    : _lmG1e(_lmMT("misc.login.partyJoinFailed", "Could not join the party ({0}).", [String(joinStatus).replace(/[^\w-]/g, "")])))
                            );
                        }
                        scopeHeaderOverrides.setPartyState("6");
                        if (joinOptions._lmRealmRecovery) {
                            scopeHeaderOverrides._lmRealmToasted = true;   /* the refusal's toast above is the one */
                            scopeHeaderOverrides._lmRealmStop();
                            return;
                        }
                        scopeHeaderOverrides._lmPartyJoinFailed(previousMode);
                        return;
                    }
                    var endpoint =
                        moduleParams &&
                        (moduleParams as {endpoints?: {https?: unknown}}).endpoints &&
                        (moduleParams as {endpoints: {https?: unknown}}).endpoints.https;
                    if (
                        !endpoint ||
                        typeof endpoint !== "string"
                    ) {
                        console.warn(
                            "[Master] Party token response has no valid endpoint:",
                            moduleParams
                        );
                        scopeHeaderOverrides
                            .setPartyState("6");
                        if (joinOptions._lmRealmRecovery) {
                            scopeHeaderOverrides._lmRealmStop();
                            return;
                        }
                        scopeHeaderOverrides._lmPartyJoinFailed(previousMode);
                        return;
                    }
                    scopeHeaderOverrides.endpoint =
                        endpoint;
                    scopeHeaderOverrides._lmPartyRejoinTries = 0;
                    scopeHeaderOverrides
                        .setPartyState("9");
                },
                function() {
                    if (joinGeneration !== scopeHeaderOverrides.connectionGeneration) return;
                    /* A rejoin after a disconnect whose getToken request failed (network
                     * still down) retries with backoff instead of dropping the party code
                     * and sending the player to a random FFA arena. During realm-11 recovery,
                     * settle cleanly within bounds instead of spinning 5x across 30s. */
                    var rejoinTries = scopeHeaderOverrides._lmPartyRejoinTries || 0;
                    if (!joinOptions._lmRealmRecovery && joinOptions.rejoin && rejoinTries < 5) {
                        scopeHeaderOverrides._lmPartyRejoinTries = rejoinTries + 1;
                        var rejoinDelay = 2000 * (rejoinTries + 1);
                        console.warn("[Master] Party rejoin failed, retrying in " + rejoinDelay + " ms");
                        if (rejoinTries === 0 && window.toastr) {
                            toastr.warning('<b>[' + _lmG1e(_lmMT('misc.login.tagMaster', 'Master')) + ']:</b> ' + _lmG1e(_lmMT("partyRejoin", "Connection lost. Trying to rejoin your party...")));
                        }
                        setTimeout(function() {
                            /* The user picked another server/mode meanwhile: their choice wins. */
                            if (joinGeneration !== scopeHeaderOverrides.connectionGeneration) return;
                            scopeHeaderOverrides.joinParty(d, joinOptions);
                        }, rejoinDelay);
                        return;
                    }
                    scopeHeaderOverrides._lmPartyRejoinTries = 0;
                    scopeHeaderOverrides
                        .setPartyState("6");
                    if (joinOptions._lmRealmRecovery) {
                        scopeHeaderOverrides._lmRealmStop();
                        return;
                    }
                    scopeHeaderOverrides._lmPartyJoinFailed(previousMode);
                }
            );
            return true;
        },
        /* A party join that fails (expired code, network error) must not leave the
         * client without a connection or stuck on :party (a later reconnect would
         * create a new party). Go back to the previous mode and reconnect. */
        _lmPartyJoinFailed(previousMode?: string) {
            this.partyToken = "";
            this.setGameMode(previousMode && previousMode !== ":party" ? previousMode : ":ffa", false);
            this.replaceHistoryState(self.location.pathname + self.location.search);
            this.reconnect(false, "party-join-failed");
        },
        setPartyState(value: string) {
            if ("9" === value) {
                this.updatePartyToken();
                this.setGameMode(":party", false);
                /* reconnect(true) uses serverIP: point it at the party server. */
                if (this.endpoint) this.serverIP = this.endpoint;
                this.connect(this.endpoint);
                value = "5";
            }
            $("#helloContainer").attr("data-party-state", value);
        },
        connect(body: unknown, generation?: number | null) {
            if (generation == null) {
                generation = this.connectionGeneration;
            }
            /*
             * Reject endpoints returned by an older region, gamemode or
             * reconnect request.
             */
            if (generation !== this.connectionGeneration) {
                console.log(
                    "[Master] Ignoring stale connection:",
                    body
                );
                return;
            }
            if (!body || typeof body !== "string") {
                console.error(
                    "[Master] Invalid server endpoint:",
                    body
                );
                return;
            }
            var nextWs;
            if (
                body.indexOf("ws://") === 0 ||
                body.indexOf("wss://") === 0
            ) {
                nextWs = body;
            } else if (
                body.indexOf("localhost") === 0 ||
                body.indexOf("127.0.0.1") === 0
            ) {
                nextWs = "ws://" + body;
            } else {
                nextWs = "wss://" + body;
            }
            if (
                this.gameMode === ":party" &&
                this.partyToken
            ) {
                nextWs +=
                    "?party_id=" +
                    self.encodeURIComponent(
                        this.partyToken
                    );
            }
            this.ws = nextWs;
            this._lmDirectWs = null;
            /*
             * Do not call core.disconnect() here.
             *
             * core.connect() reaches LM.connect(), and LM.connect() already
             * closes the previous socket before creating the replacement.
             *
             * core.disconnect() reaches LM.closeConnection(), which removes
             * the socket onclose callback before closing. Waiting for
             * master.onDisconnect() after core.disconnect() therefore leaves
             * pendingConnection stuck and prevents region/gamemode changes.
             */
            this.pendingConnection = null;
            this.intentionalDisconnect = true;
            this.connectionActive = false;
            if (!self.core) {
                this.intentionalDisconnect = false;
                return;
            }
            try {
                self.core.connect(this.ws);
                this._lastConnectAt = Date.now();
                /*
                 * LM.connect() already unbound and closed the previous socket, so
                 * its onclose can no longer consume this flag. Clear it now, or a
                 * new socket that fails before opening is treated as intentional
                 * and never retried.
                 */
                this.intentionalDisconnect = false;
            } catch (connectError) {
                this.connectionActive = false;
                this.intentionalDisconnect = false;
                console.error(
                    "[Master] Failed to connect:",
                    connectError
                );
            }
        },
        reconnect(table?: boolean, reason?: string) {
            if (window.legendModFromWebsite) {
                return false;
            }
            if (!this.region || this.region === "Private") {
                return false;
            }
            /* reconnect(true) means "same server" (client/protocol version change, logout).
             * On a private server that is not master's to do (it connected to the last
             * agar.io arena); after a direct join (token, ?sip= link) with nothing started
             * by master since, serverIP is still the last bouncer arena: reopen the joined one. */
            var currentLm = self.legendmod;
            if (table && currentLm && currentLm.ws && currentLm.serverType) {
                if (currentLm.serverType !== "agario") {
                    console.log("[Master] reconnect(true) skipped on a " + currentLm.serverType + " server:", reason || "unspecified");
                    return false;
                }
                if (this._lmDirectGen === this.connectionGeneration && (currentLm.ws !== this.ws || this._lmDirectWs === currentLm.ws) && self.core) {
                    this.reconnectReason = reason || "unspecified";
                    self.core.connect(currentLm.ws);
                    /* Without this the failure counter in onDisconnect reset on every
                     * drop of a ?sip=/token arena: endless reconnects with no delay. */
                    this._lastConnectAt = Date.now();
                    return true;
                }
            }
            var generation =
                ++this.connectionGeneration;
            /*
             * Remember why this reconnect began. This value is diagnostic only;
             * compatibility does not depend on callers supplying the second argument.
             */
            this.reconnectReason =
                reason || "unspecified";
            /* In a party, findServer(":party") would create a NEW party and overwrite the
             * code; rejoin the current one instead. */
            if (!table && this.gameMode === ":party" && this.partyToken) {
                /* a new rejoin round: its getToken retries start from 0 (a round superseded by a server
                 * pick kept its count, so the next drop got fewer retries, no "rejoin" toast and, after
                 * 5, left the party for FFA at its first failure) */
                this._lmPartyRejoinTries = 0;
                this.joinParty(this.partyToken, { rejoin: true });
                return true;
            }
            if (table && this.serverIP) {
                this.connect(
                    this.serverIP,
                    generation
                );
            } else {
                this.findServer(
                    this.region,
                    this.gameMode,
                    generation
                );
            }
            return true;
        },
        _lmNextAuthGen() {
            this.authGeneration = (this.authGeneration || 0) + 1;
            return this.authGeneration;
        },
        _lmResetRealmRecovery(clearGiveUp?: boolean) {
            this._lmRealmTries = 0;
            this._lmRealmToasted = false;
            this._lmRealmAuthStep = 0;
            this._lmFindGen = null;
            if (this._lmRealmTimer) { clearTimeout(this._lmRealmTimer); this._lmRealmTimer = null; }
            if (clearGiveUp) this._lmFindGaveUp = false;
        },
        /* A connection master did not start takes over: a findServer reply or backoff, a delayed
         * auto-reconnect (onDisconnect's doReconnect) and the realm watchdog still pending see a newer
         * generation and stop; they moved the player back to an agar.io arena. Callers: core.connect
         * (a private server, World Spectate, a captcha reconnect...: url, which master.reconnect(true)
         * then reopens instead of serverIP) and Practice's start (no url: no server to reopen). */
        _lmSupersede(url?: string) {
            this.connectionGeneration++;
            this.curValidFindServer++;
            clearTimeout(this.findServerTimer);
            this.findServerTimer = null;
            this._lmResetRealmRecovery(true);
            /* that connection is no reconnect of the outage ('online' leaves it alone: _lmNetworkBack) */
            this._lmNetDown = false;
            if (!url) return;
            this._lmDirectGen = this.connectionGeneration;
            this._lmDirectWs = url;
            this._lastConnectAt = Date.now();
        },
        _lmShowRealmStopToast(hasAuth?: boolean) {
            if (this._lmRealmToasted || typeof toastr === "undefined") return;
            this._lmRealmToasted = true;
            toastr.error('<b>[' + _lmG1e(_lmMT('pack.server', 'SERVER')) + ']:</b> ' + _lmG1e(_lmMT("game2.disc.realmAuth", "Not authorized by realm")) + ". " + (hasAuth
                ? _lmG1e(_lmMT("connDrops", "The connection keeps dropping. Press Play or change the server to try again."))
                : _lmG1e(_lmMT("noServer", "Could not find a server. Press Play, or change the region or mode, to try again."))));
        },
        /* Realm refusal (reason 11) recovery stops (refused again, the party gone, the watchdog): gave up,
         * Play or a pick connects again; one toast per episode */
        _lmRealmStop() {
            if (this._lmRealmTimer) { clearTimeout(this._lmRealmTimer); this._lmRealmTimer = null; }
            clearTimeout(this.findServerTimer);
            this.findServerTimer = null;
            this._lmFindGen = null;
            this._lmFindGaveUp = true;
            var _oLmR = self.legendmod as unknown as { _lmLastConnDiagEv?: Record<string, unknown>; _lmLastConnDiagMasterGen?: number } | undefined;
            var _rEv = _oLmR && _oLmR._lmLastConnDiagEv;
            if (_rEv && (_oLmR!._lmLastConnDiagMasterGen === undefined || _oLmR!._lmLastConnDiagMasterGen === this.connectionGeneration)) {
                _oLmR!._lmLastConnDiagEv = Object.assign({}, _rEv, {
                    stop: 'realm-budget',
                    discTries: Math.max(1, Math.min(99, Number(this._lmRealmTries) || 1)),
                    discMax: 1
                });
            }
            if (self.legendmod && typeof self.legendmod._lmConnTo === "function") self.legendmod._lmConnTo('gave-up', 'master gave up', 'reconnect-wait');
            ++this.connectionGeneration;
            this._lmShowRealmStopToast(!!(this.accessToken || this.context || window.loggedIn));
        },
        /* Its one reconnect (the caller set _lmRealmTries): a new arena of the region and mode, or the
         * party; stopped by the watchdog after 45 s without a connection (findServer's own budget is
         * 3 x 10 s + backoff, plus the socket open) */
        _lmRealmRecover() {
            var realmMaster = this, realmGeneration: number;
            _lmRecordMasterHist(this.connectionGeneration, 'realm-recover');
            clearTimeout(this.findServerTimer);
            this.findServerTimer = null;
            this._lmFindGen = null;
            if (window.legendmod) window.legendmod.accessTokenSent = false;
            if (this.gameMode === ":party" && this.partyToken) {
                this.joinParty(this.partyToken, { rejoin: true, _lmRealmRecovery: true });
                realmGeneration = this.connectionGeneration;
            } else {
                realmGeneration = ++this.connectionGeneration;
                this.findServer(this.region, this.gameMode, realmGeneration);
            }
            this._lmRealmTimer = setTimeout(function () {
                realmMaster._lmRealmTimer = null;
                if (realmMaster.connectionGeneration === realmGeneration && !realmMaster.connectionActive) realmMaster._lmRealmStop();
            }, 45000);
        },
        /* AUTH-REALM11, a token the realm refused is never sent again. 1st refusal: dropped and refreshed
         * silently (as for 14/15), one reconnect with the fresh one; a logout / login meanwhile
         * (authGeneration) or a connection the user started (connectionGeneration) ends it; no answer in
         * 15 s, or the refused token again (FB.getLoginStatus keeps it until it expires), is no token.
         * No fresh token, or refused again: _lmRealmGuest. */
        _lmRealmRefresh() {
            var m = this, settled = false, gen = ++this.connectionGeneration, authGen = this.authGeneration || 0, refused = this.accessToken;
            console.warn("[Master] Realm rejected the login token (reason 11), refreshing it once");
            this._lmRealmAuthStep = 1;
            this._lmRealmTries = 1;
            clearTimeout(this.findServerTimer);
            this.findServerTimer = null;
            this._lmFindGen = null;
            this.accessToken = null;
            if (window.legendmod) window.legendmod.accessTokenSent = false;
            var finish = function (ok: boolean) {
                if (settled) return;
                settled = true;
                if (m._lmRealmTimer === waitTimer) { clearTimeout(waitTimer); m._lmRealmTimer = null; }
                if ((m.authGeneration || 0) !== authGen || m.connectionGeneration !== gen) return;
                if (ok && m.accessToken && m.accessToken !== refused) m._lmRealmRecover();
                else m._lmRealmGuest();
            };
            var waitTimer = m._lmRealmTimer = setTimeout(function () { finish(false); }, FORCED_REFRESH_MS);
            this.refreshSocialToken(true, finish, refused);
        },
        /* The quiet logout after the server refused the login (reason 11 twice, reason 12): agar-auth's
         * account reset, master-oauth's, logout(), with no "Logged out!" (the caller shows its one toast).
         * The token goes first, so agar-auth's own guest reconnect does not run: the caller reconnects. */
        _lmRefusedLogout(reasonCode?: number) {
            var lm = window.legendmod;
            /* #264 DCE-03: the game server refused the login (a count only) */
            if (typeof window.lmDiagCode === "function") window.lmDiagCode("login.failed", "server-refused", undefined, {
                stage: 'login', outcome: 'server-refused', obj: 'account',
                provider: 'agario-realm', errReason: reasonCode === 11 ? 'realm-11' : reasonCode === 12 ? 'realm-12' : 'server-refused', server: 'agario',
                state: lm && lm.play ? 'playing' : 'menu',
                vis: typeof document !== 'undefined' && document.visibilityState === 'hidden' ? 'hidden' : 'visible'
            });
            this.accessToken = null;
            if (lm) { lm.accessTokenSent = false; lm.loginConfirmed = false; }
            try {
                if (typeof window.lmMbPaccMainRefused === "function" && window.lmMbPaccMainRefused()) return;
                if (typeof window.logout === "function") window.logout({ lmIntended: true, lmQuiet: true });
                else this.logout();
            } catch (logoutErr) { console.warn("[Master] Logout after the server refused the login failed:", logoutErr); }
        },
        /* The full logout (agar-auth's account reset, master-oauth's, logout()), quiet: this toast is the
         * one; then one guest reconnect (a guest refusal after it stops: _lmRealmTries 1). lmIntended: the
         * Logout button's handling (_isUserManualLogout) without writing agar-auth's flags: it runs during
         * a reconnect or an auto-login retry (that guard is for the SDKs' spurious logouts) and is no
         * "unexpected logout" to retry with the refused account. The token goes first, so agar-auth's own
         * guest reconnect does not run. */
        _lmRealmGuest() {
            console.warn("[Master] Realm refused the account again (reason 11): logging out, joining as guest");
            this._lmRefusedLogout(11);
            this._lmRealmAuthStep = 2;   /* logout() reset the episode: it goes on as a guest one */
            this._lmRealmTries = 1;
            var realmToast: LmToastr | undefined = window.toastr ? toastr : undefined;
            if (realmToast) realmToast.warning(_lmMTag('server') + _lmMT("pkg.realm11.guest", "Not authorized by realm: logged out and joined as guest. Log in again to play with your account."));
            this._lmRealmRecover();
        },
        onConnect() {
            /* a server is joined (also by token or a private server): Play no longer reconnects */
            this._lmFindGaveUp = false;
            this._lmNetDown = false;
            this.connectionActive = true;
            this.intentionalDisconnect = false;
            this.pendingConnection = null;
            if (this.gameMode === ":party") {
                this.updatePartyToken();
            }
        },
        /* #253 ROOT-A03-03: returns its decision for the closed connection (LmMasterRecovery), which the
         * main connection's onClose maps to its state (ws-lifecycle.js _lmConnCloseEnd) instead of
         * comparing master's counters and timers before and after: 'reconnect' (a reconnect ran or is
         * scheduled), 'gave-up' (it gave up in this call), 'ignored' (no reconnect). A later give-up
         * (findServer's 3, the realm watchdog) still steps the state itself (_lmConnTo, from reconnect-wait). */
        onDisconnect(): LmMasterRecovery {
            var wasIntentional = this.intentionalDisconnect;
            var pending = this.pendingConnection;
            /* a give-up in this call (a synchronous findServer or party failure included), not an older one */
            var gaveUpBefore = !!this._lmFindGaveUp;
            var recovery = function (m: LmMaster): LmMasterRecovery { return m._lmFindGaveUp && !gaveUpBefore ? 'gave-up' : 'reconnect'; };
            this.connectionActive = false;
            this.intentionalDisconnect = false;
            this.pendingConnection = null;
            if (
                wasIntentional &&
                pending &&
                pending.generation === this.connectionGeneration &&
                self.core
            ) {
                this.ws = pending.ws;
                this.connectionActive = true;
                try {
                    self.core.connect(this.ws);
                } catch (connectError) {
                    this.connectionActive = false;
                    console.error("[Master] Failed to open replacement connection:", connectError);
                    return 'ignored';
                }
                return 'reconnect';
            }
            if (wasIntentional) {
                console.log(
                    "[Master] Intended disconnect ignored:",
                    this.reconnectReason || "connection replacement"
                );
                return 'ignored';
            }
            /*
             * Reason sent by the server (protobuf type 20) just before closing.
             * 3 login elsewhere, 5 banned, 10 user deleted: reconnecting only
             * kicks the other session again / fails again, so stop.
             * 14 invalid token, 15 expired token: reconnect as guest instead of
             * resending the same dead token in a loop.
             */
            var dcCtx: LmMasterDisconnectContext | null | undefined = arguments[0];
            var lastDisconnect = window._lmLastDisconnect;
            var dcMismatch = !!(dcCtx && lastDisconnect && ((lastDisconnect.connectSeq != null && dcCtx.connectSeq != null && lastDisconnect.connectSeq !== dcCtx.connectSeq) ||
                (lastDisconnect.socket && dcCtx.socket && lastDisconnect.socket !== dcCtx.socket) ||
                (lastDisconnect.ws && dcCtx.ws && lastDisconnect.ws !== dcCtx.ws)
            ));
            if (dcMismatch) {
                lastDisconnect = null;
            } else {
                window._lmLastDisconnect = null;
                if (self.legendmod && self.legendmod._lmLastDisconnect === lastDisconnect) {
                    self.legendmod._lmLastDisconnect = null;
                }
            }
            var serverReason =
                lastDisconnect && Date.now() - lastDisconnect.time < 10000
                    ? lastDisconnect.reason
                    : null;
            /*
             * Right after a server switch the old session can briefly overlap and
             * cause reason 3 on the new socket: reconnect once in that case.
             * The retry is re-armed by the next successful login (type 11).
             */
            if (
                serverReason === 3 &&
                Date.now() - (this._lastConnectAt || 0) < 5000 &&
                !this._reason3Retried
            ) {
                this._reason3Retried = true;
                serverReason = null;
            }
            if (serverReason === 3 || serverReason === 5 || serverReason === 10) {
                console.log("[Master] Not reconnecting: server disconnect reason " + serverReason);
                return 'ignored';
            }
            /* AP-18: the closed connection got opcode 128 (client version rejected): another
             * server would reject it the same way, so no automatic reconnect or server hop and
             * no "connection keeps dropping" message. Play / a server pick connects again. */
            if (dcCtx && dcCtx.clientOutdated === true) {
                console.log("[Master] Not reconnecting: client version rejected by the server");
                return 'ignored';
            }
            /* AUTH-01 / AUTH-REALM11: reason 11 (not authorized by realm). With a token (refused, so
             * never sent again): refresh and one reconnect, refused again a quiet logout and one guest
             * reconnect (before, the same token went to every arena of the region). A guest: AT MOST
             * ONE fresh arena (or party rejoin), then a recoverable stop instead of a loop. */
            if (serverReason === 11) {
                window._lwReconnecting = false;
                this._unexpectedFails = 0;
                if (this._lmRealmTimer) { clearTimeout(this._lmRealmTimer); this._lmRealmTimer = null; }
                if (this._lmRealmAuthStep === 1) { this._lmRealmGuest(); return recovery(this); }
                /* the token refresh's wait (_lmRealmTimer) is the pending recovery */
                if (this.accessToken && !this._lmRealmAuthStep) { this._lmRealmRefresh(); return 'reconnect'; }
                if (window.legendmod) window.legendmod.accessTokenSent = false;
                console.warn("[Master] Realm rejected the connection (reason 11), " + (this._lmRealmTries ? "stopping recovery" : "trying one recovery server"));
                if (this._lmRealmTries) { this._lmRealmStop(); return 'gave-up'; }
                this._lmRealmTries = 1;
                this._lmRealmRecover();
                return recovery(this);
            }
            /* Reason 12 (bad request) for a logged-in player (owner report 2026-12-07: the toast "User
             * disconnected. Bad request" came while the menu stayed logged in, and the reconnect sent the same
             * login again): quiet logout only (packet-dispatcher already showed the disconnect toast), then
             * the reconnect below joins as a guest. A guest keeps the plain reconnect. */
            if (serverReason === 12 && (this.accessToken || (window.legendmod && (window.legendmod.accessTokenSent || window.legendmod.loginConfirmed)))) {
                console.warn("[Master] The server refused the login (reason 12, bad request): logging out, joining as guest");
                this._lmRefusedLogout(12);
            }
            var dropToken = serverReason === 14 || serverReason === 15;
            console.log("[Master] Unexpected disconnect; reconnecting");
            window._lwReconnecting = true;
            if (dropToken) {
                var droppedToken = this.accessToken;
                this.accessToken = null;
                _lmSetLoggedIn(false, 'token dropped');
                /*
                 * Reason 14/15: the token expired, but the Google/FB session is
                 * usually still valid (Delta requests a refresh here). Get a fresh
                 * token silently and log in again; only ask the user if that fails.
                 * Check authGeneration (not connectionGeneration, because doReconnect
                 * below bumps connectionGeneration immediately).
                 */
                var dropAuthGen = this.authGeneration || 0;
                var refreshMaster = this;
                /* settled once: by the answer, or after FORCED_REFRESH_MS as no token (as _lmRealmRefresh). An
                 * FB.getLoginStatus or gapi reloadAuthResponse that never answers left the menu logged in while
                 * the player played on as a guest with no message; an answer after that is no token (context "") */
                var dropSettled = false;
                var dropTimer14 = setTimeout(function () { dropFinish(false); }, FORCED_REFRESH_MS);
                var dropFinish = function (ok: boolean) {
                    if (dropSettled) return;
                    dropSettled = true;
                    clearTimeout(dropTimer14);
                    if ((refreshMaster.authGeneration || 0) !== dropAuthGen) {
                        return;
                    }
                    if (ok) {
                        _lmSetLoggedIn(true, 'token refreshed');
                        if (window.legendmod) window.legendmod.accessTokenSent = false;
                        refreshMaster.login();
                    } else {
                        /* no token came back: the session is over, so the provider no longer counts as
                         * logged in (_lmHasLoginSession, realm hasAuth) and the menu shows the login buttons */
                        refreshMaster.context = "";
                        if (typeof $ === "function") $("#helloContainer").attr("data-logged-in", "0");
                        if (typeof toastr !== "undefined") {
                            toastr.warning('<b>[' + _lmG1e(_lmMT('pack.server', 'SERVER')) + ']:</b> ' + _lmG1e(_lmMT("loginExpired", "Your login expired. Please log in again.")));
                        }
                    }
                };
                this.refreshSocialToken(true, dropFinish, droppedToken);
            }
            /*
             * Back off on repeated failures: a server that accepts and then closes
             * (rejected version, kick) used to be retried every ~0.5 s forever.
             * The counter resets once a connection lasted more than a minute.
             */
            if (Date.now() - (this._lastConnectAt || 0) > 60000) this._unexpectedFails = 0;
            /* offline (NET_OFFLINE_RETRY_MS): not counted, so the retry keeps the arena of the last
             * counted step and never gives up; marked for 'online' (_lmNetworkBack) */
            var offline = !!(self.navigator && self.navigator.onLine === false);
            if (offline) this._lmNetDown = true;
            this._unexpectedFails = (this._unexpectedFails || 0) + (offline ? 0 : 1);
            if (!offline && Number(this._unexpectedFails) > 8) {
                this._unexpectedFails = 0;
                window._lwReconnecting = false;
                /* the same gave-up state as findServer's: Play stays enabled (lmPlayBlockReason)
                 * and reconnects (setNick), as the toast says */
                this._lmFindGaveUp = true;
                console.warn("[Master] Giving up after 8 failed reconnects");
                if (typeof toastr !== "undefined") {
                    toastr.error('<b>[' + _lmG1e(_lmMT('pack.server', 'SERVER')) + ']:</b> ' + _lmG1e(_lmMT("connDrops", "The connection keeps dropping. Press Play or change the server to try again.")));
                }
                return 'gave-up';
            }
            var master = this;
            var reconnectGeneration = this.connectionGeneration;
            /* whether a reconnect started (master.reconnect: false on the website build or in Private) */
            var doReconnect = function (): boolean {
                /* The user changed region/server meanwhile: their connect wins. */
                if (master.connectionGeneration !== reconnectGeneration) return false;
                /* The first two retries reopen the same arena (or the arena joined by token/link),
                 * so a network blip does not drop the player into a random arena of the region;
                 * if that arena is gone, later retries search for a new one. */
                var lmNow = self.legendmod;
                var onAgario = !lmNow || !lmNow.serverType || lmNow.serverType === "agario";
                var sameServer = onAgario && Number(master._unexpectedFails) <= 2 &&
                    (!!master.serverIP || master._lmDirectGen === master.connectionGeneration);
                return master.reconnect(sameServer, sameServer ? "unexpected-disconnect-same-server" : "unexpected-disconnect") !== false;
            };
            var fails = Number(this._unexpectedFails) || 0;
            var reconnectDelay = offline ? NET_OFFLINE_RETRY_MS : fails <= 1 ? 0 : Math.min(30000, 1000 * Math.pow(2, fails - 2));
            if (reconnectDelay > 0) {
                console.log("[Master] Reconnect attempt " + fails + (offline ? " (offline, not counted)" : "") + " in " + reconnectDelay + " ms");
                /* the pending retry: 'online' (_lmNetworkBack) replaces it; onClose's state is
                 * reconnect-wait (this call returns 'reconnect') */
                if (this._lmDropTimer) clearTimeout(this._lmDropTimer);
                var dropTimer = this._lmDropTimer = setTimeout(function () {
                    if (master._lmDropTimer === dropTimer) master._lmDropTimer = null;
                    doReconnect();
                }, reconnectDelay);
            }
            /* a reconnect at once (a connect() inside it already moved the main state on) */
            var started = reconnectDelay > 0 || doReconnect();
            /* Only the newest reconnect may clear the flag: an older timer used to clear
             * it while a later, longer-delayed reconnect was still pending. */
            if (this._lwReconnectingTimer) clearTimeout(this._lwReconnectingTimer);
            this._lwReconnectingTimer = setTimeout(function() {
                master._lwReconnectingTimer = null;
                window._lwReconnecting = false;
            }, 3000 + reconnectDelay);
            return started ? recovery(this) : (this._lmFindGaveUp && !gaveUpBefore ? 'gave-up' : 'ignored');
        },
        recaptchaRequested() {
            window.agarCaptcha.requestCaptcha(true);
        },
        sendRecaptchaResponse(mmCoreSplitViewBlock: string) {
            if (self.core) {
					self.core.recaptchaHandlerResponse(mmCoreSplitViewBlock);
			}
        },
        notifyToken(n: string) {
            this.sendRecaptchaResponse(n);
        },
        /* Play / Spectate after a give-up connect again, as its toast says: master's own (no server
         * found, 8 drops, realm refusals: a new agar.io arena) or the private server's retries
         * (LM state 'gave-up' without master's: LM._lmReopenLost reopens that server) */
        _lmPlayReconnect(reason: string) {
            if (this._lmFindGaveUp) {
                if (typeof this._lmResetRealmRecovery === "function") this._lmResetRealmRecovery(true);
                else this._lmFindGaveUp = false;
                this.reconnect(false, reason);
                return;
            }
            var lm = self.legendmod;
            if (lm && lm._lmConnState === "gave-up" && typeof lm._lmReopenLost === "function") lm._lmReopenLost();
        },
        /* The network came back ('online', profiler.js) while P1 waits on an agar.io reconnect that failed
         * offline, or gave up after such a failure (_lmNetDown: set by onDisconnect / findServer offline,
         * cleared by a joined server and by a connection master did not start, _lmSupersede: a server
         * picked, a private server, Practice): reconnect now with a new budget, to the same arena as
         * onDisconnect's first steps (serverIP, or the arena joined by token or link). Only in LM state
         * reconnect-wait or gave-up: never a socket connecting or open, a replay, Practice or a server
         * the player left. Not while a realm (reason 11) recovery waits on its own answer. Once per
         * outage: the mark is cleared and the pending retry replaced, so a second 'online' does nothing.
         * Whether it reconnected. */
        _lmNetworkBack() {
            if (!this._lmNetDown) return false;
            var lm = self.legendmod;
            var st = lm ? lm._lmConnState : undefined;
            if (!lm || (st !== "reconnect-wait" && st !== "gave-up") || this._lmRealmTimer) return false;
            this._lmNetDown = false;
            if (this._lmDropTimer) { clearTimeout(this._lmDropTimer); this._lmDropTimer = null; }
            this._unexpectedFails = 0;
            this._lmFindGaveUp = false;
            var onAgario = !lm.serverType || lm.serverType === "agario";
            var sameServer = onAgario && (!!this.serverIP || this._lmDirectGen === this.connectionGeneration);
            return this.reconnect(sameServer, sameServer ? "network-online-same-server" : "network-online");
        },
        setNick() {
            // Recover a failed connection before an account transition can hold Play.
            this._lmPlayReconnect("play-after-no-server");
            if (typeof window !== "undefined" && typeof window.lmMbPaccMainApply === "function" && window.lmMbPaccMainApply(true)) {
                if (window.legendmod) window.legendmod._lmLastSpawnDispatch = { kind: "waiting-ready" };
                return false;
            }
            this.login();
            var result: string = $("#nick").val();
			if (result && fancyCount2(result) > 15) {
				while (fancyCount2(result) > 15) {
					result= result.slice(0,-1)
				}
            }
            if (self.core) {
                return self.core.sendNick(result);
            }
            return false;
        },
        spectate() {
            this._lmPlayReconnect("spectate-after-no-server");
            if (self.core) {
                self.core.sendSpectate();
            }
        },
        updatePartyToken() {
            $("#party-token, .party-token").val(this.partyToken);
        },
        checkHash() {
            if (this.checkPartyHash()) {
                this.joinParty(self.location.hash);
            } else {
                var fm = ["#ffa", "#battleroyale", "#teams", "#experimental"];
                if (self.location.hash && -1 != fm.indexOf(self.location.hash)) {
                    this.setGameMode(self.location.hash.replace("#", ":"));
                }
            }
        },
        checkPartyHash() {
            return self.location.hash && 7 == self.location.hash.length;
        },
        replaceHistoryState(name: string) {
            if (self.history && self.history.replaceState) {
                self.history.replaceState({}, self.document.title, name);
            }
        },
        /* forUnit "multibox": a waiting multibox unit's own login (spect.js); the menu button passes nothing */
        facebookLogin(forUnit?: "multibox") {
            self.facebookLogin(forUnit);
        },
        /* expiresIn: the token's lifetime in seconds (Facebook's authResponse.expiresIn), when known;
         * userID: the account's Facebook user id (the saved multibox accounts never give it to a unit) */
        doLoginWithFB(session: string, expiresIn?: number, userID?: string, deferLogin?: boolean) {
            var prevContext = this._lmEndDiscordLogin(this.context);
            if (this.context !== "facebook" || this.accessToken !== session) this._lmMonitorProfile = null;
            this.context = "facebook";
            /* A new token may be sent while this connection is not logged in yet
             * (an earlier attempt got no login response). */
            if (!deferLogin && window.legendmod && !window.legendmod.loginConfirmed) window.legendmod.accessTokenSent = false;
            this.accessToken = session;
            this._lmFbUserId = userID || "";
            this._tokenTime = Date.now();
            this._startTokenRefresh();
            this._lmFbRenewAsked = false;
            this._lmFbScheduleRefresh(expiresIn);
            if (deferLogin) return;
            this._reloginOnProviderSwitch(prevContext);
            /* the token goes out now on an open connection with its client key (sendAccessToken checks both, once
             * per connection), not only at the next Play; otherwise the 241 packet's login() sends it */
            if (window.legendmod && !window.legendmod.loginConfirmed) this.login();
        },
        /* Facebook: the refresh runs 60 s before the token's own expiry (expiresIn, as agar.io's client),
         * not on the 5-minute check of _startTokenRefresh (which leaves such a token alone) */
        _lmFbScheduleRefresh(expiresIn?: number) {
            if (this._lmFbRefreshTimer) clearTimeout(this._lmFbRefreshTimer);
            this._lmFbRefreshTimer = null;
            var secs = Number(expiresIn) || 0, m = this, token = this.accessToken;
            this._lmFbExpiresAt = secs > 0 ? Date.now() + secs * 1000 : 0;
            if (secs > 0) this._lmFbRefreshTimer = setTimeout(function () {
                m._lmFbRefreshTimer = null;
                if (m.context === "facebook" && m.accessToken === token) m.refreshSocialToken(true, function (ok: boolean) { if (!ok && m.context === "facebook" && m.accessToken === token) m._lmFbRenewFailed(); });
            }, Math.min(2147483647, Math.max(0, secs - 60) * 1000));
        },
        /* the scheduled silent refresh failed: the current token is kept until it really expires, and ONE
         * toast offers to log in again (its click opens the Facebook popup inside that user gesture) */
        _lmFbRenewFailed() {
            console.log("[Master] Facebook token refresh failed; the current token is kept until it expires");
            var t: LmToastr | undefined = window.toastr;
            if (this._lmFbRenewAsked || !t) return;
            this._lmFbRenewAsked = true;
            t.warning(_lmMTag('server') + _lmMT("misc.login.fbRenew", "Your Facebook login could not be renewed. Click here to log in again."), "",
                { timeOut: 0, extendedTimeOut: 0, onclick: function () { self.facebookLogin(); } });
        },
        doLoginWithGPlus(value: string, deferLogin?: boolean) {
            var prevContext = this._lmEndDiscordLogin(this.context);
            if (this.context !== "google" || this.accessToken !== value) this._lmMonitorProfile = null;
            this.context = "google";
            /* A new token may be sent while this connection is not logged in yet
             * (an earlier attempt got no login response). */
            if (!deferLogin && window.legendmod && !window.legendmod.loginConfirmed) window.legendmod.accessTokenSent = false;
            this.accessToken = value;
            this._tokenTime = Date.now();
            this._startTokenRefresh();
            if (deferLogin) return;
            this._reloginOnProviderSwitch(prevContext);
            /* as doLoginWithFB: the token goes out now on an open connection with its client key, not only
             * at the next Play (the account panel stayed a guest's until then) */
            if (window.legendmod && !window.legendmod.loginConfirmed) this.login();
        },
        /*
         * Provider switch (Facebook <-> Google) on a connection that is already logged in:
         * the token goes out once per connection, so the server kept the old account while
         * the UI showed the new profile until some later reconnect. Open a fresh connection
         * to the same server; its login sends the new token. Token refreshes keep the same
         * provider and do not reconnect.
         */
        /* A Facebook/Google login while Discord is the Expanding Land login (Discord sets no
         * context): Discord's state is ended, otherwise every Expanding Land beacon re-sent the
         * Discord token (gplusRelogin) instead of this login. Returns the previous provider. */
        _lmEndDiscordLogin(prevContext: string | null) {
            var a = window._lwAuth;
            if (prevContext || !a || a.provider !== "discord" || !a.state || a.state === "idle") return prevContext;
            if (typeof window._lwResetAuthState === "function") window._lwResetAuthState();
            return "discord";
        },
        _reloginOnProviderSwitch(prevContext: string | null) {
            var lm = window.legendmod;
            if (!prevContext || prevContext === this.context || !lm || lm.loginConfirmed !== true) return;
            console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " Login provider changed (" + prevContext + " -> " + this.context + "), reconnecting for the new account");
            if (lm.serverType === "agario") {
                this.reconnect(true, "login provider change");
            } else if (window._lmIsRoomUrl && window._lmIsRoomUrl(lm.ws) && typeof window._lmRoomOpen === "function") {
                /* private room: its ticket is single use, the room window asks for a new one (as gameServerReconnect) */
                window._lmRoomOpen("rejoin");
            } else if ((lm.serverType === "expandingland" || lm.isLegendWorld) && lm.ws && self.core) {
                self.core.connect(lm.ws);
            }
        },
        /*
         * Like Delta's AccountManager: refresh the provider token before it
         * expires (Google id_token lives ~1 hour). Otherwise every reconnect
         * after an hour sent an expired token and the session was dropped.
         * The current connection stays logged in; the fresh token is used by
         * the next login() on a new connection.
         */
        _startTokenRefresh() {
            if (this._tokenRefreshTimer) return;
            var m = this;
            this._tokenRefreshTimer = setInterval(function () {
                m.refreshSocialToken();
            }, 5 * 60 * 1000);
        },
        /* force: skip the token-age check (server said the token expired).
         * onDone(ok), optional, is called once with the result.
         * dropped: the token this refresh replaces when the caller already took it away (reason 11, 14,
         * 15): the Google account check below reads it, else a token of any account was taken */
        refreshSocialToken(force?: boolean, onDone?: (ok: boolean) => void, dropped?: string | null) {
            var doneCalled = false;
            var m = this;
            var droppedTimer: ReturnType<typeof setTimeout> | null = null;
            var releaseDropped = function () {
                if (droppedTimer !== null) { clearTimeout(droppedTimer); droppedTimer = null; }
                if (dropped && m._lmTokenDropped === dropped) m._lmTokenDropped = null;
            };
            var done = function (ok: boolean) {
                if (doneCalled) return;
                doneCalled = true;
                releaseDropped();
                if (typeof onDone === "function") onDone(ok);
            };
            /* the token's age; a wall clock set back since it came (a negative age) refreshes: the skip lasted the
             * whole jump, past the token's hour, and the next reconnect sent an expired token */
            var tokenAge = Date.now() - (this._tokenTime || 0);
            if (!force && (!this.accessToken || (this.context === "facebook" && this._lmFbExpiresAt) || (tokenAge >= 0 && tokenAge < 40 * 60 * 1000))) return;
            /* the main player still plays with the dropped token's account until this refresh answers:
             * the saved multibox accounts give that account to no unit meanwhile (spect/mb-login.js).
             * At most FORCED_REFRESH_MS: a gapi reloadAuthResponse or FB.getLoginStatus that never
             * answers kept it until the logout (onDone is still called only by the answer) */
            if (dropped) {
                this._lmTokenDropped = dropped;
                droppedTimer = setTimeout(releaseDropped, FORCED_REFRESH_MS);
            }
            var refreshAuthGen = this.authGeneration || 0;
            /* the Google account logged in now (its ID token's sub and e-mail): One Tap is asked for that
             * account (login hint), and a token of another account (a multibox one) is not taken */
            var gNow = this.context === "google" && typeof window._lmDecodeJwtPayload === "function" ? window._lmDecodeJwtPayload(this.accessToken || dropped) as LmGoogleIdProfile | null : null;
            var gSub = gNow && typeof gNow.sub === "string" ? gNow.sub : "", gHint = gNow && typeof gNow.email === "string" ? gNow.email : "";
            var sameGoogle = function (token: string): boolean {
                if (!gSub || typeof window._lmDecodeJwtPayload !== "function") return true;
                var p = window._lmDecodeJwtPayload(token) as LmGoogleIdProfile | null;
                return !!p && p.sub === gSub;
            };
            try {
                if (this.context === "google" && self.gapi && self.gapi.auth2) {
                    var authInstance = self.gapi.auth2.getAuthInstance();
                    var googleUser = authInstance && authInstance.isSignedIn.get() ? authInstance.currentUser.get() : null;
                    if (googleUser && typeof googleUser.reloadAuthResponse === "function") {
                        googleUser.reloadAuthResponse().then( function (auth: { id_token?: string } | null | undefined) {
                            if (refreshAuthGen !== (m.authGeneration || 0)) { done(false); return; }
                            /* gapi.auth2 (agar.io) keeps one signed-in user: after a multibox sign-in (Settings >
                             * MultiBox "Add account") it is that account, whose token is not P1's login */
                            if (auth && auth.id_token && m.context === "google" && sameGoogle(auth.id_token)) {
                                _lmRefreshMonitorProfile(m, "google", auth.id_token);
                                m.accessToken = auth.id_token;
                                m._tokenTime = Date.now();
                                done(true);
                            } else {
                                done(false);
                            }
                        }).catch( function (err: unknown) {
                            console.warn("[Master] Google token refresh failed:", err);
                            done(false);
                        });
                    } else {
                        done(false);
                    }
                } else if (this.context === "google" && typeof window._lmGisRefresh === "function") {
                    /* our domains (Google Identity Services): silent re-sign-in of a returning user */
                    window._lmGisRefresh( function (idToken: string | null | undefined) {
                        if (refreshAuthGen !== (m.authGeneration || 0)) { done(false); return; }
                        if (idToken && m.context === "google" && sameGoogle(idToken)) {
                            _lmRefreshMonitorProfile(m, "google", idToken);
                            m.accessToken = idToken;
                            m._tokenTime = Date.now();
                            done(true);
                        } else {
                            done(false);
                        }
                    }, gHint);
                } else if (this.context === "facebook" && self.FB && typeof self.FB.getLoginStatus === "function") {
                    self.FB.getLoginStatus( function (res: { status?: string, authResponse?: { accessToken?: string, userID?: string, expiresIn?: number } | null } | null | undefined) {
                        if (refreshAuthGen !== (m.authGeneration || 0)) { done(false); return; }
                        /* the browser's Facebook session may be another account now: its token is not this login's */
                        if (res && res.status === "connected" && res.authResponse && res.authResponse.accessToken && m.context === "facebook" &&
                            !(m._lmFbUserId && res.authResponse.userID && res.authResponse.userID !== m._lmFbUserId)) {
                            _lmRefreshMonitorProfile(m, "facebook", res.authResponse.accessToken, res.authResponse.userID);
                            m.accessToken = res.authResponse.accessToken;
                            if (res.authResponse.userID) m._lmFbUserId = res.authResponse.userID;
                            m._tokenTime = Date.now();
                            m._lmFbRenewAsked = false;
                            m._lmFbScheduleRefresh(res.authResponse.expiresIn);
                            done(true);
                        } else {
                            done(false);
                        }
                    }, true);
                } else {
                    done(false);
                }
            } catch (refreshErr) {
                console.warn("[Master] Token refresh error:", refreshErr);
                done(false);
            }
        },
        login() {
            var lm = window.legendmod;
            // P1 Guest is an Agar.io preference, not a native Expanding Land login policy.
            if ((lm && lm.serverType ? lm.serverType === "agario" && !lm.isLegendWorld : !window.expandingLand) &&
                typeof window.lmMbPaccMainMode === "function" && window.lmMbPaccMainMode() === "guest") {
                if (typeof window.lmMbPaccMainApply === "function") window.lmMbPaccMainApply();
                return;
            }
            if (this.accessToken) {
                if (this.context === "facebook" && self.core && self.core.sendFbToken) {
                    self.core.sendFbToken(this.accessToken);
                }
                if (this.context === "google" && self.core && self.core.sendGplusToken) {
                    self.core.sendGplusToken(this.accessToken);
                }
            }
        },
        logout() {
            this.authGeneration = (this.authGeneration || 0) + 1;
            /* a multibox unit waiting for its login popup is let go now (plays as guest, as after
             * its 60 s wait), not left waiting for that timeout: the wait's owner frees MultiPending */
            if (window.MultiPending) window.MultiPending._lmLoginEnd(true);
            this._lmMonitorProfile = null;
            this.accessToken = null;
            this._lmTokenDropped = null;
            this._lmFbUserId = "";
            /* Multibox tokens belong to the session that is ending too. */
            this.accessTokenGPlus = null;
            this.accessTokenFB = null;
            /* the Facebook friends of the account that logged out: the next account's opcode 103 sent them
             * (sendFBIDS) until its own /me/friends answered, and for good when that answer had no list */
            this.fbUsers = [];
			this.context = "";
			/* Allow the next login on this connection to send its token. */
			if (window.legendmod) window.legendmod.accessTokenSent = false;
			if (window.legendmod) window.legendmod.loginConfirmed = false;
			if (this._tokenRefreshTimer) {
				clearInterval(this._tokenRefreshTimer);
				this._tokenRefreshTimer = null;
			}
			this._lmFbScheduleRefresh(0);
			this._tokenTime = 0;
			/* Preserve active direct-server identity (?sip=/token join) across logout
			 * so reconnect(true, 'logout') returns to that joined arena instead of a
			 * stale master.serverIP while still invalidating pre-logout callbacks. */
			var lmBeforeLogout = self.legendmod;
			var wasDirectJoin = this._lmDirectGen != null &&
				this._lmDirectGen === this.connectionGeneration &&
				lmBeforeLogout && lmBeforeLogout.serverType === "agario" &&
				lmBeforeLogout.ws && (lmBeforeLogout.ws !== this.ws || this._lmDirectWs === lmBeforeLogout.ws);
			++this.connectionGeneration;
			if (wasDirectJoin) {
				this._lmDirectGen = this.connectionGeneration;
				this._lmDirectWs = lmBeforeLogout.ws;
			} else {
				this._lmDirectWs = null;
			}
			clearTimeout(this.findServerTimer);
			this.findServerTimer = null;
			if (typeof this._lmResetRealmRecovery === "function") {
				this._lmResetRealmRecovery(true);
			} else {
				this._lmFindGaveUp = false;
			}
			if (this._lwReconnectingTimer) {
				clearTimeout(this._lwReconnectingTimer);
				this._lwReconnectingTimer = null;
			}
			window._lwReconnecting = false;
			this._unexpectedFails = 0;
            console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " logout called, not reconnecting");
			_lmSetLoggedIn(false, 'master logout');
        },
        setUI() {
            var chat = this;
            $("[data-itr]").each( function(this: HTMLElement) {
                var o = $(this);
                var i = o.attr("data-itr");
                o.html(self.i18n(i));
            });
            $("#gamemode").on("change", function() {
                // When region is Private, the custom handler in ogario.v4.js manages connections
                // (agar2, imsolo, garix, etc.) — don't let master.handleChangeMode redirect to agar.io
                if ($('#region').val() === 'Private') return;
                chat.handleChangeMode();
            });
            $(".btn-play, .btn-play-guest").on("click",  function(result: Event) {
                result.preventDefault();
                chat.setNick();
            });
            $(".btn-spectate").on("click",  function(result: Event) {
                result.preventDefault();
                chat.spectate();
            });
            $("#create-party-btn-2").on("click",  function(event: Event) {
                event.preventDefault();
                chat.createParty();
            });
            $("#join-party-btn-2").on("click",  function(result: Event) {
                result.preventDefault();
                chat.joinParty($("#party-token").val());
            });
            self.toggleSocialLogin = function() {
                var realm = typeof window.lmMbPaccRealm === 'function' ? window.lmMbPaccRealm() : 'none';
                if (realm === 'agario' || realm === 'expandingland') $("#socialLoginContainer").toggle();
                else $("#socialLoginContainer").hide();
            };
        },
        init() {
            var n = this;
            this.setUI();
            this.getRegionNames();
			if (!window.legendModFromWebsite){ // Skip Agar.io region/hash/geo on private servers
            this.refreshRegionInfo();
			this.checkHash();
			this.getRegionCode()
			this.checkRegion();
            setInterval(function() {
                n.refreshRegionInfo();
            }, 18e4);
			}
        },
		findFacebookFriends() {
			var friendsAuthGen = this.authGeneration || 0;
			var friendsMaster = this;
			FB.api("me/friends","GET",{
                    fields: "id, name, picture"
                    }, /* the Facebook SDK reply (checked below) */ function(response: unknown) {
						if (friendsAuthGen !== (friendsMaster.authGeneration || 0) || friendsMaster.context !== "facebook") return;
						if (response != null && (response as {data: LmFbFriend[]}).data != null) {
							window.facebookFriends=(response as {data: LmFbFriend[]}).data;
                            var _g = 0;
							window.friends=[];
                            while (_g < (response as {data: LmFbFriend[]}).data.length) {
                                window.friends.push((response as {data: LmFbFriend[]}).data[_g].id);
                                ++_g;
                            }
                        } else {
                            console.log("Error calling: FP.api");
                        }
			});
		}
    };
    if (window.master && !window.master.fbUsers) window.master.fbUsers = [];
    window._lmMaster_client = true;
})(window);
