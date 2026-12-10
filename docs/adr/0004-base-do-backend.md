# 0004. Base do backend: Java 25, Spring Boot 4.2 e Maven

- Situação: Aceita
- Data: 2026-12-09

## Contexto

A E1 começa o backend com o serviço de cadastros (`masterdata-service`). As escolhas feitas aqui valem para os serviços seguintes: pedidos, estoque, pagamentos, notificações, operações e o gateway.

Em dezembro de 2026, o Spring Boot tem três linhas com suporte da comunidade: a 4.0, até 31/12/2026; a 4.1, até 31/07/2027; e a 4.2, lançada em 19/11/2026, até 31/12/2027. O Spring Cloud 2026.0, de onde vem o gateway, foi lançado para a 4.2.

## Decisão

- **Java 25**, a versão de suporte longo (LTS) mais recente, na distribuição Eclipse Temurin.
- **Spring Boot 4.2**, a linha com o suporte mais longo e a única compatível com o Spring Cloud 2026.0. As correções (4.2.x) entram quando saírem; a 4.3 será avaliada quando for lançada.
- **Maven, sempre pelo Maven Wrapper** (`mvnw`): a versão do Maven fica registrada no próprio serviço, e ninguém precisa instalá-lo.
- **Um projeto Maven independente por serviço**, em `backend/<serviço>`, sem projeto pai por enquanto.
- **Nomes:** `groupId` `br.com.pedimova`; pacotes `br.com.pedimova.<área>`, começando por `br.com.pedimova.masterdata`.
- **Portas:** 8080 fica para o gateway; o serviço de cadastros usa 8081, e os próximos seguem a sequência.
- **Configuração** em `application.properties`.
- **Testes** com JUnit, AssertJ e o suporte de testes do Spring Boot. Cada starter usado no serviço vem acompanhado do seu starter de testes.

## Consequências

- O mesmo comando constrói e testa cada serviço no computador do desenvolvedor e na integração contínua: `./mvnw verify`.
- Cada serviço tem as suas versões. Uma atualização do Spring Boot precisa ser feita em todos os serviços.
- O projeto acompanha uma linha recente do Spring Boot e precisa de atualizações a cada seis meses, aproximadamente, para continuar com suporte.

## Alternativas consideradas

- **Gradle.** Mais flexível e mais rápido em projetos grandes, mas o arquivo de build é um programa (em Kotlin ou Groovy), o que acrescentaria mais uma linguagem ao começo do backend. O `pom.xml` do Maven só descreve o projeto.
- **Java 21.** Descartado: é um LTS anterior, e não há nada que impeça o 25.
- **Spring Boot 4.1 ou 4.0.** Descartados: suporte mais curto, e o Spring Cloud atual não funciona com eles.
- **Um projeto pai para todos os serviços.** Adiado: com um serviço só, não há repetição a evitar, e os serviços são implantados separadamente. Será revisto quando a repetição entre os serviços pesar.
- **Configuração em YAML.** Descartada: no YAML, um erro de recuo muda o significado sem avisar. No `.properties`, cada linha traz a chave inteira.
