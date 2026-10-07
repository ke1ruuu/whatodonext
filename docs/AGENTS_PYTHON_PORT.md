# Agents: TypeScript → Python (historical)

> **Superseded in part.** This records the move from the in-process TypeScript
> agents to the Python service. The service has since dropped the Strands SDK
> and every AWS provider path and calls the Anthropic API directly — see
> `services/agents/README.md` for the current architecture. The file-by-file
> map below is still the record of where each TypeScript symbol went.

The `agents/` directory is gone. The agents now run as a stateless Python
service in `services/agents`, and Next.js calls it over HTTP.

This document is the map: where every symbol went and what changed on purpose.

---

## 1. File-by-file

| Was (TypeScript) | Is now (Python) | Note |
|---|---|---|
| `agents/config.ts` → `executeStructuredTask` | `app/runner.py` → `run_structured` | Schema now reaches the model |
| `agents/config.ts` → `executeTextTask` | `app/runner.py` → `run_text` | |
| `agents/config.ts` → `invokeAwsStrandsAgent` | `app/providers.py` → `build_model` | Provider selection only; the SDK runs the call |
| `agents/config.ts` → `extractJsonFromResponse` | *deleted* | Structured output makes it unnecessary |
| `agents/config.ts` → `withTimeout` | `asyncio.wait_for` in `runner.py` | Now actually cancels |
| `agents/config.ts` → model catalogs | `app/settings.py` | Plus `provider_mode()` |
| `agents/types.ts` | `app/models.py` | Pydantic |
| `agents/index.ts` → `buildGoalWithAIAgent` | `app/domain.py` → `build_goal` + `POST /agents/roadmap` | Dependency semantics changed, see §3 |
| `agents/index.ts` → `buildSubtasksWithAIAgent` | `app/domain.py` → `build_subtasks` | |
| `agents/roadmap/*` | `app/agents/roadmap.py` + `app/skills/*.md` | Domain rules split per category |
| `agents/task-breakdown/*` | `app/agents/task_breakdown.py` | |
| `agents/intent-verifier/*` | `app/agents/intent_verifier.py` | |
| `agents/interview/*` | `app/agents/interview.py` | Session manager added |
| `agents/next-action/*` | `app/agents/next_action.py` | Still unwired, see §5 |
| `lib/aiCache.ts` | `app/cache.py` | Context and session layers dropped (both were dead) |
| `lib/modelCircuitBreaker.ts` | `app/breaker.py` | Distributed half now actually reads |
| `lib/categories.ts` | `app/categories.py` | Duplicated, not moved — TS still needs it |

Frontend, unchanged in signature so no component was edited:

| File | Change |
|---|---|
| `lib/agentClient.ts` | **new** — typed client, server-only |
| `app/actions/ai.ts` | Calls the service; still persists to Neon |
| `app/actions/interview.ts` | Calls the service; gained an optional `sessionId` |
| `app/api/ai/roadmap-stream/route.ts` | Proxies the service's SSE, holds `complete` until the goal is saved |
| `lib/db.ts`, `app/actions/goals.ts` | `tasks.prerequisites` column added and round-tripped |

---

## 2. The API that made this worth doing

Every agent is now a schema, a prompt, and one call:

```python
result = await agent.invoke_async(prompt, structured_output_model=RoadmapOutput)
roadmap = result.structured_output          # validated RoadmapOutput
```

The TypeScript version told the model *"return ONLY a valid JSON object matching
the requested schema"* — and never sent the schema. It then scraped the reply
for braces, hunted for a text block, `JSON.parse`d, and validated with Zod.

Four bugs came from that one gap, and all four are now structurally impossible:

1. `AIRoadmapOutputSchema` required `detailLevel`. No prompt ever mentioned it
   and no code ever read it. Every roadmap was one model whim from a validation
   failure. The field is deleted.
2. The content-block search was `b.type === 'text' || 'text' in b`. Strands text
   blocks are typed `textBlock`, so only the second clause ever matched — and
   reasoning blocks also carry `text`. On a reasoning model you would parse the
   chain of thought as the answer.
3. `temperature` was accepted at all five call sites and forwarded nowhere.
   Everything ran at the provider default. It is now passed in `params`.
4. A Zod failure was caught in the same branch as a 429, so a schema bug quietly
   cascaded through all nine models. `SchemaRejected` is now a distinct error
   that surfaces as a 500 rather than an outage.

---

## 3. Behaviour that changed on purpose

**Task dependencies are between phases, not between tasks.** The old builder
threaded one `prevTaskId` across every milestone, producing a single linear
chain in which exactly one task was ever unblocked. That defeats
`lib/nextActionEngine.ts`, which filters on prerequisites *before* scoring by
time, energy and context — with one candidate there is nothing to score, and
"I have 15 minutes and low energy" can only reject it. Now every task in phase
N requires all of phase N-1; within a phase tasks are siblings and `order` is a
scoring preference, not a block. The engine sees two to five real candidates.

