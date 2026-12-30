# 0037. Ambiente de produção

- Situação: Aceita
- Data: 2026-12-30
- Complementa os registros [0014](0014-acesso-com-keycloak.md) (o perfil `production` dos serviços), [0018](0018-gateway-e-a-plataforma-com-um-comando.md) (a plataforma com um comando) e [0003](0003-primeira-publicacao-ao-fim-do-m2.md) (a publicação depois do M2).

## Contexto

O `compose.yaml` é de desenvolvimento, e diz isso na primeira linha: 18 portas abertas no computador, senhas iguais ao nome da conta, Keycloak em `start-dev` com o banco dentro do contêiner, tudo em HTTP. Publicar pede outro ambiente, sem que os dois se afastem com o tempo.

Havia também um nó. O perfil `production` dos serviços recusa qualquer endereço sem HTTPS, e isso está certo para o que cruza a Internet. Num servidor só, o HTTPS termina na entrada e o resto conversa numa rede que não sai da máquina. Com a regra como estava, nenhum serviço subiria: até a verificação de saúde do contêiner era mandada para HTTPS.

## Decisão

1. **Um arquivo próprio, que herda o de desenvolvimento.** `compose.production.yaml` toma cada parte do `compose.yaml` com `extends` e só escreve o que muda. O nome do projeto, os volumes e a versão das imagens são outros: numa mesma máquina, um nunca toca nos dados do outro.
2. **Uma porta de entrada.** O Caddy (`door`) é a única parte que a Internet alcança, nas portas 80 e 443. Ele obtém e renova o certificado sozinho, leva HTTP para HTTPS e envia o HSTS. As telas, a API e a entrada ficam no mesmo endereço, e as telas são construídas sem saber qual é ele.
3. **Do Keycloak, só passa o que a entrada usa:** o protocolo OpenID Connect e as páginas de entrada do realm `pedimova`, mais os arquivos do tema. O console, os outros realms, a página em que uma conta altera a si mesma e o estado do servidor respondem 404. O Keycloak oferece essas mudanças também pelo endereço da entrada (`kc_action`); o realm desliga todas, porque quem trocasse a senha de uma conta de demonstração fecharia a porta para os outros.
4. **Os segredos ficam em arquivos, fora do repositório.** `production/secrets.sh` sorteia os 22, um arquivo para cada, numa pasta que ele se recusa a criar dentro do repositório. Cada contêiner recebe só os seus, em `/run/secrets`. Eles não passam por variáveis do Compose e não aparecem no `docker inspect`. O Spring lê a pasta como configuração, em que o nome do arquivo é o da propriedade.
5. **Um segredo que falta impede de subir, e nunca cai no de desenvolvimento.** O código tem um valor de desenvolvimento no lugar de cada segredo, e esses valores são públicos. O Keycloak e o RabbitMQ conferem os seus antes de iniciar. Nos serviços, o perfil `production` esvazia todas as senhas do `application.properties`, e só os arquivos montados as preenchem. Um teste compara as três listas: uma senha nova, sem segredo de produção, quebra a integração contínua.
6. **HTTPS até a entrada; dentro da rede, HTTP só para nomes declarados.** `pedimova.security.private-hosts` diz quais programas um serviço chama sem HTTPS. Só aceita nomes sem ponto, que nada significam fora da rede dos contêineres. O emissor dos tokens e as origens continuam exigindo HTTPS, sempre. Com a lista vazia, vale a regra de antes.
7. **Quase nada alcança a Internet.** Os bancos, os serviços, o RabbitMQ e o Keycloak ficam em redes internas, sem saída. Só a entrada tem uma.
8. **Os contêineres podem pouco.** Sistema de arquivos só de leitura e nenhuma permissão do sistema para o que não guarda dados, limite de memória para todos, logs com tamanho máximo e volta automática com o servidor.
9. **As páginas de apoio não são públicas.** O Grafana, o Jaeger e o Mailpit não perguntam quem está ali. Atendem só no próprio servidor, por um túnel de SSH, e as telas não mostram links para eles.
10. **O pagamento e os e-mails continuam simulados.** O perfil `production` dos serviços já os prepara para um provedor e um servidor de e-mail de verdade: sem o botão que paga um PIX e só com TLS. O arquivo de produção desliga essas duas regras, cada uma com uma linha que explica por quê, porque a demonstração usa o provedor simulado e o Mailpit.
11. **O Keycloak tem banco próprio e um realm que nasce do mesmo arquivo.** O arquivo do realm é lido uma vez, com o banco vazio. O console de administração continua sem conta.
12. **A integração contínua sobe a produção** com segredos sorteados na hora, num trabalho próprio, e prova o que está acima: nenhuma senha de desenvolvimento abre nada, nenhum segredo aparece em log, e um pedido vai do cadastro à entrega pelo endereço público.

## Consequências

- Uma parte nova do `compose.yaml` precisa entrar também no de produção, e um teste avisa quando falta.
- Trocar a senha de um banco ou de uma conta do Keycloak depois do primeiro início não é só trocar o arquivo: o valor antigo já está gravado. O guia diz como fazer.
- Uma mudança no arquivo do realm não chega a um Keycloak que já tem banco. A recriação periódica do ambiente, na P4, resolve isso para a demonstração.
- Quem chegasse à rede interna do servidor veria as chamadas sem criptografia. Para isso já teria de controlar o servidor.
- As métricas e os rastros continuam na memória e somem quando o contêiner é refeito. Guardá-los é da P5, com os backups e os alertas.
- Ainda não há servidor nem domínio: isto foi provado neste computador e na integração contínua, com um certificado de teste. O certificado de verdade é da P3.

## Alternativas consideradas

- **Um arquivo de produção completo, sem herdar.** Mais fácil de ler sozinho, mas seriam 700 linhas repetidas, que se afastariam das de desenvolvimento sem ninguém notar.
- **Um segundo arquivo por cima do primeiro (`-f compose.yaml -f …`).** Esquecer o segundo no servidor subiria o ambiente de desenvolvimento.
- **Segredos em variáveis de ambiente, num `.env`.** É o caminho mais curto. O `docker inspect` mostra todas, e um erro que imprima o ambiente leva as senhas para o log.
- **Docker Swarm ou Kubernetes, com o cofre de segredos deles.** Fazem sentido com mais de um servidor. Para um só, trazem mais peças do que resolvem.
- **O nginx das telas como porta de entrada, com o Certbot.** Dispensaria o Caddy, e pediria um agendamento para renovar o certificado e recarregar o nginx, que o Caddy já faz.
- **HTTPS também entre os contêineres.** Pediria uma autoridade certificadora própria e certificados para cada parte, contra alguém que já estaria dentro do servidor.
- **Desligar a exigência de HTTPS dos serviços.** Subiria, mas um emissor em HTTP passaria sem aviso, que é o erro que a regra existe para pegar.
