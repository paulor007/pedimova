# Frontend

## Decisões técnicas do frontend

**Identidade visual e design tokens**

O projeto utiliza tokens para cores, tipografia, espaçamentos, bordas e outros elementos visuais, mantendo consistência entre os componentes.

A página pública, a escolha de perfil, a página de entrada do Keycloak e a área interna usam o mesmo fundo: a grade discreta sobre o azul escuro. O Keycloak repete a grade no próprio tema, e um teste falha quando os dois lados deixam de coincidir. Dentro da área interna, cada tela usa a cor do seu módulo no ícone e na linha do cartão principal.

**Acessibilidade**

A implementação considera navegação por teclado, foco visível, contraste, descrições acessíveis e preferência por movimento reduzido.

O alvo é o nível AA da WCAG 2.1. No celular, tudo o que se toca tem ao menos 44 por 44 px, e um leitor de tela ouve o nome de cada página que abre. Os testes de ponta a ponta conferem isso e percorrem as telas com o teclado. Leitores de tela de verdade e o Safari de um aparelho da Apple ainda não foram usados nas verificações.

**Desempenho**

As telas internas ficam num arquivo separado das páginas públicas, e o HTML adianta os arquivos que virão em seguida (registro [0036](adr/0036-telas-internas-num-pacote-a-parte.md)). A tela guarda o lugar do que ainda está carregando, para nada saltar quando chega.

**Responsividade**

A apresentação pública é desenvolvida para computador, tablet e celular, com adaptações específicas para conteúdos visuais complexos.

**Componentes reutilizáveis**

As telas são montadas com uma biblioteca própria de componentes, em `src/components/ui`:

| Grupo     | Componentes                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------------ |
| Ações     | Botão (com estado de carregamento), botão de ícone e menu de ações                                     |
| Campos    | Texto, seleção, texto longo, campos com máscara (CPF/CNPJ, CEP, telefone) e moeda                      |
| Avisos    | Faixa de aviso, mensagens rápidas e mensagens de erro junto dos campos                                 |
| Janelas   | Janela de confirmação e folha de filtros para o celular                                                |
| Listas    | Tabela com ordenação, lista de cartões, filtros, paginação, esqueleto de carregamento e estados vazios |
| Etiquetas | Situação de pedidos, pagamentos e cadastros, sempre com texto além da cor                              |

Em desenvolvimento, o catálogo em `/design-system` mostra cada componente com seus estados e regras de uso. Ele não faz parte da versão publicada.

**Listas com estado no endereço**

Busca, filtros, ordenação e página de uma lista ficam no endereço da página. O link pode ser compartilhado, a lista se mantém ao recarregar e o botão Voltar desfaz cada mudança. Um registro aberto a partir da lista volta a ela com os mesmos filtros.

**Alterações não salvas**

Sair de um cadastro com alterações não salvas, pelo menu, por um link, pelo Voltar ou pelo botão Sair, pergunta antes. O fim da sessão por inatividade não espera a resposta. As regras e os limites estão no registro [0016](adr/0016-sair-de-um-cadastro-sem-perder-trabalho.md).

**Outras ações de um cadastro**

Na seção Situação de um produto ou de um cliente, o botão de ativar ou desativar fica à vista, e as ações secundárias esperam num menu de três pontos ao lado dele: copiar o SKU, o CPF ou o CNPJ, copiar o link do cadastro e, por último, excluir definitivamente. O menu só aparece para quem pode mudar a situação, abre e se percorre pelo teclado, e cada tela entrega a ele só o que o perfil pode fazer.

O link copiado leva só o identificador do cadastro: quem o abre precisa entrar, e vê o que o próprio perfil permite. O que foi copiado fica na área de transferência do computador, mesmo depois do fim da sessão.

**Exclusão definitiva**

O Administrador pode excluir de vez um produto ou um cliente que nunca foi usado, como um cadastro feito por engano. A janela pede o SKU, o CPF ou o CNPJ do cadastro, e o botão só acende quando o texto confere. O que já foi citado por um pedido, mesmo cancelado, ou por uma movimentação de estoque nunca é excluído: a opção não aparece, e a seção Situação explica por quê. A exclusão não tem volta e fica registrada no banco, sem o nome nem o documento do cliente. Um produto passa a contar como usado antes da sua primeira movimentação de estoque. Um cliente, antes do seu primeiro pedido. As regras, as respostas da API e os limites estão no registro [0017](adr/0017-exclusao-definitiva-de-cadastros.md).

