import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config.mjs';
import { assertRuntimeConfigReady } from '../src/server.mjs';
import { validateLiteralAssignments } from '../../../scripts/env-profile-verifier.mjs';

const packageRoot = path.resolve(import.meta.dirname, '../../..');

test('full-local profile verification ignores comments and rejects duplicate or ineffective assignments', () => {
  const expected = { AGENT_LOCAL_DEMO_ENABLED: 'true', NACOS_ENABLED: 'false' };
  assert.deepEqual(validateLiteralAssignments([
    '# AGENT_LOCAL_DEMO_ENABLED=false',
    'AGENT_LOCAL_DEMO_ENABLED=true',
    'NACOS_ENABLED=false'
  ].join('\n'), expected), []);
  assert.deepEqual(validateLiteralAssignments([
    '# AGENT_LOCAL_DEMO_ENABLED=true',
    'AGENT_LOCAL_DEMO_ENABLED=false',
    'AGENT_LOCAL_DEMO_ENABLED=true'
  ].join('\n'), expected), [
    'local_env_duplicate:AGENT_LOCAL_DEMO_ENABLED',
    'local_env_missing:NACOS_ENABLED'
  ]);
});

function read(relativePath) {
  return fs.readFileSync(path.join(packageRoot, relativePath), 'utf8');
}

function readJson(relativePath) {
  return JSON.parse(read(relativePath));
}

test('the package manifest points only to assets included in this delivery tree', () => {
  const packageManifest = readJson('package.json');
  const delivery = readJson('production-manifest.json');

  assert.equal(packageManifest.name, 'customer-support-agent');
  assert.equal(packageManifest.private, true);
  assert.equal(packageManifest.engines.node, '>=20.19.0');
  assert.equal(delivery.package_id, packageManifest.name);
  for (const relativePath of Object.values(delivery.contains)) {
    assert.equal(fs.existsSync(path.join(packageRoot, relativePath)), true, relativePath);
  }
});

test('the local profile starts from replaceable knowledge with no external identity or cloud dependency', () => {
  const config = loadConfig({
    AGENT_PACKAGE_ROOT: packageRoot,
    WORKSPACE_ROOT: packageRoot,
    ENV_NAME: 'local',
    AGENT_LOCAL_DEMO_ENABLED: 'true'
  });
  const delivery = readJson('production-manifest.json');
  const agent = readJson('config/agents/customer-support.agent.json');

  assert.equal(config.localDemo.enabled, true);
  assert.equal(config.identityProvider.baseUrl, '');
  assert.deepEqual(config.knowledgePaths, [path.join(packageRoot, 'knowledge/support-knowledge.example.json')]);
  assert.equal(fs.existsSync(config.knowledgePath), true);
  assert.deepEqual(delivery.local_profile.external_dependencies, []);
  assert.equal(delivery.local_profile.runtime_store, 'process-local memory; cleared on restart');
  assert.equal(fs.existsSync(path.join(packageRoot, delivery.contains.public_api_contract)), true);
  assert.equal(fs.existsSync(path.join(packageRoot, delivery.contains.retention_backfill)), true);
  assert.equal(agent.id, 'customer-support/default');
  assert.equal(agent.knowledge_base, 'Support Knowledge');
  assert.equal(agent.safety.suggest_human_support_when.length > 0, true);
  assert.equal(read('deploy/env/local-full.env').includes('AGENT_LOCAL_DEMO_ENABLED=true'), true);
});

test('the local auto model uses an injected endpoint and stays offline without one', () => {
  assert.equal(loadConfig({ AGENT_MODEL_PROVIDER: 'auto' }).model.provider, 'local-knowledge');
  assert.equal(loadConfig({
    AGENT_MODEL_PROVIDER: 'auto',
    LLM_BASE_URL: 'https://models.example.test/v1'
  }).model.provider, 'openai-compatible');
  assert.equal(loadConfig({
    AGENT_MODEL_PROVIDER: 'auto',
    ANTHROPIC_BASE_URL: 'https://models.example.test'
  }).model.provider, 'anthropic-compatible');
  assert.throws(
    () => loadConfig({
      AGENT_MODEL_PROVIDER: 'auto',
      LLM_BASE_URL: 'https://openai-compatible.example.test/v1',
      ANTHROPIC_BASE_URL: 'https://anthropic-compatible.example.test'
    }),
    error => error.code === 'model_provider_auto_ambiguous'
  );
});

