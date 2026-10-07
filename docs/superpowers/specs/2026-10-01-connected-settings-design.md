# Connected settings and coding tools

Status: approved for GitHub and local/SSH setup on 2026-10-01; implementation in progress.
Appearance and the subsequent AI execution runtime are outside this implementation's scope.

## Intent

The user wants What To Do Next to help carry out work using external apps,
including coding through a terminal or SSH connection. Settings must be the
place to set up those connections before an assistant can use them.

The proposed default is a connector running on the user's computer, with
support for existing SSH hosts. This is an assumption pending the user's
preference. The first delivery is connection setup and management; a coding
execution loop is a separate delivery with its own acceptance criteria.

## What exists today

- `app/space/settings/SettingsClient.tsx` has a section rail and a working
  keyboard editor backed by `lib/keymap.ts` and `lib/useKeymap.ts`.
- The workspace has appearance and sound controls. Appearance follows the
  operating system on mount; Settings does not currently own those controls.
- Clerk protects `/space`. New actions and API routes must also authenticate
  and check ownership themselves. The goals module's `guest` fallback must not
  be reused for connections.
- Neon holds account data through `lib/db.ts`. Schema changes run through
  `scripts/migrate-db.mjs`; adding a standalone SQL file alone does not make
  that script execute it.
- `lib/agentClient.ts` calls the stateless Python Anthropic service over HTTP.
  The service plans and researches; it has no user-machine execution service.
- The MCP TypeScript SDK is already a dependency. There is no connection
  manager, token store, OAuth callback flow, or tool broker using it yet.
- `DESIGN.md` requires the existing monochrome design, semantic status text,
  Lucide icons, accessible focus states, and both light and dark appearances.

## Connection options

| Approach | Value | Tradeoff |
| --- | --- | --- |
| Paired connector plus hosted app connections — recommended | Existing local projects and SSH hosts; private SSH keys stay with the user | Requires a small companion process to be running |
| Cloud coding environment | Execution can continue without the user's computer | Adds sandbox provisioning, repository sync, and running costs |
| Settings setup only | Delivers profiles and preferences before a runtime | Cannot claim the AI can edit files or run commands yet |

Hosted app connections and machine connections share management UI, but use
different adapters. A website cannot obtain the user's terminal just by saving
an SSH hostname. Opening a project in VS Code also does not grant this app's AI
access to that project.

## Useful external tools

| Tool | Intended use | Proposed order |
| --- | --- | --- |
| GitHub | Repository, issue, and pull-request context | First hosted connection |
| Local connector / SSH | Read selected project files; later propose patches and run approved commands | First machine connection |
| Notion | Bring project specifications and notes into task context | Next hosted adapter |
| Linear | Bring issues and project requirements into task context | Next hosted adapter |
| Playwright MCP | Let a coding assistant inspect and exercise the app it changes | With execution support |

MCP supplies a common tool protocol, not automatic permissions or automatic
integration with the existing Python agent. Each adapter still needs tested
authentication, capability filtering, and a consumer in the task flow.

## First delivery: Settings and connection setup

Retain the existing rail and row-based presentation. Add deep-linkable sections
so setup can return to the correct section after authentication.

### Connections

Start with a working GitHub adapter. Show account identity, selected
repositories, granted access, last check, and actions to reconnect, test, or
disconnect. Setup is provider selection, authentication, resource selection,
then a verified summary. GitHub's host OAuth integration requires registering
an app and configuring its credentials and callback URL on the deployment.

Before the deployment is configured, show a specific setup-required state;
do not render a Connect button that pretends to succeed. After the operator
configures the integration, each user authorizes their own account. Existing
Clerk social login is not assumed to grant repository access.

Notion and Linear belong in a short list of planned adapters until their
authentication and verification flows are implemented. They must not have
dummy connected states or active buttons for unimplemented actions.

Every connection starts disabled for AI task use until a consumer is available
and the user explicitly enables it for a goal. Setup success alone is not a
claim that the current planning or research agent uses external account data.

### Machines & SSH

Allow a name and project-directory profile. A local profile points to an
approved folder; an SSH profile points to an existing SSH host alias and remote
project directory. Multiple profiles can coexist, with one default profile.
Never ask for a private SSH key or SSH password in the web form.

Deliver a repository-owned connector with documented, executable setup steps.
Do not display an installation command for an unpublished package. Pairing is
started from the connector: it receives a short-lived device code, the user
approves that code in authenticated Settings, and the connector exchanges its
separate polling secret for a revocable device credential. Codes expire after
five minutes, can be consumed once, and attempts are rate-limited.

The connector uses outbound authenticated HTTPS requests to report presence
and receive connection-check jobs. A deployed web server must never treat its
own `localhost` as the user's computer. No public listening port is required
on the user's computer.

Connection checks verify a selected directory and access to a selected host.
SSH uses the user's local SSH configuration and strict known-host checking.
An unknown or changed host key requires resolution in the user's terminal;
the app does not silently accept it. Only the exact user-configured host and
directory can be checked. Values never become interpolated shell commands.

