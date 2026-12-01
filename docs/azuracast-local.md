# AzuraCast local (para testar no seu computador)

Sobe um AzuraCast de verdade na sua máquina para testar a rádio de ponta a ponta:
AutoDJ, "tocando agora", programação e locutor ao vivo. Tudo fica preso em `127.0.0.1`.

## 1. Docker no Mac

Você precisa de um Docker rodando. Num computador da empresa, prefira o **Colima** (gratuito e
open source). O Docker Desktop exige licença paga em empresas maiores, então confira a política
antes de usá-lo.

```bash
docker --version            # já tem? pule para o passo 2
brew install colima docker docker-compose
mkdir -p ~/.docker/cli-plugins
ln -sfn "$(brew --prefix)/opt/docker-compose/bin/docker-compose" ~/.docker/cli-plugins/docker-compose
colima start --cpu 2 --memory 4 --disk 30   # o AzuraCast pede pelo menos 2 GB
```

## 2. Subir o AzuraCast

```bash
cd infra/local
docker compose up -d
docker compose logs -f      # a 1ª vez demora alguns minutos (baixa a imagem e prepara o banco)
```

Quando os logs acalmarem, abra **http://localhost:8080**.

## 3. Configurar (uma vez só)

1. Crie a conta de administrador (é local, pode ser simples).
2. **URL base do site**: `http://localhost:8080`.
3. **Administração → Configurações do sistema**: ligue **"Usar proxy web para rádio"**.
4. Crie uma estação com **nome curto `radio_tora`** (Icecast + AutoDJ).
5. **Músicas**: suba alguns MP3 e coloque numa playlist ativa (a padrão já serve).
6. Inicie a estação. Em instantes deve aparecer a música tocando no painel.
7. (Opcional) **Programação**: agende a playlist ou um horário de locutor para hoje para ver
   aparecer no site.

## 4. Ligar a API ao AzuraCast local

No `apps/api/.env`:

```bash
AZURACAST_URL=http://localhost:8080
AZURACAST_STATION=radio_tora
STREAM_URL=
NOW_PLAYING_INTERVAL_MS=5000
```

Depois, na raiz do projeto: `bun run dev` e abra **http://localhost:5173**.
O "tocando agora" deve mostrar a música do AutoDJ, e o botão **Ouvir** toca o áudio.

Para conferir a API direto: `curl localhost:3000/now-playing` e `curl localhost:3000/schedule/today`.

## 5. Testar locutor ao vivo (opcional)

1. Na estação: **Streamers/DJs** → ligue e crie um streamer com o **nick do Habbo** como nome.
2. No BUTT (ou Mixxx): servidor `localhost`, porta `8005`, tipo Icecast, mount `/`,
   usuário e senha do streamer.
3. Ao conectar, o site troca para **● AO VIVO** com o nick e o avatar.

## Parar e limpar

```bash
docker compose stop         # para, mantendo tudo
docker compose down         # remove o container, mantém músicas e configurações
docker compose down -v      # apaga TUDO (volta do zero)
colima stop                 # desliga o Docker
```
