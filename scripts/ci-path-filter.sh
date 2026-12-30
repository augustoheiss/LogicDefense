#!/usr/bin/env bash
# Deterministic, fail-open path filter for GitHub Actions jobs.
# Keeps required ruleset job names 100% intact while skipping heavy build/test steps
# on PRs whose diff does not touch any file owned by that job.
#
# Usage (CI):
#   bash scripts/ci-path-filter.sh \
#     --label "Sekundo Monorepo" \
#     --pattern '^(Sekundo/|\.github/workflows/ci\.yml$)'
#
# Unit-test mode:
#   export LOGICDEFENSE_PATH_FILTER_LIB_ONLY=1
#   source scripts/ci-path-filter.sh

set -euo pipefail

match_changed_files() {
  local pattern="$1"
  local changed_files="$2"

  if [ -z "${pattern}" ]; then
    echo "true"
    return 0
  fi

  if [ -z "${changed_files}" ]; then
    # Fail-open: never skip CI if changed file list could not be determined
    echo "true"
    return 0
  fi

  if printf '%s\n' "${changed_files}" | grep -Eq "${pattern}"; then
    echo "true"
  else
    echo "false"
  fi
}

collect_pr_changed_files() {
  local base_ref="${1:-main}"

  # On GitHub pull_request events checked out with fetch-depth: 2, HEAD is the
  # synthetic merge commit (HEAD^1 = base branch tip, HEAD^2 = PR head).
  if git rev-parse --verify --quiet HEAD^2 >/dev/null 2>&1; then
    if git diff --name-only HEAD^1 HEAD 2>/dev/null; then
      return 0
    fi
  fi

  # Fallback when HEAD is not a merge commit (e.g. rebased checkout)
  if [ -n "${base_ref}" ]; then
    git fetch --no-tags --depth=20 origin "${base_ref}" >/dev/null 2>&1 || true
    if git rev-parse --verify --quiet FETCH_HEAD >/dev/null 2>&1; then
      if git diff --name-only "FETCH_HEAD...HEAD" 2>/dev/null; then
        return 0
      fi
      if git diff --name-only FETCH_HEAD HEAD 2>/dev/null; then
        return 0
      fi
    fi
  fi

  return 1
}

main() {
  local label="job"
  local pattern=""
  local event_name="${GITHUB_EVENT_NAME:-}"
  local base_ref="${GITHUB_BASE_REF:-main}"

  while [ "$#" -gt 0 ]; do
    case "$1" in
      --label)
        label="${2:-job}"
        shift 2
        ;;
      --pattern)
        pattern="${2:-}"
        shift 2
        ;;
      --event)
        event_name="${2:-}"
        shift 2
        ;;
      --base-ref)
        base_ref="${2:-main}"
        shift 2
        ;;
      *)
        echo "::error::Unknown argument for ci-path-filter.sh: $1" >&2
        exit 1
        ;;
    esac
  done

  local should_run="true"
  local reason="Full run (${event_name:-local})"

  if [ "${event_name}" = "pull_request" ]; then
    local changed=""
    if changed="$(collect_pr_changed_files "${base_ref}")" && [ -n "${changed}" ]; then
      should_run="$(match_changed_files "${pattern}" "${changed}")"
      if [ "${should_run}" = "true" ]; then
        local sample
        sample="$(printf '%s\n' "${changed}" | PAT="${pattern}" awk '$0 ~ ENVIRON["PAT"] { n++; if (n <= 5) out = (out ? out ", " : "") $0 } END { print out }')"
        reason="Matched PR changes: ${sample}"
      else
        reason="No files matching ${label} scope changed in this PR (skipping heavy steps, keeping required check green)."
      fi
    else
      should_run="true"
      reason="Could not determine PR diff cleanly; failing open to full run."
    fi
  fi

  echo "[ci-path-filter] ${label}: run=${should_run} — ${reason}"
  if [ -n "${GITHUB_OUTPUT:-}" ]; then
    printf 'run=%s\n' "${should_run}" >> "${GITHUB_OUTPUT}"
  fi
}

if [ "${LOGICDEFENSE_PATH_FILTER_LIB_ONLY:-0}" != "1" ]; then
  main "$@"
fi
