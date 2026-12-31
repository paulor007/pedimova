# 0030. Indicadores do Painel

- Situação: Aceita
- Data: 2026-12-29
- Complementa os registros [0012](0012-clientes-no-servico-de-cadastros.md) e [0013](0013-frontend-sobre-a-api-de-cadastros.md), que deixaram a quantidade de pedidos e o total comprado de cada cliente para o serviço de pedidos.

## Contexto

O Painel (T03) mostra quantos pedidos foram criados, quantos esperam pagamento, o faturamento e o ticket médio de um período, a situação dos pedidos e o que precisa de atenção (RF26). As telas também mostram quantos pedidos cada cliente tem (RF05) e quanto ele já comprou (RF06).

Esses números estão em três serviços: os pedidos, os pagamentos e o estoque. Um número errado no Painel é pior do que nenhum, porque alguém decide por ele.

## Decisão

1. **Um pedido entra no período pela data em que foi criado, e conta na situação em que está agora.** Os quatro números, as barras por situação e a lista de pedidos partem do mesmo conjunto, por isso sempre fecham entre si. Cada barra abre a lista com exatamente aqueles pedidos.
2. **Pago é o que foi pago e continua pago:** Pago, Em separação, Enviado e Entregue. Um pedido cancelado sai do faturamento, também quando chegou a ser pago, porque o valor é devolvido. O ticket médio é o faturamento dividido pelos pedidos pagos, arredondado ao centavo. Sem nenhum pedido pago, ele não existe, e a tela mostra um traço em vez de zero.
3. **O serviço de pedidos calcula, na hora, no banco.** `GET /orders/indicators` usa o mesmo filtro da lista e faz uma soma por situação. Não há tabela de totais nem cache.
4. **Os dias são os de Brasília,** e hoje é um deles: "7 dias" vai de seis dias atrás até agora. Quem decide onde o dia começa é a tela, que manda o instante, como já fazia a lista.
5. **A quantidade de pedidos de cada cliente vem do serviço de pedidos,** para até 20 clientes de uma vez: os de uma página. Ordenar os clientes por essa quantidade deixou de existir, porque quem ordena a lista é o serviço de cadastros, e ele não conhece os pedidos.
6. **O Painel lê cada parte de quem a tem,** e nenhum serviço junta tudo. Os indicadores e os últimos pedidos vêm dos pedidos; as cobranças PIX, dos pagamentos; os produtos abaixo do mínimo, do estoque, que conta só os ativos: um produto inativo não entra em pedidos novos (RN02), e ninguém repõe o que não vende. Ele continua na lista do estoque, com o saldo que tem. Uma parte que falha diz isso no próprio lugar, e as outras continuam.
7. **O Painel se atualiza sozinho a cada 15 segundos,** enquanto a página está visível. Se uma atualização falha, os números continuam na tela, com a hora deles.
8. **Uma cobrança PIX pede atenção quando faltam 5 minutos ou menos.** Para isso, a lista de pagamentos passou a trazer o prazo (`expiresAt`) e a ordenar por ele.
9. **Cada perfil vê o que já podia ver.** Os indicadores e os últimos pedidos são dos quatro perfis, como a lista de pedidos. As cobranças aparecem só para quem vê pagamentos, e os produtos, só para quem vê o estoque.

## Consequências

- O número de um período passado muda: um pedido de ontem cancelado hoje sai do faturamento de ontem. O Painel mostra a operação como está, e não um fechamento contábil.
- Cada Painel aberto faz até quatro leituras a cada 15 segundos, e a soma é refeita em todas. Se o volume crescer a ponto de pesar, a troca fica dentro do serviço de pedidos, sem mudar a tela.
- A atualização automática não conta como uso: a sessão continua terminando depois de 30 minutos sem interação (registro [0015](0015-fim-da-sessao-por-inatividade.md)).
- As mensagens com falha, que a especificação põe no Painel do Administrador, chegaram na E8 (registro [0033](0033-mensagens-com-falha-pela-tela.md)).

## Alternativas consideradas

- **Um serviço de relatórios, alimentado por eventos.** Descartado: seria um sexto serviço e outro banco para uma soma, e os números chegariam atrasados.
- **O gateway juntar as partes numa resposta só.** Descartado: a falha de um serviço atrasaria ou derrubaria o Painel inteiro.
- **Contar pela data do pagamento.** Descartado: o faturamento e os pedidos criados falariam de conjuntos diferentes, e o ticket médio não corresponderia a nenhum dos dois.
- **Calcular nas telas, a partir da lista.** Descartado: a lista vem em páginas de 20.
