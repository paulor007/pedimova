# 0005. Publicação por pull request com verificações obrigatórias

- Situação: Aceita
- Data: 2026-12-09

## Contexto

Até a Etapa 6, os commits revisados eram enviados direto para a `main`, e a integração contínua rodava depois. Numa prova feita no fim da Etapa 6, um pull request com os três jobs vermelhos continuava com a opção de merge disponível: a integração contínua avisava, mas não impedia.

Com o backend, a `main` passa a ter dois lados que precisam funcionar juntos.

## Decisão

A `main` é protegida por um ruleset do GitHub:

- **Exige pull request:** nada chega à `main` por push direto. Não há aprovação obrigatória de outra pessoa, porque há um único desenvolvedor.
- **Exige as verificações:** o merge só é liberado com todos os jobs da integração contínua verdes (`Frontend`, `Browsers (firefox)`, `Browsers (webkit)` e `Masterdata service`; desde 2026-12-27, também `Gateway`, `Platform` e `Inventory service`; desde 2026-12-28, também `Order service`, `Payment service` e `Notification service`; desde 2026-12-29, também `Ops service`; e, antes da publicação, `Production`), e com o ramo atualizado em relação à `main`.
- **Bloqueia push forçado e exclusão** da `main`.
- **Ninguém fica de fora das regras**, nem o dono do repositório.

O merge é feito com commit de merge, a única opção habilitada: os commits revisados chegam à `main` com os mesmos identificadores do diff da revisão.

O fluxo de cada atividade passa a ser:

1. implementação num ramo local com o nome da atividade (por exemplo, `e1.1`);
2. revisão técnica do diff, antes de qualquer envio;
3. envio do ramo e abertura do pull request;
4. merge, com todas as verificações verdes.

## Consequências

- Um commit que quebra um teste não chega à `main`, nem por descuido.
- Cada atividade aparece no histórico como um pull request, com a sua descrição e as verificações que passou.
- Cada job novo da integração contínua precisa ser acrescentado ao ruleset, ou o merge acontece sem esperar por ele.
- Publicar exige alguns passos a mais: enviar o ramo, abrir o pull request e fazer o merge.

## Alternativas consideradas

- **Continuar com push direto na `main`.** Descartada: a integração contínua só avisaria depois que o problema já estivesse publicado.
- **Merge por squash.** Descartado: juntaria os commits da atividade num só, e o histórico perderia a separação por responsabilidade.
- **Merge por rebase.** Descartado: recria os commits com novos identificadores, diferentes dos que passaram pela revisão.
