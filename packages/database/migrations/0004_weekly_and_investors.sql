-- Modelo real da Fasttrack: aluguel cobrado por semana e carros de investidores.
-- E controle do diretor: acessos, demo ligada ou desligada, e o papel do dono da empresa.

-- A locadora simulada é recriada no modelo novo. Só dados inventados (source = 'demo') são apagados.
UPDATE tasks SET status = 'done' WHERE id IN (SELECT task_id FROM findings WHERE source = 'demo' AND resolved_at IS NULL);
UPDATE findings SET resolved_at = now() WHERE source = 'demo' AND resolved_at IS NULL;
UPDATE notifications SET read_at = now() WHERE is_demo AND read_at IS NULL;
DELETE FROM payments WHERE source = 'demo';
DELETE FROM reservations WHERE source = 'demo';
DELETE FROM maintenance_orders WHERE source = 'demo';
DELETE FROM customer_cases WHERE source = 'demo';
DELETE FROM customers WHERE source = 'demo';
DELETE FROM vehicles WHERE source = 'demo';
UPDATE monitor_state SET simulated_through = NULL;

CREATE TABLE investors (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  source          text NOT NULL CHECK (source IN ('demo', 'rental_platform')),
  code            text NOT NULL,
  name            text NOT NULL,
  email           text NOT NULL,
  joined_on       date NOT NULL,
  UNIQUE (organization_id, source, code),
  UNIQUE (organization_id, source, id)
);

CREATE TABLE investor_payouts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  source          text NOT NULL,
  code            text NOT NULL,
  investor_id     uuid NOT NULL,
  month           char(7) NOT NULL,                -- AAAA-MM
  amount_cents    integer NOT NULL CHECK (amount_cents >= 0),
  due_date        date NOT NULL,
  paid_on         date,
  UNIQUE (organization_id, source, code),
  UNIQUE (investor_id, month),                     -- nunca dois repasses do mesmo mês
  FOREIGN KEY (organization_id, source, investor_id) REFERENCES investors (organization_id, source, id)
);

ALTER TABLE vehicles RENAME COLUMN daily_rate_cents TO weekly_rate_cents;
ALTER TABLE vehicles ADD COLUMN investor_id uuid;  -- NULL = carro da própria empresa
ALTER TABLE vehicles ADD CONSTRAINT vehicles_investor_fk FOREIGN KEY (organization_id, source, investor_id) REFERENCES investors (organization_id, source, id);
ALTER TABLE customers ADD COLUMN segment text NOT NULL DEFAULT 'other' CHECK (segment IN ('rideshare', 'delivery', 'au_pair', 'other'));

-- Hierarquia: o dono da empresa acima, o diretor (Silas) administra.
UPDATE roles SET key = 'director', name = 'Diretor' WHERE key = 'owner';
INSERT INTO permissions (key, description) VALUES
  ('investors:read', 'Ver investidores e repasses'),
  ('settings:manage', 'Ligar e desligar a demonstração'),
  ('users:manage', 'Criar e bloquear acessos') ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role_id, permission_key)
  SELECT r.id, p.key FROM roles r, permissions p WHERE r.key = 'director' AND p.key IN ('investors:read', 'settings:manage', 'users:manage') ON CONFLICT DO NOTHING;
INSERT INTO roles (organization_id, key, name) SELECT id, 'company_owner', 'Dono da empresa' FROM organizations ON CONFLICT DO NOTHING;
-- O dono vê tudo. Decidir, simular e administrar acessos ficam com o diretor até Silas definir outra coisa.
INSERT INTO role_permissions (role_id, permission_key)
  SELECT r.id, p.key FROM roles r, permissions p
  WHERE r.key = 'company_owner' AND p.key NOT IN ('approvals:decide', 'simulation:run', 'settings:manage', 'users:manage') ON CONFLICT DO NOTHING;

-- A empresa administrada fica em Maryland.
UPDATE organizations SET name = 'Fasttrack Rental Car', timezone = coalesce(timezone, 'America/New_York') WHERE name = 'Locadora Demo';
