/**
 * Legend Mod Bug Intelligence store (#254): the VPS side of the opt-in diagnostics.
 *
 * Its own process (diagnostics-service.ts) and its own SQLite file, not the relay: a slow or failed
 * diagnostics service never touches gameplay or the presence relay. The database is passed in
 * (better-sqlite3 on the host, node:sqlite in the test); only prepare/run/get/all/exec are used.
 *
 *   intake: POST /diag/v1/report, one batch of at most 16 KiB with a strict versioned allowlist schema
 *     (any other field, type or range is a 400 and nothing is kept). Every value is untrusted: the text is
 *     normalized again here (addresses, quoted values, mails, numbers and long ids out), only first-party
 *     source paths are accepted, other origins, failed resources and faults of no known source keep counts
 *     only (no text). A batch id is counted once (a retried batch adds nothing); counts are deltas, so the
 *     order of batches does not matter. No address is stored: the rate limit keys on a salted hash in memory only.
 *   typed codes (#254 BGI-02): kind and class 'code', the source one of DIAG_CODES, no text and no frame;
 *     counts on the dashboard only, never a publishing candidate.
 *   admin: the service's own key (x-lm-diag-admin) or the Player Monitor's key (x-monitor-key, compared with
 *     its SHA-256 given in monitorKeySha256): the Monitor's Bugs view (monitor/bugs.html) signs in with it.
 *     Its two actions (owner 2026-12-15): Create GitHub issue (handleAsync, the publisher for one chosen incident)
 *     and delete (the incident leaves the active records; its GitHub issue stays).
 *   incidents: one row per signature (normalization version, kind, origin class, source, top function,
 *     normalized text), never per event: first/last seen, occurrences, reports, affected builds and coarse
 *     environments (bounded maps), the build of the first sample, reporting sessions of the last 24 h (random
 *     short-lived ids; they are not people). Status new | triage | reported | regression | failed-fix |
 *     ignored | resolved, suppression with reason, expiry and build scope (a report of a newer build lifts
 *     it), an audit row for every admin action.
 *   merge (#254 BGI-R03): a family is one canonical incident and its members, one level only (merging an
 *     incident that has members moves them to the new canonical; a canonical cannot be merged into a member,
 *     so no cycle). Every report counts on its own signature's row; the canonical shows the family totals
 *     (its own evidence and every member's, before and after the merge), and the decisions (status, fix,
 *     suppression, private review, issue) are the canonical's. Unmerge only clears the member's link: no count
 *     moves, so merge and unmerge never lose or double evidence. A private member makes the canonical private.
 *   fixed builds (#254 BGI-R02): after a fix, a report of an older build only counts (old clients); a report
 *     of the fixed build itself is a possible failed fix (status failed-fix, for review); a report of a newer
 *     build is a possible regression. Nothing is closed or reopened on GitHub.
 *   candidates: deterministic rules. A first-party error or rejection with at least 5 reporting sessions in
 *     24 h, not suppressed, not linked, not private, is a candidate; everything else stays on the dashboard
 *     with the reason. Default mode is review: a candidate is published only after an admin approves it.
 *   publisher: on an injected GitHub client (none is wired on the host until the owner approves one).
 *     One issue per incident, found again by its machine marker before any create (a lost answer never
 *     makes a second issue), fixed repository, trusted title and body template (untrusted text only in
 *     code blocks, no mentions or HTML), fixed labels, at most 10 new issues and 30 GitHub writes (issues and
 *     summary comments together) a day, one bot comment per issue updated at most daily and only on a
 *     material change, a pause switch. Never closes or reopens.
 *   publication lifecycle (#254 BGI-R01): an approval is a queue row (approved). Before every GitHub write
 *     the current incident and queue row are read again (an await may have let an admin act): a later ignore,
 *     resolve, merge, link or private flag cancels a queued approval (approved -> cancelled) and turns a create
 *     whose answer is unknown into reconcile-only (uncertain -> reconcile: the marker is searched, nothing is
 *     created). An issue found or created after a newer admin decision is recorded without overwriting it.
 *     A create of unknown outcome is never sent again by itself: its marker is searched for an hour (delayed
 *     search visibility), then it waits for an admin (stuck: link it, or approve it again). One publisher at
 *     a time across processes (a lease in diag_meta).
 *   retention: batch ids 7 days, sessions 48 h, a family 90 days after its last report (a family with an
 *     issue, or a GitHub write not yet reconciled, keeps its rows), at most 5000 incidents (more is counted,
 *     not stored); the queue rows, sessions and audit rows of an expired incident go with it, and the audit
 *     log keeps at most its newest 20000 rows.
 */

'use strict';

import crypto = require('crypto');
import { header, sameKey, isRecord, inTransaction, makeRateLimiter } from './moderation';
import type { SqlDb } from './moderation';

// Edit this diagnostics.ts; diagnostics.js is generated by node developers/tools/build-node-typescript.js --write.

export const SCHEMA_VERSION = 3;
export const MIN_SCHEMA_VERSION = 1;
export const NORMALIZATION_VERSION = 1;
export const MAX_BODY_BYTES = 16384;
export const MAX_CONFIG_BYTES = 32768;
const MAX_INCIDENTS_PER_BATCH = 50;
const MAX_INCIDENTS = 5000;
const MAX_COUNT = 1000000;
const MAP_MAX = 20;                         // builds and environments kept per incident
const SESSIONS_PER_INCIDENT = 200;          // enough to judge the threshold
const DAY = 24 * 3600 * 1000;
const BATCH_KEEP_MS = 7 * DAY;
/* #254 (on by default since 2026-12-15): at most this many batch ids are kept (oldest go first, checked every
 * BATCH_TRIM_EVERY batches), so the store stays small at the intake's full rate (REPORTS_PER_MINUTE for 7 days would
 * be 6 million rows). A client retries a batch within about 2 minutes, so the duplicate test needs far fewer. */
const BATCH_ROWS_MAX = 100000;
const BATCH_TRIM_EVERY = 500;
const SESSION_KEEP_MS = 2 * DAY;
const INCIDENT_KEEP_MS = 90 * DAY;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const REPORTS_PER_ADDRESS = 30;             // batches per address per window (a client sends at most one a minute)
const REPORTS_PER_MINUTE = 600;             // all addresses together, then 503 (backpressure)
const WRONG_KEY_MAX = 20;
const RATE_MAP_MAX = 50000;
const WRITES_PER_DAY = 30;                  // every GitHub write (new issues and summary comments) of a day
const RECONCILE_MS = 3600 * 1000;           // an unknown create waits this long for its marker, then waits for an admin
const LEASE_MS = 10 * 60 * 1000;            // one publisher run at a time, also across processes
const AUDIT_MAX = 20000;
const LIST_SCAN_MAX = 1000;                 // rows an admin list evaluates at most

export const KINDS = Object.freeze(['error', 'rejection', 'resource', 'code']);
export const CLASSES = Object.freeze(['first', 'ext', 'resource', 'unknown', 'code']);
/* #254 BGI-02: the typed diagnostic codes of the client's subsystem boundaries (lmDiagCode in
 * LMexpress/engine/core/rooms/private-rooms.ts names the same codes; bugintel.js compares the lists). A code
 * is a fixed word with no text, frame or value: its component and its consent category are trusted mappings
 * here, never the client's. Codes are counts on the dashboard only: never a publishing candidate. */
export const DIAG_CODES: Readonly<Record<string, { component: string; category: string }>> = Object.freeze({
  'render.context-lost': { component: 'render', category: 'errors' },
  'render.fallback': { component: 'render', category: 'errors' },
  'loader.feature-failed': { component: 'loader', category: 'errors' },
  'settings.save-failed': { component: 'settings', category: 'errors' },
  'challenges.ledger-failed': { component: 'challenges', category: 'errors' },
  'challenges.ledger-corrupt': { component: 'challenges', category: 'errors' },
  'replay.library-failed': { component: 'replay', category: 'errors' },
  'replay.storage-full': { component: 'replay', category: 'errors' },
  'voice.media-denied': { component: 'voice', category: 'errors' },
  'voice.media-failed': { component: 'voice', category: 'errors' },
  'world.reconnect-gave-up': { component: 'world', category: 'connection' },
  'multibox.reconnect-gave-up': { component: 'multibox', category: 'connection' },
  'fullmap.reconnect-gave-up': { component: 'multibox', category: 'connection' },
  'relay.primary-refused': { component: 'relay', category: 'connection' },
  'relay.agile-unready': { component: 'relay', category: 'connection' },
  'perf.long-task': { component: 'perf', category: 'performance' },
  /* #264 DCE-03 (LM_DIAG_CODES of private-rooms.ts names each one's call site) */
  'world.refused': { component: 'world', category: 'connection' },
  'world.closed-abnormal': { component: 'world', category: 'connection' },
  'world.packet-rejected': { component: 'world', category: 'errors' },
  'world.stall': { component: 'world', category: 'performance' },
  'deltio.refused': { component: 'world', category: 'connection' },
  'deltio.captcha': { component: 'world', category: 'connection' },
  'login.failed': { component: 'app', category: 'errors' },
  'shop.purchase-failed': { component: 'modules', category: 'errors' },
  'caught.render': { component: 'render', category: 'errors' },
  'caught.connect': { component: 'world', category: 'errors' },
  'caught.settings': { component: 'settings', category: 'errors' },
  'replay.clip-empty': { component: 'replay', category: 'errors' },
  'replay.clip-failed': { component: 'replay', category: 'errors' },
  /* #264 DCE-03: the page's start, and a state step its table forbids (at the one transition writer) */
  'loader.boot-failed': { component: 'loader', category: 'errors' },
  'loader.boot-degraded': { component: 'loader', category: 'errors' },
  'world.illegal-step': { component: 'world', category: 'errors' },
  'multibox.illegal-step': { component: 'multibox', category: 'errors' },
  'fullmap.illegal-step': { component: 'multibox', category: 'errors' },
  'storage.flush-failed': { component: 'settings', category: 'errors' },
  'storage.merge-conflict': { component: 'settings', category: 'errors' }
});
/* #264 DCE-02: what each code's boundary expects and what the code means was observed instead (fixed text of this
 * service, the same for every report; the reason word of the report says which case).
 * #264 DCE-14: abnormal close 1006 is never presented as proof that the server refused/blocked the connection. */
const EXPECT: Readonly<Record<string, readonly [string, string]>> = Object.freeze({
  'render.context-lost': ['the WebGL/WebGPU context stays alive', 'the browser reported graphics context loss (reason: GPU reset, tab/resource limit, or driver reset; close cause not directly inspectable)'],
  'render.fallback': ['the chosen PixiJS backend starts', 'initialization failed (reason: library, timeout, unsupported, or init; captured pre-reset stage and target fallback backend)'],
  'loader.feature-failed': ['a feature script downloads and starts', 'its download failed or timed out after 20 s while online (reason: download or timeout; by: feature id)'],
  'settings.save-failed': ['the settings are written to browser storage', 'browser storage refused the write or was read-blocked'],
  'challenges.ledger-failed': ['challenge progress is written', 'storage write failed'],
  'challenges.ledger-corrupt': ['saved challenge progress reads back valid', 'stored ledger failed integrity/parse check'],
  'replay.library-failed': ['the replay library (IndexedDB) opens', 'IndexedDB open or transaction failed'],
  'replay.storage-full': ['a replay is stored', 'browser storage quota was reached (QuotaExceededError)'],
  'voice.media-denied': ['the microphone or camera is allowed', 'the user or browser denied media permission (expected outcome, not a code defect)'],
  'voice.media-failed': ['the microphone or camera starts', 'media device capture failed or produced no live track'],
  'world.reconnect-gave-up': ['the game reconnects after a drop', 'reconnect budget/duration was exhausted and stopped (inspect close class, origin, phase reached, and tries before stopping)'],
  'multibox.reconnect-gave-up': ['a multibox unit reconnects after a drop', 'unit reconnect budget exhausted after 8 tries (inspect close class, phase reached, and main connection state)'],
  'fullmap.reconnect-gave-up': ['a Full Map spectator reconnects after a drop', 'spectator reconnect budget exhausted after 8 tries and scheduled 3 min slow retry (inspect close class, phase, tiles open, and main connection state)'],
  'relay.primary-refused': ['the primary team relay becomes ready', 'it closed 5 times in a row before becoming ready (close 1006 is an abnormal closure — network/proxy/process drop — not proof of server refusal)'],
  'relay.agile-unready': ['the Agile team relay becomes ready', 'it closed before becoming ready (close 1006 is an abnormal closure, not proof of server refusal)'],
  'perf.long-task': ['main-thread tasks stay short', 'the browser Long Tasks API observed blocking task(s) >= 100 ms or repeated 50-99 ms bursts while visible (blocking JS function not exposed by API)'],
  'world.refused': ['the game connection opens and receives the world', 'the connection ended before receiving the world (outdated client or pre-world close; abnormal close 1006 is not proof of server refusal)'],
  'world.closed-abnormal': ['an active game connection stays open or closes normally (1000)', 'the connection ended abnormally after world start (close class 1006 is abnormal closure, not proof of server refusal; check origin local-watchdog/overflow vs remote-or-net)'],
  'world.packet-rejected': ['every game message and whole-world update is structurally valid', 'a handler rejected a message or world layout, or a truncated read raised RangeError; inspect the observed opcode and byte length only when known'],
  'world.stall': ['world updates arrive continuously while connected and visible', 'no valid world update arrived for >200 ms (or >3 s major stall) while open and visible'],
  'deltio.refused': ['the delt.io server accepts this client', 'connection closed with code 1007 or protocol/version mismatch message'],
  'deltio.captcha': ['the delt.io server lets the player spawn', 'server requested a captcha that Legend Mod cannot render'],
  'login.failed': ['a login started by the player completes', 'OAuth setup/exchange or game server auth failed (excluded cancelled popups; check provider and stage)'],
  'shop.purchase-failed': ['a purchase the player confirmed completes', 'server returned an error code other than insufficient coins (2)'],
  'caught.render': ['every frame prepares and draws cleanly', 'renderFrame threw an exception and was caught/reset so the loop continued'],
  'caught.connect': ['new WebSocket(...) succeeds and opens', 'WebSocket constructor threw before opening'],
  'caught.settings': ['saved settings read back and migrate', 'stored ogarioSettings was non-object/corrupt JSON or legacy migration threw'],
  'replay.clip-empty': ['a stopped video clip produces encoded chunks', 'MediaRecorder stopped with zero non-empty chunks (nothing saved)'],
  'replay.clip-failed': ['a stopped video clip finalizes and saves', 'MediaRecorder.stop threw, a recorder error occurred, or finalization did not complete before its deadline'],
  'loader.boot-failed': ['the page boot completes and displays the menu', 'boot stopped in failed or stalled stage before ready'],
  'loader.boot-degraded': ['the page boots within 30 s without fallback or failed optional bundles', 'boot succeeded after recovery fallback, optional bundle failure, or >30 s elapsed'],
  'world.illegal-step': ['main connection transitions follow ws-lifecycle.ts _lmConnTable', 'an out-of-table step was rejected at _lmConnTo'],
  'multibox.illegal-step': ['multibox unit transitions follow mb-players.ts unitTable', 'an out-of-table step was rejected at lmStateTable'],
  'fullmap.illegal-step': ['Full Map / spectator tile transitions follow spect.ts _lmTileTable', 'an out-of-table step was counted at lmStateTable'],
  'storage.flush-failed': ['dirty lmStore document writes persist and verify on readback', 'storage write or post-write readback verification failed'],
  'storage.merge-conflict': ['conflicting tab edits merge within section size and validation rules', 'a conflicting section merger threw or failed validation/size check, leaving the newer stored section unchanged']
});
/* #264 DCE-02: a code's reason or stage and a resource's kind: one fixed word (the client's LM_DIAG_WHY); a resource
 * kind is one of these (the client's LM_RESOURCE_CATEGORIES). Part of the incident's identity (kept as its fn). */
const WHY = /^[a-z][a-z0-9-]{0,23}$/;
export const RESOURCE_CATEGORIES = Object.freeze(['skin', 'avatar', 'icon', 'font', 'audio', 'video', 'shader', 'script', 'style', 'library', 'image', 'page', 'external', 'inline', 'none']);
/* #278: manifest-derived fixed resource IDs. Client/server parity is checked in bugintel.
 * Existing context encoding supports older collectors; only validated IDs affect identity. */
export const RESOURCE_ASSETS: Readonly<Record<string, string>> = Object.freeze({
    'asset-DisMojiPicker': 'LMexpress/vendor/DisMojiPicker.js',
    'asset-LMexpress': 'LMexpress/LMexpress.js',
    'asset-ProLicenceUsersTableJS': 'LMexpress/utils/ProLicenceUsersTableJS.js',
    'asset-_namespace': 'LMexpress/modules/utils/_namespace.js',
    'asset-admin': 'LMexpress/modules/admin/admin.js',
    'asset-agar-versions': 'LMexpress/modules/server/agar-versions.js',
    'asset-anchors': 'LMexpress/engine/spect/anchors.js',
    'asset-animated-skins': 'LMexpress/modules/skins/animated-skins.js',
    'asset-anti': 'LMexpress/engine/anti.js',
    'asset-auth': 'LMexpress/modules/auth/auth.js',
    'asset-auto-join': 'LMexpress/modules/server/auto-join.js',
    'asset-autoplay': 'LMexpress/engine/autoplay.js',
    'asset-ban-system': 'LMexpress/modules/admin/ban-system.js',
    'asset-boot-state': 'LMexpress/modules/boot/boot-state.js',
    'asset-bootstrap-3-4-1-min': 'LMexpress/vendor/bootstrap-3.4.1.min.js',
    'asset-bootstrap-colorpicker-min': 'LMexpress/vendor/bootstrap-colorpicker.min.js',
    'asset-button-hover': 'LMexpress/modules/ui/button-hover.js',
    'asset-camera-skins': 'LMexpress/modules/voice/camera-skins.js',
    'asset-captcha': 'LMexpress/engine/captcha.js',
    'asset-chat-commands': 'LMexpress/modules/chat/chat-commands.js',
    'asset-chat-embeds': 'LMexpress/modules/chat/chat-embeds.js',
    'asset-chat-emphasis': 'LMexpress/modules/chat/chat-emphasis.js',
    'asset-chat-media': 'LMexpress/modules/chat/chat-media.js',
    'asset-chat-panel-toggles': 'LMexpress/modules/chat/chat-panel-toggles.js',
    'asset-chat-translation': 'LMexpress/modules/i18n/chat-translation.js',
    'asset-clipboard': 'LMexpress/modules/utils/clipboard.js',
    'asset-cloud-settings': 'LMexpress/modules/settings/cloud-settings.js',
    'asset-context-menu-min': 'LMexpress/vendor/context-menu.min.js',
    'asset-coords': 'LMexpress/engine/spect/coords.js',
    'asset-copy-tools': 'LMexpress/modules/ui/copy-tools.js',
    'asset-core-01': 'LMexpress/engine/bundle/core-01.js',
    'asset-core-02': 'LMexpress/engine/bundle/core-02.js',
    'asset-core-03': 'LMexpress/engine/bundle/core-03.js',
    'asset-core-04': 'LMexpress/engine/bundle/core-04.js',
    'asset-core-05': 'LMexpress/engine/bundle/core-05.js',
    'asset-core-06': 'LMexpress/engine/bundle/core-06.js',
    'asset-core-07': 'LMexpress/engine/bundle/core-07.js',
    'asset-core-08': 'LMexpress/engine/bundle/core-08.js',
    'asset-core-09': 'LMexpress/engine/bundle/core-09.js',
    'asset-core-10': 'LMexpress/engine/bundle/core-10.js',
    'asset-core-11': 'LMexpress/engine/bundle/core-11.js',
    'asset-core-12': 'LMexpress/engine/bundle/core-12.js',
    'asset-core-13': 'LMexpress/engine/bundle/core-13.js',
    'asset-core-14': 'LMexpress/engine/bundle/core-14.js',
    'asset-core-15': 'LMexpress/engine/bundle/core-15.js',
    'asset-css-color': 'LMexpress/modules/utils/css-color.js',
    'asset-dom-setup': 'LMexpress/modules/boot/dom-setup.js',
    'asset-dyinglight': 'LMexpress/modules/dyinglight/dyinglight.js',
    'asset-effects': 'LMexpress/modules/ui/effects.js',
    'asset-event-bindings': 'LMexpress/modules/boot/event-bindings.js',
    'asset-factories': 'LMexpress/engine/spect/factories.js',
    'asset-feature-loaders': 'LMexpress/engine/core/loader/feature-loaders.js',
    'asset-foggy': 'LMexpress/utils/foggy.js',
    'asset-fullmap-health': 'LMexpress/engine/spect/fullmap-health.js',
    'asset-hotkeysCommand': 'LMexpress/engine/hotkeysCommand.js',
    'asset-html-escape': 'LMexpress/modules/utils/html-escape.js',
    'asset-hud-bg': 'LMexpress/modules/theme/hud-bg.js',
    'asset-hud-fixes': 'LMexpress/modules/ui/hud-fixes.js',
    'asset-hud-logs': 'LMexpress/modules/ui/hud-logs.js',
    'asset-i18n': 'LMexpress/i18n.js',
    'asset-i18n-bridge': 'LMexpress/modules/i18n/i18n-bridge.js',
    'asset-init': 'LMexpress/modules/boot/init.js',
    'asset-inject': 'LMexpress/modules/utils/inject.js',
    'asset-jquery-3-8-0-min': 'lib/jquery-3.8.0.min.js',
    'asset-jquery-ui-1-14-2-draggable': 'LMexpress/vendor/jquery-ui-1.14.2-draggable.js',
    'asset-key-event': 'LMexpress/utils/key-event.js',
    'asset-launch-params': 'LMexpress/modules/boot/launch-params.js',
    'asset-leaderboard-skins': 'LMexpress/modules/ui/leaderboard-skins.js',
    'asset-lm-en': 'languages/lm-en.js',
    'asset-lm-i18n': 'languages/lm-i18n.js',
    'asset-lm-web-analytics': 'lib/lm-web-analytics.js',
    'asset-master-client': 'LMexpress/engine/master/master-client.js',
    'asset-master-config': 'LMexpress/engine/master/master-config.js',
    'asset-master-oauth': 'LMexpress/engine/master/master-oauth.js',
    'asset-mb-login': 'LMexpress/engine/spect/mb-login.js',
    'asset-menu': 'LMexpress/modules/ui/menu.js',
    'asset-mergetimer': 'LMexpress/engine/mergetimer.js',
    'asset-mini-scripts': 'LMexpress/modules/ui/mini-scripts.js',
    'asset-modal-chrome': 'LMexpress/modules/theme/modal-chrome.js',
    'asset-net-tick': 'LMexpress/engine/spect/net-tick.js',
    'asset-object': 'LMexpress/modules/utils/object.js',
    'asset-ogario-v4': 'LMexpress/engine/ogario.v4.js',
    'asset-ogario-v4-master': 'LMexpress/engine/ogario.v4.master.js',
    'asset-ogario-v4-master-regionobj': 'LMexpress/engine/ogario.v4.master.regionobj.js',
    'asset-ogario-v4-static': 'LMexpress/engine/ogario.v4.static.js',
    'asset-orientation': 'LMexpress/engine/spect/orientation.js',
    'asset-panel-toggles': 'LMexpress/modules/ui/panel-toggles.js',
    'asset-perfect-scrollbar-jquery-min': 'LMexpress/vendor/perfect-scrollbar.jquery.min.js',
    'asset-pixi-8-23-0-min': 'LMexpress/vendor/pixi-8.23.0.min.js',
    'asset-post-boot': 'LMexpress/modules/boot/post-boot.js',
    'asset-premium': 'LMexpress/modules/boot/premium.js',
    'asset-promo': 'LMexpress/modules/ui/promo.js',
    'asset-proto-decoder': 'LMexpress/proto.decoder.js',
    'asset-protobuf-min': 'LMexpress/vendor/protobuf.min.js',
    'asset-quadtree': 'LMexpress/engine/quadtree.js',
    'asset-rangeslider-min': 'LMexpress/vendor/rangeslider.min.js',
    'asset-server-search': 'LMexpress/modules/server/server-search.js',
    'asset-settings-io': 'LMexpress/modules/settings/settings-io.js',
    'asset-settings-ui': 'LMexpress/modules/settings/settings-ui.js',
    'asset-shop-loader': 'LMexpress/modules/shop/shop-loader.js',
    'asset-skin-changer': 'LMexpress/modules/ui/skin-changer.js',
    'asset-skin-utils': 'LMexpress/modules/skins/skin-utils.js',
    'asset-skinregistry': 'LMexpress/engine/skinregistry.js',
    'asset-skinresolver': 'LMexpress/engine/skinresolver.js',
    'asset-snez-api': 'LMexpress/modules/server/snez-api.js',
    'asset-snez-relay': 'LMexpress/modules/server/snez-relay.js',
    'asset-spect': 'LMexpress/engine/spect.js',
    'asset-standby-server': 'LMexpress/standby-server.js',
    'asset-switchery-min': 'LMexpress/vendor/switchery.min.js',
    'asset-theme-data': 'LMexpress/modules/theme/theme-data.js',
    'asset-theme-sync': 'LMexpress/modules/theme/theme-sync.js',
    'asset-toastr-min': 'LMexpress/vendor/toastr.min.js',
    'asset-ui-kit': 'LMexpress/modules/theme/ui-kit.js',
    'asset-unit-own': 'LMexpress/engine/spect/unit-own.js',
    'asset-unit-profile': 'LMexpress/engine/spect/unit-profile.js',
    'asset-unit-send': 'LMexpress/engine/spect/unit-send.js',
    'asset-unit-socket': 'LMexpress/engine/spect/unit-socket.js',
    'asset-unit-spawn': 'LMexpress/engine/spect/unit-spawn.js',
    'asset-unit-transform': 'LMexpress/engine/spect/unit-transform.js',
    'asset-userscripts': 'LMexpress/modules/userscripts/userscripts.js',
    'asset-version': 'LMexpress/modules/boot/version.js',
    'asset-viewport-plan': 'LMexpress/engine/spect/viewport-plan.js',
    'asset-voice-chat': 'LMexpress/modules/voice/voice-chat.js',
    'asset-voice-core': 'LMexpress/modules/voice/voice-core.js',
    'asset-voice-room': 'LMexpress/modules/voice/voice-room.js',
    'asset-wasm_quadtree': 'LMexpress/engine/wasm_quadtree.js',
});
function resourceAssetOf(ctx: string): string {
  const match = /(?:^|,)by=(asset-[A-Za-z0-9_-]+)(?:,|$)/.exec(ctx);
  return match && match[1] && Object.prototype.hasOwnProperty.call(RESOURCE_ASSETS, match[1]) ? match[1] : '';
}
export const OPTIONAL_RESOURCE_ASSETS: readonly string[] = Object.freeze([
  'asset-DisMojiPicker', 'asset-ProLicenceUsersTableJS', 'asset-agar-versions', 'asset-button-hover',
  'asset-camera-skins', 'asset-chat-translation', 'asset-copy-tools',
  'asset-core-01', 'asset-core-02', 'asset-core-03', 'asset-core-04', 'asset-core-05',
  'asset-core-06', 'asset-core-07', 'asset-core-08', 'asset-core-09', 'asset-core-10',
  'asset-core-11', 'asset-core-12', 'asset-core-13', 'asset-core-14', 'asset-core-15',
  'asset-dyinglight', 'asset-effects', 'asset-foggy', 'asset-leaderboard-skins',
  'asset-lm-web-analytics', 'asset-mergetimer', 'asset-post-boot', 'asset-promo',
  'asset-quadtree', 'asset-shop-loader', 'asset-skin-changer', 'asset-skinregistry',
  'asset-skinresolver', 'asset-voice-chat', 'asset-voice-core', 'asset-voice-room', 'asset-wasm_quadtree'
]);
export const RECOVERABLE_RESOURCE_ASSETS: readonly string[] = Object.freeze([
  'asset-bootstrap-3-4-1-min', 'asset-bootstrap-colorpicker-min',
  'asset-perfect-scrollbar-jquery-min', 'asset-rangeslider-min',
  'asset-switchery-min', 'asset-toastr-min'
]);
const OPTIONAL_RESOURCE_SET = new Set<string>(OPTIONAL_RESOURCE_ASSETS);
const RECOVERABLE_RESOURCE_SET = new Set<string>(RECOVERABLE_RESOURCE_ASSETS);
function resourcePolicyOf(assetId: string): 'required' | 'optional' | 'recoverable' | '' {
  if (!assetId || !Object.prototype.hasOwnProperty.call(RESOURCE_ASSETS, assetId)) return '';
  if (OPTIONAL_RESOURCE_SET.has(assetId)) return 'optional';
  if (RECOVERABLE_RESOURCE_SET.has(assetId)) return 'recoverable';
  return 'required';
}
const EXT_SOURCES = Object.freeze(['extension', 'userscript', 'other-origin', 'cross-origin']);
const RESOURCE_SOURCES = Object.freeze(['img', 'script', 'link', 'audio', 'video', 'source', 'iframe', 'other']);
const FIRST_PARTY_PREFIX = /^(LMexpress|lib|js|ExampleScripts)\/[A-Za-z0-9._/-]{1,90}\.js$/;
export const ENV_VALUES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  browser: Object.freeze(['chrome', 'firefox', 'safari', 'edge', 'opera', 'samsung', 'other']),
  os: Object.freeze(['windows', 'mac', 'linux', 'android', 'ios', 'chromeos', 'other']),
  device: Object.freeze(['desktop', 'phone', 'tablet', 'other']),
  renderer: Object.freeze(['webgl2', 'webgpu', 'canvas', 'other'])
});
const BATCH_FIELDS_V1 = Object.freeze(['v', 'batchId', 'session', 'build', 'env', 'incidents', 'dropped']);
const BATCH_FIELDS_V2 = Object.freeze(['v', 'batchId', 'session', 'build', 'env', 'incidents', 'dropped', 'settings']);
const BATCH_FIELDS = Object.freeze(['v', 'batchId', 'session', 'build', 'env', 'incidents', 'dropped', 'configHash', 'configuration', 'settings', 'revision', 'health']);
/* #323 routine events are health figures, not incidents: counts of the freezes and world stalls that are part of normal
 * play (client field "health", schema 3, every value a bounded integer) and the visible time they happened in */
const HEALTH_FIELDS = Object.freeze(['f50', 'f100', 'f250', 'stPlaying', 'stIdle', 'visSec']);
const HEALTH_COUNT_MAX = 100000;
const HEALTH_VIS_MAX = 86400;
const HEALTH_DAYS = 30;
const HEALTH_KEEP_MS = 90 * 24 * 3600 * 1000;
/* a freeze under 500 ms and an ordinary world stall (under 500 ms, nothing rejected) are routine; 500 ms and more, a
 * major stall (3 s) and a stall with a measured cause stay incidents */
