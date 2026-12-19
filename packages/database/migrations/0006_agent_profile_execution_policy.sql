ALTER TABLE agent_profiles
  ADD COLUMN IF NOT EXISTS allowed_providers jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS context_budget_tokens integer NOT NULL DEFAULT 32000,
  ADD COLUMN IF NOT EXISTS output_tokens integer NOT NULL DEFAULT 4000,
  ADD COLUMN IF NOT EXISTS max_estimated_cost_micros bigint,
  ADD COLUMN IF NOT EXISTS require_structured_output boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS allow_side_effects boolean NOT NULL DEFAULT false;
