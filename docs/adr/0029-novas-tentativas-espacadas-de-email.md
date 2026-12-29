# 0029. Novas tentativas espaçadas de e-mail

- Situação: Aceita
- Data: 2026-12-28
- Complementa o registro [0021](0021-eventos-entre-os-servicos.md), que trata das falhas que o tempo resolve, com as que dependem de um servidor de fora.
- Complementado pelo registro [0033](0033-mensagens-com-falha-pela-tela.md): a mensagem de um e-mail não enviado é reprocessada ou descartada pela tela.

## Contexto

Um servidor de e-mail pode ficar minutos sem responder. A regra das outras filas não serve: ela tenta de novo sem soltar a mensagem, e as que vêm atrás esperam. Com o servidor recusando um único endereço, os e-mails de todos os clientes parariam.

A especificação pede tentativas cada vez mais espaçadas e, esgotadas todas, a fila de mensagens com falha (RN18).

## Decisão

1. **Cinco tentativas**, com pausas de 10 segundos, 30 segundos, 2 minutos e 5 minutos entre elas. São menos de oito minutos ao todo: passa por uma reinicialização do servidor, e quem atende não fica muito tempo sem saber.
2. **A mensagem espera no RabbitMQ, em outra fila.** Quando uma tentativa falha, o serviço grava a situação **Em nova tentativa**, coloca uma cópia da mensagem numa fila de espera e só então solta a original. Ninguém lê a fila de espera: vencida a pausa, o próprio RabbitMQ devolve a mensagem à fila principal. As outras passam na frente enquanto isso.
3. **Uma fila de espera para cada pausa** (`notifications.orders.retry-1` a `retry-4`). O RabbitMQ só vence a mensagem que está na ponta da fila: numa fila só, uma pausa de 5 minutos prenderia uma de 10 segundos.
4. **A contagem vem do banco**, e não da mensagem. Uma mensagem devolvida pela administração, ou entregue duas vezes, não recomeça a conta.
5. **Depois da quinta falha, a situação é Não enviado** e a mensagem vai inteira para `notifications.orders.dlq`. O pedido segue normalmente. Devolvida à fila, a mensagem ganha mais uma tentativa e pode passar a **Enviado**.
6. **Toda recusa do servidor é tratada do mesmo jeito**, mesmo a que ele diz ser definitiva. Servidores diferentes usam os mesmos códigos com sentidos diferentes, e insistir quatro vezes custa pouco.
7. **As falhas de dentro continuam como nas outras filas.** Sem o banco, ou sem a confirmação do RabbitMQ de que guardou a cópia, a mensagem volta à fila original. Uma mensagem que não pode ser lida vai direto para a fila de mensagens com falha.

## Consequências

- As pausas ficam na configuração do serviço, e as filas, em `rabbitmq/definitions.json`. O serviço não sobe com um número de pausas diferente do número de filas.
- Entre guardar a cópia e soltar a original, uma queda deixa as duas. A segunda encontra o e-mail já enviado e não faz nada, ou conta como mais uma tentativa.
- A hora da próxima tentativa, na tela, é a prevista: com o serviço parado, ela acontece quando ele volta.
- As mensagens com falha são tratadas pela tela de eventos (registro [0033](0033-mensagens-com-falha-pela-tela.md)); até a versão 0.7.0, pela linha de comando do RabbitMQ.

## Alternativas consideradas

- **Esperar dentro do serviço**, como nas outras filas. Descartada: prende as mensagens que vêm atrás.
- **Uma tabela com os e-mails a enviar**, lida de tempos em tempos, como a das cobranças. Funciona, mas exigiria guardar o endereço do cliente neste banco.
- **O plugin de mensagens com atraso do RabbitMQ.** Descartado: não vem na imagem oficial e guarda as mensagens em um só nó.
