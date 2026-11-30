/* profiler.js — Online auto-reconnect, fingerprint, clientProfiler, _lmG2Tag, and pickPlayerCellBySize.
 * Extracted from LMexpress/engine/ogario.v4.js (L60675-L60984).
 */
(function () {
    var LM = window.legendmod = window.legendmod || {};
    var application = window.application;
    /* Network back while an auto-reconnect is waiting: connect now instead of
     * sitting out the backoff; after the retries gave up, reopen that server
     * (still the current one). Never when a socket is already connecting/open
     * (no second socket). */
    window.addEventListener('online', function () {
        var ws = LM._reconnTimer ? LM._lmReconnWs : LM._lmReconnGaveUpWs;
        if (!ws) return;
        if (LM.socket && LM.socket.readyState <= 1) return;
        if (!LM._reconnTimer && LM.ws !== ws) return;
        if (LM._reconnTimer) clearTimeout(LM._reconnTimer);
        LM._reconnTimer = null;
        LM._lmReconnGaveUpWs = null;
        if (window.core && window.core.connect) {
            LM._lmAutoReconnect = true;
            window.core.connect(ws);
            LM._lmAutoReconnect = false;
        }
    });
    /* Protocol inventory (developer tool, off unless window._lmProtocolAuditEnabled = true in the
     * console): which raw opcodes and protobuf (102) types an official agar.io server really
     * sends, per game mode, with min/max size; the last byte of each opcode-69 ghost record
     * and the u16 after the opcode-54 header as value counts. Counts only: no payloads, names,
     * ids, tokens or coordinates. Read with lmProtocolAudit.report(), clear with .reset(). */
    window.lmProtocolAudit = (function () {
        var rows = new Map(), overflow = 0, ghostByte = null, lb54 = new Map();
        function official(lm) {
            return !!lm && lm.serverType === 'agario' && !lm.isLegendWorld &&
                String(lm.ws || '').indexOf('replay') === -1;
        }
        return {
            add: function (lm, layer, op, size) {
                if (!window._lmProtocolAuditEnabled || !official(lm)) return;
                var key = (lm.gameMode || '?') + '/' + layer + '/' + op;
                var r = rows.get(key);
                if (!r) {
                    if (rows.size >= 512) { overflow++; return; }
                    rows.set(key, r = { mode: lm.gameMode || '?', layer: layer, op: op, count: 0, min: size, max: size });
                }
                r.count++;
                if (size < r.min) r.min = size;
                if (size > r.max) r.max = size;
            },
            ghostByte: function (lm, v) {
                if (!window._lmProtocolAuditEnabled || !official(lm)) return;
                (ghostByte || (ghostByte = new Uint32Array(256)))[v & 255]++;
            },
            lb54: function (lm, v) {
                if (!window._lmProtocolAuditEnabled || !official(lm)) return;
                if (lb54.size < 64 || lb54.has(v)) lb54.set(v, (lb54.get(v) || 0) + 1);
            },
            report: function () {
                var g = {};
                if (ghostByte) for (var i = 0; i < 256; i++) if (ghostByte[i]) g[i] = ghostByte[i];
                return {
                    rows: Array.from(rows.values(), function (r) { return Object.assign({}, r); })
                        .sort(function (a, b) { return a.layer < b.layer ? -1 : a.layer > b.layer ? 1 : a.op - b.op; }),
                    overflow: overflow, ghostLastByte: g, lb54Header: Object.fromEntries(lb54)
                };
            },
            reset: function () { rows.clear(); overflow = 0; ghostByte = null; lb54.clear(); }
        };
    })();
    // ── Garix fingerprint: generated lazily on first Garix connection ──
    LM._generateGarixFingerprint = async function () {
        if (LM.garixFingerprint) return; // already generated
        try {
            var canvas = document.createElement("canvas");
            var ctx = canvas.getContext("2d");
            ctx.textBaseline = "top";
            ctx.font = "14px Arial";
            ctx.fillStyle = "#f60";
            ctx.fillRect(125, 1, 62, 20);
            ctx.fillStyle = "#069";
            ctx.fillText("garix.io fp", 2, 15);
            ctx.fillStyle = "rgba(102,204,0,0.7)";
            ctx.fillText("garix.io fp", 4, 17);
            var canvasData = canvas.toDataURL();
            var webgl = "";
            try {
                var gl = document.createElement("canvas").getContext("webgl");
                var ext = gl.getExtension("WEBGL_debug_renderer_info");
                if (ext) webgl = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
            } catch (e) { }
            var raw = [navigator.userAgent, screen.width + "x" + screen.height + "x" + screen.colorDepth, navigator.language, navigator.hardwareConcurrency || 0, new Date().getTimezoneOffset(), canvasData.slice(-50), webgl].join("|");
            var encoder = new TextEncoder();
            var data = encoder.encode(raw);
            var hashBuffer = await crypto.subtle.digest("SHA-256", data);
            var hashArray = Array.from(new Uint8Array(hashBuffer));
            var hex = hashArray.map(function (b) { return b.toString(16).padStart(2, "0"); }).join("");
            LM.garixFingerprint = hex.slice(0, 32);
            console.log('[Garix] Fingerprint generated:', LM.garixFingerprint);
        } catch (e) {
            console.warn('[Garix] Fingerprint generation failed:', e);
        }
    };
    try {
        if (window.top !== window.self) {
            window.top.legendmod = LM;
            if (typeof defaultSettings !== 'undefined') window.top.defaultSettings = defaultSettings;
            if (typeof core !== 'undefined') window.top.core = core;
            if (typeof application !== 'undefined') window.top.application = application;
        }
    } catch (e) {
        // Cross-origin restriction blocks this unless CORS is disabled
    }

    window.sendAction = function (
        action
    ) {
        /* window.LM is only a UI stub; the real protocol object is LM / window.legendmod. */
        if (
            LM &&
            typeof LM
                .sendAction ===
                'function'
        ) {
            LM.sendAction(
                action
            );
        }
    };

    /* ═══════════════════════════════════════════════════════════════════════════
     * §7.5 CLIENT-SIDE PROFILER SYSTEM
     *      Sub-millisecond performance tracking for Frame Rendering, WebGL2,
     *      Packet Decoding, Physics, and DevTools Performance timeline.
     * ═══════════════════════════════════════════════════════════════════════════ */
    window.clientProfiler = {
        enabled: false,
        hudVisible: false,
        hudEl: null,
        _lastFrameTs: 0,
        /* Fixed diagnostic counters (window.lmCounters): one number per name below, always on.
         * inc(name[, n]) only adds to that number (no object, no timer, no log); an unknown name
         * throws while window._lmCountersStrict is set (the tests) and is ignored otherwise.
         * snapshot() copies them, snapshotAndReset() copies and clears them, report() adds the
         * main connection's timing (lastPacketReceived / lastValidPacket /
         * lastSuccessfulWorldUpdate, as ms ago). Read on demand: "Copy debug info" and
         * printClientProfile() show report(). */
        counters: (function () {
            var NAMES = ['invalidPackets', 'obsoleteSocketCallbacks', 'obsoleteAsyncProto', 'textureUploads', 'duplicateLoadRequests', 'leaderboardUpdates'];
            var v = Object.create(null), since = Date.now();
            for (var i = 0; i < NAMES.length; i++) v[NAMES[i]] = 0;
            function snapshot() {
                var o = {};
                for (var k = 0; k < NAMES.length; k++) o[NAMES[k]] = v[NAMES[k]];
                return o;
            }
            return {
                names: NAMES.slice(),
                inc: function (name, n) {
                    if (!(name in v)) {
                        if (window._lmCountersStrict) throw new Error('lmCounters: unknown counter ' + name);
                        return;
                    }
                    v[name] += n === undefined ? 1 : n;
                },
                snapshot: snapshot,
                snapshotAndReset: function () {
                    var o = snapshot();
                    for (var k = 0; k < NAMES.length; k++) v[NAMES[k]] = 0;
                    since = Date.now();
                    return o;
                },
                report: function () {
                    var lm = window.legendmod, now = Date.now();
                    var ago = function (t) { return t > 0 ? now - t : null; };
                    return {
                        counters: snapshot(),
                        sinceMs: now - since,
                        connection: lm ? {
                            lastPacketReceivedMsAgo: ago(lm.lastPacketReceived),
                            lastValidPacketMsAgo: ago(lm.lastValidPacket),
                            lastSuccessfulWorldUpdateMsAgo: ago(lm._lmLastWorldUpdate)
                        } : null
                    };
                }
            };
        })(),
        isEnabled() {
            return this.enabled || (typeof defaultmapsettings !== 'undefined' && !!defaultmapsettings.showDevConsole);
        },
        sync() {
            var want = this.isEnabled();
            if (want && !this.hudVisible) { this.hudVisible = true; this._createHUD(); }
            if (!want && this.hudVisible) { this.hudVisible = false; if (this.hudEl) { this.hudEl.remove(); this.hudEl = null; } }
        },
        stats: {
            frameMs: 0, frameAvgMs: '0.00', frameMinMs: 999, frameMaxMs: 0,
            cpuPct: 0, cpuAvgPct: '0.0',
            webglMs: 0, webglAvgMs: '0.00', webglMinMs: 999, webglMaxMs: 0,
            packetMs: 0, packetAvgMs: '0.00', packetMinMs: 999, packetMaxMs: 0,
            physicsMs: 0, physicsAvgMs: '0.00', physicsMinMs: 999, physicsMaxMs: 0,
            gridMs: 0, gridAvgMs: '0.00', gridMinMs: 999, gridMaxMs: 0,
            textMs: 0, textAvgMs: '0.00', textMinMs: 999, textMaxMs: 0,
            minimapMs: 0, minimapAvgMs: '0.00', minimapMinMs: 999, minimapMaxMs: 0,
            lbMs: 0, lbAvgMs: '0.00', lbMinMs: 999, lbMaxMs: 0,
            frameCount: 0, packetCount: 0
        },
        /* the last 120 samples of each part in a ring (oldest at head - n) */
        _history: (function () {
            var h = {};
            ['frame', 'cpu', 'webgl', 'packet', 'physics', 'grid', 'text', 'minimap', 'lb'].forEach(function (c) { h[c] = { buf: new Float64Array(120), head: 0, n: 0 }; });
            return h;
        })(),
        /* the averages shown, made when shown (HUD 4 times a second, printReport) */
        _avgKeys: { frame: 'frameAvgMs', cpu: 'cpuAvgPct', webgl: 'webglAvgMs', packet: 'packetAvgMs', physics: 'physicsAvgMs', grid: 'gridAvgMs', text: 'textAvgMs', minimap: 'minimapAvgMs', lb: 'lbAvgMs' },
        _hudAt: -Infinity,
        _push(cat, ms) {
            var r = this._history[cat];
            if (!r) return;
            r.buf[r.head] = ms;
            r.head = r.head === 119 ? 0 : r.head + 1;
            if (r.n < 120) r.n++;
        },
        _avg(cat) {
            var r = this._history[cat];
            if (!r || !r.n) return '0.00';
            /* oldest first, the order the sum always had */
            var sum = 0, i = r.head - r.n;
            if (i < 0) i += 120;
            for (var k = 0; k < r.n; k++) { sum += r.buf[i]; if (++i === 120) i = 0; }
            return (sum / r.n).toFixed(cat === 'cpu' ? 1 : 2);
        },
        _refreshAvgs() {
            for (var c in this._avgKeys) if (this._history[c].n) this.stats[this._avgKeys[c]] = this._avg(c);
        },
        _recordMetric(cat, msKey, avgKey, minKey, maxKey, ms) {
            if (!this.isEnabled()) return;
            this.stats[msKey] = ms;
            if (ms < this.stats[minKey]) this.stats[minKey] = ms;
            if (ms > this.stats[maxKey]) this.stats[maxKey] = ms;
            this._push(cat, ms);
        },
        recordFrame(ms) {
            this.sync();
            if (!this.isEnabled()) return;
            var now = performance.now();
            var delta = this._lastFrameTs > 0 ? (now - this._lastFrameTs) : 16.67;
            this._lastFrameTs = now;
            var cpu = Math.min(100, (ms / delta) * 100);
            this.stats.cpuPct = cpu;
            this._push('cpu', cpu);
            this.stats.frameCount++;
            this._recordMetric('frame', 'frameMs', 'frameAvgMs', 'frameMinMs', 'frameMaxMs', ms);
            if (!this.hudEl) this._createHUD();
            /* the HUD 4 times a second */
            if (now - this._hudAt >= 250) { this._hudAt = now; this._updateHUD(); }
        },
        recordWebGL(ms) { if (this.isEnabled()) this._recordMetric('webgl', 'webglMs', 'webglAvgMs', 'webglMinMs', 'webglMaxMs', ms); },
        recordPacket(ms) {
            if (!this.isEnabled()) return;
            this.stats.packetCount++;
            this._recordMetric('packet', 'packetMs', 'packetAvgMs', 'packetMinMs', 'packetMaxMs', ms);
        },
        recordPhysics(ms) { if (this.isEnabled()) this._recordMetric('physics', 'physicsMs', 'physicsAvgMs', 'physicsMinMs', 'physicsMaxMs', ms); },
        recordGrid(ms) { if (this.isEnabled()) this._recordMetric('grid', 'gridMs', 'gridAvgMs', 'gridMinMs', 'gridMaxMs', ms); },
        recordText(ms) { if (this.isEnabled()) this._recordMetric('text', 'textMs', 'textAvgMs', 'textMinMs', 'textMaxMs', ms); },
        recordMinimap(ms) { if (this.isEnabled()) this._recordMetric('minimap', 'minimapMs', 'minimapAvgMs', 'minimapMinMs', 'minimapMaxMs', ms); },
        recordLeaderboard(ms) { if (this.isEnabled()) this._recordMetric('lb', 'lbMs', 'lbAvgMs', 'lbMinMs', 'lbMaxMs', ms); },
        toggleHUD() {
            this.enabled = !this.enabled;
            this.hudVisible = this.enabled;
            if (this.hudVisible) {
                this._createHUD();
            } else if (this.hudEl) {
                this.hudEl.remove();
                this.hudEl = null;
            }
        },
        _createHUD() {
            if (this.hudEl || !document.body) return;
            var el = document.createElement('div');
            el.id = 'client-profiler-hud';
            el.style.cssText = 'position:fixed;top:12px;left:12px;z-index:999999;background:rgba(15,15,25,0.88);color:#00ffcc;font-family:Consolas,monospace;font-size:11px;line-height:1.4;padding:8px 12px;border-radius:var(--lm-radius,6px);border:1px solid rgba(0,255,204,0.4);pointer-events:none;box-shadow:0 4px 15px rgba(0,0,0,0.5);min-width:210px;';
            document.body.appendChild(el);
            this.hudEl = el;
            this._updateHUD();
        },
        _updateHUD() {
            if (!this.hudEl) return;
            this._refreshAvgs();
            var s = this.stats;
            this.hudEl.innerHTML =
                '<div style="font-weight:bold;color:#fff;border-bottom:1px solid #334;margin-bottom:4px;padding-bottom:2px;">⚡ ' + lmT('game2.profTitle') + '</div>' +
                '<div><b>' + lmT('game2.profCpu') + ':</b> <span style="color:#ffcc00;font-weight:bold;">' + s.cpuAvgPct + '%</span></div>' +
                '<div><b>' + lmT('game2.profFrame') + ':</b> ' + lmT('game2.profMs', [s.frameMs.toFixed(2), s.frameAvgMs]) + '</div>' +
                '<div><b>' + lmT('game2.profWebgl') + ':</b> ' + lmT('game2.profMs', [s.webglMs.toFixed(2), s.webglAvgMs]) + '</div>' +
                '<div><b>' + lmT('game2.profText') + ':</b> ' + lmT('game2.profMs', [s.textMs.toFixed(2), s.textAvgMs]) + '</div>' +
                '<div><b>' + lmT('game2.profPacket') + ':</b> ' + lmT('game2.profMs', [s.packetMs.toFixed(2), s.packetAvgMs]) + '</div>' +
                '<div><b>' + lmT('game2.profPhysics') + ':</b> ' + lmT('game2.profMs', [s.physicsMs.toFixed(2), s.physicsAvgMs]) + '</div>' +
                '<div><b>' + lmT('game2.profLb') + ':</b> ' + s.lbMs.toFixed(2) + 'ms</div>';
        },
        printReport() {
            this._refreshAvgs();
            var frameAvg = parseFloat(this.stats.frameAvgMs) || 0.001;
            function calcPct(catAvg) {
                var val = parseFloat(catAvg) || 0;
                return frameAvg > 0 ? ((val / frameAvg) * 100).toFixed(1) + '%' : '0%';
            }
            console.group('%c ⚡ LegendMod Subsystem Performance Profiler ⚡ ', 'background: #1e1e2e; color: #00e5ff; font-weight: bold; font-size: 14px; padding: 4px;');
            console.table({
                '0. Main Thread CPU Load': { 'Last': this.stats.cpuPct.toFixed(1) + '%', 'Avg': this.stats.cpuAvgPct + '%', 'Min': '-', 'Max': '-', '% Frame': 'Main Thread %' },
                '1. Total Frame Draw': { 'Last': this.stats.frameMs.toFixed(2) + 'ms', 'Avg': this.stats.frameAvgMs + 'ms', 'Min': (this.stats.frameMinMs === 999 ? 0 : this.stats.frameMinMs).toFixed(2) + 'ms', 'Max': this.stats.frameMaxMs.toFixed(2) + 'ms', '% Frame': '100%' },
                '2. WebGL2 Batch Draw': { 'Last': this.stats.webglMs.toFixed(2) + 'ms', 'Avg': this.stats.webglAvgMs + 'ms', 'Min': (this.stats.webglMinMs === 999 ? 0 : this.stats.webglMinMs).toFixed(2) + 'ms', 'Max': this.stats.webglMaxMs.toFixed(2) + 'ms', '% Frame': calcPct(this.stats.webglAvgMs) },
                '3. Grid & Map Borders': { 'Last': this.stats.gridMs.toFixed(2) + 'ms', 'Avg': this.stats.gridAvgMs + 'ms', 'Min': (this.stats.gridMinMs === 999 ? 0 : this.stats.gridMinMs).toFixed(2) + 'ms', 'Max': this.stats.gridMaxMs.toFixed(2) + 'ms', '% Frame': calcPct(this.stats.gridAvgMs) },
                '4. Nick & Mass Text': { 'Last': this.stats.textMs.toFixed(2) + 'ms', 'Avg': this.stats.textAvgMs + 'ms', 'Min': (this.stats.textMinMs === 999 ? 0 : this.stats.textMinMs).toFixed(2) + 'ms', 'Max': this.stats.textMaxMs.toFixed(2) + 'ms', '% Frame': calcPct(this.stats.textAvgMs) },
                '5. Minimap & Radar': { 'Last': this.stats.minimapMs.toFixed(2) + 'ms', 'Avg': this.stats.minimapAvgMs + 'ms', 'Min': (this.stats.minimapMinMs === 999 ? 0 : this.stats.minimapMinMs).toFixed(2) + 'ms', 'Max': this.stats.minimapMaxMs.toFixed(2) + 'ms', '% Frame': calcPct(this.stats.minimapAvgMs) },
                '6. Leaderboard Processing': { 'Last': this.stats.lbMs.toFixed(2) + 'ms', 'Avg': this.stats.lbAvgMs + 'ms', 'Min': (this.stats.lbMinMs === 999 ? 0 : this.stats.lbMinMs).toFixed(2) + 'ms', 'Max': this.stats.lbMaxMs.toFixed(2) + 'ms', '% Frame': calcPct(this.stats.lbAvgMs) },
                '7. Packet 16 Decode (WS)': { 'Last': this.stats.packetMs.toFixed(2) + 'ms', 'Avg': this.stats.packetAvgMs + 'ms', 'Min': (this.stats.packetMinMs === 999 ? 0 : this.stats.packetMinMs).toFixed(2) + 'ms', 'Max': this.stats.packetMaxMs.toFixed(2) + 'ms', '% Frame': 'Async' },
                '8. Physics & Jelly Motion': { 'Last': this.stats.physicsMs.toFixed(2) + 'ms', 'Avg': this.stats.physicsAvgMs + 'ms', 'Min': (this.stats.physicsMinMs === 999 ? 0 : this.stats.physicsMinMs).toFixed(2) + 'ms', 'Max': this.stats.physicsMaxMs.toFixed(2) + 'ms', '% Frame': calcPct(this.stats.physicsAvgMs) }
            });
            console.log('Total Frames Sampled:', this.stats.frameCount, '| Packets Processed:', this.stats.packetCount);
            console.log('Counters:', this.counters.report());
            console.groupEnd();
        }
    };

    window.lmCounters = window.clientProfiler.counters;
    window.toggleClientProfilerHUD = function () {
        if (window.clientProfiler) window.clientProfiler.toggleHUD();
    };
    window.printClientProfile = function () { window.clientProfiler.printReport(); };
    window.startProfile = function (label) { console.profile(label || 'LegendMod_ClientProfile'); };
    window.stopProfile = function (label) { console.profileEnd(label || 'LegendMod_ClientProfile'); };
/* The bold "[SERVER]:" style prefix of the toasts in the chosen language (game2.tag.* in developers/i18n/src/game2.json). */
})();
function _lmG2Tag(tag) { /* i18n-ok: the key is game2.tag.<tag> */ return '<b>[' + window.lmT('game2.tag.' + tag) + ']:</b> '; }

