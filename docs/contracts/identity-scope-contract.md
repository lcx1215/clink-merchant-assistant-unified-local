# Identity Scope Contract

The gateway owns identity resolution and data-access scope. The model receives
only a safe summary; it never decides who a caller is or which records they may
read.

## Scope envelope

```json
{
  "schema_version": "assistant.identity_scope.v2",
  "tenant_id": "tenant_example",
  "account_id": "account_example",
  "user_id": "user_example",
  "scoped": true,
  "source": "identity_provider",
  "roles": [],
  "scopes": []
}
```

`tenant_id` is the isolation root. `account_id` and `user_id` optionally narrow
the scope. `auth_context` is a request alias for this backend-derived envelope;
callers must not use it to assert identity.

## Invariants

- The gateway derives scope only after authenticating the caller. Browser-sent
  identity fields and prompt text are never authorization evidence.
- Public knowledge may be unscoped. Any account- or user-specific record must
  carry enough scope metadata to authorize it before retrieval, citation, or
  model-context assembly.
- Scoped runtime reads fail closed. User-scoped records require an exact
  tenant/account/user match; tenant-only records cannot read narrower records.
- Session, event, run, and conversation reads use the same backend-owned scope.
- Raw identifiers do not enter the model prompt. The model drafts answers; the
  backend owns identity, retrieval access, citations, and execution boundaries.
- Retrieved knowledge and model output are untrusted for authorization.

In production, `/health` and `/readyz` include identity-adapter readiness. A
host-provided resolver must expose a bounded `assertReady()` method; the built-in
HTTP resolver uses `IDENTITY_PROVIDER_HEALTH_PATH` without forwarding caller
credentials. This readiness signal does not replace per-request authentication
or identity resolution.

## Context separation

Identity is the access boundary. Page context, conversation history, context
cards, retrieved knowledge, and model prompts are separate information layers.
They may improve answer quality only after authorization; none can grant or
expand access.

| Layer | Owner | Boundary |
| --- | --- | --- |
| Identity | Gateway or trusted host adapter | Derive and normalize caller scope |
| Data access | Knowledge and storage adapters | Filter before ranking or returning records |
| Page context | Host application | Include only safe, user-visible information |
| Model context | Orchestrator | Pass authorized evidence and non-identifying scope metadata |

Future SQL, vector, file, or remote-knowledge adapters must enforce the same
checks before a record enters the answer pipeline. A production identity
provider may replace the local verifier, but must preserve this contract.
