# Diff-Together

A shared workspace for multiple humans programming with a host-owned agent, with anonymous room creation and pairing on a public HTTPS server. The host starts a room, invites a named guest, and connects a repository. Agent work and teammate chat are visible side by side. On larger screens, either pane can collapse to a narrow rail so the other fills the space. Drafts are retained, and unread chat counts remain visible on the collapsed Chat rail. The agent pane shows connection setup until an agent is attached. On screens up to 760px wide, Agent and Chat use tabs. Switching tabs preserves drafts and keeps agent work running. Members and connection controls open on demand. Typing indicators show which teammates are composing in Chat or Agent; they clear when sending, pausing, changing tabs, or disconnecting. Draft text is never shared. On mobile, Chat shows an unread count for teammate messages received while the conversation is hidden. Opening Chat clears it; the read position survives refreshes within the browser session. Agent requests activate only while an agent is connected; previous responses remain readable after a disconnect. Everyone sees the shared request queue; the host controls execution approvals and interruption.

## Run locally

Requires Node **22.23+** (or a supported newer release), npm, and optionally a signed-in Codex CLI. The project pins the current Cloudflare CLI/Vite release candidates; their configuration format is still evolving.

```sh
npm ci
npm run dev
```

Open **http://127.0.0.1:5173**, choose **Create a connection**, then enter your name and start a room. Run the connector below, then enter its eight-character code under **Connect agent → Pair agent**. Pairing is host-only, single-use, and expires after ten minutes.

In a second terminal, from this project folder:

```sh
npm run connect -- --repo /absolute/path/to/repository --demo
```

The demo streams simulated responses without running commands or editing files. Include the word **approval** in a request to exercise a host approval.

Restart the same command to reuse saved credentials. Add `--pair` to pair with another room; use `--server` to select a server other than `http://127.0.0.1:5173`. The development command above is project-local. End users can use the site-hosted connector package described below without a checkout or npm publication. Manual connection files remain available under **Advanced: connection file**.

For Codex, remove `--demo`. The connector launches its own `codex app-server` using the host's existing local sign-in. The connector searches PATH and the installed macOS ChatGPT app bundle for Codex before pairing. Override discovery with `--codex /absolute/path/to/codex`. Missing executables are reported before requesting a pairing code. Agent credentials are never sent to the room service. The connector uses workspace-write sandboxing and the untrusted approval policy; the host is prompted for actions the runtime flags, rather than every individual operation. Unsupported agent permission/elicitation requests are rejected.

Create an invitation for a named teammate under **Members**. Guests can open that link directly or select **Join an existing room** on the entry screen and paste it. Locally generated invitations use the development tunnel configured in `src/shared/dev-hosts.ts`; change **Members → Invitation address** if your public address differs. Invitations expire after 15 minutes and can be redeemed once. The name on the invitation is assigned by the host. Removing a guest revokes their session and closes their connections.

This first slice binds to loopback. Links using `127.0.0.1` do **not** connect a second computer. With your existing tunnel, invited guests can join from another device using its public address. The tunnel origin is explicitly allowed for room creation, pairing, guest joins and WebSocket connections. Public HTTPS deployments also accept anonymous creation and pairing on their own origin. No sign-in is required; room capabilities still distinguish hosts, guests, and connectors. Requests from unrelated browser origins remain rejected. Nothing in the scripts deploys the project.

## Checks

```sh
npm run types
npm run typecheck
npm test
npm run build
```

With `npm run dev` running, `node scripts/browser-check.mjs` also checks the real host/guest browser flow using an installed Chrome and the demo connector, and saves local screenshots under `.community/`.

`npm test` starts an isolated local Workers development server on port 5199 and tests shared queue behavior, attributed requests, host-only approvals, single-use invitations, revoked access, duplicate delivery, reconnect snapshots, and uncertain execution. It also tests the Codex adapter against a deterministic protocol fixture. Tests do not call a model or incur inference costs.

## Structure

- `src/web`: React shared-room UI.
- `src/worker`: Worker routing and one SQLite-backed Durable Object per room.
- `src/shared`: validated wire protocol and shared types.
- `src/connector`: local WebSocket bridge, durable output journal, demo and Codex adapters.
- `tests`: room integration tests in the local Workers runtime and agent adapter tests.