test('host profiles auto-select a supplied model and knowledge without default cloud storage', () => {
  const config = loadConfig({
    NODE_ENV: 'production',
    AGENT_MODEL_PROVIDER: 'auto',
    LLM_BASE_URL: 'https://models.example.test/v1',
    LLM_API_KEY: 'synthetic-test-key',
    KNOWLEDGE_PATH: '/tmp/support-knowledge.json'
  });

  assert.equal(config.model.provider, 'openai-compatible');
  assert.equal(config.knowledge.enabled, true);
  assert.deepEqual(config.knowledgePaths, ['/tmp/support-knowledge.json']);
  assert.equal(config.runtimeStore.provider, 'memory');
  assert.equal(config.dynamoDb.runtimeTable, '');
  for (const profile of ['test', 'uat']) {
    const template = read(`deploy/env/${profile}.env`);
    assert.match(template, /AGENT_MODEL_PROVIDER:=auto/);
    assert.match(template, /ASSISTANT_KNOWLEDGE_ENABLED:=true/);
    assert.match(template, /ASSISTANT_KNOWLEDGE_MODE:=retrieval/);
    assert.match(template, /DYNAMODB_RUNTIME_TABLE:=/);
  }
});

test('deployment launcher and direct config resolve model-key aliases in the same order', () => {
  const config = loadConfig({
    OPENAI_API_KEY: 'openai-alias-key',
    CODEX_API_KEY: 'codex-alias-key'
  });

  assert.equal(config.llm.apiKey, 'openai-alias-key');
  assert.match(
    read('deploy/start.sh'),
    /LLM_API_KEY="\$\{LLM_API_KEY:-\$\{OPENAI_API_KEY:-\$\{CODEX_API_KEY:-\}\}\}"/u
  );
});

test('DynamoDB production storage requires an explicit valid retention period', () => {
  const base = {
    NODE_ENV: 'production',
    AGENT_MODEL_PROVIDER: 'openai-compatible',
    LLM_API_KEY: 'synthetic-test-key',
    KNOWLEDGE_PATH: '/tmp/customer-support-knowledge.json',
    ASSISTANT_RUNTIME_STORE: 'dynamodb',
    DYNAMODB_RUNTIME_TABLE: 'assistant-runtime-test',
    DYNAMODB_REGION: 'us-east-1'
  };
  assert.throws(
    () => assertRuntimeConfigReady(loadConfig(base)),
    error => error.code === 'dynamodb_retention_days_not_configured'
  );
  for (const value of ['0', '-1', '1.5', '36501', 'abc']) {
    assert.throws(
      () => assertRuntimeConfigReady(loadConfig({ ...base, DYNAMODB_RETENTION_DAYS: value })),
      error => error.code === 'dynamodb_retention_days_invalid'
    );
  }
  assert.doesNotThrow(() => assertRuntimeConfigReady(loadConfig({
    ...base,
    DYNAMODB_RETENTION_DAYS: '30'
  })));
});

test('DynamoDB storage requires explicit retention outside production too', () => {
  assert.throws(
    () => assertRuntimeConfigReady(loadConfig({
      NODE_ENV: 'test',
      ASSISTANT_RUNTIME_STORE: 'dynamodb',
      DYNAMODB_RUNTIME_TABLE: 'assistant-runtime-test'
    })),
    error => error.code === 'dynamodb_retention_days_not_configured'
  );
});

test('launcher honors the resolved memory store when a stale DynamoDB table is inherited', () => {
  for (const config of [
    { ASSISTANT_RUNTIME_STORE: 'memory' },
    { ASSISTANT_RUNTIME_STORE: 'MEMORY' },
    { ASSISTANT_RUNTIME_STORE: ' memory ' },
    { ASSISTANT_RUNTIME_STORE: '', AGENT_LOCAL_DEMO_ENABLED: 'true' }
  ]) {
    assert.throws(
      () => execFileSync('sh', ['deploy/start.sh', 'prod'], {
        cwd: packageRoot,
        encoding: 'utf8',
        env: {
          ...process.env,
          APP_ROOT: packageRoot,
          ...config,
          DYNAMODB_RUNTIME_TABLE: 'stale-runtime-table',
          DYNAMODB_RETENTION_DAYS: '',
          NACOS_ENABLED: 'true',
          NACOS_ADDR: '',
          NACOS_SERVER_ADDR: '',
          NACOS_BASE_URL: ''
        }
      }),
      error => error.status === 1
        && /Nacos is enabled but NACOS_SERVER_ADDR\/NACOS_BASE_URL is missing/u.test(error.stderr)
        && !/DYNAMODB_RETENTION_DAYS/u.test(error.stderr)
    );
  }
});

