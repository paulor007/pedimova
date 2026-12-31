# Gateway e serviços

O gateway (`backend/gateway`) recebe as chamadas em `/api` e as passa ao serviço de cadastros (`backend/masterdata-service`), ao de estoque (`backend/inventory-service`), ao de pedidos (`backend/order-service`), ao de pagamentos (`backend/payment-service`), ao de notificações (`backend/notification-service`) ou ao de operações (`backend/ops-service`). A troca de um cartão por um token vai direto ao provedor simulado (`backend/payment-provider`), que faz o papel de uma empresa de fora. Só passam chamadas com um token válido, que segue até o serviço como veio, e só pelas rotas listadas nele: uma rota nova da API precisa entrar em `ApiRoutes`, e um serviço novo, também na lista de audiências do `application.properties`. Quando o serviço não responde, o gateway diz o que houve: 503 sem conexão, 504 depois de 10 segundos. As decisões estão nos registros [0018](adr/0018-gateway-e-a-plataforma-com-um-comando.md) e [0019](adr/0019-token-conferido-no-gateway.md).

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

- `GET /stock/balances`: os saldos, em páginas de 20, com os parâmetros `search` (parte do nome ou do SKU), `belowMinimum` (só os produtos ativos que pedem reposição), `productId` (repetido, até 20, para pedir produtos certos), `sortColumn` (`SKU` ou `AVAILABLE`), `direction` e `page`. Cada saldo traz `physical`, `reserved`, `available`, `minimum` e `alert`;
- `GET /stock/balances/{productId}`: o saldo de um produto, ou 404 quando o estoque não o conhece;
- `GET /stock/movements`: as movimentações, da mais nova para a mais antiga, com os parâmetros `productId`, `direction` e `page`;
- `POST /stock/adjustments`: um ajuste, com `productId`, `type` (`ENTRY`, `LOSS` ou `COUNT_CORRECTION`), `direction` (`IN` ou `OUT`), `quantity`, de 1 a 1.000.000, e `reason`, com até 200 caracteres. O cabeçalho `Idempotency-Key` leva um UUID criado para esse ajuste. Responde 201 com a movimentação, também quando o mesmo pedido se repete.

Um ajuste recusado não grava nada: 409 (`urn:pedimova:problem:insufficient-stock`) quando deixaria o disponível abaixo de zero, 503 (`urn:pedimova:problem:use-not-registered`) quando o uso do produto não pôde ser registrado no serviço de cadastros, e 422 (`urn:pedimova:problem:idempotency-key-reused`) quando a chave já foi de outro ajuste. As regras estão no registro [0020](adr/0020-servico-de-estoque.md), e os eventos que levam os produtos ao estoque, no [0021](adr/0021-eventos-entre-os-servicos.md).

E as de pedidos:

- `GET /orders`: os pedidos, em páginas de 20, com os parâmetros `search` (parte do número, com ou sem `#`), `status` (repetido, para várias situações), `customerId`, `createdFrom`, `createdBefore`, `sortColumn` (`CREATED_AT` ou `TOTAL`), `direction` e `page`;
- `GET /orders/indicators`: os números dos pedidos (`createdOrders`, `paidOrders`, `paidCents`, `averageTicketCents` e `byStatus`, com as sete situações), com os parâmetros `customerId`, `createdFrom` e `createdBefore`. As regras estão no registro [0030](adr/0030-indicadores-do-painel.md);
- `GET /orders/customers`: quantos pedidos tem cada cliente de `customerId` (repetido, até 20);
- `GET /orders/{number}`: um pedido, com itens e histórico. A resposta traz o `ETag` da versão; com `If-None-Match`, responde 304 enquanto nada mudou;
- `POST /orders`: um pedido novo, com `customerId`, `items` (de 1 a 50 produtos diferentes, cada um com `productId` e `quantity`), `paymentMethod` (`PIX` ou `CARD`) e, só no cartão, `cardToken`, o token que `POST /card-tokens` devolveu. O cabeçalho `Idempotency-Key` leva um UUID criado para esse pedido. Responde 201 com o pedido **Pendente**, também quando a mesma criação se repete;
- `POST /orders/{number}/cancellation`: o cancelamento de um pedido que ainda não foi enviado, com `reason`, de até 200 caracteres. O valor de um pedido pago é devolvido, e o estorno aparece no pedido em `refund`. O cabeçalho `If-Match` leva o `ETag` da leitura: 428 sem ele, e 412 se o pedido andou desde então;
- `POST /orders/{number}/picking`, `/shipment` e `/delivery`: os três passos de um pedido pago até o cliente, um de cada vez, também com o `If-Match`. O envio aceita `trackingCode`, o código de rastreio, com até 40 letras, números e hífens.

