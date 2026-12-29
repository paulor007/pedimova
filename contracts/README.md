# Contratos das APIs

Cada arquivo é a descrição OpenAPI de um serviço, como o código Java a gera, com as chaves em ordem e sem o endereço do servidor. O frontend gera os seus tipos a partir daqui.

| Arquivo                             | Serviço                 | Tipos gerados no frontend                  |
| ----------------------------------- | ----------------------- | ------------------------------------------ |
| `masterdata-service.openapi.json`   | Serviço de cadastros    | `frontend/src/services/masterdataApi.ts`   |
| `inventory-service.openapi.json`    | Serviço de estoque      | `frontend/src/services/inventoryApi.ts`    |
| `order-service.openapi.json`        | Serviço de pedidos      | `frontend/src/services/orderApi.ts`        |
| `payment-service.openapi.json`      | Serviço de pagamentos   | `frontend/src/services/paymentApi.ts`      |
| `notification-service.openapi.json` | Serviço de notificações | `frontend/src/services/notificationApi.ts` |
| `ops-service.openapi.json`          | Serviço de operações    | `frontend/src/services/opsApi.ts`          |

As rotas com que um serviço chama outro (`/internal`, no de cadastros) não estão aqui: o gateway não as abre, e nenhuma tela as usa. Elas estão nos registros [0020](../docs/adr/0020-servico-de-estoque.md) e [0022](../docs/adr/0022-servico-de-pedidos.md). Também não estão a do aviso do provedor de pagamentos, no registro [0025](../docs/adr/0025-servico-de-pagamentos-e-provedor-simulado.md), e a que diz quais falhas uma sessão de laboratório ligou, no [0035](../docs/adr/0035-laboratorio-de-falhas-isolado-por-sessao.md).

## Quando a API muda

1. Mude o código do serviço. O teste `ApiDocumentationTests` falha enquanto este arquivo não for a descrição do código.
2. Regrave o arquivo, na pasta do serviço (`backend/masterdata-service`, `backend/inventory-service`, `backend/order-service`, `backend/payment-service`, `backend/notification-service` ou `backend/ops-service`):

   ```
   ./mvnw test -Dtest=ApiDocumentationTests -Dopenapi.contract.update=true
   ```

3. Gere os tipos de novo, em `frontend`:

   ```
   npm run api:types
   ```

   O teste `scripts/apiTypes.test.ts` falha enquanto os tipos não forem os deste arquivo, e `npm run api:types:check` faz a mesma conferência sem gravar nada.

4. Corrija o que o TypeScript apontar nos serviços HTTP e confira as telas.
