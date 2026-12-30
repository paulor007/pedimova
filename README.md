<p align="center">
  <img src="frontend/public/favicon.svg" alt="" width="72" />
</p>

<h1 align="center">Pedimova</h1>

<p align="center">Gestão de pedidos, estoque e pagamentos em uma só plataforma.</p>

> **Estado atual:** A base do frontend está concluída: página pública, área interna com os quatro perfis, biblioteca de componentes e uma camada de serviços. A E1 — Cadastros está concluída, na versão 0.1.0: um comando sobe a plataforma inteira, com as telas, um gateway na frente da API e o serviço de cadastros, em Java, com PostgreSQL, que cadastra, altera, ativa e desativa produtos e clientes e exclui os que nunca foram usados. A E2 — Acesso e perfis está concluída, na versão 0.2.0: a entrada usa usuário e senha no Keycloak, o perfil vem da conta, o gateway só deixa passar quem entrou, e a API recusa quem não tem permissão. A E3 — Estoque está concluída, na versão 0.3.0: um segundo serviço, com banco próprio, recebe os produtos por eventos, mostra os saldos, faz ajustes com motivo e guarda cada movimentação. A E4 — Pedidos e reserva está concluída, na versão 0.4.0: um terceiro serviço cria os pedidos, o estoque separa todos os itens ou nenhum, por eventos, e a tela mostra o pedido mudar de situação sozinho. A E5 — Pagamentos está concluída, na versão 0.5.0: um serviço de pagamentos cobra cada pedido por PIX ou cartão num provedor simulado, cancela o que não é pago, e devolve o valor de um pedido pago que é cancelado. A E6 — Entrega e e-mails está concluída, na versão 0.6.0: a equipe separa, envia e entrega o pedido, o estoque baixa no envio, e um serviço de notificações avisa o cliente por e-mail em cada etapa, com novas tentativas quando o servidor de e-mail falha. A E7 — Painel está concluída, na versão 0.7.0: o Painel mostra os indicadores calculados dos pedidos de verdade, o que precisa de atenção e os últimos pedidos, e o Grafana, as métricas técnicas dos serviços. Com ela, o fluxo de negócio está completo, do cadastro à entrega. A E8 — Eventos está concluída, na versão 0.8.0: um serviço de operações guarda o que cada serviço avisou aos outros e como cada aviso foi tratado, e o Administrador vê essa trilha e decide, pela tela, o que fazer com uma mensagem que falhou. A E9 — Monitoramento está concluída, na versão 0.9.0: uma tela diz como está agora cada serviço, cada circuit breaker e cada fila, e muda sozinha quando algo cai ou volta. A E10 — Laboratório está concluída, na versão candidata 1.0.0-rc.1: o Administrador provoca uma falha de propósito, só para os pedidos da sua sessão, e vê a plataforma se recuperar. Com ela, o sistema da versão 1 está completo, e falta publicá-lo.

## O que é

A Pedimova é uma plataforma de gestão que acompanha cada pedido da criação à entrega.

Pedidos, estoque, pagamentos, notificações e cadastros trabalham de forma integrada. Um pedido criado reserva os itens disponíveis, um pagamento aprovado libera a separação e o cliente recebe avisos nas etapas importantes.

O objetivo é centralizar a operação de uma distribuidora de pequeno ou médio porte, permitindo que cada equipe acompanhe suas responsabilidades com clareza.

### Escopo da versão 1

| Área         | O que faz                                                                                                                  |
| ------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Pedidos      | Criação com cliente, itens e forma de pagamento; situação e histórico; separação, envio, entrega e cancelamento com motivo |
| Estoque      | Saldo físico, reservado e disponível; reserva e baixa automáticas; ajustes e alertas de estoque mínimo                     |
| Pagamentos   | PIX com prazo de validade, cartão, confirmação, expiração e estorno                                                        |
| Notificações | E-mails ao cliente nas etapas de pagamento, envio, entrega e cancelamento                                                  |
| Cadastros    | Gestão de clientes e produtos                                                                                              |
| Painel       | Indicadores de pedidos, faturamento, ticket médio, situações e pendências que exigem atenção                               |

A plataforma tem quatro perfis de acesso: **Administrador, Atendente, Estoquista e Financeiro**, cada um com permissões específicas.

Na primeira versão, o provedor de pagamentos é simulado: nenhuma cobrança é de verdade, e só cartões de teste são aceitos. Os e-mails também não saem da máquina: ficam numa caixa de teste.

---

## Para recrutadores e desenvolvedores

A Pedimova é um projeto de portfólio que desenvolvo de ponta a ponta, desde o levantamento dos requisitos e a experiência do usuário até a implementação da arquitetura e do código.

O objetivo técnico é demonstrar boas práticas de desenvolvimento de software, organização de código, testes, segurança, mensageria e arquitetura distribuída.

### Situação do desenvolvimento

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

