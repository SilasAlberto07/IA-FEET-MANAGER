-- Fundação da Fase 1.
-- Regra: toda tabela de negócio tem organization_id, e as chaves estrangeiras compostas
-- (organization_id, id) impedem ligar registros de empresas diferentes.

CREATE TABLE organizations (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  timezone    text,                       -- NULL = TBD
  currency    char(3) NOT NULL DEFAULT 'USD',
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL,
  name          text NOT NULL,
  password_hash text NOT NULL,
  locale        text NOT NULL DEFAULT 'pt-BR' CHECK (locale IN ('pt-BR', 'en-US')),
  is_active     boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_unique ON users (lower(email));

CREATE TABLE permissions (
  key         text PRIMARY KEY,
  description text NOT NULL
);

CREATE TABLE roles (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  key             text NOT NULL,
  name            text NOT NULL,
  UNIQUE (organization_id, key),
  UNIQUE (organization_id, id)
);

CREATE TABLE role_permissions (
  role_id        uuid NOT NULL REFERENCES roles (id) ON DELETE CASCADE,
  permission_key text NOT NULL REFERENCES permissions (key) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_key)
);

-- Liga usuário + empresa + papel. O mesmo usuário poderá ter papéis diferentes em empresas diferentes.
CREATE TABLE organization_members (
  organization_id uuid NOT NULL REFERENCES organizations (id),
  user_id         uuid NOT NULL REFERENCES users (id),
  role_id         uuid NOT NULL,
  PRIMARY KEY (organization_id, user_id),
  FOREIGN KEY (organization_id, role_id) REFERENCES roles (organization_id, id)
);

CREATE TABLE sessions (
  token_hash      text PRIMARY KEY,       -- só o hash; o token fica apenas no cookie
  organization_id uuid NOT NULL,
  user_id         uuid NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz NOT NULL,
  FOREIGN KEY (organization_id, user_id) REFERENCES organization_members (organization_id, user_id) ON DELETE CASCADE
);
CREATE INDEX sessions_expires ON sessions (expires_at);

CREATE TABLE agents (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  key             text NOT NULL,
  name            text NOT NULL,
  title           text NOT NULL,
  description     text NOT NULL DEFAULT '',
  status          text NOT NULL DEFAULT 'inactive' CHECK (status IN ('inactive', 'active', 'paused')),
  UNIQUE (organization_id, key),
  UNIQUE (organization_id, id)
);

CREATE TABLE tasks (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     uuid NOT NULL REFERENCES organizations (id),
  title               text NOT NULL,
  description         text NOT NULL DEFAULT '',
  status              text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'done', 'cancelled')),
  priority            text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high')),
  due_at              timestamptz,
  created_by_user_id  uuid,
  created_by_agent_id uuid,
  is_demo             boolean NOT NULL DEFAULT false,
  created_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id),
  CHECK (num_nonnulls(created_by_user_id, created_by_agent_id) <= 1),
  FOREIGN KEY (organization_id, created_by_user_id) REFERENCES organization_members (organization_id, user_id),
  FOREIGN KEY (organization_id, created_by_agent_id) REFERENCES agents (organization_id, id)
);
CREATE INDEX tasks_by_status ON tasks (organization_id, status);

CREATE TABLE task_assignments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  task_id         uuid NOT NULL,
  user_id         uuid,
  agent_id        uuid,
  assigned_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(user_id, agent_id) = 1),   -- pessoa OU agente
  UNIQUE NULLS NOT DISTINCT (task_id, user_id, agent_id),
  FOREIGN KEY (organization_id, task_id) REFERENCES tasks (organization_id, id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id, user_id) REFERENCES organization_members (organization_id, user_id),
  FOREIGN KEY (organization_id, agent_id) REFERENCES agents (organization_id, id)
);

CREATE TABLE conversations (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  user_id         uuid NOT NULL,
  agent_id        uuid NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id),
  UNIQUE (organization_id, user_id, agent_id),
  FOREIGN KEY (organization_id, user_id) REFERENCES organization_members (organization_id, user_id),
  FOREIGN KEY (organization_id, agent_id) REFERENCES agents (organization_id, id)
);

CREATE TABLE conversation_messages (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  sender_type     text NOT NULL CHECK (sender_type IN ('user', 'agent', 'system')),
  body            text NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  created_at      timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, conversation_id) REFERENCES conversations (organization_id, id) ON DELETE CASCADE
);
CREATE INDEX messages_by_conversation ON conversation_messages (conversation_id, id);

CREATE TABLE notifications (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  user_id         uuid NOT NULL,
  severity        text NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
  title           text NOT NULL,
  body            text NOT NULL DEFAULT '',
  read_at         timestamptz,
  is_demo         boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, user_id) REFERENCES organization_members (organization_id, user_id)
);
CREATE INDEX notifications_inbox ON notifications (organization_id, user_id, created_at DESC);

CREATE TABLE approvals (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id       uuid NOT NULL REFERENCES organizations (id),
  requested_by_agent_id uuid,
  title                 text NOT NULL,
  description           text NOT NULL DEFAULT '',
  payload               jsonb NOT NULL DEFAULT '{}',
  status                text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_by_user_id    uuid,
  decided_at            timestamptz,
  is_demo               boolean NOT NULL DEFAULT false,
  created_at            timestamptz NOT NULL DEFAULT now(),
  -- decisão sempre tem autor e data; pendente nunca tem
  CHECK ((status = 'pending') = (decided_by_user_id IS NULL) AND (status = 'pending') = (decided_at IS NULL)),
  FOREIGN KEY (organization_id, requested_by_agent_id) REFERENCES agents (organization_id, id),
  FOREIGN KEY (organization_id, decided_by_user_id) REFERENCES organization_members (organization_id, user_id)
);
CREATE INDEX approvals_by_status ON approvals (organization_id, status);

CREATE TABLE audit_logs (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id uuid REFERENCES organizations (id),   -- NULL só em login com e-mail desconhecido
  actor_type      text NOT NULL CHECK (actor_type IN ('user', 'agent', 'system')),
  actor_id        uuid,
  action          text NOT NULL,
  entity_type     text,
  entity_id       text,
  metadata        jsonb NOT NULL DEFAULT '{}',
  ip              text,
  request_id      text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_recent ON audit_logs (organization_id, id DESC);

-- Auditoria só aceita inclusão.
CREATE FUNCTION audit_logs_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only';
END $$;
CREATE TRIGGER audit_logs_no_change BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_append_only();
CREATE TRIGGER audit_logs_no_truncate BEFORE TRUNCATE ON audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION audit_logs_append_only();

CREATE TABLE integration_configurations (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  provider        text NOT NULL CHECK (provider IN ('demo', 'rental_platform')),
  is_active       boolean NOT NULL DEFAULT false,
  settings        jsonb NOT NULL DEFAULT '{}',  -- nunca segredos
  secret_ref      text,                         -- NOME da variável de ambiente, nunca o valor
  UNIQUE (organization_id, provider)
);
-- no máximo um provedor ativo por empresa
CREATE UNIQUE INDEX integration_one_active ON integration_configurations (organization_id) WHERE is_active;
