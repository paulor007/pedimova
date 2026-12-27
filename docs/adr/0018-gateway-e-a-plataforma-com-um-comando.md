# 0018. Gateway e a plataforma com um comando

- Situação: Aceita
- Data: 2026-12-27
- Complementa o registro [0004](0004-base-do-backend.md), que reservou a porta 8080 para o gateway, e cumpre o que o [0013](0013-frontend-sobre-a-api-de-cadastros.md) deixou para ele: o repasse de `/api`.
- Complementado pelo registro [0019](0019-token-conferido-no-gateway.md): o item 3 deixou de valer, porque o gateway passou a conferir o token.

## Contexto

Para ver a plataforma funcionando era preciso ter Java e Node.js, subir dois contêineres, iniciar o serviço num terminal e as telas em outro. As telas chamavam o serviço de cadastros direto, por um repasse do Vite que só existe em desenvolvimento.

Os próximos serviços (estoque, pedidos, pagamentos) teriam, cada um, uma porta e um endereço que as telas precisariam conhecer. E o serviço atendia em todas as interfaces do computador, alcançável por outras máquinas da rede sem necessidade.

Havia também um cuidado com dados pessoais. O serviço já não escreve o CPF no próprio log, mas o PostgreSQL escreve no dele: ao recusar uma gravação, ele registra a linha recusada inteira.

## Decisão

1. **Um gateway é a porta única da API.** `backend/gateway` é um projeto Maven próprio, com Spring Cloud Gateway na variante sobre Spring MVC, a mesma pilha do serviço de cadastros, e threads virtuais. Atende na porta 8080.
2. **Só passa o que está na lista.** `/api/products/**` e `/api/customers/**` vão para o serviço de cadastros, sem o `/api`. Qualquer outro endereço responde 404 sem chegar a um serviço, inclusive a verificação de saúde e a descrição da API. Um caminho com `.` ou `..` também: ele poderia ser uma rota no gateway e outra coisa no serviço.
3. **O gateway não confere o token.** Ele passa `Authorization` adiante, e cada serviço confere o token e o perfil (registro 0014). Conferir também na entrada é a atividade E2.2.
4. **O gateway diz ao serviço o endereço que a pessoa usou.** Ele escreve os cabeçalhos `X-Forwarded-*` e joga fora os que vierem de fora. O serviço só acredita neles quando está atrás do gateway, no Compose e no perfil `production`: é o que faz o `Location` de um cadastro novo sair com o endereço público e o `/api`.
5. **Um serviço que não responde vira uma resposta clara.** Sem conexão, 503; sem resposta em 10 segundos, 504; as duas em RFC 9457 e antes dos 15 segundos em que as telas desistem. O gateway nunca repete uma chamada sozinho, porque uma gravação poderia acontecer duas vezes. O log diz o serviço e o tipo da falha, sem o endereço da chamada, que pode levar um CPF na busca.
6. **As telas são arquivos servidos pelo nginx**, em `localhost:5173`, o endereço que o Keycloak já aceita. O nginx repassa `/api` ao gateway, pela mesma origem, e o log dele guarda o caminho sem a busca. As telas não podem ser abertas dentro da página de outro site. O nginx procura o endereço do gateway de novo a cada 2 segundos: um gateway recriado muda de endereço na rede dos contêineres.
7. **`docker compose up -d --build --wait` constrói e sobe tudo.** Só o Docker é necessário. Cada parte espera a anterior estar **pronta**, e não só iniciada: a prontidão do serviço de cadastros inclui o banco, e a do gateway não inclui os serviços, porque ele continua útil para os outros quando um cai.
8. **Só as portas necessárias saem dos contêineres, e só em `127.0.0.1`:** telas (5173), gateway (8080), Keycloak (8180) e banco (5433). O serviço de cadastros não publica porta. Rodando direto no computador, o serviço e o gateway também atendem só em `127.0.0.1`.
9. **As imagens rodam sem administrador**, com uma conta que não altera os próprios arquivos. Um único `Dockerfile` serve a todos os serviços Java.
10. **O PostgreSQL registra o erro sem a linha, a instrução nem os parâmetros** (`log_error_verbosity=terse`, `log_min_error_statement=panic` e os limites de parâmetros em zero). O nome da restrição continua no log.
11. **A integração contínua sobe a plataforma inteira** com o mesmo comando do README e roda sobre ela os testes de ponta a ponta no Chromium, inclusive um que procura dados pessoais no log de cada contêiner.

## Consequências

- Quem baixa o projeto o vê funcionando com um comando, sem instalar Java nem Node.js. A primeira construção baixa as dependências e leva alguns minutos.
- Um serviço novo entra com uma rota no gateway e um bloco no `compose.yaml`; as telas continuam chamando `/api`.
- Uma rota nova da API precisa ser acrescentada ao gateway, ou responde 404. É de propósito.
- Cada chamada passa por mais um processo, e o gateway parado para a API inteira. Uma segunda cópia dele só fará sentido num ambiente publicado.
- Um 504 não diz se a gravação aconteceu. As telas já tratam uma falha assim como resultado desconhecido, e a versão no `If-Match` impede gravar duas vezes a mesma alteração.
- As telas em contêiner e o `npm run dev` usam o mesmo endereço: um de cada vez.
- Um erro do banco precisa ser investigado pelo nome da restrição, porque o log não mostra mais a instrução.
- Os trabalhos **Gateway** e **Platform** da integração contínua são exigidos pelo ruleset desde 2026-12-27 (registro [0005](0005-publicacao-por-pull-request.md)).

## Alternativas consideradas

- **Só o nginx na frente dos serviços.** Bastaria para repassar chamadas. O gateway entra porque a E2.2 confere o token nele, na mesma linguagem e com os mesmos testes dos serviços.
- **Spring Cloud Gateway reativo (WebFlux).** É a variante mais antiga. Traria um segundo modelo de programação sem ganho neste tamanho: as threads virtuais resolvem a espera.
- **As telas servidas pelo próprio gateway.** Um contêiner a menos, mas cada mudança de tela reconstruiria o gateway.
- **Publicar a porta 8081 para consultar o Swagger.** A descrição da API está em `contracts`, e quem desenvolve o serviço o roda direto no computador.
- **Imagens feitas pelo plugin do Spring Boot (Buildpacks).** Dispensam o `Dockerfile`, mas pedem Java no computador para construir.
