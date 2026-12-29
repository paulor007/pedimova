# 0013. Frontend sobre a API do serviço de cadastros

- Situação: Aceita
- Data: 2026-12-15
- Complementado pelo registro [0016](0016-sair-de-um-cadastro-sem-perder-trabalho.md), que leva os filtros da lista ao registro aberto e pergunta antes de sair com alterações não salvas.
- Complementado pelo registro [0030](0030-indicadores-do-painel.md): a quantidade de pedidos e o total comprado de cada cliente, do item 7, chegaram com o Painel.

## Contexto

Na E1.6 e na E1.7, as telas de produtos e de clientes (T07 a T10) deixam a demonstração e passam a ler e gravar no serviço de cadastros. O registro 0002 previa avaliar, nesta entrega, a geração dos tipos do frontend a partir da descrição OpenAPI. Os registros 0011 e 0012 deixaram para cá três pendências: os tipos de conteúdo e as respostas de erro na descrição, o campo responsável nos erros de leitura do JSON e a regra do documento descrita no contrato.

O frontend usa TypeScript 6, Vite 8 e React Router 8, e ainda não tem cliente HTTP nem endereço de API. O gateway, que será a porta única do frontend, só chega numa etapa posterior; hoje o serviço de cadastros responde na porta 8081.

## Decisão

1. **O serviço descreve o próprio contrato, e o arquivo do contrato fica no repositório.** `ApiDocumentation` completa o que o springdoc gera: `application/json` nas respostas, `application/problem+json` nos erros de cada rota (400, 404, 409, 412 e 428, conforme a rota), os cabeçalhos `ETag`, `Location`, `If-Match` e `If-None-Match`, a resposta 304, a regra do CPF e do CNPJ, inclusive o alfanumérico, com o padrão e a descrição dos dígitos, os campos obrigatórios das respostas e os limites de cada campo como a API os confere. O arquivo `contracts/masterdata-service.openapi.json` é escrito por um teste (`ApiDocumentationTests`, com `-Dopenapi.contract.update=true`) e o mesmo teste falha quando o arquivo e o código divergem.
2. **Um valor que o JSON não consegue ler aponta o campo.** O 400 de um corpo ilegível traz a lista `errors`, com o ponteiro do campo (RFC 6901, com os nomes escapados), a regra `Enum` (valor fora da lista, com os valores aceitos) ou `Type` (valor de outro tipo) e um detalhe que nunca repete o valor enviado. Um corpo que não é JSON continua sem a lista.
3. **Os tipos do frontend são gerados do contrato por um script do projeto.** `scripts/apiTypes.ts` gera `src/services/masterdataApi.ts`: as interfaces dos esquemas, as rotas com parâmetros, corpo e respostas, e os limites dos campos de entrada (`masterdataInputRules`), que os formulários usam. `npm run api:types` regenera, `npm run api:types:check` confere, e um teste do frontend falha quando o arquivo gerado não corresponde ao contrato. O gerador cobre o que o contrato usa e falha diante de uma construção que não conhece, em vez de gerar um tipo errado.
4. **O cliente HTTP usa o `fetch` do navegador.** `httpClient.ts` envia e recebe JSON, encerra a chamada depois de 15 segundos ou quando a tela desiste, e traduz cada resposta para os erros dos contratos:

   | Resposta                                       | Erro do contrato |
   | ---------------------------------------------- | ---------------- |
   | 400; 409 com `errors` (valor já usado)         | `INVALID`, com os campos |
   | 412, 428; 409 sem `errors` (gravação simultânea) | `OUTDATED`      |
   | 404                                            | `NOT_FOUND`      |
   | Qualquer outra resposta, ou nenhuma            | `UNAVAILABLE`    |

   A versão de um registro vai no `If-Match` como a ETag que a API deu (`"3"`).
