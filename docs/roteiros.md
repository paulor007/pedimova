# Roteiros de verificação

O que fazer, passo a passo, para ver cada entrega funcionando. Cada roteiro parte da plataforma no ar, como diz [Como executar](como-executar.md).

## Roteiro de verificação da E1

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

## Roteiro de verificação da E2

Com a plataforma de pé. No PowerShell do Windows, use `curl.exe` no lugar de `curl`.

**Cada perfil vê só o seu**

1. Abra `http://localhost:5173/app/clientes` sem ter entrado: a página de acesso pede um perfil e, depois de entrar, volta a esse endereço.
2. Escolha **Estoquista**: a página de entrada do Keycloak mostra o perfil, com a cor dele. Digite uma senha errada: "Usuário ou senha incorretos.". Entre com a conta do estoquista.
3. Olhe o menu: Clientes não aparece. Abra `http://localhost:5173/app/clientes`: a página diz que o perfil não tem acesso a essa área. Em **Produtos**, não há **Novo produto**.
4. Saia, escolha **Administrador** e entre com a conta do estoquista: a página de acesso diz que a conta não tem esse perfil, e nada abre.
5. Entre com cada um dos outros três perfis: o **Atendente** cadastra e edita clientes e só consulta produtos; o **Financeiro** só consulta os dois; o **Administrador** faz tudo. A matriz está em [Acesso e segurança](acesso-e-seguranca.md).

**A sessão**

6. Como **Administrador**, recarregue a página: a sessão continua. Abra as ferramentas do navegador: o `localStorage` não tem token; do acesso, tem só a chave `pedimova.ultimaInteracao`, com o momento da última interação.
7. Abra a plataforma em outra aba: ela entra sem pedir a senha. Saia em uma delas: as duas deixam a área interna, e `/app` pede a senha de novo.
8. Entre e deixe a página parada: aos 28 minutos aparece "Sua sessão vai terminar", e aos 30 a sessão termina em todas as abas.

**A API e a senha**

9. Chame a API sem token, com `curl -i http://localhost:8080/api/customers`: 401, em `application/problem+json`. A chamada para no gateway.
10. Chame com um token inventado, com `curl -i -H "Authorization: Bearer abc" http://localhost:8080/api/customers`: 401, com `error="invalid_token"`.
11. Tente entrar sem a página, direto no Keycloak, com `curl -i -d grant_type=password -d client_id=admin-cli -d username=estoquista -d password=qualquer http://localhost:8180/realms/pedimova/protocol/openid-connect/token`: 401, com `invalid_client`. Com a senha certa, a resposta é a mesma.
12. Pare o Keycloak, com `docker compose stop keycloak`, e tente entrar: a página diz que o serviço de acesso não respondeu. Uma aba em que você já tinha entrado volta à página de acesso em até 2 minutos, com "Sua sessão expirou. Entre de novo.". Suba-o de novo com `docker compose up -d --wait keycloak`.

## Roteiro de verificação da E3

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

## Roteiro de verificação da E4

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

## Roteiro de verificação da E5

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

## Roteiro de verificação da E6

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

## Roteiro de verificação da E7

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

11. Saia e volte à página inicial. Ela descreve o que a plataforma já faz, e os exemplos ilustrativos dizem que o são. No rodapé, **Código e arquitetura no GitHub** abre o repositório.

## Roteiro de verificação da E8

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

## Roteiro de verificação da E9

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

## Roteiro de verificação da E10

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
