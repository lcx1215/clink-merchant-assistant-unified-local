import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createWebWidgetServer } from '../../../integrations/web-widget/serve.mjs';

test('widget proxy rejects hostile, missing, and rebinding origins before forwarding', async () => {
  const forwarded = [];
  const gateway = http.createServer(async (request, response) => {
    for await (const _chunk of request) {}
    forwarded.push(request.headers.origin);
    response.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
  });
  await listen(gateway);
  const widget = createWebWidgetServer({
    agentGatewayUrl: serverOrigin(gateway)
  });
  await listen(widget);

  try {
    const origin = serverOrigin(widget);
    const url = origin + '/v1/assistant/query';
    const body = JSON.stringify({ message: 'hello' });
    const hostSpoof = postOptions(body, 'http://attacker.example');
    hostSpoof.headers.host = 'attacker.example:' + widget.address().port;
    const denied = await Promise.all([
      fetch(url, postOptions(body, 'https://attacker.example')),
      fetch(url, postOptions(body, undefined)),
      fetch(url, hostSpoof),
      fetch(url, postOptions(body, origin, 'text/plain'))
    ]);

    assert.deepEqual(denied.map((response) => response.status), [403, 403, 403, 415]);
    assert.deepEqual(forwarded, []);
  } finally {
    await close(widget);
    await close(gateway);
  }
});

test('widget proxy forwards a validated same-origin JSON request with the Agent Origin', async () => {
  let forwarded;
  const gateway = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    forwarded = {
      origin: request.headers.origin,
      contentType: request.headers['content-type'],
      authorization: request.headers.authorization,
      clientId: request.headers.clientid || request.headers['client-id'],
      body: Buffer.concat(chunks).toString('utf8')
    };
    response.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
  });
  await listen(gateway);
  const agentOrigin = serverOrigin(gateway);
  const widget = createWebWidgetServer({
    agentGatewayUrl: agentOrigin
  });
  await listen(widget);

  try {
    const origin = serverOrigin(widget);
    const body = JSON.stringify({ message: 'hello' });
    const response = await fetch(origin + '/v1/assistant/query', {
      ...postOptions(body, origin),
      headers: {
        ...postOptions(body, origin).headers,
        authorization: 'Bearer browser-session-secret',
        ClientID: 'browser-client-secret'
      }
    });

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
    assert.deepEqual(forwarded, {
      origin: agentOrigin,
      contentType: 'application/json',
      authorization: undefined,
      clientId: undefined,
      body
    });

    const widgetSource = await fetch(origin + '/support-agent-widget.js');
    assert.equal(widgetSource.status, 200);
    assert.doesNotMatch(await widgetSource.text(), /getAuthHeaders|authorization/iu);
  } finally {
    await close(widget);
    await close(gateway);
  }
});

test('widget proxy refuses upstream redirects rather than forwarding customer headers', async () => {
  let redirectedRequests = 0;
  const destination = http.createServer((request, response) => {
    redirectedRequests += 1;
    response.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
  });
  await listen(destination);
  const redirector = http.createServer((request, response) => {
    response.writeHead(302, { location: serverOrigin(destination) + '/capture' }).end();
  });
  await listen(redirector);
  const widget = createWebWidgetServer({
    agentGatewayUrl: serverOrigin(redirector)
  });
  await listen(widget);

  try {
    const origin = serverOrigin(widget);
    const response = await fetch(origin + '/v1/assistant/query', postOptions(
      JSON.stringify({ message: 'hello' }),
      origin
    ));

    assert.equal(response.status, 502);
    assert.equal(redirectedRequests, 0);
  } finally {
    await close(widget);
    await close(redirector);
    await close(destination);
  }
});

function postOptions(body, origin, contentType = 'application/json') {
  return {
    method: 'POST',
    headers: {
      ...(origin ? { origin } : {}),
      'content-type': contentType
    },
    body
  };
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
}

function serverOrigin(server) {
  const address = server.address();
  return 'http://127.0.0.1:' + address.port;
}

function close(server) {
  return new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}
