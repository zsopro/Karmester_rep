DO $$
BEGIN
  CREATE TYPE agent_run_status AS ENUM ('queued', 'running', 'completed', 'failed', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  CREATE TYPE tool_execution_status AS ENUM ('completed', 'failed', 'denied', 'timed_out');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  CREATE TYPE sandbox_run_status AS ENUM ('queued', 'running', 'completed', 'failed', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS agent_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  profile_key varchar(100) NOT NULL,
  name varchar(160) NOT NULL,
  description text NOT NULL DEFAULT '',
  capabilities jsonb NOT NULL DEFAULT '[]'::jsonb,
  allowed_tools jsonb NOT NULL DEFAULT '[]'::jsonb,
  permission_scopes jsonb NOT NULL DEFAULT '[]'::jsonb,
  max_parallel_tasks integer NOT NULL DEFAULT 1,
  enabled boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (max_parallel_tasks >= 1 AND max_parallel_tasks <= 100)
);
CREATE UNIQUE INDEX IF NOT EXISTS agent_profiles_tenant_key_unique
  ON agent_profiles (tenant_id, profile_key);
CREATE INDEX IF NOT EXISTS agent_profiles_tenant_enabled_idx
  ON agent_profiles (tenant_id, enabled);

CREATE TABLE IF NOT EXISTS agent_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  workflow_run_id uuid NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES workflow_tasks(id) ON DELETE CASCADE,
  agent_profile_id uuid NOT NULL REFERENCES agent_profiles(id),
  attempt_number integer NOT NULL,
  provider_id varchar(100),
  model_id varchar(160),
  status agent_run_status NOT NULL DEFAULT 'queued',
  context_hash varchar(64),
  input_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  estimated_cost_micros bigint NOT NULL DEFAULT 0,
  output_summary text,
  error_code varchar(120),
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS agent_runs_task_attempt_unique
  ON agent_runs (task_id, attempt_number);
CREATE INDEX IF NOT EXISTS agent_runs_project_created_idx
  ON agent_runs (tenant_id, project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS tool_executions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  agent_run_id uuid NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES workflow_tasks(id) ON DELETE CASCADE,
  tool_name varchar(120) NOT NULL,
  permission_scope varchar(160) NOT NULL,
  input_hash varchar(64) NOT NULL,
  output_hash varchar(64),
  status tool_execution_status NOT NULL,
  error_code varchar(120),
  duration_ms integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tool_executions_agent_run_idx
  ON tool_executions (tenant_id, agent_run_id, created_at DESC);

CREATE TABLE IF NOT EXISTS credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  provider varchar(100) NOT NULL,
  display_name varchar(160) NOT NULL,
  encrypted_secret text NOT NULL,
  iv varchar(32) NOT NULL,
  auth_tag varchar(32) NOT NULL,
  key_version integer NOT NULL,
  expires_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS credentials_tenant_provider_idx
  ON credentials (tenant_id, provider, created_at DESC);

CREATE TABLE IF NOT EXISTS sandbox_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES workflow_tasks(id) ON DELETE CASCADE,
  agent_run_id uuid REFERENCES agent_runs(id) ON DELETE SET NULL,
  image_digest varchar(255) NOT NULL,
  command jsonb NOT NULL,
  status sandbox_run_status NOT NULL DEFAULT 'queued',
  exit_code integer,
  output_ref varchar(512),
  error_code varchar(120),
  started_at timestamptz,
  finished_at timestamptz,
  duration_ms integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sandbox_runs_task_idx
  ON sandbox_runs (tenant_id, task_id, created_at DESC);

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'agent_profiles',
    'agent_runs',
    'tool_executions',
    'credentials',
    'sandbox_runs'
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
