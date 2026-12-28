# 0022. Serviço de pedidos com cadastros confirmados antes da gravação

- Situação: Aceita
- Data: 2026-12-28
- Complementa o registro [0017](0017-exclusao-definitiva-de-cadastros.md) e o [0020](0020-servico-de-estoque.md) com a segunda rota interna do cadastros e a identidade de quem a chama.

## Contexto

A E4 põe no ar o serviço de pedidos. Um pedido nasce de dados que não são dele: o cliente e os produtos pertencem ao serviço de cadastros. Quatro regras decidem como ele é criado:

- só entram cliente e produtos ativos (RN01, RN02);
- nome, SKU e preço são copiados no momento da criação e não mudam depois (RN03);
- nada é gravado antes de o cadastros saber que o cliente e os produtos estão em uso (RN17);
- a mesma criação pedida duas vezes gera um pedido só (RN12).

O cadastros pode demorar, cair ou voltar no meio disso, e quem espera a resposta é uma pessoa diante da tela.

## Decisão

1. **O serviço de pedidos tem um banco só dele.** `order-service` responde na porta 8083 e usa o PostgreSQL `order-db`. Ele é o dono da situação do pedido (RN23).
2. **Uma chamada confirma tudo, ou nada.** `POST /internal/order-records`, no cadastros, recebe o cliente e os produtos. Numa transação, confere que todos existem e estão ativos, marca todos como usados e devolve o que o pedido copia. Se um deles não serve, nenhum é marcado, e a resposta diz quais.

   | Resposta do cadastros                  | O que o serviço de pedidos faz                                                       |
   | -------------------------------------- | ------------------------------------------------------------------------------------ |
   | 200, com todos os registros pedidos    | Grava o pedido                                                                       |
   | 422, cliente ou produtos indisponíveis | Responde 422 (`customer-unavailable` ou `products-unavailable`) e não grava          |
   | Nenhuma, 5xx ou 401                    | Tenta de novo; sem sucesso, responde 503 (`masterdata-unavailable`) e não grava nada |
   | Qualquer outra                         | Responde 503, não grava e registra o erro no log                                     |

3. **A chamada tem limite, insistência e trégua** (Resilience4j). Cada tentativa espera no máximo 0,5 s pela conexão e 1,5 s pela resposta. São até três, com pausas de 200 e 400 ms. Quando metade das últimas dez falha, o circuito abre: por dez segundos, ninguém é chamado e a resposta sai na hora. Repetir é seguro, porque marcar duas vezes é o mesmo que uma. No pior caso, tudo termina antes dos 10 segundos do gateway.
4. **A chamada é feita sem transação aberta.** Uma conexão com o banco não fica presa enquanto outro serviço pensa.
5. **A identidade é própria, com papel próprio.** O cliente `order-service` do realm tem o papel `ORDER_RECORDS`, e não o `RECORD_USE` do estoque: esta rota devolve nome e e-mail de clientes, que o estoque não tem por que receber. Isso muda o que o registro 0020 previa. O gateway não abre a rota, e nenhum perfil a chama.
6. **Cada criação leva uma chave** no cabeçalho `Idempotency-Key`. A mesma chave com o mesmo pedido, da mesma conta, responde o pedido já criado, como ele está agora. Com qualquer diferença, responde 422. A chave é única na tabela: de várias criações no mesmo instante, uma grava, e todas recebem o mesmo pedido.
7. **O número é dado pelo banco,** em sequência a partir de 1001 (RN05). Uma gravação desfeita no último instante pula um número.
8. **O banco cobra as regras do pedido.** Um gatilho aceita só as transições da especificação (RN16). Na confirmação de cada transação, outro confere que o pedido tem itens, que o total é a soma deles (RN04) e que a situação é a última do histórico. Itens e histórico não aceitam alteração nem exclusão, e um pedido nunca é apagado.
9. **O e-mail do cliente fica guardado, e nenhuma rota o mostra.** Ele serve aos avisos da E6. O Estoquista vê pedidos e não vê clientes.
10. **Quem vê e quem cria:** os quatro perfis veem os pedidos; o Administrador e o Atendente criam.

## Consequências

- Criar um pedido depende do serviço de cadastros. Ver pedidos, não.
- Um pedido desistido depois da confirmação deixa cliente e produtos marcados como usados. Eles não podem mais ser excluídos, e ainda podem ser desativados: o lado seguro, como no registro 0017.
- O preço que vale é o do cadastros no instante da criação. Se mudou enquanto a pessoa montava o pedido, o total criado é o novo, e a tela do pedido o mostra.
- O circuito é de cada instância do serviço, em memória. Com mais de uma, cada uma descobre a queda por si.
- O segredo do cliente `order-service` no realm é de desenvolvimento, como o do estoque.

## Alternativas consideradas

- **Guardar no serviço de pedidos uma cópia dos cadastros, como faz o estoque.** Descartada para a criação: a cópia pode estar atrasada, e um produto desativado há um segundo entraria num pedido. A marca de uso exige a resposta do cadastros de qualquer forma.
- **Uma chamada para cada produto, com a rota que o estoque usa.** Descartada: um pedido de vinte itens faria vinte chamadas, e uma recusa no meio deixaria produtos marcados sem motivo.
- **Usar o iniciador do Resilience4j para Spring Boot.** Descartado: traria outras dependências para configurar por anotação o que são duas peças em uma classe.
- **Repetir no gateway.** Descartada: ele não sabe quais chamadas podem ser repetidas.