const ROUTINE_STALL_MS = 500;
const INCIDENT_FIELDS_V1 = Object.freeze(['kind', 'cls', 'src', 'text', 'at', 'why', 'ctx', 'ev', 'evOther', 'n']);
const INCIDENT_FIELDS_V2 = Object.freeze(['kind', 'cls', 'src', 'text', 'at', 'why', 'ctx', 'ev', 'evOther', 'errType', 'stackTotal', 'cause', 'ops', 'state', 'decision', 'n']);
const INCIDENT_FIELDS = Object.freeze(['kind', 'cls', 'src', 'text', 'at', 'why', 'ctx', 'ev', 'evOther', 'errType', 'stackTotal', 'cause', 'stackSample', 'freezeSummary', 'ops', 'state', 'decision', 'n']);
const MAX_FRAMES = 10;
const MAX_FRAMES_V1 = 5;
const STACK_KINDS = Object.freeze(['caught-exception', 'uncaught-exception', 'detection-site', 'unavailable']);
const STACK_UNAVAILABLE_REASONS = Object.freeze(['no-error-stack', 'browser-no-stack', 'not-sampled', 'long-task-api']);
const FREEZE_CONFS = Object.freeze(['high', 'medium', 'low', 'none']);
const ERR_TYPES = Object.freeze(['Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'URIError', 'EvalError', 'DOMException', 'Unknown']);
const SAFE_ERROR_TEMPLATES: readonly RegExp[] = Object.freeze([
  /^$/,
  /^(?:error|rejected|Script error\.?|Out of memory|QuotaExceededError|WebGL context lost|Load failed|Failed to fetch|NetworkError when attempting to fetch resource)$/,
  /^(?:[A-Za-z]+Error:\s*)?Cannot (?:read|set|delete|destructure) propert(?:y|ies)(?: of (?:undefined|null|[a-z]+)(?: \((?:reading|setting) `[A-Za-z_$][\w$]{0,40}`\))?)?$/,
  /^(?:[A-Za-z]+Error:\s*)?(?:Maximum call stack size exceeded|Invalid array length|Assignment to constant variable|Unexpected end of JSON input|Unexpected token \?|ResizeObserver loop(?: completed with undelivered notifications| limit exceeded)?)$/,
  /^(?:[A-Za-z]+Error:\s*)?\? is not (?:a function|a constructor|iterable|defined|an object|null|undefined)$/,
  /^(?:[A-Za-z]+Error:\s*)?Failed to (?:execute|construct) \?(?: on \?)?$/,
  /^token refresh failed$/
]);
/** #264 DCE-R10: restrict accepted first-party exception messages to reviewed templates; unapproved strings fail closed. */
export function safeErrorText(norm: string): string {
  return SAFE_ERROR_TEMPLATES.some(re => re.test(norm)) ? norm : '[redacted]';
}
/* #264 DCE-R14: required evidence fields per code so partial snapshots (e.g. { obj:'tile' }) never claim 'complete'. */
const REQUIRED_EVIDENCE: Readonly<Record<string, readonly string[]>> = Object.freeze({
  'fullmap.reconnect-gave-up': ['obj', 'close', 'clean', 'phase', 'tries', 'next'],
  'multibox.reconnect-gave-up': ['obj', 'close', 'clean', 'phase', 'tries', 'next'],
  'world.reconnect-gave-up': ['close', 'phase', 'tries', 'next'],
  'world.refused': ['close', 'phase', 'tries'],
  'world.closed-abnormal': ['close', 'phase', 'tries'],
  'relay.primary-refused': ['role', 'close', 'ready', 'tries', 'next'],
  'relay.agile-unready': ['role', 'close', 'ready', 'tries', 'next'],
  'loader.boot-failed': ['kind', 'stage', 'req'],
  'loader.boot-degraded': ['kind', 'stage', 'req'],
  'loader.feature-failed': ['kind', 'stage', 'req'],
  'render.fallback': ['from', 'to', 'cause'],
  'render.context-lost': ['from', 'to', 'cause'],
  'caught.render': ['from', 'to', 'cause'],
  'perf.long-task': ['kind', 'ms', 'vis', 'ren'],
  'world.stall': ['kind', 'ms', 'vis', 'ren'],
  'world.packet-rejected': ['cause', 'op', 'server']
});
const STATE_DTO_SCHEMA: Readonly<Record<string, readonly string[]>> = Object.freeze({
  subject: ['main', 'world', 'relay', 'unit', 'spectator', 'fullmap', 'settings', 'loader', 'render'],
  scope: ['main-summary', 'affected-owner'],
  mode: ['agario', 'expandingland', 'deltio', 'senpa', 'garix', 'sigmally', 'room', 'replay', 'none', 'other'],
  life: ['playing', 'spectating', 'menu', 'offline'],
  sockState: ['connecting', 'open', 'closing', 'closed', 'none'],
  worldAgeB: ['none', '0-99', '100-249', '250-999', '1000-2999', '3000-9999', '10000+', 'unknown'],
  cellsB: ['0', '1-9', '10-99', '100-499', '500-1999', '2000+', 'unknown'],
  ownCellsB: ['0', '1-9', '10-99', '100-499', '500-1999', '2000+', 'unknown'],
  ren: ['webgl2', 'webgpu', 'canvas', 'other'],
  vis: ['visible', 'hidden'],
  fullMap: ['active', 'inactive'],
  mbUnitsB: ['0', '1-9', '10-99', '100-499', '500-1999', '2000+', 'unknown'],
  cfgAutoResp: ['on', 'off', 'na'],
  cfgMbAutoResp: ['on', 'off', 'na'],
  cfgRender: ['auto', 'webgl', 'webgpu', 'canvas', 'na'],
  cfgWebgl2: ['on', 'off', 'na'],
  cfgPhysics: ['classic', 'jelly', 'liquid', 'na'],
  cfgHighDpi: ['on', 'off', 'na'],
  cfgChat: ['off', 'on', 'na']
});
const SAFE_SETTING_KEYS = Object.freeze(['errorReports', 'autoResp', 'mbAutoRespawn', 'showMiniMap', 'showMiniMapTrail', 'disableChat', 'highDPI', 'webgl2Acceleration', 'cellPhysicsMode', 'renderBackend', 'legendRanking', 'voiceCamera']);
const DECISION_OWNERS = Object.freeze(['setting-writer', 'lib-guard', 'world', 'multibox', 'fullmap', 'ws-lifecycle', 'ws-actions', 'ws-spawn', 'app-respawn', 'render-pixi', 'voice-core', 'replaystudio', 'feature-loaders', 'action-policy']);
const DECISION_GATES = Object.freeze(['lmSettingWrite', 'state-table', 'canSplit', 'canFeed', 'canRespawn', 'spawnReady', 'pixiFail', 'mediaAcquire', 'featureLoad', 'clipSave', 'connTransition', 'spectateReady']);
const DECISION_RESULTS = Object.freeze(['blocked', 'deferred', 'ignored-expected', 'not-ready', 'failed', 'completed', 'refused']);
const DECISION_REASONS = Object.freeze(['invalid-legacy-choice', 'invalid-value', 'unknown-key', 'override-active', 'illegal-step', 'stale-generation', 'socket-not-open', 'not-playing', 'no-owned-cells', 'missing-key', 'send-failed', 'permission-denied', 'quota-exceeded', 'timeout', 'unsupported', 'busy', 'replay-quiet', 'setting-disabled', 'library', 'init', 'sigmally-incomplete', 'unknown']);
const DECISION_OVERRIDES = Object.freeze(['autoplay', 'replayCinematic', 'themeworkshop', 'dyinglight', 'mbPreset', 'none']);
const DECISION_ENUM_VALS = Object.freeze(['classic', 'jelly', 'liquid', 'webgl', 'webgpu', 'canvas', 'auto', 'exact', 'short', 'on', 'off', 'default', '0', '1', '2', '3']);
const DECISION_AGE_BUCKETS = Object.freeze(['0-99', '100-249', '250-999', '1000-2999', '3000-9999', '10000+']);
const OP_OWNERS = Object.freeze(['setting-writer', 'lib-guard', 'world', 'multibox', 'fullmap', 'mb-unit', 'fullmap-tile', 'ws-lifecycle', 'ws-actions', 'ws-spawn', 'app-respawn', 'standby-server', 'unit-socket', 'render-pixi', 'feature-loaders', 'voice-core', 'replaystudio', 'action-policy', 'boot-screen', 'storage']);
const OP_STAGES = Object.freeze(['connect', 'connecting', 'open', 'opened', 'close', 'retry', 'give-up', 'failover', 'ready', 'init', 'fallback', 'context-lost', 'split', 'feed', 'spectate', 'spawn', 'respawn', 'flush', 'load', 'save', 'stop', 'handshake-sends-failed', 'key-generation-failed', 'pre-241', 'pre-world', 'active', 'not-created', 'never-opened', 'hello', 'world', 'primary', 'agile', 'primary-ready', 'primary-unready', 'agile-ready', 'agile-unready', 'lmsettingwrite', 'state-table', 'cansplit', 'canfeed', 'canrespawn', 'spawnready', 'pixifail', 'mediaacquire', 'featureload', 'clipsave', 'conntransition', 'spectateready']);
const OP_OUTCOMES = Object.freeze(['ok', 'started', 'completed', 'refused', 'blocked', 'failed', 'timeout', 'cancelled', 'deferred', 'ignored-expected', 'not-ready', 'stale', 'lost', 'closed', 'connecting', 'reconnect-wait', 'gave-up', 'outdated']);
/* #264 DCE-R22: per-owner stage/gate allowlists and per-setting permitted value matrix */
const DECISION_OWNER_GATES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  'setting-writer': ['lmSettingWrite'],
  'lib-guard': ['state-table'],
  'world': ['state-table', 'connTransition'],
  'multibox': ['state-table', 'connTransition'],
  'fullmap': ['state-table', 'connTransition'],
  'ws-lifecycle': ['connTransition'],
  'ws-actions': ['canSplit', 'canFeed', 'spectateReady'],
  'ws-spawn': ['spawnReady', 'canRespawn'],
  'app-respawn': ['canRespawn', 'spawnReady'],
  'render-pixi': ['pixiFail'],
  'voice-core': ['mediaAcquire'],
  'replaystudio': ['clipSave'],
  'feature-loaders': ['featureLoad'],
  'action-policy': ['canSplit', 'canFeed', 'canRespawn', 'spectateReady']
});
const OP_OWNER_STAGES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  'setting-writer': ['lmsettingwrite', 'save', 'load', 'flush'],
  'lib-guard': ['state-table', 'connect', 'connecting', 'open', 'opened', 'close', 'retry', 'give-up', 'failover', 'ready'],
  'world': ['state-table', 'conntransition', 'connect', 'connecting', 'open', 'opened', 'close', 'retry', 'give-up', 'failover', 'ready'],
  'multibox': ['state-table', 'conntransition', 'connect', 'connecting', 'open', 'opened', 'close', 'retry', 'give-up', 'failover', 'ready'],
  'fullmap': ['state-table', 'conntransition', 'connect', 'connecting', 'open', 'opened', 'close', 'retry', 'give-up', 'failover', 'ready'],
  'mb-unit': ['not-created', 'never-opened', 'opened', 'hello', 'world', 'connect', 'connecting', 'open', 'close', 'retry', 'give-up', 'failover'],
  'fullmap-tile': ['not-created', 'never-opened', 'opened', 'hello', 'world', 'connect', 'connecting', 'open', 'close', 'retry', 'give-up', 'failover'],
  'unit-socket': ['not-created', 'never-opened', 'opened', 'hello', 'world', 'connect', 'connecting', 'open', 'close', 'retry', 'give-up', 'failover'],
  'ws-lifecycle': ['connecting', 'handshake-sends-failed', 'key-generation-failed', 'pre-241', 'pre-world', 'active', 'connect', 'open', 'opened', 'close', 'retry', 'give-up', 'conntransition'],
  'standby-server': ['primary', 'agile', 'primary-ready', 'primary-unready', 'agile-ready', 'agile-unready', 'connect', 'open', 'close', 'retry', 'failover'],
  'ws-actions': ['cansplit', 'canfeed', 'spectateready', 'split', 'feed', 'spectate'],
  'action-policy': ['cansplit', 'canfeed', 'canrespawn', 'spectateready', 'split', 'feed', 'spectate'],
  'ws-spawn': ['spawnready', 'canrespawn', 'spawn', 'respawn', 'init', 'ready'],
  'app-respawn': ['canrespawn', 'spawnready', 'spawn', 'respawn', 'init', 'ready'],
  'render-pixi': ['pixifail', 'init', 'fallback', 'context-lost', 'ready'],
  'feature-loaders': ['featureload', 'load', 'ready'],
  'boot-screen': ['init', 'load', 'ready', 'stop'],
  'voice-core': ['mediaacquire', 'init', 'open', 'close', 'stop'],
  'replaystudio': ['clipsave', 'save', 'flush', 'load', 'stop'],
  'storage': ['flush', 'load', 'save']
});
const SETTING_ALLOWED_VALUES: Readonly<Record<string, ReadonlyArray<boolean | string>>> = Object.freeze({
  errorReports: [true, false, 'on', 'off'],
  autoResp: [true, false, 'on', 'off'],
  mbAutoRespawn: [true, false, 'on', 'off'],
  showMiniMap: [true, false, 'on', 'off'],
  showMiniMapTrail: [true, false, 'on', 'off'],
  disableChat: [true, false, 'on', 'off'],
  highDPI: [true, false, 'on', 'off'],
  webgl2Acceleration: [true, false, 'on', 'off'],
  legendRanking: [true, false, 'on', 'off', 'default', '0', '1', '2', '3'],
  voiceCamera: [true, false, 'on', 'off'],
  cellPhysicsMode: ['classic', 'jelly', 'liquid'],
  renderBackend: ['auto', 'webgl', 'webgpu', 'canvas']
});
const OP_TOKEN_RE = /^[a-zA-Z0-9_.-]{1,28}:[a-z0-9_-]{1,24}:[a-z0-9_-]{1,20}$/;
function cleanOpToken(tok: unknown): string | null {
  if (typeof tok !== 'string' || !OP_TOKEN_RE.test(tok)) return null;
  const parts = tok.split(':');
  if (parts.length !== 3) return null;
  const owner = parts[0] || '', stage = parts[1] || '', outcome = parts[2] || '';
  const allowedStages = Object.prototype.hasOwnProperty.call(OP_OWNER_STAGES, owner) ? OP_OWNER_STAGES[owner] : undefined;
  if (OP_OWNERS.indexOf(owner) < 0 || OP_STAGES.indexOf(stage) < 0 || OP_OUTCOMES.indexOf(outcome) < 0 || !allowedStages || allowedStages.indexOf(stage) < 0) return null;
  return tok;
}
export type StateDto = Record<string, string>;
export type DecisionDto = Record<string, string | boolean>;
function cleanStateDto(raw: unknown): StateDto | null {
  if (!isRecord(raw)) return null;
  const keys = Object.keys(raw);
  if (!keys.length || keys.some(k => !Object.prototype.hasOwnProperty.call(STATE_DTO_SCHEMA, k))) return null;
  const out: StateDto = {};
  for (const k of Object.keys(STATE_DTO_SCHEMA)) {
    if (!Object.prototype.hasOwnProperty.call(raw, k)) continue;
    const v = raw[k], allowed = STATE_DTO_SCHEMA[k] || [];
    if (typeof v !== 'string' || allowed.indexOf(v) < 0) return null;
    out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}
function cleanDecisionDto(raw: unknown): DecisionDto | null {
  if (!isRecord(raw)) return null;
  const allowed = ['owner', 'gate', 'result', 'reason', 'settingKey', 'saved', 'effective', 'override', 'ageB'];
  if (!onlyFields(raw, allowed)) return null;
  const owner = raw['owner'], gate = raw['gate'], result = raw['result'], reason = raw['reason'];
  if (typeof owner !== 'string' || typeof gate !== 'string' || typeof result !== 'string' || typeof reason !== 'string') return null;
  const allowedGates = Object.prototype.hasOwnProperty.call(DECISION_OWNER_GATES, owner) ? DECISION_OWNER_GATES[owner] : undefined;
  if (DECISION_OWNERS.indexOf(owner) < 0 || DECISION_GATES.indexOf(gate) < 0 || !allowedGates || allowedGates.indexOf(gate) < 0 ||
    DECISION_RESULTS.indexOf(result) < 0 || DECISION_REASONS.indexOf(reason) < 0) return null;
  const out: DecisionDto = { owner, gate, result, reason };
  let perSetting: ReadonlyArray<boolean | string> | undefined;
  if (raw['settingKey'] !== undefined) {
    if (typeof raw['settingKey'] !== 'string' || SAFE_SETTING_KEYS.indexOf(raw['settingKey']) < 0) return null;
    out['settingKey'] = raw['settingKey'];
    perSetting = SETTING_ALLOWED_VALUES[raw['settingKey']];
  } else if (raw['saved'] !== undefined || raw['effective'] !== undefined) {
    return null;
  }
  for (const bKey of ['saved', 'effective'] as const) {
    if (raw[bKey] !== undefined) {
      const bv = raw[bKey];
      if (typeof bv !== 'boolean' && (typeof bv !== 'string' || DECISION_ENUM_VALS.indexOf(bv) < 0)) return null;
      if (perSetting && perSetting.indexOf(bv) < 0) return null;
      out[bKey] = bv;
    }
  }
  if (raw['override'] !== undefined) {
    if (typeof raw['override'] !== 'string' || DECISION_OVERRIDES.indexOf(raw['override']) < 0) return null;
    out['override'] = raw['override'];
  }
  if (raw['ageB'] !== undefined) {
    if (typeof raw['ageB'] !== 'string' || DECISION_AGE_BUCKETS.indexOf(raw['ageB']) < 0) return null;
    out['ageB'] = raw['ageB'];
  }
  return out;
}
/* #264 DCE-13 / DCE-14: the evidence a typed code may carry, registered per code: each field is a list of fixed words,
 * an integer range { min, max }, or a bounded token trail { seq, max }; anything else refuses the batch.
 * The client's LM_DIAG_EVIDENCE equals it (bugintel.js compares them). */
type EvidenceRule = readonly string[] | { readonly min: number; readonly max: number } | { readonly seq: readonly string[]; readonly max: number };
const EV_COUNT = Object.freeze({ min: 0, max: 99 });
const EV_SECONDS = Object.freeze({ min: 0, max: 86400 });
const EV_MS = Object.freeze({ min: 0, max: 300000 });
const EV_CLOSE = Object.freeze(['normal', 'away', 'abnormal', 'policy', 'too-big', 'server-error', 'restart', 'try-later', 'app', 'other', 'none', 'unknown']);
const EV_SERVER = Object.freeze(['agario', 'expandingland', 'deltio', 'senpa', 'garix', 'sigmally', 'room', 'other']);
const EV_NET = Object.freeze(['online', 'offline']);
const EV_VIS = Object.freeze(['visible', 'hidden']);
const EV_REN = Object.freeze(['webgl2', 'webgpu', 'canvas', 'other']);
const EV_ROLE = Object.freeze(['main', 'unit', 'spectator', 'fullmap', 'follow', 'other']);
const EV_GAMEMODE = Object.freeze(['ffa', 'party', 'teams', 'exp', 'battleroyale', 'custom', 'private', 'other']);
const EV_HOSTCLASS = Object.freeze(['first-party', 'jsdelivr', 'github', 'cloudflare', 'google', 'facebook', 'discord', 'imgur', 'skin-host', 'external', 'inline', 'extension', 'unknown']);
const EV_ERRNAME = Object.freeze(['ReferenceError', 'TypeError', 'RangeError', 'SyntaxError', 'URIError', 'EvalError', 'DOMException', 'NotAllowedError', 'NotFoundError', 'NotReadableError', 'OverconstrainedError', 'SecurityError', 'AbortError', 'QuotaExceededError', 'TimeoutError', 'NetworkError', 'LmFeatureLoadTimeout', 'Error', 'other']);
const EV_ERRREASON = Object.freeze(['popup-blocked', 'popup-closed', 'iframe-init', 'cookies-disabled', 'network', 'timeout', 'token-expired', 'token-missing', 'realm-11', 'realm-12', 'server-refused', 'server-5xx', 'server-4xx', 'quota', 'permission-denied', 'no-device', 'device-busy', 'overconstrained', 'corrupt-json', 'read-blocked', 'csp-blocked', 'security', 'other', 'unknown']);
const EV_PROVIDER = Object.freeze(['google', 'facebook', 'discord', 'agario-realm', 'guest', 'deltio', 'indexeddb', 'localstorage', 'webrtc', 'other', 'na']);
const EV_ASSETCLASS = Object.freeze(['core-bundle', 'feature-module', 'vendor', 'plugin', 'banned-list', 'skin-asset', 'external', 'unknown']);
const EV_FAILKIND = Object.freeze(['network', 'timeout', 'exec', 'missing-url', 'missing-symbol', 'csp', 'unknown']);
const EV_SLOWPHASE = Object.freeze(['scripts', 'execution', 'init', 'menu', 'auth', 'optional', 'none', 'unknown']);
const EV_FEATURE = Object.freeze(['bannedUid', 'extendedUi', 'hudHelpers', 'gamepad', 'gamepadUI', 'hudEditorUI', 'legendLegacy', 'liveGame', 'skinResolver', 'mobile', 'legacyGamepad', 'discordSip', 'dyingLight', 'bleedMod', 'rotatingMod', 'lmShopScript', 'skinsAndDeals', 'boot', 'other']);
const EV_ENDPOINT = Object.freeze(['agar-ws', 'el-room', 'custom-ws', 'relay', 'unknown']);
const RECONNECT_EVIDENCE: Readonly<Record<string, EvidenceRule>> = Object.freeze({
  obj: ['tile', 'spectator', 'follow', 'player'],
  close: EV_CLOSE,
  clean: ['yes', 'no', 'unknown'],
  phase: ['not-created', 'never-opened', 'opened', 'hello', 'world'],
  tries: EV_COUNT, max: EV_COUNT, nRefused: EV_COUNT, nNoOpen: EV_COUNT, nOpen: EV_COUNT, nWorld: EV_COUNT,
  worldAgeS: EV_SECONDS, episodeS: EV_SECONDS,
  net: EV_NET, vis: EV_VIS, next: ['slow-retry', 'stop'], main: ['ok', 'down'],
  tiles: EV_COUNT, tilesOpen: EV_COUNT,
  trail: { seq: ['not-created', 'never-opened', 'opened', 'hello', 'world'], max: 16 },
  closeCode: { min: 0, max: 9999 },
  server: EV_SERVER,
  gameMode: EV_GAMEMODE,
  endpointKind: EV_ENDPOINT,
  hadErr: ['yes', 'no'],
  errorMs: EV_MS,
  hs: { seq: ['tx254', 'tx255', 'rx241', 'key-ok', 'key-fail', 'world'], max: 6 },
  pver: { min: 0, max: 999 },
  clientVer: { min: 0, max: 999999999 },
  lastRxOp: { min: 0, max: 255 },
  lastTxOp: { min: 0, max: 255 },
  stop: ['socket-budget', 'find-budget', 'realm-budget', 'master-stopped', 'private-budget', 'outdated', 'no-reconnect', 'unknown']
});
const WORLD_EVIDENCE: Readonly<Record<string, EvidenceRule>> = Object.freeze({
  phase: ['connecting', 'handshake-sends-failed', 'key-generation-failed', 'pre-241', 'pre-world', 'active'],
  close: EV_CLOSE,
  closeCode: { min: 0, max: 9999 },
  clean: ['yes', 'no', 'unknown'],
  origin: ['local-watchdog', 'local-overflow', 'local-throw', 'remote-or-net', 'unknown'],
  server: EV_SERVER,
  gameMode: EV_GAMEMODE,
  endpointKind: EV_ENDPOINT,
  tokenState: ['present', 'none', 'na'],
  authOk: ['yes', 'no', 'na'],
  reconnWhy: ['initial', 'same-server', 'new-server', 'realm', 'party', 'version', 'network', 'region', 'play', 'private', 'other'],
  world: ['yes', 'no'],
  tries: EV_COUNT, max: EV_COUNT,
  openS: EV_SECONDS, worldAgeS: EV_SECONDS,
  openMs: EV_MS, errorMs: EV_MS, visAgeMs: EV_MS,
  lastRxOp: { min: 0, max: 255 }, lastSubOp: { min: 0, max: 255 }, lastTxOp: { min: 0, max: 255 },
  dcReason: { min: 0, max: 999 },
  net: EV_NET, vis: EV_VIS, ren: EV_REN,
  next: ['retry', 'stop', 'outdated', 'none'],
  stop: ['socket-budget', 'find-budget', 'realm-budget', 'master-stopped', 'private-budget', 'outdated', 'no-reconnect', 'unknown'],
  discTries: EV_COUNT, discMax: EV_COUNT,
  pver: { min: 0, max: 999 },
  clientVer: { min: 0, max: 999999999 },
  hadErr: ['yes', 'no'],
  hs: { seq: ['tx254', 'tx255', 'rx241', 'key-ok', 'key-fail', 'world'], max: 6 },
  trail: { seq: ['idle', 'connecting', 'replay', 'handshaking', 'open', 'closing', 'reconnect-wait', 'gave-up', 'outdated', 'practice'], max: 16 },
  attemptHist: { seq: ['sock-open', 'sock-err', 'sock-close', 'retry-sched', 'find-req', 'find-ok', 'find-fail', 'realm-recover', 'give-up'], max: 16 }
});
const RELAY_EVIDENCE: Readonly<Record<string, EvidenceRule>> = Object.freeze({
  role: ['primary', 'agile'],
  close: EV_CLOSE,
  closeCode: { min: 0, max: 9999 },
  clean: ['yes', 'no', 'unknown'],
  origin: ['local', 'policy', 'abnormal', 'remote', 'unknown'],
  by: ['stall', 'echo', 'id', 'send', 'retired', 'close', 'other', 'none'],
  ready: ['yes', 'no'],
  server: EV_SERVER,
  hadErr: ['yes', 'no'],
  errorMs: EV_MS,
  tries: EV_COUNT,
  openS: EV_SECONDS,
  retryS: { min: 0, max: 3600 },
  net: EV_NET, vis: EV_VIS,
  next: ['agile-failover', 'retry-backoff', 'retry-5min', 'stop']
});
const LOADER_EVIDENCE: Readonly<Record<string, EvidenceRule>> = Object.freeze({
  kind: ['boot', 'feature'],
  stage: ['loading', 'ready', 'stalled', 'failed', 'download', 'timeout'],
  req: ['required', 'optional', 'feature'],
  obj: EV_FEATURE,
  hostClass: EV_HOSTCLASS,
  failKind: EV_FAILKIND,
  slowPhase: EV_SLOWPHASE,
  assetClass: EV_ASSETCLASS,
  tries: EV_COUNT,
  ok: { min: 0, max: 500 }, fail: { min: 0, max: 500 }, pend: { min: 0, max: 500 }, rec: { min: 0, max: 500 },
  elapsedS: { min: 0, max: 3600 },
  net: EV_NET
});
const RENDER_EVIDENCE: Readonly<Record<string, EvidenceRule>> = Object.freeze({
  from: ['webgl', 'webgpu', 'canvas', 'canvas2d', 'pixi', 'unknown'],
  to: ['webgl', 'webgpu', 'canvas', 'canvas2d', 'none', 'unknown'],
  cause: ['library', 'timeout', 'unsupported', 'init', 'context-lost', 'frame-error', 'unknown'],
  errName: EV_ERRNAME,
  stage: ['prepare', 'scene', 'after-frame', 'present', 'init', 'library', 'context', 'other'],
  cells: EV_COUNT,
  state: ['playing', 'menu', 'idle', 'offline', 'unknown'],
  rebuilt: ['yes', 'no', 'unknown'],
  step: { min: 0, max: 10 },
  vis: EV_VIS,
  frameErr: { min: 0, max: 999 }
});
const PERF_EVIDENCE: Readonly<Record<string, EvidenceRule>> = Object.freeze({
  kind: ['long-task', 'stall', 'major-stall'],
  stallKind: ['packet-gap', 'packet-rejected', 'main-thread-freeze', 'render-slow', 'mixed', 'unknown'],
  ms: EV_MS,
  server: EV_SERVER,
  gameMode: EV_GAMEMODE,
  role: EV_ROLE,
  state: ['playing', 'menu', 'idle', 'offline', 'unknown'],
  vis: EV_VIS,
  ren: EV_REN,
  pps: { min: 0, max: 500 },
  bufKB: { min: 0, max: 65536 },
  fz: ['on', 'off'],
  fzStalls: EV_COUNT,
  fzMaxMs: EV_MS,
  ltAttr: ['self', 'same-origin', 'cross-origin', 'multiple', 'unknown', 'na'],
  ltContainer: ['window', 'iframe', 'embed', 'object', 'unknown', 'na'],
  ltSource: EV_HOSTCLASS,
  loafHost: EV_HOSTCLASS,
  loafType: ['classic-script', 'module-script', 'event-listener', 'user-callback', 'resolve-promise', 'reject-promise', 'layout-only', 'other', 'na'],
  loafStyleMs: EV_MS,
  rxOp: { min: 0, max: 255 },
  ownCells: EV_COUNT,
  mbUnits: EV_COUNT,
  suppressor: ['yes', 'no', 'na'],
  packetHandledAgeMs: EV_MS,
  validPacketAgeMs: EV_MS,
  callbackAgeMs: EV_MS,
  packetRejectedDelta: { min: 0, max: 500 },
  packetIgnoredDelta: { min: 0, max: 500 },
  packetAbortedDelta: { min: 0, max: 500 },
  worldRejectedDelta: { min: 0, max: 500 },
  rafGapMaxMs: EV_MS,
  rafFrames: { min: 0, max: 500 },
  exposureS: EV_SECONDS,
  prevStallMs: EV_MS,
  visAgeMs: EV_MS
});
const PACKET_EVIDENCE: Readonly<Record<string, EvidenceRule>> = Object.freeze({
  cause: ['handler', 'truncated', 'other'],
  op: { min: 0, max: 255 },
  opPrev: { min: 0, max: 255 },
  opPrev2: { min: 0, max: 255 },
  bytes: { min: 0, max: 1000000 },
  compressed: ['yes', 'no', 'unknown'],
  pver: { min: 0, max: 999 },
  clientVer: { min: 0, max: 999999999 },
  errName: EV_ERRNAME,
  role: EV_ROLE,
  server: EV_SERVER,
  state: ['playing', 'menu', 'idle', 'offline', 'unknown']
});
const OP_EVIDENCE: Readonly<Record<string, EvidenceRule>> = Object.freeze({
  stage: ['load', 'migrate', 'write', 'flush', 'readback', 'open', 'save', 'stop', 'getUserMedia', 'connect', 'handshake', 'login', 'purchase', 'step', 'other'],
  outcome: ['refused', 'quota', 'corrupt', 'denied', 'empty', 'error', 'captcha', 'server-refused', 'google', 'forbidden', 'unknown'],
  obj: ['main', 'unit', 'tile', 'spectator', 'storage', 'audio', 'video', 'library', 'clip', 'account', 'shop', 'deltio', 'settings', 'socket', 'ledger'],
  code: { min: 0, max: 9999 },
  httpStatus: { min: 0, max: 999 },
  provider: EV_PROVIDER,
  errName: EV_ERRNAME,
  errReason: EV_ERRREASON,
  mediaKind: ['audio', 'video', 'both', 'na'],
  server: EV_SERVER,
  role: EV_ROLE,
  state: ['playing', 'menu', 'idle', 'offline', 'unknown'],
  vis: EV_VIS,
  applied: ['yes', 'no', 'na']
});
export const EVIDENCE: Readonly<Record<string, Readonly<Record<string, EvidenceRule>>>> = Object.freeze({
  'fullmap.reconnect-gave-up': RECONNECT_EVIDENCE,
  'multibox.reconnect-gave-up': RECONNECT_EVIDENCE,
  'world.reconnect-gave-up': WORLD_EVIDENCE,
  'world.refused': WORLD_EVIDENCE,
  'world.closed-abnormal': WORLD_EVIDENCE,
  'relay.primary-refused': RELAY_EVIDENCE,
  'relay.agile-unready': RELAY_EVIDENCE,
  'loader.boot-failed': LOADER_EVIDENCE,
  'loader.boot-degraded': LOADER_EVIDENCE,
  'loader.feature-failed': LOADER_EVIDENCE,
  'render.fallback': RENDER_EVIDENCE,
  'render.context-lost': RENDER_EVIDENCE,
  'caught.render': RENDER_EVIDENCE,
  'perf.long-task': PERF_EVIDENCE,
  'world.stall': PERF_EVIDENCE,
  'world.packet-rejected': PACKET_EVIDENCE,
  'deltio.refused': OP_EVIDENCE,
  'deltio.captcha': OP_EVIDENCE,
  'login.failed': OP_EVIDENCE,
  'shop.purchase-failed': OP_EVIDENCE,
  'caught.connect': OP_EVIDENCE,
  'caught.settings': OP_EVIDENCE,
  'settings.save-failed': OP_EVIDENCE,
  'storage.flush-failed': OP_EVIDENCE,
  'storage.merge-conflict': OP_EVIDENCE,
  'challenges.ledger-failed': OP_EVIDENCE,
  'challenges.ledger-corrupt': OP_EVIDENCE,
  'replay.library-failed': OP_EVIDENCE,
  'replay.storage-full': OP_EVIDENCE,
  'replay.clip-empty': OP_EVIDENCE,
  'replay.clip-failed': OP_EVIDENCE,
  'voice.media-denied': OP_EVIDENCE,
  'voice.media-failed': OP_EVIDENCE,
  'world.illegal-step': OP_EVIDENCE,
  'multibox.illegal-step': OP_EVIDENCE,
  'fullmap.illegal-step': OP_EVIDENCE
});
/* the fields that make two episodes different samples (matches client LM_DIAG_EVIDENCE_SHAPE) */
const EVIDENCE_SHAPE = Object.freeze(['obj', 'close', 'closeCode', 'clean', 'phase', 'next', 'stop', 'reconnWhy', 'dcReason', 'authOk', 'net', 'vis', 'main', 'role', 'origin', 'server', 'gameMode', 'endpointKind', 'from', 'to', 'cause', 'stage', 'outcome', 'kind', 'stallKind', 'req', 'state', 'ren', 'applied', 'ready', 'hostClass', 'failKind', 'slowPhase', 'assetClass', 'provider', 'errName', 'errReason', 'ltAttr', 'ltSource', 'loafHost', 'loafType', 'mediaKind', 'compressed']);
/* #264 DCE-14: registered call site for EVERY DIAG_CODES entry (trusted server table, never client-supplied strings) */
export const PRODUCERS: Readonly<Record<string, string>> = Object.freeze({
  'render.context-lost': 'LMexpress/engine/core/render/render-pixi-init.ts DrawRender#_lmPixiMarkLost (PixiJS / raw GL context loss)',
  'render.fallback': 'LMexpress/engine/core/render/render-pixi-init.ts DrawRender#_lmPixiFail (backend failed to initialize and handed off)',
  'loader.feature-failed': 'LMexpress/engine/core/loader/feature-loaders.ts L.load (script download error or 20 s timeout while online)',
  'settings.save-failed': 'LMexpress/engine/core/app/app-settings-storage.ts application#saveSettings (storage refusal or read-blocked state)',
  'storage.flush-failed': 'LMexpress/modules/utils/_namespace.ts LmStore#failed (unified document flush write or readback verification failed)',
  'storage.merge-conflict': 'LMexpress/modules/utils/_namespace.ts LmStore#flush (cross-tab section merge threw or failed rule/size validation)',
  'challenges.ledger-failed': 'LMexpress/challenges/core/live.ts challenge live ledger init/write catch (storage write/read error)',
  'challenges.ledger-corrupt': 'LMexpress/challenges/core/live.ts challenge live ledger init catch (corrupt saved ledger)',
  'replay.library-failed': 'LMexpress/modules/replaystudio.ts libError (IndexedDB open/transaction failure)',
  'replay.storage-full': 'LMexpress/modules/replaystudio.ts libError (QuotaExceededError writing replay library)',
  'voice.media-denied': 'LMexpress/modules/voice/voice-core.ts acquire (getUserMedia NotAllowedError permission refusal)',
  'voice.media-failed': 'LMexpress/modules/voice/voice-core.ts acquire (getUserMedia failure or missing live track)',
  'world.reconnect-gave-up': 'LMexpress/engine/core/world/ws-lifecycle.ts LM#_lmConnTo (main connection transition to gave-up after retries exhausted)',
  'multibox.reconnect-gave-up': 'LMexpress/engine/spect/unit-socket.ts Spect#onclose (multibox player retry budget exhausted; evidence: _lmRcNote / _lmRcEvidence)',
  'fullmap.reconnect-gave-up': 'LMexpress/engine/spect/unit-socket.ts Spect#onclose (Full Map / spectator / follow retry budget; evidence: _lmRcNote / _lmRcEvidence)',
  'relay.primary-refused': 'LMexpress/standby-server.ts socket.onclose (5 consecutive primary closes before ID ready; noteRelayClose)',
  'relay.agile-unready': 'LMexpress/standby-server.ts socket.onclose (Agile socket closed before ready; noteRelayClose)',
  'perf.long-task': 'LMexpress/engine/core/rooms/private-rooms.ts lmDiagLongTasks (PerformanceObserver longtask >= 100 ms or >= 3x 50-99 ms in 10 s while visible)',
  'world.refused': 'LMexpress/engine/core/world/ws-lifecycle.ts LM#onClose (outdated opcode 128 or main socket closed before first world update)',
  'world.closed-abnormal': 'LMexpress/engine/core/world/ws-lifecycle.ts LM#onClose (active main socket closed with non-1000 code)',
  'world.packet-rejected': 'LMexpress/engine/core/world/ws-packet-guard.ts LM#_lmRejectPkt / _lmBadPacket; private-world-updates.ts _lmWuIncomplete (handler or whole-world layout rejection; decoded opcode where applicable)',
  'world.stall': 'LMexpress/engine/core/render/render-2d-overlays.ts drawRender loop (no valid world update >200 ms / >3 s while connected and visible)',
  'deltio.refused': 'LMexpress/engine/core/protocols/deltio.ts closed (close 1007 or invalid-protocol/version-mismatch from delt.io)',
  'deltio.captcha': 'LMexpress/engine/core/protocols/deltio.ts captcha handler (server requested unsupported captcha)',
  'login.failed': 'LMexpress/engine/master/master-client.ts _lmRefusedLogout / LMexpress/engine/master/master-oauth.ts Google auth error',
  'shop.purchase-failed': 'LMexpress/engine/core/world/proto-skins.ts buy handler (server non-balance refusal on skin/potion purchase)',
  'caught.render': 'LMexpress/engine/core/render/render-2d-overlays.ts frame boundary catch (renderFrame exception skipped and state reset)',
  'caught.connect': 'LMexpress/engine/core/world/ws-client.ts LM#_lmConnBind (new WebSocket threw synchronously)',
  'caught.settings': 'LMexpress/engine/core/app/app-settings-storage.ts application#loadSettings (broken ogarioSettings JSON or migration catch)',
  'replay.clip-empty': 'LMexpress/modules/replaystudio/replaystudio-ui.ts MediaRecorder#onstop (video clip ended with zero non-empty chunks)',
  'replay.clip-failed': 'LMexpress/modules/replaystudio/replaystudio-ui.ts stopVideoClip / recorder terminal event (stop failure, recorder error or finalization timeout)',
  'loader.boot-failed': 'LMexpress/engine/core/rooms/private-rooms.ts lmDiagBootNote (from boot-screen.ts window._lmBootStatus failed/stalled)',
  'loader.boot-degraded': 'LMexpress/engine/core/rooms/private-rooms.ts lmDiagBootNote (from boot-screen.ts window._lmBootStatus fallback/optional-failed/slow)',
  'world.illegal-step': 'LMexpress/engine/core/boot/lib-guard.ts lmStateTable / LMexpress/engine/core/world/ws-lifecycle.ts _lmConnTo',
  'multibox.illegal-step': 'LMexpress/engine/core/boot/lib-guard.ts lmStateTable / LMexpress/engine/core/app/mb-players.ts unitTable',
  'fullmap.illegal-step': 'LMexpress/engine/core/boot/lib-guard.ts lmStateTable / LMexpress/engine/spect/spect.ts _lmTileTable'
});
export type EvidenceValue = string | number | string[];
export type Evidence = Record<string, EvidenceValue>;
/** The evidence of an incident as its schema allows it (in the schema's order), or null when it does not fit. */
export function cleanEvidence(src: string, raw: unknown): Evidence | null {
  const schema = EVIDENCE[src];
  if (!schema || !isRecord(raw)) return null;
  const keys = Object.keys(raw);
  if (!keys.length || keys.some(k => !Object.prototype.hasOwnProperty.call(schema, k))) return null;
  const out: Evidence = {};
  for (const k of Object.keys(schema)) {
    if (!Object.prototype.hasOwnProperty.call(raw, k)) continue;
    const rule = schema[k], v = raw[k];
    if (Array.isArray(rule)) { if (typeof v !== 'string' || rule.indexOf(v) < 0) return null; out[k] = v; }
    else if (rule && typeof (rule as { min?: unknown }).min === 'number') {
      const r = rule as { min: number; max: number };
      if (typeof v !== 'number' || !Number.isInteger(v) || v < r.min || v > r.max) return null;
      out[k] = v;
    } else if (rule && Array.isArray((rule as { seq?: unknown }).seq)) {
      const sr = rule as { seq: readonly string[]; max: number };
      if (!Array.isArray(v) || v.length < 1 || v.length > sr.max) return null;
      const clean: string[] = [];
      for (const item of v) { if (typeof item !== 'string' || sr.seq.indexOf(item) < 0) return null; clean.push(item); }
      out[k] = clean;
    } else return null;
  }
  return out;
}
const evidenceShape = (ev: Evidence): string => EVIDENCE_SHAPE.filter(k => ev[k] !== undefined).map(k => k + '=' + String(ev[k])).join(',');
export interface EvidencePeak { ev: Evidence; build: string; revision?: string; ctx?: string; at: number }
/** #264 DCE-13: the distinct evidence samples of an incident (at most EVIDENCE_MAX shapes, each with its own count,
 *  latest coherent values/provenance, and bounded duration statistics + peak provenance; overflow shapes count in `other`) */
export interface EvidenceSample {
  ev: Evidence; n: number; build: string; first: number; last: number;
  ctx?: string; revision?: string;
  msMin?: number; msMax?: number; msBuckets?: Record<string, number>; peak?: EvidencePeak;
}
/** A bounded, evidence-derived investigation lead, not an asserted upstream root cause.
 * Computed after server validation and shared by the Monitor and manual GitHub report. */
export interface ActionableLead {
  status: 'observed-local' | 'captured-exception' | 'measured-operation' | 'observed-boundary' | 'insufficient';
  finding: string;
  next: string;
}
function worldSampleLead(samples: readonly EvidenceSample[]): ActionableLead {
  const byOriginPhase = new Map<string, { origin: string; phase: string; n: number; last: number; sample: EvidenceSample }>();
  let total = 0, watchdogN = 0, overflowN = 0, remoteN = 0, throwN = 0;
  for (const s of samples) {
    const origin = String(s.ev['origin'] || 'unknown');
    const phase = String(s.ev['phase'] || 'unknown');
    const count = Math.max(1, Number(s.n) || 1);
    total += count;
    if (origin === 'local-watchdog') watchdogN += count;
    else if (origin === 'local-overflow') overflowN += count;
    else if (origin === 'remote-or-net') remoteN += count;
    else if (origin === 'local-throw') throwN += count;
    const key = origin + '\u0000' + phase;
    const cur = byOriginPhase.get(key);
    if (cur) { cur.n += count; if (s.last >= cur.last) { cur.last = s.last; cur.sample = s; } }
    else byOriginPhase.set(key, { origin, phase, n: count, last: s.last, sample: s });
  }
  const ranked = Array.from(byOriginPhase.values()).sort((a, b) => b.n - a.n || b.last - a.last);
  const dom = ranked[0] || { origin: 'unknown', phase: 'unknown', n: total, last: 0, sample: samples[samples.length - 1] };
  const dev = dom.sample ? dom.sample.ev : {};
  const details: string[] = [];
  if (dev['closeCode'] !== undefined) details.push('closeCode=' + String(dev['closeCode']));
  if (dev['reconnWhy']) details.push('reconnWhy=' + String(dev['reconnWhy']));
  if (dev['dcReason'] !== undefined) details.push('dcReason=' + String(dev['dcReason']));
  if (dev['authOk'] && dev['authOk'] !== 'na') details.push('authOk=' + String(dev['authOk']));
  if (dev['lastTxOp'] !== undefined) details.push('lastTxOp=' + String(dev['lastTxOp']));
  if (dev['lastRxOp'] !== undefined) details.push('lastRxOp=' + String(dev['lastRxOp']) + (dev['lastSubOp'] !== undefined ? '/' + String(dev['lastSubOp']) : ''));
  if (dev['clientVer'] !== undefined) details.push('clientVer=' + String(dev['clientVer']));
  const detailSuffix = details.length ? ' [' + details.join(', ') + ']' : '';
  const multiPattern = ranked.length > 1;
  const breakdown = ranked.slice(0, 4).map(r => r.origin + '/' + r.phase + ' (' + r.n + 'x)').join(', ');
  if (dom.origin === 'local-watchdog' || dom.origin === 'local-overflow') {
    const minorRemote = remoteN > 0 ? ' Separate remote-or-net closures (' + remoteN + 'x) also occurred; code 1006 cannot identify server versus network.' : '';
    const patternNote = multiPattern ? ' Dominant pattern: ' + dom.origin + '/' + dom.phase + ' (' + dom.n + ' of ' + total + '); breakdown: ' + breakdown + '.' : '';
    return {
      status: 'observed-local',
      finding: (dom.origin === 'local-watchdog'
        ? 'The client watchdog initiated this socket close. Its trigger is observed; why world updates stopped is still unknown.'
        : 'The client detected a protocol queue overflow and initiated this socket close. The upstream source of the backlog is not established.') + detailSuffix + patternNote + minorRemote,
      next: dom.origin === 'local-watchdog'
        ? 'Compare last valid world-update age, connection phase, visibility, and measured packet/main-thread stalls before the watchdog fired.'
        : 'Inspect the protocol queue bound, packet processing age, and last valid world update in a focused offline overload fixture.'
    };
  }
  const minorityParts: string[] = [];
  if (watchdogN > 0) minorityParts.push('local-watchdog (' + watchdogN + 'x)');
  if (overflowN > 0) minorityParts.push('local-overflow (' + overflowN + 'x)');
  if (throwN > 0) minorityParts.push('local-throw (' + throwN + 'x)');
  const minorityNote = minorityParts.length
    ? ' Separate client-triggered closures also present: ' + minorityParts.join(', ') + ' — inspect those samples separately.'
    : '';
  const patternPrefix = multiPattern
    ? 'Dominant pattern: origin=' + dom.origin + ', phase=' + dom.phase + ' (' + dom.n + ' of ' + total + '; patterns: ' + breakdown + '). '
    : '';
  return {
    status: 'observed-boundary',
    finding: patternPrefix + 'The browser observed a game WebSocket closure (origin=' + dom.origin + '). No confirmed client watchdog/overflow trigger is present in the dominant pattern. Code 1006 cannot identify server versus network.' + detailSuffix + minorityNote,
    next: 'Correlate the close class, handshake flags (hs), protocol/client versions, reconnWhy/dcReason, open duration, last valid world-update age, stop reason, and retry outcome with any independently available server-side logs.'
  };
}
export function actionableLead(src: string, evidenceState: string, samples: readonly EvidenceSample[],
  stackSample?: CleanStackSample | null, freezeSummary?: CleanFreezeSummary | null): ActionableLead {
  if (stackSample?.exceptionFrames?.length) return {
    status: 'captured-exception',
    finding: 'A first-party throwing stack was captured. This identifies the failing code location, not necessarily its upstream cause.',
    next: 'Use the captured stack and exact matching build artifact to reproduce the exception in the owning offline regression test.'
  };
  const last = samples.reduce<EvidenceSample | null>((best, sample) => !best || sample.last > best.last ? sample : best, null);
  /* A1: anonymous Long Tasks occupancy is measured browser timing, not a named culprit.
   * Do not present a tiny named scope as the principal explanation for a largely anonymous stall. */
  const anonymousTaskMs = freezeSummary?.contributors['browser.longtask'] || 0;
  if (anonymousTaskMs > 0) {
    const named = freezeSummary?.topScopes?.reduce((max, scope) => Math.max(max, scope.exclusiveMs), 0) || 0;
    if (anonymousTaskMs >= named) {
      const topLoaf = freezeSummary?.loafScripts?.[0];
      if (topLoaf) {
        const fnPart = topLoaf.fn ? '#' + topLoaf.fn : '';
        const layPart = topLoaf.styleMs && topLoaf.styleMs > 0 ? ', layout=' + Math.round(topLoaf.styleMs) + ' ms' : '';
        const dominates = topLoaf.ms >= Math.max(50, anonymousTaskMs * 0.25);
        if (dominates) {
          const isRenderPhase = topLoaf.invokerType === 'layout-only' && topLoaf.src === 'browser-render';
          const invPart = topLoaf.invoker ? ' ' + topLoaf.invoker : '';
          return {
            status: topLoaf.hostClass === 'first-party' ? 'measured-operation' : 'observed-boundary',
            finding: 'Browser Long Animation Frame timing measured ' + Math.round(topLoaf.ms) + ' ms at ' + topLoaf.src + fnPart + ' (invoker=' + topLoaf.invokerType + invPart + layPart + '; browser.longtask=' + Math.round(anonymousTaskMs) + ' ms).',
            next: isRenderPhase
              ? 'Browser style/layout/paint/compositing work blocked the frame outside JavaScript execution; check DOM layout invalidations or GPU surface flush waits.'
              : topLoaf.hostClass === 'first-party'
                ? 'Inspect ' + topLoaf.src + fnPart + ' for synchronous DOM/layout thrash or unbounded work outside renderFrame.'
                : 'External or extension script (' + topLoaf.hostClass + ') blocked the main thread during the frame.'
          };
        }
        return {
          status: 'observed-boundary',
          finding: 'Browser Long Tasks timing accounts for ' + Math.round(anonymousTaskMs) + ' ms of anonymous occupancy (largest LoAF script was ' + Math.round(topLoaf.ms) + ' ms at ' + topLoaf.src + fnPart + '); the remaining wait occurred outside attributed scripts (GPU compositing, GC, or browser IPC).',
          next: 'Check LoAF render/paint phase duration, GPU stalls, and overlapping named profiler scopes in an offline reproduction.'
        };
      }
      const ltAttr = last ? String(last.ev['ltAttr'] || 'na') : 'na';
      const ltSrc = last ? String(last.ev['ltSource'] || 'na') : 'na';
      const ltCtr = last ? String(last.ev['ltContainer'] || 'na') : 'na';
      const attrNote = ltAttr !== 'na' && ltAttr !== 'unknown'
        ? ' Browser attribution: ' + ltAttr + (ltCtr !== 'na' ? '/' + ltCtr : '') + (ltSrc !== 'na' ? ' (' + ltSrc + ').' : '.')
        : '';
      return {
        status: 'observed-boundary',
        finding: 'Browser Long Tasks timing accounts for ' + Math.round(anonymousTaskMs) + ' ms of anonymous occupancy. It identifies no responsible JavaScript function; named scopes remain measured contributors only.' + attrNote,
        next: ltSrc !== 'na' && ltSrc !== 'first-party'
          ? 'Check third-party/extension container attribution (' + ltSrc + ') alongside overlapping named profiler scopes.'
          : 'Compare the overlapping named scopes and anonymous interval in the offline profiler fixture; obtain independent CPU attribution if available.'
      };
    }
  }
  if (freezeSummary) {
    const stallMs = freezeSummary.stallMs || 0;
    const measuredMs = freezeSummary.measuredMs || 0;
    const unattributedMs = freezeSummary.unattributedMs ?? Math.max(0, stallMs - measuredMs);
    const conf = freezeSummary.confidence;
    const measured = (freezeSummary.topScopes || []).slice().sort((a, b) => b.exclusiveMs - a.exclusiveMs)[0];
    const dominantScope = !!(measured && measured.exclusiveMs > 0 &&
      ((measured.exclusiveMs >= Math.max(50, stallMs * 0.15) && (measured.exclusiveMs >= 100 || conf === 'high' || conf === 'medium' || measuredMs >= unattributedMs)) ||
       ((conf === 'high' || conf === 'medium') && measuredMs >= unattributedMs)));
    if (dominantScope && measured) return {
      status: 'measured-operation',
      finding: 'A slow operation was measured at ' + measured.stage + ' (' + Math.round(measured.exclusiveMs) + ' ms exclusive overlap within ' + Math.round(stallMs) + ' ms; ' + Math.round(measuredMs) + ' ms measured / ' + Math.round(unattributedMs) + ' ms unattributed). The operation is a measured contributor, not proof of the upstream cause.',
      next: 'Reproduce the slow ' + measured.stage + ' boundary with the existing offline profiler/renderer fixture and compare competing stages.'
    };
    const stallKind = last ? String(last.ev['stallKind'] || '') : '';
    const metric = (key: string): number | undefined => {
      const v = last?.ev[key];
      return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined;
    };
    const cbAge = metric('callbackAgeMs'), valAge = metric('validPacketAgeMs');
    const rafGap = metric('rafGapMaxMs'), rafFrames = metric('rafFrames');
    const rejectionDeltas = ['packetRejectedDelta', 'worldRejectedDelta', 'packetAbortedDelta'].map(metric);
    const knownRejection = rejectionDeltas.some(n => n !== undefined && n > 0);
    const zeroRejections = rejectionDeltas.every(n => n === 0);
    const regularFrames = rafGap !== undefined && rafGap < 150 && rafFrames !== undefined && rafFrames >= 2;
    const ageText = (n: number | undefined): string => n === undefined ? 'unknown' : Math.round(n) + ' ms';
    let detail = '';
    if (stallKind === 'packet-gap' || stallKind === 'packet-rejected') {
      // The latest episode fields are representative, not necessarily the
      // same occurrence as the retained freeze snapshot above.
      detail = ' Latest episode: reported classification=' + stallKind +
        '; callbackAgeMs=' + ageText(cbAge) + ', validPacketAgeMs=' + ageText(valAge) +
        ', max RAF gap=' + ageText(rafGap) + ', RAF frames=' + (rafFrames ?? 'unknown') + '.';
      if (knownRejection) {
        detail += ' At least one rejection/abort counter increased; inspect rejected world updates before attributing the gap to the server.';
      } else if (stallKind === 'packet-rejected') {
        detail += ' Check rejection/abort counters; the classification alone does not establish a rejected packet.';
      } else if (!regularFrames || cbAge === undefined) {
        detail += ' Callback or frame evidence is missing or insufficient to distinguish a packet gap from a client stall.';
      } else if (cbAge < 150) {
        detail += zeroRejections
          ? ' Regular RAF timing and recent socket callbacks with zero rejections in the recorded counters are consistent with a server/protocol world-update gap; the upstream cause is unverified.'
          : ' Regular RAF timing and recent socket callbacks were recorded, but rejection/abort counters are incomplete. A world-update gap is possible; rejected packets cannot be ruled out.';
      } else {
        detail += ' Regular RAF timing with an old last socket callback is consistent with an upstream/transport packet gap; the upstream cause is unverified.';
        if (!zeroRejections) detail += ' Rejection/abort counters are incomplete.';
      }
    } else {
      detail = ' Named scopes' + (measured ? ' such as ' + measured.stage + ' (' + Math.round(measured.exclusiveMs) + ' ms)' : '') +
        ' are measured contributors only, not a demonstrated culprit.';
    }
    const timing = 'Retained timing snapshot: ' + Math.round(measuredMs) + ' ms measured / ' +
      Math.round(unattributedMs) + ' ms unattributed of ' + Math.round(stallMs) + ' ms; confidence=' + conf + '.';
    return {
      status: 'observed-boundary',
      finding: timing + (unattributedMs > measuredMs
        ? ' The unexplained elapsed interval exceeds measured work.'
        : ' The available timings do not establish which operation caused the stall.') + detail,
      next: 'Separate server/transport packet gaps (callbackAgeMs, rafGapMaxMs, rafFrames) from packet rejections and main-thread freezes before optimizing rendering scopes.'
    };
  }
  if (!last || !evidenceState || evidenceState === 'symptom-only') return {
    status: 'insufficient',
    finding: 'Only the symptom is known; no validated per-episode cause evidence was retained.',
    next: 'Obtain a report from a current v3 client and verify its evidence, pre-cleanup state, operation episode, and build revision survive API ingestion. Historical evidence cannot be reconstructed.'
  };
  if (/^world\.(closed-abnormal|refused|reconnect-gave-up)$/.test(src)) {
    return worldSampleLead(samples);
  }
  if (src === 'world.stall') {
    const sk = String(last.ev['stallKind'] || 'unknown');
    return {
      status: 'observed-boundary',
      finding: 'World update stall observed (latest representative ' + String(last.ev['ms'] || '?') + ' ms, stallKind=' + sk + ', server=' + String(last.ev['server'] || 'unknown') + '). Elapsed gap alone does not prove a client CPU freeze.',
      next: 'Compare callbackAgeMs, validPacketAgeMs, packetRejectedDelta/worldRejectedDelta, rafGapMaxMs/rafFrames, and freezeSummary to separate packet gaps from frame freezes.'
    };
  }
  if (src === 'render.fallback' || src === 'render.context-lost') return {
    status: 'observed-boundary',
    finding: 'The renderer reported a transition with cause=' + String(last.ev['cause'] || 'unknown') + '. This identifies the failing stage, not the underlying GPU/driver cause.',
    next: 'Replay the reported renderer transition and fallback reason in the focused PixiJS offline fixture, preserving the original backend.'
  };
  if (src === 'perf.long-task') {
    const ltAttr = String(last.ev['ltAttr'] || 'na'), ltSrc = String(last.ev['ltSource'] || 'na'), ltCtr = String(last.ev['ltContainer'] || 'na');
    const attrNote = ltAttr !== 'na' && ltAttr !== 'unknown' ? ' Browser attribution: ' + ltAttr + (ltCtr !== 'na' ? '/' + ltCtr : '') + (ltSrc !== 'na' ? ' (' + ltSrc + ').' : '.') : '';
    return {
      status: 'observed-boundary',
      finding: 'The browser reported a main-thread long task (' + String(last.ev['ms'] || '?') + ' ms while state=' + String(last.ev['state'] || 'unknown') + ', role=' + String(last.ev['role'] || 'main') + ').' + attrNote,
      next: ltSrc !== 'na' && ltSrc !== 'first-party'
        ? 'Check third-party/extension container attribution (' + ltSrc + ') alongside named profiler scopes.'
        : 'Compare overlapping freezeSummary scopes (if present) or determine whether work ran between frames (GC, script compilation, menu/DOM layout, or GPU shader warmup).'
    };
  }
  if (/^(multibox|fullmap)\.reconnect-gave-up$/.test(src)) {
    const closeInfo = (last.ev['closeCode'] !== undefined ? 'code=' + String(last.ev['closeCode']) + ', ' : '') + 'phase=' + String(last.ev['phase'] || 'unknown') + ', main=' + String(last.ev['main'] || 'unknown');
    return {
      status: 'observed-boundary',
      finding: 'Secondary socket exhausted its reconnect budget (' + String(last.ev['obj'] || 'unit') + ', ' + closeInfo + ', tries=' + String(last.ev['tries'] ?? '?') + '/' + String(last.ev['max'] ?? '?') + ').',
      next: 'Compare main connection health (main=' + String(last.ev['main'] || '?') + '), handshake flags (hs), closeCode, and multibox/Full Map retry policy.'
    };
  }
  if (/^relay\.(primary-refused|agile-unready)$/.test(src)) {
    const closeInfo = (last.ev['closeCode'] !== undefined ? 'code=' + String(last.ev['closeCode']) : 'close=' + String(last.ev['close'] || 'unknown'));
    return {
      status: 'observed-boundary',
      finding: 'Team relay socket (' + String(last.ev['role'] || 'primary') + ') closed before becoming ready (' + closeInfo + ', by=' + String(last.ev['by'] || 'none') + ', tries=' + String(last.ev['tries'] ?? '?') + ', next=' + String(last.ev['next'] || 'unknown') + ').',
      next: 'Inspect relay process logs and TLS/proxy close events around closeCode and open duration (' + String(last.ev['openS'] ?? '?') + ' s).'
    };
  }
  if (/^loader\.(feature-failed|boot-degraded|boot-failed)$/.test(src)) {
    const lp: string[] = ['stage=' + String(last.ev['stage'] || 'unknown')];
    for (const lk of ['obj', 'failKind', 'assetClass', 'hostClass', 'slowPhase'] as const) {
      const lv = last.ev[lk];
      if (lv && lv !== 'unknown' && lv !== 'none') lp.push(lk + '=' + String(lv));
    }
    if (last.ev['elapsedS'] !== undefined) lp.push('elapsed=' + String(last.ev['elapsedS']) + ' s');
    if (last.ev['ok'] !== undefined) lp.push('ok=' + String(last.ev['ok']));
    if (last.ev['fail'] !== undefined) lp.push('fail=' + String(last.ev['fail']));
    return {
      status: 'observed-boundary',
      finding: 'Asset loader boundary ' + src + ': ' + lp.join(', ') + '.',
      next: 'Verify asset availability/caching and timeout handling for the failing hostClass/assetClass during boot or feature load.'
    };
  }
  if (src === 'world.packet-rejected') {
    return {
      status: 'observed-boundary',
      finding: 'Protocol guard rejected incoming packet: cause=' + String(last.ev['cause'] || 'unknown') + ', op=' + String(last.ev['op'] ?? '?') + (last.ev['opPrev'] !== undefined ? ' (prev=' + String(last.ev['opPrev']) + ')' : '') + ', bytes=' + String(last.ev['bytes'] ?? '?') + ', server=' + String(last.ev['server'] || 'unknown') + (last.ev['compressed'] ? ', compressed=' + String(last.ev['compressed']) : '') + '.',
      next: 'Reproduce the opcode/byte layout against server family ' + String(last.ev['server'] || 'unknown') + ' (pver=' + String(last.ev['pver'] ?? '?') + ', clientVer=' + String(last.ev['clientVer'] ?? '?') + ').'
    };
  }
  if (src === 'login.failed') return {
    status: 'observed-boundary',
    finding: 'Account authentication failed at stage=' + String(last.ev['stage'] || 'unknown') + ', outcome=' + String(last.ev['outcome'] || 'unknown') + ', provider=' + String(last.ev['provider'] || 'unknown') + (last.ev['errReason'] ? ', reason=' + String(last.ev['errReason']) : '') + (last.ev['httpStatus'] ? ', httpStatus=' + String(last.ev['httpStatus']) : '') + '.',
    next: 'Inspect the captured detection-site caller chain against provider (' + String(last.ev['provider'] || 'unknown') + ') and server auth response.'
  };
  if (/^voice\.media-(denied|failed)$/.test(src)) return {
    status: 'observed-boundary',
    finding: 'Media capture failed at ' + String(last.ev['stage'] || 'getUserMedia') + ' (mediaKind=' + String(last.ev['mediaKind'] || last.ev['obj'] || 'audio') + ', errName=' + String(last.ev['errName'] || 'unknown') + ', errReason=' + String(last.ev['errReason'] || 'unknown') + ').',
    next: 'Separate expected user permission denial (NotAllowedError) from hardware/device-in-use/constraint errors.'
  };
  if (src === 'deltio.captcha') return {
    status: 'observed-boundary',
    finding: 'The delt.io server requested an unsupported interactive captcha challenge (type=' + String(last.ev['code'] ?? '?') + ', stage=' + String(last.ev['stage'] || 'handshake') + ', state=' + String(last.ev['state'] || 'menu') + '). Spawning stays intentionally locked.',
    next: 'Expected anti-bot server gate (type ' + String(last.ev['code'] ?? '?') + '); verify protocol type code rather than bypassing.'
  };
  if (src === 'deltio.refused') return {
    status: 'observed-boundary',
    finding: 'The delt.io server rejected the protocol handshake (outcome=' + String(last.ev['outcome'] || 'unknown') + (last.ev['code'] !== undefined ? ', code=' + String(last.ev['code']) : '') + ', stage=' + String(last.ev['stage'] || 'handshake') + ').',
    next: 'Check delt.io server version/handshake expectations against Delt.io client changes.'
  };
  if (src === 'shop.purchase-failed') return {
    status: 'observed-boundary',
    finding: 'Soft purchase refused by server (result code=' + String(last.ev['code'] ?? '?') + ', stage=' + String(last.ev['stage'] || 'purchase') + ', outcome=' + String(last.ev['outcome'] || 'server-refused') + ').',
    next: 'Inspect official shop protobuf result codes and pending purchase state for code=' + String(last.ev['code'] ?? '?') + '.'
  };
  if (/^(settings\.save-failed|storage\.(flush-failed|merge-conflict))$/.test(src)) return {
    status: 'observed-boundary',
    finding: 'Storage persistence boundary failed (' + src + ': stage=' + String(last.ev['stage'] || 'unknown') + ', outcome=' + String(last.ev['outcome'] || 'unknown') + (last.ev['errName'] ? ', errName=' + String(last.ev['errName']) : '') + (last.ev['errReason'] ? ', reason=' + String(last.ev['errReason']) : '') + ').',
    next: 'Inspect IndexedDB/localStorage quota/locks and merge-conflict handling at ' + String(last.ev['stage'] || 'write') + '.'
  };
  if (/^(world|multibox|fullmap)\.illegal-step$/.test(src)) return {
    status: 'observed-boundary',
    finding: 'State machine transition rejected (' + src + ': obj=' + String(last.ev['obj'] || 'unknown') + ', applied=' + String(last.ev['applied'] || 'no') + ').',
    next: 'Inspect the caller transition pair (by context) against the state table in lib-guard/ws-lifecycle/mb-players/spect.'
  };
  if (/^replay\.clip-(failed|empty)$/.test(src)) return {
    status: 'observed-boundary',
    finding: 'Replay video recorder boundary (' + src + ': stage=' + String(last.ev['stage'] || 'stop') + ', outcome=' + String(last.ev['outcome'] || 'unknown') + (last.ev['errName'] ? ', errName=' + String(last.ev['errName']) : '') + ').',
    next: 'Verify MediaRecorder mimeType/timeslice chunks and canvas capture stream lifetime during clip finalization.'
  };
  if (/^(challenges\.ledger-(failed|corrupt)|replay\.(library-failed|storage-full))$/.test(src)) return {
    status: 'observed-boundary',
    finding: 'Persistent ' + String(last.ev['obj'] || 'storage') + ' boundary failed (' + src + ': stage=' + String(last.ev['stage'] || 'open') + ', outcome=' + String(last.ev['outcome'] || 'error') + (last.ev['errName'] ? ', errName=' + String(last.ev['errName']) : '') + (last.ev['errReason'] ? ', reason=' + String(last.ev['errReason']) : '') + ').',
    next: 'Check IndexedDB/localStorage quota, private-browsing/blocked storage, or ledger JSON integrity for ' + String(last.ev['obj'] || 'store') + '.'
  };
  if (/^caught\./.test(src)) return {
    status: 'observed-boundary',
    finding: 'Boundary catch survived exception (' + src + ': errName=' + String(last.ev['errName'] || 'unknown') + ', stage=' + String(last.ev['stage'] || last.ev['cause'] || 'unknown') + ').',
    next: 'Check stackSample/detectorFrames and guard the uninitialized state before the boundary catch runs.'
  };
  return {
    status: 'observed-boundary',
    finding: 'Validated episode evidence is available for this failure boundary (' + src + '); the upstream cause is not yet demonstrated.',
    next: 'Reproduce the registered producer condition using the latest episode sample and matching source revision; compare a healthy case.'
  };
}
interface EvidenceStore { samples: EvidenceSample[]; other: number }
const EVIDENCE_MAX = 6;
function parseEvidence(json: string | undefined): EvidenceStore {
  try {
    const p: unknown = JSON.parse(json || '{}');
    if (!isRecord(p)) return { samples: [], other: 0 };
    const samples = Array.isArray(p['samples']) ? (p['samples'] as unknown[]).filter((x): x is EvidenceSample => isRecord(x) && isRecord(x['ev']) &&
      typeof x['n'] === 'number' && typeof x['build'] === 'string' && typeof x['first'] === 'number' && typeof x['last'] === 'number').slice(0, EVIDENCE_MAX) : [];
    return { samples, other: typeof p['other'] === 'number' ? p['other'] : 0 };
  } catch (e) { return { samples: [], other: 0 }; }
}
function msBucketOf(ms: number): string {
  return ms < 50 ? '0-49' : ms < 100 ? '50-99' : ms < 200 ? '100-199' : ms < 500 ? '200-499' : ms < 1000 ? '500-999' : ms < 3000 ? '1000-2999' : '3000+';
}
function mergeSampleStats(dst: EvidenceSample, src: Pick<EvidenceSample, 'msMin' | 'msMax' | 'msBuckets' | 'peak'>): void {
  if (typeof src.msMin === 'number') dst.msMin = dst.msMin === undefined ? src.msMin : Math.min(dst.msMin, src.msMin);
  if (typeof src.msMax === 'number') dst.msMax = dst.msMax === undefined ? src.msMax : Math.max(dst.msMax, src.msMax);
  if (src.msBuckets) {
    const out = dst.msBuckets ? { ...dst.msBuckets } : {};
    for (const bk of Object.keys(src.msBuckets)) out[bk] = (out[bk] || 0) + (src.msBuckets[bk] || 0);
    dst.msBuckets = out;
  }
  if (src.peak && typeof src.peak.ev?.['ms'] === 'number') {
    if (!dst.peak || Number(src.peak.ev['ms']) >= Number(dst.peak.ev?.['ms'] || 0)) {
      dst.peak = {
        ev: src.peak.ev, build: src.peak.build, at: src.peak.at,
        ...(src.peak.revision ? { revision: src.peak.revision } : {}),
        ...(src.peak.ctx ? { ctx: src.peak.ctx } : {})
      };
    }
  }
}
function cloneSample(s: EvidenceSample): EvidenceSample {
  const out: EvidenceSample = { ev: s.ev, n: s.n, build: s.build, first: s.first, last: s.last };
  if (s.ctx) out.ctx = s.ctx;
  if (s.revision) out.revision = s.revision;
  mergeSampleStats(out, s);
  return out;
}
/** The evidence store after a report of n occurrences with this evidence. */
export function addEvidence(json: string | undefined, ev: Evidence, build: string, n: number, t: number, ctx = '', revision = ''): string {
  const st = parseEvidence(json), shape = evidenceShape(ev);
  const msVal = typeof ev['ms'] === 'number' && Number.isFinite(ev['ms']) ? Math.round(ev['ms']) : null;
  const deltaStats: Pick<EvidenceSample, 'msMin' | 'msMax' | 'msBuckets' | 'peak'> = msVal !== null
    ? {
      msMin: msVal, msMax: msVal, msBuckets: { [msBucketOf(msVal)]: n },
      peak: { ev, build, at: t, ...(revision ? { revision } : {}), ...(ctx ? { ctx } : {}) }
    }
    : {};
  const same = st.samples.find(s => evidenceShape(s.ev) === shape);
  if (same) {
    same.n += n; same.ev = ev; same.build = build; same.last = t;
    if (ctx) same.ctx = ctx; else delete same.ctx;
    if (revision) same.revision = revision; else delete same.revision;
    mergeSampleStats(same, deltaStats);
  } else if (st.samples.length < EVIDENCE_MAX) {
    const entry: EvidenceSample = { ev, n, build, first: t, last: t };
    if (ctx) entry.ctx = ctx;
    if (revision) entry.revision = revision;
    mergeSampleStats(entry, deltaStats);
    st.samples.push(entry);
  } else st.other += n;
  return JSON.stringify(st);
}
/** #264 DCE-R07: client-reported 5th+ overflow evidence shapes go directly to st.other without polluting primary samples. */
export function addEvidenceOther(json: string | undefined, n: number): string {
  const st = parseEvidence(json);
  st.other += n;
  return JSON.stringify(st);
}
/** One sample as text: every field with its unit, "n/a" for a field the report did not carry. */
export function evidenceText(src: string, ev: Evidence, sample?: EvidenceSample): string {
  const schema = EVIDENCE[src] || {};
  const core = Object.keys(schema).map(k => {
    const v = ev[k];
    const label = k === 'bufKB' ? 'bufKB (TX bufferedAmount)' : k === 'callbackAgeMs' ? 'callbackAgeMs (local callback)' : k;
    if (v === undefined) return '';
    if (Array.isArray(v)) return label + '=' + v.join(' -> ');
    return label + '=' + String(v) + (/S$/.test(k) ? ' s' : k === 'ms' || /Ms$/.test(k) ? ' ms' : k === 'bufKB' ? ' KiB' : '');
  }).filter(Boolean).join(', ');
  if (!sample || sample.msMin === undefined || sample.msMax === undefined) return core;
  const bks = sample.msBuckets ? Object.keys(sample.msBuckets).map(k => k + ':' + sample.msBuckets![k]).join(', ') : '';
  const peakTxt = sample.peak && typeof sample.peak.ev['ms'] === 'number'
    ? '; peak=' + String(sample.peak.ev['ms']) + ' ms (build ' + sample.peak.build + (sample.peak.revision ? ' @ ' + sample.peak.revision.slice(0, 8) : '') + (sample.peak.ctx ? ', ' + sample.peak.ctx : '') + ')'
    : '';
  return core + ' [latest representative sample; observed range ' + sample.msMin + '..' + sample.msMax + ' ms' + (bks ? '; buckets: ' + bks : '') + peakTxt + ']';
}
/* #264 DCE-02: the context of a group's first occurrence (the client's lmDiagCtx): fixed keys, each value one word
 * or a small number; never a name, address or text of a player */
const CTX = /^(mode|state|vis|role|by|try|next|stage|took)=([A-Za-z][A-Za-z0-9_-]{0,40}|[0-9]{1,6})(,(mode|state|vis|role|by|try|next|stage|took)=([A-Za-z][A-Za-z0-9_-]{0,40}|[0-9]{1,6})){0,8}$/;
const CTX_MODES = Object.freeze(['agario', 'expandingland', 'deltio', 'senpa', 'garix', 'sigmally', 'room', 'replay', 'none', 'other', 'imsolo', 'agar2', 'raga', 'private']);
const CTX_STATES = Object.freeze(['playing', 'menu', 'offline', 'spectating']);
const CTX_VIS = Object.freeze(['visible', 'hidden']);
const CTX_TOOK = Object.freeze(['under-10s', 'over-10s', 'over-30s', 'over-60s']);
/* #264 DCE-02: the role in control (the client's lmDiagRole): one of these words only */
export const ROLES = Object.freeze(['main', 'unit', 'spectator', 'main-fullmap', 'unit-fullmap', 'spectator-fullmap']);
function ctxRoleOk(ctx: string): boolean {
  for (const part of ctx.split(',')) {
    const kv = part.split('='), k = kv[0] || '', v = kv[1] || '';
    if (k === 'role' && ROLES.indexOf(v) < 0) return false;
    if (k === 'mode' && CTX_MODES.indexOf(v) < 0) return false;
    if (k === 'state' && CTX_STATES.indexOf(v) < 0) return false;
    if (k === 'vis' && CTX_VIS.indexOf(v) < 0) return false;
    if (k === 'try' && !/^[0-9]{1,6}$/.test(v)) return false;
    if (k === 'took' && CTX_TOOK.indexOf(v) < 0 && !/^[0-9]{1,6}$/.test(v)) return false;
  }
  return true;
}
const ACTIONS = Object.freeze(['approve', 'link', 'unlink', 'ignore', 'unignore', 'resolve', 'reopen', 'merge', 'unmerge', 'reclassify', 'delete']);
/** The one repository the publisher writes to (fixed here, never the client's). */
export const ISSUE_REPOSITORY = 'jimboy3100/jimboy3100.github.io';
const COMPONENTS = Object.freeze(['render', 'multibox', 'world', 'settings', 'app', 'loader', 'rooms', 'modules', 'challenges', 'replay', 'voice', 'relay', 'perf', 'other']);
const SEVERITIES = Object.freeze(['low', 'normal', 'high']);
/* the statuses an incident without an issue may be published from (a resolved or ignored one is reopened first) */
const PUBLISHABLE_STATUSES = Object.freeze(['new', 'triage', 'regression', 'failed-fix']);
/* a fixed incident: a report of the fixed build or a newer one is for review */
const FIXED_STATUSES = Object.freeze(['resolved', 'reported', 'failed-fix']);

export interface DiagRequest {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: Record<string, string | string[] | undefined>;
  body: string;
  ip: string;
}
export interface DiagResponse { status: number; body: unknown }

/** The GitHub side, injected: the host gets a real one only after the owner approves the credential. */
export interface GithubClient {
  findIssueByMarker(marker: string): Promise<{ number: number; state: string } | null>;
  createIssue(title: string, body: string, labels: readonly string[]): Promise<{ number: number }>;
  upsertComment(issue: number, marker: string, body: string): Promise<void>;
  /** #264 DCE-02: the commit titled "Version <build>" (the release of that build), to pin source links; null when none */
  findVersionCommit?(build: string): Promise<string | null>;
  findRevisionCommit?(revision: string): Promise<string | null>;
  /** #264 DCE-02: a file of the repository at that commit (a core bundle's source map, the TypeScript registry); null
   *  when it is not there or too large */
  readFileAt?(sha: string, path: string): Promise<string | null>;
}

/* #264 DCE-02: source mapping against the release's own artifacts only. The core bundle files of play.html
 * (LMexpress/engine/bundle/core-NN.js, developers/tools/build-core-bundle.ts) each have a source map to the modules'
 * built .js files; the map of the release commit maps a frame of a bundle file to its module, line and column. The
 * classic TypeScript build (build-typescript.ts) emits no source map, so a TypeScript line is never given: the
 * module's .ts file comes from developers/typescript.sources.json of the same commit. Nothing is mapped against
 * another commit, and a map that does not name the frame's file as its output is not used. */
const BUNDLE_FILE = /^LMexpress\/engine\/bundle\/core-\d{2}\.js$/;
const B64_DIGITS: Record<string, number> = {};
'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'.split('').forEach((c, i) => { B64_DIGITS[c] = i; });
/** The [source index, source line, source column] (0-based) of a generated line and column (0-based) in the
 *  mappings of a source map v3, or null (no segment at or before that column, or a segment without a source). */
export function sourceMapAt(mappings: string, line0: number, col0: number): [number, number, number] | null {
  let gl = 0, gc = 0, si = 0, sl = 0, sc = 0, i = 0;
  let best: [number, number, number] | null = null;
  const n = mappings.length, vals: number[] = [];
  while (i < n && gl <= line0) {
    const ch = mappings.charAt(i);
    if (ch === ';') { gl++; gc = 0; i++; continue; }
    if (ch === ',') { i++; continue; }
    vals.length = 0;
    while (i < n && mappings.charAt(i) !== ',' && mappings.charAt(i) !== ';') {
      let value = 0, shift = 0, more = true;
      while (more) {
        const d = B64_DIGITS[mappings.charAt(i++)];
        if (d === undefined || shift > 30) return null;
        more = (d & 32) !== 0;
        value += (d & 31) * Math.pow(2, shift);
        shift += 5;
      }
      vals.push(value % 2 ? -Math.floor(value / 2) : value / 2);
    }
    gc += vals[0] || 0;
    if (vals.length >= 4) {
      si += vals[1] || 0; sl += vals[2] || 0; sc += vals[3] || 0;
      if (gl === line0 && gc <= col0) best = [si, sl, sc];
    } else if (gl === line0 && gc <= col0) best = null;
  }
  return best;
}
/** The module location (repository path, 1-based line and column) of a core bundle frame (1-based line and column, as
 *  the browser gives them) through that bundle's map text, or null when it cannot be verified. */
export function mapBundleFrame(mapText: string, file: string, line: number, column: number): { path: string; line: number; column: number } | null {
  if (!BUNDLE_FILE.test(file) || !(line >= 1) || !(column >= 1)) return null;
  let map: unknown;
  try { map = JSON.parse(mapText); } catch (e) { return null; }
  if (!isRecord(map) || map['version'] !== 3 || map['file'] !== file.split('/').pop() || typeof map['mappings'] !== 'string' ||
    !Array.isArray(map['sources']) || (map['sourceRoot'] !== undefined && map['sourceRoot'] !== '')) return null;
  const at = sourceMapAt(map['mappings'] as string, line - 1, column - 1);
  const rel = at ? (map['sources'] as unknown[])[at[0]] : undefined;
  if (!at || typeof rel !== 'string' || !/^\.\.\/core\/[A-Za-z0-9._/-]{1,90}\.js$/.test(rel)) return null;
  const p = 'LMexpress/engine/core/' + rel.slice('../core/'.length);
  return firstPartyPath(p) ? { path: p, line: at[1] + 1, column: at[2] + 1 } : null;
}
/** The registered TypeScript source of a built .js file in the text of developers/typescript.sources.json, or ''. */
export function tsSourceOf(registryText: string, jsPath: string): string {
  try {
    const reg: unknown = JSON.parse(registryText);
    const list = isRecord(reg) && Array.isArray(reg['sources']) ? reg['sources'] as unknown[] : [];
    for (const e of list) {
      if (isRecord(e) && e['output'] === jsPath && typeof e['source'] === 'string' && /^[A-Za-z0-9._/-]{1,120}\.ts$/.test(e['source'] as string) &&
        (e['source'] as string).split('/').every(s => s !== '' && s !== '.' && s !== '..')) return e['source'] as string;
    }
  } catch (e) { /* not the registry */ }
  return '';
}
export function tsMapOf(tsMapsText: string | null | undefined, jsPath: string, line: number, col: number): string {
  if (!tsMapsText || !jsPath || !(line >= 1)) return '';
  try {
    const parsed: unknown = JSON.parse(tsMapsText);
    const files = isRecord(parsed) && parsed['version'] === 1 && isRecord(parsed['files']) ? parsed['files'] as Record<string, unknown> : null;
    const entry = files && isRecord(files[jsPath]) ? files[jsPath] as Record<string, unknown> : null;
    if (!entry || typeof entry['ts'] !== 'string' || typeof entry['m'] !== 'string' || !/^[A-Za-z0-9._/-]{1,120}\.ts$/.test(entry['ts'])) return '';
    const hit = sourceMapAt(entry['m'], line - 1, Math.max(0, (col || 1) - 1));
    if (!hit) return entry['ts'];
    return entry['ts'] + ':' + (hit[1] + 1) + ':' + (hit[2] + 1);
  } catch (e) { return ''; }
}
/** One frame's places: the built file as reported, the module's built .js through the bundle's map (a bundle frame
 *  only; '' when it could not be verified), and the registered .ts file (with line:col when release TS map exists). */
export interface FramePlace { frame: string; module: string; ts: string; commit?: string; artifactVerified?: boolean }

export interface DiagnosticsOptions {
  adminKey: string;
  /** The SHA-256 (hex) of the Player Monitor's key: the Monitor's Bugs view signs in with x-monitor-key (#254
   *  BGI-07). Only the hash is given to this process, never the monitor's own environment file. */
  monitorKeySha256?: string;
  now?: () => number;
  log?: (line: string) => void;
  threshold?: { sessions24h?: number; newIssuesPerDay?: number };
  autoPublish?: boolean;
  /** The most batch ids kept for the duplicate test (default BATCH_ROWS_MAX). */
  batchRowsMax?: number;
  /** The most incidents kept (default MAX_INCIDENTS; the tests give a small store). */
  maxIncidents?: number;
}

export interface CleanStackSample {
  kind: string; exceptionFrames?: string[]; exceptionType?: string; exceptionTotal?: number;
  causeFrames?: string[][]; detectorFrames?: string[]; asyncOriginFrames?: string[]; unavailableReason?: string;
}
export interface CleanFreezeScope { stage: string; stageId: number; role: string; inclusiveMs: number; exclusiveMs: number; overlapMs: number; parentStage?: string; failed?: boolean; measurementFrame?: string }
export interface CleanFreezeLoafScript { src: string; hostClass: string; fn?: string; pos?: number; invokerType: string; invoker?: string; ms: number; styleMs?: number }
export interface CleanFreezeSummary { stallMs: number; measuredMs: number; unattributedMs: number; confidence: string; contributors: Record<string, number>; topScopes?: CleanFreezeScope[]; loafScripts?: CleanFreezeLoafScript[]; cpuProfiler?: string; slowStep?: { name: string; ms: number } }
export interface CleanIncident {
  kind: string; cls: string; src: string; fn: string; text: string; privateFlag?: boolean; at: string[]; ctx: string; n: number;
  ev?: Evidence; evOther?: boolean; errType?: string; stackTotal?: number; cause?: string[];
  stackSample?: CleanStackSample; freezeSummary?: CleanFreezeSummary;
  ops?: string[]; state?: StateDto; decision?: DecisionDto;
}
export type CleanSettingPrimitive = boolean | number | string;
export interface CleanSettingsSnapshot {
  effective: Record<string, CleanSettingPrimitive>; savedDiff?: Record<string, CleanSettingPrimitive>; nonDefault?: Record<string, CleanSettingPrimitive>;
  coverage?: { schemaKeys: number; included: number; excluded: number };
  overrides?: Record<string, { owner: string; forced: CleanSettingPrimitive; user?: CleanSettingPrimitive; lock?: boolean }>;
  omitted?: Record<string, string>;
}
export interface CleanDiagnosticConfig {
  version: 1;
  captureSource: Record<string, string>;
  settings: CleanSettingsSnapshot;
  theme?: Record<string, unknown>;
  hotkeys?: Record<string, unknown>;
  gamepad?: Record<string, string>;
  hud?: Record<string, unknown>;
  mobile?: Record<string, unknown>;
  extras?: Record<string, unknown>;
}
export interface CleanBatch {
  batchId: string; session: string; build: string; env: string; incidents: CleanIncident[]; dropped: number; schemaVersion: number;
  settings?: CleanSettingsSnapshot; configHash?: string; configuration?: CleanDiagnosticConfig; revision?: string;
  health?: Record<string, number>;
}
export interface CleanConfigAttachment { session: string; build: string; configHash: string; configuration: CleanDiagnosticConfig }

interface IncidentRow {
  id: string; kind: string; cls: string; src: string; fn: string; text: string; sample_at: string;
  norm_version: number; first_seen: number; last_seen: number; occurrences: number; reports: number;
  builds: string; envs: string; status: string; component: string; severity: string; private_review: number;
  issue_number: number | null; fixed_build: string; regression_build: string;
  suppress_until: number | null; suppress_reason: string; suppress_build: string; merged_into: string;
  summary_at: number | null; summary_digest: string; sample_build: string; sample_ctx: string; ctxs: string; variants?: string; evidence?: string; meta_json?: string;
}
/** #264 DCE-02: a representative variant of a first-party incident: another caller chain (its frames, the build and
 *  context of the report that brought it) */
export interface Variant { at: string[]; build: string; ctx: string }
const VARIANTS_MAX = 3;
/* a stack's shape without its lines and columns (they change with every build: not a new variant) */
const stackShape = (at: readonly string[]): string => at.map(f => f.replace(/:\d+(?::\d+)?/, '')).join('|');
function parseVariants(json: string | undefined): Variant[] {
  try {
    const v: unknown = JSON.parse(json || '[]');
    return Array.isArray(v) ? (v as unknown[]).filter((x): x is Variant => isRecord(x) && Array.isArray(x['at']) && typeof x['build'] === 'string' && typeof x['ctx'] === 'string').slice(0, VARIANTS_MAX) : [];
  } catch (e) { return []; }
}
/** The variants after a report with these frames: one more (at most VARIANTS_MAX) when its shape is new, else the same. */
export function addVariant(json: string | undefined, sampleAt: string, at: readonly string[], build: string, ctx: string): string | null {
  if (!at.length) return null;
  const list = parseVariants(json);
  let sample: string[] = [];
  try { const s: unknown = JSON.parse(sampleAt || '[]'); if (Array.isArray(s)) sample = s.filter((x): x is string => typeof x === 'string'); } catch (e) { sample = []; }
  const shape = stackShape(at);
  if (list.length >= VARIANTS_MAX || shape === stackShape(sample) || list.some(v => stackShape(v.at) === shape)) return null;
  list.push({ at: at.slice(0, 5), build, ctx });
  return JSON.stringify(list);
}
interface PublishRow { incident: string; state: string; issue_number: number | null; at: number; attempts: number }

/** The text of a message without anything volatile or private (the same rules as the client, applied again:
 *  the client is not trusted). */
export function normalizeText(raw: string): string {
  return raw.slice(0, 300)
    .replace(/[a-z][a-z0-9+.-]*:\/\/[^\s'"()<>]*/gi, '<url>')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '<email>')
    .replace(/\((reading|setting) '([A-Za-z_$][\w$]{0,40})'\)/g, '($1 `$2`)')
    .replace(/'[^']*'|"[^"]*"/g, '?')
    .replace(/[A-Za-z0-9_-]{24,}/g, '#')
    .replace(/\d+(\.\d+)*/g, '#')
    .replace(/[^\x20-\x7e]/g, '?')
    .replace(/@/g, '?')
    .replace(/\s+/g, ' ').trim().slice(0, 160);
}

/** A build number compared as numbers ("3.10" > "3.9"); 0 for no build. */
export function compareBuilds(a: string, b: string): number {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

/* a first-party script path: a known folder, safe characters, no empty or parent segment. Syntax only: the
 * path is not checked against a build manifest, so its provenance stays "as reported" (see issueBody) */
function firstPartyPath(p: string): boolean {
  return FIRST_PARTY_PREFIX.test(p) && p.split('/').every(s => s !== '' && s !== '.' && s !== '..');
}
function onlyFields(o: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(o).every(k => allowed.indexOf(k) >= 0);
}

const TIME_HUD_TEMPLATES = Object.freeze(['', '%H:%i:%s', '%Y-%m-%d %H:%i:%s', '%d.%m.%Y, %H:%i:%s', '%m/%d/%Y %h:%i:%s %A', '%d/%m/%Y %h:%i:%s %A']);
function cleanSettingsMap(raw: unknown, maxKeys: number): Record<string, CleanSettingPrimitive> | null {
  if (!isRecord(raw)) return null;
  const keys = Object.keys(raw);
  if (keys.length > maxKeys) return null;
  const out: Record<string, CleanSettingPrimitive> = {};
  for (const k of keys) {
    if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(k)) return null;
    const v = raw[k];
    if (k === 'timeHudTemplate') {
      if (typeof v !== 'string' || TIME_HUD_TEMPLATES.indexOf(v) < 0) return null;
      out[k] = v;
    } else if (typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e7) out[k] = v;
    else if (typeof v === 'string' && /^[A-Za-z0-9_.-]{1,24}$/.test(v)) out[k] = v;
    else return null;
  }
  return out;
}
function cleanOmitReasons(raw: unknown, maxKeys: number): Record<string, string> | null {
  if (!isRecord(raw) || Object.keys(raw).length > maxKeys) return null;
  const out: Record<string, string> = {};
  for (const k of Object.keys(raw)) {
    const v = raw[k];
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,47}$/.test(k) || typeof v !== 'string' || ['private-or-freeform', 'invalid', 'unavailable'].indexOf(v) < 0) return null;
    out[k] = v;
  }
  return out;
}
function cleanCoverage(raw: unknown): { schemaKeys: number; included: number; excluded: number } | null {
  if (!isRecord(raw) || !onlyFields(raw, ['schemaKeys', 'included', 'excluded'])) return null;
  const s = raw['schemaKeys'], i = raw['included'], e = raw['excluded'];
  if (typeof s !== 'number' || typeof i !== 'number' || typeof e !== 'number' ||
    !Number.isInteger(s) || !Number.isInteger(i) || !Number.isInteger(e) ||
    s < 0 || i < 0 || e < 0 || s > 600 || i > s || e > s) return null;
  return { schemaKeys: s, included: i, excluded: e };
}
function cleanSettingsSnapshot(raw: unknown, allowExtended = false): CleanSettingsSnapshot | null {
  const allowed = allowExtended ? ['effective', 'savedDiff', 'nonDefault', 'coverage', 'overrides', 'omitted'] : ['effective', 'savedDiff', 'nonDefault'];
  if (!isRecord(raw) || !onlyFields(raw, allowed)) return null;
  const effective = cleanSettingsMap(raw['effective'], 280);
  if (!effective) return null;
  const out: CleanSettingsSnapshot = { effective };
  if (raw['savedDiff'] !== undefined) {
    const sd = cleanSettingsMap(raw['savedDiff'], 160);
    if (!sd) return null;
    if (Object.keys(sd).length) out.savedDiff = sd;
  }
  if (raw['nonDefault'] !== undefined) {
    const nd = cleanSettingsMap(raw['nonDefault'], 280);
    if (!nd) return null;
    if (Object.keys(nd).length) out.nonDefault = nd;
  }
  if (allowExtended && raw['coverage'] !== undefined) {
    const cv = cleanCoverage(raw['coverage']);
    if (!cv) return null;
    out.coverage = cv;
  }
  if (allowExtended && raw['omitted'] !== undefined) {
    const om = cleanOmitReasons(raw['omitted'], 60);
    if (!om) return null;
    if (Object.keys(om).length) out.omitted = om;
  }
  if (allowExtended && raw['overrides'] !== undefined) {
    if (!isRecord(raw['overrides']) || Object.keys(raw['overrides']).length > 60) return null;
    const ovOut: Record<string, { owner: string; forced: CleanSettingPrimitive; user?: CleanSettingPrimitive; lock?: boolean }> = {};
    for (const k of Object.keys(raw['overrides'])) {
      const e = raw['overrides'][k];
      if (!/^[a-zA-Z][a-zA-Z0-9_]{0,47}$/.test(k) || !isRecord(e) || !onlyFields(e, ['owner', 'forced', 'user', 'lock'])) return null;
      if (typeof e['owner'] !== 'string' || !/^[A-Za-z0-9_.-]{1,32}$/.test(e['owner'])) return null;
      const fc = cleanSettingsMap({ [k]: e['forced'] }, 1);
      if (!fc || fc[k] === undefined) return null;
      const item: { owner: string; forced: CleanSettingPrimitive; user?: CleanSettingPrimitive; lock?: boolean } = { owner: e['owner'], forced: fc[k] };
      if (e['user'] !== undefined) {
        const u = cleanSettingsMap({ [k]: e['user'] }, 1);
        if (!u || u[k] === undefined) return null;
        item.user = u[k];
      }
      if (e['lock'] !== undefined) {
        if (typeof e['lock'] !== 'boolean') return null;
        if (e['lock']) item.lock = true;
      }
      ovOut[k] = item;
    }
    if (Object.keys(ovOut).length) out.overrides = ovOut;
  }
  return out;
}
function cleanThemeMap(raw: unknown, maxKeys: number): Record<string, CleanSettingPrimitive> | null {
  if (!isRecord(raw) || Object.keys(raw).length > maxKeys) return null;
  const out: Record<string, CleanSettingPrimitive> = {};
  for (const k of Object.keys(raw)) {
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,47}$/.test(k)) return null;
    const v = raw[k];
    if (typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e7) out[k] = v;
    else if (typeof v === 'string' && v.length <= 60 && (
      /^[A-Za-z0-9_' .-]{1,32}$/.test(v) ||
      /^(?:#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\))$/i.test(v)
    )) out[k] = v;
    else return null;
  }
  return out;
}
function cleanDiagnosticConfig(raw: unknown): CleanDiagnosticConfig | null {
  if (!isRecord(raw) || !onlyFields(raw, ['version', 'captureSource', 'settings', 'theme', 'hotkeys', 'gamepad', 'hud', 'mobile', 'extras'])) return null;
  if (raw['version'] !== 1 || !isRecord(raw['captureSource'])) return null;
  const capSrc: Record<string, string> = {};
  for (const k of Object.keys(raw['captureSource'])) {
    const v = raw['captureSource'][k];
    if (['settings', 'theme', 'hotkeys', 'gamepad', 'hud', 'mobile', 'extras'].indexOf(k) < 0 ||
      typeof v !== 'string' || ['live', 'stored', 'unavailable'].indexOf(v) < 0) return null;
    capSrc[k] = v;
  }
  const settings = cleanSettingsSnapshot(raw['settings'], true);
  if (!settings) return null;
  const out: CleanDiagnosticConfig = { version: 1, captureSource: capSrc, settings };
  if (raw['theme'] !== undefined) {
    const tr = raw['theme'];
    if (!isRecord(tr) || !onlyFields(tr, ['coverage', 'chosen', 'effectiveDiff', 'omitted', 'flags'])) return null;
    const cov = cleanCoverage(tr['coverage']), chosen = cleanThemeMap(tr['chosen'], 220);
    if (!cov || !chosen) return null;
    const th: Record<string, unknown> = { coverage: cov, chosen };
    if (tr['effectiveDiff'] !== undefined) { const ed = cleanThemeMap(tr['effectiveDiff'], 220); if (!ed) return null; if (Object.keys(ed).length) th['effectiveDiff'] = ed; }
    if (tr['omitted'] !== undefined) { const om = cleanOmitReasons(tr['omitted'], 60); if (!om) return null; if (Object.keys(om).length) th['omitted'] = om; }
    if (tr['flags'] !== undefined) {
      if (!isRecord(tr['flags']) || Object.keys(tr['flags']).length > 16) return null;
      const fl: Record<string, boolean> = {};
      for (const fk of Object.keys(tr['flags'])) {
        if (!/^[a-zA-Z][a-zA-Z0-9_]{0,31}$/.test(fk) || typeof tr['flags'][fk] !== 'boolean') return null;
        fl[fk] = tr['flags'][fk] as boolean;
      }
      if (Object.keys(fl).length) th['flags'] = fl;
    }
    out.theme = th;
  }
  if (raw['hotkeys'] !== undefined) {
    const hr = raw['hotkeys'];
    if (!isRecord(hr) || !onlyFields(hr, ['bindings', 'knownCount', 'unbound']) || !isRecord(hr['bindings'])) return null;
    const kc = hr['knownCount'];
    if (typeof kc !== 'number' || !Number.isInteger(kc) || kc < 0 || kc > 500) return null;
    const bKeys = Object.keys(hr['bindings']);
    if (bKeys.length > 200) return null;
    const binds: Record<string, string> = {};
    for (const bk of bKeys) {
      const bv = hr['bindings'][bk];
      if (!/^[A-Za-z0-9_-]{1,48}$/.test(bk) || typeof bv !== 'string' || !/^[A-Za-z0-9 _+.*\/-]{1,24}$/.test(bv)) return null;
      binds[bk] = bv;
    }
    const hOut: Record<string, unknown> = { bindings: binds, knownCount: kc };
    if (hr['unbound'] !== undefined) {
      if (!Array.isArray(hr['unbound']) || hr['unbound'].length > 60 || hr['unbound'].some(x => typeof x !== 'string' || !/^[A-Za-z0-9_-]{1,48}$/.test(x))) return null;
      hOut['unbound'] = hr['unbound'];
    }
    out.hotkeys = hOut;
  }
  if (raw['gamepad'] !== undefined) {
    if (!isRecord(raw['gamepad']) || Object.keys(raw['gamepad']).length > 32) return null;
    const gp: Record<string, string> = {};
    for (const pk of Object.keys(raw['gamepad'])) {
      const pv = raw['gamepad'][pk];
      if (!/^\d{1,2}$/.test(pk) || typeof pv !== 'string' || !/^(?:none|menu|hk-[A-Za-z0-9_-]{1,40}|split|feed|doubleSplit|split16|multiboxSwap|respawn)$/.test(pv)) return null;
      gp[pk] = pv;
    }
    out.gamepad = gp;
  }
  if (raw['hud'] !== undefined) {
    const hud = raw['hud'];
    if (!isRecord(hud) || !onlyFields(hud, ['hasActiveLayout', 'layoutCount', 'boxes', 'prefs']) ||
      typeof hud['hasActiveLayout'] !== 'boolean' || typeof hud['layoutCount'] !== 'number' || !Number.isInteger(hud['layoutCount']) || hud['layoutCount'] < 0 || hud['layoutCount'] > 30) return null;
    const hudOut: Record<string, unknown> = { hasActiveLayout: hud['hasActiveLayout'], layoutCount: hud['layoutCount'] };
    if (hud['prefs'] !== undefined) {
      const hp = hud['prefs'];
      if (!isRecord(hp) || !onlyFields(hp, ['snap', 'grid'])) return null;
      if (hp['snap'] !== undefined && typeof hp['snap'] !== 'boolean') return null;
      if (hp['grid'] !== undefined && (typeof hp['grid'] !== 'number' || !Number.isInteger(hp['grid']) || hp['grid'] < 0 || hp['grid'] > 64)) return null;
      hudOut['prefs'] = hp;
    }
    if (hud['boxes'] !== undefined) {
      if (!isRecord(hud['boxes']) || Object.keys(hud['boxes']).length > 30) return null;
      const boxes: Record<string, unknown> = {};
      for (const bk of Object.keys(hud['boxes'])) {
        const b = hud['boxes'][bk];
        if (!/^[a-zA-Z][a-zA-Z0-9]{0,24}$/.test(bk) || !isRecord(b) || !onlyFields(b, ['h', 'x', 'v', 'y', 's', 'lock', 'hide'])) return null;
        if (b['h'] !== undefined && ['l', 'r', 'c'].indexOf(String(b['h'])) < 0) return null;
        if (b['v'] !== undefined && ['t', 'b', 'c'].indexOf(String(b['v'])) < 0) return null;
        if (b['x'] !== undefined && (typeof b['x'] !== 'number' || !Number.isFinite(b['x']) || Math.abs(b['x']) > 10000)) return null;
        if (b['y'] !== undefined && (typeof b['y'] !== 'number' || !Number.isFinite(b['y']) || Math.abs(b['y']) > 10000)) return null;
        if (b['s'] !== undefined && (typeof b['s'] !== 'number' || !Number.isFinite(b['s']) || b['s'] < 0.1 || b['s'] > 5)) return null;
        if (b['lock'] !== undefined && typeof b['lock'] !== 'boolean') return null;
        if (b['hide'] !== undefined && typeof b['hide'] !== 'boolean') return null;
        boxes[bk] = b;
      }
      hudOut['boxes'] = boxes;
    }
    out.hud = hudOut;
  }
  if (raw['mobile'] !== undefined) {
    const mob = raw['mobile'];
    if (!isRecord(mob) || !onlyFields(mob, ['prefs', 'namedCount', 'currentControls'])) return null;
    const mobOut: Record<string, unknown> = {};
    if (mob['namedCount'] !== undefined) {
      if (typeof mob['namedCount'] !== 'number' || !Number.isInteger(mob['namedCount']) || mob['namedCount'] < 0 || mob['namedCount'] > 30) return null;
      mobOut['namedCount'] = mob['namedCount'];
    }
    if (mob['prefs'] !== undefined) {
      const mp = cleanSettingsMap(mob['prefs'], 40);
      if (!mp) return null;
      mobOut['prefs'] = mp;
    }
    if (mob['currentControls'] !== undefined) {
      if (!isRecord(mob['currentControls']) || Object.keys(mob['currentControls']).length > 40) return null;
      const mc: Record<string, unknown> = {};
      for (const cid of Object.keys(mob['currentControls'])) {
        const ce = mob['currentControls'][cid];
        if (!/^[a-zA-Z0-9]{1,20}$/.test(cid) || !isRecord(ce) || !onlyFields(ce, ['cx', 'cy', 'w', 'h'])) return null;
        if (typeof ce['cx'] !== 'number' || !Number.isFinite(ce['cx']) || Math.abs(ce['cx']) > 10000) return null;
        if (typeof ce['cy'] !== 'number' || !Number.isFinite(ce['cy']) || Math.abs(ce['cy']) > 10000) return null;
        if (ce['w'] !== undefined && (typeof ce['w'] !== 'number' || !Number.isFinite(ce['w']) || Math.abs(ce['w']) > 10000)) return null;
        if (ce['h'] !== undefined && (typeof ce['h'] !== 'number' || !Number.isFinite(ce['h']) || Math.abs(ce['h']) > 10000)) return null;
        mc[cid] = ce;
      }
      mobOut['currentControls'] = mc;
    }
    out.mobile = mobOut;
  }
  if (raw['extras'] !== undefined) {
    const ex = raw['extras'];
    if (!isRecord(ex) || !onlyFields(ex, ['lang', 'specialEffect', 'radialMenu', 'mutedNotifications', 'mbProfileSlots', 'practiceCfg', 'themeWorkshopPresetCount', 'hasPresetUndo'])) return null;
    const exOut: Record<string, unknown> = {};
    if (ex['lang'] !== undefined) { if (typeof ex['lang'] !== 'string' || !/^(?:default|[A-Za-z]{2,3}(?:-[A-Za-z]{2,4})?)$/.test(ex['lang'])) return null; exOut['lang'] = ex['lang']; }
    if (ex['specialEffect'] !== undefined) { if (typeof ex['specialEffect'] !== 'string' || !/^[A-Za-z0-9_]{1,32}(?:;[A-Za-z0-9_]{1,32})?$/.test(ex['specialEffect'])) return null; exOut['specialEffect'] = ex['specialEffect']; }
    if (ex['radialMenu'] !== undefined) { if (!Array.isArray(ex['radialMenu']) || ex['radialMenu'].length > 16 || ex['radialMenu'].some(x => typeof x !== 'string' || !/^hk-[A-Za-z0-9_-]{1,40}$/.test(x))) return null; exOut['radialMenu'] = ex['radialMenu']; }
    if (ex['mutedNotifications'] !== undefined) { if (!Array.isArray(ex['mutedNotifications']) || ex['mutedNotifications'].length > 20 || ex['mutedNotifications'].some(x => typeof x !== 'string' || !/^[a-zA-Z0-9_-]{1,24}$/.test(x))) return null; exOut['mutedNotifications'] = ex['mutedNotifications']; }
    if (ex['mbProfileSlots'] !== undefined) { if (!Array.isArray(ex['mbProfileSlots']) || ex['mbProfileSlots'].length > 6 || ex['mbProfileSlots'].some(x => x !== null && (typeof x !== 'number' || !Number.isInteger(x) || x < 0 || x >= 1000))) return null; exOut['mbProfileSlots'] = ex['mbProfileSlots']; }
    if (ex['practiceCfg'] !== undefined) { const pc = cleanSettingsMap(ex['practiceCfg'], 20); if (!pc) return null; exOut['practiceCfg'] = pc; }
    if (ex['themeWorkshopPresetCount'] !== undefined) { if (typeof ex['themeWorkshopPresetCount'] !== 'number' || !Number.isInteger(ex['themeWorkshopPresetCount']) || ex['themeWorkshopPresetCount'] < 0 || ex['themeWorkshopPresetCount'] > 100) return null; exOut['themeWorkshopPresetCount'] = ex['themeWorkshopPresetCount']; }
    if (ex['hasPresetUndo'] !== undefined) { if (typeof ex['hasPresetUndo'] !== 'boolean') return null; exOut['hasPresetUndo'] = ex['hasPresetUndo']; }
    out.extras = exOut;
  }
  return out;
}
function cleanStackFramesList(raw: unknown, max: number): string[] | null {
  if (!Array.isArray(raw) || raw.length > max) return null;
  const out: string[] = [];
  for (const f of raw) {
    const m = typeof f === 'string' ? /^([A-Za-z0-9._/-]{1,100}):(\d{1,7})(?::(\d{1,7}))?(?: ([A-Za-z_$][\w$.]{0,60}))?$/.exec(f) : null;
    if (!m || !firstPartyPath(m[1] || '')) return null;
    out.push(m[1] + ':' + m[2] + (m[3] ? ':' + m[3] : '') + (m[4] ? ' ' + m[4] : ''));
  }
  return out;
}
function cleanStackSample(raw: unknown, maxFrames: number): CleanStackSample | null {
  if (!isRecord(raw) || !onlyFields(raw, ['kind', 'exceptionFrames', 'exceptionType', 'exceptionTotal', 'causeFrames', 'detectorFrames', 'asyncOriginFrames', 'unavailableReason'])) return null;
  const kind = raw['kind'];
  if (typeof kind !== 'string' || STACK_KINDS.indexOf(kind) < 0) return null;
  const out: CleanStackSample = { kind };
  if (raw['exceptionFrames'] !== undefined) {
    const ef = cleanStackFramesList(raw['exceptionFrames'], maxFrames);
    if (!ef) return null;
    if (ef.length) out.exceptionFrames = ef;
  }
  if (raw['exceptionType'] !== undefined) {
    if (typeof raw['exceptionType'] !== 'string' || ERR_TYPES.indexOf(raw['exceptionType']) < 0) return null;
    out.exceptionType = raw['exceptionType'];
  }
  if (raw['exceptionTotal'] !== undefined) {
    if (typeof raw['exceptionTotal'] !== 'number' || !Number.isInteger(raw['exceptionTotal']) || raw['exceptionTotal'] < (out.exceptionFrames ? out.exceptionFrames.length : 0) || raw['exceptionTotal'] > 200) return null;
    out.exceptionTotal = raw['exceptionTotal'];
  }
  if (raw['causeFrames'] !== undefined) {
    if (!Array.isArray(raw['causeFrames']) || raw['causeFrames'].length > 2) return null;
    const cfOut: string[][] = [];
    for (const cf of raw['causeFrames']) {
      const cleaned = cleanStackFramesList(cf, 5);
      if (!cleaned) return null;
      if (cleaned.length) cfOut.push(cleaned);
    }
    if (cfOut.length) out.causeFrames = cfOut;
  }
  if (raw['detectorFrames'] !== undefined) {
    const df = cleanStackFramesList(raw['detectorFrames'], maxFrames);
    if (!df) return null;
    if (df.length) out.detectorFrames = df;
  }
  if (raw['asyncOriginFrames'] !== undefined) {
    const af = cleanStackFramesList(raw['asyncOriginFrames'], maxFrames);
    if (!af) return null;
    if (af.length) out.asyncOriginFrames = af;
  }
  if (raw['unavailableReason'] !== undefined) {
    if (typeof raw['unavailableReason'] !== 'string' || STACK_UNAVAILABLE_REASONS.indexOf(raw['unavailableReason']) < 0) return null;
    out.unavailableReason = raw['unavailableReason'];
  }
  return out;
}
function cleanFreezeSummary(raw: unknown): CleanFreezeSummary | null {
  if (!isRecord(raw) || !onlyFields(raw, ['stallMs', 'measuredMs', 'unattributedMs', 'confidence', 'contributors', 'topScopes', 'loafScripts', 'cpuProfiler', 'slowStep'])) return null;
  const numOk = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 300000;
  if (!numOk(raw['stallMs']) || !numOk(raw['measuredMs']) || !numOk(raw['unattributedMs'])) return null;
  if (typeof raw['confidence'] !== 'string' || FREEZE_CONFS.indexOf(raw['confidence']) < 0) return null;
  if (!isRecord(raw['contributors']) || Object.keys(raw['contributors']).length > 24) return null;
  const contrib: Record<string, number> = {};
  for (const ck of Object.keys(raw['contributors'])) {
    const cv = raw['contributors'][ck];
    if (!/^[a-zA-Z0-9._:-]{1,48}$/.test(ck) || !numOk(cv)) return null;
    contrib[ck] = cv;
  }
  const out: CleanFreezeSummary = {
    stallMs: raw['stallMs'], measuredMs: raw['measuredMs'], unattributedMs: raw['unattributedMs'],
    confidence: raw['confidence'], contributors: contrib
  };
  if (raw['topScopes'] !== undefined) {
    if (!Array.isArray(raw['topScopes']) || raw['topScopes'].length > 5) return null;
    const scopes: CleanFreezeScope[] = [];
    for (const sc of raw['topScopes']) {
      if (!isRecord(sc) || !onlyFields(sc, ['stage', 'stageId', 'role', 'inclusiveMs', 'exclusiveMs', 'overlapMs', 'parentStage', 'failed', 'measurementFrame'])) return null;
      if (typeof sc['stage'] !== 'string' || !/^[a-zA-Z0-9_.:-]{1,48}$/.test(sc['stage'])) return null;
      if (typeof sc['stageId'] !== 'number' || !Number.isInteger(sc['stageId']) || sc['stageId'] < 0 || sc['stageId'] > 64) return null;
      if (typeof sc['role'] !== 'string' || ['main', 'unitCtl', 'unit', 'spect', 'tile'].indexOf(sc['role']) < 0) return null;
      if (!numOk(sc['inclusiveMs']) || !numOk(sc['exclusiveMs']) || !numOk(sc['overlapMs'])) return null;
      const item: CleanFreezeScope = {
        stage: sc['stage'], stageId: sc['stageId'], role: sc['role'],
        inclusiveMs: sc['inclusiveMs'], exclusiveMs: sc['exclusiveMs'], overlapMs: sc['overlapMs']
      };
      if (sc['parentStage'] !== undefined) {
        if (typeof sc['parentStage'] !== 'string' || !/^[a-zA-Z0-9_.:-]{1,48}$/.test(sc['parentStage'])) return null;
        item.parentStage = sc['parentStage'];
      }
      if (sc['failed'] !== undefined) {
        if (typeof sc['failed'] !== 'boolean') return null;
        if (sc['failed']) item.failed = true;
      }
      if (sc['measurementFrame'] !== undefined) {
        const frame = cleanStackFramesList([sc['measurementFrame']], 1);
        if (!frame || !frame[0]) return null;
        item.measurementFrame = frame[0];
      }
      scopes.push(item);
    }
    if (scopes.length) out.topScopes = scopes;
  }
  if (raw['loafScripts'] !== undefined) {
    if (!Array.isArray(raw['loafScripts']) || raw['loafScripts'].length > 3) return null;
    const INVOKER_TYPES = ['classic-script', 'module-script', 'event-listener', 'user-callback', 'resolve-promise', 'reject-promise', 'layout-only', 'other'];
    const loafs: CleanFreezeLoafScript[] = [];
    for (const ls of raw['loafScripts']) {
      if (!isRecord(ls) || !onlyFields(ls, ['src', 'hostClass', 'fn', 'pos', 'invokerType', 'invoker', 'ms', 'styleMs'])) return null;
      if (typeof ls['src'] !== 'string' || !/^[a-zA-Z0-9._\/:-]{1,96}$/.test(ls['src'])) return null;
      if (typeof ls['hostClass'] !== 'string' || EV_HOSTCLASS.indexOf(ls['hostClass']) < 0) return null;
      if (typeof ls['invokerType'] !== 'string' || INVOKER_TYPES.indexOf(ls['invokerType']) < 0) return null;
      if (!numOk(ls['ms'])) return null;
      const item: CleanFreezeLoafScript = { src: ls['src'], hostClass: ls['hostClass'], invokerType: ls['invokerType'], ms: ls['ms'] };
      if (ls['invoker'] !== undefined) {
        if (typeof ls['invoker'] !== 'string' || !/^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/.test(ls['invoker'])) return null;
        item.invoker = ls['invoker'];
      }
      if (ls['fn'] !== undefined) {
        if (typeof ls['fn'] !== 'string' || !/^[A-Za-z_$][A-Za-z0-9_$.]{0,48}$/.test(ls['fn'])) return null;
        item.fn = ls['fn'];
      }
      if (ls['pos'] !== undefined) {
        if (typeof ls['pos'] !== 'number' || !Number.isInteger(ls['pos']) || ls['pos'] < 0 || ls['pos'] > 100000000) return null;
        item.pos = ls['pos'];
      }
      if (ls['styleMs'] !== undefined) {
        if (!numOk(ls['styleMs'])) return null;
        item.styleMs = ls['styleMs'];
      }
      loafs.push(item);
    }
    if (loafs.length) out.loafScripts = loafs;
  }
  if (raw['cpuProfiler'] !== undefined) {
    if (raw['cpuProfiler'] !== 'sampled' && raw['cpuProfiler'] !== 'unavailable') return null;
    out.cpuProfiler = raw['cpuProfiler'];
  }
  if (raw['slowStep'] !== undefined) {
    const ss = raw['slowStep'];
    if (!isRecord(ss) || !onlyFields(ss, ['name', 'ms']) || typeof ss['name'] !== 'string' || !/^net-tick:[a-z0-9]{1,16}$/.test(ss['name']) || !numOk(ss['ms'])) return null;
    out.slowStep = { name: ss['name'], ms: ss['ms'] };
  }
  return out;
}
/* Verify the existing client content fingerprint before accepting a supplied reference.
 * It is a deduplication fingerprint, not authentication. Stored records are immutable. */
function configDigest(raw: unknown): string {
  const text = JSON.stringify(raw);
  let h1 = 2166136261, h2 = 2166136261;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ ((c + i) & 0xffff), 16777619) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}
