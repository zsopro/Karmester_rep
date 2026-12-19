-- M02 project memory and specification. All domain records are tenant-owned
-- and protected by RLS. Every FK is scoped in application queries as well.

DO $$
BEGIN
  CREATE TYPE project_status AS ENUM ('active', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  CREATE TYPE source_type AS ENUM ('conversation', 'file', 'manual', 'repository', 'external');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  CREATE TYPE knowledge_kind AS ENUM ('idea', 'decision', 'requirement', 'risk');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  CREATE TYPE knowledge_status AS ENUM ('proposed', 'accepted', 'rejected', 'deferred');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  CREATE TYPE conversation_status AS ENUM ('active', 'parked', 'closed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  CREATE TYPE specification_status AS ENUM ('draft', 'approved', 'superseded');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name varchar(160) NOT NULL,
  slug varchar(100) NOT NULL,
  description text NOT NULL DEFAULT '',
  status project_status NOT NULL DEFAULT 'active',
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS projects_tenant_slug_unique ON projects (tenant_id, slug);
CREATE INDEX IF NOT EXISTS projects_tenant_created_idx ON projects (tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS repository_bindings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  provider varchar(40) NOT NULL,
  repository_owner varchar(100) NOT NULL,
  repository_name varchar(100) NOT NULL,
  default_branch varchar(255) NOT NULL DEFAULT 'main',
  access_mode varchar(10) NOT NULL DEFAULT 'read',
  credential_ref varchar(160),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (access_mode IN ('read', 'write'))
);
CREATE UNIQUE INDEX IF NOT EXISTS repository_bindings_identity_unique
  ON repository_bindings (tenant_id, project_id, provider, repository_owner, repository_name);

CREATE TABLE IF NOT EXISTS project_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  source_type source_type NOT NULL,
  external_id varchar(255),
  title varchar(240) NOT NULL,
  source_uri text,
  content text NOT NULL DEFAULT '',
  content_hash varchar(64) NOT NULL,
  captured_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS project_sources_project_captured_idx
  ON project_sources (tenant_id, project_id, captured_at DESC);

CREATE TABLE IF NOT EXISTS conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  source_id uuid REFERENCES project_sources(id) ON DELETE SET NULL,
  title varchar(240) NOT NULL,
  status conversation_status NOT NULL DEFAULT 'active',
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);
CREATE INDEX IF NOT EXISTS conversations_project_started_idx
  ON conversations (tenant_id, project_id, started_at DESC);

CREATE TABLE IF NOT EXISTS session_states (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id uuid REFERENCES conversations(id) ON DELETE SET NULL,
  focus_status conversation_status NOT NULL DEFAULT 'active',
  current_topic varchar(240),
  parked_at timestamptz,
  resumed_at timestamptz,
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS session_states_user_activity_idx
  ON session_states (tenant_id, user_id, last_activity_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS session_states_user_project_unique
  ON session_states (tenant_id, project_id, user_id);

CREATE TABLE IF NOT EXISTS knowledge_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  source_id uuid REFERENCES project_sources(id) ON DELETE SET NULL,
  kind knowledge_kind NOT NULL,
  title varchar(240) NOT NULL,
  content text NOT NULL,
  status knowledge_status NOT NULL DEFAULT 'proposed',
  confidence real,
  source_excerpt text,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES users(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1))
);
CREATE INDEX IF NOT EXISTS knowledge_items_project_kind_idx
  ON knowledge_items (tenant_id, project_id, kind, status);

CREATE TABLE IF NOT EXISTS specification_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version integer NOT NULL,
  status specification_status NOT NULL DEFAULT 'draft',
  content jsonb NOT NULL,
  checksum varchar(64) NOT NULL,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES users(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS specification_versions_project_version_unique
  ON specification_versions (tenant_id, project_id, version);
CREATE INDEX IF NOT EXISTS specification_versions_project_status_idx
  ON specification_versions (tenant_id, project_id, status);

CREATE TABLE IF NOT EXISTS execution_states (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version integer NOT NULL,
  status varchar(40) NOT NULL DEFAULT 'active',
  content jsonb NOT NULL,
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS execution_states_project_version_unique
  ON execution_states (tenant_id, project_id, version);

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'projects',
    'repository_bindings',
    'project_sources',
    'conversations',
    'session_states',
    'knowledge_items',
    'specification_versions',
    'execution_states'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', table_name);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (tenant_id = NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid)',
      table_name
    );
  END LOOP;
END $$;
