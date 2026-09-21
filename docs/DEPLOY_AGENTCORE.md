# Deploying the agent service to Bedrock AgentCore

The runtime calls the **first-party Anthropic API**, not Bedrock models. That is
the point of this combination: AgentCore supplies managed compute, sessions and
CloudWatch tracing, while the models are billed to your Anthropic credits and are
unaffected by Bedrock's per-account model-access gate.

Concretely, the runtime's execution role contains **no `bedrock:InvokeModel`**.

---

## What changes at the boundary

AgentCore exposes one endpoint — `POST /invocations` — carrying an opaque payload
blob. REST paths do not survive that, so each path becomes an `op` name:

| HTTP (local) | AgentCore payload |
|---|---|
| `POST /agents/roadmap` | `{"op": "roadmap", ...}` |
| `POST /agents/roadmap/stream` | `{"op": "roadmap.stream", ...}` → streamed |
| `POST /agents/intent/verify` | `{"op": "intent.verify", ...}` |
| `POST /agents/interview/starter` | `{"op": "interview.starter"}` |
| `POST /agents/interview/advance` | `{"op": "interview.advance", ...}` |
| `POST /agents/task-breakdown` | `{"op": "task-breakdown", ...}` |
| `POST /agents/next-action` | `{"op": "next-action", ...}` |

Both transports are thin wrappers over `app/operations.py`, so there is one
implementation and the SSE bytes are identical either way.

---

## Deploying

Two scripts do everything scriptable. What remains is an interactive wizard and
one `sudo`.

### 1. AWS setup — admin credentials

The app's own `whatodonext` keys are denied on IAM, Secrets Manager and
AgentCore, so this step needs an admin identity. Idempotent; safe to re-run.

```bash
ANTHROPIC_API_KEY=sk-ant-api03-... ./infra/bootstrap-agentcore.sh
```

It attaches the deployer policy, creates the `WTDNAgentCoreRuntime` execution
role, stores the Anthropic key in Secrets Manager, and prints the role ARN.

### 2. Install the CLI

```bash
sudo npm install -g @aws/agentcore     # needs Node 20+
```

### 3. Create the project — interactive

```bash
cd services/agents
agentcore create        # name it; at "What would you like to build?" choose Skip
cd <project-name>
agentcore add           # agent -> Bring my own code -> Direct Code Deploy
```

Wizard answers — every one is the default, so press Enter throughout:

| Prompt | Choose |
|---|---|
| Name | `WTDNAgents` (or your own) |
| Type | Bring my own code |
| Code location | default `app/<Name>/` |
| Entrypoint | default `main.py` |
| Build | Direct Code Deploy (zips to S3, no container) |
| Model provider | Amazon Bedrock |
| Advanced | defaults |

"Model provider: Amazon Bedrock" is the wizard's default and harmless to accept
— it only shapes the generated scaffolding. This agent calls the Anthropic API
at runtime regardless, which is why the execution role carries no
`bedrock:InvokeModel`.

### 4. Stage the code

```bash
../../../infra/stage-agentcore-code.sh app/<AgentName>
```

Copies `app/` and `main.py`, strips caches and local session files, and
generates the `pyproject.toml` the build requires — without it, `agentcore
deploy` fails with `Required project file not found`.

Two `main.py` files end up in the bundle and they are different things:
`main.py` at the root is the AgentCore entrypoint, `app/main.py` is the FastAPI
transport it mounts alongside.

### 5. Try it locally first

```bash
agentcore dev
```

Starts a local server and opens the agent inspector at http://localhost:8081, so
you can exercise the deployed shape before spending a deploy. Ctrl+C to stop.
(This step is skipped inside Workshop Studio, which has no browser — on your own
machine it works.)

### 6. Deploy

```bash
agentcore deploy
```

First deploy takes a few minutes; later ones reuse cached dependencies. The
region comes from `agentcore/aws-targets.json` — confirm it reads `us-east-1`.
CDK bootstrapping happens automatically on first use.

Use `networkMode: PUBLIC` so the container can reach `api.anthropic.com`. Under
`VPC` you need a NAT gateway or every model call fails with no route.

Wire the secret in as `ANTHROPIC_API_KEY` when prompted for environment
configuration — the execution role already grants read on exactly that secret.

## Point Next.js at it

```bash
agentcore status        # copy the runtime ARN
```

In `.env.local`:

```bash
AGENTS_RUNTIME_ARN="arn:aws:bedrock-agentcore:us-east-1:952846577864:runtime/..."
```

Setting that switches `lib/agentClient.ts` from HTTP to `InvokeAgentRuntime`.
Unset it and everything reverts to the local FastAPI service — server actions,
the SSE route and every component stay unchanged either way.

The Next.js server now needs `bedrock-agentcore:InvokeAgentRuntime`, and its AWS
credentials must be present wherever it runs.

---

## Verify

```bash
agentcore invoke '{"op":"health"}'
agentcore invoke '{"op":"intent.verify","prompt":"Ship a Next.js SaaS MVP"}'
```

The payload is a positional argument. `agentcore invoke` with no payload opens an
interactive session against the deployed agent.

Session ids must be **33+ characters** — shorter ones fail validation with
`Member must have length greater than or equal to 33`. A uuid4 satisfies it, and
`lib/agentClient.ts` generates conforming ids automatically.

## Observability

`aws-opentelemetry-distro` is in the dependencies, so spans and traces are
emitted with no code of your own.

```bash
agentcore logs        # also under /aws/bedrock-agentcore/ in CloudWatch
agentcore traces
```

Traces need CloudWatch Transaction Search enabled **once per account**:
CloudWatch console → Application Signals (APM) → Transaction search. After that,
the per-invocation metrics `app/hooks.py` records locally are collected for every
production call too.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `unknown command 'configure'` | The old CLI is shadowing the new one: `pip uninstall bedrock-agentcore-starter-toolkit` |
| Pydantic / OpenTelemetry ImportError noise | Same stale install; same fix |
| `Required project file not found: .../pyproject.toml` | Staging step was skipped — run `stage-agentcore-code.sh` |
| `npm error code EACCES` | Global install needs root: `sudo npm install -g @aws/agentcore` |
| Deploy fails on region | `agentcore/aws-targets.json` must say `us-east-1` |
| `runtimeSessionId` length error | Session id under 33 characters |
| Model calls fail with a network error | `networkMode` is `VPC` without a NAT gateway; use `PUBLIC` |
| Research finds nothing, every time | Run `./.venv/bin/python scripts/check_research.py` in `services/agents` — it does the whole round trip and names the broken link. |

## Research needs no AWS

The research agent uses Anthropic's server-side `web_search` / `web_fetch`
tools, so it runs wherever the service runs and needs nothing from AWS — no
browser sandbox, no IAM grant, no Chromium. It needs `ANTHROPIC_API_KEY`, which
this deployment already sets for every other agent.

Verify it before debugging anything else:

```bash
cd services/agents && ./.venv/bin/python scripts/check_research.py
```

It runs one real search and prints the links it verified.

## Costs

Two meters, and they are separate:

- **AgentCore runtime** — per session and per resource-hour, billed by AWS.
  Optional: unset `AGENTS_RUNTIME_ARN` and the service is reached over plain
  HTTP with no AWS involvement at all.
- **Models** — billed by Anthropic against your API credits, not AWS. Research
  costs more per call than the other agents: server-side search reads a lot of
  tokens.

Tear down with `agentcore remove all -y` followed by `agentcore deploy`; the
second command is what actually deletes the AWS resources.
