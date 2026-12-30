# Operação da Pedimova

O que fazer com a plataforma no ar. O [guia da produção](README.md) diz como montar o servidor.

Os comandos rodam no servidor, na pasta `/opt/pedimova`, como `root`. Para entrar:

```bash
ssh -i ~/.ssh/pedimova_servidor pedimova@<servidor>
sudo -i
cd /opt/pedimova
```

## Ver se está tudo bem

```bash
docker compose ps                                  # cada parte, e se está pronta
bash production/check.sh https://<endereço>        # o que um visitante encontra
docker stats --no-stream                           # memória e processador de cada parte
df -h /                                            # o disco
```

De hora em hora, o GitHub faz a mesma conferência de fora ([`watch.yml`](../.github/workflows/watch.yml)). Se ela falha três vezes em cinco minutos, chega um e-mail do GitHub com o assunto **Run failed: Watch**. A página da execução diz o que não respondeu.

- Ela começa quando existe a variável `PEDIMOVA_URL` no repositório, em **Settings > Secrets and variables > Actions > Variables**, com o endereço inteiro (`https://…`).
- O e-mail vai para quem escreveu o agendamento, e só se os avisos do GitHub Actions estiverem ligados em **Settings > Notifications** da conta.
- O GitHub desliga os agendamentos de um repositório parado por 60 dias, e avisa antes. Um clique em **Enable workflow** os religa.

## Quando algo não responde

| O que se vê                                    | O que olhar                                                                                              |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| "A plataforma já volta", por mais de 5 minutos | `docker compose ps -a`: a parte que não está pronta. Depois, o log dela                                  |
| O navegador recusa o certificado               | `docker compose logs door`: o endereço aponta para este servidor? As portas 80 e 443 estão abertas?      |
| Nada responde, nem o SSH                       | O console do Google Cloud: a máquina está ligada? A avaliação terminou?                                  |
| A entrada recusa todas as contas               | `docker compose logs keycloak`                                                                           |
| Tudo lento                                     | `docker stats`. Uma parte no limite de memória é reiniciada sozinha: `docker compose ps` mostra há quanto |

O primeiro remédio é o mais simples, e na demonstração não perde nada que importe:

```bash
systemctl start pedimova-demo          # refaz a demonstração, com os dados do início
docker compose up -d --no-build --wait # num ambiente com dados de verdade: sobe o que caiu
```

## Ler os logs

```bash
docker compose logs --since 1h order-service       # uma parte, na última hora
docker compose logs -f gateway                     # acompanhar
docker compose logs --since 1h | grep -i error     # procurar em todas
journalctl -u pedimova-demo -n 50                  # a recriação das 3h
less /var/log/pedimova-deploy.log                  # as publicações
```

Cada parte guarda até 30 MB de log, e os mais antigos se apagam sozinhos. Na demonstração, a recriação das 3h apaga todos. Nenhum log tem dado de cliente, senha, token nem o endereço de quem visita. O caminho de um pedido pelos serviços está nos rastros, em `/rastros`.

## Publicar uma versão

1. A versão está na `main`, com as verificações verdes, e o número novo está nos arquivos (`frontend/package.json`, os `pom.xml` e o `production/.env.example`).
2. No computador, ponha a etiqueta:

   ```bash
   git switch main && git pull
   git tag -a v1.0.0 -m "Pedimova 1.0.0"
   git push origin v1.0.0
   ```

3. O [`release.yml`](../.github/workflows/release.yml) constrói e publica as imagens, em cerca de 10 minutos.
4. O GitHub avisa que a publicação espera uma aprovação. Aprove em **Actions > Release > Review deployments**.

O servidor baixa as imagens, troca a versão e confere por fora. Se ela não funciona, a anterior volta sozinha, e a execução fica vermelha.

Sem o GitHub, o mesmo se faz no servidor:

```bash
bash production/deploy.sh 1.0.0
```

## Voltar uma versão

É publicar a anterior, pelo servidor ou em **Actions > Release > Run workflow**, com o número dela:

```bash
bash production/deploy.sh 1.0.0
```

As imagens da versão no ar e da anterior ficam no servidor, e as outras são apagadas. **Uma migration do banco não se desfaz.** Na demonstração não importa, porque os bancos são refeitos. Num ambiente com dados de verdade, faça uma cópia dos bancos antes de cada publicação.

## Ligar o GitHub ao servidor

Uma vez só, depois da primeira subida.

1. No computador, crie uma chave só para isto, sem senha:

   ```bash
   ssh-keygen -t ed25519 -C publicacao -N "" -f ~/.ssh/pedimova_publicacao
   ```

2. No servidor, dê a ela a parte **pública**. A chave só abre o comando que troca a versão:

   ```bash
   bash production/deploy-access.sh "ssh-ed25519 AAAA… publicacao"
   ```

3. No repositório do GitHub, em **Settings > Environments**, crie o ambiente `production` **antes** de qualquer variável:
   - em **Required reviewers**, ponha você mesmo;
   - em **Environment secrets**, crie `PEDIMOVA_DEPLOY_KEY` com o conteúdo do arquivo `pedimova_publicacao`, o que não termina em `.pub`.
4. Em **Settings > Secrets and variables > Actions > Variables**, crie:

   | Variável            | Valor                                                                      |
   | ------------------- | -------------------------------------------------------------------------- |
   | `PEDIMOVA_HOST`     | O endereço do servidor, sem `https://`                                     |
   | `PEDIMOVA_HOST_KEY` | A linha `ssh-ed25519 …` que o `deploy-access.sh` mostrou no fim            |
   | `PEDIMOVA_URL`      | O endereço inteiro, com `https://`                                         |

5. Apague a chave do computador: ela só precisa existir no GitHub.

Sem `PEDIMOVA_HOST`, uma etiqueta publica as imagens e para aí.

## Trocar um segredo

Na demonstração, basta apagar o arquivo, sortear outro e refazer tudo:

```bash
rm /etc/pedimova/secrets/<nome>
bash production/secrets.sh /etc/pedimova/secrets
systemctl start pedimova-demo
```

Num ambiente com dados de verdade, alguns também estão gravados nos bancos. O [guia da produção](README.md#segredos) diz quais.

## Liberar espaço no disco

```bash
docker system df            # o que ocupa
docker image prune -a       # apaga as imagens que nada usa, até a da versão anterior
apt-get clean
```

Nunca use `docker volume prune` nem `docker compose down -v` num ambiente com dados de verdade: é o que apaga os bancos.

## Atualizar o servidor

As correções de segurança do Ubuntu se instalam sozinhas, e o servidor reinicia às 4h de Brasília quando uma pede. O Docker se atualiza à mão, sem parar a plataforma:

```bash
apt-get update && apt-get upgrade
```

## Quando a avaliação do Google Cloud terminar

A avaliação dura 90 dias, ou menos se o crédito acabar. O console mostra os dois em **Faturamento**. No fim, a máquina para, e o Google guarda o que há nela por mais 30 dias antes de apagar. Nada é cobrado sem que alguém ative a conta paga.

Duas semanas antes, decida entre:

- **mudar para outro servidor**: siga o [guia da produção](README.md) nele e aponte o endereço para o IP novo. A demonstração não tem nada para levar;
- **ativar a conta paga**: a partir daí, a máquina e o endereço IP custam dinheiro todo mês;
- **encerrar a publicação**: tire o endereço do portfólio e do README, apague as variáveis `PEDIMOVA_URL` e `PEDIMOVA_HOST` do GitHub e apague a máquina e o IP reservado no console.
