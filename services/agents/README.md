# What To Do Next — agent service

The five agents, on the [AWS Strands Agents SDK](https://strandsagents.com).
They used to run in-process in Next.js under `agents/` (TypeScript); they now
run here as a stateless Python service that the Next.js server calls over HTTP.

## Run it

```bash
bun run agents:setup     # once — creates .venv and installs
bun run agents           # http://127.0.0.1:8787
bun run agents:test      # schema + structure evals (no model calls)
```

The service reads the repo-root `.env.local`, so it picks up the same AWS
configuration the app already had. `GET /health` reports which provider and
model pool it resolved.

## Layout

| Path | What it is |
|---|---|
| `app/main.py` | FastAPI routes, including the roadmap SSE stream |
| `app/runner.py` | The one execution path: structured output, cache, model cascade, timeouts |
| `app/providers.py` | Bedrock / Bedrock Mantle / custom OpenAI-compatible model construction |
| `app/hooks.py` | Strands lifecycle hooks — per-invocation model latency and call counts |
| `app/agents/` | The five agents: roadmap, task breakdown, intent verifier, interview, next action |
| `app/skills/` | Per-category roadmap guidance as markdown, loaded by category |
| `app/domain.py` | Agent output → `Goal` / `TaskItem` entities |
| `app/cache.py`, `app/breaker.py` | Result cache and model circuit breaker |
| `evals/` | Prompt regression tests |

## Endpoints

All are server-to-server and take `X-Agents-Token` when `AGENTS_SERVICE_TOKEN`
is set. Nothing here should be reachable from a browser.

| Method | Path | Returns |
|---|---|---|
| `GET` | `/health` | provider, primary model, pool size |
| `POST` | `/agents/roadmap` | a fully assembled `Goal` |
| `POST` | `/agents/roadmap/stream` | SSE: `thinking`, `token`, `phase`, `complete`, `error` |
| `POST` | `/agents/task-breakdown` | `TaskItem[]` (3 micro-steps) |
| `POST` | `/agents/intent/verify` | goal validity and audience scope |
| `POST` | `/agents/interview/starter` | two opening lines |
| `POST` | `/agents/interview/advance` | next draft, reply, and step |
| `POST` | `/agents/next-action` | one task pick, or `null` |

## Provider configuration

The same Claude models are reachable two ways. The agents, prompts, schemas and
budgets are identical either way — only the billing relationship and the model-id
format differ.

| Provider | Selected by | Model ids |
|---|---|---|
| **Anthropic API** | `ANTHROPIC_API_KEY` is set | `claude-opus-5`, `claude-sonnet-5`, `claude-haiku-4-5` |
| **Amazon Bedrock** | AWS credentials, no Anthropic key | `global.anthropic.claude-opus-5`, … |
| Bedrock Mantle | `AWS_BEDROCK_MANTLE=1` | `anthropic.claude-opus-5`, … |
| Custom gateway | `AWS_BEDROCK_ENDPOINT=…` | as configured |

`ANTHROPIC_API_KEY` wins when present: it is an explicit opt-in, and the AWS
credentials usually stay configured for everything else in the project.

### Request shape is per-model, not per-provider

Sampling parameters were removed on the Claude 4.7-and-later generation and
return a 400 if sent; depth is set with `output_config.effort` instead. Haiku 4.5
sits on the other side of that boundary and still takes `temperature`. Since the
fallback pool spans both, `providers.py` picks the shape per model —
`app/settings.py:accepts_sampling`. Effort is the cost lever: `high` for the
roadmap, `low` everywhere else.

### Bedrock-only prerequisites

These do not apply on the Anthropic API path. AWS retired the Bedrock
**Model access** console page. Serverless foundation
models are now enabled automatically the first time an account invokes them, so
there is nothing to accept in advance — the model agreement is created by the
first successful call. `GetFoundationModelAvailability` reporting
`NOT_AUTHORIZED` before that call is expected, not a problem to fix.

What remains is IAM. The calling identity needs `bedrock:InvokeModel` and
`bedrock:InvokeModelWithResponseStream` on the Claude inference profiles *and*
the underlying foundation-model ARNs — a profile routes across regions, so the
call is authorized against both. Ready to attach:
`infra/bedrock-claude-policy.json`.

One Anthropic-specific caveat: a first-time account may be asked for use-case
details. That arrives as an invoke error saying so; the form is on the model's
entry in the Bedrock **Model catalog**.

Check both at once:

```bash
./.venv/bin/python scripts/check_bedrock.py
```

It probes `Converse` and `ConverseStream` separately, because they report the
same missing permission differently and the service depends on the streaming
one. Until it passes, every agent falls back to its deterministic heuristic path
— which is why the app answers rather than erroring.
