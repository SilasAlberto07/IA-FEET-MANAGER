# Organização de IA

Os dez agentes estão cadastrados no banco e visíveis em **Agentes de IA**. **Cadastro não significa funcionamento:** hoje todos estão como **PLANNED** e nenhum opera.

```
Dono da empresa (vê tudo e também aprova)
└─ Silas, diretor (administra e decide, único funcionário humano)
   ├─ Alex, gerente geral de IA
   │  ├─ Sarah, atendimento
   │  ├─ Michael, locações
   │  ├─ David, frota
   │  ├─ Emily, financeiro: cobrança semanal dos motoristas
   │  ├─ Olivia, investidores: carros, repasses e relatórios deles
   │  ├─ James, manutenção
   │  ├─ Sophia, comercial e marketing
   │  └─ Alexandra, inteligência de negócios
   └─ Daniel, auditor independente
```

## O que foi confirmado

- Nomes e áreas dos agentes. Investidores têm uma responsável só deles, separada do financeiro. O nome Olivia é provisório.
- O AI Fleet Manager administra o sistema que a locadora já usa. Silas é o diretor e o único funcionário humano. Acima dele está o dono da empresa.
- Preços, reembolsos, pagamentos e contratos sempre dependem de aprovação, de Silas ou do dono.
- Silas poderá conversar com Alex ou direto com qualquer agente. Alex chama só os departamentos necessários.
- Atuação proativa e reativa. Português com Silas, inglês com clientes.
- Todos começam como PLANNED. Alex muda quando sua implementação começar, na Fase 2.

## O que é proposta, a confirmar

- **Cargos, responsabilidades e permissões** de cada agente. O texto completo está em `packages/shared/src/agents.ts`.
- **Hierarquia.** Daniel responde direto a Silas e só lê: quem fiscaliza não deve responder a quem é fiscalizado.
- **Rotinas:** alterar reservas, veículos e manutenções, responder clientes, lembrar pagamentos e publicar campanhas só acontecem sem aprovação depois que Silas autorizar cada rotina.

## Permissões

O diretor escolhe em **Configurações** o que cada agente pode fazer: não pode, pede aprovação ou faz sozinho. Começa assim: consultas liberadas e todo o resto pedindo aprovação. Preço, reembolso, pagamento, contrato e repasse a investidores nunca aceitam "faz sozinho"; o banco também recusa.

As escolhas ficam em `agent_permissions`. Nenhum agente opera ainda, então elas só terão efeito quando ele for implementado, e a execução de cada ação terá que consultar essa tabela.

## Status

| Status | Significado |
|---|---|
| `planned` | Cadastrado, sem implementação |
| `in_development` | Implementação em andamento, ainda não opera |
| `active` | Em operação |
| `paused` | Pronto, mas desligado |

O banco só aceita `active` ou `paused` com os cinco itens concluídos: instruções, permissões, ferramentas, funcionamento e testes.

## A definir

- O que conta como alerta importante: TBD
- Horário do relatório diário: TBD
- Modelo de IA e limite de gastos: TBD

As regras técnicas estão em [ARCHITECTURE.md](ARCHITECTURE.md#limite-dos-agentes).

## Mudar um agente

Edite `packages/shared/src/agents.ts` e abra o `Iniciar.bat`. O perfil é atualizado no banco, sem mexer no status.
