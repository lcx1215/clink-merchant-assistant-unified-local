import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requiredFiles = [
  'services/gateway/src/server.mjs',
  'services/gateway/src/runtime/localRuntimeStore.mjs',
  'services/gateway/src/security/localDemoAuth.mjs',
  'integrations/dashboard/merchant-portal/package.json',
  'integrations/dashboard/merchant-portal/apps/web-antd/src/api/assistant-support.ts',
  'integrations/dashboard/merchant-portal/apps/web-antd/src/components/assistant-support/src/merchant-portal-host.ts',
  'integrations/dashboard/merchant-portal/apps/web-antd/vite.config.mts',
  'integrations/dashboard/merchant-portal/pnpm-lock.yaml',
  'knowledge/payments-support.json',
  'knowledge/clink-active-skills.json',
  'knowledge/clink-integ-skills.json',
  'knowledge/clink-official-docs.json',
  'knowledge/clink-official-docs.llms-full.meta.json',
  'knowledge/clink-official-docs.llms-full.txt',
  'knowledge/clink-payment-skills.json',
  'deploy/env/local-full.env',
  'production-manifest.json'
];

const failures = [];
for (const relative of requiredFiles) {
  if (!fs.existsSync(path.join(root, relative))) failures.push(`missing:${relative}`);
}

for (const relative of requiredFiles.filter(file => file.endsWith('.json'))) {
  try {
    JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
  } catch (error) {
    failures.push(`invalid_json:${relative}:${error.message}`);
  }
}

const vite = read('integrations/dashboard/merchant-portal/apps/web-antd/vite.config.mts');
assertIncludes(vite, "'/prod-api/customer-support-agent'", 'assistant_proxy_missing');
assertIncludes(vite, "'http://127.0.0.1:19950'", 'assistant_loopback_proxy_missing');
if (/['"]\/prod-api['"]\s*:/u.test(vite)) {
  failures.push('general_prod_api_proxy_must_not_target_agent');
}
const manifest = JSON.parse(read('production-manifest.json'));
assertIncludes(JSON.stringify(manifest.contains), 'integrations/dashboard/merchant-portal/', 'manifest_dashboard_missing');
assertIncludes(JSON.stringify(manifest.contains), 'knowledge/', 'manifest_knowledge_missing');
const localEnv = read('deploy/env/local-full.env');
for (const line of ['AGENT_LOCAL_DEMO_ENABLED=true', 'ASSISTANT_KNOWLEDGE_ENABLED=true', 'NACOS_ENABLED=false']) {
  assertIncludes(localEnv, line, `local_env_missing:${line}`);
}

const forbidden = /(?:AKIA[0-9A-Z]{16}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\bsk-[A-Za-z0-9_-]{12,}\b)/;
for (const relative of [
  'deploy/env/local-full.env',
  'services/gateway/src',
  'knowledge',
  'integrations/dashboard/merchant-portal/apps/web-antd'
]) {
  const absolute = path.join(root, relative);
  const files = fs.statSync(absolute).isDirectory() ? walk(absolute) : [absolute];
  for (const file of files) {
    if (forbidden.test(fs.readFileSync(file, 'utf8'))) failures.push(`forbidden_secret_pattern:${path.relative(root, file)}`);
  }
}

const dashboardRoot = path.join(root, 'integrations/dashboard/merchant-portal');
for (const directory of walkDirectories(dashboardRoot)) {
  if (['.git', 'dist'].includes(path.basename(directory))) {
    failures.push(`generated_or_nested_repo:${path.relative(root, directory)}`);
  }
}

if (failures.length > 0) {
  console.error(JSON.stringify({ ok: false, failures }, null, 2));
  process.exit(1);
}

console.log(JSON.stringify({
  ok: true,
  profile: 'local-full',
  dashboard_files: walk(dashboardRoot).length,
  knowledge_files: walk(path.join(root, 'knowledge')).length,
  runtime: 'local-memory + local-knowledge + bundled knowledge',
  external_dependencies: ['company identity', 'DynamoDB', 'Nacos', 'remote model'].map(name => ({ name, required: false }))
}, null, 2));

function read(relative) {
  return fs.readFileSync(path.join(root, relative), 'utf8');
}

function assertIncludes(value, expected, code) {
  if (!String(value).includes(expected)) failures.push(code);
}

function walk(directory) {
  if (!fs.existsSync(directory)) return [];
  const entries = fs.readdirSync(directory, { withFileTypes: true });
  return entries.flatMap(entry => {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory() && ['.git', 'dist', 'node_modules'].includes(entry.name)) return [];
    return entry.isDirectory() ? walk(absolute) : [absolute];
  });
}

function walkDirectories(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    if (!entry.isDirectory()) return [];
    const absolute = path.join(directory, entry.name);
    if (entry.name === 'node_modules') return [];
    return [absolute, ...walkDirectories(absolute)];
  });
}