test('production configuration never falls back to bundled example knowledge', () => {
  const productionConfig = loadConfig({
    NODE_ENV: 'production',
    AGENT_PACKAGE_ROOT: packageRoot,
    AGENT_MODEL_PROVIDER: 'openai-compatible',
    LLM_API_KEY: 'synthetic-test-key'
  });

  assert.equal(productionConfig.knowledgePath, '');
  assert.deepEqual(productionConfig.knowledgePaths, []);
  assert.deepEqual(loadConfig({
    NODE_ENV: 'production',
    AGENT_PACKAGE_ROOT: packageRoot,
    KNOWLEDGE_ADDITIONAL_PATHS: '/tmp/customer-support.json'
  }).knowledgePaths, ['/tmp/customer-support.json']);
});

test('enabled system knowledge has a positive default byte cap and rejects unbounded settings', () => {
  const base = {
    ASSISTANT_KNOWLEDGE_MODE: 'system-full',
    ASSISTANT_SYSTEM_KNOWLEDGE_PATH: '/tmp/support-reference.md'
  };
  assert.equal(loadConfig(base).systemKnowledge.maxBytes, 1_048_576);
  assert.throws(
    () => loadConfig({ ...base, ASSISTANT_SYSTEM_KNOWLEDGE_MAX_BYTES: '0' }),
    /assistant_system_knowledge_max_bytes_must_be_positive/u
  );
  assert.equal(loadConfig({
    ...base,
    ASSISTANT_SYSTEM_KNOWLEDGE_MAX_BYTES: '2048'
  }).systemKnowledge.maxBytes, 2048);
});

test('local profile defaults preserve explicit model selection and Compose forwards endpoints', () => {
  const selectedProvider = execFileSync('/bin/sh', [
    '-c', '. "$1"; printf "%s" "$AGENT_MODEL_PROVIDER"',
    'sh',
    path.join(packageRoot, 'deploy/env/local-full.env')
  ], {
    encoding: 'utf8',
    env: { AGENT_MODEL_PROVIDER: 'openai-compatible' }
  });
  assert.equal(selectedProvider, 'openai-compatible');

  const compose = read('docker-compose.yml');
  assert.match(compose, /^\s+LLM_BASE_URL: \$\{LLM_BASE_URL:-\}$/m);
  assert.match(compose, /^\s+ANTHROPIC_BASE_URL: \$\{ANTHROPIC_BASE_URL:-\}$/m);
});

test('production requirements are injected by the host and never bundled as credentials', () => {
  const delivery = readJson('production-manifest.json');
  const envExample = read('.env.example');
  const dockerIgnore = read('.dockerignore');

  assert.equal(delivery.production_requirements.some(item => /host-authenticated identity/i.test(item)), true);
  assert.equal(delivery.production_requirements.some(item => /runtime-injected model credentials/i.test(item)), true);
  assert.equal(delivery.production_requirements.some(item => /organization-specific knowledge/i.test(item)), true);
  assert.match(envExample, /^LLM_API_KEY=$/m);
  assert.match(envExample, /^KNOWLEDGE_PATH=/m);
  assert.match(dockerIgnore, /\.env/);
  assert.match(delivery.secret_policy, /never expose them to browser code/i);
});

test('upload verification preserves local runtime state and blocks credential env files', () => {
  const verification = read('scripts/verify-upload-ready.sh');
  const secretScanner = read('scripts/scan-secrets.sh');
  const launcher = read('deploy/start.sh');

  assert.match(launcher, /\.run\/agent\.env/);
  assert.doesNotMatch(verification, /rm\s+-rf[^\n]*\.(?:tmp|run)/);
  assert.match(verification, /-name '\.agent\.env' -o -name '\.agent\.env\.\*'/);
  assert.match(verification, /-name '\.env\.\*' ! -name '\.env\.example'/);
  assert.match(verification, /Upload-blocking transient files found/);
  assert.match(verification, /scan-secrets\.sh/);
  assert.match(secretScanner, /--hidden --no-ignore/);
  assert.doesNotMatch(secretScanner, /\|\|\s*true/u);
});

