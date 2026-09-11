import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';

const repositoryRoot = path.resolve(import.meta.dirname, '../../..');
const verifierPath = path.join(
  repositoryRoot,
  'scripts/verify-customer-support-agent-gateway.mjs'
);

test('gateway verifier accepts incremental start delta done delivery', async () => {
  const requests = [];
  const server = createMockGateway({ mode: 'incremental', requests });

  await withListeningServer(server, async (baseUrl) => {
    const result = await runVerifier(baseUrl);
    const report = JSON.parse(result.stdout);

    assert.equal(result.code, 0, result.stderr || result.stdout);
    assert.equal(report.status, 'ok');
    assert.equal(report.stream.delta_count, 1);
    assert.equal(report.stream.delta_reply_matches_done, true);
    assert.equal(report.stream.reply_nonempty, true);
    assert.equal(report.stream.model_degraded, false);
    assert.equal(report.stream.headers_ms <= report.stream.first_delta_ms, true);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, '/prod-api/customer-support-agent/v1/assistant/query-stream');
    assert.equal(requests[0].headers.authorization, 'Bearer verifier-fixture-token');
    assert.equal(requests[0].headers.clientid, 'verifier-fixture-client');
    assert.doesNotMatch(
      result.stdout,
      /verifier-fixture-token|verifier-fixture-client/
    );
  });
});

test('gateway verifier accepts commit-buffered final answer delivery', async () => {
  const server = createMockGateway({ mode: 'buffered' });

  await withListeningServer(server, async (baseUrl) => {
    const result = await runVerifier(baseUrl);
    const report = JSON.parse(result.stdout);

    assert.equal(result.code, 0, result.stderr || result.stdout);
    assert.equal(report.status, 'ok');
    assert.equal(report.stream.delta_reply_matches_done, true);
  });
});

test('gateway verifier rejects candidate deltas that differ from the done answer', async () => {
  const server = createMockGateway({ mode: 'mismatch' });

  await withListeningServer(server, async (baseUrl) => {
    const result = await runVerifier(baseUrl);
    const report = JSON.parse(result.stdout);

    assert.equal(result.code, 1);
    assert.equal(report.stream.delta_reply_matches_done, false);
    assert.equal(
      report.failures.includes('query-stream delta reply did not match done answer'),
      true
    );
  });
});

test('gateway verifier rejects a stream without delta', async () => {
  const server = createMockGateway({ mode: 'missing-delta' });

  await withListeningServer(server, async (baseUrl) => {
    const result = await runVerifier(baseUrl);
    const report = JSON.parse(result.stdout);

    assert.equal(result.code, 1);
    assert.equal(report.stream.delta_count, 0);
    assert.equal(report.failures.some((failure) => /delta/i.test(failure)), true);
  });
});

test('gateway verifier rejects degraded model output', async () => {
  const server = createMockGateway({ mode: 'degraded' });

  await withListeningServer(server, async (baseUrl) => {
    const result = await runVerifier(baseUrl);
    const report = JSON.parse(result.stdout);

    assert.equal(result.code, 1);
    assert.equal(report.stream.model_degraded, true);
    assert.equal(report.failures.some((failure) => /degraded/i.test(failure)), true);
  });
});

function createMockGateway({ mode, requests = [] }) {
  return http.createServer(async (req, res) => {
    requests.push({ url: req.url, headers: req.headers });
    for await (const _chunk of req) {
      // Drain the request.
    }

    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-store, no-transform',
      'x-accel-buffering': 'no'
    });

    const start = sse('start', {
      schema_version: 'assistant.query_stream.v1'
    });
    const delta = sse('delta', {
      delta: mode === 'mismatch' ? 'Unvalidated candidate.' : 'Verifier answer.'
    });
    const done = sse('done', {
      schema_version: 'assistant.query_stream_done.v1',
      answer: {
        schema_version: 'assistant.response.v1',
        reply: 'Verifier answer.',
        model_status: {
          degraded: mode === 'degraded'
        }
      }
    });

    if (mode === 'buffered') {
      setTimeout(() => res.end(`${start}${delta}${done}`), 230);
      return;
    }

    res.flushHeaders();
    res.write(start);
    setTimeout(() => {
      if (mode !== 'missing-delta') res.write(delta);
      setTimeout(() => res.end(done), 180);
    }, 30);
  });
}

function sse(event, data) {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

function runVerifier(baseUrl) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      verifierPath,
      '--base',
      baseUrl,
      '--timeout-ms',
      '1500'
    ], {
      cwd: repositoryRoot,
      env: {
        ...process.env,
        CUSTOMER_SUPPORT_AGENT_GATEWAY_AUTHORIZATION: 'Bearer verifier-fixture-token',
        CUSTOMER_SUPPORT_AGENT_GATEWAY_CLIENT_ID: 'verifier-fixture-client'
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.once('error', reject);
    child.once('close', (code) => {
      resolve({ code, stdout, stderr });
    });
  });
}

async function withListeningServer(server, callback) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  try {
    await callback(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}
