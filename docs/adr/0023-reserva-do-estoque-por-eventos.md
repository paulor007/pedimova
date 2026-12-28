# 0023. Reserva do estoque por eventos, sem coordenador

- Situação: Aceita
- Data: 2026-12-28
- Complementa o registro [0021](0021-eventos-entre-os-servicos.md) com os eventos dos pedidos e do estoque, e o [0022](0022-servico-de-pedidos.md) com o que acontece depois da gravação.
- Complementado pelo registro [0026](0026-pagamento-e-estorno-por-eventos.md), que traz o pagamento, o cancelamento de um pedido pago e o fim da espera em Aguardando pagamento, e pelo [0027](0027-entrega-do-pedido-e-baixa-do-estoque.md), que baixa as unidades de um pedido enviado.

## Contexto

Um pedido só segue se o estoque separar todos os itens dele (RN07). O pedido fica num banco e o estoque em outro: nenhuma transação alcança os dois. Entre um e outro, qualquer coisa pode acontecer: o estoque pode estar parado, um evento pode chegar duas vezes ou fora de hora, e uma pessoa pode cancelar o pedido enquanto a resposta está a caminho.

## Decisão

1. **Uma saga coreografada.** Cada serviço faz a sua parte numa transação própria e avisa. Ninguém coordena, e quem desfaz é o dono do que foi feito.

   | Evento            | Quem avisa | Quando                               | O que o outro faz                                   |
   | ----------------- | ---------- | ------------------------------------ | --------------------------------------------------- |
   | `order.created`   | Pedidos    | O pedido foi gravado                 | O estoque separa todos os itens, ou nenhum          |
   | `stock.reserved`  | Estoque    | Todos os itens foram separados       | O pedido passa a **Aguardando pagamento**           |
   | `stock.rejected`  | Estoque    | Faltou unidade de algum item         | O pedido é **Cancelado** por **Estoque insuficiente** |
   | `order.cancelled` | Pedidos    | O pedido foi cancelado, por quem for | O estoque devolve o que separou para ele            |

2. **Os eventos saem pela tabela de saída,** como os dos produtos. Quem os grava é o banco, na mesma transação: não há pedido sem aviso, nem aviso de pedido desfeito. Um evento leva o número do pedido, os produtos e as quantidades, e nada do cliente.
3. **A reserva é uma linha por pedido,** com os itens dela. A situação dela responde o que fazer com cada evento, em qualquer ordem:

   | Situação          | O que significa                                      | Se chega a criação | Se chega o cancelamento       |
   | ----------------- | ---------------------------------------------------- | ------------------ | ----------------------------- |
   | (nenhuma)         | O estoque ainda não sabe do pedido                   | Separa ou recusa   | Grava `CANCELLED_FIRST`       |
   | `ACTIVE`          | As unidades estão separadas                          | Nada               | Devolve e passa a `RELEASED`  |
   | `RELEASED`        | As unidades já voltaram                              | Nada               | Nada                          |
   | `REJECTED`        | Não havia unidades                                   | Nada               | Nada                          |
   | `CANCELLED_FIRST` | O cancelamento chegou antes: nunca será separado     | Nada               | Nada                          |

4. **O banco cobra a conta.** Na confirmação de cada transação, um gatilho confere que as unidades reservadas de um produto são a soma das reservas ativas dele. Outro impede que uma reserva encerrada volte a valer. Uma reserva é devolvida uma vez só (RN25).
5. **As linhas são travadas sempre na mesma ordem:** primeiro as dos produtos, pelo identificador, e depois a da reserva. Dois pedidos com os mesmos itens esperam um pelo outro, e nunca os dois ao mesmo tempo.
6. **O pedido decide pela situação em que está.** Uma resposta do estoque só vale para um pedido **Pendente**; em qualquer outra situação ela é registrada e não muda nada (RN24). O cancelamento de uma pessoa leva a versão que ela leu: se o pedido andou, a resposta é 412 e nada muda (RN23).
7. **Cancelar, por ora, só antes do pagamento.** `POST /orders/{número}/cancellation` aceita um pedido Pendente ou Aguardando pagamento, com motivo, do Administrador ou do Atendente. O cancelamento de um pedido pago depende do estorno e chega com a E5, junto com o evento que pede a cobrança.

## Consequências

- Entre criar o pedido e saber do estoque passa um instante, e a tela mostra **Pendente**. Com o estoque ou o RabbitMQ parado, o pedido é aceito e espera.
- Um pedido cancelado por uma pessoa mostra a situação nova na hora; as unidades voltam ao estoque um instante depois.
- Até a E5, um pedido fica em **Aguardando pagamento** até alguém o cancelar, e as unidades ficam separadas para ele.
- Quem quer saber o caminho de um pedido olha o histórico dele, as movimentações do estoque ou o rastreamento (registro [0024](0024-rastreamento-com-opentelemetry-e-jaeger.md)). Não há um lugar no código com o fluxo inteiro.

## Alternativas consideradas

- **Um coordenador da saga, no serviço de pedidos ou à parte.** Descartado: com três participantes e quatro eventos, ele repetiria o que as situações do pedido já dizem, e o estoque passaria a depender dele.
- **Chamar o estoque por HTTP ao criar o pedido.** Descartado: com o estoque parado, não haveria pedidos. Uma resposta perdida deixaria a dúvida sobre as unidades terem sido separadas.
- **Separar o que houver e deixar o resto pendente.** Descartado pela regra: tudo ou nada (RN07).
- **Guardar só os eventos já aplicados, sem a situação da reserva.** Descartado: isso resolve o evento repetido, mas não o cancelamento que chega primeiro.
