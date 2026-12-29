# 0034. Monitoramento da plataforma numa tela

- Situação: Aceita
- Data: 2026-12-29
- Complementa o registro [0031](0031-metricas-com-prometheus-e-grafana.md): o Grafana é de quem desenvolve, e esta tela é de quem opera.

## Contexto

O requisito RF29 pede que o Administrador veja a saúde de cada serviço, o estado dos circuit breakers e o tamanho das filas. As métricas já existem, mas um serviço que cai só para de mandá-las: ele some do Grafana em vez de aparecer como fora do ar. E o estado de um circuito só estava no log.

## Decisão

1. **O serviço de operações pergunta na hora.** Cada vez que a tela pede, ele consulta os oito programas ao mesmo tempo, com limite de 2 segundos para cada um. Um que não responde não atrasa a notícia dos outros.
2. **São três situações.** **Fora do ar:** não disse que pode receber chamadas. **Lento:** respondeu em 1 segundo ou mais, ou 95% das chamadas dele levam até esse tempo ou mais, com pelo menos 20 chamadas em 5 minutos. **No ar:** o resto.
3. **A pergunta é a mesma que o Docker faz,** na rota de saúde que cada programa já tinha. Nenhuma rota sem senha foi criada, e o gateway não abre nenhuma delas.
4. **O circuito aparece na saúde do serviço que o tem.** São dois: o dos pedidos para os cadastros e o dos pagamentos para o provedor. A saúde diz o estado e quantas das últimas chamadas falharam, e nada do que foi chamado. Um circuito aberto não derruba o serviço: quem não responde é o outro lado.
5. **O tempo de resposta, a taxa de erro e as filas vêm do Prometheus,** com as mesmas contas do Grafana. Os dois mostram o mesmo número.
6. **O que não se sabe é dito.** Sem o Prometheus, os cartões dizem **Sem medidas agora** e continuam com a situação de cada serviço. Sem o RabbitMQ, a tela não diz que as filas estão vazias. O circuito de um serviço caído aparece como **Sem resposta**, e não como fechado.
7. **Um circuito passa sozinho de aberto a semiaberto** depois dos 10 segundos. Antes, só a chamada seguinte o mudava, e a tela mostraria **Aberto** por horas num serviço sem uso.
8. **A tela se atualiza a cada 10 segundos** enquanto alguém a vê. Só o Administrador a abre. As perguntas ficam fora dos rastros, para não esconder os pedidos no Jaeger.

## Consequências

- As medidas chegam com até 15 segundos de atraso, e a situação dos serviços e dos circuitos, na hora.
- As situações descrevem o momento. O histórico continua no Grafana, por um dia.
- Se o próprio serviço de operações cair, a tela diz que não conseguiu consultar a plataforma, e não o que mais caiu com ele.
- O número da DLQ nesta tela pode levar 15 segundos para acompanhar o da tela de eventos, que lê a fila na hora.
- Um serviço novo precisa entrar na lista de programas, com o endereço dele.

## Alternativas consideradas

- **Cada serviço avisar quando o circuito muda, por uma mensagem.** Descartada: um aviso perdido deixaria a tela errada até a mudança seguinte.
- **Mandar o estado do circuito como métrica.** Descartada: com uma medida a cada 15 segundos, um circuito que abre por 10 poderia nem aparecer.
- **O navegador perguntar a cada serviço.** Descartada: abriria no gateway rotas que hoje só a rede interna alcança.
- **Mostrar os gráficos do Grafana dentro da tela.** Descartada: eles têm outro visual e outro público, e o link leva até eles.
