#!/usr/bin/env bash
# Generic public-release secret, path, ToS, and test-hygiene scanner for wrkl.
# Contains NO private hostnames, emails, or tokens.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FAIL=0

check_absent() {
  local label="$1"
  local pattern="$2"
  local hits
  hits=$(grep -rnE --exclude-dir=.git --exclude-dir=node_modules --exclude="public-audit.sh" "$pattern" "$ROOT" || true)
  if [ -n "$hits" ]; then
    echo "FAIL [$label]:"
    echo "$hits" | head -n 10
    FAIL=1
  else
    echo "OK   [$label]"
  fi
}

check_absent "No hardcoded local home paths" "/home/[a-z0-9._-]+/|/Users/[a-z0-9._-]+/"
check_absent "No Tailscale magic-dns hostnames" "\.tail[0-9a-f]+\.ts\.net"
check_absent "No Tailscale CGNAT private IPs" "\b100\.(6[4-9]|[7-9][0-9]|1[0-1][0-9]|12[0-7])\.[0-9]{1,3}\.[0-9]{1,3}\b"
check_absent "No real Azure OpenAI/Foundry resource URLs" "https://[a-z0-9][a-z0-9-]+\.(openai|services\.ai)\.azure\.com"
check_absent "No hardcoded personal emails" "[a-zA-Z0-9._%+-]+@(gmail|outlook|hotmail|yahoo)\.com"
check_absent "No private keys or cloud secret tokens" "BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|sk-proj-[A-Za-z0-9_-]{20,}"
check_absent "No consumer multi-account pooling terms" "CODEX_HOME|multi-subscription|5h-quota-cap"

# Verify zero .skip / .only / @ts-ignore in tests
if [ -d "$ROOT/test" ]; then
  if grep -rnE "\b(it|test|describe)\.(skip|only)\s*\(|@ts-ignore|@ts-nocheck" "$ROOT/test" >/dev/null 2>&1; then
    echo "FAIL [Test skips or TS suppressions found in test/]"
    FAIL=1
  else
    echo "OK   [Zero .skip/.only/@ts-ignore in test/]"
  fi
fi

if [ "$FAIL" -ne 0 ]; then
  echo "PUBLIC_AUDIT_FAILED" >&2
  exit 1
fi
echo "PUBLIC_AUDIT_PASSED"
