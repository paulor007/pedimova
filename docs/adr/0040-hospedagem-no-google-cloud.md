# 0040. Hospedagem no Google Cloud e publicação por versão

- Situação: Aceita
- Data: 2026-12-30
- Revê o registro [0038](0038-servidor-e-dominio.md): mudam os itens 1 (o servidor), 3 (quem entra), 6 (de onde vêm as imagens) e 7 (o domínio). O resto dele continua valendo.

## Contexto

O registro 0038 escolheu um servidor alugado por mês. A Pedimova é um projeto de portfólio, sem receita, e o que se quer é mostrá-la durante uma busca de trabalho sem gastar com isso. O plano grátis da Oracle, que comportaria a plataforma, não aceita pessoa física no Brasil.

O Google Cloud oferece uma avaliação de 90 dias com 300 dólares de crédito. Ela pede um cartão para verificar a pessoa, não cobra nada durante os 90 dias e, no fim, para o que foi criado em vez de passar a cobrar. O crédito compra uma máquina de 2 processadores, e não as de 4 que o registro 0038 pedia.

Um servidor de 8 GB roda a plataforma, mas não tem folga para construir dez imagens enquanto isso.

## Decisão

1. **Uma máquina `e2-standard-2` no Google Cloud, em São Paulo**, com 2 processadores, 8 GB, 30 GB de disco e Ubuntu 24.04 LTS, paga com o crédito da avaliação. Num servidor descartável desse tamanho, a demonstração nasce em cerca de 3 minutos. No Google, os 2 processadores são os dois fios de um núcleo só, e tudo começa ao mesmo tempo: por isso cada parte tem 10 minutos para a primeira resposta. Quem responde antes não espera. O preço é que uma versão que não sobe só é desfeita depois desse prazo.
2. **As imagens são construídas pelo GitHub Actions.** Uma etiqueta como `v1.0.0`, posta num commit da `main`, publica as imagens da versão no registro do GitHub. O servidor só as baixa. São um pacote só, com uma etiqueta para cada parte (`frontend-1.0.0`, `gateway-1.0.0`): há uma permissão para cuidar, e não dez.
3. **Um comando troca a versão, e volta sozinho.** `production/deploy.sh 1.0.0` baixa tudo antes de parar o que está no ar, sobe a versão, confere por fora e, se ela não responder como deve, repõe a anterior.
4. **A publicação parte do GitHub, com a aprovação de uma pessoa.** A chave que o GitHub tem só abre esse comando: não dá terminal, nem lê arquivo. O ambiente `production` do GitHub pede a aprovação antes de usá-la.
5. **Quem administra entra com uma conta comum e `sudo`**, como o Google cria. O `production/server.sh` reconhece os dois casos: com `sudo`, exige a chave dessa conta e fecha a entrada de `root`.
6. **A máquina não tem conta de serviço do Google.** Qualquer programa dentro dela conseguiria as credenciais dessa conta, e a plataforma não usa nenhum serviço do Google.
7. **O endereço é gratuito**, de um serviço de nomes como o DuckDNS. Trocá-lo por um domínio próprio, um dia, é mudar uma variável.
8. **Uma conferência de hora em hora, de fora**, pelo GitHub Actions: as telas, a API, a entrada, o HTTPS e o prazo do certificado. Quando falha, o GitHub manda um e-mail.
9. **O portfólio continua na Netlify.** Ele não depende deste servidor para abrir.

## Consequências

- **A publicação tem data para acabar.** Em 90 dias, ou quando o crédito terminar, a máquina para. Antes disso é preciso decidir entre pagar, mudar de lugar ou tirar o endereço do portfólio. O guia de [operação](../../production/OPERACAO.md) diz o que fazer.
- A conta de avaliação só deve ser criada com tudo pronto: os 90 dias contam desde a criação.
- Nada no repositório depende do Google. Outro servidor com Ubuntu, de `root` ou de conta comum, segue o mesmo guia.
- Uma versão nova tira a demonstração do ar por cerca de 3 minutos, o tempo de refazê-la. Uma que não funciona, por cerca de 6, até a anterior voltar, ou mais, se ela nem chegar a subir.
- Voltar uma versão não desfaz uma migration do banco. Na demonstração não importa, porque os bancos são refeitos. Num ambiente com dados de verdade, é preciso um backup antes.
- Os backups e os alertas de memória e de disco ficam para depois da 1.0.0: a demonstração não guarda nada que se perca.

## Alternativas consideradas

- **Hostinger ou outro servidor pago.** Era a escolha do registro 0038, com mais memória e sem data para acabar. Fica para quando houver um motivo para pagar.
- **Uma máquina de 4 processadores no Google.** O crédito acabaria antes dos 90 dias.
- **A mesma máquina nos Estados Unidos.** Custa cerca de um terço a menos. Cada clique esperaria mais de 100 milissegundos a mais, e o crédito cobre São Paulo.
- **Cloud Run.** Cobra pelo uso e dorme sozinho, mas não hospeda o RabbitMQ nem os bancos, que passariam a ser serviços pagos à parte.
- **Construir as imagens no servidor.** Levaria a memória que a plataforma usa, e cada publicação ficaria lenta e arriscada.
- **O servidor procurar versões novas sozinho.** Dispensaria a chave, mas publicaria sem ninguém aprovar.