export function validateConfigAttachment(body: string): CleanConfigAttachment | string {
  if (Buffer.byteLength(body, 'utf8') > MAX_CONFIG_BYTES) return 'too large';
  let data: unknown;
  try { data = JSON.parse(body); } catch (e) { return 'not JSON'; }
  if (!isRecord(data) || !onlyFields(data, ['v', 'session', 'build', 'configHash', 'configuration'])) return 'unknown field';
  if (data['v'] !== SCHEMA_VERSION) return 'schema version';
  const session = data['session'], build = data['build'], configHash = data['configHash'];
  if (typeof session !== 'string' || !/^[a-z0-9]{12,32}$/.test(session)) return 'session';
  if (typeof build !== 'string' || !/^\d{1,2}\.\d{1,4}(\.\d{1,4})?$/.test(build)) return 'build';
  if (typeof configHash !== 'string' || !/^[0-9a-f]{16,32}$/.test(configHash)) return 'configHash';
  const configuration = cleanDiagnosticConfig(data['configuration']);
  if (!configuration || configDigest(data['configuration']) !== configHash) return 'configuration';
  return { session, build, configHash, configuration };
}
/** The strict schema of a report batch: the clean batch, or the reason it is refused (nothing of it is kept). */
export function validateBatch(body: string, detail?: { invalidIncidents?: number[] }): CleanBatch | string {
  if (detail) delete detail.invalidIncidents;
  if (Buffer.byteLength(body, 'utf8') > MAX_BODY_BYTES) return 'too large';
  let data: unknown;
  try { data = JSON.parse(body); } catch (e) { return 'not JSON'; }
  if (!isRecord(data)) return 'unknown field';
  const ver = data['v'];
  if (ver !== 1 && ver !== 2 && ver !== SCHEMA_VERSION) return 'schema version';
  const v1 = ver === MIN_SCHEMA_VERSION;
  const v2 = ver === 2;
  const v3 = ver >= 3;
  if (!onlyFields(data, v1 ? BATCH_FIELDS_V1 : v2 ? BATCH_FIELDS_V2 : BATCH_FIELDS)) return 'unknown field';
  const maxFrames = v1 ? MAX_FRAMES_V1 : MAX_FRAMES;
  const incFields = v1 ? INCIDENT_FIELDS_V1 : v2 ? INCIDENT_FIELDS_V2 : INCIDENT_FIELDS;
  const batchId = data['batchId'], session = data['session'], build = data['build'], env = data['env'], list = data['incidents'];
  if (typeof batchId !== 'string' || !/^[a-z0-9]{16,32}$/.test(batchId)) return 'batchId';
  if (typeof session !== 'string' || !/^[a-z0-9]{12,32}$/.test(session)) return 'session';
  if (typeof build !== 'string' || !/^\d{1,2}\.\d{1,4}(\.\d{1,4})?$/.test(build)) return 'build';
  if (!isRecord(env) || !onlyFields(env, Object.keys(ENV_VALUES))) return 'env';
  const envParts: string[] = [];
  for (const k of Object.keys(ENV_VALUES)) {
    const v = env[k], allowed = ENV_VALUES[k] || [];
    if (typeof v !== 'string' || allowed.indexOf(v) < 0) return 'env.' + k;
    envParts.push(v);
  }
  const dropped = data['dropped'] === undefined ? 0 : data['dropped'];
  if (typeof dropped !== 'number' || !Number.isInteger(dropped) || dropped < 0 || dropped > MAX_COUNT) return 'dropped';
  /* #264 DCE-R01: a batch may carry only the client's dropped count (groups it could not keep), never nothing at all */
  if (!Array.isArray(list) || list.length > MAX_INCIDENTS_PER_BATCH || (list.length < 1 && dropped < 1 && data['health'] === undefined)) return 'incidents';
  const incidents: CleanIncident[] = [];
  const validateIncident = (raw: unknown): CleanIncident | string => {
    if (!isRecord(raw) || !onlyFields(raw, incFields)) return 'incident field';
    const kind = raw['kind'], cls = raw['cls'], src = raw['src'], text = raw['text'] === undefined ? '' : raw['text'];
    const at = raw['at'] === undefined ? [] : raw['at'], n = raw['n'];
    if (typeof kind !== 'string' || KINDS.indexOf(kind) < 0) return 'kind';
    if (typeof cls !== 'string' || CLASSES.indexOf(cls) < 0) return 'cls';
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > MAX_COUNT) return 'n';
    if (typeof src !== 'string' || typeof text !== 'string' || text.length > 160 || !Array.isArray(at) || at.length > maxFrames) return 'incident value';
    /* the source must fit its class: a first-party path, or a fixed word */
    if ((kind === 'resource') !== (cls === 'resource')) return 'kind/cls';
    /* v1 typed code accepts no frames; v2 allows bounded detection-site frames (#264 DCE-18) */
    if ((kind === 'code') !== (cls === 'code')) return 'kind/cls';
    if (cls === 'code' && (!Object.prototype.hasOwnProperty.call(DIAG_CODES, src) || text !== '' || (v1 && at.length))) return 'code';
    if (cls === 'first' && !firstPartyPath(src)) return 'src';
    if (cls === 'ext' && EXT_SOURCES.indexOf(src) < 0) return 'src';
    if (cls === 'resource' && RESOURCE_SOURCES.indexOf(src) < 0) return 'src';
    if (cls === 'unknown' && src !== '-') return 'src';
    /* #264 DCE-02: a reason only for a code, a kind only for a resource (from its fixed list) */
    const why = raw['why'] === undefined ? '' : raw['why'];
    if (typeof why !== 'string' || (why !== '' && (!WHY.test(why) || (cls !== 'code' && cls !== 'resource') ||
      (cls === 'resource' && RESOURCE_CATEGORIES.indexOf(why) < 0)))) return 'why';
    const rawCtx = raw['ctx'] === undefined ? '' : raw['ctx'];
    if (typeof rawCtx !== 'string' || (rawCtx !== '' && (rawCtx.length > 300 || !CTX.test(rawCtx) || !ctxRoleOk(rawCtx)))) return 'ctx';
    let ctx: string = rawCtx;
    // Unknown claimed asset IDs are not retained or used in the group key.
    if (cls === 'resource') ctx = ctx.split(',').filter(x => {
      if (x.startsWith('by=')) return !!resourceAssetOf(x) || /^by=host-(first-party|jsdelivr|github|cloudflare|google|facebook|discord|imgur|skin-host|external|inline|extension|unknown)$/.test(x);
      if (x.startsWith('stage=')) return /^stage=(preload|modulepreload|stylesheet|script|img|audio|video|source|iframe|other)-(online|offline|unknown)$/.test(x);
      return true;
    }).join(',');
    const frames: string[] = [];
    for (const f of at) {
      /* path:line, the column where the browser gave it (#264 DCE-02), the function */
      const m = typeof f === 'string' ? /^([A-Za-z0-9._/-]{1,100}):(\d{1,7})(?::(\d{1,7}))?(?: ([A-Za-z_$][\w$.]{0,60}))?$/.exec(f) : null;
      if (!m || !firstPartyPath(m[1] || '')) return 'at';
      frames.push(m[1] + ':' + m[2] + (m[3] ? ':' + m[3] : '') + (m[4] ? ' ' + m[4] : ''));
    }
    /* only a first-party fault keeps its text and frames: other origins, resources and faults of no known
     * source are counts only (#254 BGI-R02: an unverifiable source keeps no free text) */
    const keep = cls === 'first';
    const keepAt = cls === 'first' || cls === 'code';
    const asset = cls === 'resource' ? resourceAssetOf(ctx) : '';
    const fn = keep && frames.length ? ((frames[0] || '').split(' ')[1] || '') : asset ? why + ':' + asset : why;
    /* #264 DCE-13 / DCE-R07 / DCE-15 / DCE-16: registered evidence, stack depth/cause, causal ops, state DTO & blocking decision */
    let ev: Evidence | null = null;
    if (raw['ev'] !== undefined) { ev = cls === 'code' ? cleanEvidence(src, raw['ev']) : null; if (!ev) return 'ev'; }
    const evOther = raw['evOther'] !== undefined;
    if (evOther && (raw['evOther'] !== true || cls !== 'code' || !EVIDENCE[src] || raw['ev'] !== undefined)) return 'evOther';
    let errType = '', stackTotal = 0;
    let stackSample: CleanStackSample | null = null;
    if (v3 && raw['stackSample'] !== undefined) {
      stackSample = cleanStackSample(raw['stackSample'], maxFrames);
      if (!stackSample) return 'stackSample';
    }
    let freezeSummary: CleanFreezeSummary | null = null;
    if (v3 && raw['freezeSummary'] !== undefined) {
      freezeSummary = cleanFreezeSummary(raw['freezeSummary']);
      if (!freezeSummary) return 'freezeSummary';
    }
    const allowStackMeta = cls === 'first' || (v3 && cls === 'code');
    if (raw['errType'] !== undefined) {
      if (!allowStackMeta || typeof raw['errType'] !== 'string' || ERR_TYPES.indexOf(raw['errType']) < 0) return 'errType';
      errType = raw['errType'];
    }
    if (raw['stackTotal'] !== undefined) {
      const minStack = cls === 'code' ? (stackSample && stackSample.exceptionFrames ? stackSample.exceptionFrames.length : 1) : frames.length;
      if (!allowStackMeta || typeof raw['stackTotal'] !== 'number' || !Number.isInteger(raw['stackTotal']) || raw['stackTotal'] < minStack || raw['stackTotal'] > 200) return 'stackTotal';
      stackTotal = raw['stackTotal'];
    }
    let cause: string[] | undefined;
    if (raw['cause'] !== undefined) {
      if (!allowStackMeta || !Array.isArray(raw['cause']) || raw['cause'].length < 1 || raw['cause'].length > 2 || raw['cause'].some(c => typeof c !== 'string' || ERR_TYPES.indexOf(c) < 0)) return 'cause';
      cause = raw['cause'] as string[];
    }
    let ops: string[] | undefined;
    if (raw['ops'] !== undefined) {
      if (!Array.isArray(raw['ops']) || raw['ops'].length < 1 || raw['ops'].length > 12 || raw['ops'].some(o => !cleanOpToken(o))) return 'ops';
      ops = raw['ops'] as string[];
    }
    let stateDto: StateDto | null = null;
    if (raw['state'] !== undefined) { stateDto = cleanStateDto(raw['state']); if (!stateDto) return 'state'; }
    let decDto: DecisionDto | null = null;
    if (raw['decision'] !== undefined) { decDto = cleanDecisionDto(raw['decision']); if (!decDto) return 'decision'; }
    const norm = keep ? normalizeText(text) : '';
    const safeTxt = keep ? safeErrorText(norm) : '';
    const inc: CleanIncident = { kind, cls, src, fn, text: safeTxt, at: keepAt ? frames : [], ctx, n };
    if (keep && looksPrivate(text)) inc.privateFlag = true;
    if (ev) inc.ev = ev;
    if (evOther) inc.evOther = true;
    if (errType) inc.errType = errType;
    if (stackTotal) inc.stackTotal = stackTotal;
    if (cause) inc.cause = cause;
    if (stackSample) inc.stackSample = stackSample;
    if (freezeSummary) inc.freezeSummary = freezeSummary;
    if (ops) inc.ops = ops;
    if (stateDto) inc.state = stateDto;
    if (decDto) inc.decision = decDto;
    return inc;
  };
  const invalidIncidents: number[] = [];
  let firstInvalid = '';
  for (let index = 0; index < list.length; index++) {
    const inc = validateIncident(list[index]);
    if (typeof inc === 'string') {
      if (!detail) return inc;
      if (!firstInvalid) firstInvalid = inc;
      invalidIncidents.push(index);
    } else incidents.push(inc);
  }
  if (invalidIncidents.length) {
    if (detail) detail.invalidIncidents = invalidIncidents;
    return firstInvalid;
  }
  let settings: CleanSettingsSnapshot | undefined;
  if (data['settings'] !== undefined) {
    const cleanSet = cleanSettingsSnapshot(data['settings'], v3);
    if (!cleanSet) return 'settings';
    settings = cleanSet;
  }
  let configHash: string | undefined;
  if (v3 && data['configHash'] !== undefined) {
    if (typeof data['configHash'] !== 'string' || !/^[0-9a-f]{16,32}$/.test(data['configHash'])) return 'configHash';
    configHash = data['configHash'];
  }
  let configuration: CleanDiagnosticConfig | undefined;
  if (v3 && data['configuration'] !== undefined) {
    const cleanCfg = cleanDiagnosticConfig(data['configuration']);
    if (!cleanCfg || (configHash && configDigest(data['configuration']) !== configHash)) return 'configuration';
    configuration = cleanCfg;
  }
  const out: CleanBatch = { batchId, session, build, env: envParts.join('/'), incidents, dropped, schemaVersion: Number(ver) };
  if (v3 && data['health'] !== undefined) {
    const h = data['health'];
    if (!isRecord(h) || !onlyFields(h, HEALTH_FIELDS)) return 'health';
    const clean: Record<string, number> = {};
    for (const k of HEALTH_FIELDS) {
      const x = h[k];
      if (x === undefined) continue;
      if (typeof x !== 'number' || !Number.isInteger(x) || x < 0 || x > (k === 'visSec' ? HEALTH_VIS_MAX : HEALTH_COUNT_MAX)) return 'health';
      if (x) clean[k] = x;
    }
    out.health = clean;
  }
  if (settings) out.settings = settings;
  if (configHash) out.configHash = configHash;
  if (configuration) out.configuration = configuration;
  if (v3 && data['revision'] !== undefined) {
    if (typeof data['revision'] !== 'string' || !/^[0-9a-f]{64}$/.test(data['revision'])) return 'revision';
    out.revision = data['revision'];
  }
  return out;
}

