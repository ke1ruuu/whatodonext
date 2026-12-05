# What To Do Next — monorepo

Bun workspaces + Turborepo. Run commands from the repository root (`bun run dev`,
`build`, `typecheck`, `lint`, `test`); target one workspace with
`bun run --filter @whatodonext/<name> <script>`.

- `apps/web` — Next.js app. Its own rules are in `apps/web/AGENTS.md` (below).
  Next.js docs live at `node_modules/next/dist/docs/` (hoisted installs, set in
  `bunfig.toml`; an isolated install breaks `next dev`).
- `apps/agents` — Python FastAPI agent service; not a JS workspace. Scripts:
  `bun run agents`, `agents:setup`, `agents:test`.
- `packages/db` — Postgres migrations; `bun run db:migrate`.
- `packages/connector` — local/SSH connector CLI; `bun run connector`.
- Environment: `apps/web/.env.local` (the agent service reads it too in dev).
- Deploy: root `vercel.json` defines two Vercel Services with roots
  `apps/web` and `apps/agents`; keep it at the root.

@apps/web/AGENTS.md
