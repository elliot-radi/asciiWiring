#!/usr/bin/env bash
# Serve asciiWiring locally (ES modules require HTTP).
set -euo pipefail
cd "$(dirname "$0")"
PORT="${1:-8080}"
echo "asciiWiring → http://127.0.0.1:${PORT}/"
if command -v python3 >/dev/null 2>&1; then
  exec python3 -m http.server "$PORT" --bind 127.0.0.1
elif command -v php >/dev/null 2>&1; then
  exec php -S "127.0.0.1:${PORT}"
else
  echo "Need python3 or php to serve static files." >&2
  exit 1
fi