**Mudança de ordem:** a E2 começou antes do fim da E1. As duas estão completas. Da E2 fazem parte a E2.1 (Keycloak com os quatro perfis), a E2.2 (o token conferido também no gateway, no registro [0019](docs/adr/0019-token-conferido-no-gateway.md)), a E2.3 (permissões conferidas no serviço, com 401 e 403), a E2.4 (entrada OIDC com PKCE nas telas, menu por perfil e tela de acesso negado) e a E2.5 (a senha só pela página de entrada, o [roteiro de verificação](#roteiro-de-verificação-da-e2) e a versão 0.2.0). O motivo da mudança está no registro [0014](docs/adr/0014-acesso-com-keycloak.md). Do acesso, a AS.2 encerra a sessão depois de 30 minutos sem interação (registro [0015](docs/adr/0015-fim-da-sessao-por-inatividade.md)); as pendências que restam estão em [`docs/pendencias-do-acesso.md`](docs/pendencias-do-acesso.md). A R1 leva o visual da plataforma às telas de produtos e de clientes, guarda os filtros na volta à lista e pergunta antes de sair de um cadastro com alterações não salvas (registro [0016](docs/adr/0016-sair-de-um-cadastro-sem-perder-trabalho.md)). A R2 põe as ações secundárias de um cadastro num menu ao lado da situação. A R3 permite ao Administrador excluir de vez um cadastro que nunca foi usado (registro [0017](docs/adr/0017-exclusao-definitiva-de-cadastros.md)). A E1.8 põe o gateway na frente do serviço e a plataforma inteira num comando (registro [0018](docs/adr/0018-gateway-e-a-plataforma-com-um-comando.md)), e a E1.9 fecha a entrega com o [roteiro de verificação](#roteiro-de-verificação-da-e1).

Da E3 fazem parte a E3.1 (o serviço de estoque, com banco próprio, no registro [0020](docs/adr/0020-servico-de-estoque.md)), a E3.2 e a E3.3 (o RabbitMQ, os eventos gravados junto com cada mudança e o consumidor que aplica cada um uma vez, no registro [0021](docs/adr/0021-eventos-entre-os-servicos.md)), a E3.4 (saldos, ajustes e movimentações), a E3.5 (as telas de estoque) e a E3.6 (o [roteiro de verificação](#roteiro-de-verificação-da-e3) e a versão 0.3.0).

Da E4 fazem parte a E4.1 a E4.3 (o serviço de pedidos, a chamada ao serviço de cadastros com tempo limite, tentativas e circuito, e a criação que vale uma vez só, no registro [0022](docs/adr/0022-servico-de-pedidos.md)), a E4.4 e a E4.5 (a reserva por eventos, as situações, o histórico e o cancelamento, no registro [0023](docs/adr/0023-reserva-do-estoque-por-eventos.md)), a E4.6 (o rastreamento com OpenTelemetry e Jaeger, no registro [0024](docs/adr/0024-rastreamento-com-opentelemetry-e-jaeger.md)), a E4.7 (as telas de pedidos) e a E4.8 (o [roteiro de verificação](#roteiro-de-verificação-da-e4) e a versão 0.4.0).

Da E5 fazem parte a E5.1 a E5.5 (o serviço de pagamentos, o provedor simulado, o PIX com prazo, o cartão por token e a confirmação que vale uma vez, no registro [0025](docs/adr/0025-servico-de-pagamentos-e-provedor-simulado.md)), a E5.6 (o pedido que é pago, cancelado ou estornado por eventos, no registro [0026](docs/adr/0026-pagamento-e-estorno-por-eventos.md)), a E5.7 (as telas de pagamentos e o pagamento no pedido) e a E5.8 (o [roteiro de verificação](#roteiro-de-verificação-da-e5) e a versão 0.5.0).

Da E6 fazem parte a E6.1 (a separação, o envio e a entrega, com a baixa do estoque, no registro [0027](docs/adr/0027-entrega-do-pedido-e-baixa-do-estoque.md)), a E6.2 (o serviço de notificações e a caixa de teste dos e-mails, no registro [0028](docs/adr/0028-servico-de-notificacoes-e-emails-de-teste.md)), a E6.3 (as novas tentativas espaçadas e a fila do que não saiu, no registro [0029](docs/adr/0029-novas-tentativas-espacadas-de-email.md)), a E6.4 (as notificações no detalhe do pedido) e a E6.5 (o [roteiro de verificação](#roteiro-de-verificação-da-e6) e a versão 0.6.0).

Da E7 fazem parte a E7.1 (os indicadores do período e a quantidade de pedidos de cada cliente) e a E7.3 (o Painel, que se atualiza sozinho), no registro [0030](docs/adr/0030-indicadores-do-painel.md), a E7.2 (as métricas com Prometheus e Grafana, no registro [0031](docs/adr/0031-metricas-com-prometheus-e-grafana.md)), a E7.4 (a página pública revista: ela conta só o que a plataforma já faz) e a E7.5 (o [roteiro de verificação](#roteiro-de-verificação-da-e7) e a versão 0.7.0).

Da E8 fazem parte a E8.1 (o serviço de operações, que guarda a trilha) e a E8.2 (as telas dos eventos, os eventos no pedido e as mensagens com falha no Painel), no registro [0032](docs/adr/0032-trilha-de-eventos.md), a E8.3 (reprocessar ou descartar uma mensagem com falha, no registro [0033](docs/adr/0033-mensagens-com-falha-pela-tela.md)) e a E8.4 (o [roteiro de verificação](#roteiro-de-verificação-da-e8) e a versão 0.8.0).

Da E9 fazem parte a E9.1 (a saúde de cada serviço e o estado dos circuit breakers), a E9.2 (as filas e as mensagens que esperam) e a E9.3 (a tela de monitoramento, o [roteiro de verificação](#roteiro-de-verificação-da-e9) e a versão 0.9.0), no registro [0034](docs/adr/0034-monitoramento-da-plataforma.md).

Da E10 fazem parte a E10.1 (a sessão de cada navegador, que viaja com o pedido entre os serviços), a E10.2 (o circuit breaker, a fila de cobranças e a DLQ de cada sessão), a E10.3 (o simulador do provedor: pagar, recusar e repetir uma confirmação), a E10.4 (a tela do laboratório, com seis cenários guiados) e a E10.5 (o [roteiro de verificação](#roteiro-de-verificação-da-e10) e a versão candidata 1.0.0-rc.1), no registro [0035](docs/adr/0035-laboratorio-de-falhas-isolado-por-sessao.md).

A E7 fechou o primeiro marco, o M1 (o fluxo de negócio completo), e a E10, o segundo, o M2 (o sistema completo). A etapa seguinte é a primeira publicação pública; até lá, a execução é local ou em ambientes privados de teste.

A publicação começou pelo acabamento, a P1: os textos sem termos técnicos fora das telas da plataforma, a acessibilidade conferida em todas as telas, as páginas mais leves (registro [0036](docs/adr/0036-telas-internas-num-pacote-a-parte.md)) e os comentários do código revisados. A P2 trouxe o ambiente de produção: a plataforma atrás de uma porta só, com HTTPS, o Keycloak em modo de produção e os segredos fora do código (registro [0037](docs/adr/0037-ambiente-de-producao.md) e [guia da produção](production/README.md)). Ele já sobe e é testado, neste computador e na integração contínua. A P3 leva a plataforma a um servidor, que um script prepara: entrada só por chave, firewall, atualizações e Docker (registro [0038](docs/adr/0038-servidor-e-dominio.md)). Falta o endereço público.

Cada entrega só termina quando roda de ponta a ponta com um comando, tem testes no serviço e nas telas, um roteiro de verificação neste README e as suas decisões registradas. As decisões de arquitetura ficam em [`docs/adr`](docs/adr/README.md).

### Arquitetura planejada

**Serviços de negócio**

A arquitetura tem cinco serviços:

- Pedidos
- Estoque
- Pagamentos
- Notificações
- Cadastros

Cada serviço tem suas próprias responsabilidades e seu próprio banco de dados.

**Comunicação entre serviços**

A comunicação é baseada principalmente em eventos distribuídos pelo RabbitMQ. Hoje, o serviço de cadastros avisa cada mudança de um produto, e o de estoque mantém a sua cópia. Um pedido criado também vira evento: o estoque separa todos os itens, ou nenhum, e responde com outro. Com os itens separados, o pedido pede a cobrança, e o serviço de pagamentos avisa o que veio dela. Quando o pedido é enviado, o estoque baixa as unidades. E, quando ele é pago, enviado, entregue ou cancelado, o serviço de notificações escreve ao cliente. As regras estão nos registros [0023](docs/adr/0023-reserva-do-estoque-por-eventos.md), [0026](docs/adr/0026-pagamento-e-estorno-por-eventos.md), [0027](docs/adr/0027-entrega-do-pedido-e-baixa-do-estoque.md) e [0028](docs/adr/0028-servico-de-notificacoes-e-emails-de-teste.md).

Quem publica um evento manda também uma cópia dele, e quem o recebe, um recibo, ao serviço de operações, que monta com eles a trilha. Ele não faz parte de nenhum fluxo: parado, tudo segue igual.

Chamadas HTTP são utilizadas quando uma resposta imediata é necessária: antes da primeira movimentação de um produto, o estoque registra o uso dele no serviço de cadastros e espera a resposta.

**Entrada e segurança**

A plataforma prevê:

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

A versão 1 não prevê Kafka, Kubernetes, Eureka ou Config Server, pois essas ferramentas não são necessárias ao escopo inicial.

### Escopo técnico da versão 1

| Item                  | Quantidade |
| --------------------- | ---------: |
| Requisitos funcionais |         32 |
| Regras de negócio     |         31 |
| Telas planejadas      |         16 |
| Perfis de acesso      |          4 |
| Serviços de negócio   |          5 |

Esses indicadores representam o escopo planejado e não funcionalidades já concluídas.

### Tecnologias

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

### Decisões técnicas do frontend

**Identidade visual e design tokens**

O projeto utiliza tokens para cores, tipografia, espaçamentos, bordas e outros elementos visuais, mantendo consistência entre os componentes.

A página pública, a escolha de perfil, a página de entrada do Keycloak e a área interna usam o mesmo fundo: a grade discreta sobre o azul escuro. O Keycloak repete a grade no próprio tema, e um teste falha quando os dois lados deixam de coincidir. Dentro da área interna, cada tela usa a cor do seu módulo no ícone e na linha do cartão principal.

**Acessibilidade**

A implementação considera navegação por teclado, foco visível, contraste, descrições acessíveis e preferência por movimento reduzido.

O alvo é o nível AA da WCAG 2.1. No celular, tudo o que se toca tem ao menos 44 por 44 px, e um leitor de tela ouve o nome de cada página que abre. Os testes de ponta a ponta conferem isso e percorrem as telas com o teclado. Leitores de tela de verdade e o Safari de um aparelho da Apple ainda não foram usados nas verificações.

**Desempenho**

As telas internas ficam num arquivo separado das páginas públicas, e o HTML adianta os arquivos que virão em seguida (registro [0036](docs/adr/0036-telas-internas-num-pacote-a-parte.md)). A tela guarda o lugar do que ainda está carregando, para nada saltar quando chega.

**Responsividade**

A apresentação pública é desenvolvida para computador, tablet e celular, com adaptações específicas para conteúdos visuais complexos.

**Componentes reutilizáveis**

As telas são montadas com uma biblioteca própria de componentes, em `src/components/ui`:

| Grupo     | Componentes                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------------ |
| Ações     | Botão (com estado de carregamento), botão de ícone e menu de ações                                     |
| Campos    | Texto, seleção, texto longo, campos com máscara (CPF/CNPJ, CEP, telefone) e moeda                      |
| Avisos    | Faixa de aviso, mensagens rápidas e mensagens de erro junto dos campos                                 |
| Janelas   | Janela de confirmação e folha de filtros para o celular                                                |
| Listas    | Tabela com ordenação, lista de cartões, filtros, paginação, esqueleto de carregamento e estados vazios |
| Etiquetas | Situação de pedidos, pagamentos e cadastros, sempre com texto além da cor                              |

Em desenvolvimento, o catálogo em `/design-system` mostra cada componente com seus estados e regras de uso. Ele não faz parte da versão publicada.

**Listas com estado no endereço**

Busca, filtros, ordenação e página de uma lista ficam no endereço da página. O link pode ser compartilhado, a lista se mantém ao recarregar e o botão Voltar desfaz cada mudança. Um registro aberto a partir da lista volta a ela com os mesmos filtros.

**Alterações não salvas**

Sair de um cadastro com alterações não salvas, pelo menu, por um link, pelo Voltar ou pelo botão Sair, pergunta antes. O fim da sessão por inatividade não espera a resposta. As regras e os limites estão no registro [0016](docs/adr/0016-sair-de-um-cadastro-sem-perder-trabalho.md).

**Outras ações de um cadastro**

Na seção Situação de um produto ou de um cliente, o botão de ativar ou desativar fica à vista, e as ações secundárias esperam num menu de três pontos ao lado dele: copiar o SKU, o CPF ou o CNPJ, copiar o link do cadastro e, por último, excluir definitivamente. O menu só aparece para quem pode mudar a situação, abre e se percorre pelo teclado, e cada tela entrega a ele só o que o perfil pode fazer.

O link copiado leva só o identificador do cadastro: quem o abre precisa entrar, e vê o que o próprio perfil permite. O que foi copiado fica na área de transferência do computador, mesmo depois do fim da sessão.

**Exclusão definitiva**

O Administrador pode excluir de vez um produto ou um cliente que nunca foi usado, como um cadastro feito por engano. A janela pede o SKU, o CPF ou o CNPJ do cadastro, e o botão só acende quando o texto confere. O que já foi citado por um pedido, mesmo cancelado, ou por uma movimentação de estoque nunca é excluído: a opção não aparece, e a seção Situação explica por quê. A exclusão não tem volta e fica registrada no banco, sem o nome nem o documento do cliente. Um produto passa a contar como usado antes da sua primeira movimentação de estoque. Um cliente, antes do seu primeiro pedido. As regras, as respostas da API e os limites estão no registro [0017](docs/adr/0017-exclusao-definitiva-de-cadastros.md).

**Testes automatizados**

As regras puras do frontend têm testes com Vitest no Node: valores em reais, datas no horário de Brasília, máscaras, validação de CPF e CNPJ (inclusive o CNPJ alfanumérico), contagens, ordenação, paginação, leitura dos parâmetros do endereço, dados de demonstração e serviços.

O comportamento dos componentes é testado num navegador de verdade: janelas modais, teclado, foco, nomes e descrições acessíveis e mensagens temporárias. Os mesmos testes rodam no Chromium a cada execução e, na integração contínua, também no Firefox e no WebKit, o motor do Safari.

**Dados de demonstração e serviços**

As telas pedem dados a contratos de serviço, um por área (pedidos, clientes, produtos, estoque, pagamentos, notificações e eventos), com busca, filtros, ordenação e páginas de 20 linhas nas listas. Todas vêm dos serviços em Java, com PostgreSQL. Uma demonstração, usada nos testes e no uso sem o backend, gera um cenário coerente e o guarda no navegador, restaurado todo dia às 3h.

Cada área ganhou, na sua entrega, uma implementação que chama a API Java, sem mudar o contrato que as telas usam. As regras de negócio ficam no backend; a demonstração é só para leitura: ela recusa gravações com uma mensagem, sem simular que gravou.

Os tipos que o frontend usa para falar com a API são gerados da descrição OpenAPI de cada serviço, guardada em [`contracts`](contracts/README.md), e a CI falha quando o código, a descrição e os tipos divergem. O que a API ainda não tem não aparece nas telas, em vez de aparecer com um número inventado.

**Estoque**

A tela de estoque tem duas abas. **Saldos** mostra o físico, o reservado, o disponível, o mínimo e o alerta de cada produto, com busca e o filtro **Abaixo do mínimo**. **Movimentações** mostra cada mudança: quando, quanto, o saldo que ficou, o motivo e quem fez.

A janela de ajuste recebe o tipo (entrada, saída por perda ou correção de contagem), a quantidade e o motivo, que é obrigatório, e mostra o disponível que vai ficar. Ela se abre também a partir de um produto, em **Registrar entrada de estoque**. Se a resposta se perde no caminho, confirmar de novo não ajusta duas vezes.

A lista de produtos mostra o disponível, lido à parte: com o estoque parado, a coluna diz "indisponível agora", e o resto da lista continua.

**Pedidos**

A lista tem busca pelo número, filtros por várias situações, por período e por cliente, e ordem por data ou por total. Tudo fica no endereço: o link leva à mesma lista.

O novo pedido busca o cliente e os produtos ativos, mostra o preço, o disponível e o total, e avisa quando a quantidade passa do disponível, sem impedir: quem decide é o estoque, quando o pedido chega. Com o estoque parado, ainda dá para confirmar. No celular, são três passos, com o total sempre à vista. Se a resposta se perde no caminho, confirmar de novo não cria outro pedido.

O detalhe muda sozinho enquanto o pedido está em processamento, sem recarregar a página, e para de consultar com a aba escondida. A linha do tempo mostra cada situação, com a hora, quem a causou e o motivo. O cancelamento pede um motivo e, se o pedido mudou nesse meio-tempo, pede para conferir antes. O Administrador tem ali o link para o rastro do pedido no Jaeger. O cadastro do cliente mostra os últimos pedidos dele, e as movimentações do estoque levam ao pedido que as causou.

**Pagamentos**

Um pedido é pago por PIX ou por cartão. No PIX, o detalhe do pedido mostra o código para copiar, um QR code ilustrativo e o tempo que resta. No cartão, o novo pedido pede número, validade e nome, e lista os números de teste, com os que aprovam e os que recusam. Outro número é recusado na própria tela, antes de sair do navegador, e o que segue com o pedido é só um token do provedor.

O pagamento muda na tela sozinho, junto com o pedido. O Administrador tem ali o botão **Pagar no simulador**, que faz o papel do cliente numa demonstração. Cancelar um pedido pago avisa que o valor será devolvido, e a linha do tempo mostra o estorno quando ele acontece.

A lista de pagamentos tem filtros por situação, forma e período. O detalhe mostra a cobrança, cada tentativa no provedor com o tempo de resposta, cada confirmação recebida, inclusive as repetidas, e o estorno. Nenhuma das duas telas altera um pagamento.

**Entrega e notificações**

Num pedido pago, o Administrador e o Estoquista têm um botão para o passo do momento: **Iniciar separação**, **Marcar como enviado**, com o código de rastreio, que é opcional, e **Confirmar entrega**. Se o pedido mudou nesse meio-tempo, a tela pede para conferir antes.

O cartão **Notificações** mostra cada e-mail ao cliente: se foi enviado e quando, se está em nova tentativa e a hora da próxima, ou se não saiu depois de todas. Ele se atualiza sozinho enquanto um e-mail está a caminho e não mostra o endereço. Com o serviço de notificações parado, o resto do pedido continua funcionando.

**Eventos**

No menu **Plataforma**, só o Administrador tem a tela **Eventos**. Ela lista o que os serviços avisaram uns aos outros, do mais novo ao mais antigo, com o pedido, a hora e a situação em cada serviço que recebeu, e se atualiza sozinha. Os filtros são o número do pedido, o tipo e a situação. O detalhe mostra o conteúdo do evento, com os dados do cliente omitidos, e o link do rastro no Jaeger. O detalhe de um pedido mostra os eventos dele.

As mensagens com falha ficam no alto da tela, com o motivo em palavras, e o Painel diz quantas são. **Reprocessar** devolve a mensagem ao serviço que falhou, e **Descartar** a tira de vez; as duas perguntam antes, e a segunda diz o que se perde.

**Organização do domínio**

As situações de pedidos e pagamentos, os perfis de acesso e a matriz de permissões são centralizados em `src/domain`, permitindo reutilização e consistência na aplicação.

**Acesso e permissões**

A página de acesso mostra os quatro perfis. Escolher um abre a página de entrada desse perfil no Keycloak, onde a pessoa digita usuário e senha; o React nunca recebe a senha. O perfil da sessão vem dos papéis da conta: uma conta que não tem o perfil escolhido não entra, e a sessão dela é encerrada.

O menu, as rotas e as telas consultam a mesma matriz de permissões. Um perfil não vê o que não pode usar, e um endereço digitado diretamente mostra a página de acesso negado. As rotas internas ficam sob `/app`. Antes de cada tela, as funções de carregamento do React Router verificam a sessão e a permissão; sem sessão, o visitante vai para a tela de acesso e, depois de entrar, volta ao endereço que tinha pedido.

A proteção dos dados está no serviço, que confere o token e a mesma matriz em cada chamada: esconder um botão é só conforto. Os tokens ficam só na memória da página, nunca no `localStorage`; mudar os dados do navegador não dá nenhum perfil, só encerra a sessão. O módulo `src/auth` concentra a entrada, a sessão e a saída. Os detalhes estão em [Acesso e segurança](#acesso-e-segurança) e no registro [0014](docs/adr/0014-acesso-com-keycloak.md).

**Organização do desenvolvimento**

As alterações são implementadas progressivamente, verificadas com TypeScript, ESLint, Prettier, testes automatizados e build de produção, e registradas em commits com responsabilidades definidas. A cada push, o GitHub Actions repete essas verificações numa máquina limpa.

### Estrutura do frontend

```text
frontend/src/
├── auth/         # Entrada pelo Keycloak, sessão, saída e verificações das rotas
├── components/
│   ├── app/      # Menu, barra superior e mensagens da área interna
│   ├── brand/    # Identidade da plataforma
│   ├── site/     # Seções da apresentação pública
│   └── ui/       # Componentes visuais reutilizáveis
├── config/       # Configurações da marca
├── demo/         # Cenário de demonstração, gerador e restauração diária
├── domain/       # Conceitos do negócio: situações, perfis, permissões e regras usadas pela demonstração
├── layouts/      # Estruturas da área pública e da área interna
├── lib/          # Utilitários, hooks e funções de formatação, validação, ordenação e paginação, com seus testes
├── pages/        # Páginas públicas, as telas internas (app/) e o catálogo (design-system/)
├── services/     # Contratos de serviço, as implementações HTTP, a de demonstração e os tipos gerados da API
└── storage/      # Registro da demonstração no IndexedDB do navegador
```

### Como executar

Para ver a plataforma inteira funcionando, só o Docker é necessário (o Docker Desktop, no Windows e no macOS) e, para baixar o código, o Git:

```bash
git clone https://github.com/paulor007/pedimova.git
cd pedimova
docker compose up -d --build --wait
```

O comando constrói o que é da Pedimova, sobe cada parte na ordem e termina quando todas estão prontas. A primeira vez baixa as imagens e as dependências e leva alguns minutos.

Abra `http://localhost:5173`, com `localhost`: é o único endereço que o Keycloak aceita como retorno da entrada. Use **Acessar Plataforma**, escolha um dos perfis e entre com a conta desse perfil, listada em [`keycloak/README.md`](keycloak/README.md).

| Parte                 | Endereço                | O que faz                                                    |
| --------------------- | ----------------------- | ------------------------------------------------------------ |
| Telas                 | `http://localhost:5173` | Serve as telas e repassa `/api` ao gateway                   |
| Gateway               | `http://localhost:8080` | A porta única da API, em `/api/products`, `/api/customers`, `/api/stock`, `/api/orders`, `/api/payments`, `/api/notifications` e `/api/ops` |
| Serviço de cadastros  | sem porta publicada     | Produtos e clientes; só o gateway chega a ele                |
| Serviço de estoque    | sem porta publicada     | Saldos, ajustes e movimentações; só o gateway chega a ele    |
| Serviço de pedidos    | sem porta publicada     | Os pedidos; só o gateway chega a ele                         |
| Serviço de pagamentos | sem porta publicada     | As cobranças; só o gateway e o provedor chegam a ele         |
| Serviço de notificações | sem porta publicada   | Os e-mails aos clientes; só o gateway chega a ele            |
| Serviço de operações  | sem porta publicada     | A trilha dos eventos e as mensagens com falha; só o gateway chega a ele |
| Provedor simulado     | `http://localhost:8085` | Faz o papel da empresa que cobra; não é da Pedimova          |
| Mailpit               | `http://localhost:8025` | A caixa de teste: mostra os e-mails e não entrega nenhum     |
| PostgreSQL            | `127.0.0.1:5433`        | O banco do serviço de cadastros                              |
| PostgreSQL            | `127.0.0.1:5434`        | O banco do serviço de estoque                                |
| PostgreSQL            | `127.0.0.1:5435`        | O banco do serviço de pedidos                                |
| PostgreSQL            | `127.0.0.1:5436`        | O banco do serviço de pagamentos                             |
| PostgreSQL            | `127.0.0.1:5437`        | O banco do provedor simulado                                 |
| PostgreSQL            | `127.0.0.1:5438`        | O banco do serviço de notificações                           |
| PostgreSQL            | `127.0.0.1:5439`        | O banco do serviço de operações                              |
| RabbitMQ              | `127.0.0.1:5672`        | Os eventos entre os serviços                                 |
| Keycloak              | `http://localhost:8180` | A página de entrada, as contas e os perfis                   |
| Jaeger                | `http://localhost:16686` | O rastro de cada chamada e de cada mensagem pelos serviços  |
| Grafana               | `http://localhost:3000` | As métricas dos serviços e das filas, num painel pronto      |
| Prometheus            | `http://localhost:9090` | Recebe e guarda as métricas, por um dia, na memória          |

Todas as portas atendem só neste computador. Outros comandos úteis:

```bash
docker compose ps         # o que está de pé, e se está pronto
docker compose logs -f    # o que cada parte está dizendo
docker compose down       # para tudo e guarda os dados
```

`docker compose down -v` também apaga os bancos, com todos os cadastros, o estoque, os pedidos, os pagamentos, o registro das notificações e a trilha dos eventos.

Depois de baixar uma versão nova, recrie os contêineres com `docker compose up -d --build --wait --force-recreate`. Os bancos guardam os dados; o Keycloak, que lê o realm só ao ser criado, passa a usar o arquivo novo. Vindo da versão 0.2.0, o estoque começa com todos os produtos já cadastrados, com saldo zero. Vindo da 0.4.0, os pedidos por PIX em **Aguardando pagamento** ganham uma cobrança e são cancelados se não forem pagos em 15 minutos; os de cartão ficam como estão, até alguém os cancelar. Vindo da 0.5.0, o que aconteceu antes não gera e-mail: os avisos valem do próximo passo de cada pedido em diante. A 0.7.0 usa mais duas portas, a 3000 e a 9090, que precisam estar livres. A 0.8.0 usa a 5439, e a trilha dos eventos começa nela: o que aconteceu antes não aparece.

#### Para desenvolver

Pré-requisitos: Node.js 24 LTS, para as telas, e Java 25, para os serviços.

Para mexer nas telas, suba o resto no Docker e as telas pelo Vite, que atualiza a página a cada arquivo salvo. As duas formas usam o mesmo endereço, por isso as telas do Docker precisam estar paradas:

```bash
docker compose stop frontend
docker compose up -d --build --wait gateway keycloak
cd frontend
npm ci
npm run dev
```

A aplicação fica em `http://localhost:5173`. O Vite repassa `/api` para `http://127.0.0.1:8080`; outro gateway pode ser indicado em `PEDIMOVA_API_TARGET` ao iniciar o Vite. Uma build que fale com a API em outro endereço usa `VITE_API_URL` (veja `.env.example`); se for outra origem, o gateway precisa antes passar a aceitá-la, porque hoje não aceita nenhuma. Para mexer nos serviços, veja [Gateway e serviços](#gateway-e-serviços-backend).

Sem a API, as telas de produtos, de clientes, de estoque, de pedidos e de pagamentos mostram que não conseguiram carregar e oferecem tentar de novo. Sem o Keycloak, a página de acesso avisa que o serviço de acesso não respondeu, e não há outra forma de entrar.

Para os testes de componentes, instale também o navegador que eles usam: `npx playwright install chromium`.

O catálogo de componentes, disponível apenas em desenvolvimento, fica em `http://localhost:5173/design-system`.

### Roteiro de verificação da E1

Da pasta do projeto, com só o Docker instalado:

1. Rode `docker compose up -d --build --wait`. O comando termina sem erro, e `docker compose ps` mostra todas as partes como `healthy`.
2. Abra `http://localhost:5173`, use **Acessar Plataforma**, escolha **Administrador** e entre com a conta desse perfil.
3. Em **Produtos**, use **Novo produto** e salve sem preencher: cada campo obrigatório mostra o que falta. Preencha, salve e recarregue a página: o produto continua lá.
4. Cadastre outro produto com o mesmo SKU: o campo SKU diz que ele já existe.
5. Abra o produto em duas abas. Salve uma mudança na primeira e outra na segunda: a segunda mostra o que mudou e não grava nada até você escolher entre a versão atual e as suas alterações.
6. Desative o produto, confirme, e veja a situação mudar. Nos três pontos ao lado do botão, copie o SKU e o link, e cole o link em outra aba. Na lista, busque pelo nome ou SKU, filtre por categoria e situação, ordene pelo preço e mude de página: o endereço guarda tudo, e Voltar refaz o caminho.
7. Em **Clientes**, cadastre uma pessoa física, com dados fictícios: um CPF com dígito errado é recusado no próprio campo. Cadastre outra com o mesmo CPF: o campo diz que ele já existe. Troque para pessoa jurídica: o campo passa a ser o CNPJ, que aceita letras.
8. Procure o CPF no log do banco, com `docker compose logs masterdata-db`: a recusa aparece com o nome da restrição, `customer_document_unique`, e o CPF não aparece.
9. Busque o cliente pelo CPF ou CNPJ, com ou sem pontuação, e desative-o. Depois, nos três pontos, use **Excluir definitivamente**: o botão da janela só acende com o documento dele, e a lista volta sem o cliente. O mesmo documento pode ser cadastrado de novo.
10. Saia e entre como **Financeiro**: o cliente aparece só para consulta, e **Novo cliente** não existe.
11. Chame a API sem token, com `curl -i http://localhost:8080/api/customers` (no PowerShell do Windows, `curl.exe`): 401, em `application/problem+json`. A resposta é do gateway, e a chamada não chega ao serviço. O mesmo acontece com qualquer outro endereço, como `http://localhost:8080/api/actuator/health`.
12. Rode `docker compose stop masterdata-service` e recarregue a lista: ela diz que não conseguiu carregar. Rode `docker compose up -d --wait masterdata-service` e use **Tentar de novo**: a lista volta.
13. Rode `docker compose down` e, depois, `docker compose up -d --wait`: os cadastros continuam lá.

### Roteiro de verificação da E2

Com a plataforma de pé. No PowerShell do Windows, use `curl.exe` no lugar de `curl`.

**Cada perfil vê só o seu**

1. Abra `http://localhost:5173/app/clientes` sem ter entrado: a página de acesso pede um perfil e, depois de entrar, volta a esse endereço.
2. Escolha **Estoquista**: a página de entrada do Keycloak mostra o perfil, com a cor dele. Digite uma senha errada: "Usuário ou senha incorretos.". Entre com a conta do estoquista.
3. Olhe o menu: Clientes não aparece. Abra `http://localhost:5173/app/clientes`: a página diz que o perfil não tem acesso a essa área. Em **Produtos**, não há **Novo produto**.
4. Saia, escolha **Administrador** e entre com a conta do estoquista: a página de acesso diz que a conta não tem esse perfil, e nada abre.
5. Entre com cada um dos outros três perfis: o **Atendente** cadastra e edita clientes e só consulta produtos; o **Financeiro** só consulta os dois; o **Administrador** faz tudo. A matriz está em [Acesso e segurança](#acesso-e-segurança).

**A sessão**

6. Como **Administrador**, recarregue a página: a sessão continua. Abra as ferramentas do navegador: o `localStorage` não tem token; do acesso, tem só a chave `pedimova.ultimaInteracao`, com o momento da última interação.
7. Abra a plataforma em outra aba: ela entra sem pedir a senha. Saia em uma delas: as duas deixam a área interna, e `/app` pede a senha de novo.
8. Entre e deixe a página parada: aos 28 minutos aparece "Sua sessão vai terminar", e aos 30 a sessão termina em todas as abas.

**A API e a senha**

9. Chame a API sem token, com `curl -i http://localhost:8080/api/customers`: 401, em `application/problem+json`. A chamada para no gateway.
10. Chame com um token inventado, com `curl -i -H "Authorization: Bearer abc" http://localhost:8080/api/customers`: 401, com `error="invalid_token"`.
11. Tente entrar sem a página, direto no Keycloak, com `curl -i -d grant_type=password -d client_id=admin-cli -d username=estoquista -d password=qualquer http://localhost:8180/realms/pedimova/protocol/openid-connect/token`: 401, com `invalid_client`. Com a senha certa, a resposta é a mesma.
12. Pare o Keycloak, com `docker compose stop keycloak`, e tente entrar: a página diz que o serviço de acesso não respondeu. Uma aba em que você já tinha entrado volta à página de acesso em até 2 minutos, com "Sua sessão expirou. Entre de novo.". Suba-o de novo com `docker compose up -d --wait keycloak`.

### Roteiro de verificação da E3

Com a plataforma de pé e um produto novo, cadastrado pelo **Administrador** com estoque mínimo 5.

**Do produto ao estoque**

1. Abra **Estoque** e busque o produto pelo SKU: ele já está lá, com saldo zero e **Sem estoque**, sem ninguém o ter cadastrado de novo. Mude o nome dele em **Produtos** e volte: o nome novo chega em um instante.
2. No cadastro do produto, use **Registrar entrada de estoque**. Confirme sem o motivo: a janela pede um. Dê entrada de 3 unidades: o disponível passa a 3, e o alerta, a **Abaixo do mínimo**. Marque o filtro **Abaixo do mínimo**: o produto aparece.
3. Use **Ajustar**, escolha **Saída por perda** e peça 4: a janela diz que só há 3. Tire 1.
4. No relógio ao lado do botão, abra o histórico: as duas movimentações estão lá, com o saldo que cada uma deixou, o motivo e o seu nome.
5. Volte ao cadastro do produto. Nos três pontos, **Excluir definitivamente** não aparece mais, e a seção Situação explica por quê: ele já tem movimentação.

**Cada perfil**

6. Entre como **Estoquista**: ajusta o estoque como o Administrador. Como **Atendente**: vê saldos e movimentações, sem o botão **Ajustar**. Como **Financeiro**: Estoque não aparece no menu, mas a lista de produtos mostra o disponível.

**Com uma parte parada**

7. Rode `docker compose stop inventory-service` e abra **Produtos**: a coluna **Disponível** diz "indisponível agora", e o resto da lista funciona. Rode `docker compose up -d --wait inventory-service`.
8. Rode `docker compose stop rabbitmq` e cadastre um produto: ele é salvo. Em **Estoque**, ele ainda não existe. Rode `docker compose up -d --wait rabbitmq`: ele aparece sozinho, em até um minuto.
9. Rode `docker compose stop masterdata-service` e, em **Estoque**, dê entrada nesse produto: o ajuste é recusado, e nada é gravado, porque o uso dele não pôde ser registrado. Um produto que já tinha movimentação aceita o ajuste. Rode `docker compose up -d --wait masterdata-service` e confirme de novo.

**As filas**

10. Veja as filas com `docker compose exec rabbitmq rabbitmqctl -p pedimova list_queues name messages`: `inventory.products` e `inventory.products.dlq` estão vazias. Uma mensagem que o estoque não consegue ler vai para a segunda.
11. Para reenviar ao estoque todos os produtos, sem efeito repetido, rode `docker compose exec masterdata-db psql -U masterdata -c "UPDATE outbox_event SET published_at = NULL"`: os saldos continuam iguais.

### Roteiro de verificação da E4

Com a plataforma de pé, um cliente ativo e um produto ativo com 5 unidades no estoque.

**Do pedido à reserva**

1. Como **Atendente**, abra **Pedidos** e use **Novo pedido**. Confirme sem preencher: a tela diz o que falta. Busque o cliente pelo nome e o produto pelo SKU, e peça 3 unidades: o subtotal e o total acompanham.
2. Escolha a forma de pagamento e use **Confirmar pedido**. O detalhe abre, e a situação passa sozinha de **Pendente** a **Aguardando pagamento**. A linha do tempo mostra as duas, com o seu nome na primeira e **Estoque (automático)** na segunda.
3. Em **Estoque**, o produto tem 5 no físico, 3 reservadas e 2 disponíveis. Em **Movimentações**, a reserva leva ao pedido.
4. Faça outro pedido, com 4 unidades: a tela avisa que só há 2 e deixa confirmar. Ele é cancelado sozinho, por **Estoque insuficiente**, e nada é separado.

**O cancelamento**

5. No primeiro pedido, use **Cancelar pedido**. Confirme sem o motivo: a janela pede um. Com ele, o pedido fica **Cancelado**, e as 3 unidades voltam ao disponível.
6. Abra um pedido em **Aguardando pagamento** em duas abas. Na primeira, cancele. Na segunda, sem esperar a atualização, cancele também: ela diz que a situação mudou e mostra a atual.

**A lista e o cliente**

7. Em **Pedidos**, marque **Aguardando pagamento** e **Cancelado**, escolha um período e um cliente: a lista acompanha, e o endereço guarda os filtros. Abra um pedido e volte: eles continuam lá.
8. No cadastro do cliente, o **Histórico de pedidos** mostra os últimos, com o link para todos. Nos três pontos, **Excluir definitivamente** não aparece mais.

**Cada perfil**

9. Entre como **Estoquista** e como **Financeiro**: os dois veem os pedidos, sem **Novo pedido** e sem **Cancelar pedido**. O endereço `/app/pedidos/novo` responde com a tela de acesso negado.

**Com uma parte parada**

10. Rode `docker compose stop inventory-service` e crie um pedido: ele é aceito e fica **Pendente**. Rode `docker compose up -d --wait inventory-service`: ele segue sozinho, sem ninguém recarregar a página.
11. Rode `docker compose stop masterdata-service` com um novo pedido já preenchido e confirme: nada é criado, e a tela diz por quê. Rode `docker compose up -d --wait masterdata-service` e confirme de novo, uns dez segundos depois: sai um pedido só.

**O rastro**

12. Como **Administrador**, use **Abrir no Jaeger** no detalhe de um pedido recente: um rastro só passa pelo gateway, pelos pedidos, pelos cadastros e pelo estoque. O Jaeger guarda os rastros na memória e começa vazio a cada vez que sobe.
13. Veja as filas com `docker compose exec rabbitmq rabbitmqctl -p pedimova list_queues name messages`: todas estão vazias, também as que terminam em `.dlq`.

### Roteiro de verificação da E5

Com a plataforma de pé, um cliente ativo e um produto ativo com 10 unidades no estoque. O provedor é simulado: nenhum dinheiro se move.

**Um PIX pago**

1. Como **Administrador**, crie um pedido de 2 unidades por **PIX**. O detalhe passa a **Aguardando pagamento** e mostra o código, com o tempo restante a partir de 15 minutos.
2. Use **Pagar no simulador**. Sem recarregar, o pedido passa a **Pago**, com **Pagamentos (automático)** na linha do tempo.
3. Use **Ver o pagamento**: a confirmação do provedor está lá, como processada.

**Um cartão**

4. Como **Atendente**, crie um pedido por **Cartão** com um número qualquer, como 4539 1488 0343 6467: a tela pede um número de teste, e nada é enviado. Use `4111 1111 1111 1111`, uma validade futura e um nome: o pedido passa a **Pago**.
5. Crie outro com `4000 0000 0000 9995`: ele é **Cancelado** por **Pagamento recusado**, e as unidades voltam ao estoque.

**O cancelamento e o estorno**

6. Ainda como **Atendente**, abra um pedido pago: **Cancelar pedido** não aparece. Num pedido em **Aguardando pagamento**, aparece.
7. Entre como **Financeiro** e cancele o pedido pago: a janela avisa que o valor será devolvido. A linha do tempo mostra o cancelamento e, em seguida, o estorno.

**O prazo do PIX**

8. Crie um pedido por PIX e espere os 15 minutos, ou adiante o prazo no banco dos pagamentos, trocando `1050` pelo número do pedido: `docker compose exec payment-db psql -U payments -c "UPDATE payment SET next_try_at = now() WHERE order_number = 1050 AND status = 'AWAITING_PAYMENT'"`. O pedido é cancelado por **Pagamento expirado**.
9. Faça o pagamento chegar tarde, direto no provedor. O identificador do pagamento está no endereço da página dele: `curl -X POST http://localhost:8085/simulation/charges/IDENTIFICADOR/payment -H "Authorization: Bearer payments-development-key" -H "Content-Type: application/json" -d '{"approved": true, "late": true}'`. O pedido continua **Cancelado**, e o valor é estornado, com **Pagamento recebido após o cancelamento**.
10. Faça o provedor repetir a confirmação, com o mesmo endereço terminado em `/confirmation` e sem corpo: ela aparece no pagamento como **Ignorada: já processada**, e nada muda.

**Com uma parte parada**

11. Rode `docker compose stop payment-provider` e crie um pedido por PIX: a tela explica que o provedor ainda não respondeu. No pagamento, as tentativas ficam cada vez mais espaçadas. Rode `docker compose up -d --wait payment-provider`: o código aparece sozinho, em até um minuto.
12. Rode `docker compose stop payment-service` e crie outro: ele reserva o estoque e espera, e a tela do pedido continua funcionando. Rode `docker compose up -d --wait payment-service`: a cobrança é criada.

**Cada perfil**

13. Entre como **Estoquista**: Pagamentos não aparece no menu, e o endereço `/app/pagamentos` responde com a tela de acesso negado. O **Financeiro** e o **Atendente** consultam os pagamentos, sem **Pagar no simulador**.

### Roteiro de verificação da E6

Com a plataforma de pé, um cliente ativo e um produto ativo com 10 unidades no estoque. Abra também a caixa de teste, em `http://localhost:8025`: os e-mails chegam ali, e nenhum sai da sua máquina.

**Da compra à entrega**

1. Como **Administrador**, crie um pedido de 2 unidades com o cartão `4111 1111 1111 1111`. Ele passa a **Pago**, e o cartão **Notificações** mostra **Pedido confirmado**, como **Enviado**. O e-mail está na caixa de teste, com o nome do cliente, o número do pedido e o valor.
2. Entre como **Estoquista** e abra o pedido. Use **Iniciar separação**. Em **Estoque**, o produto ainda tem 10 unidades, com 2 reservadas.
3. Use **Marcar como enviado** e informe um código de rastreio, como `AA123456789BR`. O código aparece no pedido e no e-mail. Em **Estoque**, o físico passa a 8, sem reserva, e **Movimentações** mostra a **Baixa** com o número do pedido.
4. Use **Confirmar entrega**. O pedido termina em **Entregue**, com três e-mails enviados e quem fez cada passo na linha do tempo.

**Um cancelamento**

5. Como **Administrador**, crie outro pedido com o mesmo cartão e cancele-o com um motivo. O e-mail diz que o valor será devolvido por inteiro e não traz o motivo escrito.
6. Num pedido já enviado, **Cancelar pedido** não aparece.

**Duas pessoas ao mesmo tempo**

7. Abra um pedido **Em separação** em duas abas. Numa, cancele. Na outra, sem esperar, marque como enviado: ela diz que a situação mudou e mostra a atual.

**Sem o servidor de e-mail**

8. Rode `docker compose stop mailpit` e crie um pedido com o cartão. Ele é pago normalmente, e o e-mail aparece **Em nova tentativa**, com a hora da próxima. Separe e envie: nada espera pelo e-mail.
9. Rode `docker compose up -d --wait mailpit`: os e-mails são enviados sozinhos na tentativa seguinte, e a tela diz em qual delas. A caixa de teste guarda as mensagens na memória: as de antes não voltam.
10. Para ver uma desistência, deixe o Mailpit parado por uns oito minutos depois de um pagamento. O e-mail passa a **Não enviado**, depois de 5 tentativas, e o pedido segue. A mensagem está guardada: `docker compose exec rabbitmq rabbitmqctl -p pedimova list_queues name messages` mostra 1 em `notifications.orders.dlq`. O que fazer com ela está no [roteiro da E8](#roteiro-de-verificação-da-e8).

**Sem o serviço de notificações**

11. Rode `docker compose stop notification-service`. O pedido abre, e só o cartão **Notificações** diz que não pôde ser carregado. Mude a situação de um pedido e rode `docker compose up -d --wait notification-service`: o e-mail sai em seguida.

**Cada perfil**

12. Os quatro perfis veem as notificações de um pedido. O **Atendente** e o **Financeiro** não têm os botões da separação, do envio e da entrega.

### Roteiro de verificação da E7

Com a plataforma de pé, um cliente ativo e dois produtos ativos: um com 10 unidades no estoque e outro com o estoque mínimo maior do que o disponível.

**Os indicadores**

1. Entre como **Administrador**. O **Painel** abre com os últimos 7 dias. Escolha **Hoje**: o período fica no endereço, e recarregar a página o mantém.
2. Deixe o Painel numa aba e, em outra, crie um pedido com o cartão `4111 1111 1111 1111`. Volte à primeira: em instantes, sem recarregar, o Painel conta mais um pedido criado, soma o valor ao **Faturamento pago**, refaz o **Ticket médio** e mostra o pedido em **Últimos pedidos**.
3. Em **Pedidos por situação**, clique em **Pago**. A lista abre com a situação e o período já escolhidos, e com tantos pedidos quantos o Painel disse.
4. Cancele esse pedido, com um motivo. O valor sai do faturamento, porque é devolvido.

**O que precisa de atenção**

5. Crie um pedido por PIX e não pague. Quando faltarem 5 minutos, ele aparece em **Cobranças PIX perto de expirar**, com o tempo que resta. Pago ou vencido, sai dali.
6. **Produtos abaixo do mínimo** mostra o produto com o estoque baixo. O link abre o estoque só com eles.

**Com uma parte parada**

7. Rode `docker compose stop payment-service`. Os números continuam, e só as cobranças PIX dizem que não há atualização, com a hora dos dados. Recarregue: agora elas não carregam, e o resto do Painel sim. Rode `docker compose up -d --wait payment-service`: a parte volta sozinha.

**Os clientes**

8. Em **Clientes**, cada linha mostra quantos pedidos a pessoa tem. No cadastro dela, **Total comprado** soma só os pedidos pagos.

**Cada perfil**

9. O **Estoquista** não vê as cobranças PIX, e o **Financeiro** não vê os produtos abaixo do mínimo. **Novo pedido** aparece só para o **Administrador** e o **Atendente**.

**As métricas**

10. Abra `http://localhost:3000`. O painel **Pedimova: métricas técnicas** abre sem senha, com 8 serviços mandando métricas. Use as telas por um minuto e veja as chamadas e o tempo de resposta mudarem. Nada pode ser alterado por ali.

**A página pública**

11. Saia e volte à página inicial. Ela descreve o que a plataforma já faz, e os exemplos ilustrativos dizem que o são.

### Roteiro de verificação da E8

Com a plataforma de pé, um cliente ativo e um produto ativo com 10 unidades no estoque. Entre como **Administrador**.

**A trilha de um pedido**

1. Crie um pedido com o cartão `4111 1111 1111 1111`. No detalhe, o cartão **Eventos do pedido** enche sozinho: `OrderCreated`, `StockReserved`, `PaymentRequested`, `PaymentApproved` e `OrderPaid`, todos em **Processado**.
2. Use **Ver na trilha**. A tela **Eventos** abre só com os desse pedido. Limpe os filtros e experimente os de evento e de situação: o endereço os guarda.
3. Abra o `OrderPaid`. Em **Conteúdo do evento**, o nome e o e-mail do cliente aparecem como `[omitido]`. **Abrir no Jaeger** mostra o rastro do pedido.

**Uma mensagem com falha**

4. Rode `docker compose stop mailpit` e crie dois pedidos com o mesmo cartão. O evento `OrderPaid` de cada um fica **Em nova tentativa**, com a hora da próxima.
5. Espere uns oito minutos: os dois passam a **Na DLQ**, e o Painel diz **2 mensagens na DLQ**. O link leva à lista, que diz o motivo.
6. Use **Reprocessar** num deles, ainda sem o servidor de e-mail. A mensagem sai da lista e volta em instantes, com uma tentativa a mais.
7. Rode `docker compose up -d --wait mailpit` e use **Reprocessar** de novo. A mensagem não volta, o e-mail está em `http://localhost:8025`, e o evento fica **Processado**, com o seu nome.
8. No outro, use **Descartar**. A janela diz o que se perde. Confirme: a lista fica vazia, e o evento, **Descartado**, com o seu nome.

**Com uma parte parada**

9. Rode `docker compose stop ops-service` e crie um pedido: ele é pago normalmente, e só o cartão **Eventos do pedido** diz que não pôde ser carregado. Rode `docker compose up -d --wait ops-service`: os eventos aparecem todos.
10. Rode `docker compose stop rabbitmq`. A trilha abre, e só **Mensagens com falha** diz que não pôde ser carregada. Rode `docker compose up -d --wait rabbitmq`.

**Cada perfil**

11. Entre com os outros três perfis: o menu não tem **Plataforma**, o pedido não mostra os eventos, e o endereço `/app/eventos` responde com a tela de acesso negado.

### Roteiro de verificação da E9

Com a plataforma de pé, um cliente ativo e um produto ativo com 10 unidades no estoque. Entre como **Administrador** e abra **Monitoramento**.

**Tudo funcionando**

1. Os oito serviços estão **No ar**. Crie um pedido com o cartão `4111 1111 1111 1111` e volte: em até 15 segundos, os serviços usados mostram o tempo de resposta e a taxa de erro.
2. Os dois circuit breakers estão **Fechados**, com quantas das últimas chamadas falharam. As sete filas têm quem as leia.
3. **Abrir no Grafana** mostra os mesmos números com o histórico, e **Abrir no Jaeger**, os rastros.

**Um serviço que cai**

4. Rode `docker compose stop notification-service`. Em até 10 segundos, sem recarregar, a tela diz **Fora do ar: notification-service**. Crie um pedido com o mesmo cartão: ele é pago, e a fila `notifications.orders` mostra uma mensagem pronta, sem ninguém lendo.
5. Rode `docker compose up -d --wait notification-service`. O serviço volta a **No ar**, e a fila se esvazia.

**Um circuito que abre**

6. Comece dois pedidos com cartão em duas abas, até o botão de confirmar. Rode `docker compose stop payment-provider` e confirme os dois. O circuito `payment-service → payment-provider` passa a **Aberto**, depois a **Semiaberto**, e o outro continua **Fechado**.
7. Rode `docker compose up -d --wait payment-provider`. Em até um minuto o circuito fecha, e os dois pedidos ficam pagos.

**Sem as medidas**

8. Rode `docker compose stop prometheus`. Os serviços continuam **No ar**, e a tela diz que não tem as medidas nem o tamanho das filas. Rode `docker compose up -d --wait prometheus`.

**Cada perfil**

9. Entre com os outros três perfis: o menu não tem **Monitoramento**, e o endereço `/app/monitoramento` responde com a tela de acesso negado.

### Roteiro de verificação da E10

Com a plataforma de pé, um cliente ativo e um produto ativo com 10 unidades no estoque. Use dois navegadores diferentes, ou uma janela anônima, para ter duas sessões. Entre nos dois como **Administrador** e abra **Laboratório**.

**Duas sessões ao mesmo tempo**

1. Clique em **Iniciar sessão** nos dois. Cada um mostra um código diferente, e os dois dizem **2 de 5 sessões em uso**. Nas outras telas, uma faixa diz que a sessão está ativa.
2. No primeiro, ligue **Provedor fora do ar**. No segundo, o interruptor continua desligado.
3. Nos dois, crie dois pedidos de teste com PIX. Os do segundo recebem o código PIX em segundos. Os do primeiro esperam.
4. Em cerca de 30 segundos, o circuito da sessão passa a **Aberto** no primeiro. Em **Monitoramento**, só ele está aberto: o circuito dos pedidos comuns e o da outra sessão continuam **Fechados**.
5. Encerre a sessão do segundo e crie um pedido comum com o cartão `4111 1111 1111 1111`: ele é pago normalmente.

**A recuperação**

6. No primeiro, clique em **Restaurar tudo**. Em até um minuto o circuito fecha, e as cobranças saem sozinhas.
7. Em **Simulador do provedor**, clique em **Pagar** num pedido e em **Recusar** no outro. O primeiro fica pago, e o segundo é cancelado e devolve o estoque.
8. No pago, clique em **Reenviar confirmação** e abra o pagamento: a segunda confirmação aparece como ignorada, e o pedido não muda.

**Uma mensagem que falha**

9. Ligue **Falha no envio de e-mail**, crie um pedido de teste e pague no simulador. O pedido segue. Em cerca de um minuto, a mensagem aparece em **Eventos**, com a marca **Laboratório**.
10. Desligue a falha e clique em **Reprocessar**: o e-mail sai.

**O que fica de fora**

11. Em **Pedidos**, os da sessão têm a marca **Laboratório**, e o filtro **Origem** os separa. O **Painel** não conta nenhum deles.
12. Clique em **Encerrar sessão**. As falhas se desligam, e a vaga fica livre.

**Cada perfil**

13. Entre com os outros três perfis: o menu não tem **Laboratório**, e o endereço `/app/laboratorio` responde com a tela de acesso negado.

### Scripts disponíveis

| Comando                | Finalidade                                       |
| ---------------------- | ------------------------------------------------ |
| `npm run dev`          | Inicia o servidor de desenvolvimento             |
| `npm run build`        | Verifica os tipos e gera a versão de produção    |
| `npm run preview`      | Executa a prévia da versão de produção           |
| `npm run lint`         | Analisa o código com ESLint                      |
| `npm run format`       | Formata o projeto com Prettier                   |
| `npm run format:check` | Verifica a formatação sem modificar os arquivos  |
| `npm test`             | Executa os testes uma vez, no Node e no Chromium |
| `npm run test:watch`   | Executa os testes a cada arquivo salvo           |
| `npm run api:types`    | Gera os tipos da API a partir de `contracts`     |
| `npm run api:types:check` | Confere se os tipos da API estão em dia       |
| `npm run e2e`          | Executa o teste de ponta a ponta dos cadastros   |
| `npm run e2e:estoque`  | Executa o teste de ponta a ponta do estoque      |
| `npm run e2e:pedidos`  | Executa o teste de ponta a ponta dos pedidos     |
| `npm run e2e:pagamentos` | Executa o teste de ponta a ponta dos pagamentos |
| `npm run e2e:entregas` | Executa o teste de ponta a ponta da entrega      |
| `npm run e2e:notificacoes` | Executa o teste de ponta a ponta dos e-mails   |
| `npm run e2e:painel`   | Executa o teste de ponta a ponta do Painel       |
| `npm run e2e:eventos`  | Executa o teste de ponta a ponta dos eventos     |
| `npm run e2e:monitoramento` | Executa o teste de ponta a ponta do monitoramento |
| `npm run e2e:laboratorio` | Executa o teste de ponta a ponta do laboratório |
| `npm run e2e:acesso`   | Executa o teste de ponta a ponta do acesso       |
| `npm run e2e:inatividade` | Executa o teste de ponta a ponta da inatividade |
| `npm run e2e:acessibilidade` | Executa o teste de ponta a ponta da acessibilidade |
| `npm run e2e:plataforma` | Executa o teste de ponta a ponta da plataforma no Docker |

Para rodar os testes de componentes em outros navegadores, instale-os com `npx playwright install firefox webkit` e indique quais usar: `TEST_BROWSERS=firefox,webkit npx vitest run --project browser`.

Os testes de ponta a ponta usam o Chromium, o Firefox e o WebKit sobre a plataforma inteira, entrando com as contas do realm. A CI roda no Chromium os da plataforma, dos cadastros, do estoque, dos pedidos, dos pagamentos, da entrega, dos e-mails, do Painel, dos eventos, do monitoramento, do laboratório, do acesso, da acessibilidade e, noutra pilha, da produção. Eles criam registros e param partes da plataforma: rode-os numa pilha descartável, com outro nome de projeto, e com a de costume parada, porque as portas são as mesmas:

```bash
docker compose stop
docker compose -p pedimova-e2e up -d --build --wait
cd frontend
E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:plataforma
E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:estoque
E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:pedidos
E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:pagamentos
E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:entregas
E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:notificacoes
E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:painel
E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:eventos
E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:monitoramento
E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:laboratorio
npm run e2e
npm run e2e:acesso
npm run e2e:inatividade
npm run e2e:acessibilidade
docker compose -p pedimova-e2e down -v
```

O `npm run e2e:producao` é à parte: roda sobre a pilha de produção, e o [guia da produção](production/README.md#experimentar-neste-computador) diz como.

- `e2e/plataforma.e2e.ts` prova o que o comando único sobe: cada parte pronta, só as portas previstas e só neste computador, o caminho das telas ao serviço, o que o gateway não abre, o que o servidor das telas comprime e adianta, o serviço que para e volta, as métricas de cada programa no Grafana, e nenhum dado pessoal nelas nem no log de nenhum contêiner. Ele só roda com o nome da pilha em `E2E_COMPOSE_PROJECT`.
- `e2e/masterdata.e2e.ts` usa as telas de produtos e de clientes, do cadastro à volta para a lista com os filtros, à pergunta antes de sair sem salvar, ao menu de ações e à exclusão definitiva. Com `E2E_DB_CONTAINER`, o nome do contêiner do PostgreSQL, prova também que um cadastro já usado não sai e que a exclusão fica registrada. O que se copia vai à área de transferência do Chromium e, no Firefox e no WebKit, a uma de teste. Cada execução cria registros próprios, por isso ele precisa de um banco descartável, nunca o banco do Compose com dados que importam.
- `e2e/estoque.e2e.ts` prova o estoque: o produto que chega sozinho e acompanha o cadastro, os ajustes com o nome de quem fez, o disponível que não fica abaixo de zero nem com saídas simultâneas, o pedido repetido que vale uma vez, a matriz de perfis, o produto com movimentação que não pode ser excluído e a rota interna que o gateway não abre. Para o serviço de cadastros, o RabbitMQ, o banco do estoque e o próprio estoque, um de cada vez, e confere que nada se perde nem é gravado pela metade. Também só roda com o nome da pilha em `E2E_COMPOSE_PROJECT`.
- `e2e/pedidos.e2e.ts` prova os pedidos: a criação com o preço do dia, o cliente e os produtos marcados como usados, a mesma criação pedida várias vezes juntas, a matriz de perfis, a reserva de todos os itens ou de nenhum, as últimas unidades disputadas por vários pedidos, o cancelamento que devolve as unidades uma vez e o rastro de um pedido por todos os serviços, sem dados do cliente. Para o serviço de cadastros, o de estoque, o RabbitMQ e o Jaeger, um de cada vez. Também só roda com o nome da pilha em `E2E_COMPOSE_PROJECT`.
- `e2e/pagamentos.e2e.ts` prova os pagamentos: o PIX pago, vencido, pago no último instante e pago tarde demais; o cartão aprovado e o recusado, sem o número em nenhum banco nem log; a mesma cobrança pedida várias vezes juntas; as confirmações repetidas; o cancelamento com e sem estorno; o provedor que não responde, por um momento e por dez minutos; e a matriz de perfis. Para o provedor, o serviço de pagamentos e o RabbitMQ, um de cada vez, e adianta os prazos no banco dos pagamentos. Também só roda com o nome da pilha em `E2E_COMPOSE_PROJECT`.
- `e2e/entregas.e2e.ts` prova a entrega: um pedido pago separado, enviado e entregue, um passo de cada vez, as unidades que saem do estoque uma vez só, o envio e o cancelamento pedidos no mesmo instante e a matriz de perfis. Para o serviço de estoque e o RabbitMQ, um de cada vez. Também só roda com o nome da pilha em `E2E_COMPOSE_PROJECT`.
- `e2e/notificacoes.e2e.ts` prova os e-mails: um em cada etapa, para o endereço do cliente e uma vez só, o que o cancelamento diz do dinheiro, o registro no pedido, que os quatro perfis leem, e nenhum dado do cliente nos logs nem no banco das notificações. Para o servidor de e-mail, o serviço de notificações e o RabbitMQ, um de cada vez, e adianta a contagem das tentativas no banco para ver a última. Também só roda com o nome da pilha em `E2E_COMPOSE_PROJECT`.
- `e2e/painel.e2e.ts` prova o Painel: os indicadores de um cliente contados um a um, os mesmos números na tela e no serviço, um pedido novo que aparece sem recarregar, a lista que abre com tantos pedidos quantos a barra diz, a cobrança PIX perto de expirar, o produto abaixo do mínimo e o que cada perfil vê. Para os serviços de pagamentos e de estoque, um de cada vez. Também só roda com o nome da pilha em `E2E_COMPOSE_PROJECT`.
- `e2e/eventos.e2e.ts` prova a trilha: cada evento de um pedido, do começo à entrega, e quem já o tratou, o rastro de cada um no Jaeger, nenhum dado do cliente no banco da trilha nem nos logs, uma mensagem com falha que volta ao serviço e outra que é descartada, e só o Administrador com acesso. Para o servidor de e-mail, o serviço de operações e o RabbitMQ, um de cada vez, e adianta a contagem das tentativas no banco das notificações. Também só roda com o nome da pilha em `E2E_COMPOSE_PROJECT`.
- `e2e/monitoramento.e2e.ts` prova o monitoramento: cada serviço, circuito e fila como estão de verdade, a tela que muda sozinha quando um serviço cai e volta, o circuito que abre, testa a volta e fecha, e só o Administrador com acesso. Para o serviço de notificações, o provedor simulado, o Prometheus, o RabbitMQ e o serviço de estoque, um de cada vez. Também só roda com o nome da pilha em `E2E_COMPOSE_PROJECT`.
- `e2e/laboratorio.e2e.ts` prova o laboratório, com duas sessões e pedidos comuns ao mesmo tempo: cada falha só atinge os pedidos da sessão que a ligou, o circuito dela abre sozinho, tudo volta quando a falha se desliga, o código da sessão não abre nada, são cinco vagas, e só quem provocou uma mensagem com falha decide sobre ela. Não para nenhum contêiner. Espera o prazo de 2 minutos de um PIX de verdade. Também só roda com o nome da pilha em `E2E_COMPOSE_PROJECT`.
- `e2e/acesso.e2e.ts` prova o acesso: a página de entrada de cada perfil e a entrada nos quatro, a senha errada, o endereço direto sem sessão, a conta sem o perfil escolhido, o perfil sem permissão na tela e na API, os dados do navegador alterados, a recarga, a saída e a API com tokens reais, inválidos e de outro destino. Com `E2E_KEYCLOAK_ADMIN_PASSWORD` (a senha da conta do console do Keycloak, cujo usuário vai em `E2E_KEYCLOAK_ADMIN_USER` quando não é `admin`), prova também o bloqueio depois de senhas erradas e a sessão encerrada pelo Keycloak com as telas abertas; com `E2E_KEYCLOAK_CONTAINER` (o nome do contêiner), para e sobe o Keycloak para provar que ninguém entra sem ele. Essas três provas mudam o realm por um momento: rode-as num Keycloak descartável.
- `e2e/inatividade.e2e.ts` prova o fim da sessão depois de 30 minutos sem interação, com o relógio do navegador adiantado pelo próprio teste: duas abas, o aviso aos 28 minutos, continuar numa aba, o fim em todas e no Keycloak, o computador que acorda além do limite, a recarga que não restaura a sessão, a chamada sem token enquanto o fim está a caminho, a tela que não abre com uma renovação terminada depois do limite, a recarga pouco antes do limite que não pede a sessão depois dele, a renovação que chega depois do fim e não reabre a conta anterior e o fim que não espera por um formulário com alterações não salvas. Ele responde às chamadas da API por conta própria e precisa só das telas e do Keycloak.
- `e2e/acessibilidade.e2e.ts` prova que, no celular, tudo o que se toca tem 44 px, que o teclado percorre as telas com o foco à vista, na ida e na volta, e que o nome de cada página que abre é dito a quem não a vê. No WebKit, o teclado não é testado: ali, como no Safari, a tecla Tab passa só pelos campos.
- `e2e/producao.e2e.ts` prova o ambiente de produção: uma porta só para fora, com HTTPS, o que é de dentro sem caminho a partir dela, cada senha do código com um segredo no lugar, nenhuma senha de desenvolvimento que ainda abra algo, nenhum segredo nos logs nem no que o Docker conta, uma conta que ninguém muda por dentro, os quatro perfis pelo endereço público, o laboratório e um pedido do cadastro à entrega. Para as telas por um momento e refaz o Keycloak. `E2E_SECRETS` é a pasta dos segredos da pilha.

`E2E_APP_URL` e `E2E_API_URL` indicam outros endereços das telas e da API (por padrão, `http://localhost:5173` e `http://127.0.0.1:8080/api`), `E2E_AUTH_URL` indica outro Keycloak (por padrão, `http://localhost:8180/realms/pedimova`), `E2E_PROVIDER_URL`, outro provedor simulado (por padrão, `http://127.0.0.1:8085`), `E2E_MAIL_URL`, outra caixa de teste (por padrão, `http://localhost:8025`), `E2E_TRACES_URL`, outro Jaeger (por padrão, `http://localhost:16686`), `E2E_METRICS_URL` e `E2E_GRAFANA_URL`, outro Prometheus e outro Grafana (por padrão, `http://127.0.0.1:9090` e `http://127.0.0.1:3000`), `E2E_BROWSERS` escolhe os navegadores (por padrão, os três) e `E2E_SCREENSHOTS`, uma pasta, guarda uma captura de cada passo.

### Gateway e serviços (backend)

O gateway (`backend/gateway`) recebe as chamadas em `/api` e as passa ao serviço de cadastros (`backend/masterdata-service`), ao de estoque (`backend/inventory-service`), ao de pedidos (`backend/order-service`), ao de pagamentos (`backend/payment-service`), ao de notificações (`backend/notification-service`) ou ao de operações (`backend/ops-service`). A troca de um cartão por um token vai direto ao provedor simulado (`backend/payment-provider`), que faz o papel de uma empresa de fora. Só passam chamadas com um token válido, que segue até o serviço como veio, e só pelas rotas listadas nele: uma rota nova da API precisa entrar em `ApiRoutes`, e um serviço novo, também na lista de audiências do `application.properties`. Quando o serviço não responde, o gateway diz o que houve: 503 sem conexão, 504 depois de 10 segundos. As decisões estão nos registros [0018](docs/adr/0018-gateway-e-a-plataforma-com-um-comando.md) e [0019](docs/adr/0019-token-conferido-no-gateway.md).

Para rodar todos direto no computador é preciso o Java 25 (por exemplo, Eclipse Temurin) e o Docker. O Maven não precisa ser instalado: cada projeto traz o Maven Wrapper (`mvnw`).

A partir da raiz do repositório, suba os bancos, o RabbitMQ, o Keycloak, o Jaeger, o Mailpit, o Prometheus e o Grafana, e depois o serviço de cadastros:

```bash
docker compose stop frontend gateway masterdata-service inventory-service order-service payment-service payment-provider notification-service ops-service
docker compose up -d --wait masterdata-db inventory-db order-db payment-db payment-provider-db notification-db ops-db rabbitmq keycloak jaeger mailpit prometheus grafana
cd backend/masterdata-service
./mvnw spring-boot:run
```

Em outro terminal, o serviço de estoque, e em outros, da mesma forma, o de pedidos, em `backend/order-service`, o de pagamentos, em `backend/payment-service`, o provedor simulado, em `backend/payment-provider`, o de notificações, em `backend/notification-service`, e o de operações, em `backend/ops-service`:

```bash
cd backend/inventory-service
./mvnw spring-boot:run
```

E, por fim, o gateway:

```bash
cd backend/gateway
./mvnw spring-boot:run
```

O banco dos cadastros fica em `127.0.0.1:5433`, o do estoque, em `127.0.0.1:5434`, o dos pedidos, em `127.0.0.1:5435`, o dos pagamentos, em `127.0.0.1:5436`, o do provedor simulado, em `127.0.0.1:5437`, o das notificações, em `127.0.0.1:5438`, e o das operações, em `127.0.0.1:5439`; cada serviço cria as próprias tabelas ao subir. Os dados continuam no volume do Docker quando o contêiner para.

O serviço de cadastros responde em `http://localhost:8081/actuator/health`, o de estoque, na porta 8082, o de pedidos, na 8083, o de pagamentos, na 8084, o provedor simulado, na 8085, o de notificações, na 8086, e o de operações, na 8087, com HTTP 200:

```json
{
  "groups": ["liveness", "readiness"],
  "status": "UP"
}
```

Para compilar e rodar os testes de cada um: `./mvnw verify`. Nos serviços, o Docker precisa estar em execução: os testes sobem um PostgreSQL e um RabbitMQ próprios, em contêineres descartáveis, sem tocar nos do Compose.

No PowerShell, utilize `.\mvnw.cmd` no lugar de `./mvnw`. No Prompt de Comando, utilize `mvnw.cmd`.

As rotas de produtos, que o gateway abre com `/api` na frente:

- `GET /products`: a lista, em páginas de 20, com os parâmetros `search` (parte do nome ou do SKU), `category`, `active`, `sortColumn` (`SKU`, `NAME` ou `PRICE`), `direction` (`ASC` ou `DESC`) e `page`, a partir de 1;
- `GET /products/{id}`: um produto, com a versão no cabeçalho `ETag` (como `"3"`), ou 404 quando ele não existe. Com `If-None-Match` trazendo essa etiqueta, a resposta é 304, sem corpo;
- `POST /products`: um produto novo, já ativo, com `sku`, `name`, `description`, `category`, `priceCents` e `minimumStock`, todos obrigatórios. Responde 201, com o endereço do produto em `Location`, a versão em `ETag` e o produto no corpo, ou 409 quando o SKU já existe;
- `PUT /products/{id}`: altera um produto, com os mesmos campos e regras da criação, sobre a versão lida, que vai em `If-Match` com o `ETag` recebido. Responde 200, com a nova versão em `ETag` e o produto no corpo. Os mesmos dados de novo não mudam a versão;
- `PUT /products/{id}/active` e `DELETE /products/{id}/active`: ativam e desativam um produto. Respondem 204, também quando ele já estava na situação pedida, ou 404 quando ele não existe;
- `DELETE /products/{id}`: exclui de vez um produto nunca usado, sobre a versão lida em `If-Match` e com o SKU dele em `Deletion-Confirmation`. Responde 204, ou 409, com o `type` `urn:pedimova:problem:record-in-use`, quando o produto já foi usado. Uma confirmação que não confere responde 422, e a falta dela, 400.

Um produto desativado continua na consulta e na lista, onde `active=false` mostra só os inativos. O campo `inUse` do produto diz se ele já foi usado e, portanto, não pode mais ser excluído.

Os limites de cada campo são os mesmos da tabela: SKU com até 32 caracteres, de letras maiúsculas e números, em grupos ligados por um hífen, como `COZ-001`; nome com até 120 caracteres; descrição com até 2.000, podendo ficar vazia; categoria `KITCHEN`, `OFFICE`, `CLEANING` ou `APPLIANCES`; preço em centavos e estoque mínimo em números inteiros, a partir de 0. Os espaços no começo e no fim do nome e da descrição são descartados.

A alteração usa controle de concorrência otimista. Cada produto tem uma versão, que muda a cada gravação, inclusive na ativação e na desativação. O `If-Match` leva uma única etiqueta forte, a da versão lida (`"3"`): é uma restrição deliberada do contrato, mais estrita que a RFC 9110, que admite uma lista. Sem `If-Match`, ou com `*`, a alteração responde 428. Sobre uma versão que outra pessoa já alterou, responde 412: basta ler o produto de novo e refazer a alteração. Uma etiqueta fraca (`W/"3"`), uma lista de etiquetas ou algo que não seja uma versão também responde 412. Se duas alterações sobre a mesma versão chegam no mesmo instante, a segunda responde 409.

Os erros seguem a RFC 9457 (`application/problem+json`). Um campo fora das regras responde 400, e um SKU repetido, na criação ou na alteração, 409; nos dois casos, a lista `errors` traz o campo em `pointer` (como `#/sku`) e a regra em `code` (como `NotBlank` ou `Unique`). Um valor que não pode ser lido também responde 400 com a lista: uma categoria desconhecida tem o código `Enum`, com os valores aceitos no detalhe, e um texto onde vai um número, o código `Type`. O detalhe nunca repete o valor enviado. Um número com casas decimais em `priceCents` ou `minimumStock` é recusado da mesma forma, com `Type`, em vez de cortado (`spring.jackson.deserialization.accept-float-as-int=false`), para que 25.90 enviado no lugar de 2590 não vire 25 centavos. Só um corpo que nem é JSON responde 400 sem a lista.

As rotas de clientes seguem as mesmas convenções:

- `GET /customers`: a lista, em páginas de 20, com os parâmetros `search` (parte do nome, ou do CPF ou CNPJ, digitado com ou sem pontuação), `active`, `sortColumn` (`NAME`), `direction` e `page`;
- `GET /customers/{id}`: um cliente, com o endereço de entrega e a versão em `ETag`, ou 404 quando ele não existe. Com `If-None-Match`, a resposta é 304;
- `POST /customers`: um cliente novo, já ativo, com `kind`, `name`, `document`, `email`, `phone` e `address`, todos obrigatórios. O endereço tem `postalCode`, `street`, `number`, `complement`, `district`, `city` e `state`, e só o complemento pode faltar. Responde 201, com `Location`, `ETag` e o cliente no corpo, ou 409 quando o documento já pertence a outro cliente;
- `PUT /customers/{id}`: altera um cliente, com os mesmos campos e regras da criação, sobre a versão lida em `If-Match`, com as mesmas respostas da alteração de produtos;
- `PUT /customers/{id}/active` e `DELETE /customers/{id}/active`: ativam e desativam um cliente, com 204, ou 404 quando ele não existe;
- `DELETE /customers/{id}`: exclui de vez um cliente nunca usado, com as mesmas regras e respostas da exclusão de produtos. A confirmação é o CPF ou o CNPJ, sem pontuação.

Um cliente que já tem pedidos é só desativado: os pedidos continuam apontando para ele.

O tipo (`kind`) decide o documento. `PERSON` tem um CPF, com 11 números, e `COMPANY`, um CNPJ, com 12 letras maiúsculas ou números seguidos de 2 números, o que inclui o CNPJ alfanumérico. O documento vai sem pontuação (`52998224725`, e não `529.982.247-25`) e com dígitos verificadores válidos. A API e o banco conferem esses dígitos, e o banco garante que dois clientes nunca tenham o mesmo documento. Um documento fora dessas regras responde 400, com `#/document` e o código `ValidDocument`. Um documento repetido responde 409, com o código `Unique`. Nem a mensagem nem o log do serviço repetem o documento.

Os demais campos:

- nome com até 150 caracteres;
- e-mail obrigatório, com até 254 caracteres, um único `@` e sem espaços;
- telefone só com números, com o DDD (10 ou 11);
- CEP com 8 números;
- rua com até 120 caracteres, número com até 20 (texto, como `S/N` ou `120-A`), complemento com até 60, bairro e cidade com até 80;
- UF entre as 27 siglas (`MG`, `SP`, `DF`...).

Os espaços no começo e no fim dos textos são descartados, e um complemento em branco é gravado como ausente. Os erros dos campos do endereço apontam para o campo dentro dele, como `#/address/postalCode`.

A lista mostra o tipo, o nome, o documento, o e-mail, o telefone e a situação. A quantidade de pedidos, os últimos deles e o total comprado vêm do serviço de pedidos.

As rotas do estoque, no `inventory-service`:

- `GET /stock/balances`: os saldos, em páginas de 20, com os parâmetros `search` (parte do nome ou do SKU), `belowMinimum`, `productId` (repetido, até 20, para pedir produtos certos), `sortColumn` (`SKU` ou `AVAILABLE`), `direction` e `page`. Cada saldo traz `physical`, `reserved`, `available`, `minimum` e `alert`;
- `GET /stock/balances/{productId}`: o saldo de um produto, ou 404 quando o estoque não o conhece;
- `GET /stock/movements`: as movimentações, da mais nova para a mais antiga, com os parâmetros `productId`, `direction` e `page`;
- `POST /stock/adjustments`: um ajuste, com `productId`, `type` (`ENTRY`, `LOSS` ou `COUNT_CORRECTION`), `direction` (`IN` ou `OUT`), `quantity`, de 1 a 1.000.000, e `reason`, com até 200 caracteres. O cabeçalho `Idempotency-Key` leva um UUID criado para esse ajuste. Responde 201 com a movimentação, também quando o mesmo pedido se repete.

Um ajuste recusado não grava nada: 409 (`urn:pedimova:problem:insufficient-stock`) quando deixaria o disponível abaixo de zero, 503 (`urn:pedimova:problem:use-not-registered`) quando o uso do produto não pôde ser registrado no serviço de cadastros, e 422 (`urn:pedimova:problem:idempotency-key-reused`) quando a chave já foi de outro ajuste. As regras estão no registro [0020](docs/adr/0020-servico-de-estoque.md), e os eventos que levam os produtos ao estoque, no [0021](docs/adr/0021-eventos-entre-os-servicos.md).

E as de pedidos:

- `GET /orders`: os pedidos, em páginas de 20, com os parâmetros `search` (parte do número, com ou sem `#`), `status` (repetido, para várias situações), `customerId`, `createdFrom`, `createdBefore`, `sortColumn` (`CREATED_AT` ou `TOTAL`), `direction` e `page`;
- `GET /orders/indicators`: os números dos pedidos (`createdOrders`, `paidOrders`, `paidCents`, `averageTicketCents` e `byStatus`, com as sete situações), com os parâmetros `customerId`, `createdFrom` e `createdBefore`. As regras estão no registro [0030](docs/adr/0030-indicadores-do-painel.md);
- `GET /orders/customers`: quantos pedidos tem cada cliente de `customerId` (repetido, até 20);
- `GET /orders/{number}`: um pedido, com itens e histórico. A resposta traz o `ETag` da versão; com `If-None-Match`, responde 304 enquanto nada mudou;
- `POST /orders`: um pedido novo, com `customerId`, `items` (de 1 a 50 produtos diferentes, cada um com `productId` e `quantity`), `paymentMethod` (`PIX` ou `CARD`) e, só no cartão, `cardToken`, o token que `POST /card-tokens` devolveu. O cabeçalho `Idempotency-Key` leva um UUID criado para esse pedido. Responde 201 com o pedido **Pendente**, também quando a mesma criação se repete;
- `POST /orders/{number}/cancellation`: o cancelamento de um pedido que ainda não foi enviado, com `reason`, de até 200 caracteres. O valor de um pedido pago é devolvido, e o estorno aparece no pedido em `refund`. O cabeçalho `If-Match` leva o `ETag` da leitura: 428 sem ele, e 412 se o pedido andou desde então;
- `POST /orders/{number}/picking`, `/shipment` e `/delivery`: os três passos de um pedido pago até o cliente, um de cada vez, também com o `If-Match`. O envio aceita `trackingCode`, o código de rastreio, com até 40 letras, números e hífens.

Um pedido recusado não grava nada: 422 (`urn:pedimova:problem:customer-unavailable` ou `urn:pedimova:problem:products-unavailable`, com os produtos em `productIds`) quando o cadastro não existe ou está inativo, 422 (`urn:pedimova:problem:idempotency-key-reused`) quando a chave já foi de outro pedido, e 503 (`urn:pedimova:problem:masterdata-unavailable`) quando o serviço de cadastros não responde. Um cancelamento, ou um passo da entrega, fora de hora responde 409 (`urn:pedimova:problem:transition-not-allowed`), e o de um perfil que não pode cancelar naquela situação, 403 (`urn:pedimova:problem:cancellation-not-allowed`). As regras estão nos registros [0022](docs/adr/0022-servico-de-pedidos.md), [0023](docs/adr/0023-reserva-do-estoque-por-eventos.md), [0026](docs/adr/0026-pagamento-e-estorno-por-eventos.md) e [0027](docs/adr/0027-entrega-do-pedido-e-baixa-do-estoque.md).

E as de pagamentos:

- `GET /payments`: os pagamentos, em páginas de 20, com os parâmetros `status` (repetido, para várias situações), `method` (`PIX` ou `CARD`), `createdFrom`, `createdBefore`, `sortColumn` (`CREATED_AT`, `AMOUNT` ou `EXPIRES_AT`), `direction` e `page`. Um PIX traz em `expiresAt` até quando pode ser pago;
- `GET /payments/{id}`: um pagamento, com a cobrança, as tentativas, as confirmações do provedor e o estorno;
- `GET /payments/orders/{orderNumber}`: o pagamento de um pedido, ou 404 enquanto ele não tem um;
- `POST /payments/{id}/simulated-payment`: paga um PIX no provedor simulado, no lugar do cliente. Responde 202, porque a confirmação vem depois, 409 (`urn:pedimova:problem:not-waiting-for-payment`) quando não há o que pagar e 503 (`urn:pedimova:problem:provider-unavailable`) quando o provedor não responde;
- `POST /payments/{id}/simulated-refusal` e `/simulated-confirmation`: recusam um PIX e repetem uma confirmação, só nos pagamentos da própria sessão de laboratório. Nos outros, a resposta é 403 (`urn:pedimova:problem:another-lab-session`).

Só `POST /card-tokens` é do provedor simulado: troca `number`, `expiry` (`MM/AA`) e `holder` por um token de uso único. Aceita apenas os cartões de teste e responde 422 (`urn:pedimova:problem:card-not-accepted`) aos demais. As regras estão no registro [0025](docs/adr/0025-servico-de-pagamentos-e-provedor-simulado.md).

E a de notificações:

- `GET /notifications/orders/{orderNumber}`: os e-mails ao cliente de um pedido, do primeiro ao último, cada um com o tipo (`kind`), a situação (`SENT`, `RETRYING` ou `FAILED`), quantas tentativas houve (`attempts`) e a hora da próxima (`nextTryAt`), sem o endereço. Um pedido sem e-mails responde uma lista vazia. As regras estão nos registros [0028](docs/adr/0028-servico-de-notificacoes-e-emails-de-teste.md) e [0029](docs/adr/0029-novas-tentativas-espacadas-de-email.md).

E a de operações, só para o Administrador:

- `GET /ops/events`: os eventos, do mais novo ao mais antigo, em páginas de 20. `orderNumber`, `type` e `status` filtram;
- `GET /ops/events/{id}`: um evento, com o conteúdo sem os dados do cliente e a situação em cada serviço;
- `GET /ops/dead-letters`: as mensagens com falha, até 50 de cada fila, sem o conteúdo, e quantas são ao todo;
- `GET /ops/dead-letters/count`: só a quantidade, para o Painel;
- `POST /ops/dead-letters/{queue}/{key}/redelivery`: devolve uma mensagem ao serviço que falhou;
- `DELETE /ops/dead-letters/{queue}/{key}`: descarta uma mensagem;
- `GET /ops/monitoring`: como estão agora os serviços, os circuitos e as filas;
- `GET /ops/lab`: a sessão de laboratório de quem pergunta e quantas vagas estão em uso;
- `POST /ops/lab/sessions`: inicia uma sessão. Responde 201 com a chave dela, que só aparece aqui, ou 409 (`urn:pedimova:problem:lab-full`) com todas as vagas ocupadas;
- `DELETE /ops/lab/session`: encerra a sessão;
- `PUT` e `DELETE /ops/lab/session/faults/{fault}`: ligam e desligam uma falha (`PROVIDER_SLOW`, `PROVIDER_DOWN`, `CARDS_REFUSED` ou `MAIL_FAILING`). `DELETE /ops/lab/session/faults` desliga todas;
- `GET /ops/lab/session/circuit`: o circuit breaker da sessão.

Reprocessar e descartar respondem 204, 404 quando a mensagem não está mais lá, 403 quando ela é de uma sessão de laboratório aberta em outro navegador e 503 sem o RabbitMQ. As regras estão nos registros [0032](docs/adr/0032-trilha-de-eventos.md), [0033](docs/adr/0033-mensagens-com-falha-pela-tela.md) e [0034](docs/adr/0034-monitoramento-da-plataforma.md).

Uma chamada feita numa sessão de laboratório leva a chave no cabeçalho `X-Lab-Session`. O gateway a troca pelo código da sessão, e os pedidos e pagamentos criados assim trazem esse código em `labSession`. Nas listas, `lab` (`true` ou `false`) e `labSession` filtram por ele. Sem uma sessão aberta, as rotas dela respondem 409 (`urn:pedimova:problem:lab-session-not-open`). As regras estão no registro [0035](docs/adr/0035-laboratorio-de-falhas-isolado-por-sessao.md).

Toda rota de produtos, de clientes, de estoque, de pedidos, de pagamentos, de notificações e de operações exige um token de acesso do Keycloak no cabeçalho `Authorization: Bearer`, e cada perfil só chama o que a matriz de permissões permite (veja [Acesso e segurança](#acesso-e-segurança)).

Com o serviço de cadastros rodando direto no computador, a descrição completa da API fica em `http://localhost:8081/v3/api-docs`, e a página interativa, em `http://localhost:8081/swagger-ui.html`; as do estoque ficam na porta 8082, as dos pedidos, na 8083, as dos pagamentos, na 8084, as das notificações, na 8086, e as das operações, na 8087. As mesmas descrições, com os tipos de conteúdo, as respostas de erro e os cabeçalhos de cada rota, ficam em [`contracts`](contracts/README.md), e um teste de cada serviço as mantém iguais ao código.

### Acesso e segurança

O acesso segue os registros [0014](docs/adr/0014-acesso-com-keycloak.md) e [0019](docs/adr/0019-token-conferido-no-gateway.md):

- **Entrada.** O Keycloak confere usuário e senha e guarda as senhas com hash. A entrada usa o fluxo de código de autorização com PKCE S256, e cada entrada pela página de acesso pede a senha. Não há outro caminho: o realm recusa usuário e senha enviados direto. Usuário inexistente, senha errada e conta bloqueada recebem a mesma mensagem. Depois de 5 senhas erradas, a conta fica bloqueada por 1 minuto, com espera crescente até 15 minutos.
- **Sessão.** O token de acesso vale 2 minutos e é renovado em segundo plano enquanto a pessoa usa a plataforma. Depois de 30 minutos sem interação, em qualquer aba, a sessão termina nas telas e no Keycloak, com um aviso 2 minutos antes. Sair encerra a sessão no Keycloak e nas outras abas do navegador. Os prazos e os limites estão em [Sessão e tokens](#sessão-e-tokens).
- **Perfis.** O perfil vem dos papéis da conta no Keycloak, nunca da escolha na página de acesso nem do navegador. Cada conta tem exatamente um perfil: uma conta com mais de um não entra nas telas, e a API não lhe concede nada.
- **API.** O gateway confere a assinatura, o emissor, a audiência e a validade de cada token, e o serviço confere tudo de novo e aplica a matriz de permissões. Sem token, ou com um token inválido, a resposta é 401, e a chamada nem chega ao serviço; um perfil sem permissão recebe 403 do serviço; quando as chaves do Keycloak não podem ser lidas para conferir o token, 503. As respostas seguem a RFC 9457, e nem elas nem o log repetem o token.
- **Entre serviços.** O estoque e os pedidos chamam o serviço de cadastros com identidades próprias no Keycloak: a do estoque só serve para registrar o uso de um produto, e a dos pedidos, para confirmar o cliente e os produtos de um pedido. O gateway não abre essas rotas, e nenhum perfil, nem o Administrador, pode chamá-las.
- **Navegador.** Nenhuma senha passa pelo React. Os tokens ficam só na memória da página, e o frontend não cria cookies. Do acesso, o `localStorage` guarda apenas o momento da última interação (`pedimova.ultimaInteracao`), que as abas compartilham, sem token nem dado da pessoa.
- **Origens.** Nem o gateway nem o serviço liberam CORS por padrão, porque as telas os chamam pela mesma origem. O Keycloak só aceita os endereços de retorno exatos do frontend.
- **Sem o Keycloak.** Ninguém entra, e não existe acesso alternativo. Uma aba já aberta continua só por alguns minutos.

| Perfil        | Produtos                                            | Clientes                                            | Estoque                      | Pedidos                                                                 | Pagamentos                      |
| ------------- | --------------------------------------------------- | --------------------------------------------------- | ---------------------------- | ----------------------------------------------------------------------- | ------------------------------- |
| Administrador | Ver, cadastrar, editar, ativar, desativar e excluir | Ver, cadastrar, editar, ativar, desativar e excluir | Ver e ajustar                | Ver, criar, separar, enviar, entregar e cancelar, também depois de pago | Ver e pagar um PIX no simulador |
| Atendente     | Ver                                                 | Ver, cadastrar e editar                             | Ver                          | Ver, criar e cancelar antes de pago                                     | Ver                             |
| Estoquista    | Ver                                                 | Sem acesso                                          | Ver e ajustar                | Ver, separar, enviar e entregar                                         | Sem acesso                      |
| Financeiro    | Ver                                                 | Ver                                                 | Só o disponível, em Produtos | Ver e cancelar depois de pago                                           | Ver                             |

Quem vê um pedido vê também as notificações dele. As telas e a API aplicam essa mesma matriz. O Painel é dos quatro perfis, e cada parte dele segue a coluna de onde vem: as cobranças, a de pagamentos, e os produtos abaixo do mínimo, a de estoque. A trilha dos eventos e as mensagens com falha são só do Administrador, também na API.

#### Sessão e tokens

O acesso tem duas sessões, e encerrar uma nem sempre encerra a outra:

- a **sessão das telas** é de cada aba: são os tokens guardados na memória da página;
- a **sessão do Keycloak** é do navegador: fica num cookie do próprio Keycloak. Com ela aberta, recarregar a página ou abrir outra aba restaura a sessão das telas sem pedir a senha, exceto depois de 30 minutos sem interação.

| O que acontece                                    | Sessão das telas                                               | Sessão do Keycloak           |
| ------------------------------------------------- | -------------------------------------------------------------- | ---------------------------- |
| Sair                                              | Termina em todas as abas do navegador                          | Termina                      |
| Sair com o Keycloak fora do ar                    | Termina em todas as abas do navegador                          | Continua até os seus limites |
| 30 minutos sem interação, em qualquer aba         | Termina em todas as abas, com aviso 2 minutos antes            | Termina                      |
| O mesmo, com o Keycloak fora do ar                | Termina em todas as abas e não é restaurada depois             | Continua até os seus limites |
| A renovação do token falha, ou a API responde 401 | Termina só nessa aba, com "Sua sessão expirou. Entre de novo." | Não é encerrada pelas telas  |
| Fechar a aba                                      | Termina com a aba                                              | Continua até os seus limites |

Os prazos atuais:

| Prazo                                 | Valor       | Efeito                                                                 |
| ------------------------------------- | ----------- | ---------------------------------------------------------------------- |
| Validade do token de acesso           | 2 minutos   | Cada aba renova o seu 30 segundos antes do vencimento, se houve interação nos últimos 30 minutos |
| Tolerância de relógio da API          | 15 segundos | Um token é aceito até 2 minutos e 15 segundos depois de emitido        |
| Chaves do Keycloak guardadas pela API | 5 minutos   | Sem o Keycloak, a API responde 503 quando elas vencem                  |
| Interação da pessoa                   | 30 minutos  | Aviso aos 28 minutos; aos 30, a sessão termina nas telas e no Keycloak |
| Sessão do Keycloak sem uso            | 30 minutos  | Segunda barreira: conta da última renovação de token                   |
| Sessão do Keycloak no total           | 10 horas    | Encerra a sessão mesmo com uso; a renovação seguinte pede nova entrada |

**Token depois da saída.** A API confere o token sem consultar o Keycloak a cada chamada. As telas descartam o token ao sair, mas uma cópia dele continua aceita até o fim da validade efetiva, que são os 2 minutos mais a tolerância, contados da emissão.

**Keycloak fora do ar.** Uma aba aberta continua com o token que tem, até a próxima renovação. Como ela falha, a aba encerra a própria sessão, cerca de 30 segundos antes de o token vencer. A API pode parar antes disso: quando as chaves guardadas vencem, ela responde 503, e as telas dizem que não conseguiram carregar, sem encerrar a sessão. Uma chamada sem token continua recebendo 401. Quando o Keycloak volta, a entrada e a API voltam a funcionar sem reiniciar o gateway nem o serviço.

**Inatividade.** As telas contam a interação da pessoa (ponteiro, toque, teclado, roda do mouse e a volta à aba) em conjunto, em todas as abas do navegador; renovações e chamadas à API não contam. Aos 28 minutos sem interação, todas as abas mostram "Sua sessão vai terminar", com o tempo que falta e as ações **Continuar conectado** e **Sair agora**; enquanto o aviso aparece, só continuar conta. Aos 30 minutos, as telas param de renovar o token, uma das abas encerra a sessão no Keycloak e todas vão à página de acesso com "Sua sessão terminou depois de 30 minutos sem uso. Entre de novo para continuar.". Um computador que acorda depois do limite encerra a sessão logo ao acordar, sem renovar: a interação que vem depois do limite não traz a sessão de volta, e recarregar ou abrir outra aba também não. Enquanto o fim está a caminho, nenhuma chamada das telas leva o token, mesmo um ainda válido, e nenhuma tela abre com uma renovação que termine depois do limite. Uma resposta do Keycloak que chega depois do fim é descartada: a aba não volta com a conta anterior quando alguém entra em outra. Esse bloqueio é das telas: um token copiado antes do fim continua aceito pela API até o fim da validade, como na saída. Se o Keycloak não responder nessa hora, a sessão dele dura até cerca de 32 minutos depois da última renovação, sem que este navegador a restaure. As regras e os limites estão no registro [0015](docs/adr/0015-fim-da-sessao-por-inatividade.md).

#### Contas de demonstração e ambientes

As quatro contas do realm (`admin`, `atendente`, `estoquista` e `financeiro`) usam pessoas e dados fictícios, e as senhas estão no próprio arquivo do realm, para quem roda o projeto na própria máquina. Por isso:

- essas senhas valem só para o ambiente local. Uma conta compartilhada, com senha conhecida, não protege nada: quem tem a senha vê e altera o mesmo que qualquer outra pessoa com ela;
- o console de administração do Keycloak não tem conta no repositório. Quem precisa dele cria `keycloak/.env.admin`, ignorado pelo Git (veja [`keycloak/README.md`](keycloak/README.md)).

Fora do computador de quem desenvolve, são dois ambientes diferentes:

- **Demonstração pública.** Todos entram com as mesmas quatro contas, e a página de acesso mostra o usuário e a senha de cada perfil. Os dados são inventados, um visitante vê o que o outro fez, e tudo volta ao início todo dia às 3h. As telas pedem que ninguém digite dados reais, e o cadastro de clientes oferece um botão que inventa um. As decisões e os riscos aceitos estão no registro [0039](docs/adr/0039-demonstracao-publica.md).
- **Ambiente real.** As contas são pessoais, criadas por quem administra o ambiente, fora do repositório, com senha forte e, de preferência, um segundo fator. O realm sai do arquivo de demonstração, as senhas e os segredos ficam num cofre, e tudo passa por HTTPS: o perfil `production` do serviço recusa emissor e origens sem HTTPS e envia o HSTS, e o Keycloak sobe em modo de produção, com banco próprio e nome de host fixo.

O código do serviço é organizado em camadas: `api` (entrada HTTP), `domain` (regras e acesso ao banco) e `core` (configuração e apoio técnico), mais `infrastructure` (os adaptadores do RabbitMQ e das chamadas a outros serviços). Um teste de arquitetura confere as regras entre elas a cada build.

O código Java segue o Spring Java Format: `./mvnw spring-javaformat:apply` formata os arquivos, e o build recusa código fora do formato.

### Sobre o nome

**Pedimova** é o nome comercial escolhido para a plataforma.

O projeto utilizou inicialmente o nome técnico provisório **OrderFlow**, que ainda aparece em documentos de planejamento e no histórico de desenvolvimento.

---

## Autor

Paulo Roberto Lavarini de Oliveira

GitHub: [github.com/paulor007](https://github.com/paulor007)
