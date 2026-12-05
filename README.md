# What To Do Next (WTDN)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

> **One goal in, one next action out.**  
> An AI-powered decision engine that turns overwhelming ambitions into sequential milestones, filters tasks by your real-time time and energy, and hands back exactly one thing to do right now — with the arithmetic behind the pick.

---

## 🎯 What the Application Does

Most productivity tools fail for a simple reason: **they are lists**. As projects grow, to-do lists balloon into overwhelming backlogs that trigger decision fatigue, procrastination, and guilt. Users spend more mental energy deciding *what* to work on than actually working.

**What To Do Next** solves this by refusing to show you a passive list:
1. **Intakes Your Goal in Plain English**: State any project, habit, or ambitious milestone in a single sentence (or speak it via voice).
2. **Deconstructs into Milestones & Ordered Actions**: Generates a domain-specific execution roadmap with sequenced phases, realistic time estimates (15–90 min), energy costs (`low`, `medium`, `high`), and context tags (`deep_work`, `quick_win`, `creative`, `admin`, `research`).
3. **Calculates Your Single Next Action**: Matches remaining eligible actions against the constraints you have *right now* (available time, current energy level, context mode) and selects **exactly one action** to execute.
4. **Shows You the Arithmetic**: Explains why this specific action was chosen above all others with a clear, motivating rationale and starter tip.
5. **Provides a Dedicated Focus Workspace**: Launches a distraction-free countdown timer, ambient audio background, and session scratchpad to ensure effortless momentum.
6. **Breaks Down Intimidating Steps**: If a task still feels too heavy to start, a single click decomposes it into 3 micro-steps (5–15 min each) so you can build instant traction.

---

## 👥 Who It’s For

What To Do Next is built for three audiences tackling multi-day or multi-week technical initiatives:

* **Software Engineers & Technical Creators**: Architecting systems, learning new frameworks, or shipping side-projects in limited evening/weekend windows.
* **Solo Founders & Indie Hackers**: Launching an MVP, validating an offer, or executing marketing outreach without getting trapped in endless backlog grooming.
* **Computer Science & Tech Students**: Mastering complex technical subjects, working through problem sets, or preparing for exams in manageable study sprints.

Goals outside these three — fitness and athletic training, creative writing, and
general personal-life habits — are declined at intake with an explanation rather
than given a roadmap the product cannot plan well.

---

## ⚙️ How It Works

What To Do Next operates through a coordinated interaction loop powered by an agentic backend architecture.

### 1. The User Experience Loop

```
  [1. Say It Once]          [2. Watch It Come Apart]       [3. Get the Pick]        [4. Start the Clock]
 ────────────────────      ──────────────────────────     ───────────────────      ──────────────────────
 Conversational Intake  ➔  Streaming Roadmap Phases    ➔  Next Action Arbiter  ➔   Distraction-Free Focus
 (Goal, Why, Horizon)      (Milestones & Dependencies)    (Energy & Time Fit)      (Timer, Audio, Notes)
```

1. **Conversational Intake (Say It Once)**:
   A lightweight 3-4 turn dynamic interview checks prompt clarity, extracts the core motivation ("Why statement") to act as a North Star, determines the execution horizon (e.g., 14 days, 30 days), and categorizes the domain.
2. **Dynamic Roadmap Synthesis (Watch It Come Apart)**:
   The plan is synthesized into 2 to 6 milestone phases and streamed directly into the interface in real time via Server-Sent Events (SSE). Each milestone establishes dependency chains so blocked tasks are never recommended prematurely.
3. **Constraint-Weighted Decision Engine (The Pick)**:
   Filter by what you actually have right now:
   * **Time Available**: 15 min, 30 min, 45 min, 60+ min, or Any.
   * **Energy Level**: Low (tired/evening), Medium, or High (peak focus).
   * **Context**: Quick Win, Deep Work, Creative, Admin, or Research.  
   The engine computes the highest-leverage unlocked action and presents it with its rationale.
4. **Distraction-Free Execution Desk**:
   Enter Focus Mode with a descending countdown timer, ambient sounds (white noise, rain, ocean, cafe), and an inline scratchpad for thoughts that would otherwise become browser tabs.
5. **Just-In-Time Micro-Breakdown**:
   When resistance strikes, decompose any task into 3 bite-sized steps: **Warm-up** (5m) → **Core Execution** (15m) → **Wrap-up** (10m).

---

### 2. Under the Hood: The Agent Service

The agents run as a Python service (`apps/agents`) that calls the
**Anthropic API** directly. Next.js calls it over HTTP; the service is stateless
and never touches the database.

```
  Next.js (server actions + SSE route)
            │  HTTP, X-Agents-Token
            ▼
  ┌─────────────────────────────────────────────┐
  │  apps/agents  — FastAPI + Anthropic SDK      │
  │                                              │
  │  Guardrails      deterministic scope + spam  │
  │                  checks before any model call│
  │  Agents          roadmap · task breakdown ·  │
  │                  research · intent verifier  │
  │                  · interview · next action   │
  │  Skills          per-category roadmap rules  │
  │                  loaded as markdown          │
  │  Runner          structured output, prompt   │
  │                  caching, result cache, model│
  │                  cascade, cancelling timeouts│
  └─────────────────────────────────────────────┘
            │
            ▼
  Claude on the Anthropic API  (claude-opus-5)
```

Each agent is a Pydantic schema, a prompt, and a call to
`client.messages.parse(output_format=...)`. The schema is sent to the model as
the response format rather than merely validated against afterwards, so there is
no JSON scraping anywhere in the path. The system prompt carries a cache
breakpoint, so a category's skill file is written to cache once and read back on
every later request.

