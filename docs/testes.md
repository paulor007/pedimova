# Scripts e testes

| Comando                | Finalidade                                       |
| ---------------------- | ------------------------------------------------ |
| `npm run dev`          | Inicia o servidor de desenvolvimento             |
| `npm run build`        | Verifica os tipos e gera a versão de produção    |
| `npm run preview`      | Executa a prévia da versão de produção           |
| `npm run lint`         | Analisa o código com ESLint                      |
| `npm run format`       | Formata o projeto com Prettier                   |
| `npm run format:check` | Verifica a formatação sem modificar os arquivos  |
| `npm test`             | Executa os testes uma vez, no Node e no Chromium |
| `npm run test:watch`   | Executa os testes a cada arquivo salvo           |
| `npm run api:types`    | Gera os tipos da API a partir de `contracts`     |
| `npm run api:types:check` | Confere se os tipos da API estão em dia       |
| `npm run e2e`          | Executa o teste de ponta a ponta dos cadastros   |
| `npm run e2e:estoque`  | Executa o teste de ponta a ponta do estoque      |
| `npm run e2e:pedidos`  | Executa o teste de ponta a ponta dos pedidos     |
| `npm run e2e:pagamentos` | Executa o teste de ponta a ponta dos pagamentos |
| `npm run e2e:entregas` | Executa o teste de ponta a ponta da entrega      |
| `npm run e2e:notificacoes` | Executa o teste de ponta a ponta dos e-mails   |
| `npm run e2e:painel`   | Executa o teste de ponta a ponta do Painel       |
| `npm run e2e:eventos`  | Executa o teste de ponta a ponta dos eventos     |
| `npm run e2e:monitoramento` | Executa o teste de ponta a ponta do monitoramento |
| `npm run e2e:laboratorio` | Executa o teste de ponta a ponta do laboratório |
| `npm run e2e:acesso`   | Executa o teste de ponta a ponta do acesso       |
| `npm run e2e:inatividade` | Executa o teste de ponta a ponta da inatividade |
| `npm run e2e:acessibilidade` | Executa o teste de ponta a ponta da acessibilidade |
| `npm run e2e:plataforma` | Executa o teste de ponta a ponta da plataforma no Docker |
| `npm run e2e:producao` | Executa o teste de ponta a ponta do ambiente de produção |
| `npm run e2e:demonstracao` | Executa o teste de ponta a ponta da demonstração pública |

Para rodar os testes de componentes em outros navegadores, instale-os com `npx playwright install firefox webkit` e indique quais usar: `TEST_BROWSERS=firefox,webkit npx vitest run --project browser`.

Os testes de ponta a ponta usam o Chromium, o Firefox e o WebKit sobre a plataforma inteira, entrando com as contas do realm. A CI roda no Chromium os da plataforma, dos cadastros, do estoque, dos pedidos, dos pagamentos, da entrega, dos e-mails, do Painel, dos eventos, do monitoramento, do laboratório, do acesso, da inatividade, da acessibilidade e, noutra pilha, da produção e da demonstração pública. Eles criam registros e param partes da plataforma: rode-os numa pilha descartável, com outro nome de projeto, e com a de costume parada, porque as portas são as mesmas:

```bash
docker compose stop
docker compose -p pedimova-e2e up -d --build --wait
cd frontend
E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:plataforma
E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:estoque
E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:pedidos
E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:pagamentos
E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:entregas
E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:notificacoes
E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:painel
E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:eventos
E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:monitoramento
E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:laboratorio
npm run e2e
npm run e2e:acesso
npm run e2e:inatividade
npm run e2e:acessibilidade
docker compose -p pedimova-e2e down -v
```

