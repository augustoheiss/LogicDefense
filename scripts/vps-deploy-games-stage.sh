#!/usr/bin/env bash
# LogicDefense (Heiss-Lab) — Hostinger VPS On-Demand Games Stage Preview Controller
# Zero-Build-On-VPS: pulls prebuilt GHCR images into /srv/logicdefense/games-stage
# Usage:
#   ACTION=up TARGET_WEB_IMAGE=... TARGET_API_IMAGE=... ./scripts/vps-deploy-games-stage.sh
#   ACTION=down ./scripts/vps-deploy-games-stage.sh

set -euo pipefail

STAGE_DIR="/srv/logicdefense/games-stage"
COMPOSE_FILE="/srv/logicdefense/deploy/docker-compose.games-stage.yml"
ACTION="${ACTION:-up}"

mkdir -p "${STAGE_DIR}"

if [ "${ACTION}" = "down" ]; then
  docker compose -p logicdefense-games-stage -f "${COMPOSE_FILE}" down --remove-orphans || true
  echo "games-stage stopped cleanly; RAM returned to host."
  exit 0
fi

if [ ! -f "${STAGE_DIR}/.env" ]; then
  echo "::error::Missing ${STAGE_DIR}/.env (chmod 600). Provision staging env first." >&2
  exit 1
fi

: "${TARGET_WEB_IMAGE:?TARGET_WEB_IMAGE is required}"
: "${TARGET_API_IMAGE:?TARGET_API_IMAGE is required}"

(
  umask 077
  grep -v -E '^(GAMES_STAGE_WEB_IMAGE|GAMES_STAGE_API_IMAGE)=' "${STAGE_DIR}/.env" > "${STAGE_DIR}/.env.tmp" || true
  printf 'GAMES_STAGE_WEB_IMAGE=%s\nGAMES_STAGE_API_IMAGE=%s\n' "${TARGET_WEB_IMAGE}" "${TARGET_API_IMAGE}" >> "${STAGE_DIR}/.env.tmp"
  chmod 600 "${STAGE_DIR}/.env.tmp"
  mv "${STAGE_DIR}/.env.tmp" "${STAGE_DIR}/.env"
)

COMPOSE_ARGS=(
  -p logicdefense-games-stage
  -f "${COMPOSE_FILE}"
  --env-file "${STAGE_DIR}/.env"
)

docker compose "${COMPOSE_ARGS[@]}" pull
docker compose "${COMPOSE_ARGS[@]}" up -d --no-build --remove-orphans

for i in $(seq 1 20); do
  api_h="$(docker inspect -f '{{.State.Health.Status}}' logicdefense-games-stage-api 2>/dev/null || echo missing)"
  web_h="$(docker inspect -f '{{.State.Health.Status}}' logicdefense-games-stage-web 2>/dev/null || echo missing)"
  echo "Stage health (${i}/20): api=${api_h} web=${web_h}"
  if [ "${api_h}" = "healthy" ] && [ "${web_h}" = "healthy" ]; then
    echo "games-stage is LIVE and healthy."
    exit 0
  fi
  sleep 2
done

echo "::error::games-stage failed healthcheck; tearing down to protect VPS RAM." >&2
docker compose "${COMPOSE_ARGS[@]}" down --remove-orphans || true
exit 1
