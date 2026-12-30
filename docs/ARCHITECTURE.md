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

React, Vite e React Router. `src/nav.ts` é a lista única das seções. `src/lib/api.ts` faz todas as chamadas. `src/lib/i18n.ts` guarda os textos; o TypeScript acusa qualquer texto sem tradução. As cores ficam no início de `src/styles.css`. Os gráficos e o mapa são desenhados em SVG, sem biblioteca externa. No celular, as tabelas viram cartões e o menu fica embaixo.

## Aplicativo instalável

O sistema é um site instalável (PWA). `public/manifest.webmanifest` define nome e ícones, e `src/lib/install.ts` cuida do botão no menu da conta. No iPhone, a instalação é pelo Safari, em Compartilhar e Adicionar à Tela de Início. Não há loja nem taxa.

`public/sw.js` guarda no aparelho só as telas, nunca os dados de `/api`, e só funciona na versão compilada. Fora do próprio computador, instalar exige um servidor com HTTPS.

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

## Vigilância automática

A cada minuto, o servidor compara a operação com regras simples (`services/detection.ts`) e atualiza os alertas (`services/monitor.ts`). **Não usa IA:** o resultado é sempre o mesmo para os mesmos dados, e não tem custo.

1. Problema novo: cria um alerta, uma tarefa para o agente responsável, um aviso e um registro de auditoria.
2. Problema que continua: não repete o aviso, a não ser que piore.
3. Problema que sumiu: encerra o alerta e a tarefa.

| Agente | O que a regra procura |
|---|---|
| James | Revisão a 500 milhas ou 7 dias, ou vencida, sem oficina marcada |
| Michael | Duas locações no mesmo carro, retirada durante a oficina, devolução atrasada, contrato a 7 dias do fim |
| David | Oficina atrasada, carro parado há 5 dias |
| Emily | Semanas em atraso, um alerta por motorista. Crítico com 2 semanas ou 7 dias |
| Olivia | Repasse a 3 dias do prazo ou atrasado |
| Sarah | Reclamação sem solução há 1 dia, crítica a partir de 3 |
| Daniel | Cobrança diferente do valor da reserva |
| Alexandra | Receita da semana 20% acima ou abaixo da anterior |

Os limites são proposta e ficam no início de `detection.ts`. O agente aparece como responsável, mas ainda não age: quem encontra é a regra.

Os botões **Criar problema** e **Simular solução** só funcionam com dados demo. As soluções simuladas são o ponto de partida das ferramentas que os agentes terão.

## Notificações

`services/notifications.ts` tem o contrato `NotificationChannel` e o canal interno, que grava no banco. A tela consulta a cada 20 segundos. Avisos e críticos da vigilância geram notificação; informações ficam só na lista.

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