test('upload secret scanner distinguishes no matches from scanner failure', () => {
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'support-agent-secret-scan-'));
  const fakeBin = path.join(temporaryDirectory, 'bin');
  const emptyBin = path.join(temporaryDirectory, 'empty-bin');
  const fakeRg = path.join(fakeBin, 'rg');
  const scanner = path.join(packageRoot, 'scripts/scan-secrets.sh');
  fs.mkdirSync(fakeBin);
  fs.mkdirSync(emptyBin);
  try {
    fs.writeFileSync(fakeRg, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    const noMatches = spawnSync('/bin/bash', [scanner, temporaryDirectory], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${fakeBin}:${process.env.PATH || ''}` }
    });
    assert.equal(noMatches.status, 0, noMatches.stderr || noMatches.stdout);

    fs.writeFileSync(fakeRg, '#!/bin/sh\nexit 2\n', { mode: 0o755 });
    const scanFailure = spawnSync('/bin/bash', [scanner, temporaryDirectory], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${fakeBin}:${process.env.PATH || ''}` }
    });
    assert.equal(scanFailure.status, 2);
    assert.match(scanFailure.stderr, /refusing upload readiness/u);

    const missingScanner = spawnSync('/bin/bash', [scanner, temporaryDirectory], {
      encoding: 'utf8',
      env: { ...process.env, PATH: emptyBin }
    });
    assert.equal(missingScanner.status, 2);
    assert.match(missingScanner.stderr, /ripgrep \(rg\) is required/u);
  } finally {
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});

test('upload secret scanner checks ignored files without printing secret values', () => {
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'support-agent-ignored-files-'));
  const scanner = path.join(packageRoot, 'scripts/scan-secrets.sh');
  const fakeSecret = ['ghp_', '12345678901234567890123456789012'].join('');
  const ignoredDirectories = ['dist', '.run', '.tmp'];
  fs.writeFileSync(path.join(temporaryDirectory, '.gitignore'), `${ignoredDirectories.join('/\n')}/\n`);
  for (const directory of ignoredDirectories) {
    const ignoredDirectory = path.join(temporaryDirectory, directory);
    fs.mkdirSync(ignoredDirectory);
    fs.writeFileSync(path.join(ignoredDirectory, 'runtime-config.json'), `${fakeSecret}\n`);
  }

  try {
    const scan = spawnSync('/bin/bash', [scanner, temporaryDirectory], { encoding: 'utf8' });
    const output = `${scan.stdout}${scan.stderr}`;

    assert.equal(scan.status, 1, output);
    for (const directory of ignoredDirectories) {
      assert.ok(output.includes(`${directory}/runtime-config.json`), output);
    }
    assert.doesNotMatch(output, new RegExp(fakeSecret, 'u'));
  } finally {
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});

test('upload secret scanner detects AWS temporary credentials and secret-key assignments', () => {
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'support-agent-aws-secret-scan-'));
  const scanner = path.join(packageRoot, 'scripts/scan-secrets.sh');
  const awsSecretKeyName = ['AWS', 'SECRET_ACCESS_KEY'].join('_');
  const awsSecret = 'synthetic-secret-value-which-is-long-enough';
  const temporaryAccessKey = `ASIA${'A'.repeat(16)}`;
  fs.writeFileSync(path.join(temporaryDirectory, 'credentials.env'), [
    `AWS_ACCESS_KEY_ID=${temporaryAccessKey}`,
    `${awsSecretKeyName}="${awsSecret}"`
  ].join('\n'));

  try {
    const scan = spawnSync('/bin/bash', [scanner, temporaryDirectory], { encoding: 'utf8' });
    const output = `${scan.stdout}${scan.stderr}`;
    assert.equal(scan.status, 1, output);
    assert.match(output, /credentials\.env/u);
    assert.doesNotMatch(output, new RegExp(`${temporaryAccessKey}|${awsSecret}`, 'u'));
  } finally {
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});

