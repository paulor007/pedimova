<p align="center">
  <img src="frontend/public/favicon.svg" alt="" width="72" />
</p>

<h1 align="center">Pedimova</h1>

<p align="center">Gestão de pedidos, estoque e pagamentos em uma só plataforma.</p>

> **Estado atual:** A base do frontend está concluída: página pública, área interna com os quatro perfis de demonstração, biblioteca de componentes, dados de demonstração e uma camada de serviços pronta para receber as APIs. A E1 — Cadastros está em andamento: o serviço de cadastros, em Java, já lista, mostra, cria, altera, ativa e desativa produtos por uma API documentada em OpenAPI, com controle de concorrência pela versão de cada produto. Os clientes no serviço e a ligação das telas à API vêm nas próximas atividades. Daí em diante, cada entrega liga um serviço às suas telas. As prévias apresentadas utilizam dados ilustrativos.

## O que é

A Pedimova é uma plataforma de gestão que acompanha cada pedido da criação à entrega.

Pedidos, estoque, pagamentos, notificações e cadastros trabalham de forma integrada. Um pedido criado reserva os itens disponíveis, um pagamento aprovado libera a separação e o cliente recebe avisos nas etapas importantes.

O objetivo é centralizar a operação de uma distribuidora de pequeno ou médio porte, permitindo que cada equipe acompanhe suas responsabilidades com clareza.

### Escopo da versão 1

| Área         | Funcionalidades previstas                                                                                                  |
| ------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Pedidos      | Criação com cliente, itens e forma de pagamento; situação e histórico; separação, envio, entrega e cancelamento com motivo |
| Estoque      | Saldo físico, reservado e disponível; reserva e baixa automáticas; ajustes e alertas de estoque mínimo                     |
| Pagamentos   | PIX com prazo de validade, cartão, confirmação, expiração e estorno                                                        |
| Notificações | E-mails ao cliente nas etapas de pagamento, envio, entrega e cancelamento                                                  |
| Cadastros    | Gestão de clientes e produtos                                                                                              |
| Painel       | Indicadores de pedidos, faturamento, ticket médio, situações e pendências que exigem atenção                               |

A plataforma terá quatro perfis de acesso: **Administrador, Atendente, Estoquista e Financeiro**, cada um com permissões específicas.

Na primeira versão, a integração com o provedor de pagamentos será simulada. O backend, os eventos e os mecanismos de processamento serão desenvolvidos nas próximas entregas.

---

## Para recrutadores e desenvolvedores

A Pedimova é um projeto de portfólio que desenvolvo de ponta a ponta, desde o levantamento dos requisitos e a experiência do usuário até a implementação da arquitetura e do código.

O objetivo técnico é demonstrar boas práticas de desenvolvimento de software, organização de código, testes, segurança, mensageria e arquitetura distribuída.

### Situação do desenvolvimento

O desenvolvimento começou pela base do frontend, com dados de demonstração:

| Etapa                                      | Situação  |
| ------------------------------------------ | --------- |
| 1. Ambiente e estrutura do projeto         | Concluída |
| 2. Identidade visual e design system       | Concluída |
| 3. Página de apresentação                  | Concluída |
| 4. Navegação, rotas e layout do painel     | Concluída |
| 5. Componentes reutilizáveis               | Concluída |
| 6. Tipos, dados de demonstração e serviços | Concluída |

A partir daqui, cada entrega liga um serviço Java às telas que o usam, de ponta a ponta:

| Entrega                | O que passa a funcionar                                             | Situação     |
| ---------------------- | ------------------------------------------------------------------- | ------------ |
| E1 — Cadastros         | Cadastrar, editar e desativar produtos e clientes                   | Em andamento |
| E2 — Acesso e perfis   | Entrar com os quatro perfis e ver só o permitido                    | Planejada    |
| E3 — Estoque           | Ajustar o estoque e ver as movimentações                            | Planejada    |
| E4 — Pedidos e reserva | Criar pedidos que reservam estoque ou são cancelados por falta dele | Planejada    |
| E5 — Pagamentos        | Pagar com PIX ou cartão; expirar, recusar, cancelar com estorno     | Planejada    |
| E6 — Entrega e e-mails | Separar, enviar e entregar; o cliente recebe os e-mails             | Planejada    |
| E7 — Painel            | Indicadores do dia e métricas técnicas                              | Planejada    |
| E8 — Eventos           | Ver a trilha de eventos e tratar a DLQ dentro do sistema            | Planejada    |
| E9 — Monitoramento     | Saúde, circuit breakers e filas numa tela só                        | Planejada    |
| E10 — Laboratório      | Provocar falhas isoladas e ver a recuperação                        | Planejada    |

