# 0008. Acesso a dados com Spring Data JPA

- Situação: Aceita
- Data: 2026-12-13

## Contexto

O serviço de cadastros passa a ler produtos do banco e, em seguida, a gravá-los. Escrever à mão o SQL e a conversão de cada linha em objeto repetiria o mesmo código em cada operação. Ao mesmo tempo, o esquema do banco já tem dono: as migrations do Flyway (registro 0006).

## Decisão

- **Spring Data JPA, com o Hibernate:** uma entidade por tabela e repositórios declarados como interfaces, que o Spring Data implementa.
- **O Hibernate só confere o esquema** (`spring.jpa.hibernate.ddl-auto=validate`). Uma entidade que não bate com a tabela impede a partida do serviço.
- **O trabalho no banco termina dentro do serviço** (`spring.jpa.open-in-view=false`). Cada operação roda numa transação, e o que a resposta precisa é carregado antes de ela terminar.
- **Entidades não aparecem na API.** Os assemblers da camada `api` convertem as entidades em records próprios, como `ProductSummaryModel` e `ProductModel`; a entidade pode mudar sem mudar o contrato.
- **Filtros montados em tempo de execução com Specifications**, a API de Criteria do JPA, em `domain.repository`, ao lado do repositório.

## Consequências

- Uma coluna renomeada numa migration sem a mudança correspondente na entidade derruba a partida e os testes: o erro aparece antes de chegar a uma requisição.
- Um dado que a resposta precise e que não tenha sido carregado dentro da transação gera erro, em vez de uma consulta escondida durante a escrita da resposta.
- Os filtros citam campos pelo nome, como `"priceCents"`; um erro de digitação aparece nos testes, não na compilação.
- O SQL continua disponível onde fizer mais sentido: os testes da tabela usam o `JdbcClient` diretamente.

## Alternativas consideradas

- **SQL com `JdbcClient` em todo o serviço.** Descartado: mais código repetido em cada leitura e gravação.
- **Spring Data JDBC.** Descartado: mais simples, mas sem as consultas dinâmicas por Criteria que as listas usam.
- **jOOQ.** Descartado: um gerador de código a mais no build, para um esquema ainda pequeno.
- **Metamodelo tipado do JPA**, que troca `"priceCents"` por uma constante verificada pelo compilador. Adiado: pede um processador de anotações; volta à mesa se as consultas crescerem.
