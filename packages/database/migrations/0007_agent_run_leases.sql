-- Durable agent-run ownership and lease metadata.
-- Lease token is a fencing token: every heartbeat/finish/fail mutation must
-- compare tenant, run ID, worker ID and the exact token in one SQL statement.
ALTER TABLE agent_runs
  ADD COLUMN IF NOT EXISTS worker_id varchar(160),
  ADD COLUMN IF NOT EXISTS lease_token uuid,
  ADD COLUMN IF NOT EXISTS lease_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS heartbeat_at timestamptz,
  ADD COLUMN IF NOT EXISTS retryable boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS agent_runs_claimable_idx
  ON agent_runs (created_at)
  WHERE status = 'queued';

CREATE INDEX IF NOT EXISTS agent_runs_expired_lease_idx
  ON agent_runs (lease_expires_at)
  WHERE status = 'running';

ALTER TABLE agent_runs
  DROP CONSTRAINT IF EXISTS agent_runs_lease_consistency_check;
ALTER TABLE agent_runs
  ADD CONSTRAINT agent_runs_lease_consistency_check CHECK (
    (status <> 'running' OR (worker_id IS NOT NULL AND lease_token IS NOT NULL AND lease_expires_at IS NOT NULL))
    AND (status = 'running' OR (lease_token IS NULL AND lease_expires_at IS NULL))
  ) NOT VALID;
