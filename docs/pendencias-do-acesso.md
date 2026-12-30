# Pendências do acesso seguro

O que ainda falta no acesso descrito no registro [0014](adr/0014-acesso-com-keycloak.md): o risco de cada item, a proposta de correção e a atividade em que ela entra.

O item N0 foi resolvido pela AS.2, descrita no registro [0015](adr/0015-fim-da-sessao-por-inatividade.md), o N4, pela E1.8, descrita no [0018](adr/0018-gateway-e-a-plataforma-com-um-comando.md), os itens N1 e N2, pela E2.2, descrita no [0019](adr/0019-token-conferido-no-gateway.md), o N3, pela E2.5, e o N6, pela P2, descrita no [0037](adr/0037-ambiente-de-producao.md). Só o N5 continua pendente: é uma ação no ambiente local, sem mudança no código.

| Item | Pendência                                                                       | Atividade                |
| ---- | ------------------------------------------------------------------------------- | ------------------------ |
| N0   | A sessão não terminava por falta de interação da pessoa                         | AS.2 (resolvido)         |
| N1   | Um token copiado antes da saída continuava aceito por cerca de 6 minutos        | E2.2 (resolvido)         |
| N2   | A tolerância de relógio da API era o padrão de 60 segundos, sem decisão própria | E2.2 (resolvido)         |
| N3   | O cliente `admin-cli` do realm aceitava usuário e senha fora da página          | E2.5 (resolvido)         |
| N4   | O serviço de cadastros escutava em todas as interfaces de rede                  | E1.8 (resolvido)         |
| N5   | O banco local de desenvolvimento tem um cadastro com aparência de dados reais   | No ambiente local        |
| N6   | Quem entrava numa conta de demonstração podia trocar a senha dela               | P2 (resolvido)     |

## N0 — Expiração por inatividade (AS.2, resolvido)

**Requisito aprovado:** encerrar a sessão depois de 30 minutos sem interação da pessoa.

**Como era:** o Keycloak contava como uso cada renovação de token, e cada aba aberta renovava o seu sozinha. Com uma aba aberta, a sessão durava até o limite de 10 horas.

**Como ficou:** a interação da pessoa é contada em conjunto por todas as abas do navegador. Aos 28 minutos sem interação, um aviso permite continuar; aos 30, a sessão termina nas telas e no Keycloak, e as telas param de renovar o token. Recarregar a página ou abrir outra aba depois do limite não restaura a sessão. O limite do Keycloak continua como segunda barreira. As regras, os limites e as alternativas descartadas estão no registro [0015](adr/0015-fim-da-sessao-por-inatividade.md).

## N1 — Token copiado antes da saída (E2.2, resolvido)

**Como era:** a API confere o token sozinha, sem consultar o Keycloak a cada chamada. Ao sair, as telas descartam o token, mas uma cópia dele continuava aceita até o fim da validade efetiva: 5 minutos mais os 60 segundos de tolerância, cerca de 6 minutos depois de emitido.

**Como ficou:** o token vale 2 minutos, com 15 segundos de tolerância. Uma cópia é aceita por no máximo 2 minutos e 15 segundos depois de emitida, e a renovação dela é recusada desde a saída.

**O que resta:** dentro desse prazo, a cópia ainda funciona, com o perfil da conta. É um risco aceito, com as alternativas no registro [0019](adr/0019-token-conferido-no-gateway.md). A escolha foi revista na P4, antes da publicação, e mantida: na demonstração pública a cópia abre o mesmo que a senha à vista na página de entrada, e deixa de valer na recriação das 3h (registro [0039](adr/0039-demonstracao-publica.md)).

## N2 — Tolerância de relógio da API (E2.2, resolvido)

**Como era:** a API aceitava um token até 60 segundos depois do vencimento. Era o padrão do Spring Security, que o código não declarava e uma atualização da biblioteca poderia mudar sem aviso.

**Como ficou:** a tolerância é de 15 segundos, declarada em `SecurityConfiguration` no gateway e no serviço, com testes dos dois lados do limite em cada um.

## N3 — Cliente `admin-cli` do realm (E2.5, resolvido)

**Como era:** o Keycloak cria o cliente `admin-cli` em todo realm, e ele aceitava usuário e senha direto no endereço de tokens, sem a página de entrada e sem PKCE. A API recusava esses tokens com 401, porque não levam a audiência `pedimova-masterdata`, mas o caminho servia para testar senhas. O bloqueio por tentativas contava as falhas feitas por ele.

**Como ficou:** o arquivo do realm declara o cliente, desligado. O pedido recebe 401, com a senha certa ou errada, e não conta como tentativa. Nenhum dos outros clientes do realm aceita usuário e senha direto. Um teste confere o arquivo, e outro faz o pedido a cada cliente no Keycloak de verdade.

## N4 — Endereço de rede do serviço de cadastros (E1.8, resolvido)

**Como era:** sem `server.address`, o serviço atendia em todas as interfaces do computador, na porta 8081, e outras máquinas da mesma rede alcançavam a API.

**Como ficou:** direto no computador, o serviço e o gateway atendem só em `127.0.0.1`. No Compose, o serviço atende na rede dos contêineres e não publica porta: só o gateway chega a ele, e o gateway é publicado em `127.0.0.1`.

## N5 — Dados do banco local de desenvolvimento

**Como funciona hoje:** o banco local usado no desenvolvimento tem um cadastro de cliente com aparência de dados pessoais reais. Esse registro não faz parte do repositório.

**Risco:** uma captura de tela ou uma demonstração feita sobre esse banco exporia os dados, e a plataforma afirma usar apenas dados fictícios.

**Proposta:** trocar o registro por um cliente fictício, pela própria tela, ou recriar o banco com dados de demonstração. É uma ação no ambiente local, sem mudança no código, a fazer por quem usa esse banco. Desde a R3, um cliente nunca usado também pode ser excluído de vez, pela tela.

## N6 — Mudança da conta por quem entrou nela (P2, resolvido)

**Como era:** o Keycloak aceita, no endereço da página de entrada, o pedido de uma página para mudar a própria conta (`kc_action`). As telas não usam isso, mas quem montasse o endereço à mão chegava à troca da senha, dos dados e à inclusão de um segundo fator. Com contas de demonstração usadas por várias pessoas, uma delas fecharia a porta para as outras.

**Como ficou:** o arquivo do realm declara essas ações desligadas, e o Keycloak devolve a pessoa às telas sem mostrar página nenhuma. A página da conta, em `/realms/pedimova/account`, não tem caminho pela entrada de produção. Um teste confere o arquivo, e outro faz cada pedido no Keycloak de produção.