test('upload secret scanner detects npm, Stripe, URL-userinfo, and lowercase AWS credentials without leaking values', () => {
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'support-agent-credential-scan-'));
  const safeDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'support-agent-safe-placeholder-'));
  const scanner = path.join(packageRoot, 'scripts/scan-secrets.sh');
  const npmToken = ['npm', 'synthetic', 'auth', 'token', '1234567890'].join('_');
  const stripeSecret = ['sk', 'live', 'syntheticSecret123456789'].join('_');
  const stripeRestricted = ['rk', 'test', 'syntheticRestricted123456789'].join('_');
  const password = 'syntheticUrlPassword123456';
  const credentialUrl = 'https://' + 'service:' + password + '@models.example.test/v1';
  const awsSecret = 'syntheticAwsSecretValueWhichIsLongEnough123';
  fs.writeFileSync(
    path.join(temporaryDirectory, '.npmrc'),
    ['//registry.npmjs.org/:_authToken=', npmToken].join('')
  );
  fs.writeFileSync(path.join(temporaryDirectory, 'provider.env'), [
    'STRIPE_SECRET=' + stripeSecret,
    'STRIPE_RESTRICTED=' + stripeRestricted,
    'MODEL_ENDPOINT=' + credentialUrl,
    'aws_secret_access_key=' + awsSecret
  ].join('\n'));
  fs.writeFileSync(
    path.join(safeDirectory, '.npmrc'),
    '//registry.npmjs.org/:_authToken=${' + 'NPM_TOKEN}'
  );

  try {
    const scan = spawnSync('/bin/bash', [scanner, temporaryDirectory], { encoding: 'utf8' });
    const output = `${scan.stdout}${scan.stderr}`;
    assert.equal(scan.status, 1, output);
    assert.match(output, /\.npmrc/u);
    assert.match(output, /provider\.env/u);
    assert.doesNotMatch(
      output,
      new RegExp([npmToken, stripeSecret, stripeRestricted, password, awsSecret].join('|'), 'u')
    );

    const safeScan = spawnSync('/bin/bash', [scanner, safeDirectory], { encoding: 'utf8' });
    assert.equal(safeScan.status, 0, safeScan.stderr || safeScan.stdout);
  } finally {
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
    fs.rmSync(safeDirectory, { recursive: true, force: true });
  }
});

test('the public API is versioned and transport-neutral', () => {
  const server = read('services/gateway/src/server.mjs');
  const delivery = readJson('production-manifest.json');
  const api = readJson('docs/api/openapi.json');

  assert.deepEqual(delivery.required_routes, [
    'POST /v1/assistant/query',
    'POST /v1/assistant/query-stream',
    'POST /v1/assistant/context-cards'
  ]);
  assert.equal(api.openapi, '3.1.0');
  assert.match(api.info.description, /never expose those credentials in browser code/u);
  assert.match(api.servers[0].description, /loopback-only local demo with fixed demo identity/iu);
  assert.match(api.components.securitySchemes.GatewayBearer.description, /server-side gateway credential only/iu);
  for (const schema of ['Evidence', 'Source', 'Action']) {
    assert.match(api.components.schemas[schema].properties.url.description, /internal\/local\/test hosts/u);
    assert.match(api.components.schemas[schema].properties.url.description, /credential-like path, query, or fragment/u);
  }
  assert.match(
    api.components.schemas.ConversationKnowledge.properties.url.description,
    /public absolute HTTPS URL only.*citation URL checks/iu
  );
  assert.deepEqual(Object.keys(api.paths).sort(), [
    '/v1/assistant/context-cards',
    '/v1/assistant/conversations',
    '/v1/assistant/conversations/{conversationId}',
    '/v1/assistant/query',
    '/v1/assistant/query-stream'
  ]);
  assert.equal('user' in api.components.schemas.SupportQueryRequest.properties, false);
  assert.equal('auth_context' in api.components.schemas.SupportQueryRequest.properties, false);
  assert.match(server, /requestPath === '\/v1' \|\| requestPath\.startsWith\('\/v1\/'\)/);
  assert.doesNotMatch(server, /prod-api|COMPANY_GATEWAY_PREFIX/iu);
});

test('deployment image stays stateless, non-root, and limited to the agent package', () => {
  for (const relativePath of ['services/gateway/Dockerfile', 'deploy/Dockerfile']) {
    const dockerfile = read(relativePath);
    assert.match(dockerfile, /FROM node:/);
    assert.match(dockerfile, /USER node/);
    assert.match(dockerfile, /EXPOSE 19950/);
    assert.match(dockerfile, /COPY .*services\/gateway\/src/);
    assert.match(dockerfile, /COPY .*knowledge/);
    assert.match(dockerfile, /COPY .*docs\/api\/openapi\.json/);
    assert.match(dockerfile, /COPY .*backfill-dynamodb-retention\.mjs/);
    assert.doesNotMatch(dockerfile, /COPY .*deploy\/env/);
    assert.doesNotMatch(dockerfile, /docker[.]sock|argocd|kubectl|helm/i);
  }
  assert.match(read('.dockerignore'), /\*\*\/deploy\/env\/\*\.env/u);
  assert.match(read('deploy/start.sh'), /local-full/);
});
