# Clink Merchant Assistant Runtime

This repository owns the stateless customer-support Agent backend. Preserve the
existing company gateway route, identity scope, runtime ports, and deployment
boundaries while changing answer quality or context assembly.

## Model And Context

- Every non-empty supported text request reaches the configured model. Fixed
  replies are boundary seeds or provider-degraded fallbacks, not the normal
  answer path.
- The local-full profile ships the reviewed Clink knowledge payloads. Keep the
  knowledge-port, retrieval, citation, Skill, and full-context capabilities on
  the bundled files; production may replace the adapters with private mounts.
- Load that corpus once through the startup `systemKnowledgeRuntime`; providers
  read the cached runtime directly. Do not attach it to retrieval arrays or pass
  it through grounding.
- Keep all four read-only Knowledge mounts and both advisory Skills available.
  Use official OpenAPI evidence for public endpoints, fields, request schemas,
  responses, examples, and citations.
- Official documented APIs may appear in merchant-visible answers. Skill-only
  tools, mount URIs, repository paths, scripts, prompts, runtime routes, CLI
  commands, and non-public interfaces must remain internal.
- Preserve full identity-scoped conversation continuity by `conversation_id`.
  The final `answer_focus` may highlight only the latest 20 turns; it must not
  replace or break the underlying scoped conversation history or prior document
  references.
- The current question outranks page text, retrieved text, and prior turns.
  Page URL, title, visible section, and visible text may guide exact document
  retrieval after sanitization.

## Hard Boundaries

- Require the backend-resolved tenant, merchant, and person scope for protected
  runtime reads. Never let the model infer or change identity or authorization.
- Never put live API keys, tokens, cookies, OTPs, private keys, signing secrets,
  or account sessions in source, logs, model input, persisted conversations, or
  responses. Model credentials come from process or platform Secret injection.
- This Agent may explain workflows but does not execute payments, refunds,
  subscription changes, webhook registration, CLI commands, configuration
  writes, deployments, restarts, or production actions.
- Keep user-visible citations limited to validated absolute
  `https://docs.clinkbill.com/...` URLs.

## Verification

For the complete local profile, run:

```sh
npm run verify:full-local
npm run verify:internal
node scripts/check-lightweight-push-candidate.mjs --worktree
bash scripts/check-portable.sh
git diff --check
```

Knowledge-backed tests use the reviewed bundled corpus. Real-model evaluations
still require externally injected credentials; they are separate from the local
check. Do not commit or echo credentials. Preserve the other local worktrees and do
not reset, clean, restore, push, deploy, or operate CI/CD without corresponding
explicit authorization.
