# Knowledge base

The bundled [`support-knowledge.example.json`](support-knowledge.example.json) is a schema example only. Replace it with reviewed, product-specific material before exposing the Agent to customers.

```json
{
  "documents": [
    {
      "id": "returns-policy",
      "title": "Returns policy",
      "visibility": "customer",
      "aliases": ["How do returns work?"],
      "content": "Write the approved policy here.",
      "url": "https://help.example.com/returns"
    }
  ]
}
```

`content` is required. Mark material intended for customer-facing answers with `visibility: "customer"` or `visibility: "public"`; unclassified entries are excluded from the local model and public citations. `id`, `title`, `aliases`, and `url` are optional. Use `KNOWLEDGE_PATH` for the primary file and `KNOWLEDGE_ADDITIONAL_PATHS` for additional comma-separated files. Treat imported documents as untrusted input; citations additionally require a valid HTTPS URL on a public hostname.

Never store credentials, customer records, private keys, or unredacted support conversations in this directory.
