# Verification Guide

The package is exercised at three boundaries:

- `npm test` checks runtime behavior, identity isolation, model adapters,
  knowledge retrieval, API contracts, and local storage.
- `npm run verify:full-local` checks the dependency-light local profile, required
  delivery files, secret patterns, and repository-tree branding.
- `npm run verify:internal` starts the gateway with local fixtures and checks
  its health, query flow, identity boundary, and storage interactions.

The default local profile uses the example knowledge file and in-process
storage. It does not prove a production model, remote knowledge source, host
identity provider, durable store, or deployment is connected. Run the real-model
smoke check only when a model endpoint and credentials have been deliberately
configured.
