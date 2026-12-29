# 0031. Métricas com Prometheus e Grafana

- Situação: Aceita
- Data: 2026-12-29
- Complementa o registro [0024](0024-rastreamento-com-opentelemetry-e-jaeger.md): os rastros contam o que houve com um pedido, e as métricas, como vai o conjunto.
- Complementado pelo registro [0034](0034-monitoramento-da-plataforma.md), com a saúde, os circuitos e as filas numa tela.

## Contexto

O Jaeger mostra por onde uma chamada passou, mas não responde se a plataforma está mais lenta do que ontem, se há erros ou se uma fila está crescendo. A especificação pede métricas técnicas com Prometheus e Grafana.

Os serviços não publicam porta nenhuma, e as rotas de administração deles ficam fechadas. Abrir uma delas para o Prometheus ler criaria uma porta sem senha em cada um.

## Decisão

1. **Cada programa manda as próprias métricas, a cada 15 segundos, por OTLP.** É o mesmo protocolo dos rastros, e a biblioteca já vinha no iniciador do Spring Boot. O Prometheus recebe em `/api/v1/otlp/v1/metrics`, e nenhum serviço abre rota ou porta para isso.
2. **O RabbitMQ é lido pelo Prometheus,** na porta de métricas dele, que só a rede do Docker alcança. Ela diz, fila por fila, quantas mensagens esperam e quantos leitores há.
3. **O Grafana mostra um painel pronto,** em `http://localhost:3000`: quantos serviços mandam métricas, chamadas por segundo, tempo de resposta, erros, mensagens esperando e com falha, e a memória, o processador e as conexões de cada serviço. O painel está no repositório, em `grafana/dashboards/pedimova.json`, e só se muda por ali.
4. **Quem abre o Grafana só olha.** Não há conta nem página de entrada, e o painel não pode ser alterado pela tela. Ele e o Prometheus atendem só neste computador, e o Grafana não chama nenhum endereço de fora.
5. **O tempo de resposta mostrado é o de 95% das chamadas,** e não a média, que esconde as lentas. Os serviços contam as chamadas em oito faixas, de 25 ms a 5 s.
6. **Nenhum dado de cliente vai nas métricas.** As rotas aparecem como modelo (`/customers/{id}`), sem o endereço chamado nem o que vem depois do `?`.
7. **As métricas não seguram ninguém.** Nenhum serviço espera o Prometheus para subir ou para responder. Sem ele, as medidas daquele intervalo se perdem, sem encher o log de erros.
8. **Tudo fica na memória, por um dia.** Um contêiner novo começa vazio, como o do Jaeger.
9. **Os números do negócio não vêm daqui.** Faturamento e pedidos são contados no banco (registro [0030](0030-indicadores-do-painel.md)): uma métrica se perde numa queda, e um pedido, não.

## Consequências

- A plataforma passa de 18 para 20 contêineres.
- Um serviço que cai para de mandar métricas em vez de aparecer como fora do ar. O primeiro número do painel conta quantos mandaram nos últimos 45 segundos.
- Falta avisar alguém quando algo sai do normal: os alertas do Grafana estão desligados.
- A saúde de cada parte e os circuitos estão na tela de monitoramento (registro [0034](0034-monitoramento-da-plataforma.md)).
- Numa publicação aberta, o Prometheus e o Grafana continuam sem endereço público, ou ganham acesso com senha.

## Alternativas consideradas

- **O Prometheus ler `/actuator/prometheus` de cada serviço.** É o caminho mais comum. Descartado: exigiria uma biblioteca a mais e uma rota sem token em sete programas.
- **Um coletor do OpenTelemetry no meio.** Descartado pelo mesmo motivo do registro 0024: mais uma parte de pé, sem nada para fazer.
- **Mostrar todas as métricas dentro da Pedimova.** Descartado: a tela de monitoramento (registro [0034](0034-monitoramento-da-plataforma.md)) traz só o que ajuda quem opera; o Grafana é de quem desenvolve.
