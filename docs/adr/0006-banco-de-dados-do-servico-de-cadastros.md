# 0006. Banco de dados do serviço de cadastros: PostgreSQL 18, Flyway e Testcontainers

- Situação: Aceita
- Data: 2026-12-11

## Contexto

O serviço de cadastros passa a guardar produtos e, depois, clientes. Os dados precisam sobreviver a reinícios, a estrutura das tabelas precisa evoluir junto com o código, sem passos manuais, e os testes precisam rodar contra o mesmo banco que o serviço usa, inclusive numa máquina limpa como a da integração contínua.

## Decisão

- **PostgreSQL 18**, com a mesma imagem (`postgres:18.7`) no desenvolvimento e nos testes.
- **Um banco por serviço:** só o serviço de cadastros acessa o banco `masterdata`. Outro serviço que precise de um produto pergunta ao serviço de cadastros, nunca às tabelas dele.
- **O esquema só muda por migrations do Flyway**, em `src/main/resources/db/migration`, aplicadas quando o serviço sobe. Uma migration aplicada nunca é editada: a correção vem numa migration nova.
- **As regras de integridade ficam também no banco:** chave primária, unicidade, valores obrigatórios e faixas válidas viram restrições com nome, como `product_sku_unique`. A validação da API não substitui essas restrições.
- **Nomes em inglês**, tabelas no singular e em snake_case (`product`, `price_cents`). Textos usam o tipo `text`; um limite de tamanho entra como restrição quando uma regra de negócio o definir.
- **Identificadores UUID versão 7**, ordenados pelo tempo. Quando uma inserção não informa o identificador, o banco gera um.
- **Docker Compose para o banco local**, num `compose.yaml` na raiz do repositório, com a porta ligada só a `127.0.0.1` e credenciais que valem apenas para a máquina de desenvolvimento.
- **Testcontainers nos testes:** cada execução sobe um PostgreSQL descartável. Os testes não dependem do banco do Compose nem de dados deixados por outra execução.

## Consequências

- O que os testes aprovam roda no mesmo motor de banco que o serviço: uma diferença de SQL aparece no teste, não depois.
- O histórico das migrations mostra como o esquema chegou ao estado atual, e qualquer banco vazio chega ao mesmo estado.
- Uma restrição que chama uma função do próprio banco também é conferida na restauração de um backup, quando o `pg_restore` não encontra nada pelo nome solto. Por isso, uma função usada por uma restrição só chama outra com `RETURN`, que guarda a referência a ela (migration V8), e um teste faz o backup e o restaura.
- Rodar os testes do backend exige o Docker em execução, na máquina de desenvolvimento e na integração contínua.
- A imagem do PostgreSQL aparece em dois lugares, o `compose.yaml` e a configuração dos testes, e muda nos dois ao mesmo tempo.
- A troca para o PostgreSQL 19 depende de uma versão do Flyway que o suporte.

## Alternativas consideradas

- **PostgreSQL 19.** Adiado: foi lançado em 19/11/2026, e a versão do Flyway que acompanha o Spring Boot 4.2 só foi testada até o PostgreSQL 18.
- **H2 em memória nos testes.** Descartado: é outro motor, com outro SQL; um teste pode passar no H2 e a mesma instrução falhar no PostgreSQL.
- **Tabelas criadas pelo Hibernate (`ddl-auto`).** Descartado: não guarda histórico nem permite revisar uma mudança antes de aplicá-la.
- **Liquibase.** Descartado: resolve o mesmo problema com descrições em XML ou YAML; o Flyway usa o SQL que o próprio PostgreSQL executa.
- **Um banco compartilhado por todos os serviços.** Descartado: as tabelas de um serviço virariam contrato de outro, e mudar uma coluna exigiria coordenar vários serviços.
- **PostgreSQL instalado direto no Windows.** Descartado: a instalação não fica no repositório, não se repete em outra máquina e disputa a porta com outros projetos.
- **Suporte do Spring Boot ao Docker Compose, que sobe o banco junto com o serviço.** Adiado: esconde o que acontece na partida, e o mesmo `compose.yaml` vai servir a mais de um serviço.
