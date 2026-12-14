# 0010. Formatação do código Java

- Situação: Aceita
- Data: 2026-12-13

## Contexto

No início da E1, arquivos Java chegaram com indentações diferentes: tabulação nos gerados pelo Spring Initializr e espaços nos escritos no editor. Conferir espaços à mão custa tempo em toda revisão, e cada editor formata de um jeito.

## Decisão

- **Spring Java Format**, o formatador do próprio Spring, com indentação por tabulação, como no código gerado pelo Initializr.
- **`./mvnw spring-javaformat:apply` formata o código.** Na fase `validate`, o build confere o formato e para quando um arquivo está fora dele, na máquina de desenvolvimento e na integração contínua.
- **O plugin do formatador para o IntelliJ é opcional.** Sem ele, a formatação automática do editor fica desligada para Java.

## Consequências

- Espaços e quebras de linha deixam de ser assunto de revisão.
- A primeira aplicação reformata, num commit próprio, os arquivos que já existiam.
- O formatador interpreta o código com o compilador do Eclipse, que pode demorar a reconhecer as novidades mais recentes do Java. Se um recurso novo da linguagem não puder ser formatado, a decisão volta à mesa.

## Alternativas consideradas

- **Spotless com o google-java-format ou o palantir-java-format.** Descartado: estilos diferentes do que o Spring usa, e mais uma ferramenta para configurar.
- **Checkstyle com as regras do Spring.** Adiado: vai além dos espaços e cobra convenções que o projeto ainda não adotou.
- **Formatação feita no editor.** Descartado: cada editor formata de um jeito, e o início da E1 mostrou o custo.
