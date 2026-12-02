// @ts-check
/* master-client.js — window.master REST API client (versioning, regions, findServer, party, XHR/token refresh).
 * Extracted from LMexpress/engine/ogario.v4.master.js (L773-L2196).
 */
(function (self) {
    if (window._lmMaster_config !== true || (window.LM && window.LM.boot && window.LM.boot.requiredFailed)) return;
    var headers = window.LMagarioheaders;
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
        regionNames: {},
        context: "",
        accessToken: null,
        clientVersion: headers.client_version,
        clientVersionString: headers.client_version_string,
		xsupportprotoversion: headers.proto_version,
		protocolVersion: headers.protocolVersion,
		master_url_http: "https://" + headers.master_url,
        getClientVersion() {
            if (
                null !==
                self.localStorage.getItem(
                    "ogarioClientVersionString"
                )
            ) {
                var storedVersionString =
                    self.localStorage.getItem(
                        "ogarioClientVersionString"
                    );

                var parsedStoredVersion =
                    this.parseClientVersion(
                        storedVersionString
                    );

                /* a version saved by an older build must not override a newer default */
                if (parsedStoredVersion != null && parsedStoredVersion < this.clientVersion) {
                    console.log("[Master] Saved client version " + storedVersionString + " is older than " + this.clientVersionString + ", using the newer one");
                } else if (parsedStoredVersion != null) {
                    this.clientVersionString =
                        storedVersionString;

                    this.clientVersion =
                        parsedStoredVersion;
                } else {
                    console.warn(
                        "[Master] Invalid saved client version was removed:",
                        storedVersionString
                    );

                    self.localStorage.removeItem(
                        "ogarioClientVersionString"
                    );
                }
            }
            /* saved values go into a request header and the handshake: only a version
             * (15.0.3) or an integer (23); anything else is removed */
            var savedXProto = self.localStorage.getItem("ogarioXProtoVersion");
            if (null !== savedXProto) {
                if (/^\d{1,5}(\.\d{1,5}){0,3}$/.test(savedXProto)) this.xsupportprotoversion = savedXProto;
                else self.localStorage.removeItem("ogarioXProtoVersion");
            }	
            var savedProtocol = self.localStorage.getItem("ogarioProtocolVersion");
            if (null !== savedProtocol) {
                if (/^\d{1,9}$/.test(savedProtocol)) this.protocolVersion = Number(savedProtocol);
                else self.localStorage.removeItem("ogarioProtocolVersion");
            }					
            var window = this;
			if (!(document.URL && (document.URL.includes('jimboy3100.github.io') || document.URL.includes('expanding.land') || document.URL.includes('legendmod.ml')))){	
			setTimeout(function() {
				ajaxrequestMaster();
			}, 500);	

            $.ajax("//agar.io/agario.core.js", {
                error() {},
                /** @param {string} sketchContents the text of agario.js */
                success(sketchContents) {
                    var optionMatch = sketchContents.match(/\w\[\w\+\d+>>\d\]=\w;\w+\(\w,(\d+)\);/);
                    if (optionMatch) {
                        var pluginName = optionMatch[1];
						//console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " Current protocol version:", pluginName);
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
        /** @param {unknown} clientVersion @param {string} serverVersion */
        setClientVersion(clientVersion, serverVersion) {
            var parsedClientVersion =
                Number(clientVersion);

            var parsedServerVersion =
                this.parseClientVersion(
                    serverVersion
                );

            if (
                !Number.isInteger(parsedClientVersion) ||
                parsedClientVersion <= 0 ||
                parsedServerVersion == null ||
                parsedClientVersion !==
                    parsedServerVersion
            ) {
                console.warn(
                    "[Master] Rejected invalid client version:",
                    clientVersion,
                    serverVersion
                );
                return;
            }

            clientVersion =
                parsedClientVersion;

            if (this.clientVersion != clientVersion) {
                console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " Changing client version...");
                this.clientVersion = clientVersion;
                this.clientVersionString = serverVersion;
                if (self.core) {
                    self.core.setClientVersion(clientVersion, serverVersion);
                }
                self.localStorage.setItem("ogarioClientVersionString", serverVersion);
                console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " setClientVersion called, reconnecting");
                this.reconnect(true);
            }
        },
        /** @param {string} serverVersion */
        setxsupportprotoversion(serverVersion) {			
            if (this.xsupportprotoversion != serverVersion) {
                console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " Changing x-support version...");
                this.xsupportprotoversion = serverVersion;
                self.localStorage.setItem("ogarioXProtoVersion", serverVersion);   
                console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " setxsupportprotoversion called, reconnecting");
                this.reconnect(true);				
            }
        },		
        /** @param {string} serverVersion */
        setProtocolVersion(serverVersion) {			
            if (this.protocolVersion != serverVersion) {
                console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " Changing protocol version...");
                /* a number, as the saved value is read back at load (the handshake and the bots send it) */
                this.protocolVersion = Number(serverVersion);
                self.localStorage.setItem("ogarioProtocolVersion", serverVersion);   
                console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " ProtocolVersion called, reconnecting");
                this.reconnect(true);				
            }
        },			
        /** @param {unknown} styleValue */
        parseClientVersion(styleValue) {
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
            var nextNodeLoc = window.localStorage.getItem('location');
            /* "Private" (saved by older versions) is not a bouncer region. */
            if (nextNodeLoc === "Private") {
                window.localStorage.removeItem('location');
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
                /** @param {LmJqXhr} xhr */
                beforeSend(xhr) {
                    return xhr.setRequestHeader("Accept", "text/plain"), xhr.setRequestHeader("Accept", "*/*"), xhr.setRequestHeader("Accept", "q=0.01"), xhr.setRequestHeader("Content-Type", "application/octet-stream"), xhr.setRequestHeader("x-support-proto-version", master.xsupportprotoversion), xhr.setRequestHeader("x-client-version", master.clientVersion), true;
                },
                error() {
                    canvasLayersManager.checkRegion();
                    if (canvasLayersManager.connectionGeneration !== regionGeneration) return;

                    var selectedRegion = $("#region").val();
                    if (selectedRegion) {
                        canvasLayersManager.setRegion(selectedRegion, false);

                        if (!canvasLayersManager.checkPartyHash()) {
                            canvasLayersManager.reconnect(false, "country-request-fallback");
                        }
                    } else if (window.toastr) {
                        toastr.warning(_lmMTag() + _lmMT('noRegion', 'Could not determine your region. Select a region manually.'));
                    }
                },
                /** @param {any} playlistCopy the /getCountry JSON (server data) */
                success(playlistCopy) {
                /* .text(): JSON.stringify does not escape < and >. */
                $("#response").text(JSON.stringify(playlistCopy, null, 4));
                if (playlistCopy != null) {
                    localStorage.setItem("userData", JSON.stringify(playlistCopy));
                }
                if (canvasLayersManager.connectionGeneration !== regionGeneration) {
                    /* Still record the region (party join needs one), without reconnecting. */
                    if (!canvasLayersManager.region && playlistCopy && regionobj.hasOwnProperty(playlistCopy.country)) {
                        canvasLayersManager.setRegion(regionobj[playlistCopy.country], false);
                    }
                    return;
                }
				//if (userData && userData.responseJSON){		
				if (playlistCopy){			
				console.log(playlistCopy.country)
                canvasLayersManager.setRegionCode(playlistCopy.country);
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
        /** @param {string} segment */
        setRegionCode(segment) {
            if (regionobj.hasOwnProperty(segment)) {
                this.setRegion(regionobj[segment], false);
                if (!this.checkPartyHash()) {
                    //console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " setRegionCode called, reconnecting");
                    this.reconnect();
                }
            }
        },
        /** @param {string} items @param {boolean} [left] */
        setRegion(items, left) {
            if (null == left) {
                left = true;
            }

            if (!items) {
                return;
            }

            if (this.region === items && this.connectionActive) {
                return;
            }

            if (typeof this._lmResetRealmRecovery === "function") {
                this._lmResetRealmRecovery(true);
            }

            if (typeof LM !== "undefined" && LM) LM.isLegendWorld = false;
            if (typeof ogario !== "undefined" && ogario) ogario.isLegendWorld = false;

            this.region = items;

            /* "Private" is LM's own server list (Expanding Land, Agar2, Senpa...), not an
             * agar.io region: the bouncer has no arena for it (findServer retried forever)
             * and a saved "Private" made the next page load do the same. */
            if (items === "Private") {
                return;
            }

            self.localStorage.setItem(
                "location",
                items
            );

            if ($("#region").val() !== items) {
                $("#region").val(items);
            }

            if (left) {
                this.reconnect(false, "region-change");
            }
        },
        checkRegion() {
            var x = $("#region");
            var options = x.val();
            if (options) {
                if (options !== "Private") self.localStorage.setItem("location", options);
            } else {
                if (options = self.localStorage.getItem("location")) {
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
            this.makeMasterSimpleRequest("info", "text", /** @param {any} data the /info text, then its JSON (server data) */ function(data) {
                /* a non-JSON answer (proxy/error page) left the counts stale with an exception */
                try { data = JSON.parse(data); } catch (e) { return; }
                var regions = data && data.regions;
                if (!regions) return;
                /** @type {string} */ var i;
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
						$('#region option').filter(/** @this {HTMLOptionElement} */ function() { return this.value === i; }).text(tempRegion + " (" + regions[i].numPlayers + ")");
                        //$('#region option[value="' + i + '').text(that.regionNames[i] + " (" + regions[i].numPlayers + ")");
                    }
                }
            });
        },
        getRegionNames() {
            var PL$5 = this;
            $("#region option").each(/** @this {HTMLOptionElement} */ function() {
                var bigg_id = $(this).val();
                var this_gene_data = $(this).text();
                if (!PL$5.regionNames.hasOwnProperty(bigg_id)) {
                    PL$5.regionNames[bigg_id] = this_gene_data;
                }
            });
        },
        /** @param {string} val @param {boolean} [opt_validate] */
        setGameMode(val, opt_validate) {
            if (null == opt_validate) {
                opt_validate = true;
            }

            if (this.gameMode === val && this.connectionActive) {
                this.applyGameMode(val);
                return;
            }

            if (opt_validate && typeof this._lmResetRealmRecovery === "function") {
                this._lmResetRealmRecovery(true);
            }

            if (typeof LM !== "undefined" && LM) LM.isLegendWorld = false;
            if (typeof ogario !== "undefined" && ogario) ogario.isLegendWorld = false;

            this.applyGameMode(val);
            this.gameMode = val;

            if (opt_validate) {
                this.reconnect(false, "mode-change");
            }
        },
        /** @param {string} value */
        applyGameMode(value) {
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
        /** @param {string | null} [id] @param {string | null} [params] @param {number | null} [generation] */
        findServer(id, params, generation) {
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

            if (elapsed < 500) {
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
            this._lmFindAttempts++;
            this._lmFindGaveUp = false;

            var picKey = "findServer";
            var source2;
            var container = this.setRequestMsg(id, params, null, source2);
            var options = this;
            var requestNumber = ++this.curValidFindServer;
            var requestGeneration = generation;

            this.makeMasterRequest(
                headers.endpoint_version + "/" + picKey,
                container,
                /** @param {any} response the master server reply (server data, checked below) */
                function(response) {
                    if (
                        requestNumber !== options.curValidFindServer ||
                        requestGeneration !== options.connectionGeneration
                    ) {
                        return;
                    }

                    var endpoint =
                        response &&
                        response.endpoints &&
                        response.endpoints.https;

                    /* The bouncer rejects an outdated x-client-version with status
                     * "invalid_client" (agario.js findServer stops there). Read the current
                     * version from agario.js once; setClientVersion() reconnects. */
                    var invalidClient = !!response && response.status === "invalid_client";
                    if (invalidClient) {
                        console.warn("[Master] Bouncer rejected client version " + options.clientVersion);
                        if (!options._lmVersionRefetched && typeof ajaxrequestMaster === "function") {
                            options._lmVersionRefetched = true;
                            ajaxrequestMaster();
                        }
                    }

                    if (!invalidClient && endpoint && endpoint !== "0.0.0.0:0") {
                        options.serverIP = endpoint;

                        if (response.token != null) {
                            options.partyToken = response.token;
                        }

                        options.backoffPeriod = 500;
                        options.connect(options.serverIP, requestGeneration);
                        return;
                    }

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
        /** @param {unknown} generation */
        _lmFindGiveUp(generation) {
            if (this._lmFindGen !== generation || this._lmFindAttempts < 3) return false;
            clearTimeout(this.findServerTimer);
            this.findServerTimer = null;
            this.backoffPeriod = 500;
            this._lmFindGaveUp = true;
            if (self.legendmod && typeof self.legendmod._lmConnTo === "function") self.legendmod._lmConnTo('gave-up', 'master gave up', 'reconnect-wait');
            if (this._lmRealmTimer) {
                clearTimeout(this._lmRealmTimer);
                this._lmRealmTimer = null;
            }
            console.warn("[Master] No server found after 3 attempts");
            if ((this._lmRealmTries || 0) >= 1 && typeof this._lmShowRealmStopToast === "function") {
                this._lmShowRealmStopToast(!!(this.accessToken || this.context || window.loggedIn));
            } else if (window.toastr) {
                toastr.error(_lmMTag() + _lmMT("noServer", "Could not find a server. Press Play, or change the region or mode, to try again."));
            }
            return true;
        },
        /** @param {unknown} args @param {unknown} object @param {unknown} source @param {unknown} source2 */
        setRequestMsg(args, object, source, source2) {
            /** @param {number[]} target @param {number} value */
            var encodeVarint = function(target, value) {
                value = Math.max(0, Number(value) || 0);
                do {
                    var byte = value & 127;
                    value = Math.floor(value / 128);
                    target.push(value ? byte | 128 : byte);
                } while (value);
            };
            /** @param {unknown} value */
            var encodeText = function(value) {
                var text = unescape(encodeURIComponent(String(value == null ? '' : value)));
                var bytes = [];
                for (var i = 0; i < text.length; i++) bytes.push(text.charCodeAt(i));
                return bytes;
            };
            /** @param {number[]} target @param {ArrayLike<number>} bytes */
            var appendBytes = function(target, bytes) {
                for (var i = 0; i < bytes.length; i++) target.push(bytes[i]);
            };
            /** @param {number[]} target @param {number} tag @param {ArrayLike<number>} bytes */
            var appendField = function(target, tag, bytes) {
                target.push(tag);
                encodeVarint(target, bytes.length);
                appendBytes(target, bytes);
            };

            /* Bouncer_request_data: 1 regionInfo {1 region, 2 gamemode},
             * 2 findServerWithFriends {2 friendFacebookId}, 3 getToken {1 token}.
             * Friends and token are top-level fields, not part of regionInfo. */
            /** @type {number[]} */ var payload = [];
            appendField(payload, 10, encodeText(args));
            appendField(payload, 18, encodeText(object));

            /** @type {number[]} */ var output = [];
            appendField(output, 10, payload);
            if (Array.isArray(source2) && source2.length) {
                /** @type {number[]} */ var friendsPayload = [];
                source2.forEach(function(element) {
                    appendField(friendsPayload, 18, encodeText(element));
                });
                appendField(output, 18, friendsPayload);
            }
            if (source != null) {
                /** @type {number[]} */ var sourcePayload = [];
                appendField(sourcePayload, 10, encodeText(source));
                appendField(output, 26, sourcePayload);
            }
            return new Uint8Array(output);
        },
        /** @param {string} _wid_attr @param {unknown} data @param {(reply: any) => void} callback gets the reply (server data) @param {(xhr: unknown, status: string, errorThrown: string) => void} [timeout_callback] @param {string | null} [type] */
        makeMasterRequest(_wid_attr, data, callback, timeout_callback, type) {
            if (type == null) {
                type = "application/octet-stream";
            }

            $.ajax("https://" + headers.master_url + "/" + _wid_attr, {
                /** @param {LmJqXhr} xhr */
                beforeSend(xhr) {
                    xhr.setRequestHeader("Accept", "text/plain, */*;q=0.01");
                    xhr.setRequestHeader("Content-Type", type);
                    xhr.setRequestHeader("x-support-proto-version", master.xsupportprotoversion);
                    xhr.setRequestHeader("x-client-version", master.clientVersion);
                    return true;
                },
                /** @param {unknown} xhr @param {string} status @param {string} errorThrown */
                error(xhr, status, errorThrown) {
                    if (timeout_callback) {
                        timeout_callback(xhr, status, errorThrown);
                    }
                },
                /** @param {unknown} playlistCopy */
                success(playlistCopy) {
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
        /** @param {string} key @param {string} dataType @param {(data: any) => void} success gets the reply (server data) @param {() => void} [error] */
        makeMasterSimpleRequest(key, dataType, success, error) {
            //if (key){
				//key = key = + "/";
			//}
			var obj = this;
            $.ajax("https://" + headers.master_url + "/" + key, {
                /** @param {LmJqXhr} xhr */
                beforeSend(xhr) {
                    return xhr.setRequestHeader("x-support-proto-version", master.xsupportprotoversion), xhr.setRequestHeader("x-client-version", master.clientVersion), true;
                },
                error() {
                    if (error) {
                        error();
                    }
                },
                /** @param {unknown} nextModel */
                success(nextModel) {
                    success(nextModel);
                },
                dataType: dataType,
                method: "GET",
                cache: false,
                crossDomain: true
            });
        },
        createParty() {
            if (typeof this._lmResetRealmRecovery === "function") {
                this._lmResetRealmRecovery(true);
            }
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
        /** @param {string | null} [d] the party token or a link with it @param {LmPartyJoinOptions} [joinOptions] */
        joinParty(d, joinOptions) {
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

                if (window.toastr) {
                    toastr.warning(
                        _lmMTag() + _lmMT("partyToken", "Enter a valid party token.")
                    );
                }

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
                /** @param {any} moduleParams the join reply (server data, checked below) */
                function(moduleParams) {
                    if (joinGeneration !== scopeHeaderOverrides.connectionGeneration) return;
                    /* The official client joins only on status "ok" (agario.js joinParty);
                     * e.g. "party_full" must not connect to the endpoint. */
                    var joinStatus = moduleParams && moduleParams.status;
                    if (joinStatus != null && joinStatus !== "ok") {
                        console.warn("[Master] Party join refused:", joinStatus);
                        if (window.toastr) {
                            toastr.warning(
                                _lmMTag() +
                                (joinStatus === "party_full"
                                    ? _lmMT("partyFull", "This party is full.")
                                    : _lmMT("misc.login.partyJoinFailed", "Could not join the party ({0}).", [String(joinStatus).replace(/[^\w-]/g, "")]))
                            );
                        }
                        scopeHeaderOverrides.setPartyState("6");
                        if (joinOptions._lmRealmRecovery) {
                            if (scopeHeaderOverrides._lmRealmTimer) {
                                clearTimeout(scopeHeaderOverrides._lmRealmTimer);
                                scopeHeaderOverrides._lmRealmTimer = null;
                            }
                            scopeHeaderOverrides._lmFindGaveUp = true;
                            if (self.legendmod && typeof self.legendmod._lmConnTo === "function") self.legendmod._lmConnTo('gave-up', 'master gave up', 'reconnect-wait');
                            if (window.toastr) scopeHeaderOverrides._lmRealmToasted = true;
                            else if (typeof scopeHeaderOverrides._lmShowRealmStopToast === "function") {
                                scopeHeaderOverrides._lmShowRealmStopToast(!!(scopeHeaderOverrides.accessToken || scopeHeaderOverrides.context || window.loggedIn));
                            }
                            return;
                        }
                        scopeHeaderOverrides._lmPartyJoinFailed(previousMode);
                        return;
                    }
                    var endpoint =
                        moduleParams &&
                        moduleParams.endpoints &&
                        moduleParams.endpoints.https;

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
                            if (scopeHeaderOverrides._lmRealmTimer) {
                                clearTimeout(scopeHeaderOverrides._lmRealmTimer);
                                scopeHeaderOverrides._lmRealmTimer = null;
                            }
                            scopeHeaderOverrides._lmFindGaveUp = true;
                            if (self.legendmod && typeof self.legendmod._lmConnTo === "function") self.legendmod._lmConnTo('gave-up', 'master gave up', 'reconnect-wait');
                            if (typeof scopeHeaderOverrides._lmShowRealmStopToast === "function") {
                                scopeHeaderOverrides._lmShowRealmStopToast(!!(scopeHeaderOverrides.accessToken || scopeHeaderOverrides.context || window.loggedIn));
                            }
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
                            toastr.warning(_lmMTag() + _lmMT("partyRejoin", "Connection lost. Trying to rejoin your party..."));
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
                        if (scopeHeaderOverrides._lmRealmTimer) {
                            clearTimeout(scopeHeaderOverrides._lmRealmTimer);
                            scopeHeaderOverrides._lmRealmTimer = null;
                        }
                        scopeHeaderOverrides._lmFindGaveUp = true;
                        if (self.legendmod && typeof self.legendmod._lmConnTo === "function") self.legendmod._lmConnTo('gave-up', 'master gave up', 'reconnect-wait');
                        if (typeof scopeHeaderOverrides._lmShowRealmStopToast === "function") {
                            scopeHeaderOverrides._lmShowRealmStopToast(!!(scopeHeaderOverrides.accessToken || scopeHeaderOverrides.context || window.loggedIn));
                        }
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
        /** @param {string} [previousMode] */
        _lmPartyJoinFailed(previousMode) {
            this.partyToken = "";
            this.setGameMode(previousMode && previousMode !== ":party" ? previousMode : ":ffa", false);
            this.replaceHistoryState(self.location.pathname + self.location.search);
            this.reconnect(false, "party-join-failed");
        },
        /** @param {string} value */
        setPartyState(value) {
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
        /** @param {unknown} body @param {number | null} [generation] */
        connect(body, generation) {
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
        /** @param {boolean} [table] @param {string} [reason] */
        reconnect(table, reason) {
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
        /** @param {boolean} [clearGiveUp] */
        _lmResetRealmRecovery(clearGiveUp) {
            this._lmRealmTries = 0;
            this._lmRealmToasted = false;
            this._lmFindGen = null;
            if (this._lmRealmTimer) {
                clearTimeout(this._lmRealmTimer);
                this._lmRealmTimer = null;
            }
            if (clearGiveUp) this._lmFindGaveUp = false;
        },
        /* A connection master did not start takes over: a findServer reply or backoff, a delayed
         * auto-reconnect (onDisconnect's doReconnect) and the realm watchdog still pending see a newer
         * generation and stop; they moved the player back to an agar.io arena. Callers: core.connect
         * (a private server, World Spectate, a captcha reconnect...: url, which master.reconnect(true)
         * then reopens instead of serverIP) and Practice's start (no url: no server to reopen). */
        /** @param {string} [url] */
        _lmSupersede(url) {
            this.connectionGeneration++;
            this.curValidFindServer++;
            clearTimeout(this.findServerTimer);
            this.findServerTimer = null;
            this._lmResetRealmRecovery(true);
            if (!url) return;
            this._lmDirectGen = this.connectionGeneration;
            this._lmDirectWs = url;
            this._lastConnectAt = Date.now();
        },
        /** @param {boolean} [hasAuth] */
        _lmShowRealmStopToast(hasAuth) {
            if (this._lmRealmToasted || typeof toastr === "undefined") return;
            this._lmRealmToasted = true;
            if (hasAuth) {
                toastr.error(_lmMTag('server') + _lmMT("game2.disc.realmAuth", "Not authorized by realm") + ". " + _lmMT("connDrops", "The connection keeps dropping. Press Play or change the server to try again."));
            } else {
                toastr.error(_lmMTag('server') + _lmMT("game2.disc.realmAuth", "Not authorized by realm") + ". " + _lmMT("noServer", "Could not find a server. Press Play, or change the region or mode, to try again."));
            }
        },
        onConnect() {
            /* a server is joined (also by token or a private server): Play no longer reconnects */
            this._lmFindGaveUp = false;
            this.connectionActive = true;
            this.intentionalDisconnect = false;
            this.pendingConnection = null;

            if (this.gameMode === ":party") {
                this.updatePartyToken();
            }
        },
        onDisconnect() {
            var wasIntentional = this.intentionalDisconnect;
            var pending = this.pendingConnection;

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
                }

                return;
            }

            if (wasIntentional) {
                console.log(
                    "[Master] Intended disconnect ignored:",
                    this.reconnectReason || "connection replacement"
                );
                return;
            }

            /*
             * Reason sent by the server (protobuf type 20) just before closing.
             * 3 login elsewhere, 5 banned, 10 user deleted: reconnecting only
             * kicks the other session again / fails again, so stop.
             * 14 invalid token, 15 expired token: reconnect as guest instead of
             * resending the same dead token in a loop.
             */
            var dcCtx = arguments[0];
            var lastDisconnect = window._lmLastDisconnect;
            var dcMismatch = !!(dcCtx && lastDisconnect && (
                (lastDisconnect.connectSeq != null && dcCtx.connectSeq != null && lastDisconnect.connectSeq !== dcCtx.connectSeq) ||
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
                return;
            }

            /* AP-18: the closed connection got opcode 128 (client version rejected): another
             * server would reject it the same way, so no automatic reconnect or server hop and
             * no "connection keeps dropping" message. Play / a server pick connects again. */
            if (dcCtx && dcCtx.clientOutdated === true) {
                console.log("[Master] Not reconnecting: client version rejected by the server");
                return;
            }

            /* AUTH-01 fix: reason 11 (not authorized by realm) means the realm
             * rejected this connection/session. Try AT MOST ONE fresh arena (or
             * party rejoin); if rejected again, stop in a recoverable UI state
             * instead of looping forever. Keep valid social identity distinct from
             * expired-token (14/15) logout. */
            if (serverReason === 11) {
                var hasAuth = !!(this.accessToken || this.context || window.loggedIn);
                window._lwReconnecting = false;
                this._unexpectedFails = 0;
                if (this._lmRealmTimer) {
                    clearTimeout(this._lmRealmTimer);
                    this._lmRealmTimer = null;
                }
                if ((this._lmRealmTries || 0) >= 1) {
                    console.warn("[Master] Realm rejected again (reason 11), stopping recovery (" + (hasAuth ? "auth denial" : "guest refusal") + ")");
                    clearTimeout(this.findServerTimer);
                    this.findServerTimer = null;
                    this._lmFindGen = null;
                    this._lmFindGaveUp = true;
                    ++this.connectionGeneration;
                    if (window.legendmod) window.legendmod.accessTokenSent = false;
                    if (typeof this._lmShowRealmStopToast === "function") {
                        this._lmShowRealmStopToast(hasAuth);
                    }
                    return;
                }
                this._lmRealmTries = 1;
                console.warn("[Master] Realm rejected connection (reason 11), trying one recovery server (" + (hasAuth ? "authenticated" : "guest") + ")");
                var realmMaster = this;
                /** @type {number} */ var realmGeneration;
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
                    if (realmMaster.connectionGeneration !== realmGeneration) return;
                    if (!realmMaster.connectionActive) {
                        clearTimeout(realmMaster.findServerTimer);
                        realmMaster.findServerTimer = null;
                        realmMaster._lmFindGen = null;
                        realmMaster._lmFindGaveUp = true;
                        if (self.legendmod && typeof self.legendmod._lmConnTo === "function") self.legendmod._lmConnTo('gave-up', 'master gave up', 'reconnect-wait');
                        ++realmMaster.connectionGeneration;
                        var stillHasAuth = !!(realmMaster.accessToken || realmMaster.context || window.loggedIn);
                        if (typeof realmMaster._lmShowRealmStopToast === "function") {
                            realmMaster._lmShowRealmStopToast(stillHasAuth);
                        }
                    }
                /* longer than findServer's own budget (3 tries x 10 s request timeout + 1 s and 2 s
                 * backoff) plus the socket open: 20 s cut off a slow 2nd/3rd try that was working */
                }, 45000);
                return;
            }

            var dropToken = serverReason === 14 || serverReason === 15;

            console.log("[Master] Unexpected disconnect; reconnecting");

            window._lwReconnecting = true;

            if (dropToken) {
                this.accessToken = null;
                window.loggedIn = false;
                /*
                 * Reason 14/15: the token expired, but the Google/FB session is
                 * usually still valid (Delta requests a refresh here). Get a fresh
                 * token silently and log in again; only ask the user if that fails.
                 * Check authGeneration (not connectionGeneration, because doReconnect
                 * below bumps connectionGeneration immediately).
                 */
                var dropAuthGen = this.authGeneration || 0;
                var refreshMaster = this;
                this.refreshSocialToken(true, /** @param {boolean} ok */ function (ok) {
                    if ((refreshMaster.authGeneration || 0) !== dropAuthGen) {
                        return;
                    }
                    if (ok) {
                        window.loggedIn = true;
                        if (window.legendmod) window.legendmod.accessTokenSent = false;
                        refreshMaster.login();
                    } else {
                        /* no token came back: the session is over, so the provider no longer counts as
                         * logged in (_lmHasLoginSession, realm hasAuth) and the menu shows the login buttons */
                        refreshMaster.context = "";
                        if (typeof $ === "function") $("#helloContainer").attr("data-logged-in", "0");
                        if (typeof toastr !== "undefined") {
                            toastr.warning(_lmMTag('server') + _lmMT("loginExpired", "Your login expired. Please log in again."));
                        }
                    }
                });
            }

            /*
             * Back off on repeated failures: a server that accepts and then closes
             * (rejected version, kick) used to be retried every ~0.5 s forever.
             * The counter resets once a connection lasted more than a minute.
             */
            if (Date.now() - (this._lastConnectAt || 0) > 60000) this._unexpectedFails = 0;
            this._unexpectedFails = (this._unexpectedFails || 0) + 1;
            if (this._unexpectedFails > 8) {
                this._unexpectedFails = 0;
                window._lwReconnecting = false;
                /* the same gave-up state as findServer's: Play stays enabled (lmPlayBlockReason)
                 * and reconnects (setNick), as the toast says */
                this._lmFindGaveUp = true;
                console.warn("[Master] Giving up after 8 failed reconnects");
                if (typeof toastr !== "undefined") {
                    toastr.error(_lmMTag('server') + _lmMT("connDrops", "The connection keeps dropping. Press Play or change the server to try again."));
                }
                return;
            }

            var master = this;
            var reconnectGeneration = this.connectionGeneration;
            var doReconnect = function () {
                /* The user changed region/server meanwhile: their connect wins. */
                if (master.connectionGeneration !== reconnectGeneration) return;
                /* The first two retries reopen the same arena (or the arena joined by token/link),
                 * so a network blip does not drop the player into a random arena of the region;
                 * if that arena is gone, later retries search for a new one. */
                var lmNow = self.legendmod;
                var onAgario = !lmNow || !lmNow.serverType || lmNow.serverType === "agario";
                var sameServer = onAgario && master._unexpectedFails <= 2 &&
                    (!!master.serverIP || master._lmDirectGen === master.connectionGeneration);
                master.reconnect(sameServer, sameServer ? "unexpected-disconnect-same-server" : "unexpected-disconnect");
            };
            var reconnectDelay = this._unexpectedFails <= 1 ? 0 : Math.min(30000, 1000 * Math.pow(2, this._unexpectedFails - 2));
            if (reconnectDelay > 0) {
                console.log("[Master] Reconnect attempt " + this._unexpectedFails + " in " + reconnectDelay + " ms");
                setTimeout(doReconnect, reconnectDelay);
            } else {
                doReconnect();
            }

            /* Only the newest reconnect may clear the flag: an older timer used to clear
             * it while a later, longer-delayed reconnect was still pending. */
            if (this._lwReconnectingTimer) clearTimeout(this._lwReconnectingTimer);
            this._lwReconnectingTimer = setTimeout(function() {
                master._lwReconnectingTimer = null;
                window._lwReconnecting = false;
            }, 3000 + reconnectDelay);
        },
        recaptchaRequested() {
            window.agarCaptcha.requestCaptcha(true);
        },
        /** @param {string} mmCoreSplitViewBlock */
        sendRecaptchaResponse(mmCoreSplitViewBlock) {
            if (self.core) {
					self.core.recaptchaHandlerResponse(mmCoreSplitViewBlock);				
			}
        },
        /** @param {string} n */
        notifyToken(n) {
            this.sendRecaptchaResponse(n);
        },
        /* Play / Spectate after a give-up connect again, as its toast says: master's own (no server
         * found, 8 drops, realm refusals: a new agar.io arena) or the private server's retries
         * (LM state 'gave-up' without master's: LM._lmReopenLost reopens that server) */
        /** @param {string} reason */
        _lmPlayReconnect(reason) {
            if (this._lmFindGaveUp) {
                if (typeof this._lmResetRealmRecovery === "function") this._lmResetRealmRecovery(true);
                else this._lmFindGaveUp = false;
                this.reconnect(false, reason);
                return;
            }
            var lm = self.legendmod;
            if (lm && lm._lmConnState === "gave-up" && typeof lm._lmReopenLost === "function") lm._lmReopenLost();
        },
        setNick() {
            this._lmPlayReconnect("play-after-no-server");
            this.login();
            var result = $("#nick").val();
            //if (result && result.length > 15) {
			if (result && fancyCount2(result) > 15) {
				while (fancyCount2(result) > 15) {
					result= result.slice(0,-1)
				}
                //result = result.substring(0, 15);
            }
            if (self.core) {
                self.core.sendNick(result);
            }
        },
/*		
        setNick() {
            this.login();
            var result = $("#nick").val();
            if (result && result.length > 15) {	
                result = result.substring(0, 15);
            }
            if (self.core) {
                self.core.sendNick(result);
            }
        },	
*/		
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
        /** @param {string} name */
        replaceHistoryState(name) {
            if (self.history && self.history.replaceState) {
                self.history.replaceState({}, self.document.title, name);
            }
        },
        facebookLogin() {
            self.facebookLogin();
        },
        /** @param {string} session */
        doLoginWithFB(session) {
            var prevContext = this._lmEndDiscordLogin(this.context);
            if (this.context !== "facebook" || this.accessToken !== session) this._lmMonitorProfile = null;
            this.context = "facebook";
            /* A new token may be sent while this connection is not logged in yet
             * (an earlier attempt got no login response). */
            if (window.legendmod && !window.legendmod.loginConfirmed) window.legendmod.accessTokenSent = false;
            this.accessToken = session;
            this._tokenTime = Date.now();
            this._startTokenRefresh();
            this._reloginOnProviderSwitch(prevContext);
        },
        /** @param {string} value */
        doLoginWithGPlus(value) {
            var prevContext = this._lmEndDiscordLogin(this.context);
            if (this.context !== "google" || this.accessToken !== value) this._lmMonitorProfile = null;
            this.context = "google";
            /* A new token may be sent while this connection is not logged in yet
             * (an earlier attempt got no login response). */
            if (window.legendmod && !window.legendmod.loginConfirmed) window.legendmod.accessTokenSent = false;
            this.accessToken = value;
            this._tokenTime = Date.now();
            this._startTokenRefresh();
            this._reloginOnProviderSwitch(prevContext);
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
        /** @param {string | null} prevContext */
        _lmEndDiscordLogin(prevContext) {
            var a = window._lwAuth;
            if (prevContext || !a || a.provider !== "discord" || !a.state || a.state === "idle") return prevContext;
            if (typeof window._lwResetAuthState === "function") window._lwResetAuthState();
            return "discord";
        },
        /** @param {string | null} prevContext */
        _reloginOnProviderSwitch(prevContext) {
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
         * onDone(ok), optional, is called once with the result. */
        /** @param {boolean} [force] @param {(ok: boolean) => void} [onDone] */
        refreshSocialToken(force, onDone) {
            var doneCalled = false;
            /** @param {boolean} ok */
            var done = function (ok) {
                if (doneCalled) return;
                doneCalled = true;
                if (typeof onDone === "function") onDone(ok);
            };
            if (!force && (!this.accessToken || Date.now() - (this._tokenTime || 0) < 40 * 60 * 1000)) return;
            var m = this;
            var refreshAuthGen = this.authGeneration || 0;
            try {
                if (this.context === "google" && self.gapi && self.gapi.auth2) {
                    var authInstance = self.gapi.auth2.getAuthInstance();
                    var googleUser = authInstance && authInstance.isSignedIn.get() ? authInstance.currentUser.get() : null;
                    if (googleUser && typeof googleUser.reloadAuthResponse === "function") {
                        googleUser.reloadAuthResponse().then(/** @param {{ id_token?: string } | null | undefined} auth */ function (auth) {
                            if (refreshAuthGen !== (m.authGeneration || 0)) { done(false); return; }
                            if (auth && auth.id_token && m.context === "google") {
                                _lmRefreshMonitorProfile(m, "google", auth.id_token);
                                m.accessToken = auth.id_token;
                                m._tokenTime = Date.now();
                                done(true);
                            } else {
                                done(false);
                            }
                        }).catch(/** @param {unknown} err */ function (err) {
                            console.warn("[Master] Google token refresh failed:", err);
                            done(false);
                        });
                    } else {
                        done(false);
                    }
                } else if (this.context === "google" && typeof window._lmGisRefresh === "function") {
                    /* our domains (Google Identity Services): silent re-sign-in of a returning user */
                    window._lmGisRefresh(/** @param {string | null | undefined} idToken */ function (idToken) {
                        if (refreshAuthGen !== (m.authGeneration || 0)) { done(false); return; }
                        if (idToken && m.context === "google") {
                            _lmRefreshMonitorProfile(m, "google", idToken);
                            m.accessToken = idToken;
                            m._tokenTime = Date.now();
                            done(true);
                        } else {
                            done(false);
                        }
                    });
                } else if (this.context === "facebook" && self.FB && typeof self.FB.getLoginStatus === "function") {
                    self.FB.getLoginStatus(/** @param {{ status?: string, authResponse?: { accessToken?: string, userID?: string } | null } | null | undefined} res */ function (res) {
                        if (refreshAuthGen !== (m.authGeneration || 0)) { done(false); return; }
                        if (res && res.status === "connected" && res.authResponse && res.authResponse.accessToken && m.context === "facebook") {
                            _lmRefreshMonitorProfile(m, "facebook", res.authResponse.accessToken, res.authResponse.userID);
                            m.accessToken = res.authResponse.accessToken;
                            m._tokenTime = Date.now();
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
             * its 60 s wait), not left waiting for that timeout */
            if (window.MultiPending && typeof window.MultiPending._lmLoginEnd === "function") window.MultiPending._lmLoginEnd(true);
            if (typeof window.MultiPending !== "undefined") window.MultiPending = null;
            this._lmMonitorProfile = null;
            this.accessToken = null;
            /* Multibox tokens belong to the session that is ending too. */
            this.accessTokenGPlus = null;
            this.accessTokenFB = null;
			this.context = "";
			/* Allow the next login on this connection to send its token. */
			if (window.legendmod) window.legendmod.accessTokenSent = false;
			if (window.legendmod) window.legendmod.loginConfirmed = false;
			if (this._tokenRefreshTimer) {
				clearInterval(this._tokenRefreshTimer);
				this._tokenRefreshTimer = null;
			}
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
			window.loggedIn=false;
            //            this.reconnect();
        },
        setUI() {
            var chat = this;
            $("[data-itr]").each(/** @this {HTMLElement} */ function() {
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
            $(".btn-play, .btn-play-guest").on("click", /** @param {Event} result */ function(result) {
                result.preventDefault();
                chat.setNick();
            });
            $(".btn-spectate").on("click", /** @param {Event} result */ function(result) {
                result.preventDefault();
                chat.spectate();
            });
            $("#create-party-btn-2").on("click", /** @param {Event} event */ function(event) {
                event.preventDefault();
                chat.createParty();
            });
            $("#join-party-btn-2").on("click", /** @param {Event} result */ function(result) {
                result.preventDefault();
                chat.joinParty($("#party-token").val());
            });
            self.toggleSocialLogin = function() {
                $("#socialLoginContainer").toggle();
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
                    }, /** @param {any} response the Facebook SDK reply (checked below) */ function(response) {
						if (friendsAuthGen !== (friendsMaster.authGeneration || 0) || friendsMaster.context !== "facebook") return;
						if (response != null && response.data != null) {
							window.facebookFriends=response.data;							
                            var _g = 0;
							window.friends=[];
                            while (_g < response.data.length) {
                                window.friends.push(response.data[_g].id);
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
