CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nickname VARCHAR(64) NOT NULL,
  avatar_url TEXT,
  role VARCHAR(16) NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'reviewer', 'admin')),
  trust_score NUMERIC(5, 2) NOT NULL DEFAULT 50.00,
  status VARCHAR(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE user_identities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider VARCHAR(32) NOT NULL,
  provider_subject VARCHAR(128) NOT NULL,
  union_id VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, provider_subject)
);

CREATE TABLE auth_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_token_hash TEXT NOT NULL,
  device_id VARCHAR(128),
  device_name VARCHAR(128),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE parks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(128) NOT NULL,
  district VARCHAR(64) NOT NULL,
  latitude NUMERIC(10, 7) NOT NULL,
  longitude NUMERIC(10, 7) NOT NULL,
  base_severity NUMERIC(4, 2) NOT NULL DEFAULT 2.00,
  status VARCHAR(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE subscription_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(64) NOT NULL,
  level VARCHAR(16) NOT NULL CHECK (level IN ('free', 'member')),
  price_cents INTEGER NOT NULL,
  duration_days INTEGER NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE user_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES subscription_plans(id),
  level VARCHAR(16) NOT NULL CHECK (level IN ('free', 'member')),
  starts_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE payment_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES subscription_plans(id),
  amount_cents INTEGER NOT NULL,
  currency VARCHAR(8) NOT NULL DEFAULT 'CNY',
  status VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'cancelled', 'refunded')),
  provider VARCHAR(32) NOT NULL,
  provider_order_no VARCHAR(128),
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  park_id UUID NOT NULL REFERENCES parks(id),
  original_text TEXT NOT NULL,
  normalized_text TEXT,
  phenomenon_level SMALLINT NOT NULL CHECK (phenomenon_level BETWEEN 1 AND 4),
  body_feeling VARCHAR(32),
  scene_features JSONB NOT NULL DEFAULT '[]'::JSONB,
  uncertain BOOLEAN NOT NULL DEFAULT FALSE,
  location JSONB,
  source_type VARCHAR(32) NOT NULL DEFAULT 'user_upload',
  confidence_score NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
  review_status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (review_status IN ('pending', 'ai_flagged', 'approved', 'rejected', 'offline')),
  publish_scope VARCHAR(20) NOT NULL DEFAULT 'private'
    CHECK (publish_scope IN ('private', 'summary_only', 'member_plus', 'offline')),
  ai_status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (ai_status IN ('pending', 'processing', 'completed', 'failed')),
  rejected_reason TEXT,
  approved_at TIMESTAMPTZ,
  offline_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE report_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  storage_provider VARCHAR(16) NOT NULL,
  bucket_name VARCHAR(128) NOT NULL,
  object_key VARCHAR(255) NOT NULL UNIQUE,
  origin_file_name VARCHAR(255),
  mime_type VARCHAR(128) NOT NULL,
  file_size BIGINT NOT NULL,
  sha256 CHAR(64),
  width INTEGER,
  height INTEGER,
  review_status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (review_status IN ('pending', 'approved', 'rejected')),
  visibility_scope VARCHAR(20) NOT NULL DEFAULT 'reviewer_only'
    CHECK (visibility_scope IN ('reviewer_only', 'member_only', 'hidden')),
  moderation_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE report_ai_outputs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL UNIQUE REFERENCES reports(id) ON DELETE CASCADE,
  public_summary TEXT,
  member_summary TEXT,
  member_advice TEXT,
  extracted_tags JSONB NOT NULL DEFAULT '[]'::JSONB,
  extracted_risks JSONB NOT NULL DEFAULT '[]'::JSONB,
  confidence_score NUMERIC(5, 2),
  model_name VARCHAR(64),
  model_version VARCHAR(64),
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE moderation_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  task_type VARCHAR(20) NOT NULL CHECK (task_type IN ('text', 'asset', 'ai', 'publication')),
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'in_progress', 'done', 'cancelled')),
  assignee_user_id UUID REFERENCES users(id),
  priority SMALLINT NOT NULL DEFAULT 5,
  due_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE moderation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  asset_id UUID REFERENCES report_assets(id) ON DELETE SET NULL,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_type VARCHAR(16) NOT NULL CHECK (actor_type IN ('system', 'reviewer', 'admin')),
  action VARCHAR(32) NOT NULL,
  reason TEXT,
  detail JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE report_confirmations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  confirmation_type VARCHAR(20) NOT NULL DEFAULT 'support'
    CHECK (confirmation_type IN ('support', 'contradict')),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (report_id, user_id)
);

CREATE TABLE audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_role VARCHAR(16),
  action VARCHAR(64) NOT NULL,
  resource_type VARCHAR(32) NOT NULL,
  resource_id UUID,
  ip INET,
  user_agent TEXT,
  detail JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_reports_park_id_created_at ON reports (park_id, created_at DESC);
CREATE INDEX idx_reports_review_status ON reports (review_status);
CREATE INDEX idx_reports_publish_scope ON reports (publish_scope);
CREATE INDEX idx_report_assets_report_id ON report_assets (report_id);
CREATE INDEX idx_report_ai_outputs_report_id ON report_ai_outputs (report_id);
CREATE INDEX idx_moderation_tasks_status_priority ON moderation_tasks (status, priority DESC, created_at ASC);
CREATE INDEX idx_user_subscriptions_user_id_status ON user_subscriptions (user_id, status);
CREATE INDEX idx_payment_orders_user_id_status ON payment_orders (user_id, status);