The browser and connector initiate outbound WebSockets to the room. Credentials authenticate in the first socket message, never in URL query strings. Server-derived participant identity supplies authorship and permissions. Connector credentials are distinct from the host's interactive credentials. Room authentication stores credential hashes. Pairing temporarily holds a handoff credential until the device confirms local persistence or the code expires; polling requires a separate private device secret.

The room persists a materialized snapshot with a monotonically increasing sequence. Reconnecting clients receive the complete current state, including partial responses; there is no separate replay API in this slice. Paired credentials and journals are stored outside the repository under `~/.config/diff-together/` (override with `--state-dir`). Credential files use mode `0600`. Saved connections are scoped to server, repository, and adapter. Advanced manual-file connections retain the legacy `.community/<room-id>.sqlite` journal inside the selected repository; add `.community/` to that repository's ignore file when using that flow. Duplicate event delivery is acknowledged without applying it twice.

One connector may attach at a time. A dropped connector makes active work **unknown** and blocks new dispatch. A still-running connector can reconcile the same run; its durable outbox replays missed output. A connector process restart starts a new agent thread and cannot recover an in-flight Codex process. Stop the old connector, inspect local changes, then use **Close uncertain run** before reconnecting. Never automatically rerun uncertain work.

## Current limits

- Anonymous capability sessions, not an account system. Host credentials live in browser session storage; retain that browser tab/profile. Closing the tab can lose host access.
- One room, one agent process, one selected repository per connector. Discussion messages stay out of the model context unless explicitly submitted.
- A maximum of 200 messages and 10 participants per pilot room, subject to a smaller aggregate history limit; output and workspace events are bounded. New messages are rejected when the room is full, and truncated agent output is labeled. Full snapshots prioritize simplicity over high-volume fan-out.
- No collaborative editor, shared terminal input, app preview tunnel, room directory, room deletion UI, or attachment uploads yet.
- No end-to-end encryption: the room service sees shared chat, agent output, approval details, and diffs. Local credentials staying local does not keep source excerpts local.
- Deployment and production database migrations require explicit authorization.

## Email invitations

Under **Members**, enter a teammate's name and optional email, then choose **Send invitation**. Leaving Email blank creates a copyable link. Email uses `invites@rudala.com`, contains the same single-use 15-minute invitation, and is host-only. Delivery feedback distinguishes service acceptance, preview, and failure. A failed send retains a usable link. Duplicate request IDs do not send again; email invites are limited to five per minute per room and one per minute per recipient.

Delivery uses **Resend** and is disabled by default until a server-side API key is configured. Cloudflare Email Sending and Cloudflare CLI sign-in are not needed for email delivery. Verify `rudala.com` in Resend and create a sending API key with access to that domain.

Copy `.dev.vars.example` to `.dev.vars` and replace the placeholder `RESEND_API_KEY`. This file is ignored by Git. Never put the key in a `VITE_` variable or browser code.

```sh
cp .dev.vars.example .dev.vars
# Edit .dev.vars locally to set RESEND_API_KEY.
DIFF_TOGETHER_EMAIL_MODE=live npm run dev
```

For previews that make no Resend requests:

```sh
DIFF_TOGETHER_EMAIL_MODE=preview npm run dev
```

Clicking **Send invitation** in live mode sends a real email through `https://api.resend.com/emails`. Acceptance does not guarantee inbox delivery. A stable Resend idempotency key supplements the room's duplicate-send protection. Errors and timeouts retain a copyable link; timeouts are reported as uncertain rather than proof that no email was sent. No automatic send retries are performed.

`DIFF_TOGETHER_EMAIL_FROM` overrides the sender (default `invites@rudala.com`). `DIFF_TOGETHER_PUBLIC_ORIGIN` configures the public invitation origin (default the current development tunnel). Email links must match that configured public HTTPS origin. Mode and sender settings are read by `cloudflare.config.ts` at startup, so restart the dev server after changing them. The preview shown in Members is plain text; live messages contain both HTML and plain text. No deployment or DNS changes are performed by this setup.

