#!/usr/bin/env bash
# Run Saathi locally with keys read from ~/.config/*.key (never written anywhere,
# never printed). Usage: scripts/dev-with-keys.sh [dev|start] [port]
set -euo pipefail
cd "$(dirname "$0")/.."
read_key() { [ -f "$HOME/.config/$1.key" ] && tr -d '[:space:]' < "$HOME/.config/$1.key" || true; }
export ANTHROPIC_API_KEY="${ANTHROPIC_API_KEY:-$(read_key anthropic)}"
export ELEVENLABS_API_KEY="${ELEVENLABS_API_KEY:-$(read_key elevenlabs)}"
export SARVAM_API_KEY="${SARVAM_API_KEY:-$(read_key sarvam)}"
export OPENAI_API_KEY="${OPENAI_API_KEY:-$(read_key openai)}"
export GEMINI_API_KEY="${GEMINI_API_KEY:-$(read_key gemini)}"
for v in ANTHROPIC_API_KEY ELEVENLABS_API_KEY SARVAM_API_KEY OPENAI_API_KEY GEMINI_API_KEY; do
  [ -n "${!v}" ] && echo "  $v: set" || echo "  $v: not set"
done
exec npx next "${1:-dev}" -p "${2:-3000}"
