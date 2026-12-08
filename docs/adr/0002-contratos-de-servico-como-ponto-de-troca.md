# 0002. Contratos de serviço como ponto de troca entre demonstração e API

- Situação: Aceita
- Data: 2026-12-07

## Contexto

Na Etapa 6, cada área ganhou um contrato em `frontend/src/services` (`orderService`, `customerService`, `productService`, `inventoryService`, `paymentService`), que define o que as telas podem pedir: listas com busca, filtros, ordenação e página de 20 linhas, detalhes e as mensagens de erro de cada área.

Os contratos são cumpridos hoje por implementações de demonstração, que leem um cenário guardado no IndexedDB do navegador. A função `browserServices()` é o único lugar que escolhe essas implementações.

Para gerar, conferir e consultar o cenário, a Etapa 6 também escreveu regras de negócio em TypeScript (`frontend/src/domain/*Rules.ts` e `invariants.ts`). Algumas funções dessas regras são reutilizadas pelos serviços demonstrativos para calcular as informações apresentadas nas consultas.

Com o backend a partir da E1 (registro 0001), é preciso decidir o papel de cada uma dessas peças.

## Decisão

1. **As telas dependem só dos contratos.** Cada entrega acrescenta uma implementação HTTP do contrato da sua área. A escolha entre demonstração e API continua num único ponto.
2. **A API segue o formato dos contratos**, ajustado quando o backend mostrar que precisa: busca, filtros, ordenação, paginação e erros são definidos uma vez para os dois lados. A geração dos tipos do frontend a partir da documentação da API (OpenAPI) será avaliada na E1.
3. **O backend é a fonte das regras de negócio.** Nenhuma regra nova é escrita em TypeScript. O frontend formata, ajuda a preencher e mostra o que o backend respondeu. A matriz de permissões continua no frontend só para mostrar ou esconder o que o perfil pode usar; quem autoriza é o backend.
4. **As regras já escritas em TypeScript servem só à demonstração**: ao gerador do cenário, à conferência das invariantes e à preparação dos dados de leitura dos serviços demonstrativos. As telas não as usam para decidir nada. Quando o serviço Java de uma área existir, a regra dele é a que vale. Na E4 e na E5 será avaliado trocar o gerador por dados de demonstração vindos do backend, se a duplicação pesar.
5. **A demonstração continua, só para leitura**: nos testes, nas prévias e no uso sem o backend rodando. Gravações exigem a API. Nos testes das telas, as gravações usam um substituto simples do contrato, escrito no próprio teste.

## Consequências

- Uma tela nova não precisa mudar apenas porque a sua área passa da demonstração para a API, desde que o contrato seja preservado.
- Os testes das telas continuam rápidos e independentes do backend.
- Os testes das regras em TypeScript documentam os casos das regras de negócio; eles servem de lista de casos para os testes em Java, sem que o código seja reaproveitado.
- O formato de um contrato passa a ter dois lados: mudar o contrato exige mudar a API, e vice-versa.

## Alternativas consideradas

- **Remover a demonstração quando o backend chegar.** Descartada: os testes das telas passariam a depender do backend, e o sistema não poderia ser mostrado sem ele.
- **Manter as regras nos dois lados.** Descartada: cada regra mudaria em dois lugares, e as duas versões acabariam divergindo.
