# Banco de dados

PostgreSQL 15 ou mais novo. Testado na versão 16. O esquema está em `packages/database/migrations`.

## Opção A: sem instalar nada

`npm run setup` usa o **PGlite**, um PostgreSQL que roda dentro do próprio projeto, na pasta `.data`. Serve só para desenvolvimento e aceita um programa por vez: pare o `npm run dev` antes de rodar comandos `db:`.

## Opção B: PostgreSQL instalado

1. Crie o banco: `createdb fleet_dev`
2. Em `.env.development`, troque: `DATABASE_URL=postgres://usuario:senha@localhost:5432/fleet_dev`
3. Rode `npm run setup`

## Comandos

| Comando | O que faz |
|---|---|
| `npm run db:migrate` | Aplica as migrações que faltam |
| `npm run db:seed` | Migra e cria os dados demo, se o banco estiver vazio |
| `npm run db:reset` | Apaga e recria. Só em desenvolvimento e só em banco local |
| `npm run db:bootstrap` | Cria a primeira empresa e o proprietário, sem tarefas nem alertas demo |

## Tabelas

| Tabela | Guarda |
|---|---|
| `organizations` | Empresas |
| `users`, `organization_members` | Pessoas, e qual papel têm em cada empresa |
| `roles`, `permissions`, `role_permissions` | Papéis e o que cada um pode fazer |
| `sessions` | Sessões abertas (só o hash do token) |
| `agents` | Agentes de IA |
| `tasks`, `task_assignments` | Tarefas, e a pessoa ou agente responsável |
| `conversations`, `conversation_messages` | Conversas com agentes |
| `notifications` | Avisos por usuário |
| `approvals` | Pedidos que dependem de decisão humana |
| `audit_logs` | Histórico, só com inclusão |
| `integration_configurations` | Fonte de dados ativa |

Veículos, reservas, clientes e finanças **não têm tabela**: vêm do provedor de dados. Criar essas tabelas antes de conhecer o sistema real seria adivinhação.

## Regras garantidas pelo banco

- Dados de cada empresa têm `organization_id`, e chaves compostas impedem ligar registros de empresas diferentes. Exceções: `users` e `permissions` são globais, e `role_permissions` herda a empresa do papel.
- `audit_logs` recusa alteração, exclusão e truncamento.
- Só um provedor ativo por empresa.
- Uma aprovação decidida sempre tem autor e data.

## Mudar o esquema

Crie `0002_nome.sql`. Nunca edite uma migração já aplicada: o sistema compara e recusa.
