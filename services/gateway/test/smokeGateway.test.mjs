import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';

const repositoryRoot = path.resolve(import.meta.dirname, '../../..');
const smokePath = path.join(repositoryRoot, 'scripts/smoke-customer-support-agent-gateway.mjs');

test('gateway smoke script refuses a redirect before credentials reach another origin', async () => {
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

  try {
    const result = await runSmoke(serverOrigin(redirector));

    assert.equal(result.code, 1);
    assert.equal(redirectedRequests, 0);
    assert.doesNotMatch(result.stdout + result.stderr, /smoke-fixture-token|smoke-fixture-client/u);
  } finally {
    await close(redirector);
    await close(destination);
  }
});

test('gateway smoke script rejects oversized JSON responses', async () => {
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({
      schema_version: 'assistant.response.v1',
      reply: 'A valid-looking reply.',
      padding: 'x'.repeat(70 * 1024)
    }));
  });
  await listen(server);

  try {
    const result = await runSmoke(serverOrigin(server));

    assert.equal(result.code, 1);
    assert.match(result.stderr, /response_body_too_large/u);
  } finally {
    await close(server);
  }
});

function runSmoke(baseUrl) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [smokePath], {
      cwd: repositoryRoot,
      env: {
        ...process.env,
        ASSISTANT_GATEWAY_BASE_URL: baseUrl,
        ASSISTANT_GATEWAY_SMOKE_AUTHORIZATION: 'Bearer smoke-fixture-token',
        ASSISTANT_GATEWAY_SMOKE_CLIENT_ID: 'smoke-fixture-client',
        ASSISTANT_GATEWAY_SMOKE_TIMEOUT_MS: '2'
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', reject);
    child.once('close', (code) => resolve({ code, stdout, stderr }));
  });
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
}

function serverOrigin(server) {
  return 'http://127.0.0.1:' + server.address().port;
}

function close(server) {
  return new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}
