#!/usr/bin/env bash
# CI validation & unit tests for scripts/vps-deploy.sh and scripts/ci-ssh-prep.sh
# Runs syntax check (bash -n), static analysis (shellcheck), and isolated env/umask/SSH tests.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEPLOY_SCRIPT="${REPO_ROOT}/scripts/vps-deploy.sh"
SSH_PREP_SCRIPT="${REPO_ROOT}/scripts/ci-ssh-prep.sh"
PATH_FILTER_SCRIPT="${REPO_ROOT}/scripts/ci-path-filter.sh"
GHCR_PRUNE_SCRIPT="${REPO_ROOT}/scripts/ci-ghcr-prune.sh"
SELF_SCRIPT="${REPO_ROOT}/scripts/ci-test-deploy-script.sh"

echo "=== 1. Syntax check (bash -n) ==="
bash -n "${DEPLOY_SCRIPT}"
bash -n "${SSH_PREP_SCRIPT}"
bash -n "${PATH_FILTER_SCRIPT}"
bash -n "${GHCR_PRUNE_SCRIPT}"
bash -n "${SELF_SCRIPT}"

echo "=== 2. Static lint (shellcheck) ==="
if command -v shellcheck >/dev/null 2>&1; then
  shellcheck -x -P "${REPO_ROOT}" -S warning \
    "${DEPLOY_SCRIPT}" \
    "${SSH_PREP_SCRIPT}" \
    "${PATH_FILTER_SCRIPT}" \
    "${GHCR_PRUNE_SCRIPT}" \
    "${SELF_SCRIPT}"
  echo "shellcheck passed with zero warnings."
elif [ "${CI:-}" = "true" ]; then
  echo "::error::shellcheck is required in CI but was not found on PATH."
  exit 1
else
  echo "WARN: shellcheck not installed locally; skipping shellcheck outside CI."
fi

echo "=== 3. Guard against global umask 077 in main() before git pull ==="
if ! awk '/^main\(\)/,/^}/' "${DEPLOY_SCRIPT}" | grep -Eq '^[[:space:]]*umask[[:space:]]+0?22[[:space:]]*$'; then
  echo "::error::main() in ${DEPLOY_SCRIPT} must explicitly enforce 'umask 022' before git pull."
  exit 1
fi
if awk '/^main\(\)/,/^}/' "${DEPLOY_SCRIPT}" | grep -Eq '^[[:space:]]*umask[[:space:]]+0?77[[:space:]]*$'; then
  echo "::error::Found standalone 'umask 077' in main() of ${DEPLOY_SCRIPT}! Restrict umask 077 to deploy/.env subshells only."
  exit 1
fi

echo "=== 3b. Guard against Compose project name collision with sibling stacks (e.g. /srv/openride/deploy) ==="
if ! grep -Eq '^name:[[:space:]]*logicdefense[[:space:]]*$' "${REPO_ROOT}/deploy/docker-compose.prod.yml"; then
  echo "::error::deploy/docker-compose.prod.yml must explicitly declare 'name: logicdefense' to isolate from sibling /srv/*/deploy stacks."
  exit 1
fi
if ! awk '/^main\(\)/,/^}/' "${DEPLOY_SCRIPT}" | grep -Eq -- '-p[[:space:]]+logicdefense'; then
  echo "::error::main() in ${DEPLOY_SCRIPT} must pass '-p logicdefense' to docker compose so --remove-orphans never touches sibling stacks."
  exit 1
fi

echo "=== 4. Unit tests for sync_image_tags, permissions & input validation ==="
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TMP_DIR}"' EXIT

mkdir -p "${TMP_DIR}/deploy" "${TMP_DIR}/public"
printf 'GEMINI_API_KEY=ci-validate-key-only\nLOGICDEFENSE_WEB_IMAGE=ghcr.io/augustoheiss/logicdefense-web:old' > "${TMP_DIR}/deploy/.env"
chmod 600 "${TMP_DIR}/deploy/.env"

export LOGICDEFENSE_DEPLOY_LIB_ONLY=1
# shellcheck source=scripts/vps-deploy.sh
source "${DEPLOY_SCRIPT}"

sync_image_tags "${TMP_DIR}/deploy/.env" \
  "ghcr.io/augustoheiss/logicdefense-web:sha-abc1234" \
  "ghcr.io/augustoheiss/logicdefense-api:sha-abc1234"

grep -qx 'GEMINI_API_KEY=ci-validate-key-only' "${TMP_DIR}/deploy/.env" || {
  echo "::error::Existing secret GEMINI_API_KEY was wiped during sync_image_tags!"
  exit 1
}
grep -qx 'LOGICDEFENSE_WEB_IMAGE=ghcr.io/augustoheiss/logicdefense-web:sha-abc1234' "${TMP_DIR}/deploy/.env"
grep -qx 'LOGICDEFENSE_API_IMAGE=ghcr.io/augustoheiss/logicdefense-api:sha-abc1234' "${TMP_DIR}/deploy/.env"

