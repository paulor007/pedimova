# Produção da Pedimova

Como subir a plataforma num servidor, com HTTPS e com os segredos fora do código. As decisões estão nos registros [0037](../docs/adr/0037-ambiente-de-producao.md), da plataforma, [0038](../docs/adr/0038-servidor-e-dominio.md), do servidor, e [0039](../docs/adr/0039-demonstracao-publica.md), da demonstração pública.

Ainda não há um endereço público. Até lá, isto serve para [experimentar neste computador](#experimentar-neste-computador).

| Arquivo                                                        | O que faz                                                                            |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| [`compose.production.yaml`](../compose.production.yaml)        | A plataforma em produção: herda cada parte do `compose.yaml` e escreve só o que muda |
| [`.env.example`](.env.example)                                 | O endereço, a versão e a pasta dos segredos. Nada aqui é secreto                     |
| [`server.sh`](server.sh)                                       | Prepara um Ubuntu novo: entrada só por chave, firewall, atualizações e Docker        |
| [`secrets.sh`](secrets.sh)                                     | Sorteia os segredos que faltam, um arquivo para cada                                 |
| [`Caddyfile`](Caddyfile)                                       | A porta de entrada: o certificado e o que a Internet alcança                         |
| [`rabbitmq.sh`](rabbitmq.sh), [`rabbitmq.conf`](rabbitmq.conf) | As contas do RabbitMQ com as senhas de produção                                      |
| [`../keycloak/Dockerfile`](../keycloak/Dockerfile)             | O Keycloak em modo de produção, com o tema e o realm                                 |
| [`../compose.demo.yaml`](../compose.demo.yaml), [`../demo/`](../demo) | A demonstração pública: as contas à vista, os dados inventados e a recriação das 3h |

## Num servidor

É preciso um Ubuntu LTS novo (24.04 ou 26.04), com 4 processadores, 8 GB de memória e 40 GB de disco, e um domínio. Com 16 GB, sobra memória para construir as imagens nele.

### Preparar o servidor

1. No seu computador, crie uma chave só para ele. A empresa do servidor recebe a parte pública, o arquivo `.pub`; a outra não sai do seu computador:

   ```bash
   ssh-keygen -t ed25519 -C pedimova -f ~/.ssh/pedimova_servidor
   ```

2. Entre no servidor e copie o repositório:

   ```bash
   ssh -i ~/.ssh/pedimova_servidor root@<servidor>
   apt-get update && apt-get install -y git
   git clone https://github.com/paulor007/pedimova.git /opt/pedimova
   cd /opt/pedimova
   ```

3. Prepare-o. Leva poucos minutos, e pode rodar de novo a qualquer hora:

   ```bash
   bash production/server.sh
   ```

4. **Sem fechar essa janela, abra outra e entre de novo com a chave.** Se não entrar, a primeira ainda serve para corrigir. Se as duas se fecharem, resta o terminal que a empresa do servidor oferece no painel dela.

5. Se o script avisar que uma atualização espera, reinicie com `reboot`.

O que muda no servidor:

| Assunto       | Como fica                                                                                             |
| ------------- | ----------------------------------------------------------------------------------------------------- |
| Entrada       | Só com a chave. Nenhuma senha entra por SSH, nem a de `root`                                          |
| Portas        | De fora, só a do SSH, a 80 e a 443                                                                    |
| Atualizações  | As de segurança do Ubuntu se instalam sozinhas. Quando uma pede, o servidor reinicia às 4h de Brasília |
| Docker        | O da própria Docker, instalado depois de conferir a chave de quem o assina                            |
| Hora          | A universal, nos logs e nos agendamentos                                                              |

Depois de um reinício, a plataforma volta sozinha, em 2 a 3 minutos. O Docker não se atualiza sozinho: `apt-get update && apt-get upgrade` traz a versão nova, sem parar os contêineres.

**Uma porta que um contêiner publica não passa pelo firewall do Ubuntu.** Quem mantém as outras fechadas é o `compose.production.yaml`, que só publica a da entrada. Uma linha `ports:` nova num serviço abre a porta para a Internet, a menos que comece com `127.0.0.1:`.

### Apontar o domínio

Crie dois registros do tipo `A` com o endereço IP do servidor: um para o domínio e outro para `www`, que leva ao primeiro. No Registro.br, eles ficam no domínio, em **DNS**, com o modo avançado ligado. A mudança pode levar algumas horas para chegar a todos.

Não suba a plataforma antes de os dois mostrarem o endereço do servidor. Sem isso o certificado é negado, e quem o emite passa a recusar novos pedidos por um tempo depois de algumas tentativas:

```bash
getent ahostsv4 <domínio> www.<domínio>
```

### Subir a plataforma

1. Sorteie os segredos numa pasta fora do repositório. O script mostra só os nomes, nunca os valores:

   ```bash
   bash production/secrets.sh /etc/pedimova/secrets
   ```

2. Copie as configurações e troque o endereço:

   ```bash
   cp production/.env.example .env
   nano .env
   ```

3. Suba. No servidor, o `.env` faz o mesmo comando do desenvolvimento valer para a produção:

   ```bash
   docker compose up -d --build --wait
   ```

O comando termina quando tudo está pronto. O Caddy pede o certificado assim que inicia, e em geral ele chega em menos de um minuto. Se o endereço não abrir com HTTPS, `docker compose logs door` diz por quê.

Assim, os bancos nascem vazios, e as quatro contas têm os mesmos usuários do desenvolvimento e senhas sorteadas, nos arquivos `account-*-password` da pasta dos segredos. Para receber visitantes, siga com a demonstração pública.

### Abrir a demonstração pública

A demonstração mostra a senha das contas, cria um mês de dados inventados e refaz tudo todo dia às 3h. **Ela apaga todos os dados do ambiente:** é para um servidor que só serve a ela.

1. No `.env`, ponha a camada dela por cima da produção:

   ```bash
   COMPOSE_FILE=compose.production.yaml:compose.demo.yaml
   ```

2. Construa as imagens e crie o ambiente. O segundo comando leva cerca de 3 minutos, e substitui o `docker compose up`:

   ```bash
   docker compose build
   bash demo/recreate.sh
   ```

3. Agende a recriação diária:

   ```bash
   bash demo/schedule.sh
   ```

| O que fazer                                             | Comando                               |
| ------------------------------------------------------- | ------------------------------------- |
| Refazer agora, como depois de alguém escrever o que não devia | `systemctl start pedimova-demo`  |
| Ver o que a última recriação disse                      | `journalctl -u pedimova-demo -n 50`   |
| Ver quando será a próxima                               | `systemctl list-timers pedimova-demo` |

Se uma recriação falha, o servidor tenta de novo, até três vezes em uma hora. Enquanto isso, a porta mostra uma página que pede para esperar.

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

Para ver a demonstração pública, ponha também a camada dela (no Git Bash do Windows, com `;` entre os dois nomes) e troque o último comando:

```bash
export COMPOSE_FILE="compose.production.yaml;compose.demo.yaml"
docker compose build && bash demo/recreate.sh
```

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
| `https://www.<domínio>/`               | Leva ao endereço sem `www`                      | Todos             |
| `https://<domínio>/realms/pedimova/…`  | Só a entrada, a renovação e a saída             | Todos             |
| `https://<domínio>/rastros` e `/metricas` | Jaeger e Grafana, só para olhar              | Todos, só na demonstração pública |
| `127.0.0.1:3000`, `:16686` e `:8025`   | Grafana, Jaeger e Mailpit                       | Só o servidor     |
| Bancos, serviços, RabbitMQ, Prometheus | Sem porta publicada e sem saída para a Internet | Só uns aos outros |

As três páginas de apoio não pedem senha. Quem administra o servidor as abre por um túnel, e elas aparecem no próprio computador, em http://localhost:3000, http://localhost:16686 e http://localhost:8025:

```bash
ssh -i ~/.ssh/pedimova_servidor -L 3000:127.0.0.1:3000 -L 16686:127.0.0.1:16686 -L 8025:127.0.0.1:8025 root@<servidor>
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
