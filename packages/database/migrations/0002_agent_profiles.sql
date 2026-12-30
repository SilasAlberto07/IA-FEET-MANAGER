-- Perfil completo dos agentes. Cadastrar não é implementar: todos nascem como "planned".

ALTER TABLE agents DROP CONSTRAINT agents_status_check;
UPDATE agents SET status = 'planned';
ALTER TABLE agents ALTER COLUMN status SET DEFAULT 'planned';
ALTER TABLE agents DROP COLUMN description;

ALTER TABLE agents
  ADD COLUMN position             integer NOT NULL DEFAULT 0,
  ADD COLUMN department           text NOT NULL DEFAULT '',
  ADD COLUMN responsibilities     jsonb NOT NULL DEFAULT '{}',   -- {"pt-BR": [...], "en-US": [...]}
  ADD COLUMN reports_to_agent_id  uuid,                          -- NULL = responde direto ao Silas
  ADD COLUMN planned_permissions  text[] NOT NULL DEFAULT '{}',  -- só planejamento: não concede acesso
  ADD COLUMN instructions_ready   boolean NOT NULL DEFAULT false,
  ADD COLUMN permissions_ready    boolean NOT NULL DEFAULT false,
  ADD COLUMN tools_ready          boolean NOT NULL DEFAULT false,
  ADD COLUMN functionality_ready  boolean NOT NULL DEFAULT false,
  ADD COLUMN tests_passed         boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT agents_reports_to_fk FOREIGN KEY (organization_id, reports_to_agent_id) REFERENCES agents (organization_id, id),
  ADD CONSTRAINT agents_not_own_boss CHECK (reports_to_agent_id <> id),
  ADD CONSTRAINT agents_status_check CHECK (status IN ('planned', 'in_development', 'active', 'paused')),
  -- Ninguém vira "active" sem instruções, permissões, ferramentas, funcionamento e testes.
  ADD CONSTRAINT agents_operational_only_when_ready CHECK (
    status IN ('planned', 'in_development')
    OR (instructions_ready AND permissions_ready AND tools_ready AND functionality_ready AND tests_passed)
  );
