# Contratos das APIs

Cada arquivo é a descrição OpenAPI de um serviço, como o código Java a gera, com as chaves em ordem e sem o endereço do servidor. O frontend gera os seus tipos a partir daqui.

| Arquivo                           | Serviço              | Tipos gerados no frontend                |
| --------------------------------- | -------------------- | ---------------------------------------- |
| `masterdata-service.openapi.json` | Serviço de cadastros | `frontend/src/services/masterdataApi.ts` |

## Quando a API muda

1. Mude o código do serviço. O teste `ApiDocumentationTests` falha enquanto este arquivo não for a descrição do código.
2. Regrave o arquivo, em `backend/masterdata-service`:

   ```
   ./mvnw test -Dtest=ApiDocumentationTests -Dopenapi.contract.update=true
   ```

3. Gere os tipos de novo, em `frontend`:

   ```
   npm run api:types
   ```

   O teste `scripts/apiTypes.test.ts` falha enquanto os tipos não forem os deste arquivo, e `npm run api:types:check` faz a mesma conferência sem gravar nada.

4. Corrija o que o TypeScript apontar nos serviços HTTP e confira as telas.
