# Pendências do acesso seguro

O que ainda falta no acesso descrito no registro [0014](adr/0014-acesso-com-keycloak.md): o risco de cada item, a proposta de correção e a atividade em que ela entra.

Situação em 20/12/2026: nada desta página foi implementado. Nenhum item impede o uso local da plataforma. A proposta é resolver os itens N0 a N3, ou aceitá-los por decisão registrada, antes de qualquer ambiente acessível por outras pessoas.

| Item | Pendência                                                                       | Atividade                |
| ---- | ------------------------------------------------------------------------------- | ------------------------ |
| N0   | A sessão não termina por falta de interação da pessoa                           | AS.2                     |
| N1   | Um token copiado antes da saída continua aceito até o fim da validade           | E2.2 (proposta)          |
| N2   | A tolerância de relógio da API é o padrão de 60 segundos, sem decisão própria   | E2.2 (proposta)          |
| N3   | O cliente `admin-cli` do realm aceita usuário e senha fora da página de entrada | E2.5 (proposta)          |
| N4   | O serviço de cadastros escuta em todas as interfaces de rede                    | E1.8 (proposta)          |
| N5   | O banco local de desenvolvimento tem um cadastro com aparência de dados reais   | Antes da E1.9 (proposta) |

A AS.2 é a etapa do acesso seguro já definida para o N0. Para os demais itens, a atividade é uma proposta, a confirmar quando a etapa for autorizada.

## N0 — Expiração por inatividade (AS.2)

**Requisito aprovado:** encerrar a sessão depois de 30 minutos sem interação da pessoa.

**Como funciona hoje:**

- O realm tem o limite de 30 minutos sem uso (`ssoSessionIdleTimeout`), mas o Keycloak conta como uso qualquer renovação de token. Cada aba aberta renova o seu token sozinha, 30 segundos antes do vencimento, e por isso o limite não é atingido enquanto houver uma aba aberta.
- Quando uma renovação falha, ou a API responde 401, a aba encerra só a própria sessão. A sessão do Keycloak e as outras abas não são avisadas.
- Se a sessão do Keycloak continuar aberta, uma aba nova do mesmo navegador entra sem pedir a senha, mesmo depois de "Sua sessão expirou. Entre de novo.".
- A saída é a única ação avisada às outras abas. Se o Keycloak não responder nessa hora, a sessão dele continua aberta até os seus próprios limites.

**Risco:** um computador desbloqueado e esquecido com a plataforma aberta mantém a sessão por até 10 horas, o limite total.

**O que a AS.2 precisa entregar:**

1. **Medir a interação da pessoa.** Ponteiro, teclado, toque e a volta do foco para a aba contam; a renovação automática e as chamadas feitas sem a pessoa, não.
2. **Renovar só com uso recente.** Sem interação há 30 minutos, a aba não renova o token.
3. **Encerrar de verdade.** O fim por inatividade encerra a sessão das telas e a do Keycloak, para que recarregar ou abrir outra aba peça a senha. Falta decidir o que fazer quando o Keycloak não responde nessa hora.
4. **Manter as abas em acordo.** A interação em uma aba vale para todas, e o fim por inatividade em uma encerra as demais, pelo mesmo canal que hoje avisa a saída.
5. **Avisar antes.** Pouco antes do limite, um aviso acessível permite continuar.
6. **Alinhar o realm.** O limite do Keycloak fica como segunda barreira, coerente com o das telas.
7. **Testar.** Testes com relógio simulado e um teste de ponta a ponta com um limite curto, incluindo duas abas.

## N1 — Token copiado antes da saída

**Como funciona hoje:** a API confere o token sozinha, sem consultar o Keycloak a cada chamada. Ao sair, as telas descartam o token, mas uma cópia dele continua aceita até o fim da validade efetiva: 5 minutos mais os 60 segundos de tolerância, cerca de 6 minutos depois de emitido.

**Risco:** quem tiver copiado um token, por um script malicioso na página, por exemplo, ainda o usa por esse tempo, com o perfil da conta.

**Proposta:** reduzir a validade do token para 1 ou 2 minutos, já que a renovação é automática, ou conferir no gateway se a sessão continua aberta no Keycloak. A escolha cabe à E2.2, que traz o gateway.

## N2 — Tolerância de relógio da API

**Como funciona hoje:** a API aceita um token até 60 segundos depois do vencimento. É o padrão do Spring Security, e o código não o declara.

**Risco:** soma um minuto ao prazo do N1, e uma atualização da biblioteca pode mudar o valor sem aviso.

**Proposta:** declarar a tolerância em `SecurityConfiguration`, entre 10 e 30 segundos, com um teste de cada lado do limite. Na E2.2, o gateway e o serviço passam a usar o mesmo valor.

## N3 — Cliente `admin-cli` do realm

**Como funciona hoje:** o Keycloak cria o cliente `admin-cli` em todo realm, e ele aceita usuário e senha direto no endereço de tokens, sem a página de entrada e sem PKCE. A API recusa esses tokens com 401, porque não levam a audiência `pedimova-masterdata`. O cliente das telas, `pedimova-web`, não aceita esse fluxo.

**Risco:** é um segundo caminho para testar senhas. Ainda não foi verificado se o bloqueio por tentativas conta as falhas feitas por ele.

**Proposta:** desativar esse fluxo, ou o próprio cliente, no arquivo do realm, com um teste de que o pedido é recusado. Deve estar pronto até a E2.5, que fecha a versão 0.2.0.

## N4 — Endereço de rede do serviço de cadastros

**Como funciona hoje:** sem `server.address`, o serviço atende em todas as interfaces do computador, na porta 8081. O banco e o Keycloak do `compose.yaml` atendem só em `127.0.0.1`.

**Risco:** em desenvolvimento, outras máquinas da mesma rede alcançam a API. Ela exige token nas rotas de dados, mas fica exposta sem necessidade.

**Proposta:** atender só em `127.0.0.1` quando o serviço roda direto no computador. Na E1.8, com o serviço em contêiner, ele precisa atender na rede do contêiner, e quem limita o acesso é a porta publicada em `127.0.0.1`, como já acontece com o banco e o Keycloak.

## N5 — Dados do banco local de desenvolvimento

**Como funciona hoje:** o banco local usado no desenvolvimento tem um cadastro de cliente com aparência de dados pessoais reais. Esse registro não faz parte do repositório.

**Risco:** uma captura de tela ou uma demonstração feita sobre esse banco exporia os dados, e a plataforma afirma usar apenas dados fictícios.

**Proposta:** trocar o registro por um cliente fictício, pela própria tela, ou recriar o banco com dados de demonstração. É uma ação no ambiente local, sem mudança no código, a decidir antes da E1.9, que fecha a versão 0.1.0.
