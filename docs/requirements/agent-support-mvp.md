# Agent Support MVP Requirements

Source artifacts:

- `clinkbill_ai_support_prototype.html`
- `Agent客服初版.docx`

This package keeps the supplied demo's merchant-console shape while replacing
runtime internals with the package-local owned Agent runtime.

## Positioning

ClinkBill Assistant is an AI support assistant embedded in the merchant
dashboard. It helps merchants solve frequent integration questions first, then
hands off to platform support when the request touches money movement, risk,
onboarding exceptions, live incidents, account permissions, sensitive settings,
or low-confidence answers.

## In Scope

- Right-bottom Assistant launcher and chat panel.
- Natural-language questions and quick questions.
- Page-aware context cards that change with visible module, scroll position,
  visible errors, and recent conversation state.
- Safe page context: current page, error code, tenant id, merchant status,
  environment, role, and visible summary.
- Local knowledge-grounded answers.
- Evidence/source buttons that jump to the relevant page module or document
  entry.
- Direct handoff when the user clicks "人工" or types a clear human-support
  request.
- Handoff suggestion when confidence is low or the issue is high risk.
- Same-session human support continuation.
- Platform Support Desk with queue, conversation, safe context panel, actions,
  and knowledge-candidate entry points.
- Basic event surfaces for open, question, answer, source click, handoff, and
  resolution tracking.

## Out Of Scope

- AI executing refunds, balance adjustments, unfreezing, risk decisions, or
  onboarding approvals.
- Exposing Secret Keys, Webhook signing secrets, identity documents, card data,
  raw KYC materials, full payment request bodies, full Webhook bodies, internal
  risk strategies, review models, blacklist rules, or other merchants' data.
- Full ticket SLA system. This MVP covers online conversation takeover first.

## First Question Set

| Scenario | Assistant answer must cover | Handoff condition |
| --- | --- | --- |
| Webhook signature failure | Timestamp, signing secret, raw body, endpoint URL, environment | Repeated failures, go-live blocked, user still cannot locate cause |
| Switching to production | Account approval, live key, Webhook health, first test payment, server env vars | Account not approved, live key closed, production switch failed |
| Available balance is 0 | Difference between Incoming and Available, settlement cycle, common causes | Past expected cycle, concrete funds check, possible risk state |
| Individual onboarding unavailable | Individual onboarding is whitelist-controlled; default flow is company onboarding | Whitelist request, special qualification, failed onboarding review |

## Context Cards

The Assistant conversation should show suggested cards that help the merchant
confirm whether the assistant has identified the current problem. These cards
are generated from safe visible context, not hard-coded FAQ order.

Inputs include current route, visible module, scroll percentage, visible text
summary, visible error or status, safe tenant/environment/role metadata, and
recent conversation state. The contract is documented in
`../contracts/context-cards-contract.md` and implemented as
`POST /v1/assistant/context-cards`.

## Handoff Behavior

- Explicit human intent creates a handoff immediately.
- Low-confidence or high-risk answers may show a handoff action.
- The handoff payload includes safe page context, error code, merchant status
  summary, conversation summary, category, priority, session id, and expected
  response hint.
- The submitted card is not an editable form.
- Human replies continue in the same conversation.

## Owned Runtime Decision

The source document mentions a third-party support stack as an MVP reference.
In this package that reference is treated only as product inspiration. The
runtime surface is owned here:

- Merchant console frontend: `apps/merchant-console/`
- Local Assistant API: `services/gateway/`
- Knowledge base: `knowledge/payments-support.json`
- Contracts/OpenAPI: `config/openapi/`

The local runtime does not call external support platforms or remote model
endpoints.
