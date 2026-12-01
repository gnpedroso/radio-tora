#!/usr/bin/env bash
# Atualiza a API na VPS: puxa o código, reconstrói e reinicia sem perder dados.
set -euo pipefail
cd "$(dirname "$0")/.."
git pull --ff-only
docker compose build api
docker compose up -d
docker compose ps
