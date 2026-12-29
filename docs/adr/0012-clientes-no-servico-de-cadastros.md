# 0012. Clientes no serviço de cadastros

- Situação: Aceita
- Data: 2026-12-15
- Complementado pelo registro [0030](0030-indicadores-do-painel.md): a quantidade de pedidos vem do serviço de pedidos, e a lista não ordena por ela.

## Contexto

O cadastro de clientes (RF04 e RF05 da especificação) guarda o tipo, pessoa física ou jurídica, o nome ou a razão social, o CPF ou o CNPJ, o e-mail, o telefone e o endereço de entrega. A lista de clientes (T07) busca pelo nome ou pelo documento e filtra pela situação. A tela de cliente (T08) edita tudo isso, com o endereço em CEP, rua, número, complemento, bairro, cidade e UF.

A regra RN17 pede o CPF ou o CNPJ único e validado pelos dígitos verificadores. Pede também o e-mail obrigatório, porque é ele que recebe as notificações. E o cliente com pedidos é desativado, nunca excluído.

O frontend já define o contrato: os tipos `Customer` e `Address`, a validação dos documentos em `lib/documents.ts`, que aceita o CNPJ alfanumérico, e a normalização que tira a pontuação e põe as letras em maiúsculas.

A gravação de produtos (registro 0011) já resolveu a validação em duas barreiras, a concorrência pela versão e a desativação. Os clientes seguem o mesmo contrato e acrescentam o documento e o endereço.

## Decisão

- **Uma tabela `customer` (migration V4), com o endereço de entrega nas colunas do próprio cliente.** A tela tem um endereço por cliente, que não existe sem ele e é trocado inteiro. No código, ele é um `record` embutido (`Address`), e a UF é o enum `BrazilianState`, com as 27 siglas.
- **O tipo decide o documento**: `PERSON` tem CPF e `COMPANY` tem CNPJ. Mudar o tipo exige um documento do novo tipo.
- **O documento chega e é gravado como o frontend o normaliza**: sem pontuação e com as letras em maiúsculas (`52998224725`, `12ABC34501DE35`). A API não normaliza. O contrato é estrito, como o do SKU, e um documento com pontuação responde 400. Assim, o banco guarda um formato só, e a unicidade compara valores iguais.
- **O CNPJ pode ser alfanumérico**: 12 letras maiúsculas ou números, seguidos de 2 dígitos verificadores. O cálculo é o da Receita Federal. Cada caractere vale o seu código menos o do `0` (os números valem de 0 a 9 e as letras, de 17 a 42), com os mesmos pesos do CNPJ numérico, que continua válido.
- **Os dígitos verificadores são conferidos em duas barreiras, com a mesma regra:**
  - na API, `CustomerKind.acceptsDocument` é a regra e a anotação `@ValidDocument` a aplica ao corpo, que responde 400 com `#/document` e o código `ValidDocument`;
  - no banco, as funções `cpf_is_valid` e `cnpj_is_valid` sustentam a restrição `customer_document_valid`. Um número com todos os dígitos iguais é recusado nas duas.
- **Documento único decidido pelo banco**, pela restrição `customer_document_unique`. A violação vira 409, com `#/document` e o código `Unique`, na criação e na alteração. A mensagem não repete o documento: ele é um dado pessoal, e quem o enviou sabe qual é.
- **O log do serviço também não repete o documento.** O PostgreSQL descreve uma gravação recusada com os valores da linha (`Key (document)=(...) already exists`), e o driver colocava esse detalhe na mensagem que o Hibernate registra. Com `logServerErrorDetail=false`, o log guarda o erro e o nome da restrição, o que basta para achar a causa, sem os valores. A configuração vale para todas as tabelas do serviço.
- **O e-mail é obrigatório, mas não único.** A especificação não pede unicidade. O formato é o do `@Email` do Bean Validation, somado ao da tabela: um único `@`, sem espaços. Com isso, nenhum e-mail aceito pela API é recusado pelo banco.
- **Os demais campos seguem formatos fixos:**
  - o telefone tem só números, com o DDD (10 ou 11);
  - o CEP tem 8 números;
  - o número do endereço é texto, porque há endereços como `S/N` e `120-A`;
  - o complemento é opcional, e um complemento em branco é gravado como ausente (`null`);
  - os espaços no começo e no fim dos textos são descartados.
