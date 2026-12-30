# Produção da Pedimova

Como subir a plataforma num servidor, com HTTPS e com os segredos fora do código. As decisões estão no registro [0037](../docs/adr/0037-ambiente-de-producao.md).

Ainda não há um endereço público: o servidor e o domínio são a atividade P3. Até lá, isto serve para [experimentar neste computador](#experimentar-neste-computador).

| Arquivo                                                        | O que faz                                                                            |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| [`compose.production.yaml`](../compose.production.yaml)        | A plataforma em produção: herda cada parte do `compose.yaml` e escreve só o que muda |
| [`.env.example`](.env.example)                                 | O endereço, a versão e a pasta dos segredos. Nada aqui é secreto                     |
| [`secrets.sh`](secrets.sh)                                     | Sorteia os segredos que faltam, um arquivo para cada                                 |
| [`Caddyfile`](Caddyfile)                                       | A porta de entrada: o certificado e o que a Internet alcança                         |
| [`rabbitmq.sh`](rabbitmq.sh), [`rabbitmq.conf`](rabbitmq.conf) | As contas do RabbitMQ com as senhas de produção                                      |
| [`../keycloak/Dockerfile`](../keycloak/Dockerfile)             | O Keycloak em modo de produção, com o tema e o realm                                 |

## Num servidor

É preciso um Linux com Docker e o Docker Compose, as portas 80 e 443 abertas, um domínio que aponte para ele e o repositório copiado.

1. Sorteie os segredos numa pasta fora do repositório. O script mostra só os nomes, nunca os valores:

   ```bash
   sudo bash production/secrets.sh /etc/pedimova/secrets
   ```

2. Copie as configurações e troque o endereço:

   ```bash
   cp production/.env.example .env
   ```

3. Suba. No servidor, o `.env` faz o mesmo comando do desenvolvimento valer para a produção:

   ```bash
   sudo docker compose up -d --build --wait
   ```

O comando termina quando tudo está pronto. O certificado é pedido na primeira visita ao endereço.

As quatro contas de demonstração têm os mesmos usuários do desenvolvimento e senhas próprias, nos arquivos `account-*-password` da pasta dos segredos. Como um visitante vai entrar é decisão da P4.

## Experimentar neste computador

Um endereço que termina em `.localhost` é sempre o próprio computador, e o Caddy faz para ele um certificado de teste: o navegador avisa que não o conhece. Precisa de cerca de 5 GB de memória livre e das portas 80 e 443. Com o ambiente de desenvolvimento ligado, as portas 3000, 8025 e 16686 estão ocupadas: pare-o antes com `docker compose stop`.

No Git Bash, a partir da pasta do repositório:

```bash
export COMPOSE_FILE=compose.production.yaml PEDIMOVA_DOMAIN=pedimova.localhost PEDIMOVA_VERSION=teste
export PEDIMOVA_SECRETS="$HOME/pedimova-segredos-de-teste"
bash production/secrets.sh "$PEDIMOVA_SECRETS"
docker compose up -d --build --wait
```

A plataforma abre em https://pedimova.localhost. Os dados ficam em volumes próprios (`pedimova-production_*`), separados dos do desenvolvimento.

Os testes criam registros e recriam o Keycloak. Rodam só numa pilha feita para isso:

```bash
docker compose cp door:/data/caddy/pki/authorities/local/root.crt "$PEDIMOVA_SECRETS/../pedimova-teste.crt"
cd frontend
NODE_EXTRA_CA_CERTS="$PEDIMOVA_SECRETS/../pedimova-teste.crt" E2E_SECRETS="$PEDIMOVA_SECRETS" \
  E2E_COMPOSE_PROJECT=pedimova-production E2E_APP_URL=https://pedimova.localhost \
  E2E_API_URL=https://pedimova.localhost/api E2E_AUTH_URL=https://pedimova.localhost/realms/pedimova \
  npm run e2e:producao
```

Para terminar, `docker compose down -v` apaga a pilha de teste e os dados dela. **Nunca use `-v` no servidor:** é o que apaga os bancos.

## O que atende onde

| Endereço                               | O que é                                         | Quem alcança      |
| -------------------------------------- | ----------------------------------------------- | ----------------- |
| `https://<domínio>/`                   | As telas, e por elas a API em `/api`            | Todos             |
| `https://<domínio>/realms/pedimova/…`  | Só a entrada, a renovação e a saída             | Todos             |
| `127.0.0.1:3000`, `:16686` e `:8025`   | Grafana, Jaeger e Mailpit                       | Só o servidor     |
| Bancos, serviços, RabbitMQ, Prometheus | Sem porta publicada e sem saída para a Internet | Só uns aos outros |

As três páginas de apoio não pedem senha. Quem administra o servidor as abre por um túnel, e elas aparecem no próprio computador, em http://localhost:3000, http://localhost:16686 e http://localhost:8025:

```bash
ssh -L 3000:127.0.0.1:3000 -L 16686:127.0.0.1:16686 -L 8025:127.0.0.1:8025 <usuário>@<servidor>
```

## Segredos

São 22: as senhas dos oito bancos, das seis contas do RabbitMQ e das quatro contas de demonstração, os segredos dos dois clientes de serviço no Keycloak, a chave do provedor de pagamentos e o segredo das confirmações dele.

- A pasta só abre para quem a criou. Os arquivos dentro dela podem ser lidos por qualquer conta porque cada contêiner lê os seus com uma conta sem privilégios, e só vê os que recebeu.
- Rodar o script de novo mantém os que existem e sorteia só os que faltam, como depois de uma versão que traga um novo.
- **Guarde uma cópia da pasta num cofre.** Sem ela, um backup dos bancos não volta a funcionar com os serviços.

Para trocar um segredo, apague o arquivo dele, rode o script e refaça os contêineres que o usam. Alguns também estão gravados em outro lugar:

| Segredo                          | Além de trocar o arquivo                                                                                 |
| -------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Contas do RabbitMQ               | Nada: ele lê as senhas a cada início. Refaça o `rabbitmq` e o serviço                                    |
| Provedor de pagamentos (os dois) | Nada: refaça o `payment-service` e o `payment-provider` juntos                                           |
| Senha de um banco                | Troque também no banco, com `ALTER ROLE … PASSWORD`, antes de refazer o serviço                          |
| Clientes de serviço e contas     | Já estão no banco do Keycloak. Troque por lá, ou recrie o banco dele, que volta a ler o arquivo do realm |

## Pagamento e e-mails

Os dois continuam simulados. Quando houver um provedor de pagamentos ou um servidor de e-mail de verdade, tire do `compose.production.yaml` a linha que afrouxa a regra dele, além de trocar o endereço e os segredos:

| Linha                                                     | O que ela permite                                           |
| --------------------------------------------------------- | ----------------------------------------------------------- |
| `PEDIMOVA_PROVIDER_SIMULATED`, no `payment-service`       | Um administrador paga ou recusa um PIX por um botão         |
| `…_STARTTLS_REQUIRED: "false"`, no `notification-service` | O e-mail sai sem TLS, até o Mailpit, que está na mesma rede |

## Memória

Medido em 30/12/2026, com a plataforma inteira no ar depois de cerca de 20 minutos de testes:

| Parte                           | Em uso     | Limite     |
| ------------------------------- | ---------- | ---------- |
| Oito programas em Java          | 2.727 MB   | 4.096 MB   |
| Keycloak                        | 653 MB     | 1.024 MB   |
| Oito bancos PostgreSQL          | 481 MB     | 2.048 MB   |
| Grafana, Prometheus e Jaeger    | 358 MB     | 1.536 MB   |
| RabbitMQ                        | 125 MB     | 512 MB     |
| Entrada, telas e caixa de teste | 63 MB      | 320 MB     |
| **Total**                       | **4,3 GB** | **9,3 GB** |

Um servidor com **8 GB de memória e 4 processadores** comporta a plataforma. Presa a quatro processadores, ela ficou pronta em 1 minuto e 16 segundos, com os bancos vazios. As imagens ocupam cerca de 10 GB de disco, e construí-las no servidor pede mais memória do que rodá-las.
