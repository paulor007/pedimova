# 0027. Entrega do pedido e baixa do estoque

- Situação: Aceita
- Data: 2026-12-28
- Complementa o registro [0023](0023-reserva-do-estoque-por-eventos.md), que separa as unidades de um pedido, com o que acontece quando elas saem.

## Contexto

Um pedido pago ainda precisa chegar ao cliente. Quem cuida do depósito separa, envia e confirma a entrega (RF15). A reserva tirou as unidades do disponível, mas elas continuam no depósito até o envio (RN08): é nesse momento que o estoque físico baixa, uma vez só (RN25), e que o pedido deixa de poder ser cancelado (RN15).

## Decisão

1. **Três passos, um de cada vez.** `POST /orders/{number}/picking`, `/shipment` e `/delivery` levam o pedido de **Pago** a **Em separação**, **Enviado** e **Entregue**. Cada um é uma ação com nome, e não uma situação escolhida por quem chama: o pedido só aceita o passo seguinte ao que ele está (RN16), e responde 409 a qualquer outro.
2. **Sobre a versão lida.** Os três exigem o `If-Match`, como o cancelamento. Se uma pessoa envia e outra cancela no mesmo instante, a primeira vale e a outra recebe 412 (RN23): não existe pedido enviado e estornado.
3. **Quem pode.** Administrador e Estoquista. O Atendente e o Financeiro acompanham.
4. **O código de rastreio é opcional** e entra só na passagem para Enviado: até 40 letras, números e hífens. O banco não aceita mudá-lo depois.
5. **O estoque baixa pelo evento `order.shipped`.** O pedido é enviado mesmo com o estoque parado, e a baixa acontece quando ele volta. As unidades saem do físico e do reservado juntas, e o disponível não muda: ele já não contava com elas. O histórico do estoque ganha a movimentação **Baixa**, com o número do pedido.
6. **A reserva termina uma vez, por um dos dois caminhos:** devolvida (`RELEASED`) ou baixada (`DEDUCTED`). O banco recusa sair de qualquer um deles. Um `order.shipped` repetido, ou de um pedido já cancelado, não move nada. O de um pedido que o estoque não conhece é um erro de verdade, porque todo pedido enviado passou antes pela reserva: a mensagem vai para a fila de mensagens com falha, para alguém olhar.

## Consequências

- Entre o envio e a chegada do evento, a tela de estoque ainda mostra as unidades como reservadas. O disponível, que é o que decide uma venda, está certo o tempo todo.
- Não há devolução depois do envio: a versão 1 termina em Entregue. Um pacote que volta é um ajuste de entrada no estoque.