/** The stable identity of an incident: normalization version + kind + class + source + top function + text,
 *  never a line number, a build or a count. */
/** #323 The health metric of a routine event (a short freeze, an ordinary world stall) an older client still reports as an
 *  incident, or '' when it is a real incident. Only a count or a count-only sample is routine: a stall with a measured
 *  cause, a long duration or a major kind keeps its incident. */
export function routineMetric(i: Pick<CleanIncident, 'cls' | 'src' | 'fn' | 'ev' | 'freezeSummary' | 'ops' | 'stackSample' | 'state' | 'decision'>): string {
  if (i.cls !== 'code') return '';
  if (i.src === 'perf.long-task') return i.fn === 'repeated-50ms' ? 'f50' : i.fn === 'over-100ms' ? 'f100' : i.fn === 'over-250ms' ? 'f250' : '';
  if (i.src === 'world.stall' && (i.fn === 'playing' || i.fn === 'idle')) {
    /* a measured cause (a profiler summary, an operation, a stack, a state) keeps its incident */
    if (i.freezeSummary || i.ops || i.stackSample || i.state || i.decision) return '';
    const ev = i.ev;
    if (ev) {
      if (ev['kind'] !== 'stall') return '';
      const num = (k: string): number => { const v = ev[k]; return typeof v === 'number' ? v : 0; };
      if (num('ms') >= ROUTINE_STALL_MS || num('rafGapMaxMs') >= 150 || num('packetRejectedDelta') || num('packetIgnoredDelta') || num('packetAbortedDelta') || num('worldRejectedDelta')) return '';
    }
    return i.fn === 'playing' ? 'stPlaying' : 'stIdle';
  }
  return '';
}

