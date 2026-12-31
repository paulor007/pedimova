# 0039. Demonstração pública

- Situação: Aceita
- Data: 2026-12-30
- Complementa o registro [0037](0037-ambiente-de-producao.md), da produção, e substitui o item 14 do [0014](0014-acesso-com-keycloak.md), que prometia dados próprios para cada visitante.

## Contexto

Quem abre a Pedimova pelo portfólio quer ver a plataforma funcionando em poucos minutos, com os quatro perfis, sem criar conta nem pedir uma senha. A produção da P2 não serve para isso: as senhas são sorteadas, os bancos nascem vazios, e os rastros e as métricas só abrem no próprio servidor.

O registro 0014 prometia, para a demonstração, dados próprios e temporários para cada visitante. Separar os dados por visitante mudaria os oito serviços, as consultas e os eventos, para esconder de uma pessoa o que outra fez com dados inventados.

## Decisão

1. **A demonstração é uma camada sobre a produção.** `compose.demo.yaml` vai por cima do `compose.production.yaml`, pelo `COMPOSE_FILE` do `.env`. Quem esquece essa linha sobe uma produção fechada, com senhas sorteadas: o engano cai do lado seguro.
2. **As contas são públicas, e só nela.** Os quatro perfis usam uma senha só, a de `demo/password`. A página de acesso e a de entrada mostram o usuário e a senha, e um botão preenche os campos. Nas outras, o Keycloak nem recebe a senha para mostrar, e as telas não têm onde mostrá-la.
3. **Os dados são os mesmos para todos, e voltam ao início todo dia às 3h**, no horário de Brasília. `demo/recreate.sh` apaga os bancos, as filas, os rastros e as métricas, sobe tudo de novo e cria um mês de operação: 12 produtos, 9 clientes e 29 pedidos em todas as situações. Isso também encerra o que ficou aberto no laboratório de falhas.
4. **Os dados são criados pela API, com as contas de quem faria cada coisa.** Nenhuma regra é pulada, e um cenário que a plataforma recusaria faz o script falhar. Tudo acontece na hora, e no fim as datas são levadas para os dias certos nos bancos. É o único momento em que os gatilhos que protegem o histórico ficam desligados, numa transação só, sobre dados que ninguém viu ainda.
5. **Uma senha errada não tranca a conta de ninguém.** Com o usuário à vista, qualquer pessoa fecharia a porta para as outras. No lugar da tranca há um limite por visitante, que conta o endereço de rede: 2 senhas por segundo na entrada e 20 chamadas por segundo na API, com folga para o começo. O que passa disso recebe 429, e o endereço não vai para log nenhum. Na produção fechada, a tranca continua.
6. **Os rastros e as métricas ficam abertos, só para olhar**, em `/rastros` e `/metricas`. A porta deixa passar a leitura e o cálculo dos gráficos, e responde 404 ao resto. Um cálculo pesado para no meio, em 10 segundos. Os rastros não têm dado de cliente (registro [0024](0024-rastreamento-com-opentelemetry-e-jaeger.md)) nem a chave do laboratório (registro [0035](0035-laboratorio-de-falhas-isolado-por-sessao.md)). A caixa de e-mails de teste continua fechada: ela mostra o nome e o e-mail de quem foi cadastrado.
7. **Um aviso discreto pede dados fictícios**, na página de acesso e no cadastro de clientes: onde a pessoa chega e onde digitaria os dados de alguém. Ele diz que os registros são compartilhados entre visitantes e restaurados às 3h, e nenhuma outra tela o repete. No cadastro, um botão no próprio aviso inventa um cliente inteiro, com documento válido e e-mail de um domínio que não entrega.
8. **Enquanto a plataforma se refaz, a porta explica.** Ela não é recriada, para guardar o certificado, e mostra uma página que pede para esperar e se atualiza sozinha.

## Riscos aceitos

- **Um token de acesso copiado antes da saída vale por até 2 minutos e 15 segundos** (item N1 das [pendências](../pendencias-do-acesso.md)). Na demonstração, ele abre o mesmo que a senha à vista na página de entrada, e deixa de valer às 3h, quando as chaves do Keycloak são refeitas.
- **Um visitante vê o que o outro escreveu, até as 3h.** O aviso diminui o risco de um dado real, mas não o impede. Quem administra pode refazer tudo a qualquer hora, com o mesmo comando.
- **Um visitante pode atrapalhar o outro**, como ao cancelar o pedido que ele acompanhava. As falhas do laboratório continuam restritas à sessão de quem as provoca.
- **O limite por visitante não segura um ataque de muitos endereços.** A memória de cada parte tem teto, e o que se perde é a demonstração, não dados.

## Consequências

- A demonstração fica fora do ar por cerca de 3 minutos toda madrugada.
- Uma mudança de regra na API pode quebrar o cenário. O CI refaz a demonstração a cada pull request, e a falha aparece ali, não às 3h.
- Uma situação nova de pedido, ou uma tabela nova com data, pede uma linha em `demo/dates/`. O teste que confere as datas aponta a que faltou.
- As telas da demonstração são outra construção da mesma imagem, com o nome `frontend-demo`.

## Alternativas consideradas

- **Dados próprios para cada visitante.** Protegeriam um visitante do outro, ao custo de uma coluna e de um filtro em cada tabela, consulta e evento. É muito para dados inventados que duram um dia.
- **Restaurar uma cópia dos bancos.** Seria mais rápido do que criar pela API. A cópia ficaria velha a cada migration, e as datas também precisariam mudar.
- **Criar conta para visitar.** Pediria um e-mail real, que é o que a demonstração não quer guardar.
- **Datas pela API.** Um campo para dizer quando algo aconteceu existiria só para isto, e serviria para falsificar o histórico na produção.
- **A tranca com tempo menor.** Bastaria repetir o erro a cada minuto para manter a conta fechada.
