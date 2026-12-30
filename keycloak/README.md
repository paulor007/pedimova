# Keycloak da Pedimova

O provedor de identidade da plataforma (ADR 0014). Ele mostra a página de entrada, guarda as senhas e diz o perfil de cada conta. A aplicação não tem código próprio de autenticação.

| Pasta                   | Conteúdo                                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------------ |
| `realm/`                | O realm `pedimova`: os quatro perfis, o cliente `pedimova-web` das telas, os clientes `inventory-service` e `order-service` dos serviços de estoque e de pedidos, as contas de demonstração e as regras de acesso |
| `themes/pedimova/login` | O tema da página de entrada, com a identidade visual da Pedimova                                              |

## Subir

```powershell
docker compose up -d keycloak
```

O Keycloak responde em http://localhost:8180, somente neste computador. Cada contêiner novo importa o realm do arquivo, com as quatro contas de demonstração. Recriar o contêiner (`docker compose up -d --force-recreate keycloak`) devolve o realm ao estado do arquivo, com os bloqueios por tentativas zerados.

## Contas de demonstração

As quatro contas são locais e fictícias; servem apenas para entrar na aplicação neste computador. Os usuários e as senhas estão em `realm/pedimova-realm.json`, no campo `credentials` de cada conta: a senha é o que vem depois dos dois-pontos em `${NOME:senha}`.

| Usuário      | Pessoa fictícia | Perfil         | Papel no realm |
| ------------ | --------------- | -------------- | -------------- |
| `admin`      | Marina Duarte   | Administrador  | `ADMIN`        |
| `atendente`  | Rafael Lima     | Atendente      | `ATTENDANT`    |
| `estoquista` | Joana Ribeiro   | Estoquista     | `STOCK_CLERK`  |
| `financeiro` | Carlos Mendes   | Financeiro     | `FINANCE`      |

A conta `admin` é a do perfil Administrador da Pedimova, não a do console do Keycloak: ela não administra o Keycloak.

Cada conta tem um único perfil, que é uma regra da plataforma: uma conta com dois perfis não entra nas telas, e a API não lhe concede nada. Um teste das telas (`frontend/src/auth/realmAccounts.test.ts`) confere as contas deste arquivo.

## Console de administração

Por padrão não existe conta no console. Para criar uma, salve o arquivo `keycloak/.env.admin`, que fica fora do Git, com uma senha escolhida por você, e recrie o contêiner:

```
KC_BOOTSTRAP_ADMIN_USERNAME=admin
KC_BOOTSTRAP_ADMIN_PASSWORD=<uma senha sua>
```

```powershell
docker compose up -d --force-recreate keycloak
```

O console fica em http://localhost:8180/admin. Essa conta é temporária e local; a aplicação nunca a usa.

## O que o realm garante

