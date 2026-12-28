# 0028. Serviço de notificações e e-mails de teste

- Situação: Aceita
- Data: 2026-12-28
- Muda um ponto do registro [0021](0021-eventos-entre-os-servicos.md): quatro eventos dos pedidos passam a levar o nome e o e-mail do cliente.

## Contexto

O cliente é avisado por e-mail quando o pedido é pago, enviado, entregue ou cancelado (RF24), e quem atende precisa ver o que foi enviado (RF25). Ninguém deve receber um e-mail de verdade de uma demonstração. E o envio depende de um servidor de fora, que pode estar parado: o pedido nunca espera por ele (RN18).

## Decisão

1. **Um serviço próprio**, `notification-service`, com o seu banco. Ele só ouve os pedidos: não chama nenhum outro serviço, e nenhum o chama. Pela API, só se consulta.
2. **Quatro eventos avisam o cliente:** `order.paid`, `order.shipped`, `order.delivered` e `order.cancelled`. A criação e a separação não geram e-mail.
3. **Esses eventos levam o nome, o e-mail, o total, o código de rastreio e o motivo do cancelamento.** Até aqui nenhum evento tinha dado pessoal. A alternativa seria este serviço consultar o de pedidos a cada mensagem, e parar junto com ele. O texto que uma pessoa escreve ao cancelar não vai: foi escrito para a empresa.
4. **O endereço não é guardado aqui, nem aparece na API.** A tabela tem o pedido, o tipo, a situação e as tentativas. Quem precisa do endereço e tem permissão o vê no cadastro do cliente. Os logs dizem o número do pedido e o tipo do erro, nunca a resposta do servidor de e-mail, que costuma repetir o endereço.
5. **Um e-mail de cada tipo por pedido** (RN14). O banco não aceita dois, e um evento repetido não envia de novo.
6. **O envio acontece fora de qualquer transação.** Se o serviço cai depois de o servidor aceitar o e-mail e antes de anotar isso, o e-mail vai de novo, com o mesmo `Message-ID`: um programa de e-mail pode reconhecer a repetição. Preferimos dois avisos a nenhum.
7. **O texto diz a data do acontecimento**, no horário de Brasília. Um e-mail que precisou de outra tentativa pode chegar depois de um mais novo, e continua fazendo sentido. O nome do cliente entra no HTML como texto, sem poder virar marcação.
8. **No desenvolvimento, o servidor é o Mailpit.** Ele aceita qualquer e-mail, mostra todos em http://localhost:8025 e não entrega nenhum. O remetente usa o domínio `pedimova.test`, reservado para testes. Trocar por um servidor de verdade é mudar as variáveis `SPRING_MAIL_*`; no perfil de produção, o serviço só envia com a conexão cifrada.

## Consequências

- O nome e o e-mail do cliente passam a existir também nos eventos guardados pelo serviço de pedidos, que já tinha os dois, e nas filas, até a mensagem ser lida. Os serviços de estoque e de pagamentos também recebem o cancelamento, e o de estoque, o envio: nenhum dos dois usa nem grava esses campos.
- Uma mensagem que falha de vez fica na fila de mensagens com falha com o nome e o e-mail. Só a administração do RabbitMQ a alcança.
- Pedidos pagos, enviados ou cancelados antes desta versão não geram e-mail: o aviso chegaria fora de hora.
- O e-mail segue o endereço que o pedido tinha na criação. Corrigir o cadastro depois não muda para onde vão os avisos desse pedido.

## Alternativas consideradas

- **Enviar pelo serviço de pedidos.** Descartada: um servidor de e-mail lento ocuparia o serviço que cria e muda os pedidos.
- **Guardar o endereço no registro.** Descartada: seria mais uma cópia de um dado pessoal, para mostrar algo que o cadastro já mostra a quem pode ver.
- **Um modelo com Thymeleaf.** Descartado por ora: são quatro mensagens curtas, e o texto fica numa classe só.
- **Um serviço de e-mail na nuvem, em modo de teste.** Descartado: pede conta e chave, e a plataforma sobe com um comando, sem nenhuma das duas.
