DO $$
BEGIN
  CREATE TYPE workflow_status AS ENUM ('draft', 'queued', 'running', 'paused', 'awaiting_approval', 'completed', 'failed', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  CREATE TYPE workflow_stage_status AS ENUM ('pending', 'ready', 'running', 'blocked', 'awaiting_approval', 'completed', 'failed', 'cancelled', 'skipped');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  CREATE TYPE workflow_task_status AS ENUM ('pending', 'ready', 'running', 'blocked', 'awaiting_approval', 'completed', 'failed', 'cancelled', 'skipped');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  CREATE TYPE dependency_condition AS ENUM ('success', 'completion');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  CREATE TYPE approval_gate_status AS ENUM ('pending', 'approved', 'rejected', 'expired', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  CREATE TYPE outbox_status AS ENUM ('pending', 'published', 'failed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS workflow_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  plan_version integer NOT NULL DEFAULT 1,
  status workflow_status NOT NULL DEFAULT 'draft',
  idempotency_key varchar(160) NOT NULL,
  requested_by uuid NOT NULL REFERENCES users(id),
  input_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS workflow_runs_idempotency_unique
  ON workflow_runs (tenant_id, project_id, idempotency_key);
CREATE INDEX IF NOT EXISTS workflow_runs_project_created_idx
  ON workflow_runs (tenant_id, project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS workflow_stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  workflow_run_id uuid NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
  stage_key varchar(100) NOT NULL,
  name varchar(160) NOT NULL,
  sequence integer NOT NULL,
  status workflow_stage_status NOT NULL DEFAULT 'pending',
  required_gate boolean NOT NULL DEFAULT false,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS workflow_stages_run_key_unique
  ON workflow_stages (workflow_run_id, stage_key);
CREATE UNIQUE INDEX IF NOT EXISTS workflow_stages_run_sequence_unique
  ON workflow_stages (workflow_run_id, sequence);

CREATE TABLE IF NOT EXISTS workflow_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  workflow_run_id uuid NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
  stage_id uuid NOT NULL REFERENCES workflow_stages(id) ON DELETE CASCADE,
  task_key varchar(120) NOT NULL,
  title varchar(240) NOT NULL,
  description text NOT NULL DEFAULT '',
  status workflow_task_status NOT NULL DEFAULT 'pending',
  priority integer NOT NULL DEFAULT 100,
  attempt_count integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  timeout_seconds integer NOT NULL DEFAULT 900,
  available_at timestamptz NOT NULL DEFAULT now(),
  budget jsonb NOT NULL DEFAULT '{}'::jsonb,
  input jsonb NOT NULL DEFAULT '{}'::jsonb,
  result jsonb,
  lease_owner varchar(160),
  lease_expires_at timestamptz,
  heartbeat_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  CHECK (attempt_count >= 0),
  CHECK (max_attempts >= 1),
  CHECK (timeout_seconds >= 1)
);
CREATE UNIQUE INDEX IF NOT EXISTS workflow_tasks_run_key_unique
  ON workflow_tasks (workflow_run_id, task_key);
CREATE INDEX IF NOT EXISTS workflow_tasks_ready_idx
  ON workflow_tasks (tenant_id, project_id, workflow_run_id, status, priority);

CREATE TABLE IF NOT EXISTS task_dependencies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES workflow_tasks(id) ON DELETE CASCADE,
  prerequisite_task_id uuid NOT NULL REFERENCES workflow_tasks(id) ON DELETE CASCADE,
  condition dependency_condition NOT NULL DEFAULT 'success',
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (task_id <> prerequisite_task_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS task_dependencies_unique
  ON task_dependencies (task_id, prerequisite_task_id);

CREATE TABLE IF NOT EXISTS task_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES workflow_tasks(id) ON DELETE CASCADE,
  attempt_number integer NOT NULL,
  status workflow_task_status NOT NULL,
  worker_id varchar(160),
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  error_code varchar(120),
  error_message text,
  result jsonb
);
CREATE UNIQUE INDEX IF NOT EXISTS task_attempts_number_unique
  ON task_attempts (task_id, attempt_number);

CREATE TABLE IF NOT EXISTS approval_gates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  workflow_run_id uuid NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
  stage_id uuid REFERENCES workflow_stages(id) ON DELETE CASCADE,
  task_id uuid REFERENCES workflow_tasks(id) ON DELETE CASCADE,
  gate_type varchar(80) NOT NULL,
  status approval_gate_status NOT NULL DEFAULT 'pending',
  requested_by uuid REFERENCES users(id) ON DELETE SET NULL,
  resolved_by uuid REFERENCES users(id) ON DELETE SET NULL,
  resolution_note text,
  requested_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  CHECK ((stage_id IS NULL) <> (task_id IS NULL))
);

CREATE TABLE IF NOT EXISTS task_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES workflow_tasks(id) ON DELETE CASCADE,
  event_type varchar(100) NOT NULL,
  idempotency_key varchar(180) NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status outbox_status NOT NULL DEFAULT 'pending',
  attempt_count integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_owner varchar(160),
  lease_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS task_outbox_idempotency_unique
  ON task_outbox (idempotency_key);
CREATE INDEX IF NOT EXISTS task_outbox_pending_idx
  ON task_outbox (status, created_at);

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'workflow_runs',
    'workflow_stages',
    'workflow_tasks',
    'task_dependencies',
    'task_attempts',
    'approval_gates',
    'task_outbox'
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
