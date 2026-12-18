// @ts-check
/* master-config.js — CDN endpoints, i18n/monitor helpers, EnvConfig/GameConfiguration loaders & shared master headers.
 * Extracted from LMexpress/engine/ogario.v4.master.js.
 */
//v12.84
var consoleMsgLMMaster = "[Master] ";
/* translated text from window.lmT (ogario.v4.js); English when it is not loaded */
/* A text from the language packs (developers/i18n/src); en (with the same {0} placeholders) only when
 * the packs did not load at all */
function _lmMT(key: string, en: string, vars?: unknown): string {
    try { var s = window.lmT && window.lmT(key, vars); if (s && s !== key) return s; } catch (e) { }
    return window.LMi18n ? window.LMi18n.format(en, vars) : en;
}
/* HTML escape of the toast texts. _lmG1e (engine/core/stats/history-badges.js) can load after the master
 * scripts (the Facebook SDK may call fbAsyncInit early): then LM.utils.escapeHtml, else the same set inline
 * (owner: utils/html-escape.js) */
function _lmMEsc(s: unknown): string {
    if (typeof window._lmG1e === 'function') return window._lmG1e(s);
    var e = window.LM && window.LM.utils && window.LM.utils.escapeHtml;
    return e ? e(s) : String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;');
}
/* "[Master]:" / "[SERVER]:" in front of a toast, in the chosen language */
/* "server" for [SERVER], else [Master] */
function _lmMTag(which?: string): string {
    return '<b>[' + (which === 'server' ? _lmMT('pack.server', 'SERVER') : _lmMT('misc.login.tagMaster', 'Master')) + ']:</b> ';
}
/* The profile name: the player's name, or "Guest" in the chosen language (data-i18n keeps that one
 * following a language change; a real name must not be replaced by it) */
/* Fresh authenticated social profile for optional Player Monitor name reporting.
 * Never restore this record from localStorage; the token is only checked in memory. */
function _lmRememberMonitorProfile(provider: string, id: unknown, first: unknown, last: unknown, token: string | null | undefined) {
    var m = window.master;
    if (!m || !id || !token || m.context !== provider || m.accessToken !== token) return;
    var p = m._lmMonitorProfile;
    if (!p || p.provider !== provider || p.id !== String(id)) {
        p = m._lmMonitorProfile = { provider: provider, id: String(id) };
    }
    p.token = token;
    p.first = String(first || '');
    p.last = String(last || '');
}
function _lmRefreshMonitorProfile(m: LmMaster, provider: string, token: string, id?: string | number | null) {
    var p = m._lmMonitorProfile;
    if (!p || p.provider !== provider) return;
    if (provider === 'google' && !id) {
        try {
            var part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
            id = (JSON.parse(atob(part + '==='.slice((part.length + 3) % 4))) as { sub?: string }).sub; /* the token's claims */
        } catch (e) { id = null; }
    }
    if (id && p.id === String(id)) p.token = token;
    else m._lmMonitorProfile = null;
}
function _lmSetProfileName(name?: string | null) {
    var el = $("#UserProfileName1");
    if (name) el.removeAttr("data-i18n").text(name);
    else el.attr("data-i18n", "misc.page.guest").text(_lmMT("misc.page.guest", "Guest"));
}
// ── Centralized URL constants (single source of truth) ──
// All other files must use these instead of hardcoding domains.
window.LM_CONFIG_CDN = "https://configs-web.agario.miniclippt.com/live";
/*
 * Normal configuration assets use configs-web.
 * Uploaded user skins use the separate non-web host.
 */
window.LM_CUSTOM_SKINS_CDN =
    "https://configs.agario.miniclippt.com/live/custom_skins";
/* This file loads before ogario.v4.js sets window.agarversion: build the same
 * value from the stored config version/id (as ogario.v4.js does) before the literal. */
/* #266 FX-WORLD-31: the one default config version (no stored, detected or set one yet); the never-written
 * Lmagarversion it was read after is gone */