export function incidentId(i: Pick<CleanIncident, 'kind' | 'cls' | 'src' | 'fn' | 'text'>): string {
  return crypto.createHash('sha256').update([NORMALIZATION_VERSION, i.kind, i.cls, i.src, i.fn, i.text].join('\u0000')).digest('hex').slice(0, 20);
}

/** The component of a first-party path (a trusted mapping: the client never chooses it). */
export function componentOf(src: string): string {
  const m = /^LMexpress\/engine\/core\/([a-z]+)\//.exec(src);
  if (m && m[1] && COMPONENTS.indexOf(m[1]) >= 0) return m[1];
  if (/^LMexpress\/challenges\//.test(src)) return 'challenges';
  if (/^LMexpress\/modules\/(replay|practice)/.test(src)) return 'replay';
  if (/voice|camera/i.test(src)) return 'voice';
  if (/^LMexpress\/(modules|engine)\//.test(src)) return 'modules';
  if (/^LMexpress\/loader|^lib\//.test(src)) return 'loader';
  return 'other';
}

/* a message that may describe a security or privacy fault: private review only, never published by itself */
function looksPrivate(text: string): boolean {
  return /secur|xss|inject|csp|cors|token|password|credential|auth|cookie|session|privacy|leak/i.test(text);
}

/** Text of a report for the GitHub body: no backticks (it goes in a code block), no mentions, no HTML. */
export function codeSafe(s: string): string {
  return s.replace(/`/g, "'").replace(/@/g, '(at)').replace(/[<>]/g, '_').replace(/[^\x20-\x7e]/g, '?').slice(0, 300);
}

function bump(json: string, key: string, by: number): string {
  let m: Record<string, number> = {};
  try { const p: unknown = JSON.parse(json || '{}'); if (isRecord(p)) m = p as Record<string, number>; } catch (e) { m = {}; }
  if (m[key] !== undefined || Object.keys(m).length < MAP_MAX) m[key] = (m[key] || 0) + by;
  else m['(other)'] = (m['(other)'] || 0) + by;
  return JSON.stringify(m);
}
function parseMap(json: string): Record<string, number> {
  try { const p: unknown = JSON.parse(json || '{}'); return isRecord(p) ? p as Record<string, number> : {}; } catch (e) { return {}; }
}

export function ensureSchema(db: SqlDb): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS diag_incidents (
      id TEXT PRIMARY KEY, kind TEXT NOT NULL, cls TEXT NOT NULL, src TEXT NOT NULL, fn TEXT NOT NULL DEFAULT '',
      text TEXT NOT NULL DEFAULT '', sample_at TEXT NOT NULL DEFAULT '[]', norm_version INTEGER NOT NULL,
      first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL, occurrences INTEGER NOT NULL DEFAULT 0,
      reports INTEGER NOT NULL DEFAULT 0, builds TEXT NOT NULL DEFAULT '{}', envs TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'new', component TEXT NOT NULL DEFAULT 'other', severity TEXT NOT NULL DEFAULT 'normal',
      private_review INTEGER NOT NULL DEFAULT 0, issue_number INTEGER, fixed_build TEXT NOT NULL DEFAULT '',
      regression_build TEXT NOT NULL DEFAULT '', suppress_until INTEGER, suppress_reason TEXT NOT NULL DEFAULT '',
      suppress_build TEXT NOT NULL DEFAULT '', merged_into TEXT NOT NULL DEFAULT '', summary_at INTEGER,
      summary_digest TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS diag_incidents_last_idx ON diag_incidents(last_seen);
    CREATE TABLE IF NOT EXISTS diag_sessions (incident TEXT NOT NULL, session TEXT NOT NULL, last_at INTEGER NOT NULL, PRIMARY KEY (incident, session));
    CREATE TABLE IF NOT EXISTS diag_batches (batch_id TEXT PRIMARY KEY, at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS diag_batches_at_idx ON diag_batches(at);
    CREATE TABLE IF NOT EXISTS diag_audit (seq INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, incident TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '');
    CREATE TABLE IF NOT EXISTS diag_publish (incident TEXT PRIMARY KEY, state TEXT NOT NULL, issue_number INTEGER, at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS diag_meta (name TEXT PRIMARY KEY, value INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS diag_configs (hash TEXT PRIMARY KEY, config_json TEXT NOT NULL, build TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS diag_configs_exp_idx ON diag_configs(expires_at);
    CREATE TABLE IF NOT EXISTS diag_health (day INTEGER NOT NULL, build TEXT NOT NULL, metric TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, build, metric));
    CREATE TABLE IF NOT EXISTS diag_health_sessions (day INTEGER NOT NULL, build TEXT NOT NULL, session TEXT NOT NULL, PRIMARY KEY (day, build, session));
  `);
  /* columns added after the first schema: an older file gets them here */
  const cols = (db.prepare('PRAGMA table_info(diag_incidents)').all() as Array<{ name: string }>).map(c => c.name);
  if (cols.indexOf('sample_build') < 0) db.exec("ALTER TABLE diag_incidents ADD COLUMN sample_build TEXT NOT NULL DEFAULT ''");
  /* #264 DCE-02: the context of the first sample and the contexts seen (a bounded map, like the environments) */
  if (cols.indexOf('sample_ctx') < 0) db.exec("ALTER TABLE diag_incidents ADD COLUMN sample_ctx TEXT NOT NULL DEFAULT ''");
  if (cols.indexOf('ctxs') < 0) db.exec("ALTER TABLE diag_incidents ADD COLUMN ctxs TEXT NOT NULL DEFAULT '{}'");
  /* #264 DCE-02: up to VARIANTS_MAX other caller chains of a first-party incident (representative variants) */
  if (cols.indexOf('variants') < 0) db.exec("ALTER TABLE diag_incidents ADD COLUMN variants TEXT NOT NULL DEFAULT '[]'");
  /* #264 DCE-13: the distinct evidence samples of a registered code (addEvidence) */
  if (cols.indexOf('evidence') < 0) db.exec("ALTER TABLE diag_incidents ADD COLUMN evidence TEXT NOT NULL DEFAULT '{}'");
  /* #264 DCE-15 / DCE-16: bounded metadata (errType, stackTotal, cause, ops, state DTO, blocking decision) */
  if (cols.indexOf('meta_json') < 0) db.exec("ALTER TABLE diag_incidents ADD COLUMN meta_json TEXT NOT NULL DEFAULT '{}'");
  db.exec('CREATE INDEX IF NOT EXISTS diag_incidents_merged_idx ON diag_incidents(merged_into)');
}

export function createDiagnostics(db: SqlDb, opts: DiagnosticsOptions) {
  ensureSchema(db);
  const now = opts.now || Date.now;
  const log = opts.log || (() => { /* quiet */ });
  const sessionsNeeded = (opts.threshold && opts.threshold.sessions24h) || 5;
  const newIssuesPerDay = (opts.threshold && opts.threshold.newIssuesPerDay) || 10;
  const salt = crypto.randomBytes(16).toString('hex');      // in memory only: an address is never stored
  const perAddress = new Map<string, { start: number; n: number }>();
  const wrongKeys = new Map<string, { start: number; n: number }>();
  let minute = { start: 0, n: 0 };

  const metaRead = db.prepare('SELECT value FROM diag_meta WHERE name = ?');
  const metaAdd = db.prepare('INSERT INTO diag_meta(name, value) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET value = value + excluded.value');
  const incidentRead = db.prepare('SELECT * FROM diag_incidents WHERE id = ?');

  const meta = (name: string): number => {
    const r = metaRead.get(name) as { value: number } | undefined;
    return r ? Number(r.value) : 0;
  };
  const addMeta = (name: string, by: number): void => {
    metaAdd.run(name, by);
  };
  const setMeta = (name: string, value: number): void => {
    db.prepare('INSERT INTO diag_meta(name, value) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value').run(name, value);
  };
  const audit = (incident: string, action: string, detail: string): void => {
    db.prepare('INSERT INTO diag_audit(at, incident, action, detail) VALUES (?, ?, ?, ?)').run(now(), incident, action, detail.slice(0, 300));
  };
  const row = (id: string): IncidentRow | undefined => incidentRead.get(id) as IncidentRow | undefined;
  /* the canonical incident of a family (a member's link is one level; a lost canonical: the row itself) */
  const canonicalOf = (r: IncidentRow): IncidentRow => {
    let c = r;
    for (let hop = 0; c.merged_into && hop < 5; hop++) { const n = row(c.merged_into); if (!n) break; c = n; }
    return c;
  };
  const members = (id: string): IncidentRow[] => db.prepare('SELECT * FROM diag_incidents WHERE merged_into = ?').all(id) as IncidentRow[];
  const pubRow = (id: string): PublishRow | undefined => db.prepare('SELECT * FROM diag_publish WHERE incident = ?').get(id) as PublishRow | undefined;
  /* a decision that changes what may be published: a queued approval is cancelled, a create of unknown
   * outcome becomes reconcile-only (its marker is searched, nothing is created) (#254 BGI-R01) */
  const retireQueued = (id: string, why: string): void => {
    const p = pubRow(id);
    if (!p || (p.state !== 'approved' && p.state !== 'uncertain')) return;
    const next = p.state === 'approved' ? 'cancelled' : 'reconcile';
    db.prepare('UPDATE diag_publish SET state = ?, at = ? WHERE incident = ?').run(next, now(), id);
    audit(id, 'publish-' + next, why);
  };
  /* may this incident get a new issue now: the current row, not a snapshot from before an await. Any class: an
   * approval is an admin's explicit choice (owner 2026-12-15, #264 DCE-04: typed codes and failed files too);
   * only autoPublish picks by itself, and it takes first-party candidates only (evaluate) */
  const publishable = (r: IncidentRow | undefined): r is IncidentRow =>
    !!r && !r.merged_into && r.issue_number === null && !r.private_review && PUBLISHABLE_STATUSES.indexOf(r.status) >= 0;
  /* the shared daily budget of GitHub writes (issues and summary comments) */
  const writeBudget = (): boolean => {
    const day = Math.floor(now() / DAY);
    if (meta('writesDay') !== day) { setMeta('writesDay', day); setMeta('writesToday', 0); }
    return meta('writesToday') < WRITES_PER_DAY;
  };
  const limited = makeRateLimiter(RATE_WINDOW_MS, RATE_MAP_MAX, now);
  const addressKey = (ip: string): string => crypto.createHash('sha256').update(salt + ip).digest('hex').slice(0, 16);

  function suppressed(r: IncidentRow, build: string, t: number): boolean {
    if (r.status !== 'ignored') return false;
    if (r.suppress_until !== null && t >= r.suppress_until) return false;
    if (r.suppress_build && compareBuilds(build, r.suppress_build) > 0) return false;
    return true;
  }

  /* the batch ids beyond batchRowsMax, oldest first (one indexed delete) */
  const batchRowsMax = Math.max(1, opts.batchRowsMax || BATCH_ROWS_MAX);
  let batchInserts = 0;
  function trimBatches(): void {
    const n = Number((db.prepare('SELECT COUNT(*) AS n FROM diag_batches').get() as { n: number }).n);
    if (n > batchRowsMax) db.prepare('DELETE FROM diag_batches WHERE batch_id IN (SELECT batch_id FROM diag_batches ORDER BY at LIMIT ?)').run(n - batchRowsMax);
  }

  /* #254 BGI-R13: a full store makes room for a new incident: the one seen least recently that nothing holds (no
   * GitHub issue, no publisher work, no family, status new or triage) leaves with its reporting sessions (audited,
   * counted as evictedIncidents). With none such the new incident is counted as overflow and the answer says so. */
  const maxIncidents = Math.max(1, opts.maxIncidents || MAX_INCIDENTS);
  function makeRoom(): boolean {
    const count = Number((db.prepare('SELECT COUNT(*) AS n FROM diag_incidents').get() as { n: number }).n);
    if (count < maxIncidents) return true;
    const old = db.prepare(`SELECT id FROM diag_incidents c WHERE issue_number IS NULL AND merged_into = '' AND status IN ('new', 'triage')
      AND NOT EXISTS (SELECT 1 FROM diag_incidents m WHERE m.merged_into = c.id)
      AND NOT EXISTS (SELECT 1 FROM diag_publish p WHERE p.incident = c.id)
      ORDER BY last_seen LIMIT 1`).get() as { id: string } | undefined;
    if (!old) return false;
    db.prepare('DELETE FROM diag_incidents WHERE id = ?').run(old.id);
    db.prepare('DELETE FROM diag_sessions WHERE incident = ?').run(old.id);
    audit(old.id, 'evicted', 'the store was full (' + maxIncidents + ' incidents)');
    addMeta('evictedIncidents', 1);
    return true;
  }

  interface ReleaseEntry {
    sha: string; registry: string | null; tsMaps: string | null;
    maps: Record<string, string | null>; gh?: GithubClient;
    revision: string; artifactVerified: boolean; mapHashes: Record<string, string>;
  }
  const releaseCache = new Map<string, ReleaseEntry>();
  const releaseKey = (build: string, revision: string): string => revision || 'legacy:' + build;
  async function ensureArtifactProvenance(github: GithubClient, build: string, revision: string, frames: readonly string[]): Promise<ReleaseEntry> {
    const key = releaseKey(build, revision);
    let entry = releaseCache.get(key);
    if (!entry || (!entry.sha && entry.gh !== github)) {
      let sha = '';
      try {
        if (revision) {
          if (github.findRevisionCommit) sha = (await github.findRevisionCommit(revision)) || '';
        } else if (github.findVersionCommit) sha = (await github.findVersionCommit(build)) || '';
      } catch (e) { }
      if (!/^[0-9a-f]{40}$/.test(sha)) sha = '';
      if (!releaseCache.has(key) && releaseCache.size >= 8) {
        const firstKey = releaseCache.keys().next().value;
        if (firstKey !== undefined) releaseCache.delete(firstKey);
      }
      entry = { sha, registry: null, tsMaps: null, maps: {}, gh: github, revision, artifactVerified: false, mapHashes: {} };
      releaseCache.set(key, entry);
    }
    const read = github.readFileAt;
    if (!entry.sha || typeof read !== 'function' || !frames.length) return entry;
    if (entry.tsMaps === null) {
      try { entry.tsMaps = await read.call(github, entry.sha, 'knowledge/ts-source-maps.json'); } catch (e) { entry.tsMaps = ''; }
      if (revision) {
        try {
          let raw = await read.call(github, entry.sha, 'LMexpress/engine/bundle/revision.json');
          let manifest: unknown = JSON.parse(raw || '{}');
          if (!isRecord(manifest) || manifest['revision'] !== revision) {
            const alt = await read.call(github, entry.sha, 'LMexpress/engine/bundle/revision-' + revision + '.json');
            if (alt) manifest = JSON.parse(alt);
          }
          if (isRecord(manifest) && manifest['version'] === 1 && manifest['revision'] === revision &&
              typeof manifest['tsMapsSha256'] === 'string' && entry.tsMaps &&
              crypto.createHash('sha256').update(entry.tsMaps.replace(/\r\n/g, '\n')).digest('hex') === manifest['tsMapsSha256'] &&
              isRecord(manifest['mapHashes'])) {
            for (const file of Object.keys(manifest['mapHashes'])) {
              const hash = manifest['mapHashes'][file];
              if (BUNDLE_FILE.test(file) && typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash)) entry.mapHashes[file] = hash;
            }
            entry.artifactVerified = Object.keys(entry.mapHashes).length > 0;
          }
        } catch (e) { }
        /* Never fall back to another build's map for a stamped report. */
        if (!entry.artifactVerified) { entry.sha = ''; entry.tsMaps = ''; return entry; }
      }
    }
    if (entry.registry === null) {
      try { entry.registry = await read.call(github, entry.sha, 'developers/typescript.sources.json'); } catch (e) { entry.registry = ''; }
    }
    for (const f of frames) {
      const file = (/^([^: ]+):/.exec(f) || [])[1] || '';
      if (!BUNDLE_FILE.test(file) || Object.prototype.hasOwnProperty.call(entry.maps, file)) continue;
      try {
        const map = await read.call(github, entry.sha, file + '.map');
        entry.maps[file] = !revision || (map && crypto.createHash('sha256').update(map.replace(/\r\n/g, '\n')).digest('hex') === entry.mapHashes[file]) ? map : null;
      } catch (e) { entry.maps[file] = null; }
    }
    return entry;
  }
  async function ensureReleaseProvenance(github: GithubClient | null, r: IncidentRow): Promise<{ sha: string; places: FramePlace[] }> {
    if (!r.sample_build || !github || (r.cls !== 'first' && r.cls !== 'code')) return { sha: '', places: [] };
    let frames: string[] = [];
    try { const parsed = JSON.parse(r.sample_at); if (Array.isArray(parsed)) frames = parsed.slice(0, MAX_FRAMES); } catch (e) { frames = []; }
    const meta = parseIncidentMeta(r.meta_json);
    const primary = await ensureArtifactProvenance(github, r.sample_build, meta.sampleRevision, frames);
    const extra: string[] = [];
    if (meta.stackSample) {
      for (const arr of [meta.stackSample.exceptionFrames, meta.stackSample.detectorFrames, meta.stackSample.asyncOriginFrames, ...(meta.stackSample.causeFrames || [])]) {
        if (Array.isArray(arr)) for (const f of arr) if (extra.indexOf(f) < 0) extra.push(f);
      }
    }
    for (const sc of meta.freezeSummary?.topScopes || []) if (sc.measurementFrame && extra.indexOf(sc.measurementFrame) < 0) extra.push(sc.measurementFrame);
    if (extra.length) await ensureArtifactProvenance(github, meta.metaBuild || r.sample_build, meta.metaRevision, extra);
    return { sha: primary.sha, places: cachedPlacesFor(primary, frames) };
  }
  function cachedPlacesFor(entry: ReleaseEntry, frames: readonly string[]): FramePlace[] {
    const out: FramePlace[] = [];
    if (!entry.sha) return out;
    for (const f of frames.slice(0, MAX_FRAMES)) {
      const m = /^([^: ]+):(\d+)(?::(\d+))?/.exec(f);
      if (!m) continue;
      const file = m[1] || '', line = Number(m[2]), col = m[3] ? Number(m[3]) : 0;
      let js = file, jsLine = line, jsCol = col, module = '';
      if (BUNDLE_FILE.test(file)) {
        const text = entry.maps[file];
        const hit = text && col ? mapBundleFrame(text, file, line, col) : null;
        js = hit ? hit.path : '';
        jsLine = hit ? hit.line : 0;
        jsCol = hit ? hit.column : 0;
        module = hit ? hit.path + ':' + hit.line + ':' + hit.column : '';
      }
      const ts = js && entry.tsMaps && jsLine >= 1 && jsCol >= 1 ? tsMapOf(entry.tsMaps, js, jsLine, jsCol) || (entry.registry ? tsSourceOf(entry.registry, js) : '')
        : js && entry.registry ? tsSourceOf(entry.registry, js) : '';
      const artifactVerified = !!(entry.artifactVerified && BUNDLE_FILE.test(file) && module && /:\d+:\d+$/.test(ts));
      out.push({ frame: f, module, ts, commit: entry.sha, artifactVerified });
    }
    return out;
  }
  function storeConfigRecord(hash: string, cfg: CleanDiagnosticConfig, build: string, t: number): boolean {
    const result = db.prepare('INSERT INTO diag_configs(hash, config_json, build, at, expires_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(hash) DO UPDATE SET at = excluded.at, expires_at = excluded.expires_at WHERE diag_configs.config_json = excluded.config_json')
      .run(hash, JSON.stringify(cfg), build, t, t + INCIDENT_KEEP_MS);
    return Number(result.changes) > 0;
  }
  function loadConfigRecord(hash: string): CleanDiagnosticConfig | null {
    if (!hash || !/^[0-9a-f]{16,32}$/.test(hash)) return null;
    const c = db.prepare('SELECT config_json FROM diag_configs WHERE hash = ?').get(hash) as { config_json: string } | undefined;
    if (!c) return null;
    try { const p: unknown = JSON.parse(c.config_json); return isRecord(p) && p['version'] === 1 ? p as unknown as CleanDiagnosticConfig : null; } catch (e) { return null; }
  }

  /** One accepted batch: every incident's delta counts, once per batch id.
   *  #264 DCE-R08 / #254 BGI-R31: a single batch carrying multiple samples or caller chains of one incident
   *  increments `reports` and `environments` once per incident per batch (`ctxs` once per distinct `(incident, ctx)`). */
  // Prepare fixed intake statements once per store, after schema setup. Bind every value per execution.
  const intakeSql = {
    batchSeen: db.prepare('SELECT 1 AS x FROM diag_batches WHERE batch_id = ?'),
    batchInsert: db.prepare('INSERT INTO diag_batches(batch_id, at) VALUES (?, ?)'),
    incidentInsert: db.prepare(`INSERT INTO diag_incidents(id, kind, cls, src, fn, text, sample_at, norm_version, first_seen, last_seen,
            component, private_review, sample_build, sample_ctx) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    markPrivate: db.prepare('UPDATE diag_incidents SET private_review = 1 WHERE id = ?'),
    countIncident: db.prepare('UPDATE diag_incidents SET last_seen = ?, occurrences = occurrences + ?, reports = reports + ?, builds = ?, envs = ?, ctxs = ? WHERE id = ?'),
    variants: db.prepare('UPDATE diag_incidents SET variants = ? WHERE id = ?'),
    upgradeStack: db.prepare('UPDATE diag_incidents SET sample_at = ?, sample_build = ?, sample_ctx = ? WHERE id = ?'),
    evidence: db.prepare('UPDATE diag_incidents SET evidence = ? WHERE id = ?'),
    metadata: db.prepare('UPDATE diag_incidents SET meta_json = ? WHERE id = ?'),
    status: db.prepare('UPDATE diag_incidents SET status = ?, regression_build = ? WHERE id = ?'),
    sessionCount: db.prepare('SELECT COUNT(*) AS n FROM diag_sessions WHERE incident = ?'),
    sessionExpire: db.prepare('DELETE FROM diag_sessions WHERE incident = ? AND last_at < ? AND session <> ?'),
    sessionUpsert: db.prepare('INSERT INTO diag_sessions(incident, session, last_at) VALUES (?, ?, ?) ON CONFLICT(incident, session) DO UPDATE SET last_at = excluded.last_at'),
    sessionRefresh: db.prepare('UPDATE diag_sessions SET last_at = ? WHERE incident = ? AND session = ?')
  };
  const healthSql = {
    add: db.prepare('INSERT INTO diag_health(day, build, metric, n) VALUES (?, ?, ?, ?) ON CONFLICT(day, build, metric) DO UPDATE SET n = n + excluded.n'),
    session: db.prepare('INSERT OR IGNORE INTO diag_health_sessions(day, build, session) VALUES (?, ?, ?)')
  };
  function ingest(b: CleanBatch): { duplicate: boolean; stored: number; overflow: number } {
    return inTransaction(db, () => {
      const t = now();
      if (intakeSql.batchSeen.get(b.batchId)) {
        addMeta('duplicateBatches', 1);
        return { duplicate: true, stored: 0, overflow: 0 };
      }
      intakeSql.batchInsert.run(b.batchId, t);
      if (++batchInserts % BATCH_TRIM_EVERY === 0) trimBatches();
      addMeta('batches', 1);
      addMeta('clientDropped', b.dropped);
      if (b.incidents.length) addMeta('events', b.incidents.reduce((n, inc) => n + inc.n, 0));
      let batchConfigHash = b.configHash || '';
      if (b.configuration) {
        if (!batchConfigHash) batchConfigHash = crypto.createHash('sha256').update(JSON.stringify(b.configuration)).digest('hex').slice(0, 16);
        if (!storeConfigRecord(batchConfigHash, b.configuration, b.build, t)) { addMeta('configConflicts', 1); batchConfigHash = ''; }
      } else if (batchConfigHash && !loadConfigRecord(batchConfigHash)) {
        // Missing attachment is not a reason to lose the incident or link future unrelated data.
        addMeta('configMissing', 1); batchConfigHash = '';
      }
      let stored = 0, overflow = 0;
      /* #323 health figures: the reporting session counts once a day and build, then the routine counts of a new client
       * and the routine incidents of an older one (their counts, never an incident) */
      const day = Math.floor(t / DAY);
      const healthAdd = (metric: string, by: number): void => { if (by > 0) healthSql.add.run(day, b.build, metric, by); };
      if (Number(healthSql.session.run(day, b.build, b.session).changes)) healthAdd('sessions', 1);
      if (b.health) for (const k of HEALTH_FIELDS) healthAdd(k, b.health[k] || 0);
      /* #254 BGI-R31: one batch is one report of each incident it names, however many entries (caller chains, evidence
       * shapes) it sends for it: reports and environments count once per incident, a context once per incident and
       * context; occurrences, variants and evidence still count per entry */
      const seenReport = new Set<string>();
      const seenCtx = new Set<string>();
      for (const inc of b.incidents) {
        const routine = routineMetric(inc);
        if (routine) { healthAdd(routine, inc.n); continue; }
        const id = incidentId(inc);
        let r = row(id);
        let sampleUpdated = !r;
        if (!r) {
          if (!makeRoom()) { overflow++; addMeta('overflowIncidents', 1); continue; }
          const first = inc.cls === 'first';
          intakeSql.incidentInsert.run(id, inc.kind, inc.cls, inc.src, inc.fn, inc.text,
            JSON.stringify(inc.at), NORMALIZATION_VERSION, t, t, first ? componentOf(inc.src) : inc.cls === 'code' ? (DIAG_CODES[inc.src] || { component: 'other' }).component : 'other',
            first && (inc.privateFlag || looksPrivate(inc.text)) ? 1 : 0, b.build, inc.ctx);
          r = row(id);
          if (!r) continue;
        } else if (inc.cls === 'first' && (inc.privateFlag || looksPrivate(inc.text)) && !r.private_review) {
          intakeSql.markPrivate.run(id);
        }
        const firstInBatch = !seenReport.has(id);
        seenReport.add(id);
        const ctxKey = inc.ctx ? id + '\u0000' + inc.ctx : '';
        const newCtxInBatch = !!ctxKey && !seenCtx.has(ctxKey);
        if (newCtxInBatch) seenCtx.add(ctxKey);
        /* the evidence counts on its own signature (a merge or unmerge never moves it) ... */
        intakeSql.countIncident
          .run(t, inc.n, firstInBatch ? 1 : 0, bump(r.builds, b.build, inc.n), firstInBatch ? bump(r.envs, b.env, 1) : r.envs, newCtxInBatch ? bump(r.ctxs, inc.ctx, 1) : r.ctxs, id);
        /* #264 DCE-02 / DCE-18: other caller chains of the same fault or boundary are kept as variants */
        const variants = (inc.cls === 'first' || inc.cls === 'code') ? addVariant(r.variants, r.sample_at, inc.at, b.build, inc.ctx) : null;
        if (variants !== null) intakeSql.variants.run(variants, id);
        /* #264 DCE-18: upgrade historical stackless code row when a newer/equal build delivers a detection-site stack */
        if (inc.cls === 'code' && inc.at.length && r.sample_at === '[]' && compareBuilds(b.build, r.sample_build || '') >= 0) {
          intakeSql.upgradeStack
            .run(JSON.stringify(inc.at), b.build || r.sample_build, inc.ctx, id);
          sampleUpdated = true;
          r = row(id) || r;
        }
        /* #264 DCE-13 / DCE-R07 / DCE-15 / DCE-16 / DCE-R20b / DCE-18: registered code evidence + atomic per-episode metadata with provenance */
        if (inc.ev) intakeSql.evidence.run(addEvidence(r.evidence, inc.ev, b.build, inc.n, t, inc.ctx, b.revision), id);
        else if (inc.evOther && EVIDENCE[inc.src]) intakeSql.evidence.run(addEvidenceOther(r.evidence, inc.n), id);
        if (inc.errType || inc.stackTotal || inc.cause || inc.stackSample || inc.freezeSummary || inc.ops || inc.state || inc.decision || b.settings || batchConfigHash || b.schemaVersion >= 2) {
          let prevMeta: Record<string, unknown> = {};
          try { const p: unknown = JSON.parse(r.meta_json || '{}'); if (isRecord(p)) prevMeta = p; } catch (e) { prevMeta = {}; }
          const prevBuild = typeof prevMeta['metaBuild'] === 'string' ? prevMeta['metaBuild'] : '';
          const hasSnapshot = !!(inc.errType || inc.stackTotal || inc.cause || inc.stackSample || inc.freezeSummary || inc.ops || inc.state || inc.decision || b.settings || batchConfigHash);
          /* Do not let an older build overwrite a newer build's metadata snapshot, and keep richer snapshot fields when a v2/v3 ping has no extra snapshot */
          if (!prevBuild || (hasSnapshot && compareBuilds(b.build, prevBuild) >= 0)) {
            const nextMeta: Record<string, unknown> = hasSnapshot ? { metaBuild: b.build, schema: b.schemaVersion } : { ...prevMeta, schema: b.schemaVersion };
            if (sampleUpdated) {
              if (b.revision) nextMeta['sampleRevision'] = b.revision;
              else delete nextMeta['sampleRevision'];
            } else if (prevMeta['sampleRevision']) nextMeta['sampleRevision'] = prevMeta['sampleRevision'];
            if (hasSnapshot) {
              if (b.revision) nextMeta['metaRevision'] = b.revision;
              if (inc.ctx) nextMeta['metaCtx'] = inc.ctx;
              if (inc.at.length) nextMeta['metaAt'] = inc.at;
              if (inc.errType) nextMeta['errType'] = inc.errType;
              if (inc.stackTotal) nextMeta['stackTotal'] = inc.stackTotal;
              if (inc.cause) nextMeta['cause'] = inc.cause;
              if (inc.stackSample) nextMeta['stackSample'] = inc.stackSample;
              if (inc.freezeSummary) nextMeta['freezeSummary'] = inc.freezeSummary;
              if (inc.ops) nextMeta['ops'] = inc.ops;
              if (inc.state) nextMeta['state'] = inc.state;
              if (inc.decision) nextMeta['decision'] = inc.decision;
              if (b.settings) nextMeta['settings'] = b.settings;
              if (batchConfigHash) nextMeta['configHash'] = batchConfigHash;
            }
            intakeSql.metadata.run(JSON.stringify(nextMeta), id);
          } else if (sampleUpdated || (compareBuilds(b.build, prevBuild) >= 0 && prevMeta['schema'] !== b.schemaVersion)) {
            const updMeta: Record<string, unknown> = { ...prevMeta };
            if (compareBuilds(b.build, prevBuild) >= 0) updMeta['schema'] = b.schemaVersion;
            if (sampleUpdated) {
              if (b.revision) updMeta['sampleRevision'] = b.revision;
              else delete updMeta['sampleRevision'];
            }
            intakeSql.metadata.run(JSON.stringify(updMeta), id);
          }
        }
        /* ... the decisions are the canonical incident's (#254 BGI-R03) */
        const c = canonicalOf(r);
        let status = c.status, regressionBuild = c.regression_build;
        if (c.status === 'ignored' && !suppressed(c, b.build, t)) { status = 'triage'; audit(c.id, 'suppression-lifted', 'report of build ' + b.build); }
        /* a fixed incident (#254 BGI-R02): an older build is an old client (counted only), the fixed build itself
         * a possible failed fix, a newer build a possible regression; a regression stays one whatever arrives later */
        if (FIXED_STATUSES.indexOf(c.status) >= 0 && c.fixed_build) {
          const d = compareBuilds(b.build, c.fixed_build);
          if (d > 0) {
            status = 'regression'; regressionBuild = b.build;
            audit(c.id, 'regression', 'build ' + b.build + ' after fix ' + c.fixed_build);
          } else if (d === 0) {
            addMeta('fixedBuildAfterFix', inc.n);
            if (c.status !== 'failed-fix') { status = 'failed-fix'; audit(c.id, 'failed-fix', 'report of the fixed build ' + b.build); }
          } else addMeta('oldBuildAfterFix', inc.n);
        }
        if (status !== c.status || regressionBuild !== c.regression_build) {
          intakeSql.status.run(status, regressionBuild, c.id);
        }
        if (firstInBatch) {
          let seen = Number((intakeSql.sessionCount.get(id) as { n: number }).n);
          /* #254 BGI-R14: a full session list first lets go of the sessions outside the 24 h the threshold counts (kept
           * for the 48 h retention otherwise), so a continuing fault's new reporting sessions still count */
          if (seen >= SESSIONS_PER_INCIDENT) {
            seen -= Number(intakeSql.sessionExpire.run(id, t - DAY, b.session).changes);
          }
          if (seen < SESSIONS_PER_INCIDENT) {
            intakeSql.sessionUpsert.run(id, b.session, t);
          } else intakeSql.sessionRefresh.run(t, id, b.session);
        }
        stored++;
      }
      return { duplicate: false, stored, overflow };
    });
  }

  /** Why an incident is (or is not) a publishing candidate: deterministic rules, every reason shown. */
  function evaluate(r: IncidentRow, t = now()): { candidate: boolean; sessions24h: number; reasons: string[] } {
    /* a canonical counts the distinct sessions of its whole family */
    const sessions24h = Number((db.prepare(`SELECT COUNT(DISTINCT session) AS n FROM diag_sessions WHERE last_at >= ? AND
      incident IN (SELECT id FROM diag_incidents WHERE id = ? OR merged_into = ?)`).get(t - DAY, r.id, r.merged_into ? '\u0000' : r.id) as { n: number }).n);
    const reasons: string[] = [];
    if (r.cls !== 'first') reasons.push(r.cls === 'resource' ? 'failed resource (not a fault of the code)' : r.cls === 'ext' ? 'other origin (extension, user script or other site)' :
      r.cls === 'code' ? 'typed diagnostic code (' + (DIAG_CODES[r.src] || { category: '?' }).category + '): counts on the dashboard only' : 'no first-party source');
    if (r.kind === 'resource') reasons.push('resource');
    if (r.merged_into) reasons.push('merged into ' + r.merged_into);
    if (r.issue_number !== null) reasons.push('linked to #' + r.issue_number);
    if (r.status === 'ignored') reasons.push('suppressed: ' + (r.suppress_reason || '-'));
    if (r.status !== 'new' && r.status !== 'triage' && r.status !== 'ignored') reasons.push('status ' + r.status);
    if (r.private_review) reasons.push('possible security or privacy fault: private review only');
    if (sessions24h < sessionsNeeded) reasons.push(sessions24h + ' of ' + sessionsNeeded + ' reporting sessions in 24 h');
    return { candidate: reasons.length === 0, sessions24h, reasons };
  }

  function sampleSatisfiesContract(src: string, ev: Evidence): boolean {
    const req = REQUIRED_EVIDENCE[src];
    if (!req) return true;
    return req.every(k => ev[k] !== undefined);
  }
  function evidenceView(r: IncidentRow, fam: readonly IncidentRow[] = []): { evidence: EvidenceSample[]; evidenceOther: number; evidenceMissing: number; evidenceIncomplete: number; evidenceState: string } {
    const allRows = [r, ...fam];
    const mergedSamples: EvidenceSample[] = [];
    let other = 0, totalOccurrences = 0;
    for (const item of allRows) {
      totalOccurrences += item.occurrences;
      const st = parseEvidence(item.evidence);
      other += st.other;
      for (const s of st.samples) {
        const shape = evidenceShape(s.ev);
        const existing = mergedSamples.find(x => evidenceShape(x.ev) === shape);
        if (existing) {
          existing.n += s.n;
          if (s.last >= existing.last) {
            existing.ev = s.ev; existing.build = s.build; existing.last = s.last;
            if (s.ctx) existing.ctx = s.ctx; else delete existing.ctx;
            if (s.revision) existing.revision = s.revision; else delete existing.revision;
          }
          existing.first = Math.min(existing.first, s.first);
          mergeSampleStats(existing, s);
        } else if (mergedSamples.length < EVIDENCE_MAX) {
          mergedSamples.push(cloneSample(s));
        } else {
          other += s.n;
        }
      }
    }
    const counted = mergedSamples.reduce((a, s) => a + s.n, 0) + other;
    const missing = Math.max(0, totalOccurrences - counted);
    const incomplete = mergedSamples.reduce((a, s) => a + (sampleSatisfiesContract(r.src, s.ev) ? 0 : s.n), 0);
    const registered = r.cls === 'code' && !!EVIDENCE[r.src];
    return {
      evidence: mergedSamples, evidenceOther: other, evidenceMissing: missing, evidenceIncomplete: incomplete,
      evidenceState: !registered ? '' : (!mergedSamples.length && !other) ? 'symptom-only' : (missing > 0 || incomplete > 0) ? 'partial' : other > 0 ? 'truncated' : 'complete'
    };
  }
  function parseIncidentMeta(json: string | undefined): {
    errType: string; stackTotal: number; cause: string[]; ops: string[]; stateDto: StateDto | null; decision: DecisionDto | null;
    settings: CleanSettingsSnapshot | null; stackSample: CleanStackSample | null; freezeSummary: CleanFreezeSummary | null; configHash: string;
    metaBuild: string; metaContext: string; metaAt: string[]; schema: number; sampleRevision: string; metaRevision: string;
  } {
    let errType = '', stackTotal = 0, cause: string[] = [], ops: string[] = [], stateDto: StateDto | null = null, decision: DecisionDto | null = null;
    let settings: CleanSettingsSnapshot | null = null, stackSample: CleanStackSample | null = null, freezeSummary: CleanFreezeSummary | null = null, configHash = '';
    let metaBuild = '', metaContext = '', metaAt: string[] = [], schema = 0, sampleRevision = '', metaRevision = '';
    try {
      const p: unknown = JSON.parse(json || '{}');
      if (isRecord(p)) {
        if (typeof p['schema'] === 'number') schema = p['schema'];
        if (typeof p['metaBuild'] === 'string') metaBuild = p['metaBuild'];
        if (typeof p['metaCtx'] === 'string') metaContext = p['metaCtx'];
        if (Array.isArray(p['metaAt'])) metaAt = (p['metaAt'] as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, MAX_FRAMES);
        if (typeof p['errType'] === 'string') errType = p['errType'];
        if (typeof p['stackTotal'] === 'number') stackTotal = p['stackTotal'];
        if (Array.isArray(p['cause'])) cause = (p['cause'] as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 2);
        if (isRecord(p['stackSample']) && typeof p['stackSample']['kind'] === 'string') stackSample = p['stackSample'] as unknown as CleanStackSample;
        if (isRecord(p['freezeSummary']) && typeof p['freezeSummary']['confidence'] === 'string') freezeSummary = p['freezeSummary'] as unknown as CleanFreezeSummary;
        if (typeof p['configHash'] === 'string') configHash = p['configHash'];
        if (Array.isArray(p['ops'])) ops = (p['ops'] as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 12);
        if (isRecord(p['state'])) stateDto = p['state'] as StateDto;
        if (isRecord(p['decision'])) decision = p['decision'] as DecisionDto;
        if (isRecord(p['settings']) && isRecord(p['settings']['effective'])) settings = p['settings'] as unknown as CleanSettingsSnapshot;
        if (typeof p['sampleRevision'] === 'string' && /^[0-9a-f]{64}$/.test(p['sampleRevision'])) sampleRevision = p['sampleRevision'];
        if (typeof p['metaRevision'] === 'string' && /^[0-9a-f]{64}$/.test(p['metaRevision'])) metaRevision = p['metaRevision'];
      }
    } catch (e) { /* invalid meta json */ }
    return { errType, stackTotal, cause, ops, stateDto, decision, settings, stackSample, freezeSummary, configHash, metaBuild, metaContext, metaAt, schema, sampleRevision, metaRevision };
  }
  function view(r: IncidentRow, t = now()) {
    const ev = evaluate(r, t);
    const pub = pubRow(r.id);
    /* a canonical shows its family's totals: its own evidence and every member's (#254 BGI-R03, #264 DCE-R14) */
    const fam = r.merged_into ? [] : members(r.id);
    let occurrences = r.occurrences, reports = r.reports, firstSeen = r.first_seen, lastSeen = r.last_seen;
    const builds = parseMap(r.builds), envs = parseMap(r.envs), ctxs = parseMap(r.ctxs);
    const variants = parseVariants(r.variants);
    for (const m of fam) {
      occurrences += m.occurrences; reports += m.reports;
      firstSeen = Math.min(firstSeen, m.first_seen); lastSeen = Math.max(lastSeen, m.last_seen);
      const mb = parseMap(m.builds), me = parseMap(m.envs), mc = parseMap(m.ctxs);
      for (const k of Object.keys(mb)) builds[k] = (builds[k] || 0) + (mb[k] || 0);
      for (const k of Object.keys(me)) envs[k] = (envs[k] || 0) + (me[k] || 0);
      for (const k of Object.keys(mc)) ctxs[k] = (ctxs[k] || 0) + (mc[k] || 0);
      for (const mv of parseVariants(m.variants)) if (variants.length < VARIANTS_MAX) variants.push(mv);
    }
    const at = JSON.parse(r.sample_at) as string[];
    const metaInfo = parseIncidentMeta(r.meta_json);
    const cached = r.sample_build ? releaseCache.get(releaseKey(r.sample_build, metaInfo.sampleRevision)) : undefined;
    const releaseCommit = cached && cached.sha ? cached.sha : '';
    const places = cached && releaseCommit && (r.cls === 'first' || r.cls === 'code') && at.length ? cachedPlacesFor(cached, at) : [];
    const sourceMapping = r.cls === 'code'
      ? (releaseCommit && (places.some(p => !!p.module) || (at[0] && !BUNDLE_FILE.test((at[0] || '').split(':')[0] || '')))
        ? 'verified-release'
        : PRODUCERS[r.src] ? (releaseCommit ? 'verified-release' : 'registered-producer') : 'unverified')
      : r.cls !== 'first' ? 'not-applicable'
      : !releaseCommit ? 'unverified'
      : places.some(p => !!p.module) || (at[0] && !BUNDLE_FILE.test((at[0] || '').split(':')[0] || '')) ? 'verified' : 'unverified';
    const configuration = metaInfo.configHash ? loadConfigRecord(metaInfo.configHash) : null;
    const settingsSnap = metaInfo.settings || (configuration ? configuration.settings : null);
    const hasMeta = !!(metaInfo.errType || metaInfo.stackTotal || metaInfo.cause.length || metaInfo.stackSample || metaInfo.freezeSummary || metaInfo.ops.length || metaInfo.stateDto || metaInfo.decision || settingsSnap || metaInfo.configHash);
    const reportSchema = metaInfo.schema || (hasMeta ? 2 : 1);
    const metaBuild = hasMeta ? (metaInfo.metaBuild || r.sample_build || '') : '';
    // Modern snapshots carry their own provenance. Missing values are not evidence
    // that the first sample's context or stack belonged to the snapshot.
    const legacyMeta = !metaInfo.metaBuild && !metaInfo.metaRevision;
    const metaContext = hasMeta ? (metaInfo.metaContext || (legacyMeta ? r.sample_ctx || '' : '')) : '';
    const metaAt = hasMeta ? (metaInfo.metaAt.length ? metaInfo.metaAt : (legacyMeta ? at : [])) : [];
    const metaSameBuildDiffRev = !!(metaBuild && r.sample_build && metaBuild === r.sample_build && metaInfo.metaRevision !== metaInfo.sampleRevision);
    const metaCrossBuild = !!(metaBuild && r.sample_build && (metaBuild !== r.sample_build || metaInfo.metaRevision !== metaInfo.sampleRevision));
    const stackSample = metaInfo.stackSample;
    const metaCached = releaseCache.get(releaseKey(metaBuild || r.sample_build || '', metaInfo.metaRevision));
    const stackSamplePlaces = metaCached && metaCached.sha && stackSample ? {
      exception: stackSample.exceptionFrames && stackSample.exceptionFrames.length ? cachedPlacesFor(metaCached, stackSample.exceptionFrames) : [],
      detector: stackSample.detectorFrames && stackSample.detectorFrames.length ? cachedPlacesFor(metaCached, stackSample.detectorFrames) : [],
      asyncOrigin: stackSample.asyncOriginFrames && stackSample.asyncOriginFrames.length ? cachedPlacesFor(metaCached, stackSample.asyncOriginFrames) : [],
      cause: stackSample.causeFrames && stackSample.causeFrames.length ? stackSample.causeFrames.map(cf => cachedPlacesFor(metaCached, cf)) : []
    } : null;
    const freezeScopePlaces = metaCached && metaCached.sha && metaInfo.freezeSummary
      ? cachedPlacesFor(metaCached, (metaInfo.freezeSummary.topScopes || []).map(sc => sc.measurementFrame || '').filter(Boolean)) : [];
    const evView = evidenceView(r, fam);
    const dec = metaInfo.decision;
    const crossNote = metaSameBuildDiffRev
      ? ' [same build ' + metaBuild + ', different source revision: first ' + (metaInfo.sampleRevision ? metaInfo.sampleRevision.slice(0, 8) : 'unverified') + ' vs snapshot ' + (metaInfo.metaRevision ? metaInfo.metaRevision.slice(0, 8) : 'unverified') + ']'
      : metaCrossBuild ? ' [snapshot build ' + metaBuild + ' vs first sample ' + r.sample_build + ']' : '';
    const differential = dec && dec['saved'] !== undefined && dec['effective'] !== undefined && dec['saved'] !== dec['effective']
      ? 'setting divergence: ' + String(dec['settingKey'] || '?') + ' saved=' + String(dec['saved']) + ' vs effective=' + String(dec['effective']) + (dec['override'] ? ' (override: ' + String(dec['override']) + ')' : '') + crossNote
      : metaSameBuildDiffRev
        ? 'same build (' + metaBuild + '), different source revision (first ' + (metaInfo.sampleRevision ? metaInfo.sampleRevision.slice(0, 8) : 'unverified') + ' vs snapshot ' + (metaInfo.metaRevision ? metaInfo.metaRevision.slice(0, 8) : 'unverified') + '); not a healthy/failed comparison'
        : metaCrossBuild
          ? 'cross-build metadata: first sample ' + r.sample_build + ' vs snapshot build ' + metaBuild
          : variants.length > 0 && variants[0] && variants[0].build && r.sample_build && variants[0].build !== r.sample_build
            ? 'cross-build variants: primary build ' + r.sample_build + ' vs variant build ' + variants[0].build
            : 'unavailable (no paired healthy baseline)';
    const stackRefLen = metaInfo.metaAt.length || (metaBuild === (r.sample_build || '') ? at.length : 0);
    const stDto = metaInfo.stateDto;
    const stNonMain = !!(stDto && stDto['subject'] && ['unit', 'spectator', 'fullmap', 'relay'].indexOf(stDto['subject']) >= 0);
    const qualityStack = stackSample
      ? (stackSample.kind === 'unavailable'
        ? (stackSample.unavailableReason ? 'unavailable-' + stackSample.unavailableReason : 'unavailable')
        : stackSample.kind === 'detection-site' ? 'detection-site'
        : ((stackSample.exceptionFrames && stackSample.exceptionTotal && stackSample.exceptionTotal > stackSample.exceptionFrames.length) ? 'truncated' : 'observed'))
      : (r.cls !== 'first' && r.cls !== 'code') ? 'unsupported'
        : (r.cls === 'code' && r.src === 'perf.long-task') ? 'unavailable-longtask-api'
        : !at.length ? 'missing'
        : (r.cls === 'first' && stackRefLen > 0 && metaInfo.stackTotal > stackRefLen) ? 'truncated'
        : 'observed';
    const assetId = r.cls === 'resource' ? r.fn.split(':')[1] || '' : '';
    const resourceAsset = Object.prototype.hasOwnProperty.call(RESOURCE_ASSETS, assetId) ? RESOURCE_ASSETS[assetId] || '' : '';
    const resourcePolicy = resourcePolicyOf(assetId);
    const ctxKeys = Object.keys(ctxs);
    const stageRe = /(?:^|,)stage=((?:preload|modulepreload|stylesheet|script|img|audio|video|source|iframe|other)-(?:online|offline|unknown))(?:,|$)/;
    const byRe = /(?:^|,)by=([^,]+)(?:,|$)/;
    /* #278: never attach another context's network/loader evidence to the retained sample.
     * Keep the existing incident signature and show the bounded set of observed stages separately.
     * Context counts are reports, not a count of individual resource failures. */
    const resourceStage = r.cls === 'resource' ? stageRe.exec(r.sample_ctx || '')?.[1] || '' : '';
    const resourceStages = r.cls === 'resource' ? Array.from(new Set([resourceStage, ...ctxKeys.map(k => stageRe.exec(k)?.[1] || '')].filter(Boolean))).sort() : [];
    const resourceBy = r.cls === 'resource' ? byRe.exec(r.sample_ctx || '')?.[1] || '' : '';
    const offlineHint = /-offline$/.test(resourceStage) ? ' First sample: navigator.onLine was false, not proof of a missing server file.' : '';
    const mixedHint = resourceStages.length > 1 ? ' Multiple loader/network contexts were observed; inspect the retained contexts separately.' : !resourceStage && resourceStages.length ? ' Loader/network evidence exists in another retained context, not in the first sample.' : '';
    const resourceFinding = resourceAsset
      ? (resourcePolicy === 'optional' ? 'A registered static resource failed to load (optional in the current registry); this does not establish HTTP status, release-specific fallback or a gameplay defect.' + offlineHint
        : resourcePolicy === 'recoverable' ? 'A registered vendor resource failed to load (recoverable in the current registry); this does not establish HTTP status, release-specific recovery or a gameplay defect.' + offlineHint
        : 'A registered static resource failed to load (required in the current registry); this does not establish HTTP status or a gameplay defect until reproduced.' + offlineHint)
      : r.src === 'img'
        ? (resourceBy === 'host-first-party'
            ? 'A first-party <img> asset failed to load (' + (r.fn || 'img') + ', by=host-first-party)' + (resourceStage ? ' [' + resourceStage + ']' : '') + '.' + offlineHint
            : 'An external or user-configured <img> failed to load' + (resourceBy ? ' (by=' + resourceBy + ')' : '') + (resourceStage ? ' [' + resourceStage + ']' : '') + ', typically an unreachable/blocked avatar or custom skin URL.' + offlineHint)
      : r.src === 'script'
        ? 'An external or unregistered <script> resource failed to load' + (resourceBy ? ' (by=' + resourceBy + ')' : '') + (resourceStage ? ' [' + resourceStage + ']' : '') + '.' + offlineHint
      : 'A resource error was observed; the resource identity is unavailable.' + (resourceStage ? ' [' + resourceStage + ']' : '') + offlineHint;
    const extLead: ActionableLead | null = r.cls === 'ext' ? {
      status: 'observed-boundary',
      finding: r.src === 'extension'
        ? 'A runtime error originated inside a browser extension script (isolated from first-party Legend Mod code). Extension scripts carry no first-party stack frames.'
        : r.src === 'other-origin'
          ? 'A cross-origin runtime error ("Script error.") was reported without CORS stack details.'
          : 'An external-origin runtime error (' + r.src + ') occurred outside first-party Legend Mod scripts.',
      next: r.src === 'extension'
        ? 'Confirm third-party/extension errors remain isolated from Legend Mod frames; no client fix required unless a DOM conflict reproduces.'
        : 'Check external script tags for crossorigin/CORS headers or third-party script blockers.'
    } : null;
    const lead: ActionableLead = r.cls === 'resource' ? {
      status: 'observed-boundary',
      finding: resourceFinding + mixedHint,
      next: resourceAsset
        ? 'Inspect the registered ' + (resourcePolicy || 'static') + ' asset at the matching release and the observed loader stage.'
        : r.src === 'img'
          ? 'Inspect the failing <img> context (' + (resourceBy || r.fn || 'external') + ') and image proxy/CORS fallback handling.'
          : 'Reproduce with a current collector and check the resource category and loader evidence.'
    } : extLead || actionableLead(r.src, evView.evidenceState, evView.evidence, stackSample, metaInfo.freezeSummary);
    const metaPin = (metaCached && metaCached.sha) || '';
    const metaSourceMapping = r.cls === 'resource' ? 'not-applicable'
      : !metaPin ? 'unverified'
      : (freezeScopePlaces.some(p => p.artifactVerified) || !!stackSamplePlaces?.exception.some(p => p.artifactVerified) || !!stackSamplePlaces?.detector.some(p => p.artifactVerified))
        ? 'artifact-verified' : 'version-only-unverified';
    const quality = {
      message: r.cls !== 'first' ? 'omitted-class' : r.text === '[redacted]' ? 'redacted' : r.text ? 'observed' : 'missing',
      stack: qualityStack,
      evidence: !evView.evidenceState ? 'not-applicable' : evView.evidenceState === 'complete' ? 'observed' : evView.evidenceState,
      stateDto: !stDto ? (r.cls === 'resource' ? 'not-applicable' : 'missing') : (stNonMain && stDto['scope'] !== 'affected-owner' ? 'main-summary' : 'observed'),
      decision: dec ? 'observed' : r.cls === 'resource' ? 'not-applicable' : 'missing',
      sourceMap: r.cls === 'resource' ? 'not-applicable' : places.some(p => p.artifactVerified) || freezeScopePlaces.some(p => p.artifactVerified) || !!stackSamplePlaces?.exception.some(p => p.artifactVerified) ? 'artifact-verified' : releaseCommit ? 'version-only-unverified' : sourceMapping
    };
    return {
      id: r.id, kind: r.kind, cls: r.cls, src: r.src, fn: r.fn, text: r.text, at,
      sampleBuild: r.sample_build, releaseCommit, places, sourceMapping,
      sampleRevision: metaInfo.sampleRevision, metaRevision: metaInfo.metaRevision,
      metaReleaseCommit: metaPin, metaSourceMapping, freezeScopePlaces,
      sampleContext: r.sample_ctx || '', contexts: ctxs, variants,
      errType: metaInfo.errType, stackTotal: metaInfo.stackTotal, cause: metaInfo.cause, stackSample, stackSamplePlaces,
      freezeSummary: metaInfo.freezeSummary, ops: metaInfo.ops, stateDto: metaInfo.stateDto, decision: dec,
      settings: settingsSnap, configHash: metaInfo.configHash, configuration,
      metaBuild, metaContext, metaAt, reportSchema, serverSchemaVersion: SCHEMA_VERSION,
      quality, differential, lead, resourceAsset, resourcePolicy, resourceStage, resourceStages,
      expected: (EXPECT[r.src] || ['', ''])[0], observed: (EXPECT[r.src] || ['', ''])[1],
      /* #264 DCE-13 / DCE-R14: the registered call site, family evidence samples and completeness contract */
      producer: r.cls === 'code' ? PRODUCERS[r.src] || '' : '', ...evView,
      normalization: r.norm_version, firstSeen, lastSeen, occurrences, reports,
      ownOccurrences: r.occurrences, ownReports: r.reports, members: fam.length, memberIds: fam.slice(0, 20).map(m => m.id),
      reportingSessions24h: ev.sessions24h, builds, environments: envs, status: r.status,
      component: r.component, severity: r.severity, privateReview: !!r.private_review, issue: r.issue_number, fixedBuild: r.fixed_build,
      regressionBuild: r.regression_build, suppressUntil: r.suppress_until, suppressReason: r.suppress_reason, suppressBuild: r.suppress_build,
      mergedInto: r.merged_into, candidate: ev.candidate, reasons: ev.reasons, publish: pub ? pub.state : ''
    };
  }

  function summary() {
    const n = (sql: string, ...p: unknown[]): number => Number((db.prepare(sql).get(...p) as { n: number }).n);
    const rejectedReasons: Record<string, number> = {};
    for (const row of db.prepare("SELECT name, value FROM diag_meta WHERE name LIKE 'rejectedReason.%' AND value > 0 ORDER BY value DESC LIMIT 30").all() as Array<{ name: string; value: number }>) {
      rejectedReasons[row.name.slice('rejectedReason.'.length)] = Number(row.value) || 0;
    }
    return {
      events: meta('events'), batches: meta('batches'), duplicateBatches: meta('duplicateBatches'), rejected: meta('rejected'), rejectedReasons,
      rateLimited: meta('rateLimited'), clientDropped: meta('clientDropped'), overflowIncidents: meta('overflowIncidents'),
      configConflicts: meta('configConflicts'), configMissing: meta('configMissing'),
      oldBuildAfterFix: meta('oldBuildAfterFix'), fixedBuildAfterFix: meta('fixedBuildAfterFix'), incidents: n('SELECT COUNT(*) AS n FROM diag_incidents'),
      /* #254 BGI-R13/R17: the incidents with a GitHub issue (the Bugs page's counts are the whole store's, not its
       * list's) and the incidents a full store let go */
      linked: n('SELECT COUNT(*) AS n FROM diag_incidents WHERE issue_number IS NOT NULL'), evictedIncidents: meta('evictedIncidents'),
      published: n("SELECT COUNT(*) AS n FROM diag_publish WHERE state = 'done'"), suppressed: n("SELECT COUNT(*) AS n FROM diag_incidents WHERE status = 'ignored'"),
      publisherPaused: !!meta('publisherPaused'), mode: opts.autoPublish ? 'auto' : 'review', writesToday: meta('writesToday'),
      /* the stored rows of every table: the retention bounds made visible */
      rows: {
        incidents: n('SELECT COUNT(*) AS n FROM diag_incidents'), sessions: n('SELECT COUNT(*) AS n FROM diag_sessions'),
        batches: n('SELECT COUNT(*) AS n FROM diag_batches'), audit: n('SELECT COUNT(*) AS n FROM diag_audit'), publish: n('SELECT COUNT(*) AS n FROM diag_publish')
      }
    };
  }

  /** Delete (the Monitor's Bugs page, #254 owner 2026-12-15): the incident leaves the active records with its
   *  reporting sessions and its queue row; its members stay (each its own incident again); its GitHub issue,
   *  every other incident and the batch ids (the duplicate test) stay; one audit row. A create whose answer is not
   *  known yet is never cut off: the delete waits for its reconciliation (409). A new report of the same fault
   *  is collected again as a new incident, and a later create finds an earlier issue by its marker first. */
  function remove(r: IncidentRow): DiagResponse {
    return inTransaction(db, (): DiagResponse => {
      const p = pubRow(r.id);
      if (p && (p.state === 'uncertain' || p.state === 'reconcile')) return { status: 409, body: { error: 'a GitHub create is not confirmed yet', code: 'pending' } };
      const moved = Number(db.prepare("UPDATE diag_incidents SET merged_into = '' WHERE merged_into = ?").run(r.id).changes);
      db.prepare('DELETE FROM diag_sessions WHERE incident = ?').run(r.id);
      db.prepare('DELETE FROM diag_publish WHERE incident = ?').run(r.id);
      db.prepare('DELETE FROM diag_incidents WHERE id = ?').run(r.id);
      audit(r.id, 'delete', [r.issue_number !== null ? 'issue #' + r.issue_number + ' stays' : '', moved ? moved + ' members kept' : ''].filter(Boolean).join(', '));
      return { status: 200, body: { deleted: r.id } };
    });
  }

  /** Admin actions, each with an audit row; evidence and counts are never deleted by them (only by delete). */
  function act(id: string, body: Record<string, unknown>): DiagResponse {
    const r = row(id);
    if (!r) return { status: 404, body: { error: 'no such incident', code: 'gone' } };
    const action = body['action'];
    if (typeof action !== 'string' || ACTIONS.indexOf(action) < 0) return { status: 400, body: { error: 'action' } };
    if (action === 'delete') return remove(r);
    const reason = typeof body['reason'] === 'string' ? (body['reason'] as string).replace(/[^\x20-\x7e]/g, '').slice(0, 200) : '';
    const build = typeof body['build'] === 'string' && /^\d{1,2}\.\d{1,4}(\.\d{1,4})?$/.test(body['build'] as string) ? body['build'] as string : '';
    const issue = Number(body['issue']);
    const t = now();
    return inTransaction(db, (): DiagResponse => {
      switch (action) {
        case 'approve': {
          if (r.private_review) return { status: 409, body: { error: 'private review only: never published automatically' } };
          if (r.issue_number !== null) return { status: 409, body: { error: 'already linked' } };
          if (r.merged_into) return { status: 409, body: { error: 'merged into ' + r.merged_into, code: 'merged' } };
          if (PUBLISHABLE_STATUSES.indexOf(r.status) < 0) return { status: 409, body: { error: 'status ' + r.status + ': reopen it first' } };
          const p = pubRow(id);
          /* stuck may be approved again (an admin looked): the publisher still searches the marker first */
          if (p && (p.state === 'uncertain' || p.state === 'reconcile')) return { status: 409, body: { error: 'an earlier create is not reconciled yet' } };
          db.prepare("INSERT INTO diag_publish(incident, state, at) VALUES (?, 'approved', ?) ON CONFLICT(incident) DO UPDATE SET state = 'approved', at = excluded.at, attempts = 0").run(id, t);
          db.prepare("UPDATE diag_incidents SET status = 'triage' WHERE id = ? AND status = 'new'").run(id);
          break;
        }
        case 'link':
          if (!Number.isInteger(issue) || issue < 1) return { status: 400, body: { error: 'issue' } };
          retireQueued(id, 'linked to #' + issue);
          db.prepare("UPDATE diag_incidents SET issue_number = ?, status = 'reported' WHERE id = ?").run(issue, id);
          /* a create of unknown outcome stays reconcile-only (its own row); otherwise the link is the row */
          db.prepare("INSERT INTO diag_publish(incident, state, issue_number, at) VALUES (?, 'linked', ?, ?) ON CONFLICT(incident) DO UPDATE SET state = 'linked', issue_number = excluded.issue_number WHERE state <> 'reconcile'").run(id, issue, t);
          break;
        case 'unlink':
          db.prepare("UPDATE diag_incidents SET issue_number = NULL, status = 'triage' WHERE id = ?").run(id);
          db.prepare("DELETE FROM diag_publish WHERE incident = ? AND state NOT IN ('uncertain', 'reconcile')").run(id);
          break;
        case 'ignore': {
          const days = Number(body['days']);
          const until = Number.isFinite(days) && days > 0 && days <= 365 ? t + days * DAY : t + 30 * DAY;
          if (!reason) return { status: 400, body: { error: 'a suppression needs a reason' } };
          retireQueued(id, 'ignored');
          db.prepare("UPDATE diag_incidents SET status = 'ignored', suppress_until = ?, suppress_reason = ?, suppress_build = ? WHERE id = ?").run(until, reason, build, id);
          break;
        }
        case 'unignore':
        case 'reopen':
          /* an earlier approval is not restored: publishing needs a new approval */
          db.prepare("UPDATE diag_incidents SET status = 'triage', suppress_until = NULL, suppress_reason = '', suppress_build = '' WHERE id = ?").run(id);
          break;
        case 'resolve':
          if (!build) return { status: 400, body: { error: 'the fixed build is needed' } };
          retireQueued(id, 'resolved in ' + build);
          db.prepare("UPDATE diag_incidents SET status = 'resolved', fixed_build = ?, regression_build = '' WHERE id = ?").run(build, id);
          break;
        case 'merge': {
          const into = typeof body['into'] === 'string' ? body['into'] as string : '';
          const target = into && into !== id ? row(into) : undefined;
          /* one level, no cycle: the target is a canonical incident (#254 BGI-R03) */
          if (!target || target.merged_into) return { status: 400, body: { error: 'into' } };
          retireQueued(id, 'merged into ' + into);
          db.prepare('UPDATE diag_incidents SET merged_into = ? WHERE id = ?').run(into, id);
          /* its own members follow it to the new canonical (the family stays one level) */
          for (const m of members(id)) {
            db.prepare('UPDATE diag_incidents SET merged_into = ? WHERE id = ?').run(into, m.id);
            audit(m.id, 'merge', 'moved with ' + id + ' into ' + into);
          }
          /* a private review survives the merge: the family is private (fail closed) */
          if (r.private_review && !target.private_review) {
            db.prepare('UPDATE diag_incidents SET private_review = 1 WHERE id = ?').run(into);
            retireQueued(into, 'a private incident merged in');
            audit(into, 'private-review', 'merged from ' + id);
          }
          break;
        }
        case 'unmerge':
          db.prepare("UPDATE diag_incidents SET merged_into = '' WHERE id = ?").run(id);
          break;
        case 'reclassify': {
          const c = body['component'], s = body['severity'];
          if ((c !== undefined && (typeof c !== 'string' || COMPONENTS.indexOf(c) < 0)) || (s !== undefined && (typeof s !== 'string' || SEVERITIES.indexOf(s) < 0))) return { status: 400, body: { error: 'component or severity' } };
          if (typeof c === 'string') db.prepare('UPDATE diag_incidents SET component = ? WHERE id = ?').run(c, id);
          if (typeof s === 'string') db.prepare('UPDATE diag_incidents SET severity = ? WHERE id = ?').run(s, id);
          break;
        }
      }
      audit(id, action, [reason, build, Number.isInteger(issue) ? '#' + issue : '', typeof body['into'] === 'string' ? 'into ' + String(body['into']).slice(0, 20) : ''].filter(Boolean).join(' '));
      const after = row(id);
      return { status: 200, body: after ? view(after) : {} };
    });
  }

  /* the class of an incident in words (the issue states what kind of evidence it is: #264 DCE-04) */
  function classWords(r: IncidentRow): string {
    if (r.cls === 'first') return 'first-party error in a Legend Mod script';
    if (r.cls === 'code') return 'typed diagnostic code (a counted event at a Legend Mod boundary; no message or stack)';
    if (r.cls === 'resource') return 'a file that did not load (registered static identity when available; the address is never collected)';
    if (r.cls === 'ext') return 'error from another origin (' + r.src + '; no message is collected)';
    return 'error of no known source (no message is collected)';
  }
  function issueTitle(r: IncidentRow): string {
    if (r.cls === 'code') return '[auto] ' + r.component + ': ' + r.src + (r.fn ? ' (' + r.fn + ')' : '');
    if (r.cls === 'resource') return '[auto] ' + r.component + ': a file did not load (' + r.src + (r.fn ? ', ' + r.fn : '') + ')';
    if (r.cls !== 'first') return '[auto] ' + r.component + ': ' + (r.kind === 'rejection' ? 'unhandled rejection' : 'error') + ' from ' + (r.cls === 'ext' ? r.src : 'an unknown source');
    return '[auto] ' + r.component + ': ' + (r.kind === 'rejection' ? 'unhandled rejection' : 'error') + ' in ' + r.src + (r.fn ? ' (' + r.fn + ')' : '');
  }
  /** The issue body: every piece of evidence the incident has, one row per field, "not available" where the reports
   *  carry none (#264 DCE-04, owner 2026-12-15: "as many things as possible"). Only fixed words, counts, builds and
   *  first-party paths the intake checked: never an address, nick, IP or chat. */
  function issueBody(r: IncidentRow, marker: string, sha = '', places: readonly FramePlace[] = []): string {
    const v = view(r);
    const NA = 'not available';
    const field = (label: string, value: string): string => '| ' + label + ' | ' + (value ? value : NA) + ' |';
    const builds = Object.keys(v.builds).sort(compareBuilds);
    const first = r.cls === 'first';
    const top = first ? /^([^:]+):(\d+)(?::(\d+))?/.exec(v.at[0] || '') : null;
    const pin = /^[0-9a-f]{40}$/.test(sha) ? sha : '';
    const ctxOf = (key: string): string => { const m = new RegExp('(?:^|,)' + key + '=([^,]+)').exec(r.sample_ctx || ''); return m ? m[1] || '' : ''; };
    const linkOf = (frame: string): string => { const m = /^([^:]+):(\d+)/.exec(frame); return pin && m ? 'https://github.com/' + ISSUE_REPOSITORY + '/blob/' + pin + '/' + m[1] + '#L' + m[2] : ''; };
    const fileLink = (p: string): string => pin && p ? 'https://github.com/' + ISSUE_REPOSITORY + '/blob/' + pin + '/' + p : '';
    /* #264 DCE-02: the top frame's places at the release (a core bundle frame through that bundle's map) */
    const place0 = places.length && places[0] && places[0].frame === v.at[0] ? places[0] : null;
    const bundled = !!top && BUNDLE_FILE.test(top[1] || '');
    const mapping = !first ? '' : !pin ? NA + ' (the release commit was not resolved: nothing is mapped against another commit)'
      : bundled ? (place0 && place0.module ? 'verified: the frames of core bundle files are mapped with that bundle\'s own source map at the release commit (' + codeSafe(top ? top[1] || '' : '') + '.map)'
        : NA + ' (the bundle\'s source map of the release could not be read, does not name this file, or the frame has no column)')
        : 'none needed: the frame names the module\'s built file itself';
    const moduleAt = !first ? '' : place0 && place0.module ? codeSafe(place0.module) + (fileLink(place0.module.split(':')[0] || '') ? ' (' + linkOf(place0.module) + ')' : '')
      : top && !bundled ? codeSafe(top[0]) : '';
    const tsHasLine = !!(place0 && place0.ts && /:\d+(?::\d+)?$/.test(place0.ts));
    const tsFile = place0 && place0.ts ? place0.ts.replace(/:(\d+(?::\d+)?)$/, '') : '';
    const tsAt = !(first || r.cls === 'code') ? '' : place0 && place0.ts
      ? (tsHasLine ? codeSafe(place0.ts) + ' (' + linkOf(place0.ts) + ')' : codeSafe(place0.ts) + ' (' + fileLink(tsFile) + '); TypeScript line ' + NA + ': release build omitted TS line map')
      : NA + (pin ? ' (no registered .ts source for this file at the release)' : '');
    const contexts = Object.keys(v.contexts).sort((a, b) => (v.contexts[b] || 0) - (v.contexts[a] || 0)).slice(0, 5).map(k => codeSafe(k) + ': ' + (v.contexts[k] || 0)).join('; ');
    const sample = r.sample_build || '';
    const versionSearch = sample ? 'https://github.com/' + ISSUE_REPOSITORY + '/search?q=%22Version+' + encodeURIComponent(sample) + '%22&type=commits' : '';
    const envs = Object.keys(v.environments).sort((a, b) => (v.environments[b] || 0) - (v.environments[a] || 0)).slice(0, 5)
      .map(k => codeSafe(k) + ': ' + (v.environments[k] || 0)).join(', ');
    const code = r.cls === 'code' ? DIAG_CODES[r.src] : undefined;
    /* #264 DCE-13: the newest evidence sample, and every sample as one line */
    const lastEv = v.evidence.slice().sort((a, b) => b.last - a.last)[0]?.ev;
    const evidenceRows = v.evidenceState ? [
      '',
      '### Evidence of the failure (per distinct episode)',
      'Evidence: ' + (v.evidenceState === 'complete' ? 'complete for this code\'s contract'
        : v.evidenceState === 'truncated' ? 'truncated (all occurrences accounted for, ' + v.evidenceOther + ' overflow shape(s) omitted beyond ' + EVIDENCE_MAX + ')'
        : v.evidenceState === 'partial' ? 'partial (' + (v.evidenceMissing ? v.evidenceMissing + ' missing' : '') + (v.evidenceMissing && v.evidenceIncomplete ? ', ' : '') + (v.evidenceIncomplete ? v.evidenceIncomplete + ' missing required contract fields' : '') + ')'
        : 'symptom only: these reports came from builds that sent no evidence (it cannot be rebuilt afterwards)') + '. Values are client data; a probable cause is never confirmed by them.',
      '```',
      ...v.evidence.map(s => {
        const rangeTxt = typeof s.msMin === 'number' && typeof s.msMax === 'number' ? '; range ' + s.msMin + '..' + s.msMax + ' ms' : '';
        const bucketTxt = s.msBuckets ? '; buckets ' + Object.keys(s.msBuckets).map(bk => bk + ':' + String(s.msBuckets![bk])).join(' ') : '';
        const peakTxt = s.peak && typeof s.peak.ev?.['ms'] === 'number' ? '; peak ' + String(s.peak.ev['ms']) + ' ms (' + codeSafe(s.peak.build) + (s.peak.revision ? ' @ ' + s.peak.revision.slice(0, 12) : '') + ')' : '';
        return s.n + 'x, build ' + codeSafe(s.build) + (s.ctx ? ' (' + codeSafe(s.ctx) + ')' : '') + ', received ' + new Date(s.first).toISOString() + ' .. ' + new Date(s.last).toISOString() + ' (latest sample values' + (s.revision ? ', rev ' + s.revision.slice(0, 12) : '') + '): ' + codeSafe(evidenceText(r.src, s.ev)) + rangeTxt + bucketTxt + peakTxt;
      }),
      ...(v.evidenceOther ? [v.evidenceOther + 'x more with other shapes (not kept: at most ' + EVIDENCE_MAX + ' shapes)'] : []),
      '```'
    ] : [];
    const snapshotDiffers = !!v.metaBuild && (v.metaBuild !== sample || v.metaRevision !== v.sampleRevision);
    const metaTag = snapshotDiffers
      ? ' [snapshot from build ' + codeSafe(v.metaBuild) + ' revision ' + codeSafe(v.metaRevision || 'unavailable') + (v.metaAt && v.metaAt[0] ? ', top frame ' + codeSafe(v.metaAt[0]) : '') + (v.metaContext ? ', ' + codeSafe(v.metaContext) : '') + '; first sample ' + codeSafe(sample || '?') + ' revision ' + codeSafe(v.sampleRevision || 'unavailable') + ']'
      : '';
    const stackS = v.stackSample;
    const freezeS = v.freezeSummary;
    const dossierRows = [
      field('Diagnostic evidence status', codeSafe(v.lead.status)),
      field('What the evidence establishes', codeSafe(v.lead.finding)),
      ...(snapshotDiffers ? [field('Snapshot metadata provenance', 'Captured on build ' + codeSafe(v.metaBuild) + ' revision ' + codeSafe(v.metaRevision || 'unavailable') + (v.metaAt && v.metaAt[0] ? ' (' + codeSafe(v.metaAt[0]) + ')' : '') + '; first-sample stack above is from build ' + codeSafe(sample || '?') + ' [first sample map: ' + codeSafe(v.sourceMapping || 'unverified') + ', snapshot map: ' + codeSafe(v.metaSourceMapping || 'unverified') + ']')] : []),
      ...(v.errType || (stackS && stackS.exceptionType) ? [field('Exception class / cause chain', codeSafe((stackS && stackS.exceptionType) || v.errType) + (v.cause && v.cause.length ? ' (cause: ' + v.cause.map(codeSafe).join(' -> ') + ')' : '') + metaTag)] : []),
      ...(stackS ? [field('Stack origin classification', codeSafe(stackS.kind) + (stackS.unavailableReason ? ' (' + codeSafe(stackS.unavailableReason) + ')' : '') + metaTag)] : []),
      ...(freezeS ? [field('Freeze attribution (' + freezeS.confidence + ')', codeSafe('stall=' + Math.round(freezeS.stallMs) + ' ms, measured=' + Math.round(freezeS.measuredMs) + ' ms, unattributed=' + Math.round(freezeS.unattributedMs) + ' ms' + (freezeS.cpuProfiler ? ', profiler=' + freezeS.cpuProfiler : '') + (freezeS.slowStep ? ', slowStep=' + freezeS.slowStep.name + ' ' + Math.round(freezeS.slowStep.ms) + ' ms' : '') + (freezeS.topScopes && freezeS.topScopes.length ? '; topScopes: ' + freezeS.topScopes.map(sc => sc.stage + '(' + Math.round(sc.exclusiveMs) + 'ms/' + sc.role + ')').join(', ') : '')) + metaTag)] : []),
      ...(v.ops && v.ops.length ? [field('Causal operation chain (ephemeral local ops)', codeSafe(v.ops.join(' -> ')) + metaTag)] : []),
      ...(v.decision ? [field('Blocking decision / setting gate', codeSafe(String(v.decision['owner'] || '') + '.' + String(v.decision['gate'] || '') + ' => ' + String(v.decision['result'] || '') + ' (' + String(v.decision['reason'] || '') + ')' + (v.decision['ageB'] ? ' [' + String(v.decision['ageB']) + ' ms ago]' : '') + (v.decision['settingKey'] ? '; setting ' + String(v.decision['settingKey']) + ' saved=' + String(v.decision['saved']) + ' effective=' + String(v.decision['effective']) + (v.decision['override'] ? ' override=' + String(v.decision['override']) : '') : '')) + metaTag)] : []),
      ...(v.stateDto ? [field('Failure-time state DTO (allowlisted enums/buckets)', codeSafe(Object.keys(v.stateDto).map(k => k + '=' + v.stateDto![k]).join(', ')) + metaTag)] : []),
      ...(v.settings ? [field('Player settings snapshot', codeSafe(Object.keys(v.settings.effective).length + ' safe settings captured' + (v.settings.coverage ? ' (' + v.settings.coverage.included + '/' + v.settings.coverage.schemaKeys + ' keys)' : '') + (v.settings.nonDefault && Object.keys(v.settings.nonDefault).length ? '; customized: ' + Object.keys(v.settings.nonDefault).map(k => k + '=' + String(v.settings!.nonDefault![k])).join(', ') : '') + (v.settings.savedDiff && Object.keys(v.settings.savedDiff).length ? '; saved!=effective: ' + Object.keys(v.settings.savedDiff).map(k => k + '=' + String(v.settings!.savedDiff![k])).join(', ') : '') + (v.configuration ? '; private full config sections stored in Monitor only' : '')) + metaTag)] : []),
      field('Evidence quality matrix', 'msg=' + v.quality.message + ', stack=' + v.quality.stack + ', evidence=' + v.quality.evidence + ', state=' + v.quality.stateDto + ', decision=' + v.quality.decision + ', map=' + v.quality.sourceMap),
      ...(v.differential && !v.differential.startsWith('unavailable') ? [field('Healthy-vs-failed differential', codeSafe(v.differential))] : [])
    ];
    const howTo = codeSafe(v.lead.next);
    return [
      '<!-- ' + marker + ' -->',
      'Automatic report of the Legend Mod diagnostics (opt-in players only), created after an admin chose it in the Monitor. Machine-owned summary; the values below are untrusted client data.',
      '',
      '### What happened',
      '| | |', '|---|---|',
      field('Symptom', codeSafe(issueTitle(r).replace(/^\[auto\] /, ''))),
      field('Class', classWords(r)),
      field('Kind / component / severity', r.kind + ' / ' + r.component + ' / ' + r.severity),
      field('Typed code / category', code ? codeSafe(r.src) + ' / ' + code.category : ''),
      field('Stage, operation or reason', r.cls === 'code' ? codeSafe(r.fn) + (ctxOf('stage') ? ' / ' + codeSafe(ctxOf('stage')) : '') : ''),
      field('Expected vs observed', v.expected ? 'expected: ' + v.expected + '; observed: ' + v.observed : first ? NA + ' (an uncaught error reports no stage)' : ''),
      '',
      '### Where in the code',
      '| | |', '|---|---|',
      field('File', first ? codeSafe(r.src) : ''),
      field('Function', first ? codeSafe(r.fn) : ''),
      field('Line', top ? top[2] || '' : ''),
      field('Column', top ? top[3] || '' : ''),
      field('Source link pinned to the release', first && top && pin ? linkOf(v.at[0] || '') : versionSearch ? NA + ' (release commit not resolved); find it: ' + versionSearch : ''),
      field('Source mapping', mapping),
      field('Module file:line:column (built .js)', moduleAt),
      field('TypeScript source', tsAt),
      field('File kind / element / requested by (nearest element id)', r.cls === 'resource' ? codeSafe(r.fn.split(':')[0] || NA) + ' / ' + codeSafe(r.src) + ' / ' + codeSafe(v.resourceAsset ? NA : ctxOf('by') || NA) : ''),
      ...(r.cls === 'resource' ? [field('Registered static asset', codeSafe(v.resourceAsset ? v.resourceAsset + (v.resourcePolicy ? ' (' + v.resourcePolicy + ')' : '') : NA)), field('Resource relation / browser network status (first sample)', codeSafe(v.resourceStage || NA)), field('Observed resource stages (retained contexts)', codeSafe(v.resourceStages.join(', ') || NA)), field('Asset policy provenance', v.resourceAsset ? 'Current registry; verify policy at the reported release.' : NA)] : []),
      ...(/^(world\.closed-abnormal|world\.refused|world\.reconnect-gave-up|fullmap\.reconnect-gave-up|multibox\.reconnect-gave-up|relay\.)/.test(r.src)
        ? [field('Close code or category / attempt / next step', !lastEv ? codeSafe(r.fn || NA) + ' / ' + codeSafe(ctxOf('try') || NA) + ' / ' + codeSafe(ctxOf('next') || NA)
          : codeSafe(String(lastEv['close'] || r.fn || NA)) + ' (clean: ' + codeSafe(String(lastEv['clean'] || NA)) + ') / ' + codeSafe(String(lastEv['tries'] === undefined ? (ctxOf('try') || NA) : lastEv['tries'])) + (lastEv['max'] !== undefined ? ' of ' + codeSafe(String(lastEv['max'])) : '') + ' / ' + codeSafe(String(lastEv['next'] || ctxOf('next') || NA)))]
        : []),
      field('Producer (registered code site, not a stack)', v.producer ? codeSafe(v.producer) + (pin && v.producer.split(' ')[0] ? ' (' + fileLink(v.producer.split(' ')[0] || '') + ')' : '') : ''),
      field('What is unknown / evidence limits', r.cls === 'resource' ? 'Resource load error events carry no HTTP status code, response body, or call stack; online/offline tag reflects navigator.onLine at event time, and source mapping is not applicable.'
        : r.src === 'perf.long-task' ? 'Browser Long Tasks API exposes duration & visibility only (not the blocking JS function without an opt-in profiler trace)'
        : /^(world\.|relay\.|fullmap\.|multibox\.)/.test(r.src) ? 'WebSocket close 1006 is an abnormal closure (network drop, proxy, or remote abort) and is not proof of server refusal; client telemetry cannot observe server internals'
        : first && !pin ? 'Release commit not resolved; lines refer to the built file of build ' + codeSafe(sample || '?') + ' and TypeScript line mapping is unavailable'
        : first ? 'Exact cause must be verified offline; first-party frame lines follow classic build output (no TS line map)' : 'Counted boundary event; full runtime state outside registered schema fields is unavailable'),
      ...dossierRows,
      ...evidenceRows,
      '',
      '### Builds and context',
      '| | |', '|---|---|',
      field('Affected builds (occurrences)', builds.map(b => codeSafe(b) + ': ' + (v.builds[b] || 0)).join(', ')),
      field('Build of the first sample', codeSafe(sample)),
      field('Browser / OS / device / renderer (reports)', envs),
      field('Game mode / state / tab visibility (first sample)', ctxOf('mode') ? codeSafe(ctxOf('mode')) + ' / ' + codeSafe(ctxOf('state') || NA) + ' / ' + codeSafe(ctxOf('vis') || NA) : ''),
      field('Contexts seen (report counts, not occurrence counts)', contexts),
      field('Role in control (first sample; main, unit, spectator, -fullmap: Full Map on)', codeSafe(ctxOf('role'))),
      ...(/^loader\./.test(r.src) ? [field('Feature or file (by) / start time bucket', codeSafe(ctxOf('by') || NA) + ' / ' + codeSafe(ctxOf('took') || NA))] : []),
      '',
      '### How often',
      '| | |', '|---|---|',
      field('Occurrences / reports / reporting sessions in 24 h', v.occurrences + ' / ' + v.reports + ' / ' + v.reportingSessions24h + ' (opt-in reports only, not a count of affected players; sessions are random short-lived ids, not people)'),
      field('First seen / last seen', new Date(r.first_seen).toISOString() + ' / ' + new Date(r.last_seen).toISOString()),
      ...(v.members ? [field('Variants (merged incidents)', v.members + ' merged: ' + v.memberIds.join(', ') + ' (own occurrences ' + v.ownOccurrences + ')')] : []),
      '',
      '### Message and first-party stack',
      ...((first || (r.cls === 'code' && v.at.length > 0))
        ? [(first
            ? 'Normalized message and up to ' + MAX_FRAMES + ' first-party frames (path:line:column function) of the first report (normalization v' + r.norm_version + (v.stackTotal && v.stackTotal > v.at.length ? '; total stack frames: ' + v.stackTotal : '') + '):'
            : 'Verified first-party detection-site call chain (up to ' + MAX_FRAMES + ' frames; boundary detection site, not an uncaught Error):'),
          '```', ...(first ? [codeSafe(r.text)] : []), ...v.at.map(codeSafe), '```',
          ...(pin ? [(places.some(p => p.artifactVerified) ? 'Artifact-verified source commit ' : 'Version-only source commit (executed artifact unverified) ') + pin + ':', ...v.at.map(f => {
            const pl = places.find(p => p.frame === f);
            const link = linkOf(f);
            if (!link) return '';
            /* a core bundle frame: its module place through the bundle's map of that release, and the module's .ts file */
            const tsPin = pl && pl.ts ? (/:\d+(?::\d+)?$/.test(pl.ts) ? linkOf(pl.ts) : fileLink(pl.ts)) : '';
            return '- ' + link + (pl && pl.module ? ' -> module ' + linkOf(pl.module) + ' (' + codeSafe(pl.module) + ')' : BUNDLE_FILE.test(f.split(':')[0] || '') ? ' -> module ' + NA : '') +
              (pl && pl.ts ? ' -> TypeScript ' + (tsPin || codeSafe(pl.ts)) + (pl.artifactVerified ? ' (artifact verified)' : ' (unverified)') : '');
          }).filter(x => x !== '')] : []),
          ...(stackS && stackS.detectorFrames && stackS.detectorFrames.length && stackS.exceptionFrames && stackS.exceptionFrames.length ? ['', 'Detection-site stack (where the failure was caught/detected):', '```', ...stackS.detectorFrames.map(codeSafe), '```'] : []),
          ...(stackS && stackS.causeFrames && stackS.causeFrames.length ? ['', 'Cause stack frames:', ...stackS.causeFrames.flatMap(cf => ['```', ...cf.map(codeSafe), '```'])] : []),
          ...(stackS && stackS.asyncOriginFrames && stackS.asyncOriginFrames.length ? ['', 'Async initiation stack (captured when operation started):', '```', ...stackS.asyncOriginFrames.map(codeSafe), '```'] : []),
          /* #264 DCE-02: other caller chains of the same fault (up to 3; the same chain at other lines is not one) */
          ...(v.variants.length ? ['', 'Other caller chains seen (' + v.variants.length + ' of at most ' + VARIANTS_MAX + '; build and context of the report that brought each):',
            ...v.variants.flatMap(x => ['```', '# build ' + codeSafe(x.build) + (x.ctx ? ', ' + codeSafe(x.ctx) : ''), ...x.at.map(codeSafe), '```'])] : ['', 'Other caller chains seen: none'])]
        : [r.cls === 'code' && r.src === 'perf.long-task'
            ? NA + ': Browser Long Tasks API exposes duration and visibility only (no JS culprit call stack).'
            : r.cls === 'code'
              ? NA + ': no detection-site stack captured in this sample (report schema v' + v.reportSchema + ').'
              : NA + ': no message, stack or address is collected for this class.']),
      '',
      '### How to check (a suggestion, not a reproduction)',
      howTo,
      '',
      ...(v.freezeScopePlaces.length ? ['Measured slow-operation boundaries (not throwing locations):', ...v.freezeScopePlaces.map(p => {
        const m = /^(.*\.ts):(\d+):\d+$/.exec(p.ts);
        return '- ' + codeSafe(p.frame) + (p.artifactVerified && p.commit && m
          ? ' -> [TypeScript ' + codeSafe(p.ts) + '](https://github.com/' + ISSUE_REPOSITORY + '/blob/' + p.commit + '/' + m[1] + '#L' + m[2] + ')' : ' (unverified map)');
      })] : []),
      'Cause and reproduction: an observed exception or measured operation is evidence, not proof of an upstream cause. No reproduction was run.',
      'Acceptance: a targeted reproduction or regression test of the failing case passes on the build with the fix. Fewer or no new reports after the fix is only an observation (the reports come from opt-in players), never proof that the fault is fixed.'
    ].join('\n');
  }

  /** Publish the approved incidents (or, with autoPublish, the candidates): idempotent by marker, budgeted,
   *  pausable, one run at a time (in this process a flag, across processes a lease in diag_meta). */
  let publishing = false;
  const takeLease = (): boolean => inTransaction(db, () => {
    if (meta('publisherLease') > now()) return false;
    setMeta('publisherLease', now() + LEASE_MS);
    return true;
  });
  async function exclusive<T>(busy: T, fn: () => Promise<T>): Promise<T> {
    /* two runs could both miss the marker and create two issues */
    if (publishing || !takeLease()) return busy;
    publishing = true;
    try { return await fn(); } finally { publishing = false; setMeta('publisherLease', 0); }
  }
  async function publish(github: GithubClient): Promise<{ created: number; linked: number; skipped: string[] }> {
    const out = { created: 0, linked: 0, skipped: [] as string[] };
    if (meta('publisherPaused')) { out.skipped.push('paused'); return out; }
    return exclusive({ created: 0, linked: 0, skipped: ['running'] }, async () => { await publishQueue(github, out); return out; });
  }
  const digestOf = (r: IncidentRow): string => Object.keys(view(r).builds).sort().join(',') +
    (r.status === 'regression' ? '|regression ' + r.regression_build : r.status === 'failed-fix' ? '|failed-fix ' + r.fixed_build : '');
  /* an issue that exists on GitHub (created now, or found by its marker): the mapping is recorded, and a newer
   * admin decision (another issue linked, ignored, resolved, merged) is never overwritten (#254 BGI-R01) */
  function recordIssue(id: string, number: number, action: string, created: boolean): void {
    inTransaction(db, () => {
      db.prepare("UPDATE diag_publish SET state = 'done', issue_number = ?, at = ? WHERE incident = ?").run(number, now(), id);
      const r = row(id);
      if (!r) return;
      if (r.issue_number !== null && r.issue_number !== number) {
        audit(id, action + '-conflict', '#' + number + ' exists; #' + r.issue_number + ' linked by an admin stays');
        return;
      }
      if (r.issue_number === null) {
        db.prepare('UPDATE diag_incidents SET issue_number = ? WHERE id = ?').run(number, id);
        if (created) db.prepare('UPDATE diag_incidents SET summary_at = ?, summary_digest = ? WHERE id = ?').run(now(), digestOf(r), id);
      }
      if (r.status === 'new' || r.status === 'triage') db.prepare("UPDATE diag_incidents SET status = 'reported' WHERE id = ?").run(id);
      else audit(id, action + '-after-decision', 'status ' + r.status + ' kept');
      audit(id, action, '#' + number);
    });
  }
  async function publishQueue(github: GithubClient, out: { created: number; linked: number; skipped: string[] }, only = ''): Promise<void> {
    if (opts.autoPublish && !only) {
      const rows = db.prepare("SELECT * FROM diag_incidents WHERE status IN ('new', 'triage') AND issue_number IS NULL AND merged_into = '' LIMIT ?").all(LIST_SCAN_MAX) as IncidentRow[];
      for (const r of rows) if (evaluate(r).candidate) db.prepare("INSERT INTO diag_publish(incident, state, at) VALUES (?, 'approved', ?) ON CONFLICT(incident) DO NOTHING").run(r.id, now());
    }
    const queue = db.prepare("SELECT incident FROM diag_publish WHERE state IN ('approved', 'uncertain', 'reconcile') AND (? = '' OR incident = ?) ORDER BY at LIMIT 50").all(only, only) as Array<{ incident: string }>;
    const day = Math.floor(now() / DAY);
    for (const q of queue) {
      if (meta('publisherPaused')) { out.skipped.push('paused'); break; }
      setMeta('publisherLease', now() + LEASE_MS);
      const id = q.incident, marker = 'lm-bugintel:' + id;
      let p = pubRow(id), r = row(id);
      /* the queue was read before earlier awaits: a row an admin changed meanwhile is skipped */
      if (!p || (p.state !== 'approved' && p.state !== 'uncertain' && p.state !== 'reconcile')) continue;
      /* an approval that a later decision made void: cancelled without any GitHub call */
      if (p.state === 'approved' && !publishable(r)) { retireQueued(id, 'no longer publishable'); out.skipped.push(id + ': not publishable'); continue; }
      /* #264 DCE-02: release commit + verified module/TypeScript places (cached per release) */
      let sha = '', places: FramePlace[] = [];
      if (r) {
        const prov = await ensureReleaseProvenance(github, r);
        sha = prov.sha; places = prov.places;
      }
      /* a create whose answer was lost: find it by its marker before anything else */
      const found = await github.findIssueByMarker(marker);
      /* the await may have let an admin act: read the current state again */
      p = pubRow(id); r = row(id);
      if (found) { recordIssue(id, found.number, 'published-found', false); out.linked++; continue; }
      if (!p) continue;
      if (p.state === 'uncertain' || p.state === 'reconcile') {
        /* a lost answer and a search that does not see the issue yet: wait, never create again at once */
        if (now() - p.at < RECONCILE_MS) { out.skipped.push(id + ': reconciling'); continue; }
        if (p.state === 'reconcile') {
          db.prepare("UPDATE diag_publish SET state = 'cancelled', at = ? WHERE incident = ?").run(now(), id);
          audit(id, 'publish-reconciled', 'no issue found by the marker');
          out.skipped.push(id + ': reconciled, none found');
          continue;
        }
        /* never created again without a definite answer: an admin looks, then links it or approves it again */
        db.prepare("UPDATE diag_publish SET state = 'stuck', at = ? WHERE incident = ?").run(now(), id);
        audit(id, 'publish-stuck', 'create of unknown outcome, no issue found by the marker in an hour');
        out.skipped.push(id + ': stuck');
        continue;
      }
      if (p.state !== 'approved' && p.state !== 'uncertain') { out.skipped.push(id + ': ' + p.state); continue; }
      if (!publishable(r)) { retireQueued(id, 'no longer publishable'); out.skipped.push(id + ': not publishable'); continue; }
      if (meta('publisherPaused')) { out.skipped.push('paused'); break; }
      if (meta('issuesDay') !== day) { setMeta('issuesDay', day); setMeta('issuesToday', 0); }
      if (meta('issuesToday') >= newIssuesPerDay) { out.skipped.push(id + ': daily budget'); continue; }
      if (!writeBudget()) { out.skipped.push(id + ': write budget'); continue; }
      db.prepare("UPDATE diag_publish SET state = 'uncertain', attempts = attempts + 1, at = ? WHERE incident = ?").run(now(), id);
      addMeta('issuesToday', 1);
      addMeta('writesToday', 1);
      let created: { number: number };
      try {
        created = await github.createIssue(issueTitle(r), issueBody(r, marker, sha, places), ['auto-reported', 'component:' + r.component, 'severity:' + r.severity]);
      } catch (e) {
        log('diagnostics: create failed for ' + id + ' (left uncertain; the marker is searched first next time)');
        out.skipped.push(id + ': uncertain');
        continue;
      }
      /* recorded even when an admin acted or paused meanwhile: the issue exists */
      recordIssue(id, created.number, 'published', true);
      out.created++;
    }
  }

  /** Create GitHub issue (the Monitor's Bugs page, #254 owner 2026-12-15): the one incident an admin chose, through
   *  the same publisher (marker first, fixed repository and template, the daily budgets, the pause switch, one run
   *  at a time). The answer is what GitHub confirmed: the issue number (created, found by its marker, or the one
   *  already linked), or a refusal with a code; nothing is left queued for a later run by itself. */
  async function createIssueNow(id: string, github: GithubClient | null): Promise<DiagResponse> {
    const refuse = (status: number, code: string, error: string): DiagResponse => ({ status, body: { error, code } });
    const linked = (number: number, created: boolean): DiagResponse => ({ status: 200, body: { issue: number, created } });
    const r = row(id);
    if (!r) return refuse(404, 'gone', 'no such incident');
    if (r.issue_number !== null) return linked(r.issue_number, false);
    if (r.private_review) return refuse(409, 'private', 'private review only: never published');
    if (r.merged_into) return refuse(409, 'merged', 'merged into ' + r.merged_into);
    if (!github) return refuse(503, 'no-github', 'GitHub publishing is not configured on the server');
    if (meta('publisherPaused')) return refuse(409, 'paused', 'the publisher is paused');
    return exclusive<DiagResponse>(refuse(409, 'busy', 'another publish is running'), async () => {
      const before = pubRow(id);
      /* an earlier create of unknown outcome: only its marker is searched (never a second create at once) */
      const unknown = !!before && (before.state === 'uncertain' || before.state === 'reconcile');
      /* a resolved or ignored incident the admin chose: reopened first (an audit row), then published */
      const cur = row(id);
      if (!unknown && cur && (cur.status === 'resolved' || cur.status === 'ignored')) act(id, { action: 'reopen' });
      if (!unknown) {
        const ok = act(id, { action: 'approve' });
        if (ok.status !== 200) return refuse(ok.status, 'refused', String((ok.body as { error?: string }).error || ok.status));
      }
      const out = { created: 0, linked: 0, skipped: [] as string[] };
      try { await publishQueue(github, out, id); } catch (e) { log('diagnostics: publish failed for ' + id); }
      const after = row(id), p = pubRow(id);
      if (after && after.issue_number !== null) return linked(after.issue_number, out.created > 0);
      if (p && (p.state === 'uncertain' || p.state === 'reconcile')) return refuse(502, 'pending', 'GitHub did not confirm the create; its marker is searched before any retry');
      /* not created (budget, a GitHub failure before the create, a newer decision): no approval waits for a later run */
      if (p && p.state === 'approved') inTransaction(db, () => { retireQueued(id, 'not created now'); });
      if (out.skipped.some(s => /budget/.test(s))) return refuse(429, 'budget', 'the daily GitHub budget is used up');
      return refuse(502, 'failed', 'GitHub did not create the issue');
    });
  }

  /** The one bot comment of each linked issue: only on a material change (a new affected build, a regression
   *  or a failed fix) and at most once a day, within the shared daily write budget; never for a private
   *  incident or family. Human text, labels and comments are never touched. */
  async function updateSummaries(github: GithubClient): Promise<number> {
    if (meta('publisherPaused')) return 0;
    return exclusive(0, () => summaryQueue(github));
  }
  async function summaryQueue(github: GithubClient): Promise<number> {
    let updated = 0;
    const rows = db.prepare('SELECT id FROM diag_incidents WHERE issue_number IS NOT NULL ORDER BY COALESCE(summary_at, 0) LIMIT 200').all() as Array<{ id: string }>;
    for (const q of rows) {
      if (meta('publisherPaused')) break;
      const r = row(q.id);
      if (!r || r.issue_number === null) continue;
      if (r.private_review || canonicalOf(r).private_review) continue;
      const digest = digestOf(r);
      if (digest === r.summary_digest || (r.summary_at !== null && now() - r.summary_at < DAY)) continue;
      if (!writeBudget()) break;
      addMeta('writesToday', 1);
      const marker = 'lm-bugintel-summary:' + r.id;
      const note = r.status === 'regression' ? '\n\nPossible regression: reports of build ' + codeSafe(r.regression_build) + ' after the fix in ' + codeSafe(r.fixed_build) + ' (for review; nothing is reopened).'
        : r.status === 'failed-fix' ? '\n\nPossible failed fix: reports of the fixed build ' + codeSafe(r.fixed_build) + ' itself (for review; nothing is reopened).' : '';
      try {
        await github.upsertComment(r.issue_number, marker, issueBody(r, marker) + note);
      } catch (e) {
        log('diagnostics: summary failed for ' + r.id + ' (tried again on the next run; the comment is found by its marker)');
        continue;
      }
      db.prepare('UPDATE diag_incidents SET summary_at = ?, summary_digest = ? WHERE id = ?').run(now(), digest, r.id);
      updated++;
    }
    return updated;
  }

  /** Retention: batch ids 7 days, sessions 48 h, a family 90 days after its last report unless it has an
   *  issue or an unreconciled GitHub write; the queue, session and audit rows of an expired incident with it. */
  function expire(): { batches: number; sessions: number; incidents: number } {
    const t = now(), cutoff = t - INCIDENT_KEEP_MS;
    return inTransaction(db, () => {
      const batches = Number(db.prepare('DELETE FROM diag_batches WHERE at < ?').run(t - BATCH_KEEP_MS).changes);
      const sessions = Number(db.prepare('DELETE FROM diag_sessions WHERE last_at < ?').run(t - SESSION_KEEP_MS).changes);
      /* a member whose canonical is gone is its own canonical again */
      db.prepare("UPDATE diag_incidents SET merged_into = '' WHERE merged_into <> '' AND merged_into NOT IN (SELECT id FROM diag_incidents)").run();
      const dead = db.prepare(`SELECT c.id AS id FROM diag_incidents c WHERE c.merged_into = '' AND c.issue_number IS NULL AND c.last_seen < ?
        AND NOT EXISTS (SELECT 1 FROM diag_incidents m WHERE m.merged_into = c.id AND (m.last_seen >= ? OR m.issue_number IS NOT NULL))
        AND NOT EXISTS (SELECT 1 FROM diag_publish p WHERE p.state IN ('uncertain', 'reconcile', 'stuck')
          AND (p.incident = c.id OR p.incident IN (SELECT id FROM diag_incidents WHERE merged_into = c.id)))`).all(cutoff, cutoff) as Array<{ id: string }>;
      let incidents = 0;
      for (const d of dead) incidents += Number(db.prepare('DELETE FROM diag_incidents WHERE id = ? OR merged_into = ?').run(d.id, d.id).changes);
      /* #264 DCE-R16: linked incidents retain dedup/regression mapping past 90d while raw samples/stacks/evidence expire */
      const linkedOld = db.prepare(`SELECT id FROM diag_incidents WHERE issue_number IS NOT NULL AND last_seen < ?
        AND (sample_at <> '[]' OR sample_ctx <> '' OR ctxs <> '{}' OR variants <> '[]' OR evidence <> '{}' OR meta_json <> '{}')`).all(cutoff) as Array<{ id: string }>;
      for (const l of linkedOld) {
        db.prepare("UPDATE diag_incidents SET sample_at = '[]', sample_ctx = '', ctxs = '{}', variants = '[]', evidence = '{}', meta_json = '{}' WHERE id = ?").run(l.id);
        audit(l.id, 'redacted-retention', '90d sample content expired; issue mapping kept');
      }
      db.prepare('DELETE FROM diag_health WHERE day < ?').run(Math.floor((t - HEALTH_KEEP_MS) / DAY));
      db.prepare('DELETE FROM diag_health_sessions WHERE day < ?').run(Math.floor(t / DAY) - 2);
      db.prepare('DELETE FROM diag_sessions WHERE incident NOT IN (SELECT id FROM diag_incidents)').run();
      db.prepare('DELETE FROM diag_publish WHERE incident NOT IN (SELECT id FROM diag_incidents)').run();
      db.prepare("DELETE FROM diag_publish WHERE state = 'cancelled' AND at < ?").run(cutoff);
      db.prepare('DELETE FROM diag_audit WHERE at < ? AND incident NOT IN (SELECT id FROM diag_incidents)').run(cutoff);
      db.prepare('DELETE FROM diag_audit WHERE seq <= (SELECT MAX(seq) FROM diag_audit) - ?').run(AUDIT_MAX);
      db.prepare("DELETE FROM diag_configs WHERE expires_at < ? AND NOT EXISTS (SELECT 1 FROM diag_incidents i WHERE i.meta_json LIKE '%' || diag_configs.hash || '%')").run(t);
      return { batches, sessions, incidents };
    });
  }

  /** Bounded allowlisted rejection counter bucket (never echoes raw client strings). */
  function rejectionReasonBucket(route: 'report' | 'config', clean: string): string {
    if (clean === 'too large') return route + '.too-large';
    if (clean === 'not JSON') return route + '.not-json';
    if (clean === 'schema version') return route + '.schema';
    if (clean === 'settings' || clean === 'configuration' || clean === 'configHash' || clean === 'revision' ||
        clean === 'ops' || clean === 'state' || clean === 'decision' || clean === 'ev' || clean === 'evOther' ||
        clean === 'stackSample' || clean === 'freezeSummary' || clean === 'health') return route + '.' + clean;
    return route + '.validation';
  }
  /** #323 The health figures of the last 30 days, one row per day and build (the admin list carries them: no extra request). */
  function healthRows(): Array<{ day: number; build: string; [metric: string]: number | string }> {
    const rows = db.prepare('SELECT day, build, metric, n FROM diag_health WHERE day >= ? ORDER BY day, build').all(Math.floor(now() / DAY) - HEALTH_DAYS + 1) as Array<{ day: number; build: string; metric: string; n: number }>;
    const byKey = new Map<string, { day: number; build: string; [metric: string]: number | string }>();
    for (const r of rows) {
      const key = r.day + '|' + r.build;
      let o = byKey.get(key);
      if (!o) { o = { day: r.day, build: r.build }; byKey.set(key, o); }
      o[r.metric] = Number(r.n);
    }
    return Array.from(byKey.values());
  }
  /** #324 The aggregate health figures for the MCP `health` tool, served only on the service's localhost-only second port
   *  (never through handle(), so nginx cannot reach it): per day and version, and per version over the window, the sessions,
   *  hours of use, freezes and stalls, incidents by category and the rates per 100 sessions. Counts, versions and fixed words
   *  only: no address, session, player, user agent, text or stack. Incident counts are per version (they carry no day). */
  function healthSummary(daysIn?: number, buildIn?: string): Record<string, unknown> {
    const days = Number.isInteger(daysIn) && (daysIn as number) >= 1 && (daysIn as number) <= HEALTH_DAYS ? daysIn as number : HEALTH_DAYS;
    const build = buildIn && /^\d{1,2}\.\d{1,4}(\.\d{1,4})?$/.test(buildIn) ? buildIn : '';
    const today = Math.floor(now() / DAY);
    const rate = (n: number, per: number): number | null => per > 0 ? Math.round(n * 10000 / per) / 100 : null;
    const hours = (sec: number): number => Math.round(sec / 36) / 100;
    const rows = healthRows().filter(r => r.day >= today - days + 1 && (!build || r.build === build));
    const figure = (r: Record<string, number | string>): { sessions: number; hours: number; freezes: Record<string, number>; stalls: Record<string, number>; per100Sessions: Record<string, number | null> } => {
      const n = (k: string): number => Number(r[k]) || 0;
      const freezes = n('f50') + n('f100') + n('f250'), stalls = n('stPlaying') + n('stIdle');
      return { sessions: n('sessions'), hours: hours(n('visSec')),
        freezes: { f50: n('f50'), f100: n('f100'), f250: n('f250'), total: freezes }, stalls: { playing: n('stPlaying'), idle: n('stIdle'), total: stalls },
        per100Sessions: { freezes: rate(freezes, n('sessions')), stalls: rate(stalls, n('sessions')) } };
    };
    const sumKeys = ['sessions', 'f50', 'f100', 'f250', 'stPlaying', 'stIdle', 'visSec'];
    const perBuild = new Map<string, Record<string, number | string>>();
    for (const r of rows) {
      const a = perBuild.get(r.build) || { build: r.build };
      for (const k of sumKeys) a[k] = (Number(a[k]) || 0) + (Number(r[k]) || 0);
      perBuild.set(r.build, a);
    }
    /* incidents per version and category (the fixed category of a typed code, else the class); older clients' routine freezes are health figures */
    const inc = new Map<string, Record<string, number>>();
    for (const r of db.prepare('SELECT cls, src, fn, builds FROM diag_incidents').all() as Array<{ cls: string; src: string; fn: string; builds: string }>) {
      if (r.cls === 'code' && r.src === 'perf.long-task' && ['repeated-50ms', 'over-100ms', 'over-250ms'].indexOf(r.fn) >= 0) continue;
      const category = r.cls === 'code' ? (DIAG_CODES[r.src] || { category: 'other' }).category : r.cls === 'resource' || r.cls === 'ext' ? r.cls : 'other';
      const m = parseMap(r.builds);
      for (const b of Object.keys(m)) if (perBuild.has(b)) { const o = inc.get(b) || {}; o[category] = (o[category] || 0) + (m[b] || 0); inc.set(b, o); }
    }
    const versions = Array.from(perBuild.values()).map(a => {
      const byCategory = inc.get(a['build'] as string) || {};
      const total = Object.keys(byCategory).reduce((s, k) => s + (byCategory[k] || 0), 0);
      const f = figure(a);
      return { build: a['build'] as string, ...f, incidents: { total, byCategory }, per100Sessions: { ...f.per100Sessions, incidents: rate(total, f.sessions) } };
    }).sort((x, y) => x.build.localeCompare(y.build, undefined, { numeric: true }));
    const daily = rows.map(r => ({ date: new Date(r.day * DAY).toISOString().slice(0, 10), build: r.build, ...figure(r) }));
    return { windowDays: days, versions, daily };
  }
  /** #324 The route of the localhost-only aggregate port: GET /health-summary?days=1..30&build=3.711, nothing else. */
  function handleHealthSummary(method: string, path: string, query: URLSearchParams): DiagResponse {
    if (path !== '/health-summary') return { status: 404, body: { error: 'not found' } };
    if (method !== 'GET') return { status: 405, body: { error: 'method' } };
    const keys = Array.from(query.keys());
    if (keys.some(k => k !== 'days' && k !== 'build') || query.getAll('days').length > 1 || query.getAll('build').length > 1) return { status: 400, body: { error: 'invalid query' } };
    const d = query.get('days'), b = query.get('build');
    if (d !== null && !/^\d{1,2}$/.test(d)) return { status: 400, body: { error: 'invalid days' } };
    const days = d === null ? undefined : Number(d);
    if (days !== undefined && (days < 1 || days > HEALTH_DAYS)) return { status: 400, body: { error: 'invalid days' } };
    if (b !== null && !/^\d{1,2}\.\d{1,4}(\.\d{1,4})?$/.test(b)) return { status: 400, body: { error: 'invalid build' } };
    return { status: 200, body: healthSummary(days, b || undefined) };
  }
  /** The HTTP routes: the public intake and the admin API (its own key, x-lm-diag-admin). */
  function handle(req: DiagRequest): DiagResponse {
    if (req.method === 'POST' && req.path === '/diag/v1/report') {
      const t = now();
      if (t - minute.start > 60000) minute = { start: t, n: 0 };
      if (++minute.n > REPORTS_PER_MINUTE) { addMeta('rateLimited', 1); return { status: 503, body: { error: 'busy' } }; }
      if (limited(perAddress, addressKey(req.ip), REPORTS_PER_ADDRESS)) { addMeta('rateLimited', 1); return { status: 429, body: { error: 'too many reports' } }; }
      const detail: { invalidIncidents?: number[] } = {};
      const clean = validateBatch(req.body, detail);
      if (typeof clean === 'string') {
        addMeta('rejected', 1);
        addMeta('rejectedReason.' + rejectionReasonBucket('report', clean), 1);
        return { status: 400, body: clean === 'schema version'
          ? { error: 'unsupported schema', supportedSchema: SCHEMA_VERSION }
          : { error: 'invalid report', reason: clean === 'configuration' || clean === 'settings' ? clean : 'validation', ...(detail.invalidIncidents ? { invalidIncidents: detail.invalidIncidents } : {}) } };
      }
      const res = ingest(clean);
      /* #254 BGI-R13: what was kept and what a full store could not take (counted in the summary, overflowIncidents) */
      return { status: 202, body: { ok: true, duplicate: res.duplicate, stored: res.stored, overflow: res.overflow } };
    }
    if (req.method === 'POST' && req.path === '/diag/v1/config') {
      const t = now();
      if (t - minute.start > 60000) minute = { start: t, n: 0 };
      if (++minute.n > REPORTS_PER_MINUTE) { addMeta('rateLimited', 1); return { status: 503, body: { error: 'busy' } }; }
      if (limited(perAddress, addressKey(req.ip), REPORTS_PER_ADDRESS)) { addMeta('rateLimited', 1); return { status: 429, body: { error: 'too many reports' } }; }
      const clean = validateConfigAttachment(req.body);
      if (typeof clean === 'string') {
        addMeta('rejected', 1);
        addMeta('rejectedReason.' + rejectionReasonBucket('config', clean), 1);
        return { status: 400, body: { error: 'invalid config' } };
      }
      if (!storeConfigRecord(clean.configHash, clean.configuration, clean.build, t)) {
        addMeta('configConflicts', 1); addMeta('rejected', 1); addMeta('rejectedReason.config.configuration', 1);
        return { status: 400, body: { error: 'invalid config' } };
      }
      return { status: 202, body: { ok: true, configHash: clean.configHash } };
    }
    if (req.path === '/diag/v1/health' && req.method === 'GET') return { status: 200, body: { ok: true, schemaVersion: SCHEMA_VERSION, minSchemaVersion: MIN_SCHEMA_VERSION, diagnosticsRevision: 'dce-25-a7' } };
    if (req.path.indexOf('/diag/v1/admin/') !== 0) return { status: 404, body: { error: 'not found' } };
    const denied = adminGate(req);
    if (denied) return denied;
    return adminRoute(req);
  }
  /** The admin key check of every admin route: null when the key is right. */
  function adminGate(req: DiagRequest): DiagResponse | null {
    const monitorHash = /^[0-9a-f]{64}$/.test(opts.monitorKeySha256 || '') ? String(opts.monitorKeySha256) : '';
    if (!opts.adminKey && !monitorHash) return { status: 503, body: { error: 'admin access is not configured' } };
    const ak = addressKey(req.ip);
    const wk = wrongKeys.get(ak);
    if (wk && now() - wk.start <= RATE_WINDOW_MS && wk.n >= WRONG_KEY_MAX) return { status: 429, body: { error: 'too many attempts' } };
    /* the service's own admin key (x-lm-diag-admin) or the Player Monitor's key (x-monitor-key, checked against its
     * hash); a wrong key is 403, not 401, so a Monitor page is never signed out by this service */
    const given = header(req, 'x-lm-diag-admin'), givenMonitor = header(req, 'x-monitor-key');
    if (!given && !givenMonitor) return { status: 401, body: { error: 'key needed' } };
    const okAdmin = !!given && !!opts.adminKey && sameKey(given, opts.adminKey);
    const okMonitor = !okAdmin && !!givenMonitor && !!monitorHash &&
      crypto.timingSafeEqual(crypto.createHash('sha256').update(givenMonitor).digest(), Buffer.from(monitorHash, 'hex'));
    if (!okAdmin && !okMonitor) { limited(wrongKeys, ak, WRONG_KEY_MAX); return { status: 403, body: { error: 'wrong key' } }; }
    return null;
  }
  function adminRoute(req: DiagRequest): DiagResponse {
    if (req.method === 'GET' && req.path === '/diag/v1/admin/incidents') {
      const status = req.query.get('status') || '', component = req.query.get('component') || '', severity = req.query.get('severity') || '';
      const kind = req.query.get('kind') || '';
      const days = Number(req.query.get('days'));
      const since = Number.isFinite(days) && days > 0 && days <= 365 ? now() - days * DAY : 0;
      const limit = Math.min(200, Math.max(1, Number(req.query.get('limit')) || 100));
      /* bounded work: the filter in SQL and at most LIST_SCAN_MAX rows evaluated (regressions and failed fixes, then the latest) */
      const rows = (db.prepare(`SELECT * FROM diag_incidents WHERE (? = '' OR status = ?) AND (? = '' OR component = ?) AND (? = '' OR severity = ?)
        AND (? = '' OR kind = ?) AND last_seen >= ?
        ORDER BY (status IN ('regression', 'failed-fix')) DESC, last_seen DESC LIMIT ?`).all(status, status, component, component, severity, severity, kind, kind, since, LIST_SCAN_MAX) as IncidentRow[]).map(r => view(r));
      /* actionable first: regressions and failed fixes, candidates, high severity, then reporting sessions (#264 DCE-R13) */
      const flagged = (s: string): number => Number(s === 'regression' || s === 'failed-fix');
      const sevRank = (s: string): number => s === 'high' ? 2 : s === 'normal' ? 1 : 0;
      rows.sort((a, b) => flagged(b.status) - flagged(a.status) || Number(b.candidate) - Number(a.candidate) ||
        sevRank(b.severity) - sevRank(a.severity) || b.reportingSessions24h - a.reportingSessions24h || b.lastSeen - a.lastSeen);
      return { status: 200, body: { summary: { ...summary(), schemaVersion: SCHEMA_VERSION, minSchemaVersion: MIN_SCHEMA_VERSION, diagnosticsRevision: 'dce-25-a7' }, incidents: rows.slice(0, limit), health: healthRows() } };
    }
    const m = /^\/diag\/v1\/admin\/incidents\/([0-9a-f]{20})$/.exec(req.path);
    if (m && m[1]) {
      const id = m[1];
      if (req.method === 'GET') {
        const r = row(id);
        if (!r) return { status: 404, body: { error: 'no such incident' } };
        return { status: 200, body: { incident: view(r), audit: db.prepare('SELECT at, action, detail FROM diag_audit WHERE incident = ? ORDER BY seq DESC LIMIT 100').all(id), schemaVersion: SCHEMA_VERSION, minSchemaVersion: MIN_SCHEMA_VERSION, diagnosticsRevision: 'dce-25-a7' } };
      }
      if (req.method === 'POST') {
        let body: unknown;
        try { body = JSON.parse(req.body || '{}'); } catch (e) { return { status: 400, body: { error: 'not JSON' } }; }
        return isRecord(body) ? act(id, body) : { status: 400, body: { error: 'body' } };
      }
    }
    if (req.method === 'POST' && req.path === '/diag/v1/admin/publisher') {
      let body: unknown;
      try { body = JSON.parse(req.body || '{}'); } catch (e) { return { status: 400, body: { error: 'not JSON' } }; }
      if (!isRecord(body) || typeof body['paused'] !== 'boolean') return { status: 400, body: { error: 'paused' } };
      setMeta('publisherPaused', body['paused'] ? 1 : 0);
      audit('-', body['paused'] ? 'publisher-paused' : 'publisher-resumed', '');
      return { status: 200, body: summary() };
    }
    /* a deletion request (privacy notice): a player gives the reporting session id that the client's preview
     * showed; its session rows go (the incident counts are aggregates without any session in them) */
    if (req.method === 'POST' && req.path === '/diag/v1/admin/forget') {
      let body: unknown;
      try { body = JSON.parse(req.body || '{}'); } catch (e) { return { status: 400, body: { error: 'not JSON' } }; }
      const session = isRecord(body) ? body['session'] : undefined;
      if (typeof session !== 'string' || !/^[a-z0-9]{12,32}$/.test(session)) return { status: 400, body: { error: 'session' } };
      const removed = Number(db.prepare('DELETE FROM diag_sessions WHERE session = ?').run(session).changes);
      audit('-', 'forget-session', removed + ' rows');
      return { status: 200, body: { removed } };
    }
    return { status: 404, body: { error: 'not found' } };
  }
  /** Every route, with the one that waits for GitHub: POST /diag/v1/admin/incidents/<id>/issue (Create GitHub
   *  issue) on the host's GitHub client (null: not configured, a visible 503). */
  async function handleAsync(req: DiagRequest, github: GithubClient | null): Promise<DiagResponse> {
    const mi = /^\/diag\/v1\/admin\/incidents\/([0-9a-f]{20})$/.exec(req.path);
    if (mi && mi[1] && req.method === 'GET') {
      const denied = adminGate(req);
      if (denied) return denied;
      const r = row(mi[1]);
      if (r && github) await ensureReleaseProvenance(github, r);
      return handle(req);
    }
    const m = /^\/diag\/v1\/admin\/incidents\/([0-9a-f]{20})\/issue$/.exec(req.path);
    if (!m || !m[1] || req.method !== 'POST') return handle(req);
    const denied = adminGate(req);
    if (denied) return denied;
    return createIssueNow(m[1], github);
  }

  return { handle, handleAsync, handleHealthSummary, ingest, evaluate: (id: string) => { const r = row(id); return r ? evaluate(r) : null; }, view: (id: string) => { const r = row(id); return r ? view(r) : null; }, summary, publish, updateSummaries, expire };
}
