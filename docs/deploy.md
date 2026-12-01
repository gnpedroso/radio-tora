# Colocando a Rádio Tora no ar

Ordem: **domínio → VPS → AzuraCast → API + Caddy → site na Vercel**.
Nos exemplos o domínio é `radiotora.com.br`. Troque pelo de vocês em todos os lugares,
inclusive no `apps/web/vercel.json`.

## 1. Domínio e DNS

Registre o domínio (um `.com.br` sai pelo Registro.br). Crie estes registros DNS:

| Tipo      | Nome        | Aponta para                                   |
| --------- | ----------- | --------------------------------------------- |
| A         | `radio`     | IP da VPS                                     |
| A         | `api`       | IP da VPS                                     |
| A / CNAME | `@` e `www` | Vercel (o painel da Vercel mostra os valores) |

## 2. VPS no Brasil

Requisitos: **Ubuntu 24.04, 2 vCPU, 4 GB de RAM, 40 GB+ de disco, datacenter em São Paulo**.
O AzuraCast pede no mínimo 2 GB, e recomenda 4 GB. Como a API roda junto, fique com 4 GB.

Provedores com datacenter em São Paulo para comparar: Hostinger (KVM), Locaweb, Vultr,
Akamai/Linode e Magalu Cloud. Confira o preço de renovação, não só o promocional, e se o
tráfego incluso passa de 1 TB/mês (50 ouvintes a 128 kbps 24h por dia dá cerca de 2 TB/mês;
na prática bem menos).

Com a VPS criada, entre como root e rode o script de preparação:

```bash
curl -fsSLO https://raw.githubusercontent.com/<sua-org>/radio-tora/main/infra/scripts/setup-server.sh
bash setup-server.sh tora "ssh-ed25519 AAAA... seu@computador"
```

Ele atualiza o sistema, cria o usuário `tora`, deixa o SSH só com chave, liga firewall,
fail2ban, atualizações automáticas, instala o Docker e fecha as portas internas do AzuraCast.
**Antes de fechar a sessão de root**, confirme que `ssh tora@IP` funciona em outro terminal.

## 3. AzuraCast

Instale com o instalador oficial, **mudando as portas** para o Caddy ficar com 80/443:

```bash
sudo mkdir -p /var/azuracast && cd /var/azuracast
sudo curl -fsSL https://raw.githubusercontent.com/AzuraCast/AzuraCast/main/docker.sh -o docker.sh
sudo chmod a+x docker.sh
sudo ./docker.sh install
```

Respostas do instalador:

- Canal de versões: **Stable** (se ele perguntar se quer trocar e o atual já for Stable, responda **N**).
- Portas: **HTTP 8080**, **HTTPS 8443**, SFTP e portas de rádio no padrão.
- Atualizações de imagem pela web: **no** (evita um container com acesso total ao Docker).
  Para atualizar o AzuraCast: `cd /var/azuracast && sudo ./docker.sh update`.
- Bloquear bots e rastreadores: **yes**.

Antes do domínio existir, acesse o painel por túnel SSH, do seu Mac:
`ssh -N -L 8080:127.0.0.1:8080 radio-tora` e abra `http://localhost:8080`
(URL base provisória: `http://localhost:8080`). Se ele não
perguntar, edite `/var/azuracast/.env` (`AZURACAST_HTTP_PORT=8080`,
`AZURACAST_HTTPS_PORT=8443`) e reinicie com `sudo docker compose down && sudo docker compose up -d`.

Depois de subir o Caddy (passo 4), acesse `https://radio.radiotora.com.br` e:

1. Crie a conta de administrador.
2. **Administração → Configurações do sistema**:
   - URL base do site: `https://radio.radiotora.com.br`
   - "Usar proxy web para rádio": **ligado** (ouvintes usam `/listen/...` pelo HTTPS)
   - HTTPS/Let's Encrypt do AzuraCast: **desligado** (quem cuida é o Caddy)
   - "Preferir URL do navegador": **desligado** em produção. Ligado, o AzuraCast monta links
     com o endereço interno usado pela API (`http://azuracast`), que não funciona para ouvintes.
3. Crie a estação com nome curto **`radio_tora`** (ou ajuste `AZURACAST_STATION`).
   Na estação: transmissão on-demand **desligada**; páginas públicas podem ficar ligadas
   até o site estar no ar (depois, teste desligar e confira `/now-playing` e `/schedule/today`).
4. Suba as músicas, monte as playlists do AutoDJ.
5. **Streamers/DJs**: ligue, use a porta **8005** e crie um login para cada locutor.
   Eles transmitem pelo BUTT ou Mixxx apontando para `radio.radiotora.com.br:8005`.
6. **Programação**: é ela que aparece no site. Agende os horários de cada locutor na aba de
   agenda do streamer, e as playlists do AutoDJ na aba de agendamento de cada playlist.
   Use como nome do streamer o **nick do Habbo** do locutor (assim o avatar aparece no site) e
   preencha o título do programa (ex.: "Serra Natalina").
7. Ative o backup automático em **Administração → Backups**.

## 4. API + Caddy

A VPS baixa o código do GitHub com uma **chave de deploy** (só leitura):

```bash
ssh radio-tora
ssh-keygen -t ed25519 -f ~/.ssh/github_deploy -N "" -C "radio-tora-vps"
cat ~/.ssh/github_deploy.pub   # GitHub > repo > Settings > Deploy keys (SEM write access)
printf 'Host github.com\n  IdentityFile ~/.ssh/github_deploy\n  IdentitiesOnly yes\n' >> ~/.ssh/config
chmod 600 ~/.ssh/config
git clone git@github.com:SUA-CONTA/radio-tora.git ~/radio-tora
```

