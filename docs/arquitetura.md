# Arquitetura

## Visão geral

**Serviços de negócio**

A plataforma tem cinco serviços de negócio:

- Pedidos
- Estoque
- Pagamentos
- Notificações
- Cadastros

Cada serviço tem suas próprias responsabilidades e seu próprio banco de dados.

**Comunicação entre serviços**

A comunicação é baseada principalmente em eventos distribuídos pelo RabbitMQ. Hoje, o serviço de cadastros avisa cada mudança de um produto, e o de estoque mantém a sua cópia. Um pedido criado também vira evento: o estoque separa todos os itens, ou nenhum, e responde com outro. Com os itens separados, o pedido pede a cobrança, e o serviço de pagamentos avisa o que veio dela. Quando o pedido é enviado, o estoque baixa as unidades. E, quando ele é pago, enviado, entregue ou cancelado, o serviço de notificações escreve ao cliente. As regras estão nos registros [0023](adr/0023-reserva-do-estoque-por-eventos.md), [0026](adr/0026-pagamento-e-estorno-por-eventos.md), [0027](adr/0027-entrega-do-pedido-e-baixa-do-estoque.md) e [0028](adr/0028-servico-de-notificacoes-e-emails-de-teste.md).

Quem publica um evento manda também uma cópia dele, e quem o recebe, um recibo, ao serviço de operações, que monta com eles a trilha. Ele não faz parte de nenhum fluxo: parado, tudo segue igual.

Chamadas HTTP são utilizadas quando uma resposta imediata é necessária: antes da primeira movimentação de um produto, o estoque registra o uso dele no serviço de cadastros e espera a resposta.

**Entrada e segurança**

A plataforma tem:

- API Gateway como ponto de entrada.
- Autenticação e autorização com Keycloak.
- Controle de acesso baseado nos quatro perfis de usuário.

**Padrões e mecanismos em uso**

- Transactional Outbox.
- Trilha dos eventos, com um recibo de cada consumidor.
- Consumidores idempotentes.
- Chaves de idempotência.
- Controle de versão otimista.
- Dead Letter Queue (DLQ).
- Novas tentativas espaçadas em filas de espera, nos e-mails.
- Saga coreografada com ações de compensação.
- Circuit Breaker, timeout e novas tentativas nas chamadas entre serviços.
- Rastreamento distribuído.
- Falhas provocadas de propósito, isoladas por sessão, com um circuito para cada uma.
- Métricas técnicas, mandadas por cada serviço.
- Processamento agendado, no prazo do PIX e nas novas tentativas no provedor.
- Webhook assinado.

> Para uma empresa deste porte, um monólito modular poderia atender aos requisitos. A escolha por microsserviços é deliberada para aprofundar o estudo de sistemas distribuídos e demonstrar os desafios de integração, consistência e resiliência.

A versão 1 não usa Kafka, Kubernetes, Eureka ou Config Server, pois essas ferramentas não são necessárias ao escopo inicial.

## Escopo técnico da versão 1

| Item                  | Quantidade |
| --------------------- | ---------: |
| Requisitos funcionais |         32 |
| Regras de negócio     |         31 |
| Telas                 |         16 |
| Perfis de acesso      |          4 |
| Serviços de negócio   |          5 |

Um sexto serviço, o de operações, guarda a trilha dos eventos e não faz parte do negócio.

## Tecnologias

| Camada              | Tecnologias                                                                                      | Situação           |
| ------------------- | ------------------------------------------------------------------------------------------------ | ------------------ |
| Frontend            | React 19, TypeScript, Vite 8, Tailwind CSS 4, React Router e Lucide                              | Em uso             |
| Qualidade de código | ESLint, Prettier                                                                                 | Em uso             |
| Testes do frontend  | Vitest, no Node e no navegador (Playwright)                                                      | Em uso             |
| Integração contínua | GitHub Actions                                                                                   | Em uso             |
| Backend             | Java 25, Spring Boot 4.2, Spring Data JPA, springdoc-openapi, Spring Cloud Gateway               | Em uso (E1)        |
| Banco de dados      | PostgreSQL 18, Flyway, Testcontainers nos testes                                                 | Em uso (E1)        |
| Execução            | Docker Compose, com nginx nas telas                                                              | Em uso (E1)        |
| Segurança           | Keycloak 26, OAuth 2.0 e OIDC com PKCE, Spring Security (JWT), oidc-client-ts                    | Em uso (E2)        |
| Mensageria          | RabbitMQ 4.4, Spring AMQP                                                                        | Em uso (E3)        |
| Resiliência         | Resilience4j                                                                                     | Em uso (E4)        |
| E-mail              | Spring Mail, com Mailpit como caixa de teste                                                     | Em uso (E6)        |
| Rastreamento        | OpenTelemetry, Jaeger                                                                            | Em uso (E4)        |
| Métricas            | Micrometer (OTLP), Prometheus 3, Grafana 13                                                      | Em uso (E7)        |
