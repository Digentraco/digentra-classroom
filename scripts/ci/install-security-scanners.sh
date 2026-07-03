#!/usr/bin/env bash
set -euo pipefail

LOCAL_BIN="$HOME/.local/bin"
GO_BIN="$(go env GOPATH)/bin"
export PATH="$LOCAL_BIN:$GO_BIN:$PATH"
mkdir -p "$LOCAL_BIN"

SEMGREP_VERSION="1.167.0"
GITLEAKS_VERSION="8.30.1"
OSV_SCANNER_VERSION="2.4.0"

command_version_matches() {
  local command_name="$1"
  local expected_version="$2"
  shift 2

  if ! command -v "$command_name" >/dev/null 2>&1; then
    return 1
  fi

  "$command_name" "$@" 2>/dev/null | head -n 1 | grep -Fq "$expected_version"
}

install_semgrep() {
  if command_version_matches semgrep "$SEMGREP_VERSION" --version; then
    echo "semgrep $SEMGREP_VERSION already installed"
    return
  fi

  local semgrep_venv="$HOME/.local/share/digentra-security-scanners/semgrep-$SEMGREP_VERSION"
  python3 -m venv "$semgrep_venv"
  "$semgrep_venv/bin/python" -m pip install --upgrade pip
  "$semgrep_venv/bin/python" -m pip install "semgrep==$SEMGREP_VERSION"
  ln -sf "$semgrep_venv/bin/semgrep" "$LOCAL_BIN/semgrep"
}

install_gitleaks() {
  if command_version_matches gitleaks "$GITLEAKS_VERSION" version; then
    echo "gitleaks $GITLEAKS_VERSION already installed"
    return
  fi

  go install "github.com/zricethezav/gitleaks/v8@v$GITLEAKS_VERSION"
}

install_osv_scanner() {
  if command_version_matches osv-scanner "$OSV_SCANNER_VERSION" --version; then
    echo "osv-scanner $OSV_SCANNER_VERSION already installed"
    return
  fi

  go install "github.com/google/osv-scanner/v2/cmd/osv-scanner@v$OSV_SCANNER_VERSION"
}

install_semgrep
install_gitleaks
install_osv_scanner

if [[ -n "${GITHUB_PATH:-}" ]]; then
  {
    echo "$LOCAL_BIN"
    echo "$GO_BIN"
  } >> "$GITHUB_PATH"
fi

semgrep --version
gitleaks version
osv-scanner --version