A E7 fecha o primeiro marco (o fluxo de negócio completo) e a E10, o segundo. A primeira publicação pública acontece depois da E10, com o sistema completo; até lá, a execução é local ou em ambientes privados de teste.

Cada entrega só termina quando roda de ponta a ponta com um comando, tem testes no serviço e nas telas, um roteiro de verificação neste README e as suas decisões registradas. As decisões de arquitetura ficam em [`docs/adr`](docs/adr/README.md).

### Arquitetura planejada

**Serviços de negócio**

A arquitetura prevê cinco serviços:

- Pedidos
- Estoque
- Pagamentos
- Notificações
- Cadastros

Cada serviço terá suas próprias responsabilidades e seu próprio banco de dados.

**Comunicação entre serviços**

A comunicação será baseada principalmente em eventos distribuídos pelo RabbitMQ.

Chamadas HTTP serão utilizadas quando uma resposta imediata for necessária, como nas validações de clientes e produtos.

**Entrada e segurança**

A plataforma prevê:

- API Gateway como ponto de entrada.
- Autenticação e autorização com Keycloak.
- Controle de acesso baseado nos quatro perfis de usuário.

**Padrões e mecanismos planejados**

- Saga coreografada com ações de compensação.
- Transactional Outbox.
- Consumidores idempotentes.
- Chaves de idempotência.
- Controle de versão otimista.
- Circuit Breaker, timeout e novas tentativas.
- Dead Letter Queue (DLQ).
- Processamento agendado.
- Rastreamento distribuído.

> Para uma empresa deste porte, um monólito modular poderia atender aos requisitos. A escolha por microsserviços é deliberada para aprofundar o estudo de sistemas distribuídos e demonstrar os desafios de integração, consistência e resiliência.

A versão 1 não prevê Kafka, Kubernetes, Eureka ou Config Server, pois essas ferramentas não são necessárias ao escopo inicial.

### Escopo técnico da versão 1

| Item                  | Quantidade |
| --------------------- | ---------: |
| Requisitos funcionais |         32 |
| Regras de negócio     |         31 |
| Telas planejadas      |         16 |
| Perfis de acesso      |          4 |
| Serviços de negócio   |          5 |

Esses indicadores representam o escopo planejado e não funcionalidades já concluídas.

### Tecnologias

| Camada              | Tecnologias                                                                                      | Situação           |
| ------------------- | ------------------------------------------------------------------------------------------------ | ------------------ |
| Frontend            | React 19, TypeScript, Vite 8, Tailwind CSS 4, React Router e Lucide                              | Em uso             |
| Qualidade de código | ESLint, Prettier                                                                                 | Em uso             |
| Testes do frontend  | Vitest, no Node e no navegador (Playwright)                                                      | Em uso             |
| Integração contínua | GitHub Actions                                                                                   | Em uso             |
| Backend             | Java 25, Spring Boot 4.2, Spring Data JPA, springdoc-openapi, Spring Cloud Gateway, Resilience4j | Em construção (E1) |
| Banco de dados      | PostgreSQL 18, Flyway, Testcontainers nos testes                                                 | Em construção (E1) |
| Execução            | Docker Compose                                                                                   | Em construção (E1) |
| Segurança           | Keycloak                                                                                         | A partir da E2     |
| Mensageria          | RabbitMQ                                                                                         | A partir da E3     |
| Observabilidade     | OpenTelemetry, Jaeger, Prometheus, Grafana                                                       | A partir da E4     |

### Decisões técnicas do frontend

**Identidade visual e design tokens**

O projeto utiliza tokens para cores, tipografia, espaçamentos, bordas e outros elementos visuais, mantendo consistência entre os componentes.

**Acessibilidade**

A implementação considera navegação por teclado, foco visível, contraste, descrições acessíveis e preferência por movimento reduzido.

As verificações de acessibilidade e desempenho acompanham o desenvolvimento.

**Responsividade**

A apresentação pública é desenvolvida para computador, tablet e celular, com adaptações específicas para conteúdos visuais complexos.

**Componentes reutilizáveis**

As telas são montadas com uma biblioteca própria de componentes, em `src/components/ui`:

