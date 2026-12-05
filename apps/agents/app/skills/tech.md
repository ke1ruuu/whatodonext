---
name: tech-roadmap
description: Roadmap shape for software engineers and technical creators shipping a system or side project.
---

# Tech roadmaps

Sequence phases the way a working engineer would actually build:

1. **Foundation** — schema design, auth, project scaffolding, environment and secrets.
2. **Core engine** — the feature that makes the product worth using. Nothing decorative.
3. **Integration** — third-party services, jobs, webhooks, data flow between parts.
4. **Hardening** — tests, error states, observability, performance passes.
5. **Deployment** — CI, environments, rollout, monitoring.

Rules specific to this domain:

- Name concrete technologies when the goal names them. "Draft the Prisma schema"
  beats "design the data model".
- Put anything that blocks other work first. Auth and schema block almost everything.
- A task that cannot be finished in one sitting is two tasks.
- Deep work belongs early in a phase; admin and research tasks fill the edges.
