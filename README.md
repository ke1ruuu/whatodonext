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

What To Do Next is designed for ambitious individuals tackling multi-day or multi-week initiatives:

* **Solo Founders & Indie Hackers**: Launching an MVP, validating an offer, or executing marketing outreach without getting trapped in endless backlog grooming.
* **Software Engineers & Technical Creators**: Architecting systems, learning new frameworks, or shipping side-projects in limited evening/weekend windows.
* **Writers & Content Creators**: Overcoming the blank-page syndrome when drafting books, essays, research papers, or newsletters.
* **Students & Lifelong Learners**: Mastering complex subjects or exam preparation broken down into manageable study sprints.
* **Athletes & Fitness Enthusiasts**: Preparing for marathons or fitness goals through progressive training blocks.
* **Anyone Suffering from Decision Paralysis**: People who know *what* they want to accomplish, but get stuck on *where to start* or run out of steam due to fluctuating daily energy.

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

### 2. Under the Hood: The Multi-Agent Architecture

The `/agents` layer is built as a resilient, multi-agent mesh backed by multi-tier caching and circuit breaking:

```
                                  [Incoming Request]
                                          │
                    ┌─────────────────────┴─────────────────────┐
                    ▼                                           ▼
          [Intent Verifier Agent]                   [Multi-Tier AI Cache]
          • Fast-path guardrails (<1ms)             • L1 In-Memory (<0.1ms)
          • Injection & spam detection              • L2 Upstash Redis (<15ms)
          • Heuristic categorization                • Normalized semantic fingerprints
                    │
                    ▼
       [Conversational Interview Agent]
       • Dynamic context reflection
       • Natural timeframe parsing
                    │
                    ▼
        [Roadmap Architect Agent]
        • Domain-calibrated generation
        • Milestone & dependency sequencing
                    │
                    ▼
          [Model Execution Engine]
          ├── 1. Primary: AWS Bedrock via @strands-agents/sdk (amazon.nova-micro-v1:0)
          ├── 2. Circuit Breaker: Auto-cooldown for rate limits (429/503)
          ├── 3. Fallback: OpenRouter multi-model cascade (Gemma, LLaMA, Nemotron)
          └── 4. Generative Heuristic Engine: Deterministic offline synthesis
                    │
          ┌─────────┴─────────┐
          ▼                   ▼
[Next Action Arbiter]   [Task Breakdown Agent]
• Constraint ranking     • 3-stage micro-steps
• Momentum tips          • 5-15 min low-friction
```

* **Intent Verifier Agent** (`agents/intent-verifier/`): Runs instantaneous regex guardrails (<1ms) against spam and prompt injection, falling back to structured LLM evaluation to validate goal viability.
* **Conversational Interview Agent** (`agents/interview/`): Synthesizes contextual questions that mirror the user's specific domain rather than canned templates.
* **Roadmap Architect Agent** (`agents/roadmap/`): Crafts structured milestone phases, tasks, time allocations, and energy classifications tailored to six core domains (`tech`, `business`, `health`, `writing`, `learning`, `life`).
* **Next Action Arbiter Agent** (`agents/next-action/`): Evaluates uncompleted tasks against current constraints and provides a single recommendation with a tactical momentum tip.
* **Task Breakdown Agent** (`agents/task-breakdown/`): Breaks down individual bottleneck tasks into progressive subtasks to eliminate startup friction.
* **Resilience & High Availability Pipeline** (`agents/config.ts`):
  * **Two-tier Caching**: Process memory (<0.1ms) and Upstash Redis (<15ms) with semantic fingerprint matching across synonymous prompts.
  * **Model Circuit Breaker** (`lib/modelCircuitBreaker.ts`): Monitors rate limits (429/503) and isolates degraded models into temporary cooldowns.
  * **Dual Engine with Cascade**: Primary execution on AWS Bedrock (`@strands-agents/sdk`), followed by an OpenRouter multi-model cascade, backed by an offline heuristic generator that guarantees 100% uptime.

---

## 🛠️ Tech Stack

* **Framework**: Next.js 16 (App Router, Server Actions, Route Handlers)
* **Frontend**: React 19, Tailwind CSS v4, Framer Motion, Lucide Icons
* **AI Core**: AWS Bedrock SDK (`@strands-agents/sdk`), Vercel AI SDK (`ai`), OpenRouter API
* **Cache & Storage**: Upstash Redis (Semantic & Result caching)
* **Database**: Neon Serverless PostgreSQL (`@neondatabase/serverless`)
* **Authentication**: Clerk (`@clerk/nextjs`)
* **Validation**: Zod v4

---

## 🚀 Getting Started

### Prerequisites

* [Node.js](https://nodejs.org/) (v20+ recommended) or [Bun](https://bun.sh/)
* Neon PostgreSQL database
* Clerk account for authentication
* (Optional for full AI features) AWS Bedrock credentials and/or OpenRouter API key
* (Optional for caching) Upstash Redis database

### 1. Clone & Install Dependencies

```bash
git clone https://github.com/your-username/whatodonext.git
cd whatodonext
bun install
# or npm install
```

### 2. Configure Environment Variables

Create a `.env.local` file from the provided `.env.example`:

```bash
cp .env.example .env.local
```

Fill in your configuration keys:

```env
# Clerk Authentication
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="pk_test_..."
CLERK_SECRET_KEY="sk_test_..."

# Neon Database
DATABASE_URL="postgresql://user:pass@ep-....neon.tech/neondb?sslmode=require"

# Primary AI: AWS Bedrock
AWS_ACCESS_KEY_ID="AKIA..."
AWS_SECRET_ACCESS_KEY="..."
AWS_REGION="us-east-1"
AWS_BEDROCK_MODEL_ID="amazon.nova-micro-v1:0"

# Fallback AI: OpenRouter
OPENROUTER_API_KEY="sk-or-v1-..."
OPENROUTER_MODEL="openrouter/free"

# Upstash Redis (AI Cache & Rate Limiting)
UPSTASH_REDIS_REST_URL="https://...upstash.io"
UPSTASH_REDIS_REST_TOKEN="..."
```

> **Note**: If AI API keys are not provided, the application automatically falls back to its internal **Generative Heuristic Engine**, allowing local development and testing without paid API accounts.

### 3. Run Development Server

```bash
bun run dev
# or npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser to get started.

---

## 📜 License

Distributed under the [MIT License](LICENSE). See [`LICENSE`](LICENSE) for the full license text.
