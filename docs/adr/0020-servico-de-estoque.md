# 0020. Serviço de estoque com banco próprio e uso registrado antes da movimentação

- Situação: Aceita
- Data: 2026-12-27
- Complementa o registro [0017](0017-exclusao-definitiva-de-cadastros.md) com a rota e a identidade que ele deixou para a E3, e o [0019](0019-token-conferido-no-gateway.md) com a segunda audiência.

## Contexto

A E3 põe no ar o segundo serviço de negócio. O estoque precisa conhecer os produtos, que são do serviço de cadastros, e tem três regras que não podem falhar:

- o disponível é o físico menos o reservado e nunca fica abaixo de zero (RN06), nem com dois pedidos no mesmo instante;
- todo ajuste tem motivo e fica no histórico, com quem fez e quando (RN09);
- nenhuma movimentação é gravada antes de o cadastro saber que o produto está em uso (RN17).

A última atravessa dois bancos, e nenhuma transação cobre os dois.

## Decisão

1. **O estoque é um serviço, com um banco só dele.** `inventory-service` responde na porta 8082 e usa o PostgreSQL `inventory-db`. Nenhum serviço lê o banco do outro.
2. **O estoque guarda uma cópia do que precisa de cada produto:** SKU, nome, estoque mínimo e situação. A cópia chega por eventos (registro [0021](0021-eventos-entre-os-servicos.md)), e a lista de saldos funciona com o serviço de cadastros parado.
3. **O disponível é uma coluna calculada pelo banco.** Ninguém a escreve, então os três números não podem discordar. Restrições recusam físico ou reservado negativos e reservado maior que o físico.
4. **Um ajuste por vez em cada produto.** O serviço bloqueia a linha do produto, confere de novo e grava o saldo e a movimentação na mesma transação. Dois ajustes no mesmo instante esperam um pelo outro; nenhum se perde.
5. **O uso é registrado antes, e a resposta é esperada.** No primeiro ajuste de um produto, o serviço chama `PUT /internal/products/{id}/use` no de cadastros:

   | Resposta do cadastros          | O que o estoque faz                                                  |
   | ------------------------------ | -------------------------------------------------------------------- |
   | 204, uso registrado            | Grava a movimentação                                                 |
   | 404, o produto não existe      | Responde 404 e não grava nada                                        |
   | Qualquer outra, ou nenhuma     | Responde 503 (`urn:pedimova:problem:use-not-registered`) e não grava |
   | 204, e a gravação falha depois | Nada a desfazer: o produto fica marcado como usado                   |

   Um ajuste que já se sabe recusado, como uma saída maior que o disponível, é recusado antes da chamada e não marca o produto. Depois do primeiro ajuste, o estoque guarda que o uso foi registrado e não pergunta mais.

6. **O banco do estoque também cobra a RN17.** Um gatilho recusa movimentação sem o uso registrado, uma restrição recusa saldo sem ele, e o registro não se desfaz. O histórico não aceita alteração nem exclusão.
7. **O estoque chama com identidade própria.** O cliente `inventory-service` do realm obtém um token por credenciais de cliente, com o papel `RECORD_USE` e só a audiência do cadastros. A rota interna aceita apenas esse papel: nem o Administrador a chama. O gateway não a abre, e ela fica fora da descrição da API.
8. **O gateway aceita duas audiências, e cada serviço, só a sua.** O token das telas leva `pedimova-masterdata` e `pedimova-inventory`.
9. **Cada ajuste leva uma chave** no cabeçalho `Idempotency-Key`, criada pela tela ao abrir a janela. A mesma chave com o mesmo ajuste responde a movimentação já gravada; com outro ajuste, ou de outra conta, responde 422. Repetir depois de uma falha de rede é seguro.
10. **Quem vê e quem ajusta:**

    | Perfil        | Saldos                    | Movimentações | Ajustes |
    | ------------- | ------------------------- | ------------- | ------- |
    | Administrador | Sim                       | Sim           | Sim     |
    | Estoquista    | Sim                       | Sim           | Sim     |
    | Atendente     | Sim                       | Sim           | Não     |
    | Financeiro    | Só pela lista de produtos | Não           | Não     |

    O Financeiro não tem a tela de estoque, mas vê a coluna Disponível em Produtos, que é aberta aos quatro perfis. Por isso a API lhe responde os saldos.

11. **A lista de produtos junta as duas fontes na tela.** Os produtos vêm do cadastros, e o disponível, do estoque, numa segunda chamada. Se o estoque não responde, a coluna diz "indisponível agora", e o resto da lista funciona.

## Consequências

- O primeiro ajuste de cada produto depende do serviço de cadastros e do Keycloak. Os seguintes, não.
- Um ajuste que falha depois do registro do uso deixa o produto marcado sem movimentação. Ele não pode mais ser excluído, e ainda pode ser desativado. É o lado seguro, escolhido no registro 0017.
- A cópia dos produtos pode estar alguns instantes atrás. Um produto recém-cadastrado demora cerca de um segundo para aparecer no estoque, e a tela avisa quando ele ainda não chegou.
- O segredo do cliente `inventory-service` no realm é de desenvolvimento. Um ambiente real usa outro, fora do repositório. O perfil `production` do serviço recusa os dois endereços sem HTTPS.
- Um novo serviço que use cadastros, como o de pedidos na E4, recebe um cliente próprio com o mesmo papel.
- O reservado existe e fica em zero até a E4, que traz as reservas.
- O bloqueio da linha põe em fila os ajustes de um mesmo produto. Para um depósito, isso é o esperado.

## Alternativas consideradas

- **O estoque dentro do serviço de cadastros.** Uma transação só resolveria a RN17. Descartada: o projeto separa os serviços de propósito, e o estoque vai crescer com reservas, baixas e devoluções.
- **Ler o produto no cadastros a cada consulta de saldos.** Descartada: a tela de estoque pararia junto com o cadastros, e buscar por nome exigiria juntar duas listas paginadas.
- **Registrar o uso por evento.** Descartada no registro 0017: enquanto o evento viaja, o produto pode ser excluído.
- **Repassar o token da pessoa na chamada interna.** Descartada: o Estoquista não altera cadastros, e a rota teria de ser aberta ao perfil dele, inclusive pelas telas.
- **Controle otimista por versão no saldo.** Descartada: dois ajustes juntos não são um conflito para a pessoa resolver, são uma soma. Esperar alguns milissegundos dá o resultado certo sem pedir nada a ela.
- **Uma rota no gateway que junta produtos e saldos.** Descartada: o gateway passaria a conhecer os dados dos serviços.
