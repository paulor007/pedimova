# 0007. Organização do código dos serviços: por camadas

- Situação: Aceita
- Data: 2026-12-13

## Contexto

O serviço de cadastros é o primeiro de vários, e o desenho dos pacotes dele vira o modelo dos próximos. Cada serviço cobre um assunto de negócio, com poucos agregados: o de cadastros terá produtos e clientes. A organização precisa mostrar onde fica cada responsabilidade, ser a mesma em todos os serviços e seguir a referência de estudo do projeto, a organização por camadas ensinada nos cursos da AlgaWorks.

## Decisão

- **Quatro camadas no primeiro nível do serviço, com subpacotes por tipo de classe:**
  - `api`, a entrada HTTP: `controller`, `model` (as respostas, com `model.input` para as requisições), `assembler` (as conversões entre entidades e modelos) e `exceptionhandler` (as respostas de erro);
  - `domain`, o que o serviço é e faz: `model` (entidades e enums), `repository` (repositórios e Specifications), `filter` (o que as listas pedem), `service` (regras e transações), `exception` e `event`;
  - `infrastructure`, as implementações técnicas de interfaces do domínio, como a publicação de mensagens e as consultas escritas à mão;
  - `core`, a configuração e o apoio técnico de todas as camadas, como `core.data` (paginação), `core.web` e `core.security`.
- **Um pacote só nasce com a primeira classe dele.**
- **Dependências num sentido só:** `api` usa `domain`; `infrastructure` implementa interfaces de `domain`; todas usam `core`. `domain` não conhece `api` nem `infrastructure`, e `core` não conhece nenhuma camada.
- **Três limites a mais:** a `api` chega ao banco só pelos serviços; os modelos de resposta não carregam entidades; o domínio não usa classes de HTTP.
- **Um teste de arquitetura, com o ArchUnit, confere essas regras a cada build.**
- **Nomes, com produtos como exemplo:** `ProductController`; `ProductModel` e `ProductSummaryModel` (respostas); `ProductInput` (requisições); `ProductModelAssembler` e `ProductInputDisassembler`; `ProductService`; `ProductRepository`; `ProductSpecs`; `ProductFilter`. Cada agregado tem um serviço para o próprio cadastro; um serviço que conduz um processo leva o nome do processo.
- **As conversões entre entidades e modelos são escritas à mão nos assemblers**, campo a campo.
- **Os testes ficam no pacote da classe testada.**

## Consequências

- Cada tipo de classe tem um lugar previsível, o mesmo em todos os serviços.
- As camadas se usam por classes `public`, então o compilador não impede, por exemplo, que um controller use um repositório. O teste de arquitetura passa a impedir.
- O código de um agregado fica distribuído pelas camadas. Um pacote que passe de cerca de quinze classes pode ganhar subpacotes por agregado, como `domain.model.order`.
- As Specifications ficam em `domain.repository`, e não em `infrastructure`: o serviço de domínio as usa, e o padrão Specification vem do próprio DDD.
- Com o `open-in-view` desligado (registro 0008), os assemblers só leem o que o serviço carregou. Um dado que falte gera erro, em vez de uma consulta escondida.

## Alternativas consideradas

- **Por funcionalidade no primeiro nível, com `api` e `domain` dentro** (`product.api`, `product.domain`). Guarda o código de um assunto numa pasta e deixa o compilador esconder o repositório do controller. Descartada: num serviço com poucos agregados, a vantagem é pequena; a organização por camadas segue a referência de estudo, e o teste de arquitetura garante os limites.
- **Por funcionalidade, com os subpacotes por tipo dentro** (`product.api.controller`). Descartada: três níveis a mais e pastas de um ou dois arquivos.
- **Arquitetura hexagonal**, com portas, adaptadores e um modelo de domínio separado das entidades JPA. Adiada: dobraria as classes de um serviço de cadastros. Será reavaliada nos serviços de pedidos e pagamentos, onde as regras são mais ricas.
- **Spring Modulith.** Adiado para a E3, porque ele também trata da publicação confiável de eventos.
- **Uma biblioteca de mapeamento, como o ModelMapper.** Descartada: ela copia os campos pelo nome em tempo de execução, e um campo renomeado vira nulo em silêncio, em vez de erro de compilação.
