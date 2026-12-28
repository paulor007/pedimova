# 0017. Exclusão definitiva de cadastros nunca usados

- Situação: Aceita
- Data: 2026-12-25
- Complementa os registros [0011](0011-gravacao-no-servico-de-cadastros.md) e [0012](0012-clientes-no-servico-de-cadastros.md), que não tinham exclusão, com a nova redação da regra RN17.
- Complementado pelo registro [0020](0020-servico-de-estoque.md), com a rota e a identidade que registram o uso de um produto.

## Contexto

Até aqui, um produto ou um cliente só podia ser desativado. Um cadastro feito por engano ficava para sempre na lista de inativos, com o SKU ou o CPF preso a ele.

A regra RN17 passa a dizer:

1. Um produto ou um cliente que já foi usado nunca é excluído. Ele pode ser desativado e continua no histórico.
2. Usado é o que já foi citado, ao menos uma vez, por um pedido em qualquer situação, inclusive cancelado, ou por uma movimentação de estoque: entrada, saída, ajuste ou reserva. O uso não se desfaz.
3. Um produto ou um cliente nunca usado pode ser excluído definitivamente, só pelo Administrador, que confirma digitando o SKU ou o CPF/CNPJ.
4. Nenhum pedido e nenhuma movimentação são gravados antes de o uso ser registrado no cadastro. Se o cadastro não existe mais, a gravação é recusada.
5. A exclusão vale só sobre a versão que a pessoa leu, não tem volta e fica registrada: o que foi excluído, por quem e quando, sem dados pessoais do cliente.
6. O CPF ou o CNPJ continua único e validado, e o e-mail do cliente continua obrigatório.

O problema difícil é o item 4. Pedidos e estoque terão bancos próprios, e uma chave estrangeira não atravessa bancos. Perguntar ao serviço de pedidos "alguém usa este produto?" e excluir em seguida deixa um intervalo em que um pedido pode nascer apontando para o que está sendo excluído.

## Decisão

1. **O uso é registrado no próprio cadastro, antes de ele ser usado.** `product` e `customer` ganham `in_use_since` (migration V5): vazio quer dizer nunca usado. `ProductService.registerUse` e `CustomerService.registerUse` preenchem o campo. O uso e a exclusão passam a disputar a mesma linha do mesmo banco, e o PostgreSQL deixa só um dos dois vencer.
2. **Quando `registerUse` volta, o uso está gravado.** Ele roda numa transação só dele (`REQUIRES_NEW`), seja qual for a de quem chama: se quem chama desiste depois, o uso fica. Registrar é um passo que se pode repetir: a segunda vez não muda nada. O contrato para os serviços de estoque (E3) e de pedidos (E4):

   | Resposta ao registrar o uso           | O que o serviço que chama faz                                    |
   | ------------------------------------- | ---------------------------------------------------------------- |
   | Registrado                            | Grava o pedido ou a movimentação                                 |
   | O cadastro não existe                 | Recusa a gravação                                                |
   | Nenhuma, ou uma falha                 | Não grava; repete o registro, que é seguro, ou recusa a gravação |
   | Registrado, e a gravação falha depois | Nada a desfazer: o cadastro fica marcado como usado              |

   Na dúvida, o cadastro é preservado. A rota HTTP e a identidade com que esses serviços vão chamar entram com o primeiro deles, na E3; até lá, só os testes chamam `registerUse`.
3. **A exclusão confere tudo na própria instrução.** `DELETE /products/{id}` e `DELETE /customers/{id}` leem o cadastro para dizer o motivo de cada recusa, e depois o `DELETE` confere de novo, no `WHERE`, o identificador, a versão e o uso. Se nenhuma linha sai, o serviço lê outra vez e responde o que mudou.
4. **O uso também muda a versão**, porque muda o cadastro, mas não o `updated_at`, porque ninguém o editou. Um formulário aberto antes do primeiro uso recebe 412 ao salvar e não apaga a marca.
5. **A confirmação digitada é conferida duas vezes.** Na tela, o botão só acende quando o texto é o SKU ou o documento do cadastro salvo; maiúsculas e pontuação não contam. Na API, o texto vai no cabeçalho `Deletion-Confirmation`, com o SKU exato ou o documento sem pontuação. Assim, uma chamada com o identificador errado não exclui outro cadastro. Vai num cabeçalho porque o endereço fica em logs e o documento é dado pessoal, e porque o corpo de um `DELETE` não tem significado definido.
6. **Cada recusa tem a sua resposta**, nesta ordem:

   | Situação                                                         | Resposta |
   | ---------------------------------------------------------------- | -------- |
   | Perfil diferente de Administrador                                | 403      |
   | Sem `If-Match`, ou com `*`                                       | 428      |
   | `If-Match` que não é uma versão                                  | 412      |
   | Sem `Deletion-Confirmation`                                      | 400      |
   | O cadastro não existe, ou já foi excluído                        | 404      |
   | Já foi usado (`type`: `urn:pedimova:problem:record-in-use`)      | 409      |
   | Mudou depois de lido                                             | 412      |
   | A confirmação não confere; a resposta não diz qual seria a certa | 422      |

   O 409 leva um `type` próprio porque o serviço já usa 409 para duas alterações no mesmo instante. Aquela se resolve lendo de novo; esta, não.
