import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const repositoryRoot = path.resolve(import.meta.dirname, '../../..');
const verifierPath = path.join(
  repositoryRoot,
  'scripts/verify-internal-agent-topology.mjs'
);

test('internal topology verifier closes the launch chain without external services', { timeout: 35_000 }, async () => {
  const result = await runVerifier();
  assert.equal(result.code, 0, result.stderr || result.stdout);

  const report = JSON.parse(result.stdout);
  assert.equal(report.schema_version, 'assistant.internal_topology_report.v1');
  assert.equal(report.status, 'pass');
  assert.equal(report.external_network, false);
  assert.deepEqual(
    report.probes.map((probe) => probe.id),
    [
      'dynamodb-runtime',
      'agent-health',
      'gateway-context-cards',
      'gateway-query',
      'gateway-query-stream',
      'gateway-conversations',
      'workflow-io-loop',
      'browser-identity-untrusted',
      'direct-routes-closed',
      'graceful-shutdown'
    ]
  );
  assert.equal(report.probes.every((probe) => probe.status === 'pass'), true);
  assert.deepEqual(report.service_discovery, {
    mode: 'disabled-local-verification',
    enabled: false,
    registered: false,
    ephemeral: true,
    service_name: 'customer-support-agent-gateway',
    port: 19950
  });
});

test('internal topology verifier rejects non-loopback service URLs', async () => {
  const verifier = await import(pathToFileURL(verifierPath).href);

  assert.equal(
    verifier.assertLoopbackUrl('http://127.0.0.1:8848').hostname,
    '127.0.0.1'
  );
  assert.equal(
    verifier.assertLoopbackUrl('http://localhost:8000').hostname,
    'localhost'
  );
  assert.throws(
    () => verifier.assertLoopbackUrl('http://192.168.5.137:8848'),
    /internal_topology_non_loopback_url/
  );
  assert.throws(
    () => verifier.assertLoopbackUrl('https://example.com'),
    /internal_topology_non_loopback_url/
  );
});

function runVerifier() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [verifierPath, '--json'], {
      cwd: repositoryRoot,
      env: {
        ...process.env,
        INTERNAL_TOPOLOGY_TIMEOUT_MS: '30000'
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