**Testes automatizados**

As regras puras do frontend têm testes com Vitest no Node: valores em reais, datas no horário de Brasília, máscaras, validação de CPF e CNPJ (inclusive o CNPJ alfanumérico), contagens, ordenação, paginação, leitura dos parâmetros do endereço, dados de demonstração e serviços.

O comportamento dos componentes é testado num navegador de verdade: janelas modais, teclado, foco, nomes e descrições acessíveis e mensagens temporárias. Os mesmos testes rodam no Chromium a cada execução e, na integração contínua, também no Firefox e no WebKit, o motor do Safari.

**Dados de demonstração e serviços**

As telas pedem dados a contratos de serviço, um por área (pedidos, clientes, produtos, estoque, pagamentos, notificações e eventos), com busca, filtros, ordenação e páginas de 20 linhas nas listas. Todas vêm dos serviços em Java, com PostgreSQL. Uma demonstração, usada nos testes e no uso sem o backend, gera um cenário coerente e o guarda no navegador, restaurado todo dia às 3h.

Cada área ganhou, na sua entrega, uma implementação que chama a API Java, sem mudar o contrato que as telas usam. As regras de negócio ficam no backend; a demonstração é só para leitura: ela recusa gravações com uma mensagem, sem simular que gravou.

Os tipos que o frontend usa para falar com a API são gerados da descrição OpenAPI de cada serviço, guardada em [`contracts`](../contracts/README.md), e a CI falha quando o código, a descrição e os tipos divergem. O que a API ainda não tem não aparece nas telas, em vez de aparecer com um número inventado.

**Estoque**

A tela de estoque tem duas abas. **Saldos** mostra o físico, o reservado, o disponível, o mínimo e o alerta de cada produto, com busca e o filtro **Abaixo do mínimo**, que mostra só os produtos ativos. **Movimentações** mostra cada mudança: quando, quanto, o saldo que ficou, o motivo e quem fez.

A janela de ajuste recebe o tipo (entrada, saída por perda ou correção de contagem), a quantidade e o motivo, que é obrigatório, e mostra o disponível que vai ficar. Ela se abre também a partir de um produto, em **Registrar entrada de estoque**. Se a resposta se perde no caminho, confirmar de novo não ajusta duas vezes.

A lista de produtos mostra o disponível, lido à parte: com o estoque parado, a coluna diz "indisponível agora", e o resto da lista continua.

**Pedidos**

A lista tem busca pelo número, filtros por várias situações, por período e por cliente, e ordem por data ou por total. Tudo fica no endereço: o link leva à mesma lista.

O novo pedido busca o cliente e os produtos ativos, mostra o preço, o disponível e o total, e avisa quando a quantidade passa do disponível, sem impedir: quem decide é o estoque, quando o pedido chega. Com o estoque parado, ainda dá para confirmar. No celular, são três passos, com o total sempre à vista. Se a resposta se perde no caminho, confirmar de novo não cria outro pedido.

O detalhe muda sozinho enquanto o pedido está em processamento, sem recarregar a página, e para de consultar com a aba escondida. A linha do tempo mostra cada situação, com a hora, quem a causou e o motivo. O cancelamento pede um motivo e, se o pedido mudou nesse meio-tempo, pede para conferir antes. O Administrador tem ali o link para o rastro do pedido no Jaeger. O cadastro do cliente mostra os últimos pedidos dele, e as movimentações do estoque levam ao pedido que as causou.

**Pagamentos**

Um pedido é pago por PIX ou por cartão. No PIX, o detalhe do pedido mostra o código para copiar, um QR code ilustrativo e o tempo que resta. No cartão, o novo pedido pede número, validade e nome, e lista os números de teste, com os que aprovam e os que recusam. Outro número é recusado na própria tela, antes de sair do navegador, e o que segue com o pedido é só um token do provedor.

O pagamento muda na tela sozinho, junto com o pedido. O Administrador tem ali o botão **Pagar no simulador**, que faz o papel do cliente numa demonstração. Cancelar um pedido pago avisa que o valor será devolvido, e a linha do tempo mostra o estorno quando ele acontece.

