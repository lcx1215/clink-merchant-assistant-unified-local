import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const packageRoot = path.resolve(import.meta.dirname, '../../..');

function read(relativePath) {
  return fs.readFileSync(path.join(packageRoot, relativePath), 'utf8');
}

function readJson(relativePath) {
  return JSON.parse(read(relativePath));
}

function collectFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFiles(file));
    } else if (entry.isFile()) {
      files.push(file);
    }
  }
  return files;
}

function isMarkdownFile(file) {
  return ['.md', '.mdx', '.markdown'].includes(path.extname(file).toLowerCase());
}

function collectNonMarkdownFiles(dir) {
  return collectFiles(dir).filter(file => !isMarkdownFile(file));
}

function relativeSortedFiles(rootDir, files) {
  return files
    .map(file => path.relative(rootDir, file))
    .sort();
}

test('Agent repository includes the bundled local delivery tree without generated assets', () => {
  const deployRoot = path.join(packageRoot, 'deploy');
  assert.deepEqual(
    relativeSortedFiles(deployRoot, collectNonMarkdownFiles(deployRoot)),
    ['Dockerfile', 'env/local-full.env', 'env/test.env', 'env/uat.env', 'start.sh']
  );

  const dashboardRoot = path.join(packageRoot, 'integrations/dashboard/merchant-portal');
  assert.equal(fs.existsSync(path.join(dashboardRoot, 'package.json')), true);
  assert.equal(fs.existsSync(path.join(dashboardRoot, 'apps/web-antd/src/api/assistant-support.ts')), true);
  assert.equal(fs.existsSync(path.join(dashboardRoot, '.git')), false);
  assert.equal(fs.existsSync(path.join(dashboardRoot, 'node_modules')), false);
  assert.equal(fs.existsSync(path.join(dashboardRoot, 'apps/web-antd/dist')), false);

  const deploySources = `${read('deploy/Dockerfile')}\n${read('deploy/start.sh')}`;
  assert.doesNotMatch(
    deploySources,
    /\b(?:argocd|helm|kubectl|kustomize)\b|docker[.]sock/i
  );
});

test('Agent definitions use plain company-support guidance without handoff state', () => {
  const agentRoot = path.join(packageRoot, 'config/agents');
  const agentFiles = collectFiles(agentRoot).sort();
  const agentText = agentFiles.map(file => fs.readFileSync(file, 'utf8')).join('\n');
  const assistant = readJson('config/agents/clinkbill-assistant.agent.json');
  const triage = readJson('config/agents/support-triage.agent.json');
  const billing = readJson('config/agents/billing-resolution.agent.json');

  assert.equal(fs.existsSync(path.join(packageRoot, 'config/routing.example.json')), false);
  assert.doesNotMatch(
    agentText,
    /\b(?:human[-_ ]required|human_queue|human_handoff|risk_handoff|needs_handoff|handoff_policy|handoff_when)\b|suggest_or_create_human_handoff/i
  );
  assert.deepEqual(assistant.outputs, [
    'reply',
    'confidence',
    'confidence_label',
    'evidence',
    'actions'
  ]);
  assert.equal(assistant.flow.includes('suggest_company_support_in_reply_when_needed'), true);
  assert.equal(Array.isArray(assistant.safety.suggest_company_support_when), true);
  assert.equal(triage.routes.chargeback_or_fraud, 'risk_guidance');
  assert.equal(Array.isArray(triage.support_guidance.company_support_recommended_intents), true);
  assert.equal(Array.isArray(billing.safety.suggest_company_support_when), true);
});

