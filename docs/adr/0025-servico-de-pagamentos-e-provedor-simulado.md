# 0025. Serviço de pagamentos e provedor simulado

- Situação: Aceita
- Data: 2026-12-28

## Contexto

A E5 cobra os pedidos, com PIX ou cartão. Quem cobra é uma empresa de fora, o provedor, e é dali que vêm os problemas: ele pode demorar, cair no meio de uma chamada, avisar duas vezes do mesmo pagamento ou avisar tarde demais. Cinco regras não admitem erro:

- um pedido tem uma cobrança só, e o pagamento é gravado antes de o provedor ser chamado (RN19);
- a mesma confirmação vale uma vez (RN13);
- sem o provedor, a cobrança espera e é tentada de novo, por até 10 minutos (RN20);
- antes de dar um PIX como expirado ou cancelado, a cobrança é cancelada no provedor, e se ele diz que já foi paga, vale o que ele diz (RN21);
- o que se paga depois do fim do pedido volta para quem pagou (RN22).

A versão 1 não cobra ninguém de verdade: o provedor é simulado.

## Decisão

1. **Dois programas, cada um com o seu banco.** `payment-service` (porta 8084, banco `payment-db`) é da Pedimova. `payment-provider` (porta 8085, banco `payment-provider-db`) faz o papel da empresa de fora. Os dois só se falam por HTTP: um provedor de verdade entraria no lugar do simulado com uma nova implementação de `Provider`.
2. **O identificador do pagamento é a referência da cobrança.** Pedir duas vezes a mesma cobrança, o mesmo cancelamento ou o mesmo estorno dá no mesmo que pedir uma. Por isso, uma chamada sem resposta pode sempre ser repetida.
3. **Cada pagamento guarda o próximo passo no provedor** (`CHARGE`, `CLOSE` ou `REFUND`) e a hora dele. O serviço procura a cada meio segundo os passos que venceram e faz a chamada sem transação aberta. Enquanto ela acontece, o pagamento fica reservado por 30 segundos; se o serviço cair no meio, a chamada é refeita depois disso. O fim do prazo do PIX é um passo como os outros, marcado para dali a 15 minutos.

   | Passo    | Quando                                                               | Até quando insiste               |
   | -------- | -------------------------------------------------------------------- | -------------------------------- |
   | `CHARGE` | O pedido pede a cobrança                                             | 10 minutos; depois, vira `CLOSE` |
   | `CLOSE`  | O PIX venceu, o pedido foi cancelado ou a cobrança não teve resposta | Sempre                           |
   | `REFUND` | O pedido pago foi cancelado, ou o dinheiro chegou tarde              | Sempre                           |

4. **A espera entre as tentativas dobra,** de 1 segundo até 1 minuto. Cada chamada espera meio segundo pela conexão e 3 segundos pela resposta. Quando metade das últimas dez falha, o circuito abre por 10 segundos e ninguém chama o provedor. As tentativas ficam gravadas e aparecem no pagamento.
5. **Uma cobrança cancelada antes de existir nunca passa a existir.** O pedido de cobrança pode chegar ao provedor depois do cancelamento dela. Ele guarda a marca e não cobra.
6. **O provedor avisa por um webhook assinado.** `POST /webhooks/provider` recebe a confirmação do PIX, no formato Standard Webhooks: identificador, hora e uma assinatura HMAC-SHA256 dos dois e do corpo. Sem assinatura válida, ou com a hora a mais de 5 minutos, a resposta é 401 e nada muda. O gateway não abre essa rota. O identificador da transação decide se a confirmação é nova, e o banco impede que ela conte duas vezes. Toda confirmação fica gravada, também as repetidas.
7. **O número do cartão nunca entra na Pedimova.** A tela o troca por um token em `POST /api/card-tokens`, que o gateway leva direto ao provedor, sem o token de acesso da pessoa. O pedido leva só o token; o pagamento o apaga assim que o provedor responde e guarda os quatro últimos números. Só os números de teste da lista são aceitos: um cartão de verdade é recusado, e nenhum número é gravado ou escrito no log.
8. **O cartão tem a resposta na hora; o PIX, depois.** Um cartão recusado não é tentado de novo (RN11).
9. **O banco cobra as regras do pagamento.** Um pagamento por pedido, valor e forma que não mudam, só as passagens de situação previstas, nenhuma linha apagada. Os avisos para os pedidos saem por um gatilho, na mesma transação (registro [0021](0021-eventos-entre-os-servicos.md)).
10. **Quem vê e quem age:** o Administrador, o Atendente e o Financeiro veem os pagamentos; o Estoquista, não. Ninguém altera um pagamento. `POST /payments/{id}/simulated-payment` faz o papel do cliente que paga o PIX: só o Administrador o chama, e ele só existe com `pedimova.provider.simulated=true`, que o perfil de produção desliga.

## Consequências

- Um pagamento pode ficar **Aguardando provedor** por até 10 minutos. O pedido espera junto, com as unidades separadas.
- Um cancelamento ou estorno sem resposta é tentado para sempre, uma vez por minuto. Desistir deixaria dinheiro de alguém no lugar errado.
- Um estorno aparece no pedido um instante depois do cancelamento, ou mais, se o provedor estiver fora.
- O circuito e as tentativas ficam na memória e no banco deste serviço. Com mais de uma instância, cada uma tem o seu circuito, e o banco impede que duas façam o mesmo passo.
- A chave do provedor e o segredo do webhook no repositório são de desenvolvimento.
- A porta do provedor simulado atende neste computador, para as demonstrações do roteiro. Falhas provocadas pela tela chegam com o laboratório, na E10.

## Alternativas consideradas

- **Chamar o provedor ao receber o evento do pedido.** Descartada: a fila esperaria por ele, e uma queda entre a cobrança e a gravação deixaria um pagamento sem registro (RN19).
- **Simular o provedor dentro do serviço de pagamentos.** Descartada: sem rede no meio não há tempo esgotado, resposta perdida nem confirmação repetida, que é o que a entrega precisa provar.
- **Perguntar ao provedor, de tempos em tempos, se o PIX foi pago.** Descartada como caminho principal: a tela demoraria mais, com muitas chamadas inúteis. A pergunta final já existe: é o cancelamento antes de expirar.
- **Receber o número do cartão e repassá-lo ao provedor.** Descartada: o número passaria pelo log, pela memória e pelo banco da Pedimova.
- **Uma biblioteca de agendamento, como o Quartz.** Descartada: uma tabela com a hora do próximo passo e uma consulta que pula as linhas ocupadas bastam.
