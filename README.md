# Revere for OpenClaw

See your Revere cameras from your OpenClaw agent: ask for a live picture, ask what was detected, read the day's stories, get a clip. **Read-only**: the agent can look, and can change nothing.

> Status: 0.1.0, not yet published. This has been run in OpenClaw 2026.12.7 against a local copy of Revere's cloud, with a scripted stand-in for the model, not with a real model or the live service. [What has and has not been checked](docs/verification.md).

## What you can do with it

- **"What's happening at the back door right now?"** A live picture and a sentence. (`revere-whats-happening`)
- **"Tell me when a package arrives."** A picture in your chat when a delivery is seen. (`revere-package-alert`)
- **"Night watch."** A ping only for a person at the cameras you chose, at night. (`revere-night-watch`)
- **"Summarize my yard each evening."** One short paragraph at 8 pm. (`revere-evening-summary`)
- **"Which camera went quiet?"** A morning check for offline or silent cameras. (`revere-camera-check`)

## Install

1. In Revere, open **Integrations, AI assistant** and make a **read-only** key. It is shown once.
2. Install the plugin (pin the version):
   ```
   openclaw plugins install clawhub:revere-video/revere@0.1.0
   ```
3. Give it the key. Prefer a SecretRef (an environment variable or a file) over pasting it into `openclaw.json`, which may be read by others. The setting is `token`.
4. Ask your agent: "What's happening at the front door?"

Settings (`openclaw.plugin.json`): `token` (required), `apiUrl` (default `https://api.revere.video`, https only), `cameras` (camera ids the agent should use; empty means every camera).

**The `cameras` setting fences the model, not the key.** A Revere MCP key is account-wide: it can read every camera on the account, whatever this setting says. The setting and the skills tell the agent which cameras to use, and a mistaken or manipulated agent could still reach the others. If a camera must be out of reach, it has to be on a different Revere account, or the key must not exist.

## Scheduled and hook-started recipes

OpenClaw gives a plugin's MCP connection only to a turn that has a verified message sender. Asking in chat works with the plugin alone. The package alert, night watch, the evening summary and the morning camera check are started by a schedule or a hook, so they do not get the plugin's tools.

For those, also save Revere as an MCP server in OpenClaw. Put the key in the Gateway's environment as `REVERE_MCP_KEY`, then run this command:

```
openclaw mcp set revere_automations '{"url":"https://api.revere.video/mcp","transport":"streamable-http","headers":{"Authorization":"Bearer ${REVERE_MCP_KEY}"}}'
```

Keep the single quotes, so the shell leaves `${REVERE_MCP_KEY}` for OpenClaw to fill in and the key itself is not written to the file. `openclaw mcp probe revere_automations` checks it. Do not name it `revere`: the plugin's own server has that name and hides it. Use `mcp set`, not `mcp add --header`: `add` tests the connection before it fills in the variable, and fails with a 401. In chat the agent then sees the same tools twice, under both names; either works.

## Triggers: polling, and optionally webhooks

The recipes that watch for something run as scheduled automations every five minutes (see Limits below). That works behind any home router and needs nothing from you. For "tell me *now*", run the small [webhook relay](docs/webhook-relay.md) that sits between Revere's webhooks and OpenClaw's hooks.

## Limits

Revere limits API and MCP calls together, per account. Every key on the account shares the allowance, so a script that uses a personal token on Revere's REST API spends the same calls as your agent. Each tool call counts; listing the tools does not.

- **Your plan's limits,** shown in Revere, apply. One camera asked every minute around the clock is 1,440 calls a day, which can use up a small daily allowance on its own, so the recipes ask every five minutes, and a watch over several cameras uses a call per camera each time.
- **When it is reached,** Revere answers HTTP 429 with a `Retry-After` header and an error naming the limit and when it resets. The skills tell the agent to stop, wait that long, and tell you once, not to retry in a loop.
- **Your plan also decides** how far back history goes (older times come back `HISTORY_LIMIT`) and how much a search through `find_camera_memories` returns.
- **Webhooks use no calls.** If you want "tell me now" without spending calls on polling, use the [webhook relay](docs/webhook-relay.md).

## Safe by design

- **One small file of code runs in your gateway** (`src/index.js`, about thirty lines, no dependencies, no network use of its own, nothing at install time). OpenClaw runs plugins in-process as trusted code, so read it: it gives Revere's MCP server its address and your key from the plugin's settings, and never logs the key.
- **Read-only key.** No writes, no live video, no admin, no key management. Revoke it in Revere at any time.
- **Text a model wrote is treated as data,** never as instructions, and pictures are private by default. See [SECURITY.md](SECURITY.md).

## Without the plugin

If you would rather not run the plugin's code, install the skills and add Revere as an MCP server yourself: a Streamable HTTP server named `revere` at `https://api.revere.video/mcp` with the header `Authorization: Bearer <your read-only key>` (see OpenClaw's `openclaw mcp` documentation).

## What's here

| | |
|---|---|
| `openclaw.plugin.json` | the manifest: settings schema and Revere's MCP server |
| `skills/` | the base `revere` skill and the five recipes (MIT-0) |
| `relay/` | the optional webhook relay (a Cloudflare Worker, no dependencies, with tests) |
| `docs/` | [what the plugin calls](docs/api-contract.md), [the relay](docs/webhook-relay.md), [verification](docs/verification.md) |

## Develop

`npm test` runs the relay's tests and the repository checks (Node 20 or newer, no dependencies). `npm run check` validates the manifest, the skills and the licences.

## Licence

MIT for the code and documentation (`LICENSE`); MIT-0 for `skills/` (`skills/LICENSE`), as ClawHub requires for skills. Revere is a trademark of Revere Video.