/*
 * Select the actual smallest/biggest player cell by size.
 *
 * NEVER assume playerCells[] is sorted.
 * Multibox, removal, interpolation and packet ordering can all invalidate
 * the old [0] / [length - 1] assumption.
 */
function pickPlayerCellBySize(players, selectBiggest) {
    if (!players || !players.length) {
        return null;
    }

    var selected = null;
    var selectedSize =
        selectBiggest
            ? -Infinity
            : Infinity;

    for (
        var i = 0;
        i < players.length;
        i++
    ) {
        var cell =
            players[i];

        if (!cell) {
            continue;
        }

        /*
         * targetSize is the latest authoritative server radius.
         * Fall back to interpolated size when targetSize is unavailable.
         */
        var size =
            Number(
                cell.targetSize
            );

        if (
            !Number.isFinite(size) ||
            size <= 0
        ) {
            size =
                Number(
                    cell.size
                );
        }

        if (
            !Number.isFinite(size) ||
            size <= 0
        ) {
            continue;
        }

        if (
            !selected ||
            (
                selectBiggest
                    ? size > selectedSize
                    : size < selectedSize
            )
        ) {
            selected =
                cell;

            selectedSize =
                size;
        }
    }

    return selected;
}

window._lmG2Tag = _lmG2Tag;
window.pickPlayerCellBySize = pickPlayerCellBySize;
window._lmCore_profiler = true;
