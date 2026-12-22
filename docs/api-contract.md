# What this plugin calls

The plugin's whole dependency on Revere. A change to any of these in Revere is a change to this list first, and Revere's tests run the example calls below against the service before a release.

## The MCP endpoint

`POST https://api.revere.video/mcp`, JSON-RPC 2.0, `Authorization: Bearer <read-only MCP key>`. Stateless. Every call is scoped to the key's account. Tools used (all read-only):

| Tool | Arguments | Returns |
|---|---|---|
| `list_devices` | `gateway_status?`, `enabled?`, `limit?` | cameras with `id`, `name`, `enabled`, `gateway_id`, `gateway_name`, `gateway_status`, `gateway_last_seen` |
| `get_live_snapshot` | `device_id` | an inline image; an error when the gateway is offline |
| `list_detections` | `device_id`, `time_range_start`, `time_range_end`, `limit?` | events with `analytics_id`, times, detection classes and confidences, and (AI on) `vision_caption`, `vision_description` |
| `get_event_image` | `analytics_id`, `frame_index?` | an inline image of a stored frame |
| `find_camera_memories` | `query`, `kinds?`, `device_id?`, `time_range_start?`, `time_range_end?`, `limit?` | matching events, by meaning, not by time |
| `chart_camera_metric` | `metric` (`detection_count`, `motion_event_count` or `contents_segment_count`), `group_by` (`hour`, `day` or `device`), `time_range_start`, `time_range_end`, `device_id?` (every camera when left out) | the rows and a chart description |
| `list_stories` (newer, optional) | `story_id?`, `since?`, `before?`, `device_id?`, `limit?` (at most 20) | stories (`id`, times, `title`, `summary`, `categories`, `cameras`, `event_count`), or one story with its `events` |
| `list_clips` (newer, optional) | `clip_id?`, `device_id?`, `limit?` (at most 20) | clips (`id`, `camera`, times, `duration_s`, `status`, and for a completed clip a `link` valid for `link_expires_in_s` seconds) |
| `list_events` | `kind?` (`person`, `vehicle`, `animal` or `other`), `device_id?`, `from?`, `to?`, `days_back?`, `q?`, `limit?`, `before?` | recent events across all cameras, newest first, with the camera, times, detected classes, the AI caption when there is one, and `story_id`; pass `next_cursor` as `before` for the next page |
| `list_health_alerts` | `open_only?`, `resolved_days?`, `limit?` | problems with gateways and cameras, open ones first, and `open_count` |

`list_stories` and `list_clips` are newer than the others and are not on every account until Revere has rolled them out; the skills check the tool list and fall back to `list_detections` and `find_camera_memories` when they are missing.

When a tool cannot do what was asked, the answer is still HTTP 200 (except the rate refusal below), and an error has `isError: true`:

- `get_event_image` for an event older than the plan's history: an error with `code: "HISTORY_LIMIT"` and a message.
- `list_detections` and `list_stories` for a time older than the plan's history: not an error; an empty list, with a `history_limit` sentence saying how far the plan goes back.
- An event id that is not in the account: an error message, with no code.
- `get_live_snapshot` when the gateway is offline or busy: an error message, with no code, that suggests `get_event_image`.
- `get_event_image` for an event with no AI analysis: an error, "No stored frame", because the frames are found through that analysis.

**The rate refusal** is HTTP 429 with a `Retry-After` header in seconds, and a JSON-RPC error whose `data` is `{ "code": "USAGE_LIMIT_REACHED", "limit": "feat_api_calls_per_minute" | "feat_api_calls_per_day", "value": <the plan's number>, "resets_at": <ISO time> }`. The limit is the account's plan's, API and MCP calls together, so every key on the account shares it, REST scripts on a personal token included. Only `tools/call` counts; `initialize` and `tools/list` do not. The numbers are in Revere, under your plan.

## Revere's outbound webhooks (the relay only)

Signed with `X-Belfry-Signature-V2` (base64 HMAC-SHA256 of `{X-Belfry-Timestamp}.{raw body}`), with `X-Belfry-Timestamp` and `X-Belfry-Event-Id`. Events the relay forwards by default: `object.detected`, `health.camera_stale`, `health.camera_recovered`. The signing is pinned by the example request Revere prints in its webhook documentation; `relay/test/relay.test.mjs` verifies that exact request.

## What it does not call

No write tool, no live-view endpoint, no admin route, no key management. The plugin's key cannot reach them.
