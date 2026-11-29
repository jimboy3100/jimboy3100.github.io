/* ogario.v4.js — Compatibility bootloader for the modular Legend Mod engine.
 *
 * The engine implementation is split by domain under LMexpress/engine/core/.
 * Static entrypoints (play.html, LMexpress/LMexpress.html) load all 47 core
 * modules directly via parser-blocking <script> tags before this file runs,
 * making this file a fast no-op when window._lmEngineBootReady is true.
 * External callers loading only ogario.v4.js receive synchronous-order
 * dynamic loading via async = false.
 */
(function () {
    if (window._lmEngineBootReady) return;

    var base = 'https://www.legendmod.ml/LMexpress/engine/core/';
    var ver = window.OgVer ? '?v=' + window.OgVer : '';
    try {
        var cur = document.currentScript && document.currentScript.src;
        if (cur && /\/ogario\.v4\.js(\?|$)/.test(cur)) {
            base = cur.replace(/\/ogario\.v4\.js(\?.*)?$/, '/core/');
            if (!ver) {
                var q = cur.match(/\?.*$/);
                if (q) ver = q[0];
            }
        }
    } catch (e) { }

    var MODULES = [
        ['_lmCore_boot_lib_guard', 'boot/lib-guard.js'],
        ['_lmCore_mb_players', 'multibox/mb-players.js'],
        ['_lmCore_history_badges', 'stats/history-badges.js'],
        ['_lmCore_private_rooms', 'rooms/private-rooms.js'],
        ['_lmCore_mb_ghosts', 'multibox/mb-ghosts.js'],
        ['_lmCore_mb_food_dedup', 'multibox/mb-food-dedup.js'],
        ['_lmCore_mb_camera_hud', 'multibox/mb-camera-hud.js'],
        ['_lmCore_agar_identity', 'agar-config/agar-identity.js'],
        ['_lmCore_agar_auth', 'agar-config/agar-auth.js'],
        ['_lmCore_runtime_globals', 'boot/runtime-globals.js'],
        ['_lmCore_agar_actions', 'agar-config/agar-actions.js'],
        ['_lmCore_config_index', 'agar-config/config-index.js'],
        ['_lmCore_config_evaluators', 'agar-config/config-evaluators.js'],
        ['_lmCore_config_economy', 'agar-config/config-economy.js'],
        ['_lmCore_theme_presets', 'settings/theme-presets.js'],
        ['_lmCore_map_settings', 'settings/map-settings.js'],
        ['_lmCore_settings_theme', 'settings/settings-theme.js'],
        ['_lmCore_app_helpers', 'app/app-helpers.js'],
        ['_lmCore_app_core', 'app/app-core.js'],
        ['_lmCore_app_menu', 'app/app-menu.js'],
        ['_lmCore_app_skins', 'app/app-skins.js'],
        ['_lmCore_app_ppv7', 'app/app-ppv7.js'],
        ['_lmCore_app_chat_upload', 'app/app-chat-upload.js'],
        ['_lmCore_cell_model', 'world/cell-model.js'],
        ['_lmCore_world_state', 'world/world-state.js'],
        ['_lmCore_ws_client', 'world/ws-client.js'],
        ['_lmCore_packet_dispatcher', 'world/packet-dispatcher.js'],
        ['_lmCore_economy_handlers', 'world/economy-handlers.js'],
        ['_lmCore_world_cell_updates', 'world/world-cell-updates.js'],
        ['_lmCore_profiler', 'world/profiler.js'],
        ['_lmCore_render_el_map', 'render/render-el-map.js'],
        ['_lmCore_render_webgl_init', 'render/render-webgl-init.js'],
        ['_lmCore_render_webgl_shaders', 'render/render-webgl-shaders.js'],
        ['_lmCore_render_webgl_land', 'render/render-webgl-land.js'],
        ['_lmCore_render_webgl_shapes', 'render/render-webgl-shapes.js'],
        ['_lmCore_render_webgl_text', 'render/render-webgl-text.js'],
        ['_lmCore_render_webgl_cells', 'render/render-webgl-cells.js'],
        ['_lmCore_render_frame', 'render/render-frame.js'],
        ['_lmCore_render_2d_overlays', 'render/render-2d-overlays.js'],
        ['_lmCore_hotkeys_setup', 'input/hotkeys-setup.js'],
        ['_lmCore_input_handlers', 'input/input-handlers.js'],
        ['_lmCore_core_init', 'boot/core-init.js'],
        ['_lmCore_gui_context_chat', 'ui/gui-context-chat.js'],
        ['_lmCore_team_panels', 'ui/team-panels.js'],
        ['_lmCore_server_browser', 'ui/server-browser.js'],
        ['_lmCore_replay_runtime', 'replay/replay-runtime.js'],
        ['_lmCore_feature_loaders', 'loader/feature-loaders.js']
    ];

    var head = document.head || document.documentElement;
    for (var i = 0; i < MODULES.length; i++) {
        if (window[MODULES[i][0]]) continue;
        var s = document.createElement('script');
        s.src = base + MODULES[i][1] + ver;
        s.charset = 'utf-8';
        s.async = false;
        head.appendChild(s);
    }
})();
