# 0038. Servidor e domínio

- Situação: Aceita
- Data: 2026-12-30
- Revisto pelo registro [0040](0040-hospedagem-no-google-cloud.md): o servidor é do Google Cloud, com 2 processadores, e as imagens vêm prontas do GitHub Actions.
- Complementa o registro [0037](0037-ambiente-de-producao.md), que deixou para depois o servidor, o domínio e o certificado de verdade.

## Contexto

A produção sobe com um comando, mas num servidor que alguém já preparou. Um servidor recém-contratado aceita a senha de `root` pela Internet, não tem firewall ligado nem Docker, e logo é achado por programas que varrem a Internet tentando senhas. Preparado à mão, ninguém saberia dizer depois o que foi feito nele, nem refazê-lo.

A plataforma pede 4 processadores e de 4 a 5 GB de memória (registro 0037), e quem a visita está no Brasil.

## Decisão

1. **Um servidor só, no Brasil, alugado por mês ou por ano**, com Ubuntu LTS, 4 processadores e pelo menos 8 GB. O escolhido foi o KVM 4 da Hostinger, com 16 GB: a sobra serve para construir as imagens nele. Nada no repositório depende da empresa.
2. **Um script prepara o servidor**, `production/server.sh`. Ele roda quantas vezes for preciso, para no primeiro erro e confere no fim o que o SSH diz de si mesmo, e não o que foi escrito no arquivo.
3. **Só entra quem tem a chave.** O script fecha as senhas do SSH, e antes confere que há uma chave: sem ela, fecharia o servidor para todos. Quem administra entra como `root`. Uma conta comum que usa o Docker manda no servidor tanto quanto ele, e daria só a impressão de um limite.
4. **De fora, três portas:** SSH, 80 e 443. O firewall do Ubuntu fecha o resto, com uma exceção que é do Docker: a porta que um contêiner publica não passa por ele. Essas quem limita é o `compose.production.yaml`, e um teste da P2 confere que só a entrada publica.
5. **O servidor se atualiza sozinho** no que é de segurança do Ubuntu, e reinicia às 4h de Brasília quando for preciso. A plataforma volta sem ninguém. O Docker se atualiza à mão, e os contêineres seguem no ar enquanto isso.
6. **O Docker vem de quem o faz**, depois de conferir a impressão digital da chave que assina os pacotes. O do Ubuntu pode ser antigo demais para o arquivo do Compose.
7. **O domínio aponta direto para o servidor**, com dois registros `A`. O `www` leva ao endereço sem ele, para a plataforma ter um endereço só: a entrada e os tokens valem para um.
8. **O certificado é o que o Caddy obtém e renova**, como decidido no registro 0037.

## Consequências

- Um servidor novo fica pronto em poucos minutos, e o que há nele está escrito no repositório.
- Perder a chave fecha o SSH. Resta o terminal que a empresa do servidor oferece no painel, com a senha de `root`.
- Um reinício tira a plataforma do ar por 2 a 3 minutos. Um servidor só não tem como evitar isso.
- Uma linha `ports:` nova num serviço abre a porta para a Internet, mesmo com o firewall ligado. O guia avisa, e o teste da produção pega.
- Os backups fora do servidor e o aviso de que ele caiu são da P5.

## Alternativas consideradas

- **Uma plataforma gerenciada, como Render, Railway ou Fly.io.** Dispensaria cuidar do sistema. Elas cobram por programa no ar, e são 24 contêineres; o arquivo do Compose também não serviria como está.
- **Um servidor fora do Brasil.** Custa menos nos planos menores. Cada clique esperaria de 120 a 200 milissegundos a mais.
- **O plano grátis da Oracle.** O limite caiu para 2 processadores, e uma máquina parada pode ser tomada de volta.
- **Ansible ou Terraform.** Valem com vários servidores. Para um, trazem uma ferramenta a mais para fazer o que cabe num script de cem linhas.
- **Fail2ban.** Bloqueia quem erra a senha muitas vezes. Sem senha para acertar, resta só menos linhas no log.
- **Mudar a porta do SSH.** Também só diminui o log, e é mais uma coisa para lembrar.
- **A Cloudflare na frente.** Esconderia o endereço do servidor e seguraria ataques de volume, mas o tráfego passaria aberto por ela. Se for preciso um dia, muda-se só o DNS.
