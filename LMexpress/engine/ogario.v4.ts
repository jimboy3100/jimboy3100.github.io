/* ogario.v4.js — Compatibility bootloader for the modular Legend Mod engine.
 *
 * The engine implementation is split by domain under LMexpress/engine/core/.
 * The static entrypoint play.html loads all core
 * modules directly via parser-blocking <script> tags before this file runs,
 * making this file a fast no-op when window._lmEngineBootReady is true.
 * External callers loading only ogario.v4.js receive synchronous-order
 * dynamic loading via async = false.
 */
(function () {
    if (window._lmEngineBootReady || markRequiredFailure('', true)) {
        if (markRequiredFailure('', true)) window._lmEngineBootReady = false;
        return;
    }
    /* lm-core-modules:begin */
    var MODULES: [LmLoadFlag, string][] = [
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
        ['_lmCore_replay_runtime', 'replay/replay-runtime.js'],
        ['_lmCore_feature_loaders', 'loader/feature-loaders.js']
    ];
    /* lm-core-modules:end */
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
    var me = L.self(/\/ogario\.v4\.js(?:[?#]|$)/i, 'https://www.legendmod.ml/LMexpress/engine/ogario.v4.js');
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
    /* A compatibility-loader invocation owns one ordered batch until its tags settle. */
    if (L.coreBatchPending) return;
    L.coreBatchPending = true;
    var remaining = 0;
    function watchCore(tag: HTMLScriptElement | undefined, flag: LmLoadFlag, path: string): void {
        if (!tag || typeof tag.addEventListener !== 'function') return;
        var settled = false;
        remaining++;
        function done() {
            if (settled) return;
            settled = true;
            if (typeof tag!.removeEventListener === 'function') {
                tag!.removeEventListener('load', done);
                tag!.removeEventListener('error', done);
            }
            if (!window[flag]) {
                window._lmEngineBootReady = false;
                markRequiredFailure(path);
            }
            if (--remaining === 0) {
                L.coreBatchPending = false;
                if (markRequiredFailure('', true)) window._lmEngineBootReady = false;
            }
        }
        tag.addEventListener('load', done);
        tag.addEventListener('error', done);
    }
    /* The existing skin resolver has a degraded-mode fallback in runtime-globals.js.
     * Avoid a duplicate request while an independent page tag is still downloading. */
    var skinResActive = window.LMSkinResolver ||
        (typeof document !== 'undefined' && typeof document.querySelector === 'function' &&
            !!document.querySelector('script[data-lmx-independent="skin-resolver"]'));
    try { L.add(me.dir, skinResActive ? [] : ['skinresolver.js'], me.ver); }
    catch (e) { console.warn('[LM] Optional skin resolver scheduling failed:', e); }
    /* the ordered core batch, each tag watched (its own step: the IIFE stays under the size ratchet
     * while MODULES grows) */
    function scheduleCoreBatch(): void {
        try {
            /* entries are [flag, path] */
            var added = L.add(me.dir + 'core/', MODULES.map(function (m): [string, LmLoadFlag] { return [m[1], m[0]]; }), me.ver);
            MODULES.forEach(function (m) { watchCore(added[m[1]], m[0], 'core/' + m[1]); });
        } catch (e) {
            /* A partially appended batch cannot safely be replayed. */
            window._lmEngineBootReady = false;
            markRequiredFailure('engine/ogario.v4.js');
            console.error('[LM] Core batch scheduling failed:', e);
        }
    }
    scheduleCoreBatch();
    if (!remaining) L.coreBatchPending = false;
})();
