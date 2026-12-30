-- Operação da locadora e vigilância automática.
-- "source" separa o que é simulado do que é real: nenhuma consulta mistura os dois.

CREATE TABLE vehicles (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    uuid NOT NULL REFERENCES organizations (id),
  source             text NOT NULL CHECK (source IN ('demo', 'rental_platform')),
  code               text NOT NULL,
  plate              text NOT NULL,
  make               text NOT NULL,
  model              text NOT NULL,
  year               integer NOT NULL,
  category           text NOT NULL,
  color              text NOT NULL,
  odometer_miles     integer NOT NULL CHECK (odometer_miles >= 0),
  daily_rate_cents   integer NOT NULL CHECK (daily_rate_cents >= 0),
  next_service_miles integer NOT NULL,
  next_service_date  date NOT NULL,
  UNIQUE (organization_id, source, code),
  UNIQUE (organization_id, source, id)
);

CREATE TABLE customers (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  source          text NOT NULL CHECK (source IN ('demo', 'rental_platform')),
  code            text NOT NULL,
  name            text NOT NULL,
  email           text NOT NULL,
  phone           text NOT NULL,
  UNIQUE (organization_id, source, code),
  UNIQUE (organization_id, source, id)
);

CREATE TABLE reservations (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  source          text NOT NULL,
  code            text NOT NULL,
  vehicle_id      uuid NOT NULL,
  customer_id     uuid NOT NULL,
  start_date      date NOT NULL,
  end_date        date NOT NULL,
  status          text NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'picked_up', 'returned', 'cancelled')),
  total_cents     integer NOT NULL CHECK (total_cents >= 0),
  CHECK (end_date >= start_date),
  UNIQUE (organization_id, source, code),
  UNIQUE (organization_id, source, id),
  -- a chave inclui "source": reserva simulada nunca aponta para carro real, e vice-versa
  FOREIGN KEY (organization_id, source, vehicle_id) REFERENCES vehicles (organization_id, source, id),
  FOREIGN KEY (organization_id, source, customer_id) REFERENCES customers (organization_id, source, id)
);
CREATE INDEX reservations_by_vehicle ON reservations (vehicle_id, start_date);

CREATE TABLE payments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  source          text NOT NULL,
  code            text NOT NULL,
  reservation_id  uuid NOT NULL,
  amount_cents    integer NOT NULL CHECK (amount_cents >= 0),
  due_date        date NOT NULL,
  paid_on         date,
  UNIQUE (organization_id, source, code),
  FOREIGN KEY (organization_id, source, reservation_id) REFERENCES reservations (organization_id, source, id)
);
CREATE INDEX payments_by_reservation ON payments (reservation_id);

CREATE TABLE maintenance_orders (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  source          text NOT NULL,
  code            text NOT NULL,
  vehicle_id      uuid NOT NULL,
  service         text NOT NULL,
  start_date      date NOT NULL,
  end_date        date NOT NULL,
  cost_cents      integer NOT NULL CHECK (cost_cents >= 0),
  status          text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'in_progress', 'completed')),
  CHECK (end_date >= start_date),
  UNIQUE (organization_id, source, code),
  FOREIGN KEY (organization_id, source, vehicle_id) REFERENCES vehicles (organization_id, source, id)
);

CREATE TABLE customer_cases (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  source          text NOT NULL,
  code            text NOT NULL,
  customer_id     uuid NOT NULL,
  subject         text NOT NULL,
  opened_on       date NOT NULL,
  resolved_on     date,
  UNIQUE (organization_id, source, code),
  FOREIGN KEY (organization_id, source, customer_id) REFERENCES customers (organization_id, source, id)
);

-- Até que dia a simulação avançou e quando a vigilância rodou pela última vez.
CREATE TABLE monitor_state (
  organization_id   uuid PRIMARY KEY REFERENCES organizations (id),
  simulated_through date,
  last_run_at       timestamptz
);

-- O que a vigilância encontrou. Enquanto o problema existir, há um único registro aberto por "dedupe_key".
CREATE TABLE findings (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  source          text NOT NULL CHECK (source IN ('demo', 'rental_platform')),
  rule            text NOT NULL,
  dedupe_key      text NOT NULL,
  entity_code     text,
  agent_id        uuid NOT NULL,
  task_id         uuid NOT NULL,
  severity        text NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
  title           text NOT NULL,
  detail          text NOT NULL,
  opened_at       timestamptz NOT NULL DEFAULT now(),
  resolved_at     timestamptz,
  FOREIGN KEY (organization_id, agent_id) REFERENCES agents (organization_id, id),
  FOREIGN KEY (organization_id, task_id) REFERENCES tasks (organization_id, id)
);
CREATE UNIQUE INDEX findings_one_open ON findings (organization_id, source, dedupe_key) WHERE resolved_at IS NULL;

-- Nova permissão: usar os botões de simulação. Só o proprietário recebe.
INSERT INTO permissions (key, description) VALUES ('simulation:run', 'Simular problemas e soluções') ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role_id, permission_key) SELECT id, 'simulation:run' FROM roles WHERE key = 'owner' ON CONFLICT DO NOTHING;

-- Os avisos e tarefas de exemplo dão lugar aos que a vigilância cria. Nada é apagado.
UPDATE tasks SET status = 'cancelled' WHERE is_demo AND status IN ('open', 'in_progress');
UPDATE notifications SET read_at = now() WHERE is_demo AND read_at IS NULL;