Na VPS ficam **só os segredos**. Toda a configuração que não é segredo (domínios, estação,
intervalos, nome do AutoDJ) está em `infra/docker-compose.yml` e muda por commit.

```bash
cd ~/radio-tora/infra
cp .env.api.example .env.api && cp .env.caddy.example .env.caddy
chmod 600 .env.api .env.caddy
sed -i -e "s/^ADMIN_TOKEN=.*/ADMIN_TOKEN=$(openssl rand -hex 32)/" \
       -e "s/^IP_HASH_SECRET=.*/IP_HASH_SECRET=$(openssl rand -hex 32)/" .env.api
nano .env.caddy                                          # seu e-mail em ACME_EMAIL
docker network ls | grep azuracast                       # deve existir azuracast_default
getent hosts radio.radiotora.com.br api.radiotora.com.br # o DNS precisa responder antes
docker compose up -d --build
docker compose exec api bun apps/api/src/db/seed.ts     # equipe inicial
curl https://api.radiotora.com.br/health
```

Se a rede do AzuraCast tiver outro nome, crie `infra/.env` com `AZURACAST_NETWORK=<nome>`.

### Cartinhas no Discord (opcional)

1. No servidor da rádio, crie um canal **privado** (ex.: `#cartinhas`), visível só para a equipe.
2. Configurações do canal → Integrações → Webhooks → Novo webhook → Copiar URL.
3. Cole em `DISCORD_WEBHOOK_URL` no `infra/.env.api` e rode `docker compose up -d`.
4. A URL é um segredo: se vazar, apague o webhook no Discord e crie outro.

### Backup diário do banco

No cron do usuário `tora` (`crontab -e`):

```
15 4 * * * /home/tora/radio-tora/infra/scripts/backup.sh >> /home/tora/backup.log 2>&1
```

### Deploy automático (sem clicar em nada)

Depois de configurado, todo commit na `main` que passa no CI é publicado sozinho:
o **site** pela Vercel, e a **API + Caddy** pelo job `deploy` do GitHub Actions, que entra na VPS
e roda `infra/scripts/deploy.sh`. Commits que não mexem na API terminam em segundos
(o build é reaproveitado e nada reinicia).

Configuração (uma vez só):

1. **Na VPS**, crie uma chave que **só consegue rodar o deploy** (`restrict` + comando forçado):

   ```bash
   ssh-keygen -t ed25519 -f ~/ci_deploy -N "" -C "github-actions-deploy"
   printf 'restrict,command="%s" %s\n' "$HOME/radio-tora/infra/scripts/deploy.sh" "$(cat ~/ci_deploy.pub)" >> ~/.ssh/authorized_keys
   cat ~/ci_deploy   # copie TUDO, incluindo as linhas BEGIN/END, para o secret VPS_SSH_KEY
   rm ~/ci_deploy ~/ci_deploy.pub
   ```

2. **No Mac**, pegue a identidade da VPS e confira o fingerprint com o que a VPS mostra
   (`ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`):

   ```bash
   ssh-keyscan -t ed25519 IP-DA-VPS 2>/dev/null > /tmp/vps_known_hosts
   ssh-keygen -lf /tmp/vps_known_hosts   # o SHA256 tem que ser igual ao da VPS
   cat /tmp/vps_known_hosts              # esta linha vai no secret VPS_KNOWN_HOSTS
   ```

3. **No GitHub** → repo → Settings → Environments → **New environment** `production`
   (sem revisores obrigatórios, para ser automático) → **Add environment secret**:

   | Secret            | Valor                                     |
   | ----------------- | ----------------------------------------- |
   | `VPS_HOST`        | IP da VPS                                 |
   | `VPS_SSH_KEY`     | conteúdo do `~/ci_deploy` (chave privada) |
   | `VPS_KNOWN_HOSTS` | a linha que o `ssh-keyscan` mostrou       |

Enquanto os secrets não existirem, o job de deploy só avisa e é pulado (o CI não falha).
Para desligar o deploy automático, apague a linha `github-actions-deploy` do
`~/.ssh/authorized_keys` na VPS. O deploy manual continua funcionando:
`~/radio-tora/infra/scripts/deploy.sh`.

O que **não** é automático, e por quê:

- **Segredos** (`infra/.env.api`): mudam raramente e não podem ir para o git.
  Depois de editar: `docker compose up -d`.
- **AzuraCast**: atualização manual com `cd /var/azuracast && sudo ./docker.sh update`,
  para não trocar a versão da rádio no meio de um programa.

## 5. Site na Vercel

1. Importe o repositório na Vercel.
2. **Root Directory**: `apps/web`. A Vercel lê o `vercel.json`, que instala com Bun pela raiz.
3. Variáveis de ambiente (Production):
   - `VITE_API_URL` = `https://api.radiotora.com.br`
   - `VITE_HABBO_HOTEL` = `com.br`
   - `VITE_CHRISTMAS` = `true` (mude para `false` em janeiro)
4. Em `apps/web/vercel.json`, confira se os domínios da **Content-Security-Policy** batem com os
   seus (`api.` em `connect-src`, `radio.` em `media-src` e `img-src`).
5. Adicione o domínio `radiotora.com.br` (e `www`) no projeto.

## 6. Conferência final

- [ ] `https://radiotora.com.br` abre, toca e mostra "tocando agora"
- [ ] `https://radiotora.com.br/player` abre a janelinha
- [ ] Cartinha enviada aparece no canal do Discord (e em `GET /admin/letters`)
- [ ] A programação de hoje aparece no site igual à agenda do AzuraCast
- [ ] `curl -I https://api.radiotora.com.br/health` mostra `strict-transport-security`
- [ ] De fora da VPS, `http://IP:8080` e `http://IP:8000` **não** respondem
- [ ] Teste de cabeçalhos em https://securityheaders.com para o site e a API
