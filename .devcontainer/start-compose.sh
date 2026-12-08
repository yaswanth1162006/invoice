#!/usr/bin/env bash
set -euo pipefail

if [ ! -f .env ]; then
  printf 'JWT_SECRET=%s\n' "$(openssl rand -hex 32)" > .env
fi

docker compose up --build -d
