-- O diretor cria o próprio login. O dono entra sem senha, em aparelhos ativados. O diretor define as permissões dos agentes.

ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;   -- NULL = não entra com senha

ALTER TABLE sessions
  ADD COLUMN id           uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  ADD COLUMN device_name  text,                                -- preenchido = aparelho ativado, sessão longa
  ADD COLUMN last_used_at timestamptz NOT NULL DEFAULT now();

-- Código de uso único para ativar um aparelho do dono. Só o hash fica guardado.
CREATE TABLE activation_codes (
  code_hash       text PRIMARY KEY,
  organization_id uuid NOT NULL,
  user_id         uuid NOT NULL,
  expires_at      timestamptz NOT NULL,
  FOREIGN KEY (organization_id, user_id) REFERENCES organization_members (organization_id, user_id) ON DELETE CASCADE
);

-- O que cada agente pode fazer: off = não pode; ask = pede aprovação; auto = faz sozinho.
CREATE TABLE agent_permissions (
  organization_id uuid NOT NULL,
  agent_id        uuid NOT NULL,
  permission      text NOT NULL,
  mode            text NOT NULL CHECK (mode IN ('off', 'ask', 'auto')),
  PRIMARY KEY (agent_id, permission),
  FOREIGN KEY (organization_id, agent_id) REFERENCES agents (organization_id, id) ON DELETE CASCADE,
  -- Preço, reembolso, pagamento, contrato e repasse nunca acontecem sem aprovação, nem por engano.
  CONSTRAINT agent_permissions_always_ask CHECK (
    mode <> 'auto' OR permission NOT IN ('pricing.write', 'finance.refund', 'finance.pay', 'contracts.sign', 'investors.payout'))
);

-- O dono tem acesso a tudo.
INSERT INTO role_permissions (role_id, permission_key)
  SELECT r.id, p.key FROM roles r CROSS JOIN permissions p WHERE r.key = 'company_owner' ON CONFLICT DO NOTHING;

-- Só o diretor e o dono têm acesso. A senha gerada pelo sistema deixa de valer: a tela de primeiro acesso pede uma nova.
UPDATE users SET is_active = false WHERE id IN (
  SELECT m.user_id FROM organization_members m JOIN roles r ON r.id = m.role_id WHERE r.key IN ('manager', 'viewer'));
UPDATE users SET password_hash = NULL WHERE email = 'silas@demo.local' OR id IN (
  SELECT m.user_id FROM organization_members m JOIN roles r ON r.id = m.role_id WHERE r.key = 'company_owner');
DELETE FROM sessions;
