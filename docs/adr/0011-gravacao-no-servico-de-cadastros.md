# 0011. Gravação no serviço de cadastros

- Situação: Aceita
- Data: 2026-12-15

## Contexto

A tela de produto (T10) cria e altera produtos, e os ativa e desativa. Duas pessoas podem abrir o mesmo produto ao mesmo tempo: sem cuidado, quem salva por último apaga, sem saber, a mudança de quem salvou antes.

Os dados chegam de um formulário e precisam das mesmas regras da tabela (registro 0006), com uma resposta que diga à tela qual campo corrigir. E produtos e clientes com pedidos são desativados, nunca excluídos (regra RN17 da especificação): os pedidos continuam apontando para eles.

## Decisão

- **Criação em `POST /products`**, com 201, o endereço do produto em `Location`, a versão em `ETag` e o produto no corpo. Todo produto nasce ativo.
- **Alteração em `PUT /products/{id}`, com o produto inteiro**: o mesmo corpo e as mesmas regras da criação. A situação (ativo ou inativo) fica fora do corpo.
- **Regras de cada campo com Bean Validation**, iguais às da tabela, que continua com a última palavra. Um campo fora das regras responde 400, com a lista `errors`: o campo em `pointer` (`#/sku`), a regra em `code` (`Pattern`, `NotBlank`) e o texto em `detail`, sempre na mesma ordem.
- **Um número com casas decimais num campo inteiro é recusado** (`spring.jackson.deserialization.accept-float-as-int=false`). O Jackson cortaria a fração em silêncio: 25.90 enviado no lugar de 2590 viraria 25 centavos.
- **SKU único decidido pelo banco.** O serviço envia a gravação dentro do próprio método e traduz a violação de `product_sku_unique` em 409, com `errors` apontando `#/sku` e o código `Unique`, na criação e na alteração.
- **Controle de concorrência otimista pela versão do registro (`@Version`).** A versão vai no `ETag` como etiqueta forte (`"3"`) na consulta, na criação e na alteração. A alteração exige em `If-Match` uma única etiqueta forte, a da versão lida. É uma restrição deliberada do contrato da Pedimova, mais estrita que a RFC 9110, que admite uma lista de etiquetas e `*`: a tela altera a versão que leu, e nenhuma outra.
  - sem `If-Match`, ou com `*`, responde 428;
  - com uma etiqueta que não é de uma versão, como uma fraca (`W/"3"`), ou com mais de uma etiqueta, numa linha ou em várias, responde 412, antes de procurar o produto, mesmo que a versão atual esteja entre elas;
  - sobre uma versão que outra pessoa já alterou, responde 412;
  - quando duas alterações passam pela mesma versão no mesmo instante, o `@Version` recusa a segunda ao gravar, e ela responde 409, sem mudar o que a primeira gravou.
- **A consulta com `If-None-Match` responde 304**, sem corpo, quando a versão é a mesma. Nessa comparação, a etiqueta fraca vale, como manda a RFC 9110.
- **Os mesmos dados de novo não mudam a versão**: o Hibernate só grava o que mudou.
- **Ativação e desativação como um recurso à parte:** `PUT /products/{id}/active` ativa e `DELETE /products/{id}/active` desativa. Respondem 204, também quando o produto já está na situação pedida, que então não é gravado de novo, e 404 para um produto que não existe. Não pedem `If-Match`: o valor gravado é sempre o mesmo, seja qual for a versão. A resposta não traz `ETag`, porque ele descreveria `/active`, e não o produto; a tela lê o produto de novo.
- **Nenhum produto é excluído.** Não há rota que exclua um produto (`DELETE /products/{id}` responde 405), e um teste de arquitetura recusa qualquer chamada aos métodos `delete` que os repositórios herdam do Spring Data.
- **A ordem das respostas de uma alteração:** 400 para o corpo, 428 sem `If-Match`, 412 para uma etiqueta que não é de versão ou para mais de uma, 404 para o produto, 412 para a versão e 409 para o SKU ou a gravação simultânea.
- **Atualizações sem `RETURNING` no PostgreSQL.** O `updated_at` vem do banco, e o Hibernate 7.4 o lê de volta com `UPDATE ... RETURNING`. Quando a versão do `WHERE` não encontra a linha, ele falha com um erro genérico, que viraria 500. O dialeto `PostgreSQLDialectWithoutUpdateReturning`, em `core.data`, desliga o `RETURNING` só nas atualizações: o Hibernate conta as linhas, acusa a versão desatualizada como falha de concorrência otimista, que a API responde com 409, e lê o `updated_at` com uma consulta.

