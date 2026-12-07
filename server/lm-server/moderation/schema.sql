CREATE TABLE moderation_meta (
  singleton INTEGER PRIMARY KEY CHECK(singleton=1),
  epoch TEXT NOT NULL CHECK(length(epoch)>0),
  revision INTEGER NOT NULL CHECK(revision BETWEEN 0 AND 9007199254740991),
  request_count INTEGER NOT NULL DEFAULT 0 CHECK(request_count>=0)
);
CREATE TABLE moderation_bans (
  id TEXT PRIMARY KEY NOT NULL,
  provider TEXT NOT NULL CHECK(provider IN ('agar','expandingland','legendmod')),
  subject_id TEXT NOT NULL CHECK(length(subject_id) BETWEEN 1 AND 200),
  scope TEXT NOT NULL CHECK(scope IN ('service','chat','private-server','feature')),
  scope_target TEXT,
  reason_code TEXT NOT NULL,
  public_reason TEXT NOT NULL,
  issued_by TEXT,
  issued_at INTEGER,
  imported_at INTEGER,
  expires_at INTEGER,
  revoked_at INTEGER,
  revoked_by TEXT,
  revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),
  CHECK(issued_at IS NOT NULL OR imported_at IS NOT NULL),
  CHECK(expires_at IS NULL OR issued_at IS NULL OR expires_at>issued_at),
  CHECK((revoked_at IS NULL)=(revoked_by IS NULL)),
  CHECK(scope IN ('service','chat') OR scope_target IS NOT NULL)
);
CREATE INDEX moderation_active_subject ON moderation_bans(provider,subject_id,scope,scope_target) WHERE revoked_at IS NULL;
CREATE TABLE moderation_private (
  ban_id TEXT PRIMARY KEY REFERENCES moderation_bans(id),
  notes TEXT NOT NULL,
  evidence_ref TEXT
);
CREATE TABLE moderation_events (
  revision INTEGER PRIMARY KEY,
  action TEXT NOT NULL CHECK(action IN ('issue','edit','revoke','import','expire','warning')),
  ban_id TEXT REFERENCES moderation_bans(id),
  actor_id TEXT,
  provider TEXT NOT NULL CHECK(provider IN ('agar','expandingland','legendmod')),
  subject_id TEXT NOT NULL,
  scope TEXT NOT NULL CHECK(scope IN ('service','chat','private-server','feature')),
  scope_target TEXT,
  created_at INTEGER NOT NULL,
  reason TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  CHECK((action='warning')=(ban_id IS NULL))
);
CREATE INDEX moderation_event_subject ON moderation_events(provider,subject_id,revision DESC);
CREATE TABLE moderation_requests (
  actor_id TEXT NOT NULL,
  request_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  event_revision INTEGER NOT NULL UNIQUE REFERENCES moderation_events(revision),
  PRIMARY KEY(actor_id,request_key)
);
CREATE TABLE moderation_outbox (
  revision INTEGER PRIMARY KEY REFERENCES moderation_events(revision),
  provider TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  dispatched_at INTEGER
);
CREATE INDEX moderation_outbox_pending ON moderation_outbox(revision) WHERE dispatched_at IS NULL;
CREATE TABLE moderation_expiry_queue (
  ban_id TEXT PRIMARY KEY REFERENCES moderation_bans(id),
  ban_revision INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX moderation_expiry_due ON moderation_expiry_queue(expires_at,ban_id);
CREATE TABLE moderation_selections (
  token_hash TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  binding_revision TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK(expires_at>created_at)
);
CREATE INDEX moderation_selection_actor ON moderation_selections(actor_id,expires_at);
CREATE INDEX moderation_selection_expiry ON moderation_selections(expires_at);
CREATE TABLE moderation_imports (
  migration_id TEXT PRIMARY KEY,
  digest TEXT NOT NULL,
  total INTEGER NOT NULL,
  unique_count INTEGER NOT NULL,
  duplicates INTEGER NOT NULL,
  committed_at INTEGER NOT NULL,
  CHECK(total=unique_count+duplicates)
);
CREATE TABLE moderation_import_members (
  migration_id TEXT NOT NULL REFERENCES moderation_imports(migration_id),
  subject_id TEXT NOT NULL,
  ban_id TEXT NOT NULL REFERENCES moderation_bans(id),
  PRIMARY KEY(migration_id,subject_id)
);
