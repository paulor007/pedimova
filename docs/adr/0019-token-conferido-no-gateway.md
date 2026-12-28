# 0019. Token conferido no gateway e com vida mais curta

- Situação: Aceita
- Data: 2026-12-27
- Complementa o registro [0014](0014-acesso-com-keycloak.md): muda a validade do token e declara a tolerância de relógio. Substitui o item 3 do [0018](0018-gateway-e-a-plataforma-com-um-comando.md), que deixava o gateway passar o token adiante sem conferir.
- Complementado pelo registro [0020](0020-servico-de-estoque.md): o gateway aceita também a audiência `pedimova-inventory`.

## Contexto

O gateway é a porta única da API, mas deixava passar qualquer chamada: cada serviço recusava por conta própria a que viesse sem token. Com um serviço só, funciona. Com quatro, uma rota nova que esquecesse a conferência ficaria aberta, e toda chamada sem acesso ocuparia um serviço.

Duas pendências do acesso também esperavam pelo gateway ([N1 e N2](../pendencias-do-acesso.md)). A API não pergunta ao Keycloak sobre cada token, então uma cópia feita antes da saída continuava aceita por cerca de 6 minutos: 5 de validade e 60 segundos de tolerância de relógio. E essa tolerância era o padrão da biblioteca, sem nada no código que a declarasse.

## Decisão

1. **Nenhuma chamada passa pelo gateway sem um token válido.** Ele confere a assinatura com as chaves do realm (só RS256), o emissor, a audiência e as datas. Um token sem vencimento é recusado. Só a verificação de saúde do próprio gateway fica aberta, porque o Compose depende dela.
2. **O endereço vem depois do token.** Sem token, qualquer endereço responde 401, exista ou não. Com um token, o que não é rota responde 404.
3. **O gateway repassa a identidade como ela chegou.** O cabeçalho `Authorization` segue inteiro até o serviço. O gateway não cria cabeçalhos com o usuário ou o perfil: um serviço que acreditasse neles aceitaria os de quem o alcançasse por outro caminho.
4. **O serviço continua conferindo tudo.** Assinatura, emissor, audiência, datas e perfil. O gateway é a primeira tranca, não a única.
5. **O perfil é assunto do serviço.** A matriz de permissões não é repetida no gateway: um 403 vem sempre do serviço, que conhece a regra.
6. **A audiência diz para quais serviços o token foi feito.** O gateway aceita os serviços que estão atrás dele, hoje só `pedimova-masterdata`; cada serviço aceita só a própria.
7. **As recusas são iguais às dos serviços:** 401 com `WWW-Authenticate: Bearer`, em RFC 9457, sem dizer qual conferência falhou. Nem a resposta nem o log repetem o token.
8. **Sem as chaves do Keycloak, a resposta é 503.** O gateway espera no máximo 2 segundos para conectar e 3 para ler, porque as telas desistem em 15 segundos e o padrão da biblioteca é de 30.
9. **O token de acesso vale 2 minutos**, em vez de 5. As telas já o renovam sozinhas, 30 segundos antes do vencimento.
10. **A tolerância de relógio é de 15 segundos**, declarada no gateway e no serviço, com testes dos dois lados do limite em cada um.

## Consequências

- Uma chamada sem acesso não chega a nenhum serviço, nem a um que ainda vai ser escrito.
- Um token copiado antes da saída é aceito por no máximo 2 minutos e 15 segundos depois de emitido, em vez de 6 minutos. O risco diminui, mas não acaba: fechar a janela exigiria uma das alternativas abaixo.
- Cada aba aberta e em uso renova o token a cada minuto e meio, em vez de a cada quatro minutos e meio. São mais idas ao Keycloak, de poucos milissegundos cada.
- Com o Keycloak fora do ar, uma aba aberta termina em até 1 minuto e meio, em vez de quatro e meio.
- Computadores com relógios mais de 15 segundos diferentes passam a recusar tokens bons. No Compose, todos os contêineres usam o relógio do mesmo computador.
- Um serviço novo entra no gateway com a rota e com a sua audiência na lista.
- O gateway não libera nenhuma outra origem. As telas não precisam, porque chamam `/api` pelo próprio endereço. Uma build das telas publicada em outra origem vai exigir que o gateway declare essa origem.
- A tolerância está escrita em dois projetos independentes, e nada além dos testes de cada um garante que continuem iguais.
- O gateway só aceita um Keycloak sem HTTPS porque roda no próprio computador. O perfil `production` do gateway vem com a publicação, como o serviço já tem.

## Alternativas consideradas

- **Perguntar ao Keycloak sobre cada token (introspecção).** Fecharia a janela na hora. Descartada: uma ida a mais por chamada, e a API inteira pararia junto com o Keycloak.
- **O Keycloak avisar o gateway de cada saída (back-channel logout), com uma lista de sessões encerradas.** Também fecharia a janela, sem a ida por chamada. Descartada por ora: a lista precisa sobreviver a um reinício e ser compartilhada entre cópias do gateway. É o caminho a retomar se 2 minutos forem demais num ambiente publicado.
- **Token de 1 minuto.** As telas renovam 30 segundos antes do vencimento, então cada token serviria por só meio minuto. O dobro de renovações para ganhar 1 minuto.
- **Conferir só no gateway.** Já descartada no registro 0014: um serviço que confia na rede fica aberto a quem o alcança por outro caminho.
- **Tolerância zero.** Relógios nunca são exatamente iguais, e um token recém-emitido poderia ser recusado.
