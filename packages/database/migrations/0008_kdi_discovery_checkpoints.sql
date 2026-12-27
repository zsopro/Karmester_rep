-- KDI-01B/02B: durable discovery decisions, readiness evidence and task checkpoints.
DO $$
BEGIN
  CREATE TYPE dependency_kind AS ENUM ('hard', 'soft', 'informational');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  CREATE TYPE discovery_question_status AS ENUM ('open', 'answered', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  CREATE TYPE readiness_check_status AS ENUM ('open', 'pass', 'not_applicable');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE task_dependencies
  ADD COLUMN IF NOT EXISTS kind dependency_kind NOT NULL DEFAULT 'hard',
  ADD COLUMN IF NOT EXISTS assumption_approved boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS assumption_note text;
ALTER TABLE task_dependencies
  DROP CONSTRAINT IF EXISTS task_dependencies_soft_assumption_check;
ALTER TABLE task_dependencies
  ADD CONSTRAINT task_dependencies_soft_assumption_check
  CHECK (NOT assumption_approved OR (kind = 'soft' AND length(trim(coalesce(assumption_note, ''))) > 0));

ALTER TABLE workflow_tasks
  ADD COLUMN IF NOT EXISTS checkpoint jsonb,
  ADD COLUMN IF NOT EXISTS checkpoint_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS blocked_reason text;

CREATE TABLE IF NOT EXISTS discovery_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  question_key varchar(120) NOT NULL,
  prompt text NOT NULL,
  rationale text NOT NULL,
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  affected_task_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  source jsonb NOT NULL,
  status discovery_question_status NOT NULL DEFAULT 'open',
  answer_option_id varchar(120),
  answered_by uuid REFERENCES users(id) ON DELETE SET NULL,
  answered_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, project_id, question_key),
  CHECK ((status = 'answered') = (answer_option_id IS NOT NULL AND answered_by IS NOT NULL AND answered_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS discovery_questions_open_idx
  ON discovery_questions (tenant_id, project_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS discovery_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES discovery_questions(id) ON DELETE CASCADE,
  option_id varchar(120) NOT NULL,
  decided_by uuid NOT NULL REFERENCES users(id),
  authority varchar(20) NOT NULL DEFAULT 'HUMAN' CHECK (authority = 'HUMAN'),
  decision_note text NOT NULL DEFAULT '',
  decided_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (question_id)
);
CREATE INDEX IF NOT EXISTS discovery_decisions_project_idx
  ON discovery_decisions (tenant_id, project_id, decided_at DESC);

CREATE TABLE IF NOT EXISTS readiness_check_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  check_key varchar(120) NOT NULL,
  title varchar(240) NOT NULL,
  severity varchar(20) NOT NULL CHECK (severity IN ('critical', 'conditional', 'informational')),
  status readiness_check_status NOT NULL DEFAULT 'open',
  verified_by varchar(20) CHECK (verified_by IN ('human', 'system', 'ai')),
  evidence_ref text,
  rationale text,
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, project_id, check_key),
  CHECK (status <> 'pass' OR (evidence_ref IS NOT NULL AND length(trim(evidence_ref)) > 0)),
  CHECK (status <> 'not_applicable' OR (rationale IS NOT NULL AND length(trim(rationale)) > 0))
);
CREATE INDEX IF NOT EXISTS readiness_checks_project_idx
  ON readiness_check_records (tenant_id, project_id, severity, status);

DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['discovery_questions', 'discovery_decisions', 'readiness_check_records']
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
