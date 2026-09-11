# Feishu Bot Channel Contract

Schema: `assistant.feishu_channel.v1`

This contract prepares the customer-support agent brain for Feishu chat. Feishu
is a channel adapter. It must not fork the assistant brain, model gateway,
knowledge retrieval, policy gates, or handoff behavior.

## Goal

A user asks the bot in Feishu. The bot answers in the same Feishu conversation.

```text
Feishu message event
-> POST /v1/integrations/feishu/events
-> normalize to assistant query
-> existing customer-support brain
-> assistant.feishu_reply_plan.v1
-> default-off Feishu send-message adapter
```

## Current Scope

Implemented now:

- Feishu URL verification challenge response.
- Text-message event normalization.
- Existing assistant brain invocation.
- A reply plan that contains the Feishu send-message target and text.
- A stable idempotency key based on the Feishu message or event id.
- A default-off live sender that can fetch a tenant access token and send a text
  reply only when explicitly enabled.

Not implemented yet:

- Receiving encrypted Feishu events.
- User directory lookup or enterprise permission sync.
- Multi-machine durable delivery idempotency. The current deployment should run
  one warm instance until a shared delivery ledger is added.

## Endpoint

```text
POST /v1/integrations/feishu/events
```

This route is a webhook endpoint, so it does not require browser temporary tokens
or `X-Agent-Gateway-Token`. It is protected by the Feishu verification token.

Required backend-only config:

```text
FEISHU_WEBHOOK_VERIFICATION_TOKEN=<token from Feishu event subscription>
```

Live sender config, still backend-only:

```text
FEISHU_SEND_ENABLED=false
FEISHU_APP_ID=<app id>
FEISHU_APP_SECRET=<app secret>
FEISHU_API_BASE_URL=https://open.feishu.cn/open-apis
FEISHU_DELIVERY_TIMEOUT_MS=10000
FEISHU_TOKEN_TTL_SKEW_MS=60000
```

`LARK_*` environment aliases exist for compatibility with older naming, but the
deployment runbook uses the `FEISHU_*` names as the canonical path.

Do not store real Feishu app secrets, verification tokens, access tokens, raw
event bodies, or message bodies in source, docs, screenshots, reports, or
frontend files.

## Event Normalization

Supported input today:

- URL verification events with `type="url_verification"`.
- Text message events with `event.message.message_type="text"`.

The adapter extracts:

- user id from `sender.sender_id.open_id`, `user_id`, or `union_id`
- conversation id from `event.message.chat_id`
- message text from JSON `event.message.content.text`

The adapter builds an assistant query with:

```json
{
  "caller": "feishu-bot",
  "conversation": {
    "session_id": "<feishu chat id>",
    "channel": "feishu"
  },
  "page_context": {
    "title": "Feishu support chat",
    "product_area": "feishu_chat",
    "visible_section": "chat_message"
  },
  "metadata": {
    "source": "feishu",
    "source_system": "feishu_bot"
  }
}
```

## Reply Plan And Delivery

The endpoint always returns a reply plan. It also returns delivery metadata:
`disabled` when `FEISHU_SEND_ENABLED` is absent or false, `sent` when the live
send-message API accepts the reply, or a safe failure code when Feishu delivery
fails.

```json
{
  "schema_version": "assistant.feishu_reply_plan.v1",
  "delivered_locally": false,
  "response_delivery": "feishu_send_message_api",
  "receive_id_type": "chat_id",
  "receive_id": "<feishu chat id>",
  "message_type": "text",
  "content": {
    "text": "customer-facing answer"
  },
  "idempotency_key": "<feishu message id>"
}
```

When `FEISHU_SEND_ENABLED=true`, the sender takes this plan, obtains a Feishu
tenant access token from backend-only secret storage, calls Feishu's
send-message API, and records only non-secret delivery metadata. When the flag
is absent or false, the route still calls the assistant brain and returns the
reply plan, but it does not call Feishu.

The sender must treat `idempotency_key` as the replay guard. Feishu can retry
event delivery, and the sender must not post duplicate replies for the same
incoming message or event. The current code prevents duplicate sends inside one
running process; shared durable delivery idempotency is still required before a
multi-machine production rollout.

## Answer Quality Boundary

If this route calls the same deployed Agent gateway runtime, model provider,
knowledge source, and policy configuration, the Feishu answer brain is the same
as company container platform.

The answer can still differ from the web runtime because Feishu chat does not
automatically include merchant-console `page_context`: current page, visible
section, selected merchant, button state, or frontend error state. For
page-dependent questions, Feishu should ask a short follow-up or use a Feishu
card/menu to collect page/module context.
