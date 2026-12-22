# What has and has not been checked

Last checked against OpenClaw **2026.12.7** (from npm), with the plugin installed from a local folder, a local copy of Revere's cloud (not production), and a scripted stand-in for the model. Rows not marked 2026.12.7 were checked against 2026.11.10. Check each against the release you use.

| Item | State |
|---|---|
| A plugin with only a manifest, `mcpServers` and `skills`, and no entry point, is valid | **False.** `plugins install` refuses it ("package.json missing openclaw.extensions"), and an empty list is refused too. The plugin has one small entry, `src/index.js`, named in `package.json` under `openclaw.extensions`. |
| The manifest's `categories` | Only a fixed list is accepted (at most three): `channels, models, agent-runtimes, memory, context, voice, web, computer-use, media, security, integrations, developer-tools, infrastructure, documents-files, inbox-collaboration, productivity, scheduling, finance-payments, sales-marketing, data-analytics, agent-orchestration, research, other`. `home-automation` and `cameras` were refused; this uses `security`, `media`, `integrations`. |
| `${config.*}` in `mcpServers` (URL and headers) | **Not expanded.** OpenClaw's bundle MCP code expands only `${CLAUDE_PLUGIN_ROOT}`, `${PLUGIN_ROOT}` and `${PLUGIN_DATA}`. `plugins inspect` shows the manifest value as written. So the manifest declares the server by name with the default address and no key, and the entry registers a connection resolver (`registerMcpServerConnectionResolver`) that returns the address and the `Authorization` header from the plugin's own settings. |
| The plugin installs and loads | **Verified.** `plugins install` asks for capability consent (`--accept-capabilities`) because it adds an MCP server, installs disabled until the required `token` is set, and after `plugins enable revere` reports `status: loaded`, no error. |
| The resolver's connection reaches Revere with the key (2026.12.7) | **Verified**, in a turn with a verified sender (an A2A peer), and only with `activation.onStartup` in the manifest. |
| The entry loads when the Gateway starts (2026.12.7) | **Fixed**: only with `"activation": {"onStartup": true}` in the manifest. Without it OpenClaw never loaded src/index.js: the Gateway started the manifest's server as declared, with no key, and got a 401. The manifest now has it. |
| `token` as a SecretRef (2026.12.7) | **Fixed**: it was refused ("must be string"). It is accepted now that the manifest declares `configContracts.secretInputs` for `token` and its schema type allows an object. |
| Scheduled and hook-started runs get the plugin's tools (2026.12.7) | **No**, by OpenClaw's design: a connection from a resolver is only made for a turn with a verified sender. A cron run, a hook run, `openclaw agent exec` and a command-line turn through the Gateway all had no Revere tools. Revere saved separately with `openclaw mcp set`, under a name other than `revere`, worked in the cron run, the hook run and `agent exec`; a server saved as `revere` is hidden by the plugin's. |
| The manifest's own address is used when the resolver is not (2026.12.7) | **Yes**: it is contacted with no key and refused (401), and it does not follow the `apiUrl` setting. |
| `openclaw plugins validate` | Fails with "plugin entry does not expose tool or feature authoring metadata". It reads as the check for plugins that define tools or features (`defineFeaturePlugin`), and `plugins install` does not need it. Whether ClawHub's publish step needs it is **not known**: check before publishing. |
| A `skills` directory inside a plugin is loaded | Documented ("skill directories to load, relative to the plugin root"); not tried yet. |
| `configSchema`, `uiHints` with `sensitive`, `recommendedPrompts` | `configSchema` is validated: the plugin stays disabled until `token` is set. `uiHints` and `recommendedPrompts` not tried. |
| Install with `openclaw plugins install clawhub:<package>` | Documented; not tried (nothing is published). |
| Install from a local folder (2026.12.7) | **Needs `--force`** as well as `--accept-capabilities`. |
| The relay verifies Revere's own documented request | **Verified** (a test). |
| The relay forwards to an OpenClaw hook (2026.12.7) | **Verified**: Revere's signed test event, `object.detected` and `health.camera_stale` went through the relay; the test event is not forwarded, the other two each started an agent run, with the message marked as untrusted outside content. An identical retry ran once; the same event id with a changed body ran twice. |

If you would rather not run the plugin's code, the fallback is the skills alone: publish them as ClawHub skills and add Revere with `openclaw mcp` by hand (README, "Without the plugin").
