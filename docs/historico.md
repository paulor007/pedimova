# Etapas do desenvolvimento

O desenvolvimento começou pela base do frontend, com dados de demonstração:

| Etapa                                      | Situação  |
| ------------------------------------------ | --------- |
| 1. Ambiente e estrutura do projeto         | Concluída |
| 2. Identidade visual e design system       | Concluída |
| 3. Página de apresentação                  | Concluída |
| 4. Navegação, rotas e layout do painel     | Concluída |
| 5. Componentes reutilizáveis               | Concluída |
| 6. Tipos, dados de demonstração e serviços | Concluída |

A partir daqui, cada entrega liga um serviço Java às telas que o usam, de ponta a ponta:

| Entrega                | O que passa a funcionar                                             | Situação     |
| ---------------------- | ------------------------------------------------------------------- | ------------ |
| E1 — Cadastros         | Cadastrar, editar, desativar e excluir produtos e clientes          | Concluída    |
| E2 — Acesso e perfis   | Entrar com os quatro perfis e ver só o permitido                    | Concluída    |
| E3 — Estoque           | Ajustar o estoque e ver as movimentações                            | Concluída    |
| E4 — Pedidos e reserva | Criar pedidos que reservam estoque ou são cancelados por falta dele | Concluída    |
| E5 — Pagamentos        | Pagar com PIX ou cartão; expirar, recusar, cancelar com estorno     | Concluída    |
| E6 — Entrega e e-mails | Separar, enviar e entregar; o cliente recebe os e-mails             | Concluída    |
| E7 — Painel            | Indicadores do período e métricas técnicas                          | Concluída    |
| E8 — Eventos           | Ver a trilha de eventos e tratar a DLQ dentro do sistema            | Concluída    |
| E9 — Monitoramento     | Saúde, circuit breakers e filas numa tela só                        | Concluída    |
| E10 — Laboratório      | Provocar falhas isoladas e ver a recuperação                        | Concluída    |

