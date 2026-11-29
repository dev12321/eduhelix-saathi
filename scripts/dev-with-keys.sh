#!/usr/bin/env bash
# Run Saathi locally with keys read from ~/.config/<provider>.key (never written
# anywhere, never printed). Usage: scripts/dev-with-keys.sh [dev|start] [port]
# Provider ids match lib/plugins/config.ts (KEY_ENV): <id>.key -> <ID>_API_KEY.
set -euo pipefail
cd "$(dirname "$0")/.."
PROVIDERS=(anthropic openai gemini elevenlabs sarvam)
read_key() { [ -f "$HOME/.config/$1.key" ] && tr -d '[:space:]' < "$HOME/.config/$1.key" || true; }
for id in "${PROVIDERS[@]}"; do
  v="$(printf '%s' "$id" | tr '[:lower:]' '[:upper:]')_API_KEY"
  export "$v=${!v:-$(read_key "$id")}"
  [ -n "${!v}" ] && echo "  $v: set" || echo "  $v: not set"
done
exec npx next "${1:-dev}" -p "${2:-3000}"