The first connector exposes connection diagnostics only. File reading,
patching, command execution, and browser tools require the next delivery.
The UI explicitly says "Connected for setup — task execution is not available
yet" rather than implying that pairing has enabled coding assistance.

### Appearance

Offer System, Light, and Dark plus interface sounds. Use one shared preference
store across Settings and the dock. These are device preferences; connection
records belong to the signed-in account. Apply the saved appearance before
paint and follow OS changes only in System mode. Preserve the existing theme
transition and sound engine.

### Keyboard

Keep the existing binding editor and conflict feedback. Section navigation must
not intercept captured shortcuts. Preserve Cmd/Ctrl-K search, arrow navigation,
Enter, Escape, new-goal, and sidebar bindings together.

## Persistence and boundaries

Use authenticated server actions for profile changes, and route handlers for
OAuth callbacks, connection status reads, and the connector protocol. Return
explicit success/error objects with safe user-facing messages. Follow the
installed Next.js route-handler and data-security guidance.

Keep provider adapters and persistence under a server-only
`lib/connections/` boundary. Client components receive summaries, not raw rows
or credentials. UI sections should be separate components rather than growing
the keyboard editor into a single large module.

Persist account-owned connections, machine profiles, pairing attempts, device
credentials, and check jobs in Neon. OAuth credentials are encrypted at rest
using a versioned deployment key; device secrets are stored as hashes. Refuse
secret writes if the encryption configuration is missing. No tokens in browser
storage, logs, visible URLs, or model messages.

All queries scope by the authenticated owner. Connector credentials are scoped
to one device and cannot act as a web-user session. OAuth state is short-lived,
single-use, and tied to the initiating user; use PKCE when supported by the
provider. Validate redirect destinations and use configured provider endpoints.
Arbitrary custom MCP URLs are outside the first delivery.

Pairing status and connectivity are separate facts. A paired device can be
offline; a saved profile can be unverified. Connection checks record their time
and result. Disconnect revokes local credentials, stops further job delivery,
and removes stored provider tokens; disclose when provider-side revocation
needs an additional step.

## Second delivery: the AI actually uses the connections

Add a task-scoped tool loop to the Python service, backed by a server-side tool
broker. The browser submits task and connection IDs. The server derives the
user, re-reads goal ownership, and validates that the chosen resources belong
to that user before starting a run.

Start with bounded repository reads, patch proposals, and explicitly approved
commands. Present the target machine, working directory, command or diff, and
expected action before approval. Enforce policy at dispatch and execution, not
only in the prompt. Treat remote tool descriptions and returned content as
untrusted data.

Folder restrictions apply to file tools, including canonical paths and symlink
escapes. A general shell command can access more than its working directory;
do not describe it as sandboxed without OS-level isolation. Keep shell access
off by default. Bind approvals to exact jobs and do not replay writes after
an ambiguous disconnect.

This delivery must specify run cancellation, job leasing, output limits,
timeouts, audit retention, revocation during runs, and provider write controls
before implementation. Add Assistant access settings only when the runtime
enforces them. This is a follow-on design boundary, not approval of an
unspecified execution subsystem.

## Verification for the first delivery

- Account A cannot inspect, edit, test, or disconnect account B's resources;
  unauthenticated connection endpoints reject requests.
- GitHub authorization succeeds, fails, and is cancelled without false success;
  expired credentials produce actionable reconnect state.
- Invalid, expired, replayed, and cross-account pairing attempts fail.
- Pair a real connector; verify local and known SSH directories; distinguish
  invalid paths, host-key failures, and offline machines.
- Disconnect prevents the revoked connector from retrieving further checks.
- Refresh retains profiles; failed saves retain form input and show an error.
- Appearance and sound agree between Settings and the workspace after refresh;
  keyboard recording, escape behavior, and search still work together.
- Inspect narrow and wide layouts in both appearances with keyboard navigation.
- Run TypeScript, source-scoped ESLint, and a production build; use focused
  integration tests for credential handling, authorization, and pairing.

## Documentation consulted

Repository guidance: `AGENTS.md`, `DESIGN.md`, current settings, keymap,
storage, dock, agent client, Python service, and migration entrypoint.

Installed Next.js guides:

- `node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md`
- `node_modules/next/dist/docs/01-app/02-guides/data-security.md`
- `node_modules/next/dist/docs/01-app/02-guides/server-actions.md`

Provider references checked on 2026-10-01:

- [GitHub's official MCP server](https://github.com/github/github-mcp-server)
- [MCP architecture](https://modelcontextprotocol.io/docs/learn/architecture)
- [Notion MCP](https://developers.notion.com/guides/mcp/overview)
- [Linear MCP](https://linear.app/docs/mcp)
- [Playwright MCP](https://github.com/microsoft/playwright-mcp)
- [VS Code Remote SSH](https://code.visualstudio.com/docs/remote/ssh)
