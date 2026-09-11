# Bundled knowledge

The unified local package includes the reviewed, non-secret knowledge bundles used
by the `local-full` profile. The local runtime reads only these files from this
directory and does not mount or fetch knowledge from outside the checkout.

```text
clink-official-docs.llms-full.txt
payments-support.json
clink-official-docs.json
clink-integ-skills.json
clink-payment-skills.json
```

`local-full` sets `ASSISTANT_KNOWLEDGE_ENABLED=true` and
`ASSISTANT_KNOWLEDGE_MODE=system-full`. The Skill bundles guide reasoning and
verification order; they do not grant execution permissions or become user-visible
citations. Ingest scripts are code-only capabilities and do not run during startup.

Do not add customer data, private documents, API keys, tokens, or credentials to
this directory.
