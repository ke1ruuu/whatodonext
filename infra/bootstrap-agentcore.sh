#!/usr/bin/env bash
# One-time AWS setup for deploying the agent service to Bedrock AgentCore.
#
# Run with ADMIN credentials — the app's own `whatodonext` keys are denied on
# every action here. Safe to re-run; each step is idempotent.
#
#   ANTHROPIC_API_KEY=sk-ant-... ./infra/bootstrap-agentcore.sh

set -euo pipefail

ACCOUNT="952846577864"
REGION="${AWS_REGION:-us-east-1}"
APP_USER="whatodonext"
ROLE="WTDNAgentCoreRuntime"
SECRET="wtdn/anthropic-api-key"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "account $ACCOUNT · region $REGION"
if ! who=$(aws sts get-caller-identity --query Arn --output text 2>/dev/null); then
  cat >&2 <<'ERR'
ERROR: no working AWS credentials in this shell.

The app's keys live in .env.local and are not exported here — and they could not
run this script anyway. Authenticate as an admin first, e.g.

  export AWS_ACCESS_KEY_ID=... AWS_SECRET_ACCESS_KEY=...
  # or
  aws sso login --profile admin && export AWS_PROFILE=admin
ERR
  exit 1
fi
echo "running as $who"
case "$who" in
  *"user/$APP_USER")
    echo "ERROR: these are the app's keys ($APP_USER), which are denied on IAM," >&2
    echo "       Secrets Manager and AgentCore. Use admin credentials." >&2
    exit 1 ;;
esac

# 1. Let the deployer drive AgentCore.
echo
echo "[1/4] deployer policy -> $APP_USER"
aws iam put-user-policy --user-name "$APP_USER" \
  --policy-name AgentCoreDeploy \
  --policy-document "file://$HERE/agentcore-deploy-policy.json"
echo "      attached"

# 2. Execution role the runtime assumes.
echo
echo "[2/4] execution role $ROLE"
if aws iam get-role --role-name "$ROLE" >/dev/null 2>&1; then
  echo "      exists — refreshing inline policy"
else
  aws iam create-role --role-name "$ROLE" \
    --assume-role-policy-document "file://$HERE/agentcore-runtime-trust.json" >/dev/null
  echo "      created"
fi
aws iam put-role-policy --role-name "$ROLE" \
  --policy-name WTDNAgentCoreRuntimeInline \
  --policy-document "file://$HERE/agentcore-runtime-role.json"
echo "      policy applied (note: no bedrock:InvokeModel — the agent calls Anthropic)"

# 3. The Anthropic key, in Secrets Manager rather than a plaintext env var.
echo
echo "[3/4] secret $SECRET"
if [ -z "${ANTHROPIC_API_KEY:-}" ]; then
  echo "      SKIPPED — set ANTHROPIC_API_KEY in the environment and re-run" >&2
else
  payload="{\"ANTHROPIC_API_KEY\":\"$ANTHROPIC_API_KEY\"}"
  if aws secretsmanager describe-secret --secret-id "$SECRET" --region "$REGION" >/dev/null 2>&1; then
    aws secretsmanager put-secret-value --secret-id "$SECRET" \
      --secret-string "$payload" --region "$REGION" >/dev/null
    echo "      updated"
  else
    aws secretsmanager create-secret --name "$SECRET" \
      --secret-string "$payload" --region "$REGION" >/dev/null
    echo "      created"
  fi
fi

# 4. Confirm the deployer can now see AgentCore.
echo
echo "[4/4] verifying"
role_arn="arn:aws:iam::$ACCOUNT:role/$ROLE"
echo "      execution role: $role_arn"
if aws bedrock-agentcore-control list-agent-runtimes --region "$REGION" --max-results 5 >/dev/null 2>&1; then
  echo "      AgentCore control plane: reachable"
else
  echo "      AgentCore control plane: NOT reachable yet (IAM can take a few seconds to propagate)"
fi

cat <<NEXT

Done. Next, from services/agents with the app's own credentials:

  sudo npm install -g @aws/agentcore     # needs Node 20+; you have $(node --version 2>/dev/null || echo '?')
  agentcore create                       # name it, then choose "Skip"
  cd <project-name>
  agentcore add                          # agent -> Bring my own code -> Direct Code Deploy
  ../../../infra/stage-agentcore-code.sh app/<AgentName>
  agentcore deploy

Execution role to supply when asked:
  $role_arn
NEXT
