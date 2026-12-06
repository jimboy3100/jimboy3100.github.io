/* engine/core/boot/runtime-globals.js (checked): the page helpers it defines at the top level (replay
 * recording budget, the token boxes, the Private server list, cell colours and skins of both renderers,
 * Dying Light, the fallback avatars, the skin resolver stand-in, Video) are typed by its own JSDoc;
 * the shapes they use are here. lmPhysicsRules (LmPhysicsRules), _lmDlVirus and LM_DL_VIRUS_A are
 * declared in render.d.ts, _RE_CLAN_TAG, consoleMsgLM and RecordedArenasSpecifications in app.d.ts. */

/* a recording in window.RecordedProtocol: its packets, the size cached on it (lmRecArrBytes), the
 * Replay Studio data (_lm) and the "being saved" flag; the rest is the array's (compatibility boundary
 * while the recording files are unchecked) */
interface LmRecording extends Array<ArrayBufferView | null | undefined> {
    _lmBytes?: number;
    _lmBytesN?: number;
    _lmSaving?: boolean;
    _lm?: any; /* the Replay Studio record (packet-dispatcher.js, unchecked; read by modules/replaystudio.js) */
}
/* Dying Light now (lmRecDlState): on 1, intensity, Day and night 1/0, the director's clock and ps 1
 * while it stands still */
interface LmRecDlState { on: number; i: string; cy: number; ck?: number; ps?: number; }
/* an entry of a recording's _lm.dl: ms since the recording started and the state (on 0: off only) */
interface LmRecDlEntry { t: number; on: number; i?: string; cy?: number; ck?: number; ps?: number; }

/* the server / party token boxes: typed since the last write (_lmTyped), the value written there
 * (_lmWrote) and the one kept while the player types (_lmHeld); _lmValWatch: its value setter
 * counts writes (_lmRecTokenOk) */
interface LmTokenBox extends HTMLInputElement {
    _lmTyped?: boolean;
    _lmWrote?: string;
    _lmHeld?: string | null;
    _lmValWatch?: boolean;
}
/* the value accessors of an input's prototype (Object.getOwnPropertyDescriptor(..., 'value')) */
interface LmValueAccessors { get(this: unknown): unknown; set(this: unknown, v: unknown): void; enumerable: boolean; }

/* window.LMDyingLight while it is on (modules/dyinglight/dyinglight.js): the calls the world
 * renderers make, each checked with typeof before it is called */
interface LmDyingLightApi {
    isEnabled?: () => boolean;
    needsThreatData?: () => boolean;
    virusTexture?: () => string | null;
    getFallbackSkinKey?: (cell: LmCell) => string | null;
    getBackground?: () => LmDlBackground | null;
    particlePalette?: () => readonly string[] | null;
}
/* its map background: url, or a picture it loaded itself, and its own alpha */
interface LmDlBackground {
    url?: string; img?: HTMLImageElement | null; alpha?: number;
    /* the day / night director's look only: the light of the hour (a colour at gradeA) and its moving
     * fog (a small texture at fogA; fogStill: not drifting) */
    grade?: string | null; gradeA?: number; fog?: HTMLCanvasElement | HTMLImageElement | null; fogA?: number; fogStill?: boolean;
}
/* a map background picture (render-2d-map.js drawCustomBackgrounds): _src its URL, _failed when
 * it did not load */
type LmBgPic = HTMLImageElement & { _src?: string; _failed?: boolean };

/* the skin resolver's stand-in until engine/skinresolver.js arrives (_lmSkinRes) */
interface LmSkinResolverStub extends LmSkinResolver {
    version: number;
    key(u: string): string;
    next(): string; vanilla(): string; level(): string; flag(): string; custom(): string; officialCustomUrl(): string; idUrl(): string;
    isOfficialCustomUrl(): boolean;
    classify(): string;
}

/* new Video(src, append): the <video> the constructor returns, kept with the skin images and read
 * through the fields they share (app-skins.js loadSkin) */
interface Video extends LmSkinImage { }

/* multibox/mb-ghosts.js (checked): _lmMbOwnLive is typed by its JSDoc */
/* agar-config/agar-actions.js (checked): drinks a random potion (autoRandomPotionDigger) */
/* multibox/mb-food-dedup.js (checked): the motion-aware threat of lmDlThreatLevel (_lmThrConf,
 * lmClosestApproach, lmObsMotionConf, lmThrOwnConf) is typed by its JSDoc */

