# The webhook relay

For "tell me *now*". Without it the skills poll about once a minute, which needs nothing from you. The relay is optional.

## Why a relay

- Revere sends a webhook only to a public **https** address on the standard port, never to an IP address, `localhost` or a `.local` or `.lan` name. A home OpenClaw is none of those.
- OpenClaw's inbound hooks want `Authorization: Bearer <hooks token>`, and are meant to sit behind loopback, a tailnet or a trusted reverse proxy. Revere cannot add that header; it signs the body instead.

So: **Revere → the relay (public, verifies the signature) → your OpenClaw hook (with the bearer token).**

## Set up

1. In OpenClaw, turn on inbound hooks and make a mapping `revere` (see OpenClaw's webhooks page). Keep the mapping's `allowUnsafeExternalContent` **off**: event text must stay marked as untrusted. Make your hook reachable from the relay over https (a tunnel, a tailnet funnel or a reverse proxy you trust). The relay needs a certificate it can check on the hook's address; the one OpenClaw generates itself (`gateway.tls.autoGenerate`) names no host, so it is refused; use a tunnel or proxy with a real certificate.
2. Deploy `relay/` as a Cloudflare Worker (or any fetch-style runtime): copy `relay/wrangler.example.toml` to `wrangler.toml`, then `wrangler secret put REVERE_WEBHOOK_SECRET`, `OPENCLAW_HOOK_URL` and `OPENCLAW_HOOK_TOKEN`, and `wrangler deploy`.
3. In Revere (Integrations, Webhooks) add a webhook to the relay's address, with a secret you made up (the same as `REVERE_WEBHOOK_SECRET`), for `object.detected`, `health.camera_stale`, `health.camera_recovered`, `health.gateway_offline` and `health.gateway_recovered`. Use **Send test**: the relay answers 200 and forwards nothing.

### An example mapping

Here is an example entry for `hooks.mappings` in OpenClaw's settings that runs the agent without sending output to a chat by default. To receive the answer in a chat, set `deliver` to true and specify a channel name.

```json
{
  "id": "revere",
  "match": { "path": "revere", "source": "revere" },
  "action": "agent",
  "agentId": "main",
  "name": "Revere {{event}}",
  "messageTemplate": "Revere event {{event}} on camera {{camera.name}} ({{camera.id}}) at {{occurred_at}}: labels {{labels}}. Event id {{id}}.",
  "deliver": false
}
```

A gateway event has no camera (`camera` is null), so the agent should call `list_devices` to see which gateway it is.

## What gets forwarded

A fixed shape, not Revere's whole event: `source`, `event`, `id`, `occurred_at`, `camera {id, name}`, `labels`, `start_time`, `end_time`, a short `message` where Revere gives one, and `snapshot_url` only if you set `FORWARD_SNAPSHOT=true`. The id is also sent as `Idempotency-Key`. Revere retries a failed delivery for up to four hours (a 5xx, a timeout, 408 or 429), so the relay answers 502 when OpenClaw is down and nothing is lost.

OpenClaw drops an identical retry only for about five minutes after the run finishes, and forgets it on a restart; the same id with a changed body runs again. Revere can retry for up to four hours. So add a KV namespace named `SEEN` if a repeat matters: it remembers an id for 24 hours.

## What it will not do

Accept an unsigned, mis-signed or stale request (one answer for all three), run unconfigured (it answers 500 and forwards nothing), follow a redirect, forward to an http address, or log a body, a token or a link.
