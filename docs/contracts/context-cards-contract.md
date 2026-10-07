# Context Cards Contract

`POST /v1/assistant/context-cards` returns safe, optional prompts based on the
current page. Cards do not perform actions or grant access.

## Request

```json
{
  "caller": "sample-web-app",
  "page_context": {
    "title": "Profile settings",
    "product_area": "profile",
    "visible_section": "Contact preferences",
    "visible_text": "Choose which service notifications you receive."
  },
  "limit": 4
}
```

Only include information visible to the signed-in user. Do not send credentials,
hidden fields, private notes, or another user's data. Any trusted identity scope
is derived by the backend after authentication, not from page context.

## Response shape

```json
{
  "schema_version": "assistant.context_cards.v1",
  "request_id": "request_example",
  "cards": [
    {
      "id": "explain-current-page",
      "label": "Explain this page",
      "question": "What does this page show, and what should I know?",
      "intent": "general_support",
      "source_target": "configured_knowledge",
      "action": { "type": "ask_assistant" }
    }
  ],
  "context_audit": { "schema_version": "assistant.context_audit.v1" }
}
```

The current selector offers generic page-explanation, next-step, and ask-a-
question prompts. Hosts may replace the selector while preserving this envelope
and the backend identity and safety boundaries.
