# 0035. Laboratório de falhas isolado por sessão

- Situação: Aceita
- Data: 2026-12-29
- Complementa os registros [0024](0024-rastreamento-com-opentelemetry-e-jaeger.md) (a sessão viaja junto com o rastro), [0025](0025-servico-de-pagamentos-e-provedor-simulado.md) (as falhas entram no provedor simulado), [0029](0029-novas-tentativas-espacadas-de-email.md) (as filas de espera) e [0033](0033-mensagens-com-falha-pela-tela.md) (quem decide uma mensagem com falha).

## Contexto

Os requisitos RF30 e RF31 pedem uma tela em que o Administrador provoca uma falha e vê a plataforma se recuperar. Na demonstração, várias pessoas entram ao mesmo tempo com as mesmas contas. Uma falha que valesse para a plataforma inteira estragaria o teste de todas as outras: cinco cobranças que falham de propósito abririam o circuit breaker de todos os pedidos.

## Decisão

1. **A sessão é do navegador, e não da conta.** Ao iniciar uma, o serviço de operações sorteia uma chave de 256 bits e a entrega uma vez. O código público, como `lab-7f3kq2m9xw4tb6ha`, é um resumo da chave. A chave fica só no navegador; o banco guarda só o código.
2. **O código não abre nada.** Ele aparece para todos nos pedidos e nos eventos. Quem prova que a sessão é sua manda a chave no cabeçalho `X-Lab-Session`, e o gateway a troca pelo código antes de passar a chamada adiante. O gateway descarta qualquer código que venha de fora.
3. **O código viaja com o pedido.** Dentro da plataforma, ele segue na bagagem do OpenTelemetry, por HTTP e pelo RabbitMQ, ao lado do rastro. O pedido e o pagamento guardam o código. Só o Administrador cria pedidos do laboratório.
4. **São quatro falhas, e todas acontecem nas pontas simuladas.** O provedor simulado fica lento, fica fora do ar ou recusa todos os cartões, e o serviço de notificações falha no envio de um e-mail. Antes de cada pedido do laboratório, os dois perguntam ao serviço de operações o que está quebrado naquela sessão. Um pedido comum não faz essa pergunta. Sem resposta, não há falha.
5. **Cada sessão tem o seu circuit breaker e a sua fila de cobranças.** As chamadas de uma sessão não abrem o circuito de ninguém e não fazem ninguém esperar atrás de um provedor lento.
6. **Tudo tem prazo.** Uma falha se desliga sozinha em 10 minutos, e uma sessão termina com 30 minutos sem uso. São no máximo cinco sessões abertas. Nada depende de uma rotina de limpeza: quem lê compara os horários com o relógio.
7. **Restaurar tudo desliga na hora.** As mensagens que já foram para a DLQ esperam uma decisão, e, enquanto a sessão está aberta, só ela as reprocessa ou descarta. Depois que ela termina, qualquer Administrador decide.
8. **O que é do laboratório tem marca e fica fora dos números.** Os pedidos aparecem para todos, com a marca **Laboratório**. O Painel, os alertas dele e o histórico do cliente não os contam.
9. **O simulador do provedor também é da sessão.** Recusar um PIX e repetir uma confirmação valem só para os pagamentos dela. No laboratório, o PIX vence em 2 minutos, e não em 15. Quem age ali é o cliente, e não a Pedimova: um circuito aberto não o impede de pagar, e o que ele faz não conta no circuito.

## Consequências

- O estoque é o mesmo para todos. Um pedido de teste separa unidades de verdade, e a tela avisa. Encerrar a sessão não cancela os pedidos dela.
- Quem limpa os dados do navegador perde a chave. A sessão termina sozinha, e a vaga volta em até 30 minutos.
- O estoque insuficiente não tem interruptor: basta pedir mais do que há.
- Um serviço novo que simule uma falha precisa perguntar por ela, e um que publique eventos precisa levar a bagagem.
- A limpeza diária dos dados da demonstração fica para a publicação, porque depende do ambiente público.

## Alternativas consideradas

- **Uma falha para a plataforma inteira, com um aviso na tela.** Descartada: um visitante estragaria a demonstração dos outros.
- **Uma sessão por conta.** Descartada: todos entram com as mesmas quatro contas.
- **Usar o próprio código como prova.** Descartada: o código aparece na lista de pedidos, e qualquer um poderia mexer na sessão alheia.
- **Uma cópia da plataforma para cada sessão.** Descartada: são mais de vinte contêineres por visitante.
- **Parar contêineres de verdade.** Descartada: atinge todo mundo, e a tela precisaria mandar no Docker.
- **Uma ferramenta de falhas na rede, entre os serviços.** Descartada: ela não distingue o pedido de uma sessão do pedido de outra.
