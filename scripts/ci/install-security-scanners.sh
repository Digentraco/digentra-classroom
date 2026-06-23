#!/usr/bin/env bash
set -euo pipefail

python3 -m pip install --user "semgrep==1.167.0"
go install github.com/gitleaks/gitleaks/v8@v8.30.1
go install github.com/google/osv-scanner/v2/cmd/osv-scanner@v2.4.0

LOCAL_BIN="$HOME/.local/bin"
GO_BIN="$(go env GOPATH)/bin"
export PATH="$LOCAL_BIN:$GO_BIN:$PATH"

if [[ -n "${GITHUB_PATH:-}" ]]; then
  {
    echo "$LOCAL_BIN"
    echo "$GO_BIN"
  } >> "$GITHUB_PATH"
fi

semgrep --version
gitleaks version
osv-scanner --version
