# What To Do Next — agent service

Six agents on the [Anthropic API](https://platform.claude.com/docs). They used
to run in-process in Next.js under `agents/` (TypeScript); they now run here as
a stateless Python service that the Next.js server calls over HTTP.

## Run it

```bash
bun run agents:setup     # once — creates .venv and installs
bun run agents           # http://127.0.0.1:8787
bun run agents:test      # schema + structure evals (no model calls)
```

The service reads the web app's `apps/web/.env.local`, so `ANTHROPIC_API_KEY` is the
only thing it needs. `GET /health` reports the model pool it resolved.

## Layout

| Path | What it is |
|---|---|
| `app/main.py` | FastAPI routes, including the roadmap SSE stream |
| `app/runner.py` | The one execution path: structured output, prompt caching, result cache, model cascade, timeouts |
| `app/agents/` | The six agents: roadmap, task breakdown, intent verifier, interview, next action, research |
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

Claude on the Anthropic API, and nothing else. There used to be four provider
paths here — Anthropic, Bedrock Converse, Bedrock's OpenAI-compatible endpoint,
and a generic gateway — and every call site paid for that choice in branches.

They are gone for a concrete reason, not for tidiness: `research` needs
`web_search` and `web_fetch`, which are server-side tools that run on
Anthropic's infrastructure and **are not available on Amazon Bedrock at all**. A
provider switch that silently breaks the one agent that touches the live web is
not a switch worth keeping.

| Setting | Default |
|---|---|
| `ANTHROPIC_API_KEY` | required |
| `ANTHROPIC_MODEL_ID` | `claude-opus-5` |
| fallback pool | `claude-sonnet-5`, `claude-haiku-4-5` |

### Request shape is per-model

Sampling parameters were removed on the Claude 4.7-and-later generation and
return a 400 if sent; depth is set with `output_config.effort` instead. Haiku 4.5
sits on the other side of that boundary and still takes `temperature`. Since the
fallback pool spans both, `runner.py:_shape` picks the shape per model —
`app/settings.py:accepts_sampling`. Effort is the cost lever: `high` for the
roadmap, `low` everywhere else.

`thinking` is never sent. On this generation it is on by default and effort
tunes its depth; explicitly disabling it makes Opus 5 occasionally write a tool
call into its visible text instead of a `tool_use` block, which fails silently.

### Prompt caching

The system prompt carries a cache breakpoint. The roadmap agent's prompt
includes a whole category skill file, so the first request writes it to cache
and every later one reads it back — measured at 3,238 tokens written once, then
read on each subsequent call.

### Checking it works

```bash
curl -s localhost:8787/health
./.venv/bin/python scripts/check_research.py   # the one agent that leaves the model
```

Until the key is valid, every agent falls back to its deterministic heuristic
path — which is why the app answers rather than erroring.
