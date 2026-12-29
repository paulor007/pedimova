# 0024. Rastreamento com OpenTelemetry e Jaeger

- Situação: Aceita
- Data: 2026-12-28
- Complementado pelo registro [0031](0031-metricas-com-prometheus-e-grafana.md), que trata das métricas.

## Contexto

Um pedido passa pelo gateway, pelos serviços de pedidos, de cadastros e de estoque, e duas vezes pelo RabbitMQ. Cada um escreve o seu log. Para saber onde um pedido demorou ou parou, é preciso juntar tudo pela hora e adivinhar. A especificação pede que toda chamada e toda mensagem levem o mesmo identificador.

## Decisão

1. **OpenTelemetry nos quatro serviços,** pelo iniciador oficial do Spring Boot. O gateway dá um identificador a cada chamada, e ele segue nas chamadas entre os serviços e nas mensagens, no cabeçalho `traceparent` (W3C). O log de cada serviço mostra o mesmo identificador.
2. **Os rastros vão para o Jaeger,** em `http://localhost:16686`, que sobe com a plataforma. Ele guarda tudo na memória, e um contêiner novo começa vazio.
3. **O evento continua o rastro da mudança que ele conta.** Entre os dois está a tabela de saída, e quem publica é outra linha de execução, mais tarde. Por isso o identificador é gravado na linha do evento (`trace_parent`): cada transação de escrita o deixa numa configuração do PostgreSQL, que vale só para ela, e o gatilho que grava o evento o lê de lá.
4. **Nenhum dado de cliente vai nos rastros.** A busca de uma lista pode ser um nome ou um CPF e vai no endereço da chamada: o gateway guarda o endereço sem o que vem depois do `?`. Corpos, cabeçalhos e valores do banco não são registrados. O Jaeger não pede senha, e só este computador chega a ele.
5. **O número do pedido marca o rastro.** A criação e o cancelamento levam `pedimova.order.number`, e o Jaeger encontra um pedido por ele. As leituras ficam sem a marca, para não encher a busca.
6. **Ficam de fora** as verificações de saúde, os filtros de segurança e cada olhada na tabela de saída: juntos, eles cobririam o resto.
7. **Em desenvolvimento, tudo é guardado.** O padrão do Spring Boot é uma chamada em cada dez.
8. **O rastreamento não segura ninguém.** Nenhum serviço espera o Jaeger para subir ou para responder. Sem ele, os rastros se perdem, e o resto continua igual.

## Consequências

- Cada transação de escrita faz uma consulta curta a mais, para deixar o identificador no banco.
- O gateway aceita o `traceparent` de quem o chama. Numa publicação aberta, isso precisa ser revisto, assim como a parcela de chamadas guardada.
- As métricas vêm no mesmo iniciador. Até a E7, ficaram desligadas, porque não havia quem as recebesse; desde então, vão ao Prometheus (registro [0031](0031-metricas-com-prometheus-e-grafana.md)).

## Alternativas consideradas

- **O agente Java do OpenTelemetry.** Descartado: ele registra mais do que se quer, como os comandos do banco, e muda o programa por fora, sem que o código mostre o quê.
- **Só um identificador nos logs.** Descartado: ele não mostra quanto cada parte demorou, nem qual chamou qual.
- **Gravar o identificador nas tabelas de pedidos e de reservas.** Descartado: ele pertence ao aviso, e não ao pedido, que tem vários rastros ao longo da vida.
- **Mandar os rastros a um coletor antes do Jaeger.** Descartado por enquanto: seria mais uma parte de pé, sem nada para fazer.
