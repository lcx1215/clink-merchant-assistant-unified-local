import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateLiteralAssignments } from './env-profile-verifier.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requiredFiles = [
  'services/gateway/src/server.mjs',
  'services/gateway/src/runtime/localRuntimeStore.mjs',
  'config/agents/customer-support.agent.json',
  'integrations/web-widget/index.html',
  'integrations/web-widget/support-agent-widget.js',
  'integrations/web-widget/serve.mjs',
  'knowledge/support-knowledge.example.json',
  'deploy/env/local-full.env',
  'production-manifest.json'
];
const failures = [];
const brandPattern = new RegExp('cl' + 'ink', 'iu');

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

const localEnv = read('deploy/env/local-full.env');
for (const failure of validateLiteralAssignments(localEnv, {
  AGENT_LOCAL_DEMO_ENABLED: 'true',
  ASSISTANT_KNOWLEDGE_ENABLED: 'true',
  ASSISTANT_KNOWLEDGE_MODE: 'retrieval',
  ASSISTANT_SKILLS_ENABLED: 'false',
  ASSISTANT_SYSTEM_KNOWLEDGE_ENABLED: 'false',
  NACOS_ENABLED: 'false'
})) {
  failures.push(failure);
}

const manifest = JSON.parse(read('production-manifest.json'));
for (const relative of [
  'services/gateway/',
  'integrations/web-widget/',
  'knowledge/'
]) {
  if (!JSON.stringify(manifest.contains).includes(relative)) {
    failures.push(`manifest_path_missing:${relative}`);
  }
}

const forbiddenSecret = /(?:AKIA[0-9A-Z]{16}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\bsk-[A-Za-z0-9_-]{12,}\b)/;
for (const relative of [
  'deploy/env/local-full.env',
  'services/gateway/src',
  'knowledge',
  'config/agents',
  'integrations/web-widget'
]) {
  for (const file of filesUnder(path.join(root, relative))) {
    if (forbiddenSecret.test(fs.readFileSync(file, 'utf8'))) {
      failures.push(`forbidden_secret_pattern:${path.relative(root, file)}`);
    }
  }
}

for (const file of walk(root)) {
  const relative = path.relative(root, file);
  if (brandPattern.test(relative)) failures.push(`brand_residue_path:${relative}`);
  if (/\.(?:png|jpe?g|gif|ico|pdf|zip|gz|woff2?)$/iu.test(file)) continue;
  if (brandPattern.test(fs.readFileSync(file, 'utf8'))) {
    failures.push(`brand_residue_content:${relative}`);
  }
}

if (failures.length > 0) {
  console.error(JSON.stringify({ ok: false, failures }, null, 2));
  process.exit(1);
}

console.log(JSON.stringify({
  ok: true,
  profile: 'local-full',
  runtime: 'local-memory + configured knowledge',
  required_external_services: [],
  local_identity: 'fixed demo scope',
  knowledge_files: walk(path.join(root, 'knowledge')).length
}, null, 2));

function read(relative) {
  return fs.readFileSync(path.join(root, relative), 'utf8');
}

function walk(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === '.git') return [];
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (['.git', 'coverage', 'dist', 'node_modules'].includes(entry.name)) return [];
      return walk(absolute);
    }
    return entry.isFile() ? [absolute] : [];
  });
}

function filesUnder(target) {
  if (!fs.existsSync(target)) return [];
  return fs.statSync(target).isDirectory() ? walk(target) : [target];
}
