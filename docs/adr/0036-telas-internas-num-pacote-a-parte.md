# 0036. Telas internas num pacote à parte

- Situação: Aceita
- Data: 2026-12-30

## Contexto

Até a E10, o navegador baixava as telas todas de uma vez: 257 kB de JavaScript já comprimido, mesmo para quem só abria a página de apresentação. Além disso, um arquivo pedia o outro: a página pedia o primeiro script, que pedia as rotas, e o CSS pedia a fonte. Numa rede de celular simulada, com processador quatro vezes mais lento, a apresentação levava 3,0 segundos para mostrar o conteúdo principal.

## Decisão

1. **As telas internas vêm num arquivo só, separado das páginas públicas.** O módulo `screens.ts` reúne todas elas, e as rotas o carregam com o `lazy` do React Router. A primeira tela traz as outras: ir de uma para outra não espera nada.
2. **As rotas, as permissões e os títulos continuam no pacote inicial.** Quem não pode abrir uma tela recebe a recusa pelas mesmas regras de antes.
3. **A página de acesso busca as telas internas enquanto a pessoa digita a senha.** Quem entra direto por um endereço de `/app` também as pede logo no início.
4. **O HTML diz o que virá.** Um pequeno plugin em `vite.config.ts` escreve no `<head>` os scripts seguintes e a fonte principal, para o navegador pedir tudo junto.
5. **O nginx comprime mais o que é estático, e não comprime a API.** Comprimida, uma resposta JSON perde a versão exata no `ETag`, e a alteração enviada com ela no `If-Match` seria recusada.
6. **O quadro escondido que renova a sessão carrega só o que usa.** Ele não baixa tela nenhuma.

## Consequências

- Na mesma medição, a apresentação caiu de 257 para 156 kB de JavaScript, e o conteúdo principal, de 3,0 para 2,3 segundos.
- Uma tela interna nova entra em `screens.ts` e, em `routes.ts`, com `lazy: internal("NomeDaTela")`. Importada direto nas rotas, ela voltaria para o pacote inicial.
- As rotas usam a forma de função do `lazy`. Na forma de objeto, o React Router altera o próprio objeto da rota, e um segundo roteador com as mesmas rotas, como nos testes, deixa de encontrar as telas.
- Quem está com a página aberta durante uma atualização pode pedir um arquivo que não existe mais. A tela de erro oferece recarregar.

## Alternativas consideradas

- **Um arquivo por tela.** Descartada: cada clique no menu esperaria a rede, para economizar pouco. As telas somadas têm 62 kB.
- **Renderizar as páginas públicas no servidor.** Descartada: pediria um servidor Node na publicação só por causa de duas páginas.
- **Comprimir com Brotli.** Descartada por agora: a imagem oficial do nginx não traz o módulo.
