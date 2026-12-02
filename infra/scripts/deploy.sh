#!/usr/bin/env bash
# ------------------------------------------------------------------
# Updates the API (and reloads Caddy) on the VPS without losing data.
# Runs by hand (~/radio-tora/infra/scripts/deploy.sh) or from the CI
# "deploy" job, whose SSH key can execute ONLY this script.
# See docs/deployment.md (sections 7 and 10) and docs/operations.md.
# ------------------------------------------------------------------
set -euo pipefail
cd "$(dirname "$0")/.."   # infra/

# One deploy at a time: if another one is running, wait up to 10 min.
exec 9>/tmp/radio-tora-deploy.lock
flock -w 600 9 || { echo "Another deploy is still running. Aborting."; exit 1; }

echo "==> $(date '+%F %T') deploy started"
git fetch --quiet origin main
git merge --ff-only --quiet origin/main
echo "==> version: $(git log -1 --format='%h %s')"

docker compose build api
docker compose up -d --remove-orphans

# The Caddyfile may have changed: reload without dropping connections.
docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile >/dev/null

# Wait for the API to report healthy (up to ~90 s).
status="starting"
for _ in $(seq 1 45); do
  status=$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose ps -q api)" 2>/dev/null || echo "starting")
  [ "$status" = "healthy" ] && break
  sleep 2
done
if [ "$status" != "healthy" ]; then
  echo "!! The API did not become healthy (status: $status). Last logs:"
  docker compose logs --tail 40 api
  exit 1
fi

docker image prune -f >/dev/null
# Build cache grows with every deploy; keep only the last week (speeds up rebuilds, saves disk).
docker builder prune -f --filter until=168h >/dev/null
echo "==> $(date '+%F %T') deploy ok"
