# GitHub and local/SSH connections

Open **Settings → Connections** for GitHub and **Settings → Machines & SSH**
for the connector. These connections currently verify account and directory
access. The AI planning and research agents do not use them yet; file edits,
arbitrary commands, and browser automation are not part of this release.

## Deployment setup

Run `npm run db:migrate` before serving this version. It explicitly applies
`packages/db/migrations/002_connections.sql`, in addition to the existing schema.

The local connector needs the database and Clerk authentication. GitHub also
needs these server-side environment variables:

```dotenv
CONNECTIONS_APP_URL=http://localhost:3000
CONNECTIONS_ENCRYPTION_KEY=<base64-encoded random 32-byte key>
GITHUB_CONNECTION_CLIENT_ID=<OAuth app client ID>
GITHUB_CONNECTION_CLIENT_SECRET=<OAuth app client secret>
```

Use an HTTPS origin for deployed applications, with no path, query, or fragment.
HTTP is accepted only for localhost/loopback development. Never prefix these
values with `NEXT_PUBLIC_`. Configure the same encryption key on every server
instance. It must be backed up with deployment secrets: losing or replacing
it makes existing GitHub credentials unreadable and requires reconnecting.
The stored encrypted value includes its format version (`v1`).

Generate a key locally, then store the output in your deployment secret manager:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

### GitHub OAuth app

1. [Register an OAuth app](https://github.com/settings/applications/new) in
   GitHub. This is separate from the GitHub social-login provider in Clerk.
2. Set the homepage to `CONNECTIONS_APP_URL` and the authorization callback to
   `<CONNECTIONS_APP_URL>/api/connections/github/callback`.
3. Put its client ID and client secret in the environment above and restart
   the application. Use separate OAuth apps for local and production origins.
4. In Settings, choose **Connect GitHub**, authorize the account, then
   **Choose repositories** and **Save selection**.

The default requests `read:user` and lists accessible public repositories.
**Include private repositories** additionally requests GitHub's `repo` scope,
which also grants write access at GitHub. This implementation only calls read
endpoints. The UI explains this before authorization. Repository selection is
an application restriction and does not narrow the underlying GitHub grant.
For future write tools, prefer migrating to fine-grained GitHub App grants.

OAuth uses state tied to the signed-in user, a ten-minute expiry, single-use
consumption, and S256 PKCE. Tokens are encrypted with AES-256-GCM and the owner
as associated data. Expiring/revoked tokens produce **Reconnect needed**;
this version does not retain refresh tokens. Reconnecting clears repository
selection so it cannot accidentally carry across accounts.

**Disconnect** removes this application's token and pending OAuth attempts.
To revoke the provider grant as well, use
[GitHub → Settings → Applications](https://github.com/settings/applications).
The disconnect UI links there; it does not imply that local deletion revoked
GitHub's authorization.

## Pair a local connector

Requirements: Node.js 20.3 or later, a checkout of this repository on the
computer with access to the project, and outbound access to the application.
No npm package publication or inbound port is needed. The connector itself
uses Node built-ins and does not require the application's dependencies.

From the repository, start:

```sh
npm run connector -- --url http://localhost:3000 --name "My laptop" --allow "/absolute/project"
```

For a deployed application, replace the URL with its HTTPS origin. Repeat
`--allow` to permit additional directories. Paths must be absolute. Local
grants are resolved to canonical directories at startup; symlinks outside
those directories are rejected.

The terminal prints a name and a twelve-character code. In **Machines & SSH**,
enter the code, choose **Find connector**, verify the displayed name against
your own terminal, and choose **Pair connector**. The code expires in five
minutes and can be consumed once. The CLI keeps its secret polling credential
separate from the displayed code.

Choose **Add project**, select the connector, name the project and enter its
absolute directory. Save and choose **Test connection**. The connector
returns a directory-access result; it never sends file contents.

Keep the terminal running. Ctrl-C stops the process. Its credential is kept
only in memory, so restarting requires pairing again. Disconnect the old
pairing in Settings and edit existing profiles to select the new connector.
An interrupted network connection retries automatically while the process is
running. Presence becomes offline after thirty seconds; checks expire after
ninety seconds and must then be requested again.

## Use an SSH host

First verify the alias in your regular terminal and resolve any unknown host
key there:

```sh
ssh dev-server
```

The connector requires noninteractive key authentication. It will not upload
keys, request a password, accept new host keys, or forward your SSH agent.
Remote checks require a POSIX host with **Python 3.10+** available as `python3`.

Start the connector with an explicit host and directory grant:

```sh
npm run connector -- --url http://localhost:3000 --ssh "dev-server:/srv/project"
```

You can combine local and SSH grants or repeat `--ssh`. In Settings, add a
project with location **SSH host**, alias `dev-server`, and directory
`/srv/project`. The server sends only a diagnostics job. The connector checks
the alias against its local grant list, invokes `ssh` with strict host-key
checking, and runs a fixed Python directory check. All variable paths travel
as encoded data, not executable shell source. Canonical remote paths must be
inside one of the granted remote roots.

## Operational behavior

- Each web action/route authenticates with Clerk and scopes queries by owner.
  Device credentials authorize only that device's check protocol.
- Pairing creation has both per-source and global database limits. The
  deployment proxy should overwrite `X-Forwarded-For`; the global cap remains
  effective even if a client can spoof that header.
- Diagnostics are delivered at most once. Lost or interrupted checks expire
  and the user can retry; writes and arbitrary commands cannot be queued.
- Editing a profile invalidates its earlier check. A stale result cannot mark
  the edited directory verified. Disconnect invalidates future polling/results.
- Check results contain fixed status messages, not SSH output or credentials.
- Expired pairing/rate-limit records and diagnostics older than seven days are
  pruned when a new pairing starts. Last-check status becomes unverified when
  its retained check is removed; this is not a permanent audit log.

## Verification

```sh
bun run test                     # native Node tests (web + connector), no provider credentials
bun run --filter @whatodonext/web test:connections:db   # isolated fixtures in the configured database
bun run typecheck
(cd apps/web && npx eslint app/space/settings app/actions/connections.ts app/api/connections app/api/connectors components/settings lib/connections)
bun run build
```

The database tests use generated account identifiers and clean up only their
own records. They verify atomic pairing, ownership, revocation, stale results,
and OAuth state/credential persistence. GitHub responses are substituted at
the provider boundary; an actual account authorization requires the registered
OAuth app. Live SSH verification requires a host available to the operator.

Provider reference: [GitHub's OAuth web flow](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps).