**Mudança de ordem:** a E2 começou antes do fim da E1. As duas estão completas. Da E2 fazem parte a E2.1 (Keycloak com os quatro perfis), a E2.2 (o token conferido também no gateway, no registro [0019](adr/0019-token-conferido-no-gateway.md)), a E2.3 (permissões conferidas no serviço, com 401 e 403), a E2.4 (entrada OIDC com PKCE nas telas, menu por perfil e tela de acesso negado) e a E2.5 (a senha só pela página de entrada, o [roteiro de verificação](roteiros.md#roteiro-de-verificação-da-e2) e a versão 0.2.0). O motivo da mudança está no registro [0014](adr/0014-acesso-com-keycloak.md). Do acesso, a AS.2 encerra a sessão depois de 30 minutos sem interação (registro [0015](adr/0015-fim-da-sessao-por-inatividade.md)); as pendências que restam estão em [`docs/pendencias-do-acesso.md`](pendencias-do-acesso.md). A R1 leva o visual da plataforma às telas de produtos e de clientes, guarda os filtros na volta à lista e pergunta antes de sair de um cadastro com alterações não salvas (registro [0016](adr/0016-sair-de-um-cadastro-sem-perder-trabalho.md)). A R2 põe as ações secundárias de um cadastro num menu ao lado da situação. A R3 permite ao Administrador excluir de vez um cadastro que nunca foi usado (registro [0017](adr/0017-exclusao-definitiva-de-cadastros.md)). A E1.8 põe o gateway na frente do serviço e a plataforma inteira num comando (registro [0018](adr/0018-gateway-e-a-plataforma-com-um-comando.md)), e a E1.9 fecha a entrega com o [roteiro de verificação](roteiros.md#roteiro-de-verificação-da-e1).

Da E3 fazem parte a E3.1 (o serviço de estoque, com banco próprio, no registro [0020](adr/0020-servico-de-estoque.md)), a E3.2 e a E3.3 (o RabbitMQ, os eventos gravados junto com cada mudança e o consumidor que aplica cada um uma vez, no registro [0021](adr/0021-eventos-entre-os-servicos.md)), a E3.4 (saldos, ajustes e movimentações), a E3.5 (as telas de estoque) e a E3.6 (o [roteiro de verificação](roteiros.md#roteiro-de-verificação-da-e3) e a versão 0.3.0).

Da E4 fazem parte a E4.1 a E4.3 (o serviço de pedidos, a chamada ao serviço de cadastros com tempo limite, tentativas e circuito, e a criação que vale uma vez só, no registro [0022](adr/0022-servico-de-pedidos.md)), a E4.4 e a E4.5 (a reserva por eventos, as situações, o histórico e o cancelamento, no registro [0023](adr/0023-reserva-do-estoque-por-eventos.md)), a E4.6 (o rastreamento com OpenTelemetry e Jaeger, no registro [0024](adr/0024-rastreamento-com-opentelemetry-e-jaeger.md)), a E4.7 (as telas de pedidos) e a E4.8 (o [roteiro de verificação](roteiros.md#roteiro-de-verificação-da-e4) e a versão 0.4.0).

Da E5 fazem parte a E5.1 a E5.5 (o serviço de pagamentos, o provedor simulado, o PIX com prazo, o cartão por token e a confirmação que vale uma vez, no registro [0025](adr/0025-servico-de-pagamentos-e-provedor-simulado.md)), a E5.6 (o pedido que é pago, cancelado ou estornado por eventos, no registro [0026](adr/0026-pagamento-e-estorno-por-eventos.md)), a E5.7 (as telas de pagamentos e o pagamento no pedido) e a E5.8 (o [roteiro de verificação](roteiros.md#roteiro-de-verificação-da-e5) e a versão 0.5.0).

Da E6 fazem parte a E6.1 (a separação, o envio e a entrega, com a baixa do estoque, no registro [0027](adr/0027-entrega-do-pedido-e-baixa-do-estoque.md)), a E6.2 (o serviço de notificações e a caixa de teste dos e-mails, no registro [0028](adr/0028-servico-de-notificacoes-e-emails-de-teste.md)), a E6.3 (as novas tentativas espaçadas e a fila do que não saiu, no registro [0029](adr/0029-novas-tentativas-espacadas-de-email.md)), a E6.4 (as notificações no detalhe do pedido) e a E6.5 (o [roteiro de verificação](roteiros.md#roteiro-de-verificação-da-e6) e a versão 0.6.0).

Da E7 fazem parte a E7.1 (os indicadores do período e a quantidade de pedidos de cada cliente) e a E7.3 (o Painel, que se atualiza sozinho), no registro [0030](adr/0030-indicadores-do-painel.md), a E7.2 (as métricas com Prometheus e Grafana, no registro [0031](adr/0031-metricas-com-prometheus-e-grafana.md)), a E7.4 (a página pública revista: ela conta só o que a plataforma já faz) e a E7.5 (o [roteiro de verificação](roteiros.md#roteiro-de-verificação-da-e7) e a versão 0.7.0).

Da E8 fazem parte a E8.1 (o serviço de operações, que guarda a trilha) e a E8.2 (as telas dos eventos, os eventos no pedido e as mensagens com falha no Painel), no registro [0032](adr/0032-trilha-de-eventos.md), a E8.3 (reprocessar ou descartar uma mensagem com falha, no registro [0033](adr/0033-mensagens-com-falha-pela-tela.md)) e a E8.4 (o [roteiro de verificação](roteiros.md#roteiro-de-verificação-da-e8) e a versão 0.8.0).

Da E9 fazem parte a E9.1 (a saúde de cada serviço e o estado dos circuit breakers), a E9.2 (as filas e as mensagens que esperam) e a E9.3 (a tela de monitoramento, o [roteiro de verificação](roteiros.md#roteiro-de-verificação-da-e9) e a versão 0.9.0), no registro [0034](adr/0034-monitoramento-da-plataforma.md).

Da E10 fazem parte a E10.1 (a sessão de cada navegador, que viaja com o pedido entre os serviços), a E10.2 (o circuit breaker, a fila de cobranças e a DLQ de cada sessão), a E10.3 (o simulador do provedor: pagar, recusar e repetir uma confirmação), a E10.4 (a tela do laboratório, com seis cenários guiados) e a E10.5 (o [roteiro de verificação](roteiros.md#roteiro-de-verificação-da-e10) e a versão candidata 1.0.0-rc.1), no registro [0035](adr/0035-laboratorio-de-falhas-isolado-por-sessao.md).

A E7 fechou o primeiro marco, o M1 (o fluxo de negócio completo), e a E10, o segundo, o M2 (o sistema completo).

A publicação começou pelo acabamento, a P1: os textos sem termos técnicos fora das telas da plataforma, a acessibilidade conferida em todas as telas, as páginas mais leves (registro [0036](adr/0036-telas-internas-num-pacote-a-parte.md)) e os comentários do código revisados. A P2 trouxe o ambiente de produção: a plataforma atrás de uma porta só, com HTTPS, o Keycloak em modo de produção e os segredos fora do código (registro [0037](adr/0037-ambiente-de-producao.md) e [guia da produção](../production/README.md)). Ele já sobe e é testado, neste computador e na integração contínua. A P3 leva a plataforma a um servidor, que um script prepara: entrada só por chave, firewall, atualizações e Docker (registro [0038](adr/0038-servidor-e-dominio.md)). A P4 trouxe a demonstração pública: as contas à vista, um mês de dados inventados e a volta ao início todo dia (registro [0039](adr/0039-demonstracao-publica.md)). O servidor passou a ser do Google Cloud, com as imagens prontas do GitHub Actions e um comando que troca a versão e volta sozinho quando ela não funciona (registro [0040](adr/0040-hospedagem-no-google-cloud.md)). Na homologação, a página pública deixou de levar ao código, que é apresentado no portfólio do autor; o aviso da demonstração ficou discreto e deixou de se repetir; os filtros perderam a borda em volta de cada opção; e o indicador de estoque passou a contar só os produtos ativos. Falta o endereço público.

Cada entrega só termina quando roda de ponta a ponta com um comando, tem testes no serviço e nas telas, um [roteiro de verificação](roteiros.md) e as suas decisões registradas. As decisões de arquitetura ficam em [`docs/adr`](adr/README.md).
