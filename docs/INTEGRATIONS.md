# Integrações

`FleetDataProvider` é a única porta para dados da locadora. Telas, serviços e agentes dependem do contrato, não do sistema por trás.

| Provedor | Estado |
|---|---|
| `DemoDataProvider` | Ativo. Dados inventados, sem acesso externo |
| `RentalPlatformProvider` | Lugar reservado. Recusa toda chamada com `integration_not_configured` |

Cada resposta informa a origem (`source`). É ela que liga a etiqueta **DEMO DATA** na tela. Sem provedor ativo, o sistema mostra erro e nunca volta sozinho para dados demo.

Os dados demo são calculados em relação a hoje: 12 veículos, 18 clientes e uma agenda que não coloca o mesmo carro em dois lugares.

## Para ligar o sistema real, preciso saber

- [ ] Nome do sistema usado pela locadora: TBD
- [ ] Tem API? Documentação e ambiente de teste: TBD
- [ ] Forma de acesso (chave, OAuth, exportação de arquivo): TBD
- [ ] Quais dados podem ser lidos e quais podem ser alterados: TBD
- [ ] Limites de uso e frequência de atualização: TBD

Depois disso: implementar `RentalPlatformProvider`, guardar a credencial em variável de ambiente, testar em ambiente separado e só então ativá-lo em `integration_configurations`.

## Mapa, velocidade e combustível

Vêm de `getTelemetry`. Na demo, posições e trajetos são inventados sobre um mapa que não é uma cidade real. Com dados reais, isso depende de um rastreador nos carros. Se a fonte não tiver rastreamento, `getTelemetry` devolve `null` e o painel esconde o mapa, a distância e o combustível.

- [ ] Os carros têm rastreador? Qual fornecedor: TBD
- [ ] Serviço de mapa real e custo: TBD
- [ ] Aviso ao cliente sobre rastreamento, conforme a lei do estado: TBD, com orientação jurídica

A posição passará a usar latitude e longitude, o que muda o tipo `MapPoint` e a tela do mapa.

O contrato atual é **somente leitura**.