window.LM_DEFAULT_AGARVERSION = "v15/10935/";
window.LM_STORED_AGARVERSION = function() {
    try {
        var cv = localStorage.getItem("EnvConfig.configVersion");
        var id = localStorage.getItem("getLatestID");
        if (cv && id && cv !== "null" && id !== "null") return "v" + cv + "/" + id + "/";
    } catch (e) { }
    return "";
};
// Computed after agarversion is known:
window.LM_CDN_BASE = function() {
    var v = window.agarversion || window.LM_STORED_AGARVERSION() || window.LM_DEFAULT_AGARVERSION;
    if (!v.endsWith('/')) v += '/';
    return window.LM_CONFIG_CDN + "/" + v;
};
window.LM_CONFIG_URL = function() {
    return window.LM_CDN_BASE() + "GameConfiguration.json";
};
window.EnvConfig = {};
/* a blocked storage (a third-party frame, a strict privacy mode) throws: null, as nothing stored. Inline:
 * ogario.v4.master.js can load this file before utils/_namespace.js (window.lmUtil) */
window.EnvConfig.fb_app_id = window.EnvConfig.google_client_id = window.EnvConfig.master_url = window.EnvConfig.configVersion = null;
try {
    window.EnvConfig.fb_app_id = self.localStorage.getItem("EnvConfig.fb_app_id");
    window.EnvConfig.google_client_id = self.localStorage.getItem("EnvConfig.google_client_id");
    window.EnvConfig.master_url = self.localStorage.getItem("EnvConfig.master_url");
    window.EnvConfig.configVersion = self.localStorage.getItem("EnvConfig.configVersion");
} catch (e) { }
/* Global script compatibility alias; preserves emitted `var window = this;` under strict lib.dom typing. */
var window = (this as unknown as Window & typeof globalThis);
/* window.loggedIn: agar-identity.js owns it (lmIdentitySet, STATE-9a), false until a login */
if (
    !(
        document.URL &&
        (
            document.URL.includes("jimboy3100.github.io") ||
            document.URL.includes("expanding.land") ||
            document.URL.includes("legendmod.ml")
        )
    )
) {
    $.ajax("//agar.io/index.html", {
        error(_xhr: unknown, status: string, errorThrown: string) {
            console.debug(
                "[Master] Could not refresh EnvConfig:",
                status,
                errorThrown
            );
        },
        success(sketchContents: unknown) {
            /* agar.io's `EnvConfig = {...}` read as data: a plain object of string / number / true / false / null
             * values (comments and a trailing comma allowed). Anything else (an identifier, a call, an operator,
             * a template, a nested object or array, text after the closing brace, or the keys __proto__,
             * constructor, prototype) gives null, so nothing from the fetched page is ever run. */
            function _lmParseEnvConfigLiteral(text: string): Record<string, string | number | boolean | null> | null {
                var i = 0, n = text.length;
                var out: Record<string, string | number | boolean | null> = {};
                function skip(): void {
                    for (;;) {
                        while (i < n && /\s/.test(text.charAt(i))) i++;
                        if (text.startsWith("//", i)) {
                            var eol = text.indexOf("\n", i);
                            i = eol < 0 ? n : eol + 1;
                        } else if (text.startsWith("/*", i)) {
                            var end = text.indexOf("*/", i + 2);
                            if (end < 0) { i = n + 1; return; }
                            i = end + 2;
                        } else return;
                    }
                }
                function str(): string | null {
                    var q = text.charAt(i), j = i + 1, raw = "";
                    while (j < n && text.charAt(j) !== q) {
                        var ch = text.charAt(j);
                        if (ch === "\\") {
                            var nx = text.charAt(j + 1);
                            raw += (q === "'" && nx === "'") ? "'" : ch + nx;
                            j += 2;
                            continue;
                        }
                        raw += (q === "'" && ch === '"') ? '\\"' : ch;
                        j++;
                    }
                    if (j >= n) return null;
                    i = j + 1;
                    try {
                        var v: unknown = JSON.parse('"' + raw + '"');
                        return typeof v === "string" ? v : null;
                    } catch (e) { return null; }
                }
                function value(): string | number | boolean | null | undefined {
                    var ch = text.charAt(i);
                    if (ch === '"' || ch === "'") { var s = str(); return s === null ? undefined : s; }
                    var num = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(text.slice(i));
                    if (num) {
                        i += num[0].length;
                        var f = Number(num[0]);
                        return isFinite(f) ? f : undefined;
                    }
                    var word = /^[A-Za-z_$][\w$]*/.exec(text.slice(i));
                    if (!word) return undefined;
                    i += word[0].length;
                    return word[0] === "true" ? true : word[0] === "false" ? false : word[0] === "null" ? null : undefined;
                }
                skip();
                if (text.charAt(i) !== "{") return null;
                i++;
                for (;;) {
                    skip();
                    if (text.charAt(i) === "}") { i++; break; }
                    var key: string | null = null;
                    var k0 = text.charAt(i);
                    if (k0 === '"' || k0 === "'") key = str();
                    else {
                        var id = /^[A-Za-z_$][\w$]*/.exec(text.slice(i));
                        if (id) { key = id[0]; i += key.length; }
                    }
                    if (key === null || key === "__proto__" || key === "constructor" || key === "prototype") return null;
                    skip();
                    if (text.charAt(i) !== ":") return null;
                    i++;
                    skip();
                    var v = value();
                    if (v === undefined) return null;
                    out[key] = v;
                    skip();
                    if (text.charAt(i) === ",") { i++; continue; }
                    if (text.charAt(i) === "}") { i++; break; }
                    return null;
                }
                skip();
                return i === n ? out : null;
            }
            if (typeof sketchContents !== "string") {
                console.warn(
                    "[Master] Agar.io index returned no text EnvConfig source"
                );
                return;
            }
            var envConfigMatch =
                sketchContents.match(
                    /EnvConfig\s*=\s*\{[^}]+\}/
                );
            if (!envConfigMatch) {
                console.warn(
                    "[Master] EnvConfig declaration was not found in Agar.io index"
                );
                return;
            }
            var envLiteral = envConfigMatch[0];
            var parsedEnv = _lmParseEnvConfigLiteral(envLiteral.slice(envLiteral.indexOf("{")));
            if (!parsedEnv) {
                console.warn(
                    "[Master] EnvConfig literal rejected (not a plain object of literals)"
                );
                return;
            }
            var env: LmEnvConfig = {};
            Object.assign(env, parsedEnv);
            window.EnvConfig = env;
            if (
                !window.EnvConfig ||
                typeof window.EnvConfig !== "object"
            ) {
                console.warn(
                    "[Master] Evaluated EnvConfig is invalid"
                );
                return;
            }
            if (window.EnvConfig.fb_app_id != null) {
                try { localStorage.setItem("EnvConfig.fb_app_id", window.EnvConfig.fb_app_id); } catch (e) { }
            }
            if (window.EnvConfig.google_client_id != null) {
                try { localStorage.setItem("EnvConfig.google_client_id", window.EnvConfig.google_client_id); } catch (e) { }
            }
            if (window.EnvConfig.master_url != null) {
                try { localStorage.setItem("EnvConfig.master_url", window.EnvConfig.master_url); } catch (e) { }
            }
            if (window.EnvConfig.configVersion != null) {
                try { localStorage.setItem("EnvConfig.configVersion", window.EnvConfig.configVersion); } catch (e) { }
            }
        },
        timeout: 10000,
        dataType: "text",
        method: "GET",
        cache: false,
        crossDomain: true
    });
}
if (window.EnvConfig.master_url != null) {
    $.ajax(window.EnvConfig.master_url + "/getLatestID", {
        error(_xhr: unknown, status: string, errorThrown: string) {
            console.warn(
                "[Master] getLatestID request failed:",
                status,
                errorThrown
            );
        },
        success(sketchContents: unknown) {
            var latestIdText = "";
            if (typeof sketchContents === "string") {
                /* Parse in an inert document: innerHTML on a div of the live page ran
                 * <img onerror> handlers from the response. */
                var latestIdDoc =
                    new DOMParser().parseFromString(
                        sketchContents,
                        "text/html"
                    );
                latestIdText =
                    String((latestIdDoc.body && latestIdDoc.body.textContent) || ""
                    ).trim();
            }
            if (!latestIdText) {
                console.warn(
                    "[Master] getLatestID returned an empty response"
                );
                return;
            }
            window.getLatestID =
                latestIdText;
            try { localStorage.setItem("getLatestID", window.getLatestID); } catch (e) { }
        },
        timeout: 10000,
        dataType: "text",
        method: "GET",
        cache: false,
        crossDomain: true
    });
}
(function (_self) {
    if (window.EnvConfig.fb_app_id && window.EnvConfig.google_client_id && window.EnvConfig.master_url) {
        //console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " window.EnvConfig loaded from //agar.io/index.html from the previous time");
        var headers: LmAgarHeaders = {
            fb_app_id: window.EnvConfig.fb_app_id,
            gplus_client_id: window.EnvConfig.google_client_id,
            master_url: window.EnvConfig.master_url.replace("https://", ""),
            endpoint_version: "v4",
            proto_version: "15.0.3",
            //client_version: 30706,
			client_version: 31129,
			//3.4.6
            client_version_string: "3.11.29",
			protocolVersion: 23
        };
    } else if (window.EnvConfig.master_url){
        var headers: LmAgarHeaders = {
            fb_app_id: 677505792353827,
            gplus_client_id: "686981379285-oroivr8u2ag1dtm3ntcs6vi05i3cpv0j.apps.googleusercontent.com",
            master_url: window.EnvConfig.master_url.replace("https://", ""),
            endpoint_version: "v4",
            proto_version: "15.0.3",
            client_version: 31129,
            client_version_string: "3.11.29",
			protocolVersion: 23
        };
		} else {
        var headers: LmAgarHeaders = {
            fb_app_id: 677505792353827,
            gplus_client_id: "686981379285-oroivr8u2ag1dtm3ntcs6vi05i3cpv0j.apps.googleusercontent.com",
            master_url: "webbouncer-live-v8-0.agario.miniclippt.com",
            endpoint_version: "v4",
            proto_version: "15.0.3",
            client_version: 31129,
            client_version_string: "3.11.29",
			protocolVersion: 23
        };
    }
	/* LW: Override Google OAuth client ID on our domains.
	 * agar.io and expanding.land are different websites with different Google projects.
	 * This ID (317663...) is for our master API headers; GIS login uses a separate ID (477064...). */
	if (window.legendModFromWebsite) {
		headers.gplus_client_id = "317663835351-aurr32dabsfaan9b367vmamutq692hcm.apps.googleusercontent.com";
	}
	window.LMagarioheaders=headers;
})(window);
window.LMGameConfiguration = null;
/* : legacy direct overrides */
window.LMGameConfigurationReady = (function() {
    var version = window.agarversion || window.LM_STORED_AGARVERSION() || window.LM_DEFAULT_AGARVERSION;
    if (!version.endsWith('/')) version += '/';
    var primaryUrl = window.LM_CONFIG_CDN + "/" + version + "GameConfiguration.json";
    var fallbackUrl = window.LM_CONFIG_URL();
    var settled = false;
    var ready = new Promise<LmGameConfiguration | null>(function(resolve) {
        function finish(configuration?: unknown, sourceUrl?: string) {
            if (settled) return;
            settled = true;
            var cfg = configuration || null;
            if (cfg && typeof cfg === 'object' && sourceUrl) {
                try {
                    Object.defineProperty(cfg, '_lmConfigMeta', {
                        value: { url: String(sourceUrl), verified: true },
                        configurable: true,
                        enumerable: false,
                        writable: true
                    });
                } catch (e) { }
            }
            try {
                Object.defineProperty(ready, '_lmResolvedUrl', {
                    value: String(sourceUrl || ''),
                    configurable: true,
                    enumerable: false,
                    writable: true
                });
            } catch (e) { }
            window.LMGameConfiguration = cfg;
            window.dispatchEvent(new CustomEvent("lm-game-configuration-ready", {
                detail: window.LMGameConfiguration
            }));
            resolve(window.LMGameConfiguration);
        }
        /*
         * fallbackUrl used to be the same file as primaryUrl, and without timeouts
         * a stalled CDN request left LMGameConfigurationReady pending forever.
         * Fall back to the mirrored copy in this repository instead.
         */
        if (fallbackUrl === primaryUrl) {
            fallbackUrl = "https://www.legendmod.ml/agario/live/GameConfiguration.json";
        }
        $.ajax({ type: "GET", url: primaryUrl, dataType: "json", timeout: 20000 })
            .done(function(cfg: unknown) { finish(cfg, primaryUrl); })
            .fail(function() {
                $.ajax({ type: "GET", url: fallbackUrl, dataType: "json", timeout: 20000 })
                    .done(function(cfg: unknown) { finish(cfg, fallbackUrl); })
                    .fail(function() { finish(null, ''); });
            });
    });
    try {
        Object.defineProperty(ready, '_lmRequestedUrl', {
            value: primaryUrl,
            configurable: true,
            enumerable: false,
            writable: true
        });
    } catch (e) { }
    return ready;
})();
function getInfo() {
    $.ajax({
        type: "GET",
        url: master.master_url_http + "/info",
        datatype: "json",
        /* the /info JSON (JSON boundary) */
        success: function(info: LmMasterInfo) {
            //$("#currentRegion").html($('#region').val());
            var regions = info.regions;
            var currentRegion;
            for (var key in regions) {
                if (key == $('#region').val()) {
                    currentRegion = regions[key];
                    break;
                }
            }
            //console.log(info);
            //console.log(currentRegion);
            if (currentRegion != undefined) {
                $("#numPlayers").html(kFormatter(currentRegion.numPlayers));
                $("#numServers").html(currentRegion.numRealms);
                $("#pps").html(Math.round(currentRegion.avgPlayersPerRealm));
            }
            $("#totalPlayers").html(kFormatter(info.totals.numPlayers));
        }
    });
}
function potionsLogout(){
$("#potions").html('<div id="potion1" class="potion">'+
                                        '<img src="https://jimboy3100.github.io/LMexpress/assets/icons/potion_empty.png" />'+
                                        '<div data-i18n="misc.page.potionEmpty">' + _lmMT("misc.page.potionEmpty", "empty") + '</div>'+
                                    '</div>'+
                                    '<div id="potion2" class="potion">'+
                                        '<img src="https://jimboy3100.github.io/LMexpress/assets/icons/potion_empty.png" />'+
                                        '<div data-i18n="misc.page.potionEmpty">' + _lmMT("misc.page.potionEmpty", "empty") + '</div>'+
                                    '</div>'+
                                   '<div id="potion3" class="potion">'+
                                        '<img src="https://jimboy3100.github.io/LMexpress/assets/icons/potion_empty.png" />'+
                                        '<div data-i18n="misc.page.potionEmpty">' + _lmMT("misc.page.potionEmpty", "empty") + '</div>'+
                                    '</div>')
$("#potions").hide()
}
function fancyCount2(str: string | null | undefined): number{
  /* visible characters: an emoji sequence (joined with U+200D, with variation selectors or skin
     tones) counts as one. Dividing by the number of U+200D segments let a long nick padded with
     joiners pass the 15-character limit. */
  str = String(str == null ? '' : str);
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
      let n = 0;
      for (const _ of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(str)) n++;
      return n;
    }
  } catch (e) { }
  const cps = Array.from(str);
  let count = 0, prevPict = false;
  for (let i = 0; i < cps.length; i++) {
    /* c: one code point of str */
    const c = cps[i], cp =  ((c.codePointAt(0)) as number);
    if (cp === 0x200d || (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0x1f3fb && cp <= 0x1f3ff)) continue;
    /* a pictograph joined to the previous one is part of the same emoji */
    if (i > 0 && cps[i - 1].codePointAt(0) === 0x200d && prevPict) continue;
    prevPict = cp >= 0x2000;
    count++;
  }
  return count;
}
function ajaxrequestMaster(){
	$.ajax("//agar.io/mc/agario.js", {
                error() {},
                /* the text of agario.js (dataType "text") */
                success(sketchContents: string) {
                    //var optionMatch = sketchContents.match(/versionString = "(\d+\.\d+\.\d+)"/);
					//var optionMatch = sketchContents.match(/{\s\s\svar\s*versionString\s?=\s?"(\d+\.\d+\.\d+)"/g);
					//var optionMatch = sketchContents.match(/versionString\s?=\s?"(\d+\.\d+\.\d+)"/g);
					var optionMatch = sketchContents.match(/versionString\s*=\s*,?"(\d+\.\d+\.\d+)"/);
					var optionMatch2 = sketchContents.match(/x-support-proto-version\","(\d+\.\d+\.\d+)"/);
                    if (optionMatch) {
						var pluginNameLast = optionMatch[1];
						console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " Current client version from agario.js:", optionMatch[1]);
						var data = window.master.parseClientVersion(pluginNameLast);
                        window.master.setClientVersion(data, pluginNameLast);
						console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " Current client version:", data, pluginNameLast);
                    }
                    if (optionMatch2) {
						var pluginName2 = optionMatch2[1];
						window.master.setxsupportprotoversion(pluginName2);
						console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " Current x-proto version:", pluginName2);
                    }
                },
                dataType: "text",
                method: "GET",
                cache: false,
                crossDomain: true
            });
}
window._lmMaster_config = true;
