# Context Cards Contract

Context cards are page-aware suggested support questions shown inside the
Assistant conversation. They are not static FAQ buttons. They are generated from
the customer's current safe page context so the card set may change when the
visible module, scroll position, selected tab, visible error, or conversation
state changes.

## Endpoint

```text
POST /v1/assistant/context-cards
```

This endpoint is additive to the existing Assistant API. Java, TypeScript,
Python, QA automation, experiments, and future internal agents should call the
HTTP contract rather than importing Node runtime internals.

## Request

```json
{
  "caller": "merchant-console",
  "limit": 4,
  "page_context": {
    "title": "Developers / Webhooks",
    "product_area": "Developers",
    "visible_section": "dev-tab-panel:webhooks",
    "visible_text": "Webhook endpoint returned 401 SIGNATURE_INVALID",
    "scroll_percent": 42,
    "safe_metadata": {
      "tenant": "tnt_clinkpay",
      "environment": "sandbox",
      "role": "Developer",
      "recent_error": "SIGNATURE_INVALID"
    }
  },
  "conversation": {
    "last_intent": "webhook_signature",
    "unresolved_issue": "Webhook 验签失败怎么办？"
  }
}
```

`page_context` must be a safe summary only. Do not send secrets, tokens, cookies,
passwords, OTPs, full card numbers, identity documents, raw Webhook bodies, raw
payment request bodies, hidden internal notes, or other merchants' data.

## Response

```json
{
  "schema_version": "assistant.context_cards.v1",
  "request_id": "generated-or-caller-provided-id",
  "cards": [
    {
      "id": "webhook-signature",
      "label": "Webhook 验签失败",
      "question": "Webhook 验签失败怎么办？",
      "intent": "webhook_signature",
      "priority": 118,
      "relevance": 1,
      "reasons": ["product_area:developers", "visible:401_signature_invalid"],
      "evidence": [
        {
          "source": "page_context",
          "title": "Webhook signature troubleshooting",
          "value": "product_area:developers, visible:401_signature_invalid"
        }
      ],
      "source_target": "developers-webhooks",
      "handoff_risk": "medium",
      "action": {
        "type": "ask_assistant",
        "label": "Webhook 验签失败",
        "question": "Webhook 验签失败怎么办？"
      }
    }
  ],
  "page_context_used": {
    "title": "Developers / Webhooks",
    "product_area": "Developers",
    "visible_section": "dev-tab-panel:webhooks",
    "scroll_percent": 42,
    "entity_type": "webhook",
    "entity_id": "endpoint_example_webhook"
  },
  "context_audit": {
    "schema_version": "assistant.context_audit.v1",
    "source": "context_cards",
    "quality": {
      "score": 0.9,
      "label": "rich"
    },
    "provenance": {
      "context_cards": [
        {
          "id": "webhook-signature",
          "rank": 1,
          "reasons": ["product_area:developers", "visible:401_signature_invalid"]
        }
      ]
    },
    "redaction": {
      "visible_text_echoed": false
    }
  },
  "source": "native-assembled"
}
```

The frontend should render `label` and submit `question` to
`POST /v1/assistant/query` when a customer clicks a card. `source_target` is an
optional local jump target for the merchant console. `reasons` and `evidence`
are machine-readable QA/debug fields and must not be treated as legal or policy
explanations to the customer.

`context_audit` gives QA, experiments, and future enterprise frontends a safe
way to inspect why cards changed. It reports page-context quality, card ranking
reasons, accepted safe fields, and redaction status without echoing full visible
page text or secrets.

This work endpoint uses the same gateway authentication contract as the other
Assistant APIs: `Authorization: Bearer <token>` or
`X-Agent-Gateway-Token: <token>`.

## Versioning

- Keep `assistant.context_cards.v1` backward compatible within v1.
- Add optional fields instead of renaming or removing fields.
- Keep `id`, `label`, `question`, `intent`, `priority`, `relevance`,
  `source_target`, and `action` stable for callers.
- Future model-backed, retrieval-backed, or multi-agent card selection should
  preserve this HTTP shape and replace only the selection adapter behind it.
