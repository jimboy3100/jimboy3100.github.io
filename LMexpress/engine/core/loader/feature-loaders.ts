/* feature-loaders.js — Expanding Land link rewriter and modular feature script loaders.
 * Extracted from LMexpress/engine/ogario.v4.js (L93834-L94118).
 */
(function () {
    /* Required core inventory: generated from ogario.v4.js MODULES (excluding this file). */
    if (markRequiredFailure('', true)) {
        window._lmEngineBootReady = false;
        return;
    }
    /* lm-required-core:begin */
    var requiredCore: [LmLoadFlag, string][] = [
        ['_lmCore_boot_lib_guard', 'boot/lib-guard.js'],
        ['_lmCore_mb_players', 'multibox/mb-players.js'],
        ['_lmCore_history_badges', 'stats/history-badges.js'],
        ['_lmCore_private_rooms', 'rooms/private-rooms.js'],
        ['_lmCore_mb_ghosts', 'multibox/mb-ghosts.js'],
        ['_lmCore_mb_feed_match', 'multibox/mb-feed-match.js'],
        ['_lmCore_mb_looks', 'multibox/mb-looks.js'],
        ['_lmCore_mb_twins', 'multibox/mb-twins.js'],
        ['_lmCore_mb_observations', 'multibox/mb-observations.js'],
        ['_lmCore_mb_motion_conf', 'multibox/mb-motion-conf.js'],
        ['_lmCore_mb_food_store', 'multibox/mb-food-store.js'],
        ['_lmCore_mb_food_frame', 'multibox/mb-food-frame.js'],
        ['_lmCore_mb_food_dedup', 'multibox/mb-food-dedup.js'],
        ['_lmCore_mb_camera_hud', 'multibox/mb-camera-hud.js'],
        ['_lmCore_agar_identity', 'agar-config/agar-identity.js'],
        ['_lmCore_agar_auth', 'agar-config/agar-auth.js'],
        ['_lmCore_runtime_globals', 'boot/runtime-globals.js'],
        ['_lmCore_replay_recorder', 'replay/replay-recorder.js'],
        ['_lmCore_agar_actions', 'agar-config/agar-actions.js'],
        ['_lmCore_byte_reader', 'world/byte-reader.js'],
        ['_lmCore_native_proto', 'world/native-proto.js'],
        ['_lmCore_xp_panel', 'app/xp-panel.js'],
        ['_lmCore_video_skins', 'app/video-skins.js'],
        ['_lmCore_config_index', 'agar-config/config-index.js'],
        ['_lmCore_config_values', 'agar-config/config-values.js'],
        ['_lmCore_config_catalog', 'agar-config/config-catalog.js'],
        ['_lmCore_config_evaluators', 'agar-config/config-evaluators.js'],
        ['_lmCore_config_party', 'agar-config/config-party.js'],
        ['_lmCore_config_challenges', 'agar-config/config-challenges.js'],
        ['_lmCore_config_products', 'agar-config/config-products.js'],
        ['_lmCore_config_events', 'agar-config/config-events.js'],
        ['_lmCore_config_economy', 'agar-config/config-economy.js'],
        ['_lmCore_theme_presets', 'settings/theme-presets.js'],
        ['_lmCore_world_el_teams', 'world/el-teams.js'],
        ['_lmCore_map_settings', 'settings/map-settings.js'],
        ['_lmCore_setting_writer', 'settings/setting-writer.js'],
        ['_lmCore_render_backend_pref', 'settings/render-backend-pref.js'],
        ['_lmCore_settings_theme', 'settings/settings-theme.js'],
        ['_lmCore_app_theme_controls', 'app/app-theme-controls.js'],
        ['_lmCore_app_theme_apply', 'app/app-theme-apply.js'],
        ['_lmCore_app_helpers', 'app/app-helpers.js'],
        ['_lmCore_app_core', 'app/app-core.js'],
        ['_lmCore_app_input_actions', 'app/app-input-actions.js'],
        ['_lmCore_app_visibility', 'app/app-visibility.js'],
        ['_lmCore_app_respawn', 'app/app-respawn.js'],
        ['_lmCore_app_spectator_controls', 'app/app-spectator-controls.js'],
        ['_lmCore_app_multibox', 'app/app-multibox.js'],
        ['_lmCore_app_multibox_roster', 'app/app-multibox-roster.js'],
        ['_lmCore_app_visual_controls', 'app/app-visual-controls.js'],
        ['_lmCore_app_hud', 'app/app-hud.js'],
        ['_lmCore_app_chat_state', 'app/app-chat-state.js'],
        ['_lmCore_app_menu_visibility', 'app/app-menu-visibility.js'],
        ['_lmCore_app_settings_storage', 'app/app-settings-storage.js'],
        ['_lmCore_app_menu', 'app/app-menu.js'],
        ['_lmCore_app_menu_controls', 'app/app-menu-controls.js'],
        ['_lmCore_app_menu_build', 'app/app-menu-build.js'],
        ['_lmCore_app_ui_bindings', 'app/app-ui-bindings.js'],
        ['_lmCore_app_menu_panels', 'app/app-menu-panels.js'],
        ['_lmCore_app_play_controls', 'app/app-play-controls.js'],
        ['_lmCore_app_play_entry', 'app/app-play-entry.js'],
        ['_lmCore_app_life_events', 'app/app-life-events.js'],
        ['_lmCore_app_profile_identity', 'app/app-profile-identity.js'],
        ['_lmCore_app_profiles', 'app/app-profiles.js'],
        ['_lmCore_app_skins', 'app/app-skins.js'],
        ['_lmCore_app_skin_jobs', 'app/app-skin-jobs.js'],
        ['_lmCore_app_skin_lookup', 'app/app-skin-lookup.js'],
        ['_lmCore_app_minimap', 'app/app-minimap.js'],
        ['_lmCore_app_cell_style', 'app/app-cell-style.js'],
        ['_lmCore_app_party_state', 'app/app-party-state.js'],
        ['_lmCore_app_server_session', 'app/app-server-session.js'],
        ['_lmCore_app_ppv7', 'app/app-ppv7.js'],
        ['_lmCore_app_chat_upload', 'app/app-chat-upload.js'],
        ['_lmCore_app_audio', 'app/app-audio.js'],
        ['_lmCore_app_targeting', 'app/app-targeting.js'],
        ['_lmCore_app_skin_upload', 'app/app-skin-upload.js'],
        ['_lmCore_cell_index', 'world/cell-index.js'],
        ['_lmCore_cell_pool', 'world/cell-pool.js'],
        ['_lmCore_cell_entity', 'world/cell-entity.js'],
        ['_lmCore_cell_jelly', 'world/cell-jelly.js'],
        ['_lmCore_cell_motion', 'world/cell-motion.js'],
        ['_lmCore_cell_labels', 'world/cell-labels.js'],
        ['_lmCore_cell_accessory', 'world/cell-accessory.js'],
        ['_lmCore_cell_model', 'world/cell-model.js'],
        ['_lmCore_world_reader', 'protocols/world-reader.js'],
        ['_lmCore_opcode_readers', 'protocols/opcode-readers.js'],
        ['_lmCore_protocol_ppv7', 'protocols/ppv7.js'],
        ['_lmCore_protocol_registry', 'protocols/registry.js'],
        ['_lmCore_protocol_agario', 'protocols/agario.js'],
        ['_lmCore_protocol_garix', 'protocols/garix.js'],
        ['_lmCore_protocol_sigmally', 'protocols/sigmally.js'],
        ['_lmCore_protocol_senpa', 'protocols/senpa.js'],
        ['_lmCore_protocol_deltio', 'protocols/deltio.js'],
        ['_lmCore_world_state', 'world/world-state.js'],
        ['_lmCore_ws_client', 'world/ws-client.js'],
        ['_lmCore_ws_receive', 'world/ws-receive.js'],
        ['_lmCore_ws_lifecycle', 'world/ws-lifecycle.js'],
        ['_lmCore_ws_replay', 'world/ws-replay.js'],
        ['_lmCore_ws_close', 'world/ws-close.js'],
        ['_lmCore_ws_actions', 'world/ws-actions.js'],
        ['_lmCore_ws_spawn', 'world/ws-spawn.js'],
        ['_lmCore_ws_aim_auth', 'world/ws-aim-auth.js'],
        ['_lmCore_ws_codec', 'world/ws-codec.js'],
        ['_lmCore_ws_map_event', 'world/map-event.js'],
        ['_lmCore_ws_packet_guard', 'world/ws-packet-guard.js'],
        ['_lmCore_packet_dispatcher', 'world/packet-dispatcher.js'],
        ['_lmCore_proto_economy', 'world/proto-economy.js'],
        ['_lmCore_proto_account', 'world/proto-account.js'],
        ['_lmCore_proto_skins', 'world/proto-skins.js'],
        ['_lmCore_proto_arena', 'world/proto-arena.js'],
        ['_lmCore_economy_handlers', 'world/economy-handlers.js'],
        ['_lmCore_match_results', 'ui/match-results.js'],
        ['_lmCore_potions', 'economy/potions.js'],
        ['_lmCore_user_settings', 'account/user-settings.js'],
        ['_lmCore_boosts', 'economy/boosts.js'],
        ['_lmCore_quests', 'economy/quests.js'],
        ['_lmCore_user_info', 'account/user-info.js'],
        ['_lmCore_leaderboard', 'world/leaderboard.js'],
        ['_lmCore_follow_target', 'spectator/follow-target.js'],
        ['_lmCore_world_session', 'world/world-session.js'],
        ['_lmCore_spect_controller', 'spectator/spect-controller.js'],
        ['_lmCore_map_bounds', 'world/map-bounds.js'],
        ['_lmCore_world_cell_updates', 'world/world-cell-updates.js'],
        ['_lmCore_world_private_updates', 'world/private-world-updates.js'],
        ['_lmCore_world_identity_scan', 'world/cell-identity-scan.js'],
        ['_lmCore_world_agar_updates', 'world/agar-world-updates.js'],
        ['_lmCore_world_own_lifecycle', 'world/own-cell-lifecycle.js'],
        ['_lmCore_world_player_metrics', 'world/player-metrics.js'],
        ['_lmCore_world_aim_controller', 'world/aim-controller.js'],
        ['_lmCore_world_init', 'world/world-init.js'],
        ['_lmCore_profiler_net', 'world/profiler-net.js'],
        ['_lmCore_profiler', 'world/profiler.js'],
        ['_lmCore_world_frame_step', 'world/frame-step.js'],
        ['_lmCore_render_el_map', 'render/render-el-map.js'],
        ['_lmCore_render_pixi_gl', 'render/render-pixi-gl.js'],
        ['_lmCore_render_scene_gate', 'render/render-scene-gate.js'],
        ['_lmCore_render_pixi_glsl', 'render/render-pixi-glsl.js'],
        ['_lmCore_render_pixi_skin_gpu', 'render/render-pixi-skin-gpu.js'],
        ['_lmCore_render_pixi_skin_upload', 'render/render-pixi-skin-upload.js'],
        ['_lmCore_render_pixi_land_pack', 'render/render-pixi-land-pack.js'],
        ['_lmCore_render_pixi_shape_pack', 'render/render-pixi-shape-pack.js'],
        ['_lmCore_render_pixi_label_atlas', 'render/render-pixi-label-atlas.js'],
        ['_lmCore_render_pixi_cell_pack', 'render/render-pixi-cell-pack.js'],
        ['_lmCore_render_pixi_init', 'render/render-pixi-init.js'],
        ['_lmCore_render_pixi_cells', 'render/render-pixi-cells.js'],
        ['_lmCore_render_pixi_text', 'render/render-pixi-text.js'],
        ['_lmCore_render_pixi_world', 'render/render-pixi-world.js'],
        ['_lmCore_render_pixi_fx', 'render/render-pixi-fx.js'],
        ['_lmCore_render_frame', 'render/render-frame.js'],
        ['_lmCore_render_frame_layers', 'render/render-frame-layers.js'],
        ['_lmCore_render_2d_pixi_ctx', 'render/render-2d-pixi-ctx.js'],
        ['_lmCore_render_2d_pixi_draw', 'render/render-2d-pixi-draw.js'],
        ['_lmCore_render_2d_pixi_path', 'render/render-2d-pixi-path.js'],
        ['_lmCore_render_2d_pixi_removed', 'render/render-2d-pixi-removed.js'],
        ['_lmCore_render_2d_guides', 'render/render-2d-guides.js'],
        ['_lmCore_render_2d_map', 'render/render-2d-map.js'],
        ['_lmCore_render_2d_borders_food', 'render/render-2d-borders-food.js'],
        ['_lmCore_render_2d_rings', 'render/render-2d-rings.js'],
        ['_lmCore_render_2d_areas', 'render/render-2d-areas.js'],
        ['_lmCore_render_2d_overlays', 'render/render-2d-overlays.js'],
        ['_lmCore_render_pixi_deathfx', 'render/render-pixi-deathfx.js'],
        ['_lmCore_hotkeys_setup', 'input/hotkeys-setup.js'],
        ['_lmCore_input_handlers', 'input/input-handlers.js'],
        ['_lmCore_core_init', 'boot/core-init.js'],
        ['_lmCore_gui_context_chat', 'ui/gui-context-chat.js'],
        ['_lmCore_team_panels', 'ui/team-panels.js'],
        ['_lmCore_server_browser', 'ui/server-browser.js'],
        ['_lmCore_replay_runtime', 'replay/replay-runtime.js']
    ];
    /* lm-required-core:end */
    /* lm-required-failure:begin */
    /* generated region: edit it only in engine/core/loader/feature-loaders.ts, then build.js --core */
    function markRequiredFailure(path: string, checkOnly?: boolean): boolean {
        var curBoot = window.LM && window.LM.boot, bs = window._lmBootStatus;
        var rootEl = typeof document !== 'undefined' ? document.documentElement : null;
        var rootMissing = !!(rootEl && typeof rootEl.getAttribute === 'function' && rootEl.getAttribute('data-lmx-init') === 'missing');
        if (checkOnly && !rootMissing && !(curBoot && (curBoot.requiredFailed || curBoot.initState === 'failed')) &&
            !(bs && (bs.stage === 'failed' || bs.stage === 'stalled' || (bs.failed || 0) > 0 || (bs.executionFailed || 0) > 0))) return false;
        var LM: LmModules = window.LM = window.LM || {};
        var boot: LmBoot = LM.boot = LM.boot || {};
        if (path && !boot.requiredFailed) boot.requiredFailed = path;
        boot.initState = 'failed';
        var reason = rootMissing && rootEl && typeof rootEl.getAttribute === 'function' ? rootEl.getAttribute('data-lmx-init-reason') : '';
        if (!boot.initError) boot.initError = path ? ('Required module failed to load: ' + path) : ('Page boot failure: ' + (reason || (bs && (bs.reason || bs.stage)) || 'failed'));
        if (window.init && window.init._lmStub) window.init._lmStubFailed = true;
        return true;
    }
    /* lm-required-failure:end */
    /* the first required core file that has not run fails the boot (true: one has not) */
    function requiredCoreMissing(): boolean {
        for (var ri = 0; ri < requiredCore.length; ri++) {
            if (window[requiredCore[ri][0]] === true) continue;
            window._lmEngineBootReady = false;
            markRequiredFailure('core/' + requiredCore[ri][1]);
            return true;
        }
        return false;
    }
    /* a missing required core file stops here, and so does a repeated execution (it keeps the original feature stubs, queued calls and observer) */
    if (requiredCoreMissing() || (window._lmCore_feature_loaders === true && window._lmEngineBootReady === true)) return;
    /* Expanding Land link rewriter: initial pass over the page, then one rewrite scan per batch of added elements */
    function _watchExpandingLinks(): void {
        var _elRewriteMap = [
            { match: /(?:www\.)?legendmod\.ml\/vanillaskins/g, replace: 'www.legendmod.ml/LMexpress/skins/vanilla' },
            { match: /(?:www\.)?legendmod\.ml\/lowresskins/g, replace: 'www.legendmod.ml/LMexpress/skins/lowres' },
            { match: /jimboy3100\.github\.io/g, replace: 'www.legendmod.ml' },
            { match: /(?:www\.)?legendmod\.ml\/agario\/live\/flags/g, replace: 'www.legendmod.ml/agario/live/flags' }
        ];
        var _elRewriteSelector = 'a[href*="legendmod.ml"], [src*="legendmod.ml"], [style*="legendmod.ml"]';
        function _rewriteValue(value: string): string {
            _elRewriteMap.forEach(function (r) { value = value.replace(r.match, r.replace); });
            return value;
        }
        /* Assign only when the value really changes: setting iframe.src (even to the
         * same URL) reloads the frame. */
        function _rewriteElement(el: Element & { href?: string; src?: string; style?: CSSStyleDeclaration }): void {
            var v: string;
            if (el.href && (v = _rewriteValue(el.href)) !== el.href) el.href = v;
            if (el.src && (v = _rewriteValue(el.src)) !== el.src) el.src = v;
            if (el.style && el.style.cssText && (v = _rewriteValue(el.style.cssText)) !== el.style.cssText) el.style.cssText = v;
        }
        function _rewriteExpandingLinks(root?: Document | Element): void {
            root = root || document;
            if (root.nodeType === 1 && 'matches' in root && typeof root.matches === 'function' && root.matches(_elRewriteSelector)) _rewriteElement(root);
            root.querySelectorAll(_elRewriteSelector).forEach(_rewriteElement);
        }
        _rewriteExpandingLinks();
        if (typeof MutationObserver === 'undefined') return;
        new MutationObserver(function (mutations) {
            /* Scan only the added subtrees, not their parent (often document.body), and at most
             * once per mutation batch: an added element is checked on its own (cheaply, by its
             * attributes) and only roots with descendants are queued for the subtree scan. */
            var deep: Element[] = [];
            for (var mi = 0; mi < mutations.length; mi++) {
                var added = mutations[mi].addedNodes;
                for (var ai = 0; ai < added.length; ai++) {
                    if (added[ai].nodeType !== 1) continue;
                    var el = /* nodeType 1 */ ((added[ai]) as Element);
                    /* the selector needs href, src or style on the element itself */
                    if ((el.hasAttribute('href') || el.hasAttribute('src') || el.hasAttribute('style')) && el.matches(_elRewriteSelector)) _rewriteElement(el);
                    if (el.firstElementChild) deep.push(el);
                }
            }
            if (!deep.length) return;
            /* A root no longer in the page (added and removed in the same batch) is scanned on its own,
             * and so is each root of a batch with few of them (a leaderboard or teamboard rebuild, 1-3
             * a second): a query of the whole page would cost more. The roots themselves were checked
             * above. Many roots (a long burst of chat lines): one query over the page, kept to
             * descendants of this batch's roots. The same elements are rewritten either way. */
            var live: Element[] = [];
            deep.forEach(function (r) { if (r.isConnected) live.push(r); else r.querySelectorAll(_elRewriteSelector).forEach(_rewriteElement); });
            if (live.length <= 64) { live.forEach(function (r) { r.querySelectorAll(_elRewriteSelector).forEach(_rewriteElement); }); return; }
            document.documentElement.querySelectorAll(_elRewriteSelector).forEach(function (match) {
                for (var ri = 0; ri < live.length; ri++) if (live[ri] !== match && live[ri].contains(match)) { _rewriteElement(match); return; }
            });
        }).observe(document.documentElement, { childList: true, subtree: true });
    }
    _watchExpandingLinks();
    /* lm-loader bootstrap (begin): generated region, edit it only in engine/core/loader/feature-loaders.ts;
     * node developers/loader/build.js --core copies it into every public loader (LMexpress,
     * lm_extended_ui, engine/ogario.v4) and loader-contract.js fails on a hand-edited copy.
     * Each of them can be the first Legend Mod file a page, userscript or extension loads, so none can
     * wait for a shared file: the first one to run installs window._lmLoader, the others use it. */
    var L = window._lmLoader || (window._lmLoader = {
        /* folder of the running loader (ver: always '', no version query on any URL): document.currentScript
         * when its file name matches re, else the last <script> that does, else dflt */
        self: function (re, dflt) {
            var src = dflt, cs = document.currentScript, all = document.scripts || [], i = all.length, u;
            if (cs && 'src' in cs && re.test(cs.src || '')) src = cs.src;
            else while (i--) if (re.test(all[i].src || '')) { src = all[i].src; break; }
            try { u = new URL(src, location.href); } catch (e) { u = new URL(dflt); }
            return { dir: u.origin + u.pathname.replace(/[^/]*$/, ''), ver: '' };
        },
        /* one <script>; ordered ones (async = false) run in the order they were added */
        script: function (src, ordered, onload, onerror) {
            var s = document.createElement('script');
            s.charset = 'utf-8';
            s.async = !ordered;
            s.onload = onload || null;
            s.onerror = onerror || null;
            s.src = src;
            (document.head || document.documentElement).appendChild(s);
            return s;
        },
        /* ordered scripts base + path + ver for each path or [path, flag] (skipped while
         * window[flag] is set); returns the added ones by path */
        add: function (base, list, ver) {
            var out: Record<string, HTMLScriptElement> = {};
            for (var i = 0; i < list.length; i++) {
                var item = list[i], p = typeof item === 'string' ? item : item[0], f = typeof item === 'string' ? undefined : item[1];
                if (!(f && window[f])) out[p] = this.script(base + p + ver, true);
            }
            return out;
        }
    });
    /* lm-loader bootstrap (end) */
    /* Feature scripts: one load path for all of them. L.load(id, url) adds the script once and
     * returns its promise (a second call while it loads or after it loaded gets the same one; a
     * timed-out call rejects callers at 20 s without reinjecting while its script stays in flight,
     * and only a confirmed failure is loaded again), L.isLoaded(id), L.retry(id). */
    if (!L.load) (function () {
        const LOAD_TIMEOUT_MS = 20000;
        interface Feature {
            url: string | undefined;
            state: LmFeatureState;
            promise: Promise<void>;
            el?: HTMLScriptElement;
        }
        var feats: Record<string, Feature | undefined> = Object.create(null);
        /* #264 DCE-03: a confirmed failed download or a caller timeout of a feature is a typed diagnostic code (why:
         * download or timeout, by: the feature id; the address never goes). The code is not counted while the device is
         * offline, and nothing is sent while the reports are off (private-rooms.ts). */
        function diag(id: string, why: string, asyncOrigin?: LmDiagAsyncOrigin | null, url?: string, startedAt?: number): void {
            try {
                if (typeof window.lmDiagCode !== 'function') return;
                var hc = typeof window.lmDiag === 'object' && window.lmDiag && typeof window.lmDiag.hostClass === 'function'
                    ? window.lmDiag.hostClass(url) : (/legendmod\.ml|jimboy3100\.github\.io/i.test(String(url || '')) ? 'first-party' : 'external');
                var ac = id === 'bannedUid' ? 'banned-list'
                    : id === 'pixi' || /vendor/i.test(String(url || '')) ? 'vendor'
                    : /^core-/.test(id) ? 'core-bundle'
                    : id.indexOf('Skin') >= 0 || id.indexOf('skin') >= 0 ? 'skin-asset'
                    : hc !== 'first-party' ? 'external' : 'feature-module';
                var elS = startedAt && startedAt > 0 ? Math.max(0, Math.min(3600, Math.round((Date.now() - startedAt) / 1000))) : 0;
                var knownIds = ['bannedUid', 'extendedUi', 'hudHelpers', 'gamepad', 'gamepadUI', 'hudEditorUI', 'legendLegacy', 'liveGame', 'skinResolver', 'mobile', 'legacyGamepad', 'discordSip', 'dyingLight', 'bleedMod', 'rotatingMod', 'lmShopScript', 'skinsAndDeals'];
                var objId = knownIds.indexOf(id) >= 0 ? id : 'other';
                window.lmDiagCode('loader.feature-failed', why, { by: id }, {
                    kind: 'feature', stage: why === 'timeout' ? 'timeout' : 'download', req: 'feature', obj: objId,
                    failKind: why === 'timeout' ? 'timeout' : (!url || !String(url).trim()) ? 'missing-url' : 'network',
                    hostClass: hc, assetClass: ac, elapsedS: elS,
                    net: typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online'
                }, undefined, undefined, asyncOrigin ? { asyncOrigin: asyncOrigin } : undefined);
            } catch (e) { }
        }
        L.load = function (id, url) {
            var f = feats[id];
            if (f && f.state !== 'failed') {
                if (url && f.url && url !== f.url) {
                    var conflict = Promise.reject(new Error('[LM] ' + id + ' requested with a different URL'));
                    conflict.catch(function () { });
                    return conflict;
                }
                window.lmCounters && window.lmCounters.inc('duplicateLoadRequests');
                // A timed-out record still owns the original script until it confirms load or error.
                return f.promise;
            }
            var prevEl = f && f.el;
            var settle: ((error?: Error) => void) | undefined;
            var timer: ReturnType<typeof setTimeout> | number | undefined;
            var setT: ((fn: () => void, ms: number) => ReturnType<typeof setTimeout> | number) | undefined =
                typeof window !== 'undefined' && typeof window.setTimeout === 'function' ? function (fn, ms) { return window.setTimeout(fn, ms); } :
                (typeof setTimeout === 'function' ? setTimeout : undefined);
            var clearT: ((id: ReturnType<typeof setTimeout> | number) => void) | undefined =
                typeof window !== 'undefined' && typeof window.clearTimeout === 'function' ? function (tid) { window.clearTimeout(tid as number); } :
                (typeof clearTimeout === 'function' ? clearTimeout as (id: ReturnType<typeof setTimeout> | number) => void : undefined);
            var reqOrigin = typeof window.lmDiag === 'object' && window.lmDiag && typeof window.lmDiag.asyncOrigin === 'function'
                ? window.lmDiag.asyncOrigin('feature-loaders', 'featureLoad')
                : null;
            var nStartedAt = Date.now();
            var n: Feature = {
                url: url || (f && f.url),
                state: 'loading',
                promise: new Promise<void>(function (resolve, reject) {
                    settle = function (error) {
                        if (error) reject(error);
                        else resolve();
                    };
                })
            };
            feats[id] = n;
            n.promise.catch(function () { });
            function settleOnce(error?: Error): void {
                var fn = settle;
                settle = undefined;
                if (fn) fn(error);
            }
            function clearDeadline(): void {
                if (timer !== undefined) {
                    if (clearT) clearT(timer);
                    timer = undefined;
                }
            }
            function finish(ok: boolean): void {
                if (feats[id] !== n || (n.state !== 'loading' && n.state !== 'timedout')) return;
                var wasTimedOut = n.state === 'timedout';
                n.state = ok ? 'loaded' : 'failed';
                clearDeadline();
                if (!ok) diag(id, 'download', reqOrigin, n.url, nStartedAt);
                try {
                    if (n.el) n.el.onload = n.el.onerror = null;
                } catch (er) { } finally {
                    if (wasTimedOut) {
                        // Original callers already settled on timeout; late success updates future callers only.
                        if (ok) n.promise = Promise.resolve();
                    } else {
                        settleOnce(ok ? undefined : new Error('[LM] ' + id + ' did not load'));
                    }
                }
            }
            function timeout(): void {
                if (feats[id] !== n || n.state !== 'loading') return;
                timer = undefined;
                n.state = 'timedout';
                diag(id, 'timeout', reqOrigin, n.url, nStartedAt);
                var error = new Error('[LM] ' + id + ' load timed out');
                error.name = 'LmFeatureLoadTimeout';
                // Keep the pending element and callbacks attached: timeout does not authorize duplicate injection.
                settleOnce(error);
            }
            if (typeof n.url !== 'string' || !n.url.trim()) { finish(false); return n.promise; }
            try {
                if (prevEl) {
                    if (f) delete f.el;
                    if (prevEl.remove) prevEl.remove();
                    else if (prevEl.parentNode) prevEl.parentNode.removeChild(prevEl);
                }
                n.el = L.script(n.url, false, function () { finish(true); }, function () { finish(false); });
                // Preserve synchronous completion and avoid arming a timer when already settled.
                var state = n.state as LmFeatureState;
                if (state === 'loading') {
                    if (setT) timer = setT(timeout, LOAD_TIMEOUT_MS);
                } else if (state !== 'timedout' && n.el) {
                    try { n.el.onload = n.el.onerror = null; } catch (er) { }
                }
            } catch (e) { finish(false); }
            return n.promise;
        };
        L.isLoaded = function (id) { var f = feats[id]; return !!f && f.state === 'loaded'; };
        L.retry = function (id) { return feats[id] && L.load ? L.load(id) : Promise.reject(new Error('[LM] ' + id + ' was never loaded')); };
    })();
    if (!L.load) return;
    /* Auto-load Extended UI Features Module */
    L.load('extendedUi', 'https://www.legendmod.ml/LMexpress/lm_extended_ui.js');
    /* HUD helpers: merge sound, relative mass, mass format, zoom hotkeys (each its own option or hotkey; nothing runs while they are off) */
    L.load('hudHelpers', 'https://www.legendmod.ml/LMexpress/modules/hudhelpers.js');
    /* Gamepad / controller support (always on; it reads pads only while one is connected) */
    L.load('gamepad', 'https://www.legendmod.ml/LMexpress/engine/gamepad.js');
    /* What removed features kept is deleted from this browser (the feature scripts above and below
     * load asynchronously, so none of them runs before this) */
    function _dropRetiredFeatureData(): void {
        /* Settings profiles are removed: the named sets, the automatic switching rules, the automatic
         * backups, the profile Undo and the old gamepad setups waiting for a profile are deleted from this browser */
        try { ['lmSettingsProfiles', 'lmSettingsProfilesRules', 'lmSettingsBackups', 'lmSettingsProfilesUndo', 'lmSettingsProfilesLast', 'lmGamepadPending'].forEach(function (k) { localStorage.removeItem(k); }); } catch (e) { }
        /* The Command Centre is removed: what it kept (stars, recently used) is deleted from this browser */
        try { localStorage.removeItem('lmCommandCentre'); } catch (e) { }
        /* The stream companion is removed: what it kept is deleted from this browser */
        try { localStorage.removeItem('lmCompanionPrivacy'); } catch (e) { }
        /* The Mega FFA giveaway (mass counted on imsolo.pro:2102) is removed: its counter and start date are deleted */
        try { ['totalPlayerMassBigFFA', 'PremiumLimitedDateStart'].forEach(function (k) { localStorage.removeItem(k); }); } catch (e) { }
        /* The custom macros are removed: the macros kept in this browser are deleted */
        try { localStorage.removeItem('lmCustomMacros'); } catch (e) { }
        /* Discover features is removed (#218): the cards it marked as seen are deleted */
        try { localStorage.removeItem('lmDiscover'); } catch (e) { }
        /* The old achievement badges are erased (owner order 2026-12-15): their per-account record is deleted */
        try { localStorage.removeItem('lmBadges'); } catch (e) { }
    }
    _dropRetiredFeatureData();
    /* Notification centre (the bell and recording only while its option is on) */
    L.load('notifications', 'https://www.legendmod.ml/LMexpress/modules/notifications.js');
    /* Spectator director (auto camera, watchlist, camera bookmarks, broadcast HUD, leaderboard history):
     * does nothing until its panel is opened or one of its hotkeys (no default keys) is used */
    L.load('director', 'https://www.legendmod.ml/LMexpress/modules/director.js');
    /* AgarTool team: AgarTool players with my tag on the same agar.io server as teammates (always on, also without a tag; no socket or timer off agar.io) */
    L.load('agarTool', 'https://www.legendmod.ml/LMexpress/modules/agartool.js');
    /* Agarbot.ovh team: Agarbot.ovh players on the same agar.io server as teammates (always on; no socket or timer off agar.io) */
    L.load('ovh', 'https://www.legendmod.ml/LMexpress/modules/ovh.js');
    /* where AgarTool and Agarbot.ovh players are on our map (their connections can be mirrored): used by the two above, nothing on its own */
    L.load('teamFrames', 'https://www.legendmod.ml/LMexpress/modules/team-frames.js');
    /* Music FX (#243, experimental, off by default): no audio, socket or timer until its switch is clicked;
     * teammates' effects are drawn only while samples arrive */
    L.load('musicFx', 'https://www.legendmod.ml/LMexpress/modules/musicfx.js');
    /* Death recap (no listeners or timers while its option is off) */
    L.load('deathRecap', 'https://www.legendmod.ml/LMexpress/modules/deathrecap.js');
    /* Game stats for the Replays window's Dashboard, Heatmaps, Coach and Objectives; every game is recorded.
     * A failed download is noted: the Replays window asks for the file again (replaystudio.js) */
    window._lmAnalyticsLoad = function () {
        window._lmAnalyticsLoadFailed = false;
        if (!L.load) return;
        L.load('analytics', 'https://www.legendmod.ml/LMexpress/modules/analytics.js').catch(function () { window._lmAnalyticsLoadFailed = true; });
    };
    window._lmAnalyticsLoad();
    /* Features loaded the first time they are used (Replay Studio, Practice, Discover features, the
     * Theme workshop): lazy(load, ready, run, failKey) gives the function that runs a call at once
     * when the feature is there (ready()), else keeps it with the other calls made while load() (its
     * L.load downloads) runs and runs them in order once the feature is there. A failed download
     * drops them and says so (failKey); the next call loads it again (L.load retries a failed one).
     * Its prepare() loads the feature without an action and settles true once it is there, false when
     * the load fails (L.load's own timeout bounds it): a caller that may be gone by then (Mod Info)
     * decides itself whether to run the action. One promise serves every prepare() of one load. */
    function lazy(load: () => Promise<unknown>, ready: () => boolean, run: (action: string, arg?: unknown) => unknown, failKey: string): LmLazyFeature {
        const MAX_PENDING_ACTIONS = 128;
        var queue: Array<[string, unknown]> | null = null;
        var prepared: Promise<boolean> | null = null;
        var settlePrepared: ((ok: boolean) => void) | null = null;
        /* A window opened while its file still downloads showed nothing until the file came (up to L.load's
         * 20 s): after 400 ms a "Loading..." notice, as Mod Info's actions show, taken away when the load ends.
         * Only for a press (a call); prepare()'s caller shows its own state. One timer per load, no polling.
         * A press made while prepare() loads (its queue still empty) starts it too (#233 DLM-R01). */
        var slowT: ReturnType<typeof setTimeout> | null = null;
        var slowNote: unknown = null;
        function slowStart() {
            if (slowT || slowNote || typeof setTimeout !== 'function') return;
            slowT = setTimeout(function () {
                slowT = null;
                if (!queue || !queue.length) return;
                try { if (window.toastr && typeof toastr.info === 'function') slowNote = toastr.info(lmT('misc.modInfo.loading')); } catch (e) { }
            }, 400);
        }
        function slowEnd() {
            if (slowT) { clearTimeout(slowT); slowT = null; }
            var note = slowNote;
            slowNote = null;
            try { if (note && window.toastr && typeof toastr.clear === 'function') toastr.clear(note as LmJQuery, { force: true }); } catch (e) { }
        }
        /** @param {boolean} ok */
        function settle(ok: boolean) {
            slowEnd();
            var s = settlePrepared;
            settlePrepared = null;
            prepared = null;
            if (s) s(ok);
        }
        /* the notice cannot throw into the caller or a second time through .catch(failed) */
        function failed() {
            queue = null;
            settle(false);
            try { if (window.toastr) toastr.error(lmT(failKey)); } catch (e) { console.warn('[LM] ' + failKey + ':', e); }
        }
        function start() {
            try {
                Promise.resolve(load()).then(function () {
                    var q = queue || [];
                    // A script load event is not proof its public API initialized.
                    // Do not re-execute a partially initialized script automatically.
                    if (!ready()) { failed(); return; }
                    /* DCE-25-A6-07: retain the bounded queue through the drain.
                     * A synchronous feature callback may enqueue another action
                     * or call prepare(); it must not overtake older actions or
                     * start a second load. The 128-entry limit also bounds
                     * recursive enqueueing during this drain. */
                    slowEnd();
                    for (var i = 0; i < q.length; i++) {
                        var a = q[i]!;
                        try { run(a[0], a[1]); } catch (e) {
                            try { console.error('[LM] ' + failKey + ': queued action "' + a[0] + '" failed:', e); } catch (e2) { }
                        }
                    }
                    queue = null;
                    settle(true);
                }).catch(failed);
            } catch (e) { failed(); }
        }
        const call = function (action: string, arg?: unknown): unknown {
            if (queue) {
                if (queue.length < MAX_PENDING_ACTIONS) {
                    queue.push([action, arg]);
                    if (queue.length === 1) slowStart();
                }
                return undefined;
            }
            if (ready()) return run(action, arg);
            queue = [[action, arg]];
            slowStart();
            start();
            return undefined;
        };
        call.prepare = function (): Promise<boolean> {
            if (ready() && !queue) return Promise.resolve(true);
            var p = prepared || (prepared = new Promise<boolean>(function (res) { settlePrepared = res; }));
            if (!queue) { queue = []; start(); }
            return p;
        };
        return call;
    }
    /* HUD editor: saved HUD layouts (applied only when one is active); the editor itself loads
     * when it is first opened (Theme > HUD, a hotkey with no default key) */
    L.load('hudEditor', 'https://www.legendmod.ml/LMexpress/modules/hudeditor.js');
    /* Practice arena (offline drills against bots, personal bests and ghosts): loaded the first
     * time it is opened. lmPractice('open' | 'close' | 'toggle'); the simulation loads first. */
    window.lmPractice = lazy(function () {
        if (!L.load) return Promise.reject(new Error('[LM] loader missing'));
        return L.load('practiceSim', 'https://www.legendmod.ml/LMexpress/modules/practice-sim.js').then(function () {
            if (!window.LMPracticeSim || typeof window.LMPracticeSim.createWorld !== 'function' || typeof window.LMPracticeSim.step !== 'function') throw new Error('[LM] Practice simulation registration missing');
            if (!L.load) return Promise.reject(new Error('[LM] loader missing'));
            return L.load('practice', 'https://www.legendmod.ml/LMexpress/modules/practice.js');
        });
    }, function () { return !!window.LMPractice && typeof window.LMPractice.run === 'function'; },
    function (action, arg) { var P = window.LMPractice; return P ? P.run(action, arg) : undefined; }, 'game2.practiceFailed');
    /* Small tools: radial command menu, the screenshot window, the Hotkeys window's key check
     * and the HUD hide of Show/hide HUD (Alt+H) with its capture (windows and hotkeys
     * without default keys; nothing runs until one is used) */
    L.load('smallTools', 'https://www.legendmod.ml/LMexpress/modules/smalltools.js');
    /* Accessibility options (no style, canvas or loop while they are off) */
    L.load('accessibility', 'https://www.legendmod.ml/LMexpress/modules/accessibility.js');
    /* Plugin manager (runs only the plugins the player turned on) and the Lab (every
     * experiment off until turned on) */
    L.load('plugins', 'https://www.legendmod.ml/LMexpress/modules/plugins.js');
    L.load('lab', 'https://www.legendmod.ml/LMexpress/modules/lab.js');
    /* the stand-ins of the windows whose scripts load the first time they are opened (their own
     * step: the IIFE stays under the size ratchet while the core list grows) */
    function lazyWindowStandIns(): void {
        /* Replay Studio (timeline, bookmarks, replay library): loaded the first time it is opened, the
         * core, then its window (replaystudio/replaystudio-ui.js, ARCH-A19; a failed window download
         * loads only it again on the next call). lmReplayStudio('open') opens the window. */
        window.lmReplayStudio = lazy(function () {
            if (!L.load) return Promise.reject(new Error('[LM] loader missing'));
            return L.load('replayStudio', 'https://www.legendmod.ml/LMexpress/modules/replaystudio.js').then(function () {
                if (!window.LMReplayStudio || typeof window.LMReplayStudio.run !== 'function') throw new Error('[LM] Replay Studio registration missing');
                if (!L.load) return Promise.reject(new Error('[LM] loader missing'));
                return L.load('replayStudioUI', 'https://www.legendmod.ml/LMexpress/modules/replaystudio/replaystudio-ui.js');
            });
        }, function () { return !!window.LMReplayStudio && typeof window.LMReplayStudio.run === 'function' && !!window.LMReplayStudio.ui; },
        function (action, arg) { var S = window.LMReplayStudio; return S && S.run ? S.run(action, arg) : undefined; }, 'game2.replayStudioFailed'); /* after ready() */
        /* LMDiscovery.open() of scripts: the Discover features window is removed (#218); it opens the Mod Info
         * window (openhelper, team-panels.js) here, as modules/discovery.js (still at its address for
         * scripts that load it) does. #266 FX-OTHER-34: it no longer downloads that file only to call
         * openhelper. */
        if (!window._lmDiscoveryLoaded) window.LMDiscovery = { open: function () { if (typeof window.openhelper === 'function') window.openhelper(); } };
        /* Theme workshop window (its button at the top of the Theme tab, app-menu.js): loaded the
         * first time it is opened. The file puts its own LMThemeWorkshop in place of this one (no theme
         * preview can run before, so callers of LMThemeWorkshop.settle have nothing to end). */
        var _lmTwRun = lazy(function () {
            if (!L.load) return Promise.reject(new Error('[LM] loader missing'));
            return L.load('themeWorkshop', 'https://www.legendmod.ml/LMexpress/modules/themeworkshop.js');
        }, function () { return !!window._lmThemeWorkshopLoaded && !!window.LMThemeWorkshop && typeof window.LMThemeWorkshop.open === 'function'; },
        function (action) { return window.LMThemeWorkshop[action](); }, 'game2.themeWorkshopFailed');
        if (!window._lmThemeWorkshopLoaded) window.LMThemeWorkshop = { open: function () { _lmTwRun('open'); }, toggle: function () { _lmTwRun('toggle'); } };
        /* OBS statistics output panel (#124; its one entry: the link at the end of Settings > Stats):
         * loaded the first time it is opened, nothing of it runs before. The file puts its own
         * LMObsStats in place of this one; its output starts only from the panel's Start button. */
        var _lmObsRun = lazy(function () {
            if (!L.load) return Promise.reject(new Error('[LM] loader missing'));
            return L.load('obsStats', 'https://www.legendmod.ml/LMexpress/modules/obs-stats.js');
        }, function () { return !!window._lmObsStatsLoaded && !!window.LMObsStats && typeof window.LMObsStats.open === 'function'; },
        function () { var o = window.LMObsStats; return o && o.open ? o.open() : undefined; }, 'pkg.obs.loadFailed');
        if (!window._lmObsStatsLoaded) window.LMObsStats = { open: function () { _lmObsRun('open'); } };
    }
    lazyWindowStandIns();
    /* Live daily trophies (#140): challenges/core/live-game.js loads at the main player's first spawn on
     * an Agar.io server or the official Expanding Land server (#223, contract 1.10.0: the LegendWorld beacon
     * and an official host name, as the account token gate) and is told of every later one. It checks once per UTC day whether today is
     * published and does nothing more while it is not (LMexpress/challenges/LIVE.md); the spawn never
     * waits for it. */
    function liveTrophiesStandIn(): void {
        if (!window._lmHooks) return;
        window._lmHooks.on('spawnAcked', function lmLiveSpawn(d) {
            var c = d.conn;
            if (c !== window.legendmod || (c.serverType !== 'agario' && !(c.isLegendWorld === true && c._lmElTokenHost === true)) || !L.load) return;
            if (window.LMLiveGame) { window.LMLiveGame.spawn(c); return; }
            L.load('liveGame', 'https://www.legendmod.ml/LMexpress/challenges/core/live-game.js').then(function () {
                if (window.LMLiveGame && c === window.legendmod && c.play) window.LMLiveGame.spawn(c);
            }).catch(function () { });
        });
    }
    liveTrophiesStandIn();
    /* Window stacking: the window opened or touched last comes in front of the other open ones */
    L.load('winStack', 'https://www.legendmod.ml/LMexpress/modules/winstack.js');
    window._lmCore_feature_loaders = true;
    window._lmEngineBootReady = !markRequiredFailure('', true);
    if (window._lmStaticInitPending && typeof window.thelegendmodproject === 'function') window.thelegendmodproject();
})();