| Grupo     | Componentes                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------------ |
| Ações     | Botão (com estado de carregamento) e botão de ícone                                                    |
| Campos    | Texto, seleção, texto longo, campos com máscara (CPF/CNPJ, CEP, telefone) e moeda                      |
| Avisos    | Faixa de aviso, mensagens rápidas e mensagens de erro junto dos campos                                 |
| Janelas   | Janela de confirmação e folha de filtros para o celular                                                |
| Listas    | Tabela com ordenação, lista de cartões, filtros, paginação, esqueleto de carregamento e estados vazios |
| Etiquetas | Situação de pedidos, pagamentos e cadastros, sempre com texto além da cor                              |

Em desenvolvimento, o catálogo em `/design-system` mostra cada componente com seus estados e regras de uso. Ele não faz parte da versão publicada.

**Listas com estado no endereço**

Busca, filtros, ordenação e página de uma lista ficam no endereço da página. O link pode ser compartilhado, a lista se mantém ao recarregar e o botão Voltar desfaz cada mudança.

**Testes automatizados**

As regras puras do frontend têm testes com Vitest no Node: valores em reais, datas no horário de Brasília, máscaras, validação de CPF e CNPJ (inclusive o CNPJ alfanumérico), contagens, ordenação, paginação, leitura dos parâmetros do endereço, dados de demonstração e serviços.

O comportamento dos componentes é testado num navegador de verdade: janelas modais, teclado, foco, nomes e descrições acessíveis e mensagens temporárias. Os mesmos testes rodam no Chromium a cada execução e, na integração contínua, também no Firefox e no WebKit, o motor do Safari.

**Dados de demonstração e serviços**

As telas pedem dados a contratos de serviço, um por área (pedidos, clientes, produtos, estoque e pagamentos), com busca, filtros, ordenação e páginas de 20 linhas. Produtos e clientes já vêm do serviço de cadastros, em Java, com PostgreSQL. As demais áreas continuam numa demonstração que gera um cenário coerente e o guarda no navegador, restaurado todo dia às 3h.

A cada entrega, a área ganha uma implementação que chama a API Java, e as telas passam a usá-la sem precisar mudar enquanto o contrato for preservado. As regras de negócio ficam no backend; a demonstração continua para os testes e para o uso sem o backend, só para leitura: ela recusa gravações com uma mensagem, sem simular que gravou.

Os tipos que o frontend usa para falar com a API são gerados da descrição OpenAPI do serviço, guardada em [`contracts`](contracts/README.md), e a CI falha quando o código, a descrição e os tipos divergem. O que a API ainda não tem, como o estoque disponível de um produto (E3) e os pedidos de um cliente (E4), não aparece nas telas, em vez de aparecer com um número inventado.

**Organização do domínio**

As situações de pedidos e pagamentos, os perfis de acesso e a matriz de permissões são centralizados em `src/domain`, permitindo reutilização e consistência na aplicação.

**Acesso de demonstração e permissões**

O menu, as rotas e as telas consultam a mesma matriz de permissões. Um perfil não vê o que não pode usar, e um endereço digitado diretamente mostra a página de acesso negado.

As rotas internas ficam sob `/app`. Antes de cada tela, as funções de carregamento do React Router verificam a sessão e a permissão; sem sessão, o visitante vai para a tela de acesso e, depois de entrar, volta ao endereço que tinha pedido.

| Já funciona no frontend                                     | Depende do backend                                        |
| ----------------------------------------------------------- | --------------------------------------------------------- |
| Escolha de um dos quatro perfis na tela de acesso           | Login com usuário e senha pelo Keycloak                   |
| Menu, rotas e acesso negado conforme o perfil               | Autorização validada no gateway e em cada serviço         |
| Sessão de demonstração guardada no navegador, até sair      | Sessão com token, expiração por inatividade               |
| Área interna com menu lateral, menu móvel e páginas de erro | Conteúdo real de pedidos, cadastros, estoque e pagamentos |

A sessão de demonstração registra apenas o perfil escolhido. Ela não é um mecanismo de segurança, porque qualquer pessoa pode alterar o armazenamento do navegador. A proteção real dos dados será feita pelo backend; no frontend, o módulo `src/session` é o único ponto que será substituído pela autenticação definitiva.

**Organização do desenvolvimento**

As alterações são implementadas progressivamente, verificadas com TypeScript, ESLint, Prettier, testes automatizados e build de produção, e registradas em commits com responsabilidades definidas. A cada push, o GitHub Actions repete essas verificações numa máquina limpa.

### Estrutura do frontend

