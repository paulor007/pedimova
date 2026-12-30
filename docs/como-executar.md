# Como executar

Para ver a plataforma inteira funcionando, só o Docker é necessário (o Docker Desktop, no Windows e no macOS) e, para baixar o código, o Git:

```bash
git clone https://github.com/paulor007/pedimova.git
cd pedimova
docker compose up -d --build --wait
```

O comando constrói o que é da Pedimova, sobe cada parte na ordem e termina quando todas estão prontas. A primeira vez baixa as imagens e as dependências e leva alguns minutos.

Abra `http://localhost:5173`, com `localhost`: é o único endereço que o Keycloak aceita como retorno da entrada. Use **Acessar Plataforma**, escolha um dos perfis e entre com a conta desse perfil, listada em [`keycloak/README.md`](../keycloak/README.md).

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

## Para desenvolver

Pré-requisitos: Node.js 24 LTS, para as telas, e Java 25, para os serviços.

Para mexer nas telas, suba o resto no Docker e as telas pelo Vite, que atualiza a página a cada arquivo salvo. As duas formas usam o mesmo endereço, por isso as telas do Docker precisam estar paradas:

```bash
docker compose stop frontend
docker compose up -d --build --wait gateway keycloak
cd frontend
npm ci
npm run dev
```

A aplicação fica em `http://localhost:5173`. O Vite repassa `/api` para `http://127.0.0.1:8080`; outro gateway pode ser indicado em `PEDIMOVA_API_TARGET` ao iniciar o Vite. Uma build que fale com a API em outro endereço usa `VITE_API_URL` (veja `.env.example`); se for outra origem, o gateway precisa antes passar a aceitá-la, porque hoje não aceita nenhuma. Para mexer nos serviços, veja [Gateway e serviços](servicos.md).

Sem a API, as telas de produtos, de clientes, de estoque, de pedidos e de pagamentos mostram que não conseguiram carregar e oferecem tentar de novo. Sem o Keycloak, a página de acesso avisa que o serviço de acesso não respondeu, e não há outra forma de entrar.

Para os testes de componentes, instale também o navegador que eles usam: `npx playwright install chromium`.

O catálogo de componentes, disponível apenas em desenvolvimento, fica em `http://localhost:5173/design-system`.
