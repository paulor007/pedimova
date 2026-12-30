# Registros de decisão de arquitetura

Cada arquivo desta pasta registra uma decisão que muda a forma do sistema ou do desenvolvimento: o contexto em que foi tomada, o que foi decidido, as consequências e as alternativas descartadas.

Um registro aceito não é editado depois. Se a decisão mudar, um registro novo a substitui, e o antigo passa a indicar qual o substituiu.

| Registro                                                 | Decisão                                                                        | Situação |
| -------------------------------------------------------- | ------------------------------------------------------------------------------ | -------- |
| [0001](0001-entregas-em-fatias-verticais.md)             | Entregas em fatias verticais, com o backend desde a E1                         | Aceita   |
| [0002](0002-contratos-de-servico-como-ponto-de-troca.md) | Contratos de serviço como ponto de troca entre demonstração e API              | Aceita   |
| [0003](0003-primeira-publicacao-ao-fim-do-m2.md)         | Primeira publicação pública ao fim do M2                                       | Aceita   |
| [0004](0004-base-do-backend.md)                          | Base do backend: Java 25, Spring Boot 4.2 e Maven                              | Aceita   |
| [0005](0005-publicacao-por-pull-request.md)              | Publicação por pull request com verificações obrigatórias                      | Aceita   |
| [0006](0006-banco-de-dados-do-servico-de-cadastros.md)   | Banco de dados do serviço de cadastros: PostgreSQL 18, Flyway e Testcontainers | Aceita   |
| [0007](0007-organizacao-do-codigo-dos-servicos.md)       | Organização do código dos serviços: por camadas                                | Aceita   |
| [0008](0008-acesso-a-dados-com-spring-data-jpa.md)       | Acesso a dados com Spring Data JPA                                             | Aceita   |
| [0009](0009-contrato-http-do-servico-de-cadastros.md)    | Contrato HTTP do serviço de cadastros                                          | Aceita   |
| [0010](0010-formatacao-do-codigo-java.md)                | Formatação do código Java                                                      | Aceita   |
| [0011](0011-gravacao-no-servico-de-cadastros.md)         | Gravação no serviço de cadastros: validação, concorrência e desativação        | Aceita, complementada por 0017 |
| [0012](0012-clientes-no-servico-de-cadastros.md)         | Clientes no serviço de cadastros: documento, endereço e busca                  | Aceita, complementada por 0017 e 0030 |
| [0013](0013-frontend-sobre-a-api-de-cadastros.md) | Frontend sobre a API do serviço de cadastros | Aceita, complementada por 0016 e 0030 |
| [0014](0014-acesso-com-keycloak.md) | Acesso com Keycloak, antes do gateway | Aceita, complementada por 0015 e 0019 |
| [0015](0015-fim-da-sessao-por-inatividade.md) | Fim da sessão por inatividade | Aceita, complementada por 0016 |
| [0016](0016-sair-de-um-cadastro-sem-perder-trabalho.md) | Sair de um cadastro sem perder trabalho | Aceita |
| [0017](0017-exclusao-definitiva-de-cadastros.md) | Exclusão definitiva de cadastros nunca usados | Aceita, complementada por 0020 e 0022 |
| [0018](0018-gateway-e-a-plataforma-com-um-comando.md) | Gateway e a plataforma com um comando | Aceita, complementada por 0019 |
| [0019](0019-token-conferido-no-gateway.md) | Token conferido no gateway e com vida mais curta | Aceita, complementada por 0020 |
| [0020](0020-servico-de-estoque.md) | Serviço de estoque com banco próprio e uso registrado antes da movimentação | Aceita, complementada por 0022 |
| [0021](0021-eventos-entre-os-servicos.md) | Eventos entre os serviços, com RabbitMQ, outbox e consumidor idempotente | Aceita, complementada por 0023, 0032 e 0033 |
| [0022](0022-servico-de-pedidos.md) | Serviço de pedidos com cadastros confirmados antes da gravação | Aceita, complementada por 0023 |
| [0023](0023-reserva-do-estoque-por-eventos.md) | Reserva do estoque por eventos, sem coordenador | Aceita |
| [0024](0024-rastreamento-com-opentelemetry-e-jaeger.md) | Rastreamento com OpenTelemetry e Jaeger | Aceita, complementada por 0031 |
| [0025](0025-servico-de-pagamentos-e-provedor-simulado.md) | Serviço de pagamentos e provedor simulado | Aceita |
| [0026](0026-pagamento-e-estorno-por-eventos.md) | Pagamento e estorno por eventos | Aceita |
| [0027](0027-entrega-do-pedido-e-baixa-do-estoque.md) | Entrega do pedido e baixa do estoque | Aceita |
| [0028](0028-servico-de-notificacoes-e-emails-de-teste.md) | Serviço de notificações e e-mails de teste | Aceita |
| [0029](0029-novas-tentativas-espacadas-de-email.md) | Novas tentativas espaçadas de e-mail | Aceita, complementada por 0033 |
| [0030](0030-indicadores-do-painel.md) | Indicadores do Painel | Aceita |
| [0031](0031-metricas-com-prometheus-e-grafana.md) | Métricas com Prometheus e Grafana | Aceita, complementada por 0034 |
| [0032](0032-trilha-de-eventos.md) | Trilha de eventos no serviço de operações | Aceita |
| [0033](0033-mensagens-com-falha-pela-tela.md) | Mensagens com falha tratadas pela tela | Aceita |
| [0034](0034-monitoramento-da-plataforma.md) | Monitoramento da plataforma numa tela | Aceita |
| [0035](0035-laboratorio-de-falhas-isolado-por-sessao.md) | Laboratório de falhas isolado por sessão | Aceita |
| [0036](0036-telas-internas-num-pacote-a-parte.md) | Telas internas num pacote à parte | Aceita |
| [0037](0037-ambiente-de-producao.md) | Ambiente de produção | Aceita |
| [0038](0038-servidor-e-dominio.md) | Servidor e domínio | Aceita |

## Modelo

```markdown
# NNNN. Título da decisão

- Situação: Proposta | Aceita | Substituída por NNNN
- Data: AAAA-MM-DD

## Contexto

O problema e as forças em jogo, sem a solução.

## Decisão

O que foi decidido, de forma que outra pessoa consiga aplicar.

## Consequências

O que melhora, o que piora e o que passa a ser obrigatório.

## Alternativas consideradas

Cada alternativa e o motivo de ter sido descartada.
```
