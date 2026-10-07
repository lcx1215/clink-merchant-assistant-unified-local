# Postman gateway verification

Import:

- `support-agent-gateway.postman_collection.json`
- `support-agent-test.postman_environment.json`

Fill the environment authentication variables from the current logged-in TEST session. Do not
export or commit the filled environment.

Run the collection in order. It verifies:

- authenticated `context-cards`, `query`, and `query-stream`;
- public response fields only;
- SSE `start -> delta... -> done` and final text consistency;
- rejection when login headers are absent.

Postman validates the completed SSE body. The deployment verifier separately checks live chunk
delivery and anti-buffering behavior.