- **Fluxo de entrada:** o cliente das telas, `pedimova-web`, aceita só o código de autorização com PKCE S256. Ele é público, sem segredo no navegador; os endereços de retorno e de saída aceitos são somente os da aplicação. O cliente `admin-cli`, que o Keycloak cria em todo realm para receber usuário e senha direto, está no arquivo só para ficar desligado. O console de administração não depende dele: usa o realm `master`.
- **Senhas:** ficam no Keycloak, que guarda apenas o hash. Usuário ou senha errados recebem a mesma mensagem, sem dizer qual dos dois errou.
- **Tentativas:** depois de 5 senhas erradas, a conta espera 1 minuto antes de tentar de novo; a espera cresce até 15 minutos.
- **Sessão:** o token de acesso vale 2 minutos e é renovado em segundo plano enquanto a pessoa usa a plataforma. Cada renovação troca o token de renovação, e o anterior deixa de valer. Os limites da sessão estão em [Limites da sessão](#limites-da-sessão).
- **Tokens:** o token de acesso leva o papel da conta em `realm_access.roles` e, na audiência, os serviços de cadastros, de estoque, de pedidos, de pagamentos, de notificações e de operações (`pedimova-masterdata`, `pedimova-inventory`, `pedimova-orders`, `pedimova-payments`, `pedimova-notifications` e `pedimova-ops`); não leva e-mail. O token de identidade leva os perfis em `perfis`, para as telas.
- **Contas que só o arquivo muda:** o Keycloak permite que quem entrou peça uma página para trocar a senha, os dados ou os dispositivos da conta, pelo próprio endereço da entrada. As contas de demonstração são de todos, então o realm declara essas ações desligadas, em `requiredActions`.
- **Identidade de serviço:** quem chama o serviço de cadastros por dentro tem uma identidade própria. O de estoque registra o uso de um produto com o cliente `inventory-service` e o papel `RECORD_USE` (registro [0020](../docs/adr/0020-servico-de-estoque.md)); o de pedidos confirma o cliente e os produtos de um pedido novo com o cliente `order-service` e o papel `ORDER_RECORDS` (registro [0022](../docs/adr/0022-servico-de-pedidos.md)). Cada um só obtém token com o próprio segredo, sem página de entrada; o token vale só para o serviço de cadastros e só leva o papel dele, que nenhuma pessoa tem. Os segredos no arquivo do realm são de desenvolvimento.
- **Página de entrada:** sem cadastro, sem recuperação de senha e sem "lembrar de mim". A política de segurança de conteúdo não permite scripts externos nem inline.
- **Registros:** os eventos de entrada, saída e erro ficam no Keycloak por 7 dias e não vão para o log do contêiner, que não registra usuários nem endereços.

## Limites da sessão

| Configuração do realm   | Valor               | Efeito                                                                   |
| ----------------------- | ------------------- | ------------------------------------------------------------------------ |
| `accessTokenLifespan`   | 120 s (2 minutos)   | Validade nominal do token de acesso; a API aceita até 15 segundos a mais |
| `ssoSessionIdleTimeout` | 1800 s (30 minutos) | Encerra a sessão do Keycloak 30 minutos depois do último uso             |
| `ssoSessionMaxLifespan` | 36000 s (10 horas)  | Encerra a sessão do Keycloak 10 horas depois da entrada, mesmo com uso   |

**O limite de 30 minutos do Keycloak é a segunda barreira.** Para o Keycloak, renovar um token já é uso. Quem mede a interação da pessoa são as telas: depois de 30 minutos sem interação, elas param de renovar e encerram a sessão também no Keycloak (registro [0015](../docs/adr/0015-fim-da-sessao-por-inatividade.md)). Se o Keycloak não responder nessa hora, ele encerra a sessão sozinho até cerca de 32 minutos depois da última renovação.

**A sessão do Keycloak não é a das telas.** Sair encerra as duas, e o fim por inatividade também. Quando uma renovação falha, a aba encerra só a própria sessão; se a do Keycloak continuar aberta, outra aba do mesmo navegador entra sem pedir a senha, a menos que já tenham passado 30 minutos sem interação.

**Com o Keycloak parado**, ninguém entra nem renova a sessão. A API confere os tokens já emitidos com as chaves que guarda por 5 minutos e, quando elas vencem, responde 503. Parar e iniciar o contêiner (`docker compose stop keycloak` e `docker compose start keycloak`) mantém as sessões do Keycloak que estavam abertas.

O comportamento completo, com os prazos da API e das telas, está em [Sessão e tokens](../docs/acesso-e-seguranca.md#sessão-e-tokens), no README principal.

## Produção

O que está acima é o ambiente de desenvolvimento: `start-dev`, HTTP, banco embutido no contêiner e contas com senhas conhecidas. Em produção (registro [0037](../docs/adr/0037-ambiente-de-producao.md)), o [`Dockerfile`](Dockerfile) desta pasta faz uma imagem com o tema e o realm, e o [`production.sh`](production.sh) a inicia:

- **modo de produção (`start`)**, com o endereço público fixo em HTTPS, que é também o emissor dos tokens, e com um banco PostgreSQL próprio;
- **o mesmo arquivo de realm**, em que cada senha e segredo é um nome com um valor de desenvolvimento, como `${PEDIMOVA_ADMIN_PASSWORD:…}`. Em produção, o valor vem dos arquivos de segredo, e o servidor não inicia se faltar um;
- **o realm é lido uma vez**, enquanto o banco está vazio. Depois disso, contas, sessões e bloqueios ficam no banco, e mudar o arquivo não muda nada;
- **sem conta no console de administração**, que também não tem caminho a partir da Internet. Quem precisar dele cria uma conta temporária no servidor, com `kc.sh bootstrap-admin user`.

A separação entre a demonstração pública e um ambiente real está descrita no README principal.