/* The page globals of "allow" in developers/tests/fixtures/globals-allowlist.json that no domain contract
 * declares: each entry names the file that creates it (node developers/tests/globals.js checks that every
 * allowed global is declared with its owner file named). */
interface Window {
    /* modules/boot/inline/boot-screen.js: play.html's loading screen, an existing page hook since it
     * was play.html's inline boot script: its language number (1-16), the required-script barrier the
     * loaders read, its hide and the acknowledgement of a recovered required language file */
    _lmBootLang?: number;
    _lmBootStatus?: LmBootStatus;
    _lmBootHide?: () => void;
    _lmBootRecover?: (srcPath: string) => boolean;
    /* modules/boot/inline/analytics-compat.js: the no-op ga() of the pages (Universal Analytics removed) */
    ga?: (...args: unknown[]) => unknown;
    /* engine/core/agar-config/agar-identity.js: the one official account ID normalisation */
    _lmNormalizeOfficialUID: (value: unknown) => string;
    /* modules/shop/deal-utils.js: the deal confirm modal (LM.shop._showDealBuyConfirmationModal) for
     * the lookups that read window */
    _showDealBuyConfirmationModal?: LmShop['_showDealBuyConfirmationModal'];
    /* engine/core/loader/feature-loaders.js: the Discover features guide's stand-in (open() downloads
     * modules/discovery.js, which puts its own LMDiscovery in its place) */
    LMDiscovery?: LmDiscoveryApi;
    /* vendor/pixi-8.23.0.min.js (var PIXI, not scanned): the PixiJS bundle, the only game renderer,
     * loaded by L.load('pixi') from setCanvas (render-pixi-init.js _lmPixiBoot) */
    PIXI?: LmPixiApi;
    /* the loaded flags (= true at the end of the file) the ogario.v4.js boot loader (MODULES) and
     * feature-loaders.js wait for: one per file, named after it */
    _lmCore_user_info?: boolean;              /* engine/core/account/user-info.js */
    _lmCore_user_settings?: boolean;          /* engine/core/account/user-settings.js */
    _lmCore_config_catalog?: boolean;         /* engine/core/agar-config/config-catalog.js */
    _lmCore_config_challenges?: boolean;      /* engine/core/agar-config/config-challenges.js */
    _lmCore_config_events?: boolean;          /* engine/core/agar-config/config-events.js */
    _lmCore_config_party?: boolean;           /* engine/core/agar-config/config-party.js */
    _lmCore_config_products?: boolean;        /* engine/core/agar-config/config-products.js */
    _lmCore_config_values?: boolean;          /* engine/core/agar-config/config-values.js */
    _lmCore_app_audio?: boolean;              /* engine/core/app/app-audio.js */
    _lmCore_app_cell_style?: boolean;         /* engine/core/app/app-cell-style.js */
    _lmCore_app_chat_state?: boolean;         /* engine/core/app/app-chat-state.js */
    _lmCore_app_core?: boolean;               /* engine/core/app/app-core.js */
    _lmCore_app_hud?: boolean;                /* engine/core/app/app-hud.js */
    _lmCore_app_input_actions?: boolean;      /* engine/core/app/app-input-actions.js */
    _lmCore_app_life_events?: boolean;        /* engine/core/app/app-life-events.js */
    _lmCore_app_menu_build?: boolean;         /* engine/core/app/app-menu-build.js */
    _lmCore_app_menu_controls?: boolean;      /* engine/core/app/app-menu-controls.js */
    _lmCore_app_menu_panels?: boolean;        /* engine/core/app/app-menu-panels.js */
    _lmCore_app_menu_visibility?: boolean;    /* engine/core/app/app-menu-visibility.js */
    _lmCore_app_minimap?: boolean;            /* engine/core/app/app-minimap.js */
    _lmCore_app_multibox_roster?: boolean;    /* engine/core/app/app-multibox-roster.js */
    _lmCore_app_multibox?: boolean;           /* engine/core/app/app-multibox.js */
    _lmCore_app_party_state?: boolean;        /* engine/core/app/app-party-state.js */
    _lmCore_app_play_controls?: boolean;      /* engine/core/app/app-play-controls.js */
    _lmCore_app_play_entry?: boolean;         /* engine/core/app/app-play-entry.js */
    _lmCore_app_profile_identity?: boolean;   /* engine/core/app/app-profile-identity.js */
    _lmCore_app_profiles?: boolean;           /* engine/core/app/app-profiles.js */
    _lmCore_app_respawn?: boolean;            /* engine/core/app/app-respawn.js */
    _lmCore_app_server_session?: boolean;     /* engine/core/app/app-server-session.js */
    _lmCore_app_settings_storage?: boolean;   /* engine/core/app/app-settings-storage.js */
    _lmCore_app_skin_jobs?: boolean;          /* engine/core/app/app-skin-jobs.js */
    _lmCore_app_skin_lookup?: boolean;        /* engine/core/app/app-skin-lookup.js */
    _lmCore_app_skin_upload?: boolean;        /* engine/core/app/app-skin-upload.js */
    _lmCore_app_spectator_controls?: boolean; /* engine/core/app/app-spectator-controls.js */
    _lmCore_app_targeting?: boolean;          /* engine/core/app/app-targeting.js */
    _lmCore_app_ui_bindings?: boolean;        /* engine/core/app/app-ui-bindings.js */
    _lmCore_app_visibility?: boolean;         /* engine/core/app/app-visibility.js */
    _lmCore_app_visual_controls?: boolean;    /* engine/core/app/app-visual-controls.js */
    _lmCore_video_skins?: boolean;            /* engine/core/app/video-skins.js */
    _lmCore_xp_panel?: boolean;               /* engine/core/app/xp-panel.js */
    _lmCore_boosts?: boolean;                 /* engine/core/economy/boosts.js */
    _lmCore_potions?: boolean;                /* engine/core/economy/potions.js */
    _lmCore_quests?: boolean;                 /* engine/core/economy/quests.js */
    _lmCore_mb_feed_match?: boolean;          /* engine/core/multibox/mb-feed-match.js */
    _lmCore_mb_food_frame?: boolean;          /* engine/core/multibox/mb-food-frame.js */
    _lmCore_mb_food_store?: boolean;          /* engine/core/multibox/mb-food-store.js */
    _lmCore_mb_looks?: boolean;               /* engine/core/multibox/mb-looks.js */
    _lmCore_mb_motion_conf?: boolean;         /* engine/core/multibox/mb-motion-conf.js */
    _lmCore_mb_observations?: boolean;        /* engine/core/multibox/mb-observations.js */
    _lmCore_mb_twins?: boolean;               /* engine/core/multibox/mb-twins.js */
    _lmCore_protocol_agario?: boolean;        /* engine/core/protocols/agario.js */
    _lmCore_protocol_garix?: boolean;         /* engine/core/protocols/garix.js */
    _lmCore_protocol_registry?: boolean;      /* engine/core/protocols/registry.js */
    _lmCore_protocol_senpa?: boolean;         /* engine/core/protocols/senpa.js */
    _lmCore_protocol_sigmally?: boolean;      /* engine/core/protocols/sigmally.js */
    _lmCore_world_reader?: boolean;           /* engine/core/protocols/world-reader.js */
    _lmCore_render_pixi_cells?: boolean;      /* engine/core/render/render-pixi-cells.js */
    _lmCore_render_pixi_fx?: boolean;         /* engine/core/render/render-pixi-fx.js */
    _lmCore_render_pixi_init?: boolean;       /* engine/core/render/render-pixi-init.js */
    _lmCore_render_pixi_text?: boolean;       /* engine/core/render/render-pixi-text.js */
    _lmCore_render_pixi_world?: boolean;      /* engine/core/render/render-pixi-world.js */
    _lmCore_render_2d_overlays?: boolean;     /* engine/core/render/render-2d-overlays.js */
    _lmCore_render_el_map?: boolean;          /* engine/core/render/render-el-map.js */
    _lmCore_render_frame?: boolean;           /* engine/core/render/render-frame.js */
    _lmCore_render_pixi_cell_pack?: boolean;  /* engine/core/render/render-pixi-cell-pack.js */
    _lmCore_render_pixi_glsl?: boolean;       /* engine/core/render/render-pixi-glsl.js */
    _lmCore_render_pixi_label_atlas?: boolean; /* engine/core/render/render-pixi-label-atlas.js */
    _lmCore_render_pixi_land_pack?: boolean;  /* engine/core/render/render-pixi-land-pack.js */
    _lmCore_render_pixi_shape_pack?: boolean; /* engine/core/render/render-pixi-shape-pack.js */
    _lmCore_render_scene_gate?: boolean;      /* engine/core/render/render-scene-gate.js */
    _lmCore_follow_target?: boolean;          /* engine/core/spectator/follow-target.js */
    _lmCore_spect_controller?: boolean;       /* engine/core/spectator/spect-controller.js */
    _lmCore_match_results?: boolean;          /* engine/core/ui/match-results.js */
    _lmCore_world_agar_updates?: boolean;     /* engine/core/world/agar-world-updates.js */
    _lmCore_world_aim_controller?: boolean;   /* engine/core/world/aim-controller.js */
    _lmCore_cell_entity?: boolean;            /* engine/core/world/cell-entity.js */
    _lmCore_world_identity_scan?: boolean;    /* engine/core/world/cell-identity-scan.js */
    _lmCore_cell_index?: boolean;             /* engine/core/world/cell-index.js */
    _lmCore_cell_jelly?: boolean;             /* engine/core/world/cell-jelly.js */
    _lmCore_cell_labels?: boolean;            /* engine/core/world/cell-labels.js */
    _lmCore_cell_motion?: boolean;            /* engine/core/world/cell-motion.js */
    _lmCore_cell_pool?: boolean;              /* engine/core/world/cell-pool.js */
    _lmCore_leaderboard?: boolean;            /* engine/core/world/leaderboard.js */
    _lmCore_map_bounds?: boolean;             /* engine/core/world/map-bounds.js */
    _lmCore_ws_map_event?: boolean;           /* engine/core/world/map-event.js */
    _lmCore_native_proto?: boolean;           /* engine/core/world/native-proto.js */
    _lmCore_world_own_lifecycle?: boolean;    /* engine/core/world/own-cell-lifecycle.js */
    _lmCore_world_player_metrics?: boolean;   /* engine/core/world/player-metrics.js */
    _lmCore_world_private_updates?: boolean;  /* engine/core/world/private-world-updates.js */
    _lmCore_world_init?: boolean;             /* engine/core/world/world-init.js */
    _lmCore_world_session?: boolean;          /* engine/core/world/world-session.js */
    _lmCore_ws_actions?: boolean;             /* engine/core/world/ws-actions.js */
    _lmCore_ws_aim_auth?: boolean;            /* engine/core/world/ws-aim-auth.js */
    _lmCore_ws_close?: boolean;               /* engine/core/world/ws-close.js */
    _lmCore_ws_codec?: boolean;               /* engine/core/world/ws-codec.js */
    _lmCore_ws_lifecycle?: boolean;           /* engine/core/world/ws-lifecycle.js */
    _lmCore_ws_packet_guard?: boolean;        /* engine/core/world/ws-packet-guard.js */
    _lmCore_ws_receive?: boolean;             /* engine/core/world/ws-receive.js */
    _lmCore_ws_replay?: boolean;              /* engine/core/world/ws-replay.js */
    _lmCore_ws_spawn?: boolean;               /* engine/core/world/ws-spawn.js */
}
/* the PixiJS API the renderer files use, each file through its own view (render.d.ts); AlphaFilter's options
 * are all optional in PixiJS (the views name the ones they pass) */
