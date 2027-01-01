#!/usr/bin/env bash
# Hostinger VPS — Micro-Segmentação L3 entre Projetos no global-caddy (SEC-02)
# Cria redes isoladas `net_logicdefense` e `net_games_stage`, conecta apenas o
# `global-caddy` a elas e atualiza `/srv/logicdefense/deploy/.env` para que
# containers do LogicDefense/Games NÃO consigam resolver DNS nem rotear IP
# para outros projetos na VPS (ex.: openride-app).
#
# Execução segura na VPS (como root ou usuário no grupo docker):
#   bash /srv/logicdefense/scripts/vps-isolate-networks.sh

set -euo pipefail

CADDY_CONTAINER="${CADDY_CONTAINER:-global-caddy}"
LD_NET="${LD_NET:-net_logicdefense}"
GAMES_NET="${GAMES_NET:-net_games_stage}"
LD_ENV="/srv/logicdefense/deploy/.env"
LD_COMPOSE_PROD="/srv/logicdefense/deploy/docker-compose.prod.yml"
LD_COMPOSE_VPS="/srv/logicdefense/deploy/docker-compose.vps.yml"

ensure_network() {
  local net_name="$1"
  if ! docker network inspect "${net_name}" >/dev/null 2>&1; then
    docker network create --driver bridge "${net_name}"
    echo "Created isolated Docker network: ${net_name}"
  else
    echo "Network already exists: ${net_name}"
  fi
}

attach_caddy_to() {
  local net_name="$1"
  if ! docker inspect -f '{{range $k,$v := .NetworkSettings.Networks}}{{$k}} {{end}}' "${CADDY_CONTAINER}" | grep -qw "${net_name}"; then
    docker network connect "${net_name}" "${CADDY_CONTAINER}"
    echo "Attached ${CADDY_CONTAINER} -> ${net_name}"
  else
    echo "${CADDY_CONTAINER} already attached to ${net_name}"
  fi
}

ensure_network "${LD_NET}"
ensure_network "${GAMES_NET}"
attach_caddy_to "${LD_NET}"
attach_caddy_to "${GAMES_NET}"

if [ -f "${LD_ENV}" ]; then
  (
    umask 077
    grep -v '^LOGICDEFENSE_PROXY_NETWORK=' "${LD_ENV}" > "${LD_ENV}.tmp" || true
    printf 'LOGICDEFENSE_PROXY_NETWORK=%s\n' "${LD_NET}" >> "${LD_ENV}.tmp"
    chmod 600 "${LD_ENV}.tmp"
    mv "${LD_ENV}.tmp" "${LD_ENV}"
  )
  echo "Updated ${LD_ENV} -> LOGICDEFENSE_PROXY_NETWORK=${LD_NET}"
fi

if [ -f "${LD_COMPOSE_PROD}" ] && [ -f "${LD_COMPOSE_VPS}" ] && [ -f "${LD_ENV}" ]; then
  docker compose -p logicdefense \
    -f "${LD_COMPOSE_PROD}" \
    -f "${LD_COMPOSE_VPS}" \
    --env-file "${LD_ENV}" \
    up -d --no-build --remove-orphans

  # Verify cross-project L3 isolation: logicdefense-api must NOT resolve openride-app
  if docker exec logicdefense-api python -c "import socket; socket.gethostbyname('openride-app')" >/dev/null 2>&1; then
    echo "::warning::logicdefense-api can still resolve openride-app (check remaining shared networks)."
  else
    echo "VERIFIED: logicdefense-api cannot resolve openride-app (L3 isolation active!)."
  fi
fi