7. **A exclusão e o registro dela são uma coisa só.** Um gatilho `AFTER DELETE` grava em `deletion_record` na mesma instrução que exclui: se o registro falha, nada é excluído. Ele guarda o tipo, o identificador, o SKU (só de produtos), a conta, o usuário do banco e o momento. De um cliente fica só o identificador. A conta vem do token e chega ao gatilho por duas configurações locais à transação (`set_config` com `true`), que a próxima requisição da mesma conexão não herda.
8. **O banco protege as regras, venha a gravação de onde vier.** Gatilhos recusam excluir um cadastro usado, desfazer um uso, esvaziar as tabelas (`TRUNCATE`) e alterar, apagar ou escrever à mão no histórico de exclusões.
9. **Na tela, a exclusão fica por último no menu da situação**, separada e em vermelho. Para um cadastro já usado, ela não aparece, e a seção explica por quê. Uma falha de conexão mantém a janela aberta: tentar de novo é seguro, e o que já foi excluído responde que não existe mais. Depois de excluir, a lista volta com os filtros e toma o lugar do cadastro no histórico do navegador.
10. **O teste de arquitetura muda de regra.** Os métodos `delete` herdados do Spring Data, que não conferem nada, continuam proibidos. Só `deleteUnused` pode ser chamado.

## Consequências

- Um cadastro feito por engano pode sair, e o SKU ou o documento fica livre para outro cadastro, com outro identificador.
- Um cadastro de cliente nunca usado, com todos os seus dados pessoais, pode ser apagado de verdade do banco em uso. Cópias de segurança seguem o prazo delas.
- Marcar o uso custa uma chamada a mais em cada pedido ou movimentação. Se o serviço de cadastros estiver fora do ar, um pedido novo não é gravado.
- Um pedido que falha depois de marcar o uso deixa o cadastro marcado sem ter pedido nenhum. O cadastro deixa de poder ser excluído, e ainda pode ser desativado.
- **Limite:** o serviço usa hoje o dono das tabelas, que pode desligar os gatilhos ou apagar a tabela do histórico. Os gatilhos protegem de erros e de instruções diretas, não de quem controla esse usuário. A separação entre o usuário que cria as tabelas e o que o serviço usa entra na preparação da publicação.
- Restaurar uma cópia só dos dados (`pg_restore --data-only`) exige `--disable-triggers`, porque o histórico recusa escrita à mão. Uma restauração completa não muda: os gatilhos são criados depois dos dados.
- Os testes que gravam fora de uma transação própria e marcam um uso precisam desligar os gatilhos para limpar a tabela, o que só o superusuário do contêiner de testes consegue.

## Alternativas consideradas

- **Consultar os outros serviços na hora de excluir.** Descartada: entre a resposta e a exclusão cabe um pedido novo, e um serviço fora do ar obrigaria a escolher entre recusar sempre ou arriscar.
- **Avisar o uso por evento, depois de gravar o pedido.** Descartada: enquanto o evento não chega, o cadastro parece livre e pode ser excluído. Num ensaio com 5.000 disputas, 2.934 pedidos ficaram apontando para um cadastro excluído; marcando antes, nenhum.
- **Uma exclusão lógica** (`deleted_at`). Descartada: o SKU e o documento continuariam ocupados, e os dados pessoais, guardados. É o que desativar já faz.
- **Permitir excluir quando todos os pedidos forem cancelados.** Descartada: o pedido cancelado continua no histórico e cita o cadastro.
- **Gravar o registro da exclusão no código Java.** Descartada: uma exclusão feita direto no banco não deixaria registro, e o registro dependeria de ninguém esquecer a chamada.
- **Guardar no histórico o nome e o CPF do cliente.** Descartada: manteria os dados pessoais que a exclusão acabou de apagar.
- **A confirmação no endereço ou no corpo do `DELETE`.** Descartadas: o endereço fica em logs, e intermediários podem ignorar ou recusar o corpo de um `DELETE`.
- **Só a confirmação na tela.** Descartada: qualquer outro cliente da API excluiria com uma chamada e um identificador trocado.
