# 0026. Pagamento e estorno por eventos

- Situação: Aceita
- Data: 2026-12-28
- Complementa o registro [0023](0023-reserva-do-estoque-por-eventos.md) com o que vem depois da reserva, e o [0025](0025-servico-de-pagamentos-e-provedor-simulado.md) com o lado dos pedidos.

## Contexto

O pedido fica num serviço e o dinheiro em outro. Os dois precisam concordar, e quatro momentos são perigosos:

- a resposta do provedor chega duas vezes, ou depois de o pedido ter terminado (RN22, RN24);
- uma pessoa cancela o pedido enquanto o cliente paga (RN21);
- o pedido pago é cancelado, e o valor precisa voltar uma vez só (RN15, RN25);
- o pagamento não vem, e as unidades não podem ficar presas (RN10, RN11, RN20).

## Decisão

1. **A saga continua coreografada,** com os eventos de pagamento:

   | Evento              | Quem avisa | Quando                                                        | O que o outro faz                                                   |
   | ------------------- | ---------- | ------------------------------------------------------------- | ------------------------------------------------------------------- |
   | `payment.requested` | Pedidos    | O estoque separou, e o pedido passou a Aguardando pagamento   | Os pagamentos gravam e pedem a cobrança                             |
   | `payment.approved`  | Pagamentos | O PIX foi pago ou o cartão foi aprovado                       | O pedido passa a **Pago**                                           |
   | `payment.declined`  | Pagamentos | Recusado, ou o provedor não respondeu em 10 minutos           | O pedido é **Cancelado**, com o motivo                              |
   | `payment.expired`   | Pagamentos | O prazo do PIX acabou, e a cobrança foi encerrada no provedor | O pedido é **Cancelado** por **Pagamento expirado**                 |
   | `order.cancelled`   | Pedidos    | O pedido foi cancelado, por quem for                          | O estoque devolve as unidades; os pagamentos encerram ou estornam   |
   | `refund.completed`  | Pagamentos | O provedor devolveu o valor                                   | O pedido guarda o estorno, sem mudar de situação                    |

2. **A situação do pedido é só do serviço de pedidos (RN23).** Uma resposta dos pagamentos vale para um pedido em **Aguardando pagamento**. Em qualquer outra situação ela é registrada e não muda nada: um pedido cancelado nunca volta.
3. **Quem tem o dinheiro o devolve.** O `order.cancelled` diz se o pedido estava pago. O serviço de pagamentos olha a cobrança dele: sem pagamento, encerra a cobrança no provedor; com pagamento, estorna. Se o pagamento chegar depois, estorna também, e o estorno sai marcado como tardio. Assim, o pedido não precisa adivinhar em que ponto a cobrança está.
4. **O estorno são três colunas do pedido:** quando, quanto e se foi tardio. O banco só o aceita num pedido cancelado, pelo valor inteiro e uma vez. Por ser parte do pedido, ele muda a versão, e a tela que o acompanha o recebe na leitura seguinte.
5. **Cancelar depende da situação:**

   | Situação                         | Administrador | Atendente | Financeiro | Estoquista |
   | -------------------------------- | ------------- | --------- | ---------- | ---------- |
   | Pendente ou Aguardando pagamento | Sim           | Sim       | Não        | Não        |
   | Pago ou Em separação             | Sim, com estorno | Não    | Sim, com estorno | Não  |
   | Enviado, Entregue ou Cancelado   | Não           | Não       | Não        | Não        |

   Um perfil que cancela em outra situação recebe 403, com `urn:pedimova:problem:cancellation-not-allowed`. O Estoquista nem chega a essa resposta: a rota o recusa antes.
6. **O token do cartão passa pelo pedido uma vez.** Ele fica no pedido só enquanto este está Pendente, vai no `payment.requested` e é apagado. O evento gravado na tabela de saída ainda o tem, mas ele já não serve: cada token paga uma cobrança. A criação repetida com a mesma chave é o mesmo pedido, com o mesmo cartão.
7. **O que já existia segue sem intervenção.** Ao subir a versão 0.5.0, os pedidos por PIX que estavam em **Aguardando pagamento** pedem a cobrança e ganham 15 minutos. Os de cartão não têm token, porque a versão anterior não pedia o cartão: ficam como estão até alguém os cancelar.
8. **A separação só recebe aviso na E6.** Um pedido pago não gera evento nesta versão. Um evento que nenhuma fila recebe voltaria ao remetente e prenderia os seguintes (registro [0021](0021-eventos-entre-os-servicos.md)).

## Consequências

- Entre o pagamento e o pedido Pago passa um instante, como na reserva. A tela mostra as duas situações, a do pedido e a do pagamento.
- Um pedido cancelado mostra **Cancelado** na hora e o estorno um pouco depois. Com o provedor fora, o estorno espera por ele, e a tela diz que o valor está sendo devolvido.
- As unidades de um pedido pago continuam reservadas: elas saem do físico no envio, com a E6.
- Com o serviço de pagamentos parado, os pedidos são aceitos, reservam o estoque e esperam a cobrança. A tela do pedido continua funcionando, sem o quadro do pagamento.

## Alternativas consideradas

- **O serviço de pedidos chamar o de pagamentos por HTTP.** Descartada: com os pagamentos parados não haveria pedidos, e uma resposta perdida deixaria a dúvida sobre a cobrança.
- **Uma situação "Estornando" no pedido.** Descartada: o pedido terminou no cancelamento. O estorno é do pagamento, e o pedido só guarda que ele aconteceu.
- **Uma tabela de estornos.** Descartada: há no máximo um, sempre do valor inteiro. Em outra tabela, ele não mudaria a versão do pedido.
- **Reabrir o pedido quando o pagamento chega tarde.** Descartada pela regra (RN22): as unidades já voltaram e podem estar em outro pedido.