- **Os limites de tamanho**, que a especificação não fixa: nome com até 150 caracteres, e-mail com até 254, rua com até 120, número com até 20, complemento com até 60, e bairro e cidade com até 80. A API e a tabela usam os mesmos limites.
- **A lista de clientes:**
  - busca por parte do nome, sem diferença de acentos e de maiúsculas, ou por parte do documento, digitado com ou sem pontuação;
  - filtra por `active`;
  - ordena por `NAME`, com os homônimos na ordem do documento;
  - tem páginas de 20;
  - não traz a quantidade de pedidos (`orderCount`) nem ordena por ela. Essa quantidade e o histórico de pedidos da tela de cliente (RF06) vêm do serviço de pedidos, e não deste.
- **O mesmo contrato de gravação dos produtos** (registro 0011):
  - `POST /customers` responde 201 com `Location` e `ETag`;
  - `PUT /customers/{id}` exige em `If-Match` uma única etiqueta forte, com 428, 412 e 409 nos mesmos casos;
  - `PUT` e `DELETE /customers/{id}/active` respondem 204;
  - `DELETE /customers/{id}` responde 405;
  - o dialeto sem `RETURNING` nas atualizações vale para os clientes sem nenhuma mudança.
- **O campo de um erro aponta para o lugar exato no corpo**, com um JSON Pointer (RFC 6901): `#/address/postalCode`, e não `#/address.postalCode`. Os campos dos produtos não são aninhados, e os seus ponteiros não mudam.
- **O que produtos e clientes fazem igual fica num lugar só:**
  - a busca sem acentos, com os curingas do `LIKE` tratados como texto (`TextSearch`);
  - a leitura do nome da restrição violada (`DatabaseConstraints`);
  - as etiquetas de versão (`EntityTags`), a paginação (`Paging`) e as exceções de domínio.

## Consequências

- A tela de cliente envia o documento já normalizado, como o tipo `Customer` do frontend o descreve. Os dois lados conferem os dígitos com o mesmo algoritmo.
- A regra dos dígitos existe em Java e em SQL e precisa mudar junto nos dois. Os testes `CustomerKindTests` e `CustomerTableTests` usam os mesmos documentos, válidos e inválidos, para que uma divergência apareça no build.
- `CustomerConcurrencyTests` repete com clientes as duas disputas, com duas requisições ao mesmo tempo, cada uma na sua transação:
  - duas alterações sobre a mesma versão, em que a segunda responde 409 e não 500, o que prova que o dialeto também vale aqui;
  - duas criações com o mesmo documento, em que só a restrição do banco decide.
- Como nos produtos, depois de um documento repetido numa alteração, o Hibernate registra no log um aviso `25P02`, e a resposta continua 409.
- Para investigar uma gravação recusada, o valor vem da requisição ou do banco, e não do log do serviço. O log do próprio PostgreSQL ainda registra o detalhe: ele é do servidor do banco, e a sua configuração é do ambiente.
- Um CEP ou um telefone com pontuação é recusado. O frontend os formata enquanto a pessoa digita (`lib/masks.ts`) e precisa enviá-los só com números, como os tipos `Customer` e `Address` descrevem.
- Continuam para a E1.6, antes da geração dos tipos do frontend, as mesmas pendências do registro 0011, agora também para os clientes:
  - os tipos de conteúdo e as respostas de erro na descrição OpenAPI;
  - o campo responsável nos erros de leitura do JSON. Um `kind` ou uma `state` fora da lista responde 400 sem a lista `errors`.

## Alternativas consideradas

- **Aceitar o documento com pontuação e normalizar no servidor.** Descartada: o contrato passaria a ter dois formatos para o mesmo valor, e o frontend já normaliza antes de enviar.
- **Conferir os dígitos só na API.** Descartada: a tabela tem a última palavra sobre as suas regras (registros 0006 e 0011), e uma gravação fora da API não pode deixar um documento inválido.
- **As anotações `@CPF` e `@CNPJ` do Hibernate Validator.** Descartadas: são anotações de campo e não leem o tipo do cliente, que decide qual documento vale. Além disso, a regra do banco seria escrita de qualquer modo, e a do frontend já existe e é a referência.
- **Uma tabela de endereços.** Descartada por ora: a especificação tem um endereço de entrega por cliente, sem identidade própria. Se surgirem vários endereços, uma migration nova separa as colunas.
- **E-mail único.** Descartado: a especificação não o pede, e duas empresas podem usar o mesmo endereço de compras.
- **Validar o CEP, a cidade e a UF num serviço de endereços.** Descartado: a especificação não prevê essa consulta, e ela traria uma dependência externa ao cadastro.
- **Ordenar pela quantidade de pedidos neste serviço.** Descartado: este serviço não conhece os pedidos.
