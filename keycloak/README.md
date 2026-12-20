# Keycloak da Pedimova

O provedor de identidade da plataforma (ADR 0014). Ele mostra a página de entrada, guarda as senhas e diz o perfil de cada conta. A aplicação não tem código próprio de autenticação.

| Pasta                   | Conteúdo                                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------------ |
| `realm/`                | O realm `pedimova`: os quatro perfis, o cliente `pedimova-web`, as contas de demonstração e as regras de acesso |
| `themes/pedimova/login` | O tema da página de entrada, com a identidade visual da Pedimova                                              |

## Subir

```powershell
docker compose up -d keycloak
```

O Keycloak responde em http://localhost:8180, somente neste computador. Cada contêiner novo importa o realm do arquivo, com as quatro contas de demonstração. Recriar o contêiner (`docker compose up -d --force-recreate keycloak`) devolve o realm ao estado do arquivo, com os bloqueios por tentativas zerados.

## Contas de demonstração

As quatro contas são locais e fictícias; servem apenas para entrar na aplicação neste computador. Os usuários e as senhas estão em `realm/pedimova-realm.json`, no campo `credentials` de cada conta.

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

- **Fluxo de entrada:** o cliente das telas, `pedimova-web`, aceita só o código de autorização com PKCE S256. Ele é público, sem segredo no navegador; os endereços de retorno e de saída aceitos são somente os da aplicação. O cliente `admin-cli`, que o Keycloak cria em todo realm, ainda aceita usuário e senha direto; a API recusa os tokens dele (item N3 das [pendências](../docs/pendencias-do-acesso.md)).
- **Senhas:** ficam no Keycloak, que guarda apenas o hash. Usuário ou senha errados recebem a mesma mensagem, sem dizer qual dos dois errou.
- **Tentativas:** depois de 5 senhas erradas, a conta espera 1 minuto antes de tentar de novo; a espera cresce até 15 minutos.
- **Sessão:** o token de acesso vale 5 minutos e é renovado em segundo plano. Cada renovação troca o token de renovação, e o anterior deixa de valer. Os limites da sessão estão em [Limites da sessão](#limites-da-sessão).
- **Tokens:** o token de acesso leva o papel da conta em `realm_access.roles` e o serviço de cadastros na audiência (`pedimova-masterdata`); não leva e-mail. O token de identidade leva os perfis em `perfis`, para as telas.
- **Página de entrada:** sem cadastro, sem recuperação de senha e sem "lembrar de mim". A política de segurança de conteúdo não permite scripts externos nem inline.
- **Registros:** os eventos de entrada, saída e erro ficam no Keycloak por 7 dias e não vão para o log do contêiner, que não registra usuários nem endereços.

## Limites da sessão

| Configuração do realm   | Valor               | Efeito                                                                   |
| ----------------------- | ------------------- | ------------------------------------------------------------------------ |
| `accessTokenLifespan`   | 300 s (5 minutos)   | Validade nominal do token de acesso; a API aceita até 60 segundos a mais |
| `ssoSessionIdleTimeout` | 1800 s (30 minutos) | Encerra a sessão do Keycloak 30 minutos depois do último uso             |
| `ssoSessionMaxLifespan` | 36000 s (10 horas)  | Encerra a sessão do Keycloak 10 horas depois da entrada, mesmo com uso   |

**O limite de 30 minutos não mede a interação da pessoa.** Para o Keycloak, renovar um token já é uso, e cada aba aberta renova o seu sozinha. Por isso, enquanto uma aba aberta renovar, a sessão só termina pela saída ou pelo limite de 10 horas. A expiração por falta de interação ainda não foi implementada: é a AS.2, descrita nas [pendências do acesso](../docs/pendencias-do-acesso.md).

**A sessão do Keycloak não é a das telas.** Sair encerra as duas. Quando uma renovação falha, a aba encerra só a própria sessão; se a do Keycloak continuar aberta, outra aba do mesmo navegador entra sem pedir a senha.

**Com o Keycloak parado**, ninguém entra nem renova a sessão. A API confere os tokens já emitidos com as chaves que guarda por 5 minutos e, quando elas vencem, responde 503. Parar e iniciar o contêiner (`docker compose stop keycloak` e `docker compose start keycloak`) mantém as sessões do Keycloak que estavam abertas.

O comportamento completo, com os prazos da API e das telas, está em [Sessão e tokens](../README.md#sessão-e-tokens), no README principal.

## Produção

Este realm é de desenvolvimento: `start-dev`, HTTP, banco embutido no contêiner e contas com senhas conhecidas. Um ambiente real usa `start` com HTTPS, um banco PostgreSQL próprio, outro realm sem as contas de demonstração e o endereço público da aplicação em `PEDIMOVA_APP_URL`. A separação entre a demonstração pública e o ambiente real está descrita no README principal.