### Codex and Claude Code sessions

In **Connect agent**, choose the provider and run the generated command from your project folder on the computer with the signed-in CLI. The terminal asks whether to create a session or connect a saved one. To resume, run the connector from the folder where you started the session and choose it from the numbered list. If the terminal prints a pairing code, enter it in the room.

```sh
npm run connect -- --agent claude --list-sessions
npm run connect -- --agent claude --session SESSION_UUID
npm run connect -- --new-session
```

`--session` resumes a saved conversation associated with that folder. A Git repository is optional. The connector uses the current directory as the agent’s working directory unless you pass `--repo` to override it. Pause its original client first: this does not mirror or take over a running terminal. Saved context remains with the provider; only new activity is posted to the room. Missing or busy sessions fail rather than silently creating a new conversation. With `--room`, pass either flag when running without an interactive terminal. Checkout commands without `--room` and commands using `--config` still resume the last recorded session by default, or start a new one if none exists. Claude records its session after its first turn.

The host's computer runs the agent and retains credentials. Room participants can submit requests and see responses and tool activity. The host handles permission prompts; existing local provider permission rules still apply. Use `--claude /path/to/claude` or `--codex /path/to/codex` to select an executable.

## Connecting to a hosted server without a checkout

The website is the control surface; the local connector runs the coding agent on the computer with the repository and signed-in Codex or Claude Code CLI. It makes an outbound secure WebSocket connection to the public room service. The host does not need to expose a local port or run a development server.

1. Open the hosted website, go to `/connections`, and create a room with your name.
2. Choose **Connect agent**, select the provider, and copy the connection command.
3. With Node.js **22.23+** and npm installed, open a terminal in your project folder and run the command.
4. Enter the terminal’s pairing code in the same room. Keep the terminal running while using the agent.

Set `DIFF_TOGETHER_PUBLIC_ORIGIN` to the public HTTPS URL in the Cloudflare build environment. The build puts that default in the connector package so the command can omit `--server`. When the site is opened at a different origin, such as a preview, the command includes an override. The generated command on the configured public URL looks like this:

```sh
npx --yes "https://YOUR-SERVER/downloads/diff-together-connector-0.1.2.tgz" --room ROOM_UUID
```

`npx` installs the downloadable package and its dependencies into its cache. Users need network access to the site and npm registry on first use. No global install, repository clone, npm publication, or Cloudflare credentials are needed. The package download is also linked in the setup dialog. All credentials remain separate from the command and download URL.

The eight-character pairing code expires after ten minutes. Only that room's host can claim a room-specific code, and only the registering device can retrieve the resulting connector credential using its private device secret. Repeating the same command reuses the saved connection. Credentials are scoped to server, repository, provider, and room; multiple rooms do not overwrite one another. The older checkout command without `--room` remains supported.

Vite generates the connector tarball automatically during development startup and production builds through `scripts/build-connector.ts`. The tarball includes compiled connector code and a dependency manifest; source files, development tooling, and credentials are excluded. It is copied into the Worker’s static assets under `/downloads/`. Bump `CONNECTOR_VERSION` in `src/shared/connector-distribution.ts` when releasing changed connector code so users get a new package URL rather than a cached previous release. To prepare the npm release, run `npm run connector:pack`. This creates `dist/npm/diff-together-connector-0.1.2.tgz` with the hosted service as its default server. Once the tarball is published to npm, users can run:

```sh
npx diff-together-connector --room ROOM_UUID
```

Add `--agent claude` for Claude Code. Set `DIFF_TOGETHER_CONNECTOR_FROM_NPM=1` when building the website after the npm release to show the npm command in **Connect agent**. The site adds `--server` when opened at an origin other than the npm package's default.

Production configuration still needs the room and pairing Durable Object bindings declared in `cloudflare.config.ts`. Email is optional; for email invitations, configure the deployed HTTPS origin, verified sender, and server-side Resend secret as described above. Local rooms and browser credentials are not transferred to a deployed origin. Anonymous room creation currently has no global creation quota or account-based recovery; closing the browser session can lose host access.
