# Arquitetura

```
Navegador ──/api──> API (Fastify) ──> PostgreSQL
 (React)              │
                      ├──> FleetDataProvider ──> dados demo (hoje) ou sistema real (TBD)
                      └──> AgentOrchestrator ──> desligado na Fase 1
```

O navegador só conversa com a API. Só a API acessa o banco e as integrações.

## Pastas

| Pasta | Responsabilidade |
|---|---|
| `apps/web` | Telas, textos em português e inglês |
| `apps/api` | Rotas, login, permissões, auditoria, erros |
| `packages/shared` | Tipos e lista de permissões usados pelos dois lados |
| `packages/database` | Migrações SQL, conexão, senhas, dados demo |
| `packages/integrations` | Contrato e provedores de dados da locadora |
| `packages/agents` | Contratos da orquestração de agentes |
| `scripts` | Preparação do ambiente |

## Frontend

React, Vite e React Router. `src/nav.ts` é a lista única das 11 seções. `src/lib/api.ts` faz todas as chamadas. `src/lib/i18n.ts` guarda os textos; o TypeScript acusa qualquer texto sem tradução. As cores ficam no início de `src/styles.css`. Os gráficos e o mapa são desenhados em SVG, sem biblioteca externa. No celular, as tabelas viram cartões e o menu fica embaixo.

## Backend

Fastify. As rotas ficam em `src/routes` e a lógica reaproveitável em `src/services`. Entradas são validadas com Zod. O SQL é escrito direto, sempre com parâmetros, sem ORM: são poucas consultas e fica mais fácil de entender.

## Autenticação e autorização

Ver [SECURITY.md](SECURITY.md).

## Limite dos agentes

`packages/agents` define as regras que a próxima fase deve cumprir:

1. O agente só age por ferramentas registradas (`AgentTool`), nunca direto no banco ou no provedor.
2. Cada ferramenta exige uma permissão e declara se lê ou altera.
3. Ferramentas que alteram algo passam por aprovação humana, salvo regra em contrário (TBD).
4. Toda execução gera auditoria.

Hoje só existe o `DisabledOrchestrator`, que responde "indisponível". As regras acima são contrato: ainda não há código que as aplique, porque não há ferramentas.

## Notificações

`services/notifications.ts` tem o contrato `NotificationChannel` e o canal interno, que grava no banco. A tela consulta a cada 20 segundos. Nenhum evento do sistema dispara notificações ainda; as que aparecem são demo.

## Auditoria

`services/audit.ts` grava o registro na mesma transação da mudança. São registrados login, falha de login, saída, decisão de aprovação, mensagem enviada a agente e criação de empresa. O texto das conversas não vai para a auditoria.

## Erros

Todo erro sai no formato `{ error: { code, message, requestId } }`. Detalhes técnicos ficam só no log do servidor, ligados pelo `requestId`.

## Ambientes

| Ambiente | Arquivo | Banco |
|---|---|---|
| Desenvolvimento | `.env.development` | PGlite (embutido) ou PostgreSQL |
| Teste | `.env.test` (opcional) | Memória ou PostgreSQL |
| Produção | `.env.production` | Somente PostgreSQL |

Configuração inválida impede o servidor de iniciar.
