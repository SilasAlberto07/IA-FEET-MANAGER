# Integrações

`FleetDataProvider` é a única porta para dados da locadora. Telas, serviços e agentes dependem do contrato, não do sistema por trás.

| Provedor | Estado |
|---|---|
| `DemoDataProvider` | Ativo. Dados inventados, sem acesso externo |
| `RentalPlatformProvider` | Lugar reservado. Recusa toda chamada com `integration_not_configured` |

Cada resposta informa a origem (`source`). É ela que liga a etiqueta **DEMO DATA** na tela. Sem provedor ativo, o sistema mostra erro e nunca volta sozinho para dados demo.

## Dados simulados

Ficam no banco, com `source = 'demo'`. O código está em `packages/database/src/simulation.ts`.

- A locadora simulada tem 12 Toyota Corolla, 24 motoristas e 4 investidores, com contratos de várias semanas e cobrança semanal. Ela avança um dia por vez.
- O diretor liga e desliga a demonstração em Configurações. Desligada, nada inventado aparece e nada é apagado.
- Se o computador ficar desligado, ela recupera os dias perdidos quando o sistema liga, até 45.
- Dados reais usarão `source = 'rental_platform'`. As chaves do banco impedem ligar um registro simulado a um real, e nenhuma consulta mistura os dois.

## Para ligar o sistema real, preciso saber

- [x] Sistema próprio da Fasttrack, com app para clientes, parceiros e equipe
- [ ] API: é provável que exista, porque o app usa uma, mas falta confirmar com quem desenvolveu
- [ ] Autorização do dono, documentação e ambiente de teste: TBD
- [ ] Forma de acesso (chave, OAuth, exportação de arquivo): TBD
- [ ] Quais dados podem ser lidos e quais podem ser alterados: TBD
- [ ] Limites de uso e frequência de atualização: TBD

Depois disso: implementar `RentalPlatformProvider`, guardar a credencial em variável de ambiente, testar em ambiente separado e só então ativá-lo em `integration_configurations`.

## Mapa e velocidade

Vêm de `getTelemetry`. Na demo, todos os carros aparecem: os alugados andam com o relógio, e os outros ficam no pátio ou na oficina. Posições e trajetos são inventados sobre um mapa que não é uma cidade real. Com dados reais, isso depende de um rastreador nos carros. Se a fonte não tiver rastreamento, `getTelemetry` devolve `null` e o painel esconde o mapa.

- [ ] Os carros têm rastreador? Qual fornecedor: TBD
- [ ] Serviço de mapa real e custo: TBD
- [ ] Aviso ao cliente sobre rastreamento, conforme a lei do estado: TBD, com orientação jurídica

A posição passará a usar latitude e longitude, o que muda o tipo `MapPoint` e a tela do mapa.

O contrato atual é **somente leitura**.