type LmPixiApi = Omit<LmPixiResourceApi, 'AlphaFilter'> & LmPixiInitApi & LmPixiCellApi & LmPixiWorldApi & LmPixiTextApi &
    Omit<LmFxBuildApi, 'AlphaFilter'> & { AlphaFilter: new (options: { alpha: number; antialias?: 'on'; resolution?: 'inherit' }) => LmFxAlphaFilter };
/* play.html's required-script barrier (modules/boot/inline/boot-screen.js counts) */
type LmBootStage = 'loading' | 'initializing' | 'ready' | 'failed' | 'stalled';
interface LmBootRecovery {
    path: string;
    originalFailure: 'pending' | 'error';
}
interface LmBootStatus {
    stage: LmBootStage;
    parsed: boolean;
    required: number;
    loaded: number;
    failed: number;
    executionFailed: number;
    pending: number;
    /* ordered-runner steps (developers/loader/shared.ts) not inserted yet: their scripts are not discovered */
    queued: number;
    optionalFailed: number;
    failures: string[];
    executionFailures: string[];
    waiting: string[];
    optionalFailures: string[];
    /* files a supported fallback recovered (counted as loaded) and what had happened to them first */
    recovered: number;
    recoveries: LmBootRecovery[];
    elapsedMs: number;
    initState: string;
    menuPresent: boolean;
    reason: string;
}
/* window.LMDiscovery (modules/discovery.js; until its first open the stand-in of feature-loaders.js
 * with open() only): core holds the pure parts (developers/tests/discovery.js) */
interface LmDiscoveryApi {
    open?: () => void;
    close?: () => void;
    isOpen?: () => boolean;
    core?: { parseStore(raw: string | null): { seen: unknown[] } };
}
