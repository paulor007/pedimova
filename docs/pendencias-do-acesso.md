# Pendências do acesso seguro

O que ainda falta no acesso descrito no registro [0014](adr/0014-acesso-com-keycloak.md): o risco de cada item, a proposta de correção e a atividade em que ela entra.

O item N0 foi resolvido pela AS.2, descrita no registro [0015](adr/0015-fim-da-sessao-por-inatividade.md), o N4, pela E1.8, descrita no [0018](adr/0018-gateway-e-a-plataforma-com-um-comando.md), e os itens N1 e N2, pela E2.2, descrita no [0019](adr/0019-token-conferido-no-gateway.md). Os itens N3 e N5 continuam pendentes. Nenhum deles impede o uso local da plataforma. A proposta é resolver o N3, ou aceitá-lo por decisão registrada, antes de qualquer ambiente acessível por outras pessoas.

| Item | Pendência                                                                       | Atividade                |
| ---- | ------------------------------------------------------------------------------- | ------------------------ |
| N0   | A sessão não terminava por falta de interação da pessoa                         | AS.2 (resolvido)         |
| N1   | Um token copiado antes da saída continuava aceito por cerca de 6 minutos        | E2.2 (resolvido)         |
| N2   | A tolerância de relógio da API era o padrão de 60 segundos, sem decisão própria | E2.2 (resolvido)         |
| N3   | O cliente `admin-cli` do realm aceita usuário e senha fora da página de entrada | E2.5 (proposta)          |
| N4   | O serviço de cadastros escutava em todas as interfaces de rede                  | E1.8 (resolvido)         |
| N5   | O banco local de desenvolvimento tem um cadastro com aparência de dados reais   | No ambiente local        |

Para os itens pendentes, a atividade é uma proposta, a confirmar quando a etapa for autorizada.

## N0 — Expiração por inatividade (AS.2, resolvido)

**Requisito aprovado:** encerrar a sessão depois de 30 minutos sem interação da pessoa.

**Como era:** o Keycloak contava como uso cada renovação de token, e cada aba aberta renovava o seu sozinha. Com uma aba aberta, a sessão durava até o limite de 10 horas.

**Como ficou:** a interação da pessoa é contada em conjunto por todas as abas do navegador. Aos 28 minutos sem interação, um aviso permite continuar; aos 30, a sessão termina nas telas e no Keycloak, e as telas param de renovar o token. Recarregar a página ou abrir outra aba depois do limite não restaura a sessão. O limite do Keycloak continua como segunda barreira. As regras, os limites e as alternativas descartadas estão no registro [0015](adr/0015-fim-da-sessao-por-inatividade.md).

## N1 — Token copiado antes da saída (E2.2, resolvido)

**Como era:** a API confere o token sozinha, sem consultar o Keycloak a cada chamada. Ao sair, as telas descartam o token, mas uma cópia dele continuava aceita até o fim da validade efetiva: 5 minutos mais os 60 segundos de tolerância, cerca de 6 minutos depois de emitido.

**Como ficou:** o token vale 2 minutos, com 15 segundos de tolerância. Uma cópia é aceita por no máximo 2 minutos e 15 segundos depois de emitida, e a renovação dela é recusada desde a saída.

**O que resta:** dentro desse prazo, a cópia ainda funciona, com o perfil da conta. É um risco aceito, com as alternativas no registro [0019](adr/0019-token-conferido-no-gateway.md); vale rever a escolha antes de publicar a plataforma.

## N2 — Tolerância de relógio da API (E2.2, resolvido)

**Como era:** a API aceitava um token até 60 segundos depois do vencimento. Era o padrão do Spring Security, que o código não declarava e uma atualização da biblioteca poderia mudar sem aviso.

**Como ficou:** a tolerância é de 15 segundos, declarada em `SecurityConfiguration` no gateway e no serviço, com testes dos dois lados do limite em cada um.

## N3 — Cliente `admin-cli` do realm

**Como funciona hoje:** o Keycloak cria o cliente `admin-cli` em todo realm, e ele aceita usuário e senha direto no endereço de tokens, sem a página de entrada e sem PKCE. A API recusa esses tokens com 401, porque não levam a audiência `pedimova-masterdata`. O cliente das telas, `pedimova-web`, não aceita esse fluxo.

**Risco:** é um segundo caminho para testar senhas. Ainda não foi verificado se o bloqueio por tentativas conta as falhas feitas por ele.

**Proposta:** desativar esse fluxo, ou o próprio cliente, no arquivo do realm, com um teste de que o pedido é recusado. Deve estar pronto até a E2.5, que fecha a versão 0.2.0.

## N4 — Endereço de rede do serviço de cadastros (E1.8, resolvido)

**Como era:** sem `server.address`, o serviço atendia em todas as interfaces do computador, na porta 8081, e outras máquinas da mesma rede alcançavam a API.

**Como ficou:** direto no computador, o serviço e o gateway atendem só em `127.0.0.1`. No Compose, o serviço atende na rede dos contêineres e não publica porta: só o gateway chega a ele, e o gateway é publicado em `127.0.0.1`.

## N5 — Dados do banco local de desenvolvimento

**Como funciona hoje:** o banco local usado no desenvolvimento tem um cadastro de cliente com aparência de dados pessoais reais. Esse registro não faz parte do repositório.

**Risco:** uma captura de tela ou uma demonstração feita sobre esse banco exporia os dados, e a plataforma afirma usar apenas dados fictícios.

**Proposta:** trocar o registro por um cliente fictício, pela própria tela, ou recriar o banco com dados de demonstração. É uma ação no ambiente local, sem mudança no código, a fazer por quem usa esse banco. Desde a R3, um cliente nunca usado também pode ser excluído de vez, pela tela.
