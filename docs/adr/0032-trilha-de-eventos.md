# 0032. Trilha de eventos no serviço de operações

- Situação: Aceita
- Data: 2026-12-29
- Complementa o registro [0021](0021-eventos-entre-os-servicos.md), que diz como os eventos saem de um serviço e chegam a outro.

## Contexto

O Administrador precisa ver, dentro do sistema, o que cada serviço avisou aos outros e se cada aviso foi tratado: o tipo, a origem, o pedido, a hora, a situação do processamento e o rastro (RF27).

Nenhum serviço sabe disso sozinho. Quem publica não sabe quem recebeu, e quem recebe não conta a ninguém. O RabbitMQ esquece a mensagem assim que ela é tratada, e o Jaeger guarda os rastros só na memória.

Alguns eventos levam o nome e o e-mail do cliente, para o serviço de notificações.

## Decisão

1. **Um serviço de operações** (`ops-service`), com banco próprio, guarda a trilha. Ele não faz parte de nenhum fluxo: parado, os pedidos seguem iguais, e o que ele perdeu chega quando volta.
2. **Quem publica manda uma cópia de cada evento** para a exchange `pedimova.audit`, que a entrega à fila `ops.events`. O evento só sai da fila de saída do serviço (`outbox_event`) depois que o RabbitMQ confirma os dois envios. Se o segundo falha, os dois se repetem, e quem já tinha o evento o reconhece pelo identificador.
3. **A fila da trilha não escuta a exchange dos eventos.** Seria mais simples, mas todo evento passaria a ter ao menos um destino, e a proteção do registro 0021 deixaria de funcionar: um evento que ninguém recebe fica na fila de saída, em vez de se perder.
4. **Quem recebe manda um recibo:** o evento, a fila, a situação e, numa falha, as tentativas e o nome do erro. O recibo de um evento tratado sai depois da gravação e antes de a mensagem ser solta. Se ele não puder ser guardado, a mensagem volta, e o serviço a reconhece e só repete o recibo.
5. **Cada destino tem a própria situação:** Aguardando, Em nova tentativa, Processado, Na DLQ ou Descartado. A trilha sabe quem deveria receber cada tipo de evento; por isso mostra também quem ainda não respondeu.
6. **O conteúdo passa por uma lista do que pode ser guardado.** O que não está nela vira `[omitido]`, e um campo novo fica de fora até alguém o incluir. Os recibos levam só o nome do erro, nunca o texto dele, que costuma repetir o dado recusado.
7. **Os recibos valem na ordem em que chegam:** são uma fila e um leitor só. Um que chega antes do evento é guardado e aparece junto com ele. Um que ficou para trás e só chega depois de um descarte não o desfaz.
8. **Só o Administrador** vê a trilha, no menu **Plataforma**. O detalhe de um pedido mostra a ele os eventos daquele pedido, no lugar do antigo cartão com o link do Jaeger.
9. **As mensagens para a trilha ficam fora dos rastros.** Cada pedido terminaria com uma linha a mais para cada evento e cada recibo. A trilha guarda o identificador do rastro que o evento já trazia.

## Consequências

- A plataforma passa de 20 para 22 contêineres, e o RabbitMQ transporta ao menos três mensagens onde antes ia uma.
- A trilha começa na versão 0.8.0. O que aconteceu antes não aparece nela.
- Um evento novo, ou um novo destino, precisa entrar também na lista do serviço de operações. Até lá, a cópia de um tipo desconhecido vai para a DLQ da própria trilha, e um destino novo não aparece; os testes de ponta a ponta conferem a trilha inteira de um pedido.
- O banco da trilha só cresce. Apagar o que é antigo fica para quando houver volume que o peça.
- O Jaeger esquece os rastros quando reinicia, e a trilha não: um evento antigo pode ter um link que não abre mais.

## Alternativas consideradas

- **Ligar a fila da trilha a todos os eventos.** Descartada pelo item 3.
- **Ler as filas de saída e as tabelas dos outros serviços.** Descartada: um serviço passaria a depender do banco dos outros.
- **Deduzir a situação pelo tamanho das filas.** Descartada: a conta diz quantas mensagens esperam, não quais.
- **Montar a trilha com os rastros do Jaeger.** Descartada: eles ficam na memória e são amostras, não registros.