This was invisible because `tasks` had no `prerequisites` column, so the chain
disappeared on the first read. The column now exists and is round-tripped.

**Timeout budgets are realistic.** 5.5s primary / 4.5s fallback could not finish
a six-milestone roadmap on any model in the pool, so the ordinary case was nine
timeouts and a ~40s failure. Now 45s for a roadmap, 20s for a breakdown, 12s for
intent, sized per agent in `runner.py`.

**The semantic cache includes the horizon.** It fingerprinted only the prompt's
content words, and `targetDays` arrives from a chip rather than the text — so
the same goal at 7 days could be served a cached 90-day roadmap.

**Credential errors fail fast.** Discovered by running it: a 403 is identical for
every model in the pool, so cascading turns one instant failure into a 14-second
one. `AgentNotPermitted` stops at the first.

**Roadmap streaming is real.** The old route awaited the whole roadmap, then
faked progress with a 60ms sleep per milestone. The service streams the model
and emits phases when the structured result validates. It also emits `token`
events, which the route forwards and the current UI ignores — the UI can opt in
whenever you want live text.

**Dead code was not ported.** The context cache layer, the session cache layer,
`syncModelCooldown`'s unused read path, and `buildDynamicWhyPrompt` were all
written and never called.

---

## 4. What the workshop contributed, and what it didn't

From *Strands Agents Hands-On: Build Your First Agent*:

* **Module 2 (Hooks)** → `app/hooks.py`. `BeforeModelCallEvent` /
  `AfterModelCallEvent` give per-invocation latency and call counts. The
  workshop's rate limiter caps *tool* calls; these agents have no tools, so the
  same mechanism is pointed at model calls instead.
* **Module 3 (Skills)** → `app/skills/*.md`. The roadmap prompt used to describe
  all three audiences on every call. Now the matching one is loaded by category.
  Deviation: `AgentSkills` relies on the model activating a skill through a tool
  call, and structured output already occupies the tool channel — so selection is
  deterministic, since the category is known before the call. Swap in the plugin
  if a roadmap agent ever gains real tools.
* **Module 3 (Steering)** → the deterministic/LLM split in
  `app/agents/intent_verifier.py`. `SteeringHandler` hooks tool calls, which
  these agents do not make, so the split is expressed directly rather than
  shoehorned into a handler.
* **Module 4 (Sessions)** → `FileSessionManager` +
  `SlidingWindowConversationManager` on the interview's conversational turn, the
  one genuinely multi-turn exchange in the product. Swap to `S3SessionManager`
  for multi-instance deployment — one line.
* **Module 7 (Evals)** → `evals/`. `OutputEvaluator` with rubrics for roadmap
  quality and scope gatekeeping. `TrajectoryEvaluator` is not used: no tools, no
  trajectory. `evals/test_schemas.py` covers the gap with structural assertions
  that need no model and catch exactly the `detailLevel` class of bug.

Skipped: **Module 6 (agents-as-tools)**. Delegation spends a model call deciding
which specialist to invoke. These five are dispatched from known UI entry points
where the caller already knows what it wants. Adopting it would buy latency and
non-determinism to make an old README diagram true; the README was corrected
instead.

Not covered by the workshop but needed here: structured output (all five
agents), non-default model providers, caching, and streaming.

---

## 5. Open items

Four of the six items that stood here were about running Claude on AWS. That
whole direction was reversed — see the banner at the top — so they are recorded
as resolved rather than left as instructions to a reader, since they named files
(`infra/bedrock-claude-policy.json`, `scripts/check_bedrock.py`,
`app/providers.py`) that no longer exist.

**Resolved by the move to the Anthropic API**

- *IAM blocks live model output.* Gone with Bedrock. The service authenticates
  with `ANTHROPIC_API_KEY` and nothing else.
- *Per-model request shape.* Still true, and still the reason a mixed fallback
  pool works: `temperature` is rejected with a 400 on Opus 5 / Sonnet 5 and
  `output_config.effort` replaces it, while Haiku 4.5 sits on the other side of
  that boundary. The logic moved from `providers.py` to `settings.py`
  (`accepts_sampling` / `accepts_effort` / `accepts_thinking`).
- *Deploying via AgentCore.* Dropped. `services/agents` is an ordinary FastAPI
  app; deploy it anywhere that runs a container.
- *Unused JS dependencies.* `@aws-sdk/client-bedrock-agentcore` and
  `@aws-sdk/client-s3` are removed. `@llm-guardrails/core` and
  `@modelcontextprotocol/sdk` are still declared and still unused.

**Still open**

1. **The Next Action Arbiter is still unwired.** The UI uses the deterministic
   engine. Keep the endpoint as an LLM second opinion or delete the agent — a
   product call, not a technical one.
2. **`categories.ts` is duplicated in Python.** Both sides need the taxonomy;
   the colour strings especially must not drift. If it does drift, the symptom
   is goals whose gradient does not match their category.