* **Intent Verifier** — instant regex guardrails against spam and prompt
  injection, then a model call for genuine judgment. Enforces audience scope: a
  valid goal that belongs to another domain is declined with an explanation,
  kept distinct from "that isn't a goal".
* **Interview** — one adaptive model call per turn. It extracts every field it
  can from the answer, redraws the roadmap outline, and asks only for what it
  still cannot infer.
* **Roadmap Architect** — milestone phases and tasks, with domain guidance
  loaded per category from `apps/agents/app/skills/`. Streams over SSE.
* **Task Breakdown** — three micro-steps for a task that feels too heavy to start.
* **Research** — the one agent that leaves the model's own knowledge. It runs
  Anthropic's **server-side web search and web fetch** and comes back with the
  docs, articles and videos for one action. A URL survives only if it came back
  from a search or was fetched successfully in that request, checked against the
  response itself — so a link it hands back is a link that resolved. The phase
  page saves them against the action in `task_resources`. Slow by nature — a
  minute or two — and the UI says so before it starts.
* **Next Action Arbiter** — available, but the shipped UI uses the deterministic
  engine in `apps/web/lib/workflowGraph.ts`, which explains its arithmetic.
* **Resilience** — two-tier result cache (process memory, then Upstash Redis),
  a model circuit breaker that survives cold starts, timeouts that actually
  cancel, and fast failure on credential errors rather than a pointless cascade.

Prompt regression tests live in `apps/agents/evals/`.

---

## 🗂️ Repository Layout

```
apps/
  web/          @whatodonext/web — Next.js 16 app (UI, server actions, API routes)
  agents/       FastAPI + Anthropic SDK agent service (Python, not a JS workspace)
packages/
  db/           @whatodonext/db — Postgres schema and migrations (`bun run db:migrate`)
  connector/    @whatodonext/connector — local/SSH connector CLI (`bun run connector`)
docs/           Design specs and setup guides
turbo.json      Task pipeline: build, dev, lint, typecheck, test
vercel.json     Two Vercel Services: frontend (apps/web) + agents (apps/agents)
```

New shared code goes in `packages/<name>` as `@whatodonext/<name>`; a new
deployable goes in `apps/<name>`.

---

## 🛠️ Tech Stack

* **Framework**: Next.js 16 (App Router, Server Actions, Route Handlers)
* **Frontend**: React 19, Tailwind CSS v4, Framer Motion, Lucide Icons
* **AI Core**: Python service on the Anthropic SDK (`anthropic`), FastAPI, Pydantic — Claude on the Anthropic API
* **Cache & Storage**: Upstash Redis (Semantic & Result caching)
* **Database**: Neon Serverless PostgreSQL (`@neondatabase/serverless`)
* **Authentication**: Clerk (`@clerk/nextjs`)
* **Validation**: Zod v4
* **Monorepo**: Bun workspaces + Turborepo

---

## 🚀 Getting Started

### Prerequisites

* [Node.js](https://nodejs.org/) (v20+ recommended) or [Bun](https://bun.sh/)
* Python 3.12+ (for the agent service in `apps/agents`)
* Neon PostgreSQL database
* Clerk account for authentication
* (Optional for live AI features) an Anthropic API key
* (Optional for caching) Upstash Redis database

### 1. Clone & Install Dependencies

The repository is a Bun-workspaces monorepo orchestrated by Turborepo. Install
once, from the repository root:

```bash
git clone https://github.com/your-username/whatodonext.git
cd whatodonext
bun install
bun run agents:setup   # Python venv for apps/agents
```

### 2. Configure Environment Variables

The web app owns the environment file, and the agent service reads the same one
in local development. Create it from the example:

```bash
cp apps/web/.env.example apps/web/.env.local
```

Fill in your configuration keys:

```env
# Clerk Authentication
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="pk_test_..."
CLERK_SECRET_KEY="sk_test_..."

# Neon Database
DATABASE_URL="postgresql://user:pass@ep-....neon.tech/neondb?sslmode=require"

# AI Engine: Claude
ANTHROPIC_API_KEY="sk-ant-..."
# Optional — defaults to claude-opus-5
ANTHROPIC_MODEL_ID="claude-opus-5"

# Upstash Redis (AI Cache & Rate Limiting)
UPSTASH_REDIS_REST_URL="https://...upstash.io"
UPSTASH_REDIS_REST_TOKEN="..."
```


### 3. Prepare the Database

Run the schema migration once after configuring `DATABASE_URL`, and again when
deploying a version with schema changes:

```bash
bun run db:migrate
# or npm run db:migrate
```

### Optional: GitHub and local/SSH connections

Settings now includes **Connections** and **Machines & SSH**. Follow
[the connections setup guide](docs/CONNECTIONS.md) to configure GitHub OAuth
and pair the repository-owned connector. This release verifies account and
project access; AI file edits and command execution are a separate stage.

### 4. Run Development Servers

```bash
bun run dev      # Next.js on http://localhost:3000
bun run agents   # agent service on http://127.0.0.1:8787 (second terminal)
```

### Everyday commands (from the root)

```bash
bun run build       # turbo: production build of every app
bun run typecheck   # turbo: tsc across workspaces
bun run lint        # turbo: eslint across workspaces
bun run test        # turbo: web + connector tests
bun run agents:test # Python evals for apps/agents
bun run --filter @whatodonext/web <script>   # run one workspace's script
```

Open [http://localhost:3000](http://localhost:3000) in your browser to get started.

---

## 📜 License

Distributed under the [MIT License](LICENSE). See [`LICENSE`](LICENSE) for the full license text.
