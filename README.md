<p align="center">
  <img src="frontend/public/favicon.svg" alt="" width="72" />
</p>

<h1 align="center">Pedimova</h1>

<p align="center">Gestão de pedidos, estoque e pagamentos em uma só plataforma.</p>

<p align="center">
  <img src="docs/imagens/painel.png" alt="O Painel da Pedimova: pedidos criados, faturamento, ticket médio, pedidos por situação e o que precisa de atenção" width="840" />
</p>

A Pedimova acompanha cada pedido de uma distribuidora, da criação à entrega. Um pedido criado separa os itens no estoque, um pagamento aprovado libera a separação, e o cliente recebe um e-mail em cada etapa.

É um projeto de portfólio que desenvolvo de ponta a ponta: requisitos, experiência de uso, arquitetura, código, testes e publicação. O provedor de pagamentos é simulado, e os e-mails ficam numa caixa de teste: nada é cobrado nem enviado de verdade.

**Situação:** o sistema da versão 1 está completo e testado, na versão candidata 1.0.0-rc.4. Falta o endereço público.

## O que faz

| Área          | O que faz                                                                                        |
| ------------- | ------------------------------------------------------------------------------------------------ |
| Pedidos       | Criação, situação e histórico; separação, envio, entrega e cancelamento com motivo                |
| Estoque       | Saldo físico, reservado e disponível; reserva e baixa automáticas; ajustes e estoque mínimo       |
| Pagamentos    | PIX com prazo, cartão, confirmação, expiração e estorno                                           |
| Notificações  | E-mails ao cliente em cada etapa, com novas tentativas                                            |
| Cadastros     | Clientes e produtos                                                                               |
| Painel        | Indicadores do período e o que precisa de atenção                                                 |
| Eventos       | O que cada serviço avisou aos outros, e o que fazer com uma mensagem que falhou                   |
| Monitoramento | A saúde de cada serviço, circuit breaker e fila, ao vivo                                          |
| Laboratório   | Falhas provocadas de propósito, só na sessão de quem as liga, para ver a plataforma se recuperar  |

São quatro perfis, cada um com as suas permissões: Administrador, Atendente, Estoquista e Financeiro.

## Como é por dentro

```mermaid
flowchart LR
  telas["Telas<br/>React"] --> gateway["Gateway"]
  telas -. entrada .-> keycloak["Keycloak"]
  gateway --> cadastros["Cadastros"]
  gateway --> estoque["Estoque"]
  gateway --> pedidos["Pedidos"]
  gateway --> pagamentos["Pagamentos"]
  gateway --> notificacoes["Notificações"]
  gateway --> operacoes["Operações"]
  cadastros <--> rabbit(["RabbitMQ"])
  estoque <--> rabbit
  pedidos <--> rabbit
  pagamentos <--> rabbit
  notificacoes <--> rabbit
  operacoes <--> rabbit
  pagamentos <--> provedor["Provedor simulado"]
```

Cada serviço tem o seu banco PostgreSQL, e eles conversam por eventos.

- **Consistência entre serviços:** saga coreografada, com reserva, pagamento, estorno e devolução; outbox transacional; consumidores idempotentes.
- **Resiliência:** circuit breaker, tempo limite, novas tentativas espaçadas e fila de mensagens com falha, tratada pela própria tela.
- **Segurança:** OAuth 2.0 e OIDC com PKCE, token conferido no gateway e em cada serviço, permissões por perfil.
- **Observabilidade:** o rastro de um pedido por todos os serviços, métricas e uma trilha dos eventos.
- **Produção:** uma porta só, com HTTPS, segredos fora do código, limites de memória e publicação por versão, com volta automática.

**Tecnologias:** Java 25, Spring Boot 4, Spring Cloud Gateway, PostgreSQL 18, RabbitMQ, Keycloak, Resilience4j, OpenTelemetry, Jaeger, Prometheus, Grafana, React 19, TypeScript, Vite, Tailwind CSS, Docker Compose, Caddy e GitHub Actions.

Para uma empresa deste porte, um monólito modular bastaria. Os microsserviços são uma escolha deliberada, para estudar e mostrar os problemas de um sistema distribuído e as suas soluções.

## Como executar

Só o Docker e o Git são necessários:

```bash
git clone https://github.com/paulor007/pedimova.git
cd pedimova
docker compose up -d --build --wait
```

A primeira vez leva alguns minutos. Depois, abra `http://localhost:5173`, use **Acessar Plataforma** e entre com uma das contas de [`keycloak/README.md`](keycloak/README.md). O resto está em [Como executar](docs/como-executar.md).

## Documentação

| Página                                                 | O que tem                                                                       |
| ------------------------------------------------------ | ------------------------------------------------------------------------------- |
| [Arquitetura](docs/arquitetura.md)                     | Os serviços, como conversam e as tecnologias                                    |
| [Decisões](docs/adr/README.md)                         | Cada decisão de arquitetura, com o contexto e as alternativas                   |
| [Como executar](docs/como-executar.md)                 | As partes, os endereços, as portas e o ambiente de quem desenvolve              |
| [Roteiros de verificação](docs/roteiros.md)            | O que fazer, passo a passo, para ver cada entrega funcionando                   |
| [Acesso e segurança](docs/acesso-e-seguranca.md)       | A entrada, as sessões, os tokens e a matriz de permissões                       |
| [Gateway e serviços](docs/servicos.md)                 | O backend, serviço por serviço                                                  |
| [Frontend](docs/frontend.md)                           | As decisões e a estrutura das telas                                             |
| [Scripts e testes](docs/testes.md)                     | O que cada teste prova, e como rodar                                            |
| [Produção](production/README.md)                       | O ambiente publicado e como montar um servidor                                  |
| [Operação](production/OPERACAO.md)                     | Publicar uma versão, voltar atrás, ler os logs                                  |
| [Etapas do desenvolvimento](docs/historico.md)         | O que cada entrega trouxe, e em que ordem                                       |

O nome técnico provisório do projeto foi **OrderFlow**, que ainda aparece em documentos de planejamento e no histórico.

## Autor

Paulo Roberto Lavarini de Oliveira

GitHub: [github.com/paulor007](https://github.com/paulor007)
