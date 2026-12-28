#!/usr/bin/env bash
# CI validation & unit tests for scripts/vps-deploy.sh and scripts/ci-ssh-prep.sh
# Runs syntax check (bash -n), static analysis (shellcheck), and isolated env/umask/SSH tests.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEPLOY_SCRIPT="${REPO_ROOT}/scripts/vps-deploy.sh"
SSH_PREP_SCRIPT="${REPO_ROOT}/scripts/ci-ssh-prep.sh"
SELF_SCRIPT="${REPO_ROOT}/scripts/ci-test-deploy-script.sh"

echo "=== 1. Syntax check (bash -n) ==="
bash -n "${DEPLOY_SCRIPT}"
bash -n "${SSH_PREP_SCRIPT}"
bash -n "${SELF_SCRIPT}"

echo "=== 2. Static lint (shellcheck) ==="
if command -v shellcheck >/dev/null 2>&1; then
  shellcheck -x -P "${REPO_ROOT}" -S warning "${DEPLOY_SCRIPT}" "${SSH_PREP_SCRIPT}" "${SELF_SCRIPT}"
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

echo "ALL deploy & SSH prep unit tests PASSED!"
