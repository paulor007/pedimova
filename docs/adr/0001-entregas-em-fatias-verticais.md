# 0001. Entregas em fatias verticais, com o backend desde a E1

- Situação: Aceita
- Data: 2026-12-07

## Contexto

As Etapas 1 a 6 construíram a base do frontend: identidade visual, página pública, área interna com os quatro perfis, biblioteca de componentes, dados de demonstração e uma camada de serviços com testes no Node e no navegador.

O plano anterior previa mais oito etapas de frontend com dados de demonstração (7 a 14) e só depois o backend em Java. Nesse caminho:

- as telas de eventos e monitoramento mostrariam filas, DLQ, circuit breakers e saúde de serviços que ainda não existiriam;
- as regras de cadastro, estoque, pedidos e pagamentos seriam escritas primeiro em TypeScript e depois de novo em Java;
- o backend, que concentra as regras e a maior parte dos desafios técnicos do projeto, só começaria meses depois.

A especificação funcional já previa entregas em que cada tela nasce ligada ao seu serviço real.

## Decisão

A partir da E1, cada entrega liga um serviço Java às telas que o usam, de ponta a ponta:

| Entrega                | O que passa a funcionar                                             |
| ---------------------- | ------------------------------------------------------------------- |
| E1 — Cadastros         | Cadastrar, editar e desativar produtos e clientes                   |
| E2 — Acesso e perfis   | Entrar com os quatro perfis e ver só o permitido                    |
| E3 — Estoque           | Ajustar o estoque e ver as movimentações                            |
| E4 — Pedidos e reserva | Criar pedidos que reservam estoque ou são cancelados por falta dele |
| E5 — Pagamentos        | Pagar com PIX ou cartão; expirar, recusar, cancelar com estorno     |
| E6 — Entrega e e-mails | Separar, enviar e entregar; o cliente recebe os e-mails             |
| E7 — Painel            | Indicadores do dia e métricas técnicas; fecha o M1                  |
| E8 — Eventos           | Ver a trilha de eventos e tratar a DLQ dentro do sistema            |
| E9 — Monitoramento     | Saúde, circuit breakers e filas numa tela só                        |
| E10 — Laboratório      | Provocar falhas isoladas e ver a recuperação; fecha o M2            |

As telas que estavam nas Etapas 7 a 13 entram na entrega do serviço que as alimenta. A antiga Etapa 14 deixa de existir como etapa: testes, acessibilidade e documentação fazem parte de cada entrega.

Uma entrega só termina quando:

- roda de ponta a ponta com um comando (Docker Compose);
- os testes do serviço passam, unitários e de integração;
- as telas funcionam contra o serviço real, com os estados de carregando, vazio e erro;
- o README tem um roteiro de verificação de poucos minutos;
- as decisões novas viraram registros nesta pasta;
- o histórico tem commits pequenos, e a entrega recebe uma versão (v0.1.0 para a E1, e assim por diante).

## Consequências

- Cada regra de negócio é escrita uma vez, no serviço Java que a garante.
- O que aparece na tela vem de um serviço real desde a primeira entrega do backend.
- O ritmo cai no começo: Java, Spring Boot, PostgreSQL e Docker entram juntos na E1, e cada entrega passa a ter duas metades.
- As telas de pedidos chegam só na E4, porque o pedido depende de cadastros e estoque.
- A infraestrutura de execução (Docker Compose) e a integração contínua do backend nascem na E1.

## Alternativas consideradas

- **Concluir o frontend com dados de demonstração antes do backend.** Descartada: parte do trabalho seria refeita, e as telas que dependem do backend mostrariam um backend imaginado.
- **Fazer só a gestão de pedidos (antiga Etapa 7) com dados de demonstração e começar o backend depois.** Descartada: a saga do pedido seria escrita em TypeScript para depois ser refeita em Java.
