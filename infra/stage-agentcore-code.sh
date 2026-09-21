#!/usr/bin/env bash
# Copy the agent service into an AgentCore project folder and generate the
# pyproject.toml that `agentcore deploy` builds from.
#
#   ./infra/stage-agentcore-code.sh <project>/app/<AgentName>

set -euo pipefail

TARGET="${1:?usage: stage-agentcore-code.sh <path to app/<AgentName>>}"
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/../services/agents" && pwd)"

mkdir -p "$TARGET"
echo "staging from $SRC"

# The service, minus everything that must not ship: the venv, caches, local
# session files, and the eval suite (dev-only, and it pulls extra deps).
cp -R "$SRC/app" "$TARGET/"
cp "$SRC/main.py" "$TARGET/"
find "$TARGET" -name '__pycache__' -type d -prune -exec rm -rf {} + 2>/dev/null || true
find "$TARGET" -name '*.pyc' -delete 2>/dev/null || true
rm -rf "$TARGET/app/.sessions" 2>/dev/null || true
echo "  copied app/ + main.py (the AgentCore entrypoint)"

# AgentCore builds from pyproject.toml; a requirements.txt alone fails the build.
if [ ! -f "$TARGET/pyproject.toml" ]; then
  ( cd "$TARGET" && uv init --bare --python 3.13 >/dev/null )
  echo "  uv init"
fi
# The workshop's baseline is: strands-agents bedrock-agentcore
# aws-opentelemetry-distro boto3. This service additionally needs the anthropic
# model provider and the FastAPI transport it mounts alongside the entrypoint.
# Research needs no browser: it uses Anthropic's server-side web_search.
( cd "$TARGET" && uv add \
    strands-agents bedrock-agentcore aws-opentelemetry-distro boto3 \
    'strands-agents[anthropic]' \
    fastapi 'uvicorn[standard]' pydantic httpx python-dotenv >/dev/null )
echo "  uv add — dependencies pinned"

echo
echo "staged. entrypoint is main.py — the wizard default, so press Enter"
ls -1 "$TARGET"
