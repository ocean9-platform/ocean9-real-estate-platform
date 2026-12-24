#!/usr/bin/env bash
# One-command deploy on the server. Run from the ocean9-platform folder:  ./deploy/deploy.sh
# Takes a PostgreSQL backup (pg_dump) first, then rebuilds and restarts. Roll back with: git checkout <previous-tag> && ./deploy/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."

COMPOSE="docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production"

if [ ! -f deploy/.env.production ]; then
  echo "Missing deploy/.env.production (copy deploy/.env.production.example and fill it in)"; exit 1
fi

if $COMPOSE ps --status running app >/dev/null 2>&1 && [ -n "$($COMPOSE ps -q app)" ]; then
  echo "Backing up database..."
  mkdir -p backups
  $COMPOSE exec -T db pg_dump -U ocean9 -Fc ocean9 > "backups/ocean9-$(date +%Y%m%d-%H%M%S).dump" || true
fi

git pull --ff-only
$COMPOSE up -d --build
echo "Waiting for health check..."
for i in $(seq 1 30); do
  if $COMPOSE exec -T app node -e "fetch('http://localhost:4000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; then
    echo "Deployed OK."; exit 0
  fi
  sleep 2
done
echo "Health check failed. See: $COMPOSE logs --tail=100 app"; exit 1
