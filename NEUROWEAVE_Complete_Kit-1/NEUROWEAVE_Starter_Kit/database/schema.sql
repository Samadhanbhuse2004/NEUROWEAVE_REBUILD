-- Initial conceptual schema. Review and version migrations before production use.
CREATE TABLE IF NOT EXISTS app_user (
  id UUID PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS workspace_case (
  id UUID PRIMARY KEY,
  owner_user_id UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private','shared')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS source_document (
  id UUID PRIMARY KEY,
  case_id UUID NOT NULL REFERENCES workspace_case(id) ON DELETE CASCADE,
  original_filename TEXT NOT NULL,
  media_type TEXT NOT NULL,
  checksum_sha256 TEXT,
  storage_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS evidence_link (
  id UUID PRIMARY KEY,
  case_id UUID NOT NULL REFERENCES workspace_case(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL,
  source_id UUID NOT NULL,
  target_type TEXT NOT NULL,
  target_id UUID NOT NULL,
  relation_type TEXT NOT NULL,
  source_locator JSONB NOT NULL DEFAULT '{}'::jsonb,
  verification_state TEXT NOT NULL DEFAULT 'unverified',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS experiment_run (
  id UUID PRIMARY KEY,
  case_id UUID REFERENCES workspace_case(id) ON DELETE SET NULL,
  dataset_version TEXT NOT NULL,
  config JSONB NOT NULL,
  metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Do not store raw medical binaries in these metadata tables.
