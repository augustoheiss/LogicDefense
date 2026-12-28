#!/usr/bin/env bash
# LogicDefense (Heiss-Lab) — Production VPS Deployment Script (Zero-Build-On-VPS via GHCR)
# Executed via stdin over SSH by .github/workflows/deploy.yml (never passing secrets on argv).
# Set LOGICDEFENSE_DEPLOY_LIB_ONLY=1 to source helper functions for unit testing in CI.

set -euo pipefail

upsert_env_var() {
  local env_file="$1"
  local var_name="$2"
  local raw_val="$3"
  local quote_single="${4:-0}"
  local tmp_file="${env_file}.tmp"

  (
    umask 077
    grep -v "^${var_name}=" "${env_file}" > "${tmp_file}" || true
    if [ -s "${tmp_file}" ] && [ -n "$(tail -c 1 "${tmp_file}")" ]; then
      printf '\n' >> "${tmp_file}"
    fi
    if [ "${quote_single}" = "1" ]; then
      printf "%s='%s'\n" "${var_name}" "${raw_val}" >> "${tmp_file}"
    else
      printf '%s=%s\n' "${var_name}" "${raw_val}" >> "${tmp_file}"
    fi
    chmod 600 "${tmp_file}"
    mv "${tmp_file}" "${env_file}"
  )
}

validate_image_ref() {
  local ref="$1"
  if [ -z "${ref}" ] || ! printf '%s' "${ref}" | grep -Eq '^[a-z0-9./_-]+:[A-Za-z0-9._-]+$'; then
    echo "::error::Invalid Docker image reference format." >&2
    return 1
  fi
}

read_env_var() {
  local env_file="$1"
  local var_name="$2"
  if [ ! -f "${env_file}" ]; then
    return 0
  fi
  awk -F= -v k="${var_name}" '$1 == k { sub(/^[^=]*=/, ""); gsub(/^'\''|'\''$/, ""); print; exit }' "${env_file}"
}

# Pure helper: given active_ref and optional rollback_ref, reads repo:tag lines on stdin
# and prints every older tag that is safe to delete (keeping active + 1 rollback image).
select_stale_image_tags() {
  local active_ref="${1:-}"
  local rollback_ref="${2:-}"
  local ref
  while IFS= read -r ref; do
    [ -z "${ref}" ] && continue
    case "${ref}" in
      *":<none>"|"<none>:"*) continue ;;
    esac
    if [ "${ref}" = "${active_ref}" ] || { [ -n "${rollback_ref}" ] && [ "${ref}" = "${rollback_ref}" ]; }; then
      continue
    fi
    printf '%s\n' "${ref}"
  done
}

prune_old_logicdefense_images() {
  local active_web="${1:-}"
  local prev_web="${2:-}"
  local active_api="${3:-}"
  local prev_api="${4:-}"
  local web_repo="${active_web%:*}"
  local api_repo="${active_api%:*}"
  local ref removed=0

  if [ -n "${web_repo}" ] && [ "${web_repo}" != "${active_web}" ]; then
    while IFS= read -r ref; do
      [ -z "${ref}" ] && continue
      if docker rmi "${ref}" >/dev/null 2>&1; then
        removed=$((removed + 1))
      fi
    done < <(docker images --format '{{.Repository}}:{{.Tag}}' "${web_repo}" 2>/dev/null | select_stale_image_tags "${active_web}" "${prev_web}")
  fi

  if [ -n "${api_repo}" ] && [ "${api_repo}" != "${active_api}" ]; then
    while IFS= read -r ref; do
      [ -z "${ref}" ] && continue
      if docker rmi "${ref}" >/dev/null 2>&1; then
        removed=$((removed + 1))
      fi
    done < <(docker images --format '{{.Repository}}:{{.Tag}}' "${api_repo}" 2>/dev/null | select_stale_image_tags "${active_api}" "${prev_api}")
  fi

  docker image prune -f >/dev/null 2>&1 || true
  docker builder prune -f --filter "until=24h" >/dev/null 2>&1 || true
  echo "Pruned ${removed} stale logicdefense image tag(s) (kept active + previous rollback)."
}

sync_image_tags() {
  local env_file="${1:-deploy/.env}"
  local web_image="${2:-}"
  local api_image="${3:-}"

  if [ ! -f "${env_file}" ]; then
    echo "::error::Missing ${env_file} on VPS. Provision /srv/logicdefense/deploy/.env (0600) first." >&2
    return 1
  fi

  validate_image_ref "${web_image}" || return 1
  validate_image_ref "${api_image}" || return 1

  upsert_env_var "${env_file}" "LOGICDEFENSE_WEB_IMAGE" "${web_image}" 0
  upsert_env_var "${env_file}" "LOGICDEFENSE_API_IMAGE" "${api_image}" 0
  chmod 600 "${env_file}"
}

