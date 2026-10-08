# Web widget

This dependency-free browser example demonstrates the Agent API without importing a host dashboard or exposing an API key.

```sh
# Terminal 1: start the Agent
APP_ROOT="$PWD" ./deploy/start.sh local

# Terminal 2: serve the demo and its loopback API proxy
node integrations/web-widget/serve.mjs
```

Open <http://127.0.0.1:5173>. The server binds to `127.0.0.1`, serves static files, and proxies only `/v1/**` to the local Agent at `127.0.0.1:19950`.

To embed the custom element in another page, load `support-agent-widget.js` and use:

```html
<customer-support-agent></customer-support-agent>
```

The widget and its loopback demo proxy are credentialless: they do not accept browser-supplied Authorization or ClientID headers. In production, route requests through the host application's server-side gateway, which authenticates the user's session and attaches the trusted identity. Never place provider credentials or tenant/user identity claims in browser code.

The widget does not read or send the browser URL or document title by default. A host may opt in to reviewed public fields with `getPublicPageContext`; only `title` and `product_area` are sent, with length limits.