Um pedido recusado não grava nada: 422 (`urn:pedimova:problem:customer-unavailable` ou `urn:pedimova:problem:products-unavailable`, com os produtos em `productIds`) quando o cadastro não existe ou está inativo, 422 (`urn:pedimova:problem:idempotency-key-reused`) quando a chave já foi de outro pedido, e 503 (`urn:pedimova:problem:masterdata-unavailable`) quando o serviço de cadastros não responde. Um cancelamento, ou um passo da entrega, fora de hora responde 409 (`urn:pedimova:problem:transition-not-allowed`), e o de um perfil que não pode cancelar naquela situação, 403 (`urn:pedimova:problem:cancellation-not-allowed`). As regras estão nos registros [0022](adr/0022-servico-de-pedidos.md), [0023](adr/0023-reserva-do-estoque-por-eventos.md), [0026](adr/0026-pagamento-e-estorno-por-eventos.md) e [0027](adr/0027-entrega-do-pedido-e-baixa-do-estoque.md).

E as de pagamentos:

- `GET /payments`: os pagamentos, em páginas de 20, com os parâmetros `status` (repetido, para várias situações), `method` (`PIX` ou `CARD`), `createdFrom`, `createdBefore`, `sortColumn` (`CREATED_AT`, `AMOUNT` ou `EXPIRES_AT`), `direction` e `page`. Um PIX traz em `expiresAt` até quando pode ser pago;
- `GET /payments/{id}`: um pagamento, com a cobrança, as tentativas, as confirmações do provedor e o estorno;
- `GET /payments/orders/{orderNumber}`: o pagamento de um pedido, ou 404 enquanto ele não tem um;
- `POST /payments/{id}/simulated-payment`: paga um PIX no provedor simulado, no lugar do cliente. Responde 202, porque a confirmação vem depois, 409 (`urn:pedimova:problem:not-waiting-for-payment`) quando não há o que pagar e 503 (`urn:pedimova:problem:provider-unavailable`) quando o provedor não responde;
- `POST /payments/{id}/simulated-refusal` e `/simulated-confirmation`: recusam um PIX e repetem uma confirmação, só nos pagamentos da própria sessão de laboratório. Nos outros, a resposta é 403 (`urn:pedimova:problem:another-lab-session`).

Só `POST /card-tokens` é do provedor simulado: troca `number`, `expiry` (`MM/AA`) e `holder` por um token de uso único. Aceita apenas os cartões de teste e responde 422 (`urn:pedimova:problem:card-not-accepted`) aos demais. As regras estão no registro [0025](adr/0025-servico-de-pagamentos-e-provedor-simulado.md).

E a de notificações:

- `GET /notifications/orders/{orderNumber}`: os e-mails ao cliente de um pedido, do primeiro ao último, cada um com o tipo (`kind`), a situação (`SENT`, `RETRYING` ou `FAILED`), quantas tentativas houve (`attempts`) e a hora da próxima (`nextTryAt`), sem o endereço. Um pedido sem e-mails responde uma lista vazia. As regras estão nos registros [0028](adr/0028-servico-de-notificacoes-e-emails-de-teste.md) e [0029](adr/0029-novas-tentativas-espacadas-de-email.md).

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

Reprocessar e descartar respondem 204, 404 quando a mensagem não está mais lá, 403 quando ela é de uma sessão de laboratório aberta em outro navegador e 503 sem o RabbitMQ. As regras estão nos registros [0032](adr/0032-trilha-de-eventos.md), [0033](adr/0033-mensagens-com-falha-pela-tela.md) e [0034](adr/0034-monitoramento-da-plataforma.md).

Uma chamada feita numa sessão de laboratório leva a chave no cabeçalho `X-Lab-Session`. O gateway a troca pelo código da sessão, e os pedidos e pagamentos criados assim trazem esse código em `labSession`. Nas listas, `lab` (`true` ou `false`) e `labSession` filtram por ele. Sem uma sessão aberta, as rotas dela respondem 409 (`urn:pedimova:problem:lab-session-not-open`). As regras estão no registro [0035](adr/0035-laboratorio-de-falhas-isolado-por-sessao.md).

Toda rota de produtos, de clientes, de estoque, de pedidos, de pagamentos, de notificações e de operações exige um token de acesso do Keycloak no cabeçalho `Authorization: Bearer`, e cada perfil só chama o que a matriz de permissões permite (veja [Acesso e segurança](acesso-e-seguranca.md)).

Com o serviço de cadastros rodando direto no computador, a descrição completa da API fica em `http://localhost:8081/v3/api-docs`, e a página interativa, em `http://localhost:8081/swagger-ui.html`; as do estoque ficam na porta 8082, as dos pedidos, na 8083, as dos pagamentos, na 8084, as das notificações, na 8086, e as das operações, na 8087. As mesmas descrições, com os tipos de conteúdo, as respostas de erro e os cabeçalhos de cada rota, ficam em [`contracts`](../contracts/README.md), e um teste de cada serviço as mantém iguais ao código.
