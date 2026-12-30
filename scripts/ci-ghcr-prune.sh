#!/usr/bin/env bash
# Automatic post-deploy retention & hygiene for GitHub Container Registry (GHCR)
# and GitHub Actions Caches — mirrors scripts/vps-deploy.sh retention policy:
#   - GHCR: keep the active release + 1 previous rollback tagged version (and any 'latest' tag);
#           delete older SHA versions and untagged dangling manifests.
#   - Actions Caches: keep the N most recently accessed caches; delete stale/orphan caches.
#
# Unit-test mode:
#   export LOGICDEFENSE_GHCR_PRUNE_LIB_ONLY=1
#   source scripts/ci-ghcr-prune.sh

set -euo pipefail

validate_package_name() {
  local pkg="$1"
  if ! printf '%s' "${pkg}" | grep -Eq '^[a-z0-9][a-z0-9._-]{0,127}$'; then
    echo "::error::Invalid GHCR package name: ${pkg}" >&2
    return 1
  fi
}

validate_positive_int() {
  local val="$1"
  local name="$2"
  if ! printf '%s' "${val}" | grep -Eq '^[1-9][0-9]*$'; then
    echo "::error::${name} must be a positive integer, got '${val}'" >&2
    return 1
  fi
}

# Reads GHCR versions JSON array from stdin; prints numeric version IDs to delete (one per line).
# Safety invariants:
#   - Never deletes if total versions <= 1.
#   - Always keeps any version tagged 'latest' or matching active_tag.
#   - Keeps the newest keep_tagged_count tagged versions (for fast rollback).
#   - Deletes older tagged versions beyond keep_tagged_count AND all untagged/orphaned versions.
select_stale_ghcr_version_ids() {
  local keep_tagged_count="${1:-2}"
  local active_tag="${2:-}"

  validate_positive_int "${keep_tagged_count}" "keep_tagged_count"

  node -e '
    const fs = require("fs");
    const keepTagged = Number(process.argv[1]);
    const activeTag = process.argv[2] || "";
    const raw = fs.readFileSync(0, "utf8").trim();
    if (!raw) process.exit(0);
    const versions = JSON.parse(raw);
    if (!Array.isArray(versions) || versions.length <= 1) process.exit(0);

    const sorted = [...versions].sort((a, b) => {
      const ta = String(a?.created_at || "");
      const tb = String(b?.created_at || "");
      return tb.localeCompare(ta);
    });

    const keepIds = new Set();
    let keptTagged = 0;

    // Pass 1: always protect "latest" and the active release tag
    for (const v of sorted) {
      const tags = Array.isArray(v?.metadata?.container?.tags) ? v.metadata.container.tags : [];
      if (tags.includes("latest") || (activeTag && tags.includes(activeTag))) {
        keepIds.add(v.id);
      }
    }
    keptTagged = keepIds.size;

    // Pass 2: protect up to keepTagged newest tagged versions (active + rollback)
    for (const v of sorted) {
      if (keepIds.has(v.id)) continue;
      const tags = Array.isArray(v?.metadata?.container?.tags) ? v.metadata.container.tags : [];
      if (tags.length > 0 && keptTagged < keepTagged) {
        keepIds.add(v.id);
        keptTagged += 1;
      }
    }

    // Safety guard: never delete every single version
    if (keepIds.size === 0 && sorted.length > 0) {
      keepIds.add(sorted[0].id);
    }

    for (const v of sorted) {
      if (!keepIds.has(v.id) && /^\d+$/.test(String(v?.id || ""))) {
        process.stdout.write(String(v.id) + "\n");
      }
    }
  ' "${keep_tagged_count}" "${active_tag}"
}

# Reads GitHub Actions caches JSON payload from stdin; prints numeric cache IDs to delete.
select_stale_cache_ids() {
  local keep_newest_count="${1:-10}"

  validate_positive_int "${keep_newest_count}" "keep_newest_count"

  node -e '
    const fs = require("fs");
    const keepCount = Number(process.argv[1]);
    const raw = fs.readFileSync(0, "utf8").trim();
    if (!raw) process.exit(0);
    const payload = JSON.parse(raw);
    const caches = Array.isArray(payload)
      ? payload
      : (Array.isArray(payload?.actions_caches) ? payload.actions_caches : []);
    if (caches.length <= keepCount) process.exit(0);

    const sorted = [...caches].sort((a, b) => {
      const ta = String(a?.last_accessed_at || a?.created_at || "");
      const tb = String(b?.last_accessed_at || b?.created_at || "");
      return tb.localeCompare(ta);
    });

    for (const c of sorted.slice(keepCount)) {
      if (/^\d+$/.test(String(c?.id || ""))) {
        process.stdout.write(String(c.id) + "\n");
      }
    }
  ' "${keep_newest_count}"
}

gh_api_get() {
  local url="$1"
  local out_file="$2"
  curl -sS -o "${out_file}" -w "%{http_code}" \
    -H "Accept: application/vnd.github+json" \
    -H "X-GitHub-Api-Version: 2022-11-28" \
    -H "Authorization: Bearer ${GITHUB_TOKEN:-}" \
    "${url}"
}

gh_api_delete() {
  local url="$1"
  local out_file="$2"
  curl -sS -X DELETE -o "${out_file}" -w "%{http_code}" \
    -H "Accept: application/vnd.github+json" \
    -H "X-GitHub-Api-Version: 2022-11-28" \
    -H "Authorization: Bearer ${GITHUB_TOKEN:-}" \
    "${url}"
}