main() {
  # Always keep umask 022 for repo files; restrict umask 077 strictly to deploy/.env subshells!
  umask 022
  cd /srv/logicdefense

  local compose_args=(
    -p logicdefense
    -f deploy/docker-compose.prod.yml
    -f deploy/docker-compose.vps.yml
    --env-file deploy/.env
  )

  local target_web_image="${TARGET_WEB_IMAGE:?TARGET_WEB_IMAGE is required}"
  local target_api_image="${TARGET_API_IMAGE:?TARGET_API_IMAGE is required}"

  local prev_sha
  prev_sha="$(git rev-parse HEAD)"

  local prev_web_image=""
  local prev_api_image=""
  local has_env_backup=0
  if [ -f deploy/.env ]; then
    prev_web_image="$(read_env_var deploy/.env LOGICDEFENSE_WEB_IMAGE || true)"
    prev_api_image="$(read_env_var deploy/.env LOGICDEFENSE_API_IMAGE || true)"
    (umask 077 && cp -p deploy/.env deploy/.env.bak && chmod 600 deploy/.env.bak)
    has_env_backup=1
  fi

  # Optional GHCR login (only when GHCR_READ_TOKEN_B64 is provided for private packages)
  if [ -n "${GHCR_READ_TOKEN_B64:-}" ] && [ -n "${GHCR_USERNAME:-}" ]; then
    printf '%s' "${GHCR_READ_TOKEN_B64}" | base64 -d | docker login ghcr.io -u "${GHCR_USERNAME}" --password-stdin >/dev/null
  fi

  rollback_deploy() {
    local reason="$1"
    echo "::error::${reason}"
    docker logs --tail 80 logicdefense-api 2>&1 || true
    docker logs --tail 40 logicdefense-web 2>&1 || true

    if [ "${has_env_backup}" -eq 1 ] && [ -f deploy/.env.bak ]; then
      mv deploy/.env.bak deploy/.env
      chmod 600 deploy/.env
      echo "Restored previous deploy/.env from deploy/.env.bak."
    fi

    echo ">>> Initiating automatic rollback to ${prev_sha}..."
    git reset --hard "${prev_sha}" || true
    docker compose "${compose_args[@]}" up -d --no-build --remove-orphans || true

    local rolled_back=0
    local r api_h web_h
    for ((r = 1; r <= 15; r++)); do
      api_h="$(docker inspect -f '{{.State.Health.Status}}' logicdefense-api 2>/dev/null || echo "missing")"
      web_h="$(docker inspect -f '{{.State.Health.Status}}' logicdefense-web 2>/dev/null || echo "missing")"
      echo "Rollback attempt ${r}/15: api=${api_h} web=${web_h}"
      if [ "${api_h}" = "healthy" ] && [ "${web_h}" = "healthy" ]; then
        rolled_back=1
        break
      fi
      sleep 3
    done
    if [ "${rolled_back}" -eq 1 ]; then
      echo ">>> Automatic rollback SUCCEEDED: production restored to ${prev_sha}."
    else
      echo "::error::Automatic rollback ALSO failed healthcheck! Manual VPS check required."
    fi
  }

  git fetch origin main
  git checkout main
  git pull --ff-only origin main

  if ! sync_image_tags "deploy/.env" "${target_web_image}" "${target_api_image}"; then
    rollback_deploy "sync_image_tags failed; reverting deploy/.env and git HEAD."
    exit 1
  fi

  if ! docker compose "${compose_args[@]}" pull; then
    rollback_deploy "docker compose pull failed; reverting to previous images."
    exit 1
  fi

  if ! docker compose "${compose_args[@]}" up -d --no-build --remove-orphans; then
    rollback_deploy "docker compose up failed; initiating automatic rollback."
    exit 1
  fi

  echo "Waiting for logicdefense-api & logicdefense-web healthchecks..."
  local healthy=0
  local i api_h web_h
  for ((i = 1; i <= 25; i++)); do
    api_h="$(docker inspect -f '{{.State.Health.Status}}' logicdefense-api 2>/dev/null || echo "missing")"
    web_h="$(docker inspect -f '{{.State.Health.Status}}' logicdefense-web 2>/dev/null || echo "missing")"
    echo "Attempt ${i}/25: api=${api_h} web=${web_h}"
    if [ "${api_h}" = "healthy" ] && [ "${web_h}" = "healthy" ]; then
      healthy=1
      break
    fi
    sleep 3
  done

  if [ "${healthy}" -eq 1 ]; then
    echo "Verifying live internal HTML, SEO shells & API routes inside containers..."
    if ! docker exec logicdefense-web sh -c '
      set -e
      for R in "/healthz-web" "/" "/laboratorio/cv-maker" "/laboratorio/sekundo" "/s/smoke-test" "/repositorio/enem" "/jogos/logic-battle" "/diario" "/sobre" "/sitemap.xml" "/llms.txt" "/.well-known/agent.json" "/api/health" "/api/v1/openapi.json"; do
        wget -qO /dev/null "http://127.0.0.1:8080${R}" || { echo "FAILED internal route ${R}"; exit 1; }
      done
    '; then
      echo "::error::Post-deploy internal route verification failed!"
      healthy=0
    fi
  fi

  if [ "${healthy}" -ne 1 ]; then
    rollback_deploy "logicdefense containers failed healthcheck or internal verification."
    exit 1
  fi

  rm -f deploy/.env.bak || true
  prune_old_logicdefense_images "${target_web_image}" "${prev_web_image}" "${target_api_image}" "${prev_api_image}"
  echo "DEPLOY_COMMIT=$(git rev-parse --short HEAD)"
  df -h / | tail -n 1
  docker ps --format "table {{.Names}}\t{{.Status}}"
}

if [ "${LOGICDEFENSE_DEPLOY_LIB_ONLY:-0}" != "1" ]; then
  main "$@"
fi