5. **O frontend chama a API em `/api`, no próprio endereço.** Em desenvolvimento e na prévia, o Vite repassa `/api` para `PEDIMOVA_API_TARGET` (padrão `http://127.0.0.1:8081`), sem o prefixo. Uma build pode apontar outro endereço com `VITE_API_URL`. Quando o gateway chegar, ele assume o papel desse repasse.
6. **`browserServices()` continua o único ponto de troca (registro 0002).** Produtos e clientes vêm da API; as demais áreas continuam na demonstração, que só lê. Uma gravação na demonstração é recusada com uma mensagem, sem simular sucesso.
7. **O que a API não tem chega como `null`, e as telas não o mostram.** O disponível dos produtos vem com o estoque (E3); a quantidade de pedidos, o histórico e o total comprado dos clientes vêm com os pedidos (E4). A coluna ou a seção aparece quando o serviço tiver o dado, sem número inventado.
8. **Os formulários ajudam a preencher, e a API decide.** Os limites vêm de `masterdataInputRules`; os dígitos do CPF e do CNPJ usam o algoritmo que o frontend já tinha e que o backend repete (registro 0012). Os erros que a API devolve são colocados nos seus campos pelo ponteiro. Um formulário grava uma vez por vez. Diante de um 412, nada é gravado: a tela lê a versão atual, mostra o que a outra pessoa mudou e deixa a pessoa escolher entre usar a versão atual e manter as próprias alterações, caso em que os campos que ela não tocou recebem os valores atuais.
9. **A caixa de busca das listas guarda o texto e escreve o endereço depois de uma pausa de 300 ms.** No React Router 8, uma navegação termina depois das funções de carregamento; escrever o endereço a cada letra perdia letras digitadas depressa. Filtros, ordem e página continuam no endereço, que pode ser compartilhado, sobrevive a uma recarga e funciona com Voltar; as letras digitadas em sequência ocupam uma só entrada do histórico.
10. **As rotas ficam em `routes.ts`, separadas da criação do roteador em `router.ts`**, para que os testes usem as rotas reais, com permissões e títulos, num roteador em memória.
11. **Um teste de ponta a ponta roda as telas sobre a API e um PostgreSQL próprio.** `frontend/e2e/masterdata.e2e.ts` usa a biblioteca `playwright`, que o projeto já tinha para os testes de componente, e o executor de testes do Node, em Chromium, Firefox e WebKit. Ele confere também que as listas cabem na tela, sem rolagem lateral, em 1024, 1280 e 1440 pixels. Não entra na CI, porque precisa do serviço e do banco rodando; roda antes de cada entrega que mexa nessas telas.

## Consequências

- Mudar o contrato da API exige regenerar o arquivo do contrato e os tipos; a CI falha nos dois lados se um deles ficar para trás.
- As telas de produtos e de clientes precisam do serviço de cadastros rodando. Sem ele, mostram que não conseguiram carregar e oferecem Tentar de novo.
- Os testes das telas continuam usando um substituto do contrato escrito no próprio teste (registro 0002); o cliente HTTP e os serviços HTTP têm testes próprios com respostas simuladas da API.
- O gerador de tipos é código do projeto e precisa de manutenção quando o contrato passar a usar construções novas, como `oneOf`.
- As pendências da E1.6 nos registros 0011 e 0012 ficam resolvidas por este registro.

## Alternativas consideradas

- **openapi-typescript.** Descartada: a versão atual exige TypeScript 5 como dependência par, e o projeto usa o 6; traria também as bibliotecas de leitura de OpenAPI da Redocly para gerar o pouco que o projeto usa.
- **Geradores de cliente, como o OpenAPI Generator ou o Orval.** Descartados: geram um cliente inteiro, com o seu próprio tratamento de erros, que teria de ser adaptado aos erros dos contratos; o OpenAPI Generator ainda exige Java na máquina do frontend.
- **Uma biblioteca HTTP, como Axios ou Ky.** Descartada: o `fetch` com `AbortController` cobre tempo limite, cancelamento e JSON sem dependência nova.
- **Liberar CORS no serviço.** Descartada: o repasse do Vite mantém a mesma origem, e o gateway fará esse papel; o serviço não precisa conhecer o endereço do frontend.
- **Escrever os tipos à mão.** Descartada: o contrato e os tipos divergiriam sem que nada falhasse.
- **O executor `@playwright/test`.** Descartado por ora: seria uma dependência nova para um único teste; a biblioteca `playwright` e o executor do Node bastam.