# Verify umask does NOT leak from env subshell
printf '<html>after</html>\n' > "${TMP_DIR}/public/after.html"
if [ "$(uname -s)" = "Linux" ]; then
  ENV_PERM="$(stat -c '%a' "${TMP_DIR}/deploy/.env")"
  HTML_PERM="$(stat -c '%a' "${TMP_DIR}/public/after.html")"
  if [ "${ENV_PERM}" != "600" ]; then
    echo "::error::Expected deploy/.env to be 600, got ${ENV_PERM}"
    exit 1
  fi
  if [ "${HTML_PERM}" != "644" ]; then
    echo "::error::Expected newly created HTML file to be 644 (umask leaked!), got ${HTML_PERM}"
    exit 1
  fi
fi

# Reject malicious image references
for BAD_IMG in "" "ghcr.io/foo/bar:latest;id" "UPPERCASE/img:tag" "no-tag-here"; do
  if sync_image_tags "${TMP_DIR}/deploy/.env" "${BAD_IMG}" "ghcr.io/augustoheiss/logicdefense-api:ok" >/dev/null 2>&1; then
    echo "::error::sync_image_tags accepted invalid image reference '${BAD_IMG}'!"
    exit 1
  fi
done

echo "=== 4b. Unit tests for read_env_var & select_stale_image_tags (disk retention guard) ==="
[ "$(read_env_var "${TMP_DIR}/deploy/.env" "LOGICDEFENSE_WEB_IMAGE")" = "ghcr.io/augustoheiss/logicdefense-web:sha-abc1234" ]
[ "$(read_env_var "${TMP_DIR}/deploy/.env" "LOGICDEFENSE_API_IMAGE")" = "ghcr.io/augustoheiss/logicdefense-api:sha-abc1234" ]

STALE_OUT="$(printf '%s\n' \
  'ghcr.io/augustoheiss/logicdefense-api:sha-new111' \
  'ghcr.io/augustoheiss/logicdefense-api:sha-prev222' \
  'ghcr.io/augustoheiss/logicdefense-api:sha-old333' \
  'ghcr.io/augustoheiss/logicdefense-api:latest' \
  'ghcr.io/augustoheiss/logicdefense-api:<none>' \
  | select_stale_image_tags \
      'ghcr.io/augustoheiss/logicdefense-api:sha-new111' \
      'ghcr.io/augustoheiss/logicdefense-api:sha-prev222')"

EXPECTED_STALE="$(printf '%s\n' \
  'ghcr.io/augustoheiss/logicdefense-api:sha-old333' \
  'ghcr.io/augustoheiss/logicdefense-api:latest')"

if [ "${STALE_OUT}" != "${EXPECTED_STALE}" ]; then
  echo "::error::select_stale_image_tags mismatch! Got: [${STALE_OUT}] Expected: [${EXPECTED_STALE}]"
  exit 1
fi

echo "=== 5. Unit tests for scripts/ci-ssh-prep.sh (ports, pinned known_hosts & retry plan) ==="
# shellcheck source=scripts/ci-ssh-prep.sh
source "${SSH_PREP_SCRIPT}"

[ "$(validate_ssh_port "")" = "22" ]
[ "$(validate_ssh_port "22")" = "22" ]
[ "$(validate_ssh_port "2222")" = "2222" ]
[ "$(validate_ssh_port $'2222\r')" = "2222" ]
[ "$(validate_ssh_port $' 2222 \r\n')" = "2222" ]
for BAD_PORT in "0" "65536" "abc" "2222;id" "-1" "22 2222"; do
  if validate_ssh_port "${BAD_PORT}" >/dev/null 2>&1; then
    echo "::error::validate_ssh_port accepted invalid port '${BAD_PORT}'!"
    exit 1
  fi
done

[ "$(build_ssh_retry_ports "2222")" = "2222 2222 22" ]
[ "$(build_ssh_retry_ports "22")" = "22 22 22" ]

SYNTH_KEY="AAAAC3NzaC1lZDI1NTE5AAAAISyntheticUnitTestKeyOnly00000000000000"
SSH_TEST_DIR="${TMP_DIR}/ssh-from-bare"
setup_ci_ssh_dir "${SSH_TEST_DIR}" "SYNTHETIC-TEST-KEY-MATERIAL" "# comment line
198.51.100.10 ssh-ed25519 ${SYNTH_KEY}
example.test,198.51.100.20 ssh-ed25519 ${SYNTH_KEY}" "2222"

grep -Fqx "198.51.100.10 ssh-ed25519 ${SYNTH_KEY}" "${SSH_TEST_DIR}/known_hosts"
grep -Fqx "[198.51.100.10]:2222 ssh-ed25519 ${SYNTH_KEY}" "${SSH_TEST_DIR}/known_hosts"
grep -Fqx "example.test ssh-ed25519 ${SYNTH_KEY}" "${SSH_TEST_DIR}/known_hosts"
grep -Fqx "[example.test]:2222 ssh-ed25519 ${SYNTH_KEY}" "${SSH_TEST_DIR}/known_hosts"

