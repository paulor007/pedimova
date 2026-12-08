# 0003. Primeira publicação pública ao fim do M2

- Situação: Aceita
- Data: 2026-12-07

## Contexto

A versão 1 sai em dois marcos. O M1 (E1 a E7) entrega o fluxo de negócio completo. O M2 (E8 a E10) acrescenta, dentro do próprio sistema, as telas de eventos, monitoramento e laboratório de falhas, que mostram como a plataforma se comporta quando algo dá errado.

## Decisão

A primeira publicação pública acontece depois da E10, com o sistema completo: frontend, serviços Java, persistência, integração, segurança, testes, observabilidade e as telas do M2.

Antes disso, as implantações servem só para teste: no computador do desenvolvedor, com Docker Compose, ou em ambientes privados, sem endereço divulgado.

## Consequências

- O que for publicado mostra o sistema inteiro, inclusive a recuperação de falhas.
- O README continua orientando a execução local até a publicação.
- A publicação vira a última atividade do M2, com as decisões de hospedagem registradas num novo registro.

## Alternativas consideradas

- **Publicar ao fim do M1 (E7).** Descartada: o sistema já funcionaria de ponta a ponta, mas sem as telas que mostram eventos, monitoramento e recuperação de falhas.
- **Publicar a cada entrega.** Descartada: exigiria manter um ambiente público e dados de demonstração estáveis desde a E1, antes de existir segurança (E2).