## Consequências

- A tela guarda o `ETag` de cada leitura e o devolve em `If-Match` ao salvar. Diante de um 412, ela lê o produto de novo e mostra o que mudou.
- Ativar ou desativar também muda a versão: uma tela de edição aberta antes recebe 412 ao salvar e precisa reler o produto.
- Duas desativações do mesmo produto no mesmo instante podem terminar com 409 na segunda; repeti-la responde 204.
- Cada atualização faz uma consulta a mais, para ler o `updated_at`. Em gravações de cadastro, que são poucas, o custo é pequeno.
- O dialeto próprio é conferido a cada atualização do Hibernate: os testes `answersConflictForAChangeMadeAtTheSameTime` e `keepsOneOfTwoChangesMadeAtTheSameTime`, este com duas requisições ao mesmo tempo, cada uma na sua transação, falham com 500 se ele deixar de valer. Ele sai quando o Hibernate passar a contar as linhas também com `RETURNING`.
- Depois de uma violação de unicidade numa atualização, o Hibernate repete o comando, que falha com `25P02` porque a transação já foi abortada. A exceção original é a que sobe, e a resposta continua 409; o aviso aparece no log.
- Ficam para a E1.6, antes da geração dos tipos do frontend: os tipos de conteúdo e as respostas de erro na descrição OpenAPI, e o campo responsável nos erros de leitura do JSON, que hoje respondem 400 sem a lista `errors`.

## Alternativas consideradas

- **A versão no corpo da alteração, e não em `If-Match`.** Descartada: mistura um dado de controle com os dados do produto, e o HTTP já tem o mecanismo, com 412 e 428 de significado conhecido.
- **Sem controle de concorrência, com a última gravação valendo.** Descartada: apagaria mudanças sem aviso.
- **Travar a linha durante a edição (lock pessimista).** Descartada: a edição numa tela dura minutos, e uma trava mantida entre requisições não cabe numa API sem estado.
- **`PATCH` com os campos alterados.** Descartada por ora: a tela envia o formulário inteiro, e o `PUT` reaproveita as regras da criação.
- **Aceitar em `If-Match` a lista de etiquetas e o `*` da RFC 9110.** Descartada: com uma lista, a alteração passaria sobre uma versão que a tela não mostrou; com `*`, sobre qualquer uma.
- **Etiquetas fracas ou calculadas sobre o corpo.** Descartadas: a versão já muda a cada gravação e não custa nada ler.
- **A situação num campo `active` do corpo da alteração.** Descartada: um formulário aberto antes da desativação reativaria o produto ao salvar.
- **Rotas de ação, como `POST /products/{id}/deactivate`.** Descartadas: `PUT` e `DELETE` são idempotentes por definição, e a repetição já responde igual.
- **O `ETag` do produto na resposta 204 da ativação.** Descartado: pela RFC 9110, ele descreveria o recurso `/active`.
- **Um gatilho no banco que recuse `DELETE` na tabela de produtos.** Não adotado agora: o serviço é o único que grava no próprio banco, e nem a API nem o código excluem. Volta à mesa se outro processo passar a gravar ali.
- **Gerar o `updated_at` na JVM, e não no banco, para fugir do `RETURNING`.** Descartado: o `created_at` vem do banco, e a regra `product_updated_after_created` passaria a comparar relógios de máquinas diferentes.
- **Reconhecer o erro genérico do Hibernate pela mensagem.** Descartado: frágil, e a mensagem pode mudar a cada versão.
