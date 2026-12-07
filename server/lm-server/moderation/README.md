# Moderation v2 review implementation (#130)

This draft implements the auth-independent transaction store, command parser, explicit SQLite migration adapter, HTTP runtime with trusted authority ports, and classic client core/transport. It deliberately does not initialize moderation in server.ts, load the browser module, modify the legacy writer or issue live bans. Actual deployment authentication and migration remain blocking. Never enable with test authority implementations.

## Verification

The 17 implementation and harness files are compiled and tested in isolation with Node 22.16.0 and TS 5.8.3. The classic source also passes the actual builder's AST constraints and local transpile options. 343 assertions: store 73, client 74, parser 39, contract 53, actual HTTP/SQLite runtime 78, adapter/transport 26. The SQLite runtime uses Node's in-memory SQLite with foreign keys; the better-sqlite3 structural adapter test uses a test double, not the native production driver. HTTP uses loopback with synthetic auth only. No live service or browser DOM tests.

From repository root run:
```sh
node server/lm-server/moderation/store-test.cjs
node server/lm-server/moderation/client-test.cjs
node server/lm-server/moderation/parser-test.cjs
node server/lm-server/moderation/contract-test.cjs
node server/lm-server/moderation/runtime-test.cjs
node server/lm-server/moderation/adapter-test.cjs
```

Source roots and generated ownership inventories are registered. New JS is locally emitted; the changed native generator inventory literal was re-emitted using the local compiler. **Before merging, run the real pinned TS 5.7.3 builders and regenerate their source/output hash ledger**, typecheck, generated checks and focused tests per AGENTS.md. Do not treat local 5.8.3 emission as proof of pinned byte parity. No new dependencies or workflows.

## Remaining integration and activation gates

1. Inspect actual untracked deployed /opt/lm-settings/index.php, verified moderator/subject identity service, approved scope/permissions, protected targets and migration mapping. Supply Authority from actual verified server state, never monitor key, client UID or test header.
2. Initialize the schema only through an explicitly approved fresh migration. Existing moderation tables require versioned preservation; backup, dry run and legacy writer freeze before import. Verify actual better-sqlite3 behavior and receipt/audit parity.
3. Wire createModerationRuntime.tryHandle before existing wildcard CORS and OPTIONS, once an actual authority is supplied. Connect one existing scheduler to tick (bounded expiry/outbox/selection cleanup), existing relay verified socket index to dispatch, current service admission to admit and shutdown to beginDrain/inflight. No official game or per-Spect admission hooks.
4. Wire the classic client core from verified session lifecycle into the existing admin and monitor workspace; complete DOM presenter, permission catalog, target/pager/form review, localized notices, modal input ownership and receipt recovery. No second controller, no new socket. Current player monitor gate is read-only.
5. Verify production reverse proxy/auth, native driver, pinned builds, gameplay and browser/extension/userscript compatibility, then controlled cutover/rollback per B010. Remove legacy destructive handler only after reviewed migration and server enforcement. Do not merge or deploy this draft as a completed production banning system.

Canonical handoff: https://github.com/jimboy3100/jimboy3100.github.io/issues/130#issuecomment-7493564363