test('runtime route contract keeps only the platform-owned company gateway prefix', () => {
  const server = read('services/gateway/src/server.mjs');
  const config = read('services/gateway/src/config.mjs');
  const launcher = read('deploy/start.sh');
  const manifest = readJson('production-manifest.json');
  const routeContract = manifest.local_unified_profile.route_contract;

  assert.match(server, /const COMPANY_GATEWAY_PREFIX = '\/prod-api\/customer-support-agent'/);
  assert.match(server, /requestPath\.startsWith\(`\$\{COMPANY_GATEWAY_PREFIX\}\/`\)/);
  assert.match(server, /stripApiVersion\(requestPath\.slice\(COMPANY_GATEWAY_PREFIX\.length\) \|\| '\/'\)/);
  assert.match(config, /serviceName:\s*env\.AGENT_SERVICE_NAME\s*\|\|\s*'customer-support-agent-gateway'/);
  assert.match(config, /port:\s*number\(env\.AGENT_SERVICE_PORT,\s*19950\)/);
  assert.match(launcher, /export AGENT_SERVICE_NAME="customer-support-agent-gateway"/);
  assert.match(launcher, /export AGENT_SERVICE_PORT=19950/);
  assert.match(routeContract, /\/prod-api\/customer-support-agent\/\*\*/);
  assert.match(routeContract, /lb:\/\/customer-support-agent-gateway/);
  assert.match(routeContract, /no StripPrefix/);
  assert.match(manifest.deployment_boundary, /platform-owned controlled systems/i);
  assert.doesNotMatch(
    `${server}\n${config}\n${launcher}\n${JSON.stringify(manifest)}`,
    /clink-gateway\.yml|Nacos DataId|spring:\s*\n\s*cloud:\s*\n\s*gateway:|kubectl|argocd/i
  );
});

test('runtime environment manifest and local compose expose the actual required inputs', () => {
  const manifest = readJson('production-manifest.json');
  const requiredEnvironment = manifest.required_environment.join('\n');
  const envExample = read('.env.example');
  const compose = read('docker-compose.yml');
  const launcher = read('deploy/start.sh');
  const config = read('services/gateway/src/config.mjs');

  assert.match(requiredEnvironment, /ENV_NAME/);
  assert.doesNotMatch(requiredEnvironment, /LLM_API_KEY|AWS_REGION|COMPANY_IDENTITY_BASE_URL|NACOS_SERVER_ADDR/);
  assert.match(envExample, /^COMPANY_IDENTITY_BASE_URL=$/m);
  assert.match(envExample, /^LLM_BASE_URL=$/m);
  assert.match(envExample, /^LLM_API_STYLE=responses$/m);
  assert.match(compose, /COMPANY_IDENTITY_BASE_URL:\s*\$\{COMPANY_IDENTITY_BASE_URL:-\}/);
  assert.match(compose, /CODEX_API_KEY:\s*\$\{CODEX_API_KEY:-\}/);
  assert.match(compose, /OPENAI_API_KEY:\s*\$\{OPENAI_API_KEY:-\}/);
  assert.match(compose, /DYNAMODB_REGION:\s*\$\{DYNAMODB_REGION:-\}/);
  assert.match(compose, /AWS_DEFAULT_REGION:\s*\$\{AWS_DEFAULT_REGION:-\}/);
  assert.match(compose, /NACOS_BASE_URL:\s*\$\{NACOS_BASE_URL:-\}/);
  assert.match(compose, /POD_IP:\s*\$\{POD_IP:-\}/);
  assert.match(compose, /ENV_NAME:\s*\$\{ENV_NAME:-local\}/);
  assert.match(compose, /NODE_ENV:\s*\$\{NODE_ENV:-development\}/);
  assert.match(compose, /AGENT_LOCAL_DEMO_ENABLED:\s*\$\{AGENT_LOCAL_DEMO_ENABLED:-true\}/);
  assert.match(compose, /AGENT_MODEL_PROVIDER:\s*\$\{AGENT_MODEL_PROVIDER:-local-knowledge\}/);
  assert.match(compose, /ASSISTANT_KNOWLEDGE_MODE:\s*\$\{ASSISTANT_KNOWLEDGE_MODE:-system-full\}/);
  assert.match(envExample, /^LLM_MODEL=gpt-5\.6-terra$/m);
  assert.match(launcher, /export LLM_MODEL=.*gpt-5\.6-terra/);
  assert.match(config, /env\.LLM_MODEL \|\| env\.CODEX_MODEL \|\| 'gpt-5\.6-terra'/);
  assert.doesNotMatch(compose, /^\s+LLM_BASE_URL:/m);
  assert.doesNotMatch(compose, /^\s+LLM_API_STYLE:/m);
});

