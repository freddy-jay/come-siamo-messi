#!/bin/bash
# Prepares a Claude Code cloud session so that `npm run check` works from the first prompt:
# Node 24 (engines.node) on the PATH and the dev toolchain installed. Local sessions are left
# alone: there the developer's own machine decides. Synchronous on purpose, so the agent never
# runs a check before the install is done.
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-.}"

# The cloud image ships several Node versions; the repository needs 24.
if ! node -v 2>/dev/null | grep -q '^v24\.'; then
  if [ -x /opt/node24/bin/node ]; then
    export PATH="/opt/node24/bin:$PATH"
    if [ -n "${CLAUDE_ENV_FILE:-}" ]; then
      echo 'export PATH="/opt/node24/bin:$PATH"' >> "$CLAUDE_ENV_FILE"
    fi
  else
    echo "session-start: Node 24 not found, using $(node -v)" >&2
  fi
fi

# Install only when this script or the lockfile changed since the last good install. The hash
# file lives inside node_modules (ignored by git) and disappears with it.
hashes=node_modules/.session-start.sha256
if ! sha256sum --check --status "$hashes" 2>/dev/null; then
  rm -f "$hashes"
  npm install --no-audit --no-fund
  sha256sum .claude/hooks/session-start.sh package.json package-lock.json > "$hashes"
fi
