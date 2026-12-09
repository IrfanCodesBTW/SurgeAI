#!/bin/sh
# Fail if documentation reintroduces agent/bus claims the code does not implement.
set -eu
cd "$(dirname "$0")/.."
status=0
if grep -rn -E 'Five ADK agents|share typed events' --include='*.md' README.md AGENTS.md docs 2>/dev/null; then
  echo "check_claims: remove or qualify the unimplemented agent/bus claim above" >&2
  status=1
fi
if grep -rn -E 'agent-to-agent transport|per-agent consumption keys' --include='*.md' README.md docs 2>/dev/null; then
  echo "check_claims: remove or qualify the unimplemented bus claim above" >&2
  status=1
fi
if [ "$status" -eq 0 ]; then
  echo "check_claims: documentation matches the deterministic-engine design"
fi
exit "$status"