test('identity and feature access adapters remain fail-closed behind company startup wiring', () => {
  const config = read('services/gateway/src/config.mjs');
  const featureAccess = read('services/gateway/src/security/companyFeatureAccessResolver.mjs');
  const gatewayAuth = read('services/gateway/src/security/gatewayAuth.mjs');
  const server = read('services/gateway/src/server.mjs');
  const manifest = readJson('production-manifest.json');
  const checkScript = read('scripts/check-java-gateway-contract.mjs');

  assert.match(config, /baseUrl:\s*env\.COMPANY_IDENTITY_BASE_URL\s*\|\|\s*''/);
  assert.match(featureAccess, /const CUSTOMER_SUPPORT_ACCESS_PATH = '\/platform\/customer-support-agent\/enabled'/);
  assert.match(server, /if \(!isCompanyIdentityBaseUrl\(identityConfig\.baseUrl\)\) return null/);
  assert.match(server, /throw runtimeConfigError\('identity_resolver_not_configured'\)/);
  assert.match(gatewayAuth, /company_gateway_login_headers_missing/);
  assert.match(gatewayAuth, /identity_unavailable/);
  assert.match(gatewayAuth, /customer_support_agent_not_enabled/);
  assert.match(gatewayAuth, /customer_support_access_unavailable/);
  assert.match(
    manifest.local_unified_profile.identity_boundary,
    /\/platform\/customer-support-agent\/enabled/
  );
  assert.doesNotMatch(
    `${config}\n${featureAccess}\n${gatewayAuth}\n${server}\n${JSON.stringify(manifest)}`,
    /approved internal identity service|approved internal identity origin|Trusted business identity \| Done locally/i
  );
  assert.doesNotMatch(checkScript, /read\(['"]services\/gateway\/src\/security\/companyIdentityResolver/);
  assert.doesNotMatch(checkScript, /assert\.match\(identityResolver/);
});

test('company launcher locks service identity and port after loading local agent env', () => {
  const launcher = read('deploy/start.sh');
  const envLoadIndex = launcher.indexOf('. "$env_file"');

  assert.notEqual(envLoadIndex, -1);
  assert.equal(
    launcher.indexOf('env_file="./.run/agent.env"') < launcher.indexOf('env_file="./.agent.env"'),
    true
  );
  for (const fixedExport of [
    'export PORT=19950',
    'export AGENT_SERVICE_NAME="customer-support-agent-gateway"',
    'export AGENT_SERVICE_PORT=19950',
    'export NACOS_SERVICE_NAME="customer-support-agent-gateway"',
    'export NACOS_PORT=19950'
  ]) {
    assert.equal(
      launcher.lastIndexOf(fixedExport) > envLoadIndex,
      true,
      `${fixedExport} must be applied after the local agent env file`
    );
  }

  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'clink-agent-launcher-'));
  const fakeBin = path.join(tempRoot, 'bin');
  fs.mkdirSync(fakeBin);
  fs.mkdirSync(path.join(tempRoot, '.run'));
  fs.writeFileSync(path.join(tempRoot, '.run/agent.env'), [
    'CODEX_API_KEY=fixture-model-key',
    'PORT=18888',
    'AGENT_SERVICE_NAME=wrong-service',
    'AGENT_SERVICE_PORT=18888',
    'NACOS_SERVICE_NAME=wrong-nacos-service',
    'NACOS_PORT=17777',
    ''
  ].join('\n'));
  fs.writeFileSync(path.join(fakeBin, 'node'), [
    '#!/bin/sh',
    'env | sort | grep -E "^(AGENT_SERVICE_NAME|AGENT_SERVICE_PORT|LLM_API_KEY|NACOS_PORT|NACOS_SERVICE_NAME|PORT)="',
    ''
  ].join('\n'), { mode: 0o755 });

  try {
    const result = spawnSync('sh', [path.join(packageRoot, 'deploy/start.sh'), 'test'], {
      cwd: tempRoot,
      env: {
        ...process.env,
        APP_ROOT: tempRoot,
        PATH: `${fakeBin}:${process.env.PATH || ''}`,
        NACOS_ENABLED: 'false'
      },
      encoding: 'utf8'
    });

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /AGENT_SERVICE_NAME=customer-support-agent-gateway/);
    assert.match(result.stdout, /AGENT_SERVICE_PORT=19950/);
    assert.match(result.stdout, /NACOS_SERVICE_NAME=customer-support-agent-gateway/);
    assert.match(result.stdout, /NACOS_PORT=19950/);
    assert.match(result.stdout, /PORT=19950/);
    assert.match(result.stdout, /LLM_API_KEY=fixture-model-key/);
    assert.doesNotMatch(result.stdout, /wrong-service|18888|17777/);
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('company launcher loads checked-in non-secret defaults before local secret overrides', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'clink-agent-env-defaults-'));
  const fakeBin = path.join(tempRoot, 'bin');
  fs.mkdirSync(fakeBin);
  fs.mkdirSync(path.join(tempRoot, 'deploy/env'), { recursive: true });
  fs.mkdirSync(path.join(tempRoot, '.run'));
  fs.writeFileSync(path.join(tempRoot, 'deploy/env/test.env'), [
    ': "${AWS_REGION:=us-west-2}"',
    ': "${DYNAMODB_RUNTIME_TABLE:=test_clink_merchant_assistant_runtime}"',
    ''
  ].join('\n'));
  fs.writeFileSync(path.join(tempRoot, '.run/agent.env'), [
    'CODEX_API_KEY=run-override-key',
    ''
  ].join('\n'));
  fs.writeFileSync(path.join(fakeBin, 'node'), [
    '#!/bin/sh',
    'printf "LLM_API_KEY=%s\\nAWS_REGION=%s\\nDYNAMODB_RUNTIME_TABLE=%s\\n" "$LLM_API_KEY" "$AWS_REGION" "$DYNAMODB_RUNTIME_TABLE"',
    ''
  ].join('\n'), { mode: 0o755 });

  try {
    const result = spawnSync('sh', [path.join(packageRoot, 'deploy/start.sh'), 'test'], {
      cwd: tempRoot,
      env: {
        PATH: `${fakeBin}:${process.env.PATH || ''}`,
        APP_ROOT: tempRoot,
        NACOS_ENABLED: 'false'
      },
      encoding: 'utf8'
    });

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /LLM_API_KEY=run-override-key/);
    assert.match(result.stdout, /AWS_REGION=us-west-2/);
    assert.match(result.stdout, /DYNAMODB_RUNTIME_TABLE=test_clink_merchant_assistant_runtime/);
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('company launcher maps supported model key inputs into LLM_API_KEY', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'clink-agent-key-'));
  const fakeBin = path.join(tempRoot, 'bin');
  fs.mkdirSync(fakeBin);
  fs.writeFileSync(path.join(fakeBin, 'node'), [
    '#!/bin/sh',
    'printf "LLM_API_KEY=%s\\n" "$LLM_API_KEY"',
    ''
  ].join('\n'), { mode: 0o755 });

  try {
    for (const [name, env, expected] of [
      ['llm-first', { LLM_API_KEY: 'llm-key', CODEX_API_KEY: 'codex-key', OPENAI_API_KEY: 'openai-key' }, 'llm-key'],
      ['codex-fallback', { CODEX_API_KEY: 'codex-key', OPENAI_API_KEY: 'openai-key' }, 'codex-key'],
      ['openai-fallback', { OPENAI_API_KEY: 'openai-key' }, 'openai-key']
    ]) {
      const result = spawnSync('sh', [path.join(packageRoot, 'deploy/start.sh'), 'test'], {
        cwd: tempRoot,
        env: {
          PATH: `${fakeBin}:${process.env.PATH || ''}`,
          APP_ROOT: tempRoot,
          NACOS_ENABLED: 'false',
          ...env
        },
        encoding: 'utf8'
      });

      assert.equal(result.status, 0, `${name}: ${result.stderr}`);
      assert.equal(result.stdout.trim(), `LLM_API_KEY=${expected}`);
    }
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('company launcher defaults environment DynamoDB runtime tables', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'clink-agent-dynamodb-table-'));
  const fakeBin = path.join(tempRoot, 'bin');
  fs.mkdirSync(fakeBin);
  fs.writeFileSync(path.join(fakeBin, 'node'), [
    '#!/bin/sh',
    'printf "ENV_NAME=%s\\nDYNAMODB_RUNTIME_TABLE=%s\\n" "$ENV_NAME" "$DYNAMODB_RUNTIME_TABLE"',
    ''
  ].join('\n'), { mode: 0o755 });

  try {
    for (const [environment, expectedTable] of [
      ['test', 'test_clink_merchant_assistant_runtime'],
      ['uat', 'uat_clink_merchant_assistant_runtime'],
      ['prod', 'prod_clink_merchant_assistant_runtime']
    ]) {
      const result = spawnSync('sh', [path.join(packageRoot, 'deploy/start.sh'), environment], {
        cwd: tempRoot,
        env: {
          PATH: `${fakeBin}:${process.env.PATH || ''}`,
          APP_ROOT: tempRoot,
          NACOS_ENABLED: 'false'
        },
        encoding: 'utf8'
      });

      assert.equal(result.status, 0, `${environment}: ${result.stderr}`);
      assert.match(result.stdout, new RegExp(`ENV_NAME=${environment}`));
      assert.match(result.stdout, new RegExp(`DYNAMODB_RUNTIME_TABLE=${expectedTable}`));
    }

    const overrideResult = spawnSync('sh', [path.join(packageRoot, 'deploy/start.sh'), 'test'], {
      cwd: tempRoot,
      env: {
        PATH: `${fakeBin}:${process.env.PATH || ''}`,
        APP_ROOT: tempRoot,
        NACOS_ENABLED: 'false',
        DYNAMODB_RUNTIME_TABLE: 'custom_runtime_table'
      },
      encoding: 'utf8'
    });

    assert.equal(overrideResult.status, 0, overrideResult.stderr);
    assert.match(overrideResult.stdout, /DYNAMODB_RUNTIME_TABLE=custom_runtime_table/);
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('company launcher keeps Nacos and external services opt-in', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'clink-agent-nacos-config-'));
  const fakeBin = path.join(tempRoot, 'bin');
  fs.mkdirSync(fakeBin);
  fs.mkdirSync(path.join(tempRoot, 'deploy/env'), { recursive: true });
  fs.copyFileSync(
    path.join(packageRoot, 'deploy/env/local-full.env'),
    path.join(tempRoot, 'deploy/env/local-full.env')
  );
  fs.writeFileSync(path.join(fakeBin, 'hostname'), '#!/bin/sh\nprintf "127.0.0.1 10.44.0.9\\n"\n', { mode: 0o755 });
  fs.writeFileSync(path.join(fakeBin, 'node'), [
    '#!/bin/sh',
    'env | sort | grep -E "^(AGENT_LOCAL_DEMO_ENABLED|K8S_LANGUAGE|NACOS_ADDR|NACOS_CONFIG_GROUP|NACOS_CONFIG_NAMESPACE|NACOS_DISCOVERY_GROUP|NACOS_DISCOVERY_NAMESPACE|NACOS_ENABLED|NACOS_GROUP|NACOS_IP|NACOS_NAMESPACE|NACOS_PASSWORD|NACOS_PORT|NACOS_SERVER_ADDR|NACOS_SERVICE_NAME|NACOS_SSL|NACOS_USERNAME|PROFILE)="',
    ''
  ].join('\n'), { mode: 0o755 });

  try {
    const k8sResult = spawnSync('sh', [path.join(packageRoot, 'deploy/start.sh'), 'local'], {
      cwd: tempRoot,
      env: {
        PATH: `${fakeBin}:${process.env.PATH || ''}`,
        APP_ROOT: tempRoot,
        K8S_SERVICE: 'clink-merchant-assistant-test'
      },
      encoding: 'utf8'
    });

    assert.equal(k8sResult.status, 0, k8sResult.stderr);
    assert.match(k8sResult.stdout, /K8S_LANGUAGE=nodejs/);
    assert.match(k8sResult.stdout, /PROFILE=local-full/);
    assert.match(k8sResult.stdout, /NACOS_ENABLED=false/);
    assert.match(k8sResult.stdout, /AGENT_LOCAL_DEMO_ENABLED=true/);
    assert.doesNotMatch(k8sResult.stdout, /NACOS_IP=10\.44\.0\.9/);
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('Docker build definitions remain stateless and non-root', () => {
  for (const relativePath of ['services/gateway/Dockerfile', 'deploy/Dockerfile']) {
    const dockerfile = read(relativePath);
    assert.match(dockerfile, /FROM node:20-alpine/);
    assert.match(dockerfile, /USER node/);
    assert.match(dockerfile, /EXPOSE 19950/);
    assert.match(dockerfile, /COPY .*services\/gateway\/src/);
    assert.match(dockerfile, /COPY .*knowledge/);
    assert.match(dockerfile, /COPY .*deploy\/env/);
    assert.doesNotMatch(
      dockerfile,
      /\bVOLUME\b|sqlite|\.db\b|deploy\/(?:k8s|argocd)|kubectl|helm|docker[.]sock|COPY\s+\.\s/i
    );
  }

  const dockerIgnore = read('.dockerignore');
  assert.match(dockerIgnore, /\.env/);
  assert.match(dockerIgnore, /node_modules/);
  assert.match(dockerIgnore, /\.tmp/);
  assert.match(dockerIgnore, /\*\.key/);
});

test('production manifest describes the unified local delivery tree and production boundary', () => {
  const manifest = readJson('production-manifest.json');

  assert.equal(Object.hasOwn(manifest.contains || {}, 'dashboard_frontend_source'), true);
  assert.equal(Object.hasOwn(manifest.contains || {}, 'dashboard_integration_contract'), true);
  assert.equal(manifest.contains.agent_source, 'services/gateway/');
  assert.equal(manifest.contains.knowledge, 'knowledge/');
  assert.equal(manifest.contains.company_start_script, 'deploy/start.sh');
  assert.equal(manifest.contains.code_side_env_defaults, 'deploy/env/');
  assert.deepEqual(manifest.deploy_entrypoints, [
    'deploy/start.sh',
    'deploy/env/local-full.env',
    'deploy/env/test.env',
    'deploy/env/uat.env'
  ]);
  assert.match(manifest.local_unified_profile.runtime_store, /process-local|in-memory|DynamoDB/i);
  assert.match(manifest.local_unified_profile.knowledge_store, /Bundled Clink support knowledge/i);
  assert.match(manifest.deployment_boundary, /platform-owned controlled systems|platform/i);
  assert.match(manifest.deployment_boundary, /controlled systems|platform/i);
});

test('Postman assets cover all Agent endpoints without stored credentials', () => {
  const collectionText = read('verification/postman/clink-agent-gateway.postman_collection.json');
  const environmentText = read('verification/postman/clink-agent-test.postman_environment.json');

  for (const endpoint of [
    'context-cards',
    'query',
    'query-stream',
    'conversations?limit=20',
    'conversations/{{conversation_id}}'
  ]) {
    assert.ok(
      collectionText.includes(endpoint),
      `Postman collection is missing ${endpoint}`
    );
  }
  for (const field of [
    'created_at',
    'has_more',
    'next_cursor',
    'updated_at',
    'turn_count',
    'summary'
  ]) {
    assert.match(collectionText, new RegExp(field));
  }
  assert.match(collectionText, /Authorization/);
  assert.match(collectionText, /ClientID/);
  assert.match(collectionText, /company_gateway_login_headers_missing/);
  assert.doesNotMatch(
    `${collectionText}\n${environmentText}`,
    /Bearer\s+[A-Za-z0-9._-]{12,}|sk-[A-Za-z0-9_-]+|AKIA[A-Z0-9]+/
  );
});

test('Java gateway handoff carries no runtime assets or retired BFF mechanisms', () => {
  const deliveryRoot = path.join(packageRoot, 'integrations/java-gateway');
  const files = relativeSortedFiles(deliveryRoot, collectNonMarkdownFiles(deliveryRoot));
  const runtimeContract = [
    read('services/gateway/src/server.mjs'),
    read('services/gateway/src/config.mjs'),
    JSON.stringify(readJson('production-manifest.json'))
  ].join('\n');

  assert.deepEqual(files, []);
  assert.match(runtimeContract, /\/prod-api\/customer-support-agent/);
  assert.match(runtimeContract, /customer-support-agent-gateway/);
  assert.match(runtimeContract, /19950/);
  assert.doesNotMatch(runtimeContract, /CustomerSupportAgentGatewayController|X-Agent-BFF/i);
});

test('release verification keeps local-only proving gates', () => {
  const packageJson = readJson('package.json');
  const releaseGate = read('scripts/verify-release.sh');
  const uploadGate = read('scripts/verify-upload-ready.sh');
  const lightweightGate = read('scripts/check-lightweight-push-candidate.mjs');
  const internalVerifier = read('scripts/verify-internal-agent-topology.mjs');
  const smoke = read('scripts/smoke-customer-support-agent-gateway.mjs');

  assert.equal(packageJson.scripts['check:lightweight'], 'node scripts/check-lightweight-push-candidate.mjs');
  assert.match(packageJson.scripts['build:test'], /check:node/);
  assert.match(packageJson.scripts['build:test'], /npm test/);
  assert.match(releaseGate, /check-portable/);
  assert.match(releaseGate, /check-java-gateway/);
  assert.match(releaseGate, /verify:full-local/);
  assert.match(releaseGate, /verify:internal/);
  assert.match(uploadGate, /check-lightweight-push-candidate/);
  assert.match(uploadGate, /--range/);
  assert.match(lightweightGate, /Markdown is local-only/);
  assert.match(lightweightGate, /AGENTS\.md/);
  assert.match(lightweightGate, /README\.md/);
  assert.match(lightweightGate, /clink-official-docs\.llms-full\.txt/);
  assert.match(lightweightGate, /eval-skill-answer-quality\.mjs/);
  assert.match(lightweightGate, /--range/);
  assert.match(lightweightGate, /services\/gateway\/package-lock\.json/);
  assert.match(lightweightGate, /Retired or heavy path may only be deleted/);
  assert.match(lightweightGate, /maxFileBytes = 750 \* 1024/);
  assert.match(lightweightGate, /maxTotalBytes = 1000 \* 1024/);
  assert.match(lightweightGate, /integrations\/dashboard\//);
  assert.match(internalVerifier, /external_network:\s*false/);
  assert.match(smoke, /COMPANY_GATEWAY_SMOKE_AUTHORIZATION/);
  assert.match(smoke, /COMPANY_GATEWAY_SMOKE_CLIENT_ID/);
  assert.match(smoke, /missing_login_headers/);
  assert.doesNotMatch(smoke, /hmac|signature|nonce|body-sha256/i);
});

test('DynamoDB runtime uses atomic interaction storage and scoped queries', () => {
  const server = read('services/gateway/src/server.mjs');
  const runtimeStore = read('services/gateway/src/runtime/dynamodbRuntimeStore.mjs');

  assert.match(server, /atomic_interaction_store_not_configured/);
  assert.match(server, /runtime\.interactions\.reserve/);
  assert.match(server, /runtime\.interactions\.record/);
  assert.doesNotMatch(
    server,
    /runtime\.conversations\.recordTurn\(input\)[\s\S]{0,240}runtime\.events\.record/
  );
  assert.match(runtimeStore, /TransactWriteItemsCommand/);
  assert.match(runtimeStore, /queryScoped/);
  assert.doesNotMatch(runtimeStore, /sqlite/i);
});

test('public HTTP surface keeps three POST routes plus scoped conversation history reads', () => {
  const server = read('services/gateway/src/server.mjs');

  assert.match(server, /const COMPANY_GATEWAY_PREFIX = '\/prod-api\/customer-support-agent'/);
  for (const route of [
    "{ method: 'POST', path: '/assistant/context-cards' }",
    "{ method: 'POST', path: '/assistant/query' }",
    "{ method: 'POST', path: '/assistant/query-stream' }"
  ]) {
    assert.match(server, new RegExp(route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  assert.match(server, /normalizedMethod === 'GET' && isConversationHistoryRoute\(routePath\)/);
  assert.match(server, /routePath === '\/assistant\/conversations'/);
  assert.match(server, /const detailPrefix = '\/assistant\/conversations\/'/);
  assert.doesNotMatch(server, /routePath === '\/assistant\/events'/);
  assert.doesNotMatch(server, /routePath === '\/assistant\/handoff'/);
  assert.doesNotMatch(server, /routePath === '\/assistant\/runs'/);
  assert.doesNotMatch(server, /\/agent-api|X-Agent-BFF/i);
});