```text
frontend/src/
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
├── session/      # Sessão de demonstração e verificações das rotas
└── storage/      # Registro da demonstração no IndexedDB do navegador
```

### Como executar

Pré-requisitos:

- Node.js 24 LTS
- Git

Clone o repositório:

```bash
git clone https://github.com/paulor007/pedimova.git
cd pedimova/frontend
```

Instale as dependências:

```bash
npm ci
```

Para os testes de componentes, instale também o navegador que eles usam:

```bash
npx playwright install chromium
```

Inicie o ambiente de desenvolvimento:

```bash
npm run dev
```

A aplicação poderá ser acessada em:

`http://localhost:5173`

Para conhecer a área interna, use **Acessar Plataforma** e escolha um dos perfis.

As telas de produtos e de clientes precisam do serviço de cadastros rodando (veja [Serviço de cadastros](#serviço-de-cadastros-backend)). Em desenvolvimento e na prévia, o Vite repassa os endereços `/api` para `http://127.0.0.1:8081`; outro endereço pode ser indicado em `PEDIMOVA_API_TARGET` ao iniciar o Vite. Uma build que fale com a API em outro endereço usa `VITE_API_URL` (veja `.env.example`). Sem o serviço, as duas telas mostram que não conseguiram carregar e oferecem tentar de novo; as demais áreas continuam funcionando com a demonstração.

O catálogo de componentes, disponível apenas em desenvolvimento, fica em:

`http://localhost:5173/design-system`

### Scripts disponíveis

| Comando                | Finalidade                                       |
| ---------------------- | ------------------------------------------------ |
| `npm run dev`          | Inicia o servidor de desenvolvimento             |
| `npm run build`        | Verifica os tipos e gera a versão de produção    |
| `npm run preview`      | Executa a prévia da versão de produção           |
| `npm run lint`         | Analisa o código com ESLint                      |
| `npm run format`       | Formata o projeto com Prettier                   |
| `npm run format:check` | Verifica a formatação sem modificar os arquivos  |
| `npm test`             | Executa os testes uma vez, no Node e no Chromium |
| `npm run test:watch`   | Executa os testes a cada arquivo salvo           |
| `npm run api:types`    | Gera os tipos da API a partir de `contracts`     |
| `npm run api:types:check` | Confere se os tipos da API estão em dia       |
| `npm run e2e`          | Executa o teste de ponta a ponta (veja abaixo)   |

Para rodar os testes de componentes em outros navegadores, instale-os com `npx playwright install firefox webkit` e indique quais usar: `TEST_BROWSERS=firefox,webkit npx vitest run --project browser`.

O teste de ponta a ponta (`e2e/masterdata.e2e.ts`) usa as telas de produtos e de clientes no Chromium, no Firefox e no WebKit, sobre a API e um PostgreSQL. Cada execução cria registros próprios, por isso ele precisa de um banco descartável, nunca o banco do Compose com dados que importam. Ele não roda na CI; com o frontend e o serviço de pé, rode:

```bash
E2E_APP_URL=http://127.0.0.1:5173 E2E_API_URL=http://127.0.0.1:8081 npm run e2e
```

`E2E_BROWSERS` escolhe os navegadores (por padrão, os três) e `E2E_SCREENSHOTS`, uma pasta, guarda uma captura de cada passo.

### Serviço de cadastros (backend)

Pré-requisitos: Java 25 (por exemplo, Eclipse Temurin) e Docker (o Docker Desktop, no Windows e no macOS). O Maven não precisa ser instalado: o serviço traz o Maven Wrapper (`mvnw`).

A partir da raiz do repositório, suba o banco e depois o serviço:

```bash
docker compose up -d masterdata-db
cd backend/masterdata-service
./mvnw spring-boot:run
```

O banco fica em `127.0.0.1:5433`, e o serviço cria as tabelas ao subir. Os dados continuam no volume do Docker quando o contêiner para: `docker compose stop` interrompe o banco, e `docker compose down -v` apaga o banco e os dados locais.

O serviço responde em `http://localhost:8081/actuator/health` com HTTP 200:

```json
{
  "groups": ["liveness", "readiness"],
  "status": "UP"
}
```

Para compilar e rodar os testes: `./mvnw verify`. O Docker precisa estar em execução: os testes sobem um PostgreSQL próprio, num contêiner descartável, sem tocar no banco do Compose.

No PowerShell, utilize `.\mvnw.cmd` no lugar de `./mvnw`. No Prompt de Comando, utilize `mvnw.cmd`.

As rotas de produtos:

- `GET /products`: a lista, em páginas de 20, com os parâmetros `search` (parte do nome ou do SKU), `category`, `active`, `sortColumn` (`SKU`, `NAME` ou `PRICE`), `direction` (`ASC` ou `DESC`) e `page`, a partir de 1;
- `GET /products/{id}`: um produto, com a versão no cabeçalho `ETag` (como `"3"`), ou 404 quando ele não existe. Com `If-None-Match` trazendo essa etiqueta, a resposta é 304, sem corpo;
- `POST /products`: um produto novo, já ativo, com `sku`, `name`, `description`, `category`, `priceCents` e `minimumStock`, todos obrigatórios. Responde 201, com o endereço do produto em `Location`, a versão em `ETag` e o produto no corpo, ou 409 quando o SKU já existe;
- `PUT /products/{id}`: altera um produto, com os mesmos campos e regras da criação, sobre a versão lida, que vai em `If-Match` com o `ETag` recebido. Responde 200, com a nova versão em `ETag` e o produto no corpo. Os mesmos dados de novo não mudam a versão;
- `PUT /products/{id}/active` e `DELETE /products/{id}/active`: ativam e desativam um produto. Respondem 204, também quando ele já estava na situação pedida, ou 404 quando ele não existe.

Um produto nunca é excluído, só desativado: ele continua na consulta e na lista, onde `active=false` mostra só os inativos, e nenhuma rota o exclui.

Os limites de cada campo são os mesmos da tabela: SKU com até 32 caracteres, de letras maiúsculas e números, em grupos ligados por um hífen, como `COZ-001`; nome com até 120 caracteres; descrição com até 2.000, podendo ficar vazia; categoria `KITCHEN`, `OFFICE`, `CLEANING` ou `APPLIANCES`; preço em centavos e estoque mínimo em números inteiros, a partir de 0. Os espaços no começo e no fim do nome e da descrição são descartados.

A alteração usa controle de concorrência otimista. Cada produto tem uma versão, que muda a cada gravação, inclusive na ativação e na desativação. O `If-Match` leva uma única etiqueta forte, a da versão lida (`"3"`): é uma restrição deliberada do contrato, mais estrita que a RFC 9110, que admite uma lista. Sem `If-Match`, ou com `*`, a alteração responde 428. Sobre uma versão que outra pessoa já alterou, responde 412: basta ler o produto de novo e refazer a alteração. Uma etiqueta fraca (`W/"3"`), uma lista de etiquetas ou algo que não seja uma versão também responde 412. Se duas alterações sobre a mesma versão chegam no mesmo instante, a segunda responde 409.

Os erros seguem a RFC 9457 (`application/problem+json`). Um campo fora das regras responde 400, e um SKU repetido, na criação ou na alteração, 409; nos dois casos, a lista `errors` traz o campo em `pointer` (como `#/sku`) e a regra em `code` (como `NotBlank` ou `Unique`). Um valor que não pode ser lido também responde 400 com a lista: uma categoria desconhecida tem o código `Enum`, com os valores aceitos no detalhe, e um texto onde vai um número, o código `Type`. O detalhe nunca repete o valor enviado. Um número com casas decimais em `priceCents` ou `minimumStock` é recusado da mesma forma, com `Type`, em vez de cortado (`spring.jackson.deserialization.accept-float-as-int=false`), para que 25.90 enviado no lugar de 2590 não vire 25 centavos. Só um corpo que nem é JSON responde 400 sem a lista.

As rotas de clientes seguem as mesmas convenções:

- `GET /customers`: a lista, em páginas de 20, com os parâmetros `search` (parte do nome, ou do CPF ou CNPJ, digitado com ou sem pontuação), `active`, `sortColumn` (`NAME`), `direction` e `page`;
- `GET /customers/{id}`: um cliente, com o endereço de entrega e a versão em `ETag`, ou 404 quando ele não existe. Com `If-None-Match`, a resposta é 304;
- `POST /customers`: um cliente novo, já ativo, com `kind`, `name`, `document`, `email`, `phone` e `address`, todos obrigatórios. O endereço tem `postalCode`, `street`, `number`, `complement`, `district`, `city` e `state`, e só o complemento pode faltar. Responde 201, com `Location`, `ETag` e o cliente no corpo, ou 409 quando o documento já pertence a outro cliente;
- `PUT /customers/{id}`: altera um cliente, com os mesmos campos e regras da criação, sobre a versão lida em `If-Match`, com as mesmas respostas da alteração de produtos;
- `PUT /customers/{id}/active` e `DELETE /customers/{id}/active`: ativam e desativam um cliente, com 204, ou 404 quando ele não existe.

Um cliente nunca é excluído, só desativado: os pedidos dele continuam apontando para ele, e nenhuma rota o exclui.

O tipo (`kind`) decide o documento. `PERSON` tem um CPF, com 11 números, e `COMPANY`, um CNPJ, com 12 letras maiúsculas ou números seguidos de 2 números, o que inclui o CNPJ alfanumérico. O documento vai sem pontuação (`52998224725`, e não `529.982.247-25`) e com dígitos verificadores válidos. A API e o banco conferem esses dígitos, e o banco garante que dois clientes nunca tenham o mesmo documento. Um documento fora dessas regras responde 400, com `#/document` e o código `ValidDocument`. Um documento repetido responde 409, com o código `Unique`. Nem a mensagem nem o log do serviço repetem o documento.

Os demais campos:

- nome com até 150 caracteres;
- e-mail obrigatório, com até 254 caracteres, um único `@` e sem espaços;
- telefone só com números, com o DDD (10 ou 11);
- CEP com 8 números;
- rua com até 120 caracteres, número com até 20 (texto, como `S/N` ou `120-A`), complemento com até 60, bairro e cidade com até 80;
- UF entre as 27 siglas (`MG`, `SP`, `DF`...).

Os espaços no começo e no fim dos textos são descartados, e um complemento em branco é gravado como ausente. Os erros dos campos do endereço apontam para o campo dentro dele, como `#/address/postalCode`.

A lista mostra o tipo, o nome, o documento, o e-mail, o telefone e a situação. A quantidade de pedidos e o histórico de pedidos vêm do serviço de pedidos, numa entrega seguinte.

Com o serviço rodando, a descrição completa da API fica em `http://localhost:8081/v3/api-docs`, e a página interativa, em `http://localhost:8081/swagger-ui.html`. A mesma descrição, com os tipos de conteúdo, as respostas de erro de cada rota, os cabeçalhos de versão e as regras do CPF e do CNPJ, fica em [`contracts/masterdata-service.openapi.json`](contracts/README.md), que um teste mantém igual ao código.

#### Roteiro de verificação dos cadastros

Com o serviço e o frontend rodando, entre como **Administrador**:

1. Em **Produtos**, use **Novo produto** e salve sem preencher: cada campo obrigatório mostra o que falta. Preencha, salve e recarregue a página: o produto continua lá.
2. Cadastre outro produto com o mesmo SKU: o campo SKU diz que ele já existe.
3. Abra o produto em duas abas. Salve uma mudança na primeira e outra na segunda: a segunda mostra o que mudou e não grava nada até você escolher entre a versão atual e as suas alterações.
4. Desative o produto, confirme, e veja a situação mudar. Na lista, busque pelo nome ou SKU, filtre por categoria e situação, ordene pelo preço e mude de página: o endereço guarda tudo, e Voltar refaz o caminho.
5. Em **Clientes**, cadastre uma pessoa física: um CPF com dígito errado é recusado no próprio campo. Cadastre outra com o mesmo CPF: o campo diz que ele já existe. Troque para pessoa jurídica: o campo passa a ser o CNPJ, que aceita letras.
6. Busque o cliente pelo CPF ou CNPJ, com ou sem pontuação, e desative-o.
7. Entre como **Financeiro**: o cliente aparece só para consulta, e **Novo cliente** não existe.
8. Pare o serviço e recarregue a lista: ela diz que não conseguiu carregar. Suba o serviço de novo e use **Tentar de novo**.

O código do serviço é organizado em camadas: `api` (entrada HTTP), `domain` (regras e acesso ao banco) e `core` (configuração e apoio técnico), mais `infrastructure` quando houver um adaptador técnico. Um teste de arquitetura confere as regras entre elas a cada build.

O código Java segue o Spring Java Format: `./mvnw spring-javaformat:apply` formata os arquivos, e o build recusa código fora do formato.

### Sobre o nome

**Pedimova** é o nome comercial escolhido para a plataforma.

O projeto utilizou inicialmente o nome técnico provisório **OrderFlow**, que ainda aparece em documentos de planejamento e no histórico de desenvolvimento.

---

## Autor

Paulo Roberto Lavarini de Oliveira

GitHub: [github.com/paulor007](https://github.com/paulor007)