prune_ghcr_package() {
  local owner="$1"
  local pkg="$2"
  local keep_tagged="${3:-2}"
  local active_tag="${4:-}"

  validate_package_name "${pkg}"
  validate_positive_int "${keep_tagged}" "keep_tagged"

  local tmp_json
  tmp_json="$(mktemp)"
  local tmp_del
  tmp_del="$(mktemp)"
  # shellcheck disable=SC2064
  trap "rm -f '${tmp_json}' '${tmp_del}'" RETURN

  # Try authenticated user endpoint first (works with GITHUB_TOKEN for user-owned packages),
  # then fall back to /users/{owner} or /orgs/{owner}.
  local base_url=""
  local candidate
  for candidate in \
    "https://api.github.com/user/packages/container/${pkg}/versions" \
    "https://api.github.com/users/${owner}/packages/container/${pkg}/versions" \
    "https://api.github.com/orgs/${owner}/packages/container/${pkg}/versions"; do
    local code
    code="$(gh_api_get "${candidate}?per_page=100" "${tmp_json}")"
    if [ "${code}" = "200" ]; then
      base_url="${candidate}"
      break
    fi
  done

  if [ -z "${base_url}" ]; then
    echo "WARN: Could not list GHCR versions for ${pkg} (check Package Settings -> Manage Actions access -> Role: Admin)."
    return 0
  fi

  local stale_ids
  stale_ids="$(select_stale_ghcr_version_ids "${keep_tagged}" "${active_tag}" < "${tmp_json}")"

  if [ -z "${stale_ids}" ]; then
    echo "[ghcr-prune] ${pkg}: already clean (keeping ${keep_tagged} newest tagged versions + latest)."
    return 0
  fi

  local deleted=0
  local skipped=0
  local vid
  while IFS= read -r vid; do
    [ -n "${vid}" ] || continue
    local dcode
    dcode="$(gh_api_delete "${base_url}/${vid}" "${tmp_del}")"
    if [ "${dcode}" = "204" ] || [ "${dcode}" = "200" ]; then
      deleted=$((deleted + 1))
    else
      skipped=$((skipped + 1))
      echo "WARN: Could not delete ${pkg} version ${vid} (HTTP ${dcode})."
    fi
  done <<< "${stale_ids}"

  echo "[ghcr-prune] ${pkg}: deleted ${deleted} stale version(s), skipped ${skipped}, kept ${keep_tagged} newest tagged + latest."
}

prune_actions_caches() {
  local repo="$1"
  local keep_newest="${2:-10}"

  validate_positive_int "${keep_newest}" "keep_newest"

  local tmp_json
  tmp_json="$(mktemp)"
  local tmp_del
  tmp_del="$(mktemp)"
  # shellcheck disable=SC2064
  trap "rm -f '${tmp_json}' '${tmp_del}'" RETURN

  local code
  code="$(gh_api_get "https://api.github.com/repos/${repo}/actions/caches?per_page=100&sort=last_accessed_at&direction=desc" "${tmp_json}")"
  if [ "${code}" != "200" ]; then
    echo "WARN: Could not list Actions caches for ${repo} (HTTP ${code})."
    return 0
  fi

  local stale_ids
  stale_ids="$(select_stale_cache_ids "${keep_newest}" < "${tmp_json}")"
  if [ -z "${stale_ids}" ]; then
    echo "[cache-prune] ${repo}: already clean (<= ${keep_newest} caches)."
    return 0
  fi

  local deleted=0
  local cid
  while IFS= read -r cid; do
    [ -n "${cid}" ] || continue
    local dcode
    dcode="$(gh_api_delete "https://api.github.com/repos/${repo}/actions/caches/${cid}" "${tmp_del}")"
    if [ "${dcode}" = "204" ] || [ "${dcode}" = "200" ]; then
      deleted=$((deleted + 1))
    fi
  done <<< "${stale_ids}"

  echo "[cache-prune] ${repo}: deleted ${deleted} stale cache(s), kept ${keep_newest} most recently accessed."
}

main() {
  local owner="${GITHUB_REPOSITORY_OWNER:-}"
  local repo="${GITHUB_REPOSITORY:-}"
  local active_tag="${ACTIVE_IMAGE_TAG:-}"
  local keep_tagged="${GHCR_KEEP_TAGGED:-2}"
  local keep_caches="${ACTIONS_KEEP_CACHES:-10}"
  local packages_csv="${GHCR_PACKAGES:-logicdefense-web,logicdefense-api}"

  if [ -z "${GITHUB_TOKEN:-}" ]; then
    echo "::error::GITHUB_TOKEN is required to prune GHCR packages and Actions caches." >&2
    exit 1
  fi

  if [ -n "${owner}" ]; then
    local -a packages=()
    IFS=',' read -r -a packages <<< "${packages_csv}"
    local pkg
    for pkg in "${packages[@]}"; do
      [ -n "${pkg}" ] || continue
      prune_ghcr_package "${owner}" "${pkg}" "${keep_tagged}" "${active_tag}"
    done
  fi

  if [ -n "${repo}" ]; then
    prune_actions_caches "${repo}" "${keep_caches}"
  fi
}

if [ "${LOGICDEFENSE_GHCR_PRUNE_LIB_ONLY:-0}" != "1" ]; then
  main "$@"
fi
