ALTER TABLE repository_bindings
  ADD COLUMN IF NOT EXISTS active_branch varchar(255) NOT NULL DEFAULT 'main',
  ADD COLUMN IF NOT EXISTS protected_branches jsonb NOT NULL DEFAULT '["main", "master"]'::jsonb,
  ADD COLUMN IF NOT EXISTS allowed_branch_prefixes jsonb NOT NULL DEFAULT '["feature/"]'::jsonb;
