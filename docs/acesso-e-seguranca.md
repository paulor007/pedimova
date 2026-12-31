# Acesso e segurança

O acesso segue os registros [0014](adr/0014-acesso-com-keycloak.md) e [0019](adr/0019-token-conferido-no-gateway.md):

- **Entrada.** O Keycloak confere usuário e senha e guarda as senhas com hash. A entrada usa o fluxo de código de autorização com PKCE S256, e cada entrada pela página de acesso pede a senha. Não há outro caminho: o realm recusa usuário e senha enviados direto. Usuário inexistente, senha errada e conta bloqueada recebem a mesma mensagem. Depois de 5 senhas erradas, a conta fica bloqueada por 1 minuto, com espera crescente até 15 minutos.
- **Sessão.** O token de acesso vale 2 minutos e é renovado em segundo plano enquanto a pessoa usa a plataforma. Depois de 30 minutos sem interação, em qualquer aba, a sessão termina nas telas e no Keycloak, com um aviso 2 minutos antes. Sair encerra a sessão no Keycloak e nas outras abas do navegador. Os prazos e os limites estão em [Sessão e tokens](#sessão-e-tokens).
- **Perfis.** O perfil vem dos papéis da conta no Keycloak, nunca da escolha na página de acesso nem do navegador. Cada conta tem exatamente um perfil: uma conta com mais de um não entra nas telas, e a API não lhe concede nada.
- **API.** O gateway confere a assinatura, o emissor, a audiência e a validade de cada token, e o serviço confere tudo de novo e aplica a matriz de permissões. Sem token, ou com um token inválido, a resposta é 401, e a chamada nem chega ao serviço; um perfil sem permissão recebe 403 do serviço; quando as chaves do Keycloak não podem ser lidas para conferir o token, 503. As respostas seguem a RFC 9457, e nem elas nem o log repetem o token.
- **Entre serviços.** O estoque e os pedidos chamam o serviço de cadastros com identidades próprias no Keycloak: a do estoque só serve para registrar o uso de um produto, e a dos pedidos, para confirmar o cliente e os produtos de um pedido. O gateway não abre essas rotas, e nenhum perfil, nem o Administrador, pode chamá-las.
- **Navegador.** Nenhuma senha passa pelo React. Os tokens ficam só na memória da página, e o frontend não cria cookies. Do acesso, o `localStorage` guarda apenas o momento da última interação (`pedimova.ultimaInteracao`), que as abas compartilham, sem token nem dado da pessoa.
- **Origens.** Nem o gateway nem o serviço liberam CORS por padrão, porque as telas os chamam pela mesma origem. O Keycloak só aceita os endereços de retorno exatos do frontend.
- **Sem o Keycloak.** Ninguém entra, e não existe acesso alternativo. Uma aba já aberta continua só por alguns minutos.

| Perfil        | Produtos                                            | Clientes                                            | Estoque                      | Pedidos                                                                 | Pagamentos                      |
| ------------- | --------------------------------------------------- | --------------------------------------------------- | ---------------------------- | ----------------------------------------------------------------------- | ------------------------------- |
| Administrador | Ver, cadastrar, editar, ativar, desativar e excluir | Ver, cadastrar, editar, ativar, desativar e excluir | Ver e ajustar                | Ver, criar, separar, enviar, entregar e cancelar, também depois de pago | Ver e pagar um PIX no simulador |
| Atendente     | Ver                                                 | Ver, cadastrar e editar                             | Ver                          | Ver, criar e cancelar antes de pago                                     | Ver                             |
| Estoquista    | Ver                                                 | Sem acesso                                          | Ver e ajustar                | Ver, separar, enviar e entregar                                         | Sem acesso                      |
| Financeiro    | Ver                                                 | Ver                                                 | Só o disponível, em Produtos | Ver e cancelar depois de pago                                           | Ver                             |

Quem vê um pedido vê também as notificações dele. As telas e a API aplicam essa mesma matriz. O Painel é dos quatro perfis, e cada parte dele segue a coluna de onde vem: as cobranças, a de pagamentos, e os produtos abaixo do mínimo, a de estoque. A trilha dos eventos e as mensagens com falha são só do Administrador, também na API.

## Sessão e tokens

O acesso tem duas sessões, e encerrar uma nem sempre encerra a outra:

- a **sessão das telas** é de cada aba: são os tokens guardados na memória da página;
- a **sessão do Keycloak** é do navegador: fica num cookie do próprio Keycloak. Com ela aberta, recarregar a página ou abrir outra aba restaura a sessão das telas sem pedir a senha, exceto depois de 30 minutos sem interação.

| O que acontece                                    | Sessão das telas                                               | Sessão do Keycloak           |
| ------------------------------------------------- | -------------------------------------------------------------- | ---------------------------- |
| Sair                                              | Termina em todas as abas do navegador                          | Termina                      |
| Sair com o Keycloak fora do ar                    | Termina em todas as abas do navegador                          | Continua até os seus limites |
| 30 minutos sem interação, em qualquer aba         | Termina em todas as abas, com aviso 2 minutos antes            | Termina                      |
| O mesmo, com o Keycloak fora do ar                | Termina em todas as abas e não é restaurada depois             | Continua até os seus limites |
| A renovação do token falha, ou a API responde 401 | Termina só nessa aba, com "Sua sessão expirou. Entre de novo." | Não é encerrada pelas telas  |
| Fechar a aba                                      | Termina com a aba                                              | Continua até os seus limites |

Os prazos atuais:

| Prazo                                 | Valor       | Efeito                                                                 |
| ------------------------------------- | ----------- | ---------------------------------------------------------------------- |
| Validade do token de acesso           | 2 minutos   | Cada aba renova o seu 30 segundos antes do vencimento, se houve interação nos últimos 30 minutos |
| Tolerância de relógio da API          | 15 segundos | Um token é aceito até 2 minutos e 15 segundos depois de emitido        |
| Chaves do Keycloak guardadas pela API | 5 minutos   | Sem o Keycloak, a API responde 503 quando elas vencem                  |
| Interação da pessoa                   | 30 minutos  | Aviso aos 28 minutos; aos 30, a sessão termina nas telas e no Keycloak |
| Sessão do Keycloak sem uso            | 30 minutos  | Segunda barreira: conta da última renovação de token                   |
| Sessão do Keycloak no total           | 10 horas    | Encerra a sessão mesmo com uso; a renovação seguinte pede nova entrada |

**Token depois da saída.** A API confere o token sem consultar o Keycloak a cada chamada. As telas descartam o token ao sair, mas uma cópia dele continua aceita até o fim da validade efetiva, que são os 2 minutos mais a tolerância, contados da emissão.

**Keycloak fora do ar.** Uma aba aberta continua com o token que tem, até a próxima renovação. Como ela falha, a aba encerra a própria sessão, cerca de 30 segundos antes de o token vencer. A API pode parar antes disso: quando as chaves guardadas vencem, ela responde 503, e as telas dizem que não conseguiram carregar, sem encerrar a sessão. Uma chamada sem token continua recebendo 401. Quando o Keycloak volta, a entrada e a API voltam a funcionar sem reiniciar o gateway nem o serviço.

**Inatividade.** As telas contam a interação da pessoa (ponteiro, toque, teclado, roda do mouse e a volta à aba) em conjunto, em todas as abas do navegador; renovações e chamadas à API não contam. Aos 28 minutos sem interação, todas as abas mostram "Sua sessão vai terminar", com o tempo que falta e as ações **Continuar conectado** e **Sair agora**; enquanto o aviso aparece, só continuar conta. Aos 30 minutos, as telas param de renovar o token, uma das abas encerra a sessão no Keycloak e todas vão à página de acesso com "Sua sessão terminou depois de 30 minutos sem uso. Entre de novo para continuar.". Um computador que acorda depois do limite encerra a sessão logo ao acordar, sem renovar: a interação que vem depois do limite não traz a sessão de volta, e recarregar ou abrir outra aba também não. Enquanto o fim está a caminho, nenhuma chamada das telas leva o token, mesmo um ainda válido, e nenhuma tela abre com uma renovação que termine depois do limite. Uma resposta do Keycloak que chega depois do fim é descartada: a aba não volta com a conta anterior quando alguém entra em outra. Esse bloqueio é das telas: um token copiado antes do fim continua aceito pela API até o fim da validade, como na saída. Se o Keycloak não responder nessa hora, a sessão dele dura até cerca de 32 minutos depois da última renovação, sem que este navegador a restaure. As regras e os limites estão no registro [0015](adr/0015-fim-da-sessao-por-inatividade.md).

## Contas de demonstração e ambientes

As quatro contas do realm (`admin`, `atendente`, `estoquista` e `financeiro`) usam pessoas e dados fictícios, e as senhas estão no próprio arquivo do realm, para quem roda o projeto na própria máquina. Por isso:

- essas senhas valem só para o ambiente local. Uma conta compartilhada, com senha conhecida, não protege nada: quem tem a senha vê e altera o mesmo que qualquer outra pessoa com ela;
- o console de administração do Keycloak não tem conta no repositório. Quem precisa dele cria `keycloak/.env.admin`, ignorado pelo Git (veja [`keycloak/README.md`](../keycloak/README.md)).

Fora do computador de quem desenvolve, são dois ambientes diferentes:

- **Demonstração pública.** Todos entram com as mesmas quatro contas, e a página de acesso mostra o usuário e a senha de cada perfil. Os dados são inventados, um visitante vê o que o outro fez, e tudo volta ao início todo dia às 3h. Um aviso, na página de acesso e no cadastro de clientes, pede dados fictícios, e o cadastro oferece um botão que os inventa. As decisões e os riscos aceitos estão no registro [0039](adr/0039-demonstracao-publica.md).
- **Ambiente real.** As contas são pessoais, criadas por quem administra o ambiente, fora do repositório, com senha forte e, de preferência, um segundo fator. O realm sai do arquivo de demonstração, as senhas e os segredos ficam num cofre, e tudo passa por HTTPS: o perfil `production` do serviço recusa emissor e origens sem HTTPS e envia o HSTS, e o Keycloak sobe em modo de produção, com banco próprio e nome de host fixo.

O código do serviço é organizado em camadas: `api` (entrada HTTP), `domain` (regras e acesso ao banco) e `core` (configuração e apoio técnico), mais `infrastructure` (os adaptadores do RabbitMQ e das chamadas a outros serviços). Um teste de arquitetura confere as regras entre elas a cada build.

O código Java segue o Spring Java Format: `./mvnw spring-javaformat:apply` formata os arquivos, e o build recusa código fora do formato.
