# GitHub and local/SSH settings implementation plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Ship account-owned GitHub authorization and a paired local/SSH diagnostics connector in Settings.

**Architecture:** Next.js owns authorization, encrypted provider credentials, pairing, and short-lived check jobs in Neon. A repository-owned Node CLI polls outbound and only checks directories approved on its command line. The existing Python agents are unchanged; execution tools are a subsequent delivery.

**Tech Stack:** Next.js 16.3, Clerk, Neon PostgreSQL, Zod, Node crypto and node:test; no additional runtime dependency.

**Spec:** `docs/superpowers/specs/2026-10-01-connected-settings-design.md`

## Global constraints

- Every web action and route checks the current Clerk user and resource ownership.
- Credentials never enter browser storage, logs, model prompts, or client summaries.
- Pairing lasts five minutes and is single-use; device credentials are revocable.
- SSH uses existing aliases, BatchMode, and strict known-host checking.
- Settings distinguish saved, verified, offline, expired, and revoked states.
- Reuse the existing design and preserve keyboard capture behavior.
- User explicitly requested implementation; proceed inline without another approval round.
- Preserve the checkout's existing uncommitted work; keep this change uncommitted for review.

## Review focus

1. Cross-account IDs and unauthenticated calls must not reach credentials or jobs.
2. Concurrent pairing polls and replayed OAuth states must not issue duplicate grants.
3. Revoked devices and outdated checks must not overwrite newer profile state.
4. Paths containing spaces, shell syntax, or symlink escapes must not execute code or escape local grants.
5. Expired provider access and interrupted connectors must produce actionable states.

## Task 1: Connection contracts, security, and database

Files: `lib/connections/{types,security,config,store}.ts`,
`migrations/002_connections.sql`, `scripts/migrate-db.mjs`,
`tests/connections.test.mjs`, `tests/helpers/connection-loader.mjs`.

Interfaces: safe `ConnectionSnapshot`; Zod `MachineInput`; `seal/open` with
AES-256-GCM and account-bound associated data; hashed random credentials;
`connectionDb()` rejects unconfigured storage.

- [ ] Test encrypted round trips, wrong key/account, malformed payloads, invalid machine paths and aliases.
- [ ] Run tests, observe missing implementation, implement contracts and crypto, rerun.
- [ ] Add idempotent connection schema and explicitly run it from the migration entrypoint.

## Task 2: GitHub connection

Files: `lib/connections/github.ts`, `app/actions/connections.ts`,
`app/api/connections/github/callback/route.ts`.

Interfaces: `beginGitHub(userId)`, `completeGitHub(userId, code, state)`,
`checkGitHub(userId)`, `saveRepositories(userId, ids)`, `disconnectGitHub(userId)`.

- [ ] Test OAuth URL, state expiry/replay, API failure handling, and repository filtering.
- [ ] Implement OAuth with PKCE, fixed callback origin, encrypted storage, and safe errors.
- [ ] Default to public repository access; an explicit private-access choice requests GitHub's broader repo scope and explains it.
- [ ] Verify identity on connect/check. Expiring tokens require reconnect on expiry.

## Task 3: Pairing and check protocol

Files: `lib/connections/connector.ts`, `app/api/connectors/[operation]/route.ts`,
`app/api/connections/route.ts`, shared actions.

Interfaces: start -> device secret and code; authenticated approval -> account;
poll -> one device token; heartbeat -> one expiring check; result -> safe status.

- [ ] Test unauthenticated/cross-owner access, expired and replayed codes, atomic consumption, revocation and stale checks.
- [ ] Implement database rate limiting, credential hashing, ownership-scoped profile CRUD and checks.
- [ ] Verify database behavior with isolated fixtures, remove only those fixtures afterward.

## Task 4: Connector CLI

Files: `scripts/connector/{index,diagnostics}.mjs`, `tests/connector.test.mjs`, `package.json`.

Interfaces: `npm run connector -- --url ORIGIN --allow DIRECTORY [--ssh ALIAS:/DIRECTORY]`.
The CLI pairs interactively, holds its token in memory, and runs until stopped.
Existing SSH aliases and Python 3 on SSH hosts are required for remote checks.

- [ ] Test real local directories, symlink escape rejection, shell metacharacters, SSH argument construction, and request failure handling.
- [ ] Implement pairing, bounded outbound polling, strict grant enforcement, fixed remote Python diagnostics, timeouts and graceful shutdown.
- [ ] Exercise the CLI against a local protocol fixture without real credentials.

## Task 5: Settings interface and documentation

Files: settings client/page, `components/settings/{ConnectionsSection,MachinesSection}.tsx`,
`components/settings/useConnections.ts`, `app/globals.css`, `docs/CONNECTIONS.md`, README.

- [ ] Add deep-linkable Connections and Machines & SSH sections, retaining Keyboard.
- [ ] Implement GitHub scope choice, connect/check/repository selection/disconnect and actionable setup errors.
- [ ] Implement pairing approval, device presence/revoke, profile forms/default/delete/check.
- [ ] Add loading, error and success states, narrow layouts and keyboard-accessible forms.
- [ ] Document deployment configuration, actual CLI command, local permissions, SSH requirements, and setup-only limitation.
- [ ] Verify TypeScript, scoped lint, Node tests, build, and browser flows where available.

## Execution record

Implementation authorized by the user's explicit request. Appearance remains outside this
implementation's narrowed GitHub/local/SSH scope. Work remains in the shared checkout
because the settings and design changes it builds on are already uncommitted here.