SSH_REV_DIR="${TMP_DIR}/ssh-from-bracketed"
setup_ci_ssh_dir "${SSH_REV_DIR}" "SYNTHETIC-TEST-KEY-MATERIAL" "[198.51.100.30]:2222 ssh-ed25519 ${SYNTH_KEY}" "2222"
grep -Fqx "[198.51.100.30]:2222 ssh-ed25519 ${SYNTH_KEY}" "${SSH_REV_DIR}/known_hosts"
grep -Fqx "198.51.100.30 ssh-ed25519 ${SYNTH_KEY}" "${SSH_REV_DIR}/known_hosts"

echo "=== 6. Unit tests for scripts/ci-path-filter.sh (PR scope filtering & fail-open) ==="
export LOGICDEFENSE_PATH_FILTER_LIB_ONLY=1
# shellcheck source=scripts/ci-path-filter.sh
source "${PATH_FILTER_SCRIPT}"

SEKUNDO_ONLY_FILES=$'Sekundo/packages/app/src/app/drive.tsx\nSekundo/packages/core/src/index.ts'
[ "$(match_changed_files '^(Sekundo/|\.github/workflows/ci\.yml$)' "${SEKUNDO_ONLY_FILES}")" = "true" ]
[ "$(match_changed_files '^(Assistente-Moeda-App/|\.github/workflows/ci\.yml$)' "${SEKUNDO_ONLY_FILES}")" = "false" ]
[ "$(match_changed_files '^(backend/|Sekundo/packages/backend/|\.github/workflows/ci\.yml$)' "${SEKUNDO_ONLY_FILES}")" = "false" ]
[ "$(match_changed_files '(\.py$|^\.github/workflows/codeql\.yml$)' "${SEKUNDO_ONLY_FILES}")" = "false" ]
[ "$(match_changed_files '(\.(js|jsx|ts|tsx|mjs|cjs)$|^\.github/workflows/codeql\.yml$)' "${SEKUNDO_ONLY_FILES}")" = "true" ]
# Fail-open when changed file list is empty
[ "$(match_changed_files '^Sekundo/' "")" = "true" ]

echo "=== 7. Unit tests for scripts/ci-ghcr-prune.sh (GHCR & Actions cache retention) ==="
export LOGICDEFENSE_GHCR_PRUNE_LIB_ONLY=1
# shellcheck source=scripts/ci-ghcr-prune.sh
source "${GHCR_PRUNE_SCRIPT}"

GHCR_SAMPLE='[
  {"id":105,"created_at":"2026-12-30T10:00:00Z","metadata":{"container":{"tags":["latest","sha-active"]}}},
  {"id":104,"created_at":"2026-12-29T10:00:00Z","metadata":{"container":{"tags":["sha-prev"]}}},
  {"id":103,"created_at":"2026-12-28T10:00:00Z","metadata":{"container":{"tags":[]}}},
  {"id":102,"created_at":"2026-12-27T10:00:00Z","metadata":{"container":{"tags":["sha-old1"]}}},
  {"id":101,"created_at":"2026-12-26T10:00:00Z","metadata":{"container":{"tags":["sha-old2"]}}}
]'
GHCR_PRUNE_OUT="$(printf '%s' "${GHCR_SAMPLE}" | select_stale_ghcr_version_ids 2 "sha-active")"
GHCR_PRUNE_EXPECTED=$'103\n102\n101'
if [ "${GHCR_PRUNE_OUT}" != "${GHCR_PRUNE_EXPECTED}" ]; then
  echo "::error::select_stale_ghcr_version_ids mismatch! Got: [${GHCR_PRUNE_OUT}] Expected: [${GHCR_PRUNE_EXPECTED}]"
  exit 1
fi

# Never delete the sole remaining version
GHCR_SINGLE='[{"id":201,"created_at":"2026-12-30T10:00:00Z","metadata":{"container":{"tags":[]}}}]'
[ -z "$(printf '%s' "${GHCR_SINGLE}" | select_stale_ghcr_version_ids 2 "")" ]

# Reject invalid package names
for BAD_PKG in "" "../etc" "UPPERCASE" "pkg;id"; do
  if validate_package_name "${BAD_PKG}" >/dev/null 2>&1; then
    echo "::error::validate_package_name accepted invalid name '${BAD_PKG}'!"
    exit 1
  fi
done

CACHE_SAMPLE='{"actions_caches":[
  {"id":501,"last_accessed_at":"2026-12-30T10:00:00Z"},
  {"id":502,"last_accessed_at":"2026-12-29T10:00:00Z"},
  {"id":503,"last_accessed_at":"2026-12-24T10:00:00Z"},
  {"id":504,"last_accessed_at":"2026-12-23T10:00:00Z"}
]}'
CACHE_PRUNE_OUT="$(printf '%s' "${CACHE_SAMPLE}" | select_stale_cache_ids 2)"
CACHE_PRUNE_EXPECTED=$'503\n504'
if [ "${CACHE_PRUNE_OUT}" != "${CACHE_PRUNE_EXPECTED}" ]; then
  echo "::error::select_stale_cache_ids mismatch! Got: [${CACHE_PRUNE_OUT}] Expected: [${CACHE_PRUNE_EXPECTED}]"
  exit 1
fi

echo "ALL deploy, SSH prep, CI path filter & GHCR prune unit tests PASSED!"
