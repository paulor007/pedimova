# 0033. Mensagens com falha tratadas pela tela

- Situação: Aceita
- Data: 2026-12-29
- Complementa os registros [0021](0021-eventos-entre-os-servicos.md) e [0029](0029-novas-tentativas-espacadas-de-email.md), que mandam para uma fila à parte (DLQ) o que um serviço não conseguiu tratar, e o [0032](0032-trilha-de-eventos.md), que guarda a trilha.

## Contexto

Até aqui, uma mensagem na DLQ só era vista e devolvida pela linha de comando do RabbitMQ. O requisito RF28 pede que o Administrador faça isso pela tela: reprocessar ou descartar.

Uma mensagem dessas pode levar o nome e o e-mail do cliente. E uma que se perde, ou que é tratada duas vezes, pode deixar um pedido parado ou um estoque errado.

## Decisão

1. **A mensagem continua no RabbitMQ até alguém decidir.** O serviço de operações não guarda cópia dela. A lista mostra o que falhou, de que pedido, em que serviço, desde quando e por quê, e nunca o conteúdo.
2. **A leitura é pelo mesmo protocolo das filas** (AMQP): o serviço pega as mensagens sem confirmar e as devolve. A conta dele no RabbitMQ lê a fila da trilha e as DLQs e escreve numa única exchange. Não cria, não apaga e não vê o resto.
3. **Reprocessar devolve a mensagem só ao serviço que falhou,** pela exchange `pedimova.redelivery`. Pela exchange dos eventos, ela iria de novo a todos.
4. **A mensagem só sai da DLQ depois que a cópia está guardada na fila do serviço.** Uma queda no meio deixa as duas, e o serviço reconhece a repetida pelo identificador. Ela nunca some.
5. **Descartar grava primeiro quem descartou e quando,** e só depois tira a mensagem. A trilha guarda essa decisão. O texto da janela diz o que se perde.
6. **Cada mensagem é tratada uma vez.** Os dois pedidos dizem qual mensagem é, e não a posição dela na fila. Se outra pessoa decidiu antes, a tela avisa e atualiza a lista.
7. **As duas ações pedem confirmação,** só o Administrador as vê, e o serviço recusa os outros perfis.
8. **O Painel do Administrador** mostra quantas mensagens esperam por uma decisão, com o caminho até elas.

## Consequências

- Reprocessar sem resolver o motivo da falha traz a mensagem de volta. No caso de um e-mail, é uma tentativa a mais.
- Descartar não desfaz nada: o serviço que falhou fica sem saber do evento. Um pedido cuja reserva de estoque foi descartada, por exemplo, fica **Pendente** até alguém o cancelar.
- A lista mostra até 50 mensagens de cada fila e diz quantas são ao todo. As outras aparecem conforme as primeiras são tratadas.
- Enquanto a lista é lida, as mensagens ficam presas por um instante. Uma decisão tomada nesse momento espera a leitura acabar.
- Sem o RabbitMQ, a trilha abre, e só a parte das mensagens com falha diz que não pôde ser carregada.
- Uma mensagem que nem pôde ser lida aparece sem tipo e sem pedido. Ela pode ser descartada, mas a trilha não tem onde registrar por quem; fica no log do serviço, sem o nome da pessoa.

## Alternativas consideradas

- **A API de administração do RabbitMQ.** Descartada: exige um plugin, uma porta a mais e uma conta com poder sobre todas as filas.
- **Copiar as mensagens com falha para o banco.** Descartada: guardaria os dados do cliente num segundo lugar e abriria a chance de as duas listas discordarem.
- **Corrigir o conteúdo antes de reprocessar.** Descartada: a mensagem deixaria de ser o que o serviço de origem disse que aconteceu.
- **Reprocessar todas de uma vez.** Fica para quando fizer falta: hoje cada decisão é de uma mensagem.
