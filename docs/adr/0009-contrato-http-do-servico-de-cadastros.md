# 0009. Contrato HTTP do serviço de cadastros

- Situação: Aceita
- Data: 2026-12-13

## Contexto

As telas pedem dados a contratos de serviço em TypeScript (registro 0002). A API HTTP do serviço de cadastros precisa entregar o que esses contratos esperam, e o frontend precisa de uma descrição exata dessa API para ligar as telas a ela.

## Decisão

- **Recursos no plural, sem prefixo nem versão no caminho:** `/products` e `/products/{id}`. O endereço público fica a cargo do gateway.
- **O JSON segue os nomes e formatos do frontend:** `priceCents` em centavos, datas ISO 8601 em UTC e identificadores UUID.
- **Listas em páginas de 20, numeradas a partir de 1**, com `items`, `page`, `pageCount`, `first`, `last` e `total`. Uma página fora do intervalo devolve a mais próxima.
- **Ordenação por uma coluna e uma direção**, com o SKU como desempate.
- **Busca por parte do nome ou do SKU, sem diferenciar acentos nem maiúsculas.** Os caracteres `%` e `_` contam como texto comum.
- **Valores fixos em maiúsculas, como no Java:** `KITCHEN`, `PRICE`, `DESC`. Um valor desconhecido responde 400.
- **Erros no formato da RFC 9457** (`application/problem+json`), com textos em inglês, voltados a quem desenvolve. As telas têm as próprias mensagens.
- **O disponível em estoque fica fora desta API.** Ele pertence ao estoque (E3); quem precisa dos dois dados junta as duas fontes.
- **OpenAPI gerado a partir do código** pelo springdoc, em `/v3/api-docs`, com a página interativa do Swagger UI.

## Consequências

- O frontend traduz os próprios valores de ordenação (`sku` para `SKU`, `asc` para `ASC`) ao chamar a API.
- Cada página de lista faz uma contagem antes da leitura. Numa tabela de catálogo, o custo é pequeno, e o cálculo fica igual ao das telas.
- A descrição OpenAPI muda junto com o código. Uma mudança no contrato aparece nela sem trabalho extra.

## Alternativas consideradas

- **Escrever o OpenAPI antes do código e gerar as interfaces Java.** Descartado por ora: um gerador a mais no build, e o contrato de referência já existe no TypeScript.
- **Páginas numeradas a partir de 0, o padrão do Spring Data.** Descartado: o frontend numera a partir de 1.
- **O `Pageable` do Spring Data direto na URL** (`sort=campo,direção`). Descartado: permitiria ordenar por qualquer campo da entidade.
- **O formato de página do Spring Data** (`content` e `page`). Descartado: é diferente do formato que as telas já usam.
