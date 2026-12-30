# Projeto

**AI Fleet Manager** é o sistema que Silas, diretor, usa para administrar a **Fasttrack Rental Car LLC**, em Maryland, com a ajuda de agentes de IA.

Ele **não substitui** o sistema da empresa. Carros, motoristas e contratos continuam cadastrados lá. Este sistema lê essas informações, vigia, avisa, organiza e pede decisões.

## A empresa, pelo que é público no site e no app

- Aluga Toyota Corolla LE e Hybrid a motoristas de aplicativo, entregadores e au pairs.
- Cobrança **semanal**, no dia da semana da retirada, com taxa de entrada.
- Tem investidores, que financiam carros ou colocam os seus na frota, com repasse mensal.
- Site e app próprios. Pagamentos pelo Stripe, repasses pelo Airwallex, arquivos no Amazon S3.

A visão completa, escrita por Silas, está em [VISAO.md](VISAO.md). Ela orienta todas as decisões do projeto.

## Decisões aprovadas

| Tema | Decisão |
|---|---|
| Dono do projeto e diretor da empresa | Silas |
| Acima do diretor | Dono da empresa, com acesso a tudo |
| Papel do sistema | Agentes de IA que administram o sistema que a locadora já usa. Não substitui esse sistema |
| Equipe | Silas é o único humano; dez agentes de IA, todos planejados |
| Gerente geral de IA | Alex |
| Idiomas | Português com Silas, inglês com clientes |
| Relatórios | Consolidado diário e alertas importantes em tempo real |
| Visual | Painel escuro com verde-água e verde-limão, conforme a imagem enviada por Silas em 30/12/2026. Substitui o azul-marinho da especificação inicial |
| Frota | Toyota Corolla. A demo usa 12; a quantidade real está TBD |
| Início | Independente, com banco próprio e dados simulados. A integração vem depois |
| Sempre com aprovação de Silas | Preços, reembolsos, pagamentos e contratos |
| Rotinas | Os agentes só executam sozinhos o que Silas autorizar antes |
| Futuro | Vender para outras locadoras, com dados separados |
| Modo inicial | DEMO MODE |

## Informações que faltam (TBD)

| Informação | Valor | Onde afeta |
|---|---|---|
| API do sistema da empresa: documentação e acesso de leitura | TBD, a pedir ao dono | `RentalPlatformProvider` |
| Percentual e regras do repasse aos investidores | TBD. A demo usa 60%, inventado | Investidores |
| Idioma dos clientes | TBD. O site aceita CNH brasileira, então muitos podem falar português | Sarah |
| Rastreador nos carros (posição, velocidade, combustível) | TBD | Mapa, distância e combustível do painel |
| Tamanho e lista real da frota | TBD | Dados demo |
| Usuários e papéis reais | TBD | Papéis atuais são uma proposta |
| Quais rotinas os agentes podem executar sozinhos | TBD | Regras dos agentes |
| Cargos, hierarquia e permissões dos agentes | Proposta, a confirmar | [AI_ORGANIZATION.md](AI_ORGANIZATION.md) |
| Hospedagem | TBD | Produção |

## Fora da Fase 1

Respostas de IA, sistemas externos, envio de e-mail ou SMS, relatório automático, e cadastro ou edição manual de veículos, reservas e clientes.
