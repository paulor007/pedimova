# 0016. Sair de um cadastro sem perder trabalho

- Situação: Aceita
- Data: 2026-12-23
- Complementa os registros [0013](0013-frontend-sobre-a-api-de-cadastros.md), no item 9, e [0015](0015-fim-da-sessao-por-inatividade.md), nos itens 3 e 5.

## Contexto

As telas de produtos e de clientes (T07 a T10) deixavam a pessoa perder trabalho ao sair de um cadastro, de duas formas:

- **Os filtros.** A busca, os filtros, a ordem e a página ficam no endereço da lista (registro 0013), mas o link "Voltar para produtos" levava à lista inteira. Quem conferia dez produtos de uma categoria refazia o filtro dez vezes. O botão Voltar do navegador funcionava, mas não depois de cadastrar um produto novo.
- **As alterações.** Clicar no menu, num link ou em Sair com um formulário mudado e não salvo descartava tudo, sem perguntar.

Perguntar antes de sair cria um risco novo: o fim da sessão por inatividade (registro 0015) também é uma navegação. Uma pergunta que segurasse essa navegação deixaria a área interna aberta num computador esquecido, que é justamente o que o registro 0015 impede.

## Decisão

1. **A lista vai junto com o registro que ela abre.** Cada link da lista para um registro, ou para um novo, leva na entrada do histórico (`state` da navegação) os parâmetros do endereço da lista. "Voltar", "Cancelar" e os links das mensagens de erro voltam com eles. Um registro novo, ao ser salvo, passa a informação adiante. Fica em `frontend/src/pages/app/records/listReturn.ts`.
2. **O estado do histórico só preenche os filtros.** O caminho da lista é fixo no código; do estado sai apenas o texto depois do `?`, que a lista lê com as mesmas regras de um endereço digitado. Um estado de outro formato vale como nenhum.
3. **Sair com alterações não salvas pergunta antes.** Com o formulário mudado, sair pelo menu, por um link, pelo Voltar ou pelo botão Sair abre "Sair sem salvar as alterações?", com **Continuar editando** e **Sair sem salvar**. Esc continua editando. A pergunta usa o `useBlocker` do React Router e a mesma janela de confirmação das outras ações, em `UnsavedChangesDialog.tsx`.
4. **O fim da sessão nunca espera a resposta.** Toda navegação que encerra a sessão leva a marca `SESSION_END` (`frontend/src/auth/sessionEnd.ts`), e a pergunta a deixa passar, esteja aberta ou não. Valem como fim da sessão: o limite de inatividade, a sessão encerrada em outra aba, o token recusado e o botão **Sair agora** do aviso de inatividade, em que a pessoa já respondeu a uma pergunta sobre sair.
5. **Um salvamento que termina responde à pergunta.** Se a pergunta aparece durante um salvamento, e ele termina bem, não há mais o que perder: a pessoa segue para onde pediu. Um cadastro novo salvo vai ao próprio endereço sem pergunta.
6. **Fechar ou recarregar a aba não pergunta.** O aviso do navegador (`beforeunload`) não é usado: ele também apareceria na ida ao Keycloak para encerrar a sessão, que é uma saída da página, e seguraria o fim por inatividade até alguém responder.

## Consequências

- Quem trabalha com uma lista filtrada volta a ela depois de cada registro, inclusive depois de recarregar o registro ou de cadastrar um novo.
- Um link de registro aberto em outra aba, ou recebido de alguém, volta à lista inteira: a entrada do histórico não viaja no endereço.
- O fim por inatividade continua descartando o que não foi salvo. A pessoa tem o aviso, 2 minutos antes, para continuar.
- Fechar, recarregar ou digitar outro endereço na aba com alterações não salvas ainda as perde, sem aviso.
- Uma navegação nova que encerre a sessão precisa levar a marca `SESSION_END`. O teste de ponta a ponta da inatividade falha quando ela falta no limite de 30 minutos, e o teste do aviso, quando falta em "Sair agora".
- Só pode haver uma pergunta dessas por tela: o React Router aceita um bloqueio de navegação por vez.

## Alternativas consideradas

- **Guardar os filtros no `sessionStorage`.** Descartada: duas abas da mesma lista passariam a se misturar quando uma é aberta a partir da outra, e o valor precisaria ser apagado em algum momento. A entrada do histórico já tem o tempo de vida certo.
- **Levar os filtros no endereço do registro** (`?lista=...`). Descartada: o endereço do registro ficaria longo e carregaria, ao ser compartilhado, a busca de quem enviou, que pode ser um CPF.
- **"Voltar" como o Voltar do navegador** (`navigate(-1)`). Descartada: quem abriu o registro por um link sairia da plataforma, e depois de recarregar ou de salvar um novo o passo anterior pode não ser a lista.
- **Reconhecer o fim da sessão pelo endereço de destino** (`/entrar`). Descartada: o Voltar do navegador até a página de acesso também chega lá, e perderia as alterações sem perguntar. A marca diz por que a navegação acontece, e não para onde.
- **Usar o `beforeunload` e retirá-lo na hora do fim.** Descartada por ora: depende da ordem entre dois módulos no momento mais sensível da sessão, para proteger um caso menos comum que o clique no menu.
- **Guardar um rascunho do formulário no navegador.** Descartada: o cadastro de clientes tem CPF, e-mail e endereço, que ficariam no computador depois do fim da sessão.
- **Salvar sozinho ao sair.** Descartada: gravaria mudanças pela metade, e uma desistência viraria uma alteração.
