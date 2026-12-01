#!/usr/bin/env bash
# ------------------------------------------------------------------
# Atualiza a API (e recarrega o Caddy) na VPS, sem perder dados.
# Roda à mão (~/radio-tora/infra/scripts/deploy.sh) ou pelo deploy
# automático do GitHub Actions, que só consegue executar ESTE script.
# ------------------------------------------------------------------
set -euo pipefail
cd "$(dirname "$0")/.."   # pasta infra/

# Um deploy por vez: se outro estiver rodando, espera até 10 min.
exec 9>/tmp/radio-tora-deploy.lock
flock -w 600 9 || { echo "Outro deploy ainda em andamento. Abortando."; exit 1; }

echo "==> $(date '+%F %T') deploy iniciado"
git fetch --quiet origin main
git merge --ff-only --quiet origin/main
echo "==> versão: $(git log -1 --format='%h %s')"

docker compose build api
docker compose up -d --remove-orphans

# Caddyfile pode ter mudado: recarrega sem derrubar conexões.
docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile >/dev/null

# Espera a API responder saudável (até ~90s).
status="starting"
for _ in $(seq 1 45); do
  status=$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose ps -q api)" 2>/dev/null || echo "starting")
  [ "$status" = "healthy" ] && break
  sleep 2
done
if [ "$status" != "healthy" ]; then
  echo "!! A API não ficou saudável (status: $status). Últimos logs:"
  docker compose logs --tail 40 api
  exit 1
fi

docker image prune -f >/dev/null
echo "==> $(date '+%F %T') deploy ok"
