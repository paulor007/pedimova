# 0021. Eventos entre os serviços, com RabbitMQ, outbox e consumidor idempotente

- Situação: Aceita
- Data: 2026-12-27
- Complementado pelos registros [0032](0032-trilha-de-eventos.md), com a cópia de cada evento e os recibos para a trilha, e [0033](0033-mensagens-com-falha-pela-tela.md), com o tratamento das mensagens com falha.

## Contexto

O estoque guarda uma cópia dos produtos (registro [0020](0020-servico-de-estoque.md)), e alguém precisa avisá-lo de cada mudança. Os próximos serviços vão ter a mesma necessidade.

Gravar no banco e enviar uma mensagem são duas operações, e nada as torna uma só. Se o serviço grava e cai antes de enviar, o aviso se perde; se envia e a gravação é desfeita, o aviso é falso. Do outro lado, o RabbitMQ entrega cada mensagem ao menos uma vez: a mesma pode chegar de novo, e uma mais antiga, depois de uma mais nova.

## Decisão

1. **RabbitMQ, com as filas num arquivo.** Trocas, filas e contas vêm de `rabbitmq/definitions.json`, lido a cada início. Nenhum serviço cria filas. A conta do cadastros só envia a `pedimova.events`; a do estoque só lê `inventory.products`.
2. **O aviso é gravado na transação da mudança** (Transactional Outbox). Um gatilho em `product` escreve em `outbox_event`: não existe mudança sem aviso, nem aviso de mudança desfeita, venha a gravação de onde vier.
3. **O evento leva o estado inteiro do produto**, e não só o que mudou: identificador, SKU, nome, situação, estoque mínimo e versão. Quem perdeu um evento se acerta com o seguinte. Preço, descrição e o primeiro uso não geram evento, porque ninguém precisa deles. Nenhum dado pessoal entra em evento.
4. **O serviço de cadastros publica o que espera a cada segundo**, em ordem, em lotes de 100. Um evento só é marcado como publicado depois que o RabbitMQ confirma que o guardou numa fila. Se o serviço cai entre as duas coisas, o evento vai de novo com o mesmo identificador.
5. **O consumidor aplica cada evento uma vez** (RN14). O identificador entra em `processed_event` na mesma transação que muda a cópia: um evento repetido não faz nada.
6. **A versão do produto decide qual notícia vale** (RN24). Uma mais antiga que a cópia não muda nada, qualquer que seja a ordem de chegada. Um produto excluído deixa uma marca, para um evento atrasado não o trazer de volta.
7. **Uma falha que o tempo resolve é repetida, e as outras saem do caminho.** Com o banco fora do ar, a mensagem é tentada de novo depois de 1, 2, 4, 8 e 16 segundos e volta à fila, por quanto tempo for preciso. Uma mensagem que não pode ser lida ou aplicada vai para `inventory.products.dlq`, sem prender as que vêm atrás.
8. **Sem o RabbitMQ, os dois serviços continuam.** O cadastro salva, e os eventos esperam no banco; o estoque responde com a cópia que tem. A verificação de saúde de cada serviço não depende dele.
9. **Quem chega depois recebe o que já existia.** A migration que cria o outbox escreve um evento para cada produto já cadastrado. Para reenviar tudo, basta marcar os eventos como não publicados: repetir é seguro.

## Consequências

- Um produto novo aparece no estoque em cerca de um segundo, e não na hora.
- `outbox_event` e `processed_event` só crescem. A limpeza dos registros antigos fica para quando houver volume que a justifique.
- Uma mensagem na DLQ espera alguém olhar. Ela é vista e tratada pela tela de eventos (registro [0033](0033-mensagens-com-falha-pela-tela.md)); até a versão 0.7.0, só pela linha de comando do RabbitMQ.
- Um campo novo no evento chega a cada produto só na próxima mudança dele. Quem precisar antes grava eventos novos por uma migration.
- Mudar as filas é mudar o arquivo. Uma fila que já existe não muda de argumentos sozinha: precisa ser apagada antes.
- As senhas do RabbitMQ no repositório são de desenvolvimento, e a porta atende só neste computador.

## Alternativas consideradas

- **Enviar direto ao RabbitMQ depois de gravar.** Descartada: é o caso em que o aviso se perde.
- **Gravar o evento no código Java.** Descartada: uma gravação feita direto no banco não avisaria ninguém, e o aviso dependeria de ninguém esquecer a chamada.
- **Spring Modulith**, adiado no registro [0007](0007-organizacao-do-codigo-dos-servicos.md) para esta entrega. Descartado: o registro de publicações dele reenvia o que falhou, mas não garante a ordem, e uma gravação feita direto no banco não avisaria ninguém. Aqui bastam uma tabela, um gatilho e uma classe.
- **Debezium, lendo o log do PostgreSQL.** Descartado: mais uma peça para operar, por um volume que uma consulta por segundo atende.
- **O estoque consultar o cadastros de tempos em tempos.** Descartada: não diz o que foi excluído, e cada serviço novo seria mais um a consultar.
- **Tentar sempre, sem DLQ.** Descartada: uma única mensagem ruim pararia a fila inteira.
- **Kafka.** Fora do escopo da versão 1: a plataforma precisa de filas, e não de um log de longa duração.
