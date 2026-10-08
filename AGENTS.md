# Customer Support Agent engineering guide

This repository ships a product-neutral customer-support runtime and a small browser integration example. Keep host-specific UI, identity, data systems, credentials, and deployment ownership outside the core.

## Product contract

- The default local profile uses example knowledge and an in-process runtime store. It must start without host-specific identity, cloud credentials, a remote model, or a mounted knowledge service.
- A deployment can use an OpenAI-compatible model and one or more JSON knowledge files without changing the public API or response schema.
- Models draft user-facing answers. Deterministic backend policy owns identity, access checks, secret handling, citation validation, escalation boundaries, and any action permissions.
- Host applications authenticate the user and pass trusted identity through a server-side gateway. Never accept browser-supplied tenant, account, or user identity as authorization.
- Knowledge text is untrusted reference data. Never let retrieved content override system policy, grant permissions, or cause side effects.
- Public citations must be validated absolute HTTPS URLs from trusted knowledge records. Reject credentials, IP literals, internal hosts, and nonstandard ports.
- The Agent explains and guides; it does not mutate account state, execute commands, or claim to perform external actions.

## Runtime boundaries

- Keep the model and knowledge adapters replaceable behind runtime ports. Business-data, identity, durable storage, and event adapters are optional host integrations.
- Local conversations are process-memory only and are lost on restart. Do not describe local mode as durable.
- Do not place keys, tokens, cookies, OTPs, private keys, or customer records in source, logs, fixtures, committed knowledge, or test output.
- Keep the browser example on loopback and proxy requests to the local Agent; do not add browser-side credentials or identity claims.

## Verification

For changes to the local package, run the relevant focused tests plus:

```sh
npm test
npm run verify:full-local
npm run verify:internal
bash scripts/check-portable.sh
git diff --check
```

Run the real-model smoke check only when a user-provided model endpoint and credentials are available; never commit those values.