A lista de pagamentos tem filtros por situação, forma e período. O detalhe mostra a cobrança, cada tentativa no provedor com o tempo de resposta, cada confirmação recebida, inclusive as repetidas, e o estorno. Nenhuma das duas telas altera um pagamento.

**Entrega e notificações**

Num pedido pago, o Administrador e o Estoquista têm um botão para o passo do momento: **Iniciar separação**, **Marcar como enviado**, com o código de rastreio, que é opcional, e **Confirmar entrega**. Se o pedido mudou nesse meio-tempo, a tela pede para conferir antes.

O cartão **Notificações** mostra cada e-mail ao cliente: se foi enviado e quando, se está em nova tentativa e a hora da próxima, ou se não saiu depois de todas. Ele se atualiza sozinho enquanto um e-mail está a caminho e não mostra o endereço. Com o serviço de notificações parado, o resto do pedido continua funcionando.

**Eventos**

No menu **Plataforma**, só o Administrador tem a tela **Eventos**. Ela lista o que os serviços avisaram uns aos outros, do mais novo ao mais antigo, com o pedido, a hora e a situação em cada serviço que recebeu, e se atualiza sozinha. Os filtros são o número do pedido, o tipo e a situação. O detalhe mostra o conteúdo do evento, com os dados do cliente omitidos, e o link do rastro no Jaeger. O detalhe de um pedido mostra os eventos dele.

As mensagens com falha ficam no alto da tela, com o motivo em palavras, e o Painel diz quantas são. **Reprocessar** devolve a mensagem ao serviço que falhou, e **Descartar** a tira de vez; as duas perguntam antes, e a segunda diz o que se perde.

**Organização do domínio**

As situações de pedidos e pagamentos, os perfis de acesso e a matriz de permissões são centralizados em `src/domain`, permitindo reutilização e consistência na aplicação.

**Acesso e permissões**

A página de acesso mostra os quatro perfis. Escolher um abre a página de entrada desse perfil no Keycloak, onde a pessoa digita usuário e senha; o React nunca recebe a senha. O perfil da sessão vem dos papéis da conta: uma conta que não tem o perfil escolhido não entra, e a sessão dela é encerrada.

O menu, as rotas e as telas consultam a mesma matriz de permissões. Um perfil não vê o que não pode usar, e um endereço digitado diretamente mostra a página de acesso negado. As rotas internas ficam sob `/app`. Antes de cada tela, as funções de carregamento do React Router verificam a sessão e a permissão; sem sessão, o visitante vai para a tela de acesso e, depois de entrar, volta ao endereço que tinha pedido.

A proteção dos dados está no serviço, que confere o token e a mesma matriz em cada chamada: esconder um botão é só conforto. Os tokens ficam só na memória da página, nunca no `localStorage`; mudar os dados do navegador não dá nenhum perfil, só encerra a sessão. O módulo `src/auth` concentra a entrada, a sessão e a saída. Os detalhes estão em [Acesso e segurança](acesso-e-seguranca.md) e no registro [0014](adr/0014-acesso-com-keycloak.md).

**Organização do desenvolvimento**

As alterações são implementadas progressivamente, verificadas com TypeScript, ESLint, Prettier, testes automatizados e build de produção, e registradas em commits com responsabilidades definidas. A cada push, o GitHub Actions repete essas verificações numa máquina limpa.

## Estrutura do frontend

```text
frontend/src/
├── auth/         # Entrada pelo Keycloak, sessão, saída e verificações das rotas
├── components/
│   ├── app/      # Menu, barra superior e mensagens da área interna
│   ├── brand/    # Identidade da plataforma
│   ├── site/     # Seções da apresentação pública
│   └── ui/       # Componentes visuais reutilizáveis
├── config/       # Configurações da marca
├── demo/         # Cenário de demonstração, gerador e restauração diária
├── domain/       # Conceitos do negócio: situações, perfis, permissões e regras usadas pela demonstração
├── layouts/      # Estruturas da área pública e da área interna
├── lib/          # Utilitários, hooks e funções de formatação, validação, ordenação e paginação, com seus testes
├── pages/        # Páginas públicas, as telas internas (app/) e o catálogo (design-system/)
├── services/     # Contratos de serviço, as implementações HTTP, a de demonstração e os tipos gerados da API
└── storage/      # Registro da demonstração no IndexedDB do navegador
```