O `npm run e2e:producao` e o `npm run e2e:demonstracao` são à parte: rodam sobre a pilha de produção, e o [guia da produção](../production/README.md#experimentar-neste-computador) diz como.

- `e2e/plataforma.e2e.ts` prova o que o comando único sobe: cada parte pronta, só as portas previstas e só neste computador, o caminho das telas ao serviço, o que o gateway não abre, o que o servidor das telas comprime e adianta, o serviço que para e volta, as métricas de cada programa no Grafana, e nenhum dado pessoal nelas nem no log de nenhum contêiner. Ele só roda com o nome da pilha em `E2E_COMPOSE_PROJECT`.
- `e2e/masterdata.e2e.ts` usa as telas de produtos e de clientes, do cadastro à volta para a lista com os filtros, à pergunta antes de sair sem salvar, ao menu de ações e à exclusão definitiva. Com `E2E_DB_CONTAINER`, o nome do contêiner do PostgreSQL, prova também que um cadastro já usado não sai e que a exclusão fica registrada. O que se copia vai à área de transferência do Chromium e, no Firefox e no WebKit, a uma de teste. Cada execução cria registros próprios, por isso ele precisa de um banco descartável, nunca o banco do Compose com dados que importam.
- `e2e/estoque.e2e.ts` prova o estoque: o produto que chega sozinho e acompanha o cadastro, os ajustes com o nome de quem fez, o disponível que não fica abaixo de zero nem com saídas simultâneas, o pedido repetido que vale uma vez, a matriz de perfis, o produto com movimentação que não pode ser excluído e a rota interna que o gateway não abre. Para o serviço de cadastros, o RabbitMQ, o banco do estoque e o próprio estoque, um de cada vez, e confere que nada se perde nem é gravado pela metade. Também só roda com o nome da pilha em `E2E_COMPOSE_PROJECT`.
- `e2e/pedidos.e2e.ts` prova os pedidos: a criação com o preço do dia, o cliente e os produtos marcados como usados, a mesma criação pedida várias vezes juntas, a matriz de perfis, a reserva de todos os itens ou de nenhum, as últimas unidades disputadas por vários pedidos, o cancelamento que devolve as unidades uma vez e o rastro de um pedido por todos os serviços, sem dados do cliente. Para o serviço de cadastros, o de estoque, o RabbitMQ e o Jaeger, um de cada vez. Também só roda com o nome da pilha em `E2E_COMPOSE_PROJECT`.
- `e2e/pagamentos.e2e.ts` prova os pagamentos: o PIX pago, vencido, pago no último instante e pago tarde demais; o cartão aprovado e o recusado, sem o número em nenhum banco nem log; a mesma cobrança pedida várias vezes juntas; as confirmações repetidas; o cancelamento com e sem estorno; o provedor que não responde, por um momento e por dez minutos; e a matriz de perfis. Para o provedor, o serviço de pagamentos e o RabbitMQ, um de cada vez, e adianta os prazos no banco dos pagamentos. Também só roda com o nome da pilha em `E2E_COMPOSE_PROJECT`.
- `e2e/entregas.e2e.ts` prova a entrega: um pedido pago separado, enviado e entregue, um passo de cada vez, as unidades que saem do estoque uma vez só, o envio e o cancelamento pedidos no mesmo instante e a matriz de perfis. Para o serviço de estoque e o RabbitMQ, um de cada vez. Também só roda com o nome da pilha em `E2E_COMPOSE_PROJECT`.
- `e2e/notificacoes.e2e.ts` prova os e-mails: um em cada etapa, para o endereço do cliente e uma vez só, o que o cancelamento diz do dinheiro, o registro no pedido, que os quatro perfis leem, e nenhum dado do cliente nos logs nem no banco das notificações. Para o servidor de e-mail, o serviço de notificações e o RabbitMQ, um de cada vez, e adianta a contagem das tentativas no banco para ver a última. Também só roda com o nome da pilha em `E2E_COMPOSE_PROJECT`.
- `e2e/painel.e2e.ts` prova o Painel: os indicadores de um cliente contados um a um, os mesmos números na tela e no serviço, um pedido novo que aparece sem recarregar, a lista que abre com tantos pedidos quantos a barra diz, a cobrança PIX perto de expirar, o produto abaixo do mínimo e o que cada perfil vê. Para os serviços de pagamentos e de estoque, um de cada vez. Também só roda com o nome da pilha em `E2E_COMPOSE_PROJECT`.
- `e2e/eventos.e2e.ts` prova a trilha: cada evento de um pedido, do começo à entrega, e quem já o tratou, o rastro de cada um no Jaeger, nenhum dado do cliente no banco da trilha nem nos logs, uma mensagem com falha que volta ao serviço e outra que é descartada, e só o Administrador com acesso. Para o servidor de e-mail, o serviço de operações e o RabbitMQ, um de cada vez, e adianta a contagem das tentativas no banco das notificações. Também só roda com o nome da pilha em `E2E_COMPOSE_PROJECT`.
- `e2e/monitoramento.e2e.ts` prova o monitoramento: cada serviço, circuito e fila como estão de verdade, a tela que muda sozinha quando um serviço cai e volta, o circuito que abre, testa a volta e fecha, e só o Administrador com acesso. Para o serviço de notificações, o provedor simulado, o Prometheus, o RabbitMQ e o serviço de estoque, um de cada vez. Também só roda com o nome da pilha em `E2E_COMPOSE_PROJECT`.
- `e2e/laboratorio.e2e.ts` prova o laboratório, com duas sessões e pedidos comuns ao mesmo tempo: cada falha só atinge os pedidos da sessão que a ligou, o circuito dela abre sozinho, tudo volta quando a falha se desliga, o código da sessão não abre nada, são cinco vagas, e só quem provocou uma mensagem com falha decide sobre ela. Não para nenhum contêiner. Espera o prazo de 2 minutos de um PIX de verdade. Também só roda com o nome da pilha em `E2E_COMPOSE_PROJECT`.
- `e2e/acesso.e2e.ts` prova o acesso: a página de entrada de cada perfil e a entrada nos quatro, a senha errada, o endereço direto sem sessão, a conta sem o perfil escolhido, o perfil sem permissão na tela e na API, os dados do navegador alterados, a recarga, a saída e a API com tokens reais, inválidos e de outro destino. Com `E2E_KEYCLOAK_ADMIN_PASSWORD` (a senha da conta do console do Keycloak, cujo usuário vai em `E2E_KEYCLOAK_ADMIN_USER` quando não é `admin`), prova também o bloqueio depois de senhas erradas e a sessão encerrada pelo Keycloak com as telas abertas; com `E2E_KEYCLOAK_CONTAINER` (o nome do contêiner), para e sobe o Keycloak para provar que ninguém entra sem ele. Essas três provas mudam o realm por um momento: rode-as num Keycloak descartável.
- `e2e/inatividade.e2e.ts` prova o fim da sessão depois de 30 minutos sem interação, com o relógio do navegador adiantado pelo próprio teste: duas abas, o aviso aos 28 minutos, continuar numa aba, o fim em todas e no Keycloak, o computador que acorda além do limite, a recarga que não restaura a sessão, a chamada sem token enquanto o fim está a caminho, a tela que não abre com uma renovação terminada depois do limite, a recarga pouco antes do limite que não pede a sessão depois dele, a renovação que chega depois do fim e não reabre a conta anterior e o fim que não espera por um formulário com alterações não salvas. Ele responde às chamadas da API por conta própria e precisa só das telas e do Keycloak.
- `e2e/acessibilidade.e2e.ts` prova que, no celular, tudo o que se toca tem 44 px, que o teclado percorre as telas com o foco à vista, na ida e na volta, e que o nome de cada página que abre é dito a quem não a vê. No WebKit, o teclado não é testado: ali, como no Safari, a tecla Tab passa só pelos campos.
- `e2e/producao.e2e.ts` prova o ambiente de produção: uma porta só para fora, com HTTPS, o que é de dentro sem caminho a partir dela, cada senha do código com um segredo no lugar, nenhuma senha de desenvolvimento que ainda abra algo, nenhum segredo nos logs nem no que o Docker conta, uma conta que ninguém muda por dentro, os quatro perfis pelo endereço público, o laboratório e um pedido do cadastro à entrega. Para as telas por um momento e refaz o Keycloak. `E2E_SECRETS` é a pasta dos segredos da pilha.
- `e2e/demonstracao.e2e.ts` prova a demonstração pública: o usuário e a senha de cada perfil à vista e o botão que os preenche, a conta que não se tranca com senhas erradas, o cliente inventado, o limite de pedidos por visitante, os rastros e as métricas abertos só para leitura e sem dados pessoais, o mês de dados com as datas, o estoque e os pagamentos coerentes, e a recriação, que devolve tudo ao começo sem trocar o certificado. Roda sobre a pilha de produção com a camada da demonstração, e **apaga os dados dela**.

`E2E_APP_URL` e `E2E_API_URL` indicam outros endereços das telas e da API (por padrão, `http://localhost:5173` e `http://127.0.0.1:8080/api`), `E2E_AUTH_URL` indica outro Keycloak (por padrão, `http://localhost:8180/realms/pedimova`), `E2E_PROVIDER_URL`, outro provedor simulado (por padrão, `http://127.0.0.1:8085`), `E2E_MAIL_URL`, outra caixa de teste (por padrão, `http://localhost:8025`), `E2E_TRACES_URL`, outro Jaeger (por padrão, `http://localhost:16686`), `E2E_METRICS_URL` e `E2E_GRAFANA_URL`, outro Prometheus e outro Grafana (por padrão, `http://127.0.0.1:9090` e `http://127.0.0.1:3000`), `E2E_BROWSERS` escolhe os navegadores (por padrão, os três) e `E2E_SCREENSHOTS`, uma pasta, guarda uma captura de cada passo.
