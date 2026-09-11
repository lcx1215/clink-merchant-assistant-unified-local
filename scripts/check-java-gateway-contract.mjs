#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const agentConfig = read('services/gateway/src/config.mjs');
const featureAccess = read('services/gateway/src/security/companyFeatureAccessResolver.mjs');
const gatewayAuth = read('services/gateway/src/security/gatewayAuth.mjs');
const server = read('services/gateway/src/server.mjs');
const launcher = read('deploy/start.sh');
const manifest = readJson('production-manifest.json');
const manifestText = JSON.stringify(manifest);
const allText = `${agentConfig}\n${featureAccess}\n${gatewayAuth}\n${server}\n${launcher}\n${manifestText}`;

assert.match(allText, /\/prod-api\/customer-support-agent\/\*\*/);
assert.match(allText, /customer-support-agent-gateway/);
assert.match(allText, /19950/);
assert.match(manifest.local_unified_profile.route_contract, /no StripPrefix/);
assert.match(
  manifest.local_unified_profile.identity_boundary,
  /\/platform\/customer-support-agent\/enabled/
);
assert.match(agentConfig, /serviceName:\s*env\.AGENT_SERVICE_NAME\s*\|\|\s*'customer-support-agent-gateway'/);
assert.match(agentConfig, /port:\s*number\(env\.AGENT_SERVICE_PORT,\s*19950\)/);
assert.match(featureAccess, /const CUSTOMER_SUPPORT_ACCESS_PATH = '\/platform\/customer-support-agent\/enabled'/);
assert.match(gatewayAuth, /company_gateway_identity_resolved/);
assert.match(gatewayAuth, /company_gateway_login_headers_missing/);
assert.match(gatewayAuth, /customer_support_agent_not_enabled/);
assert.match(gatewayAuth, /customer_support_access_unavailable/);
assert.match(server, /identity_resolver_not_configured/);
assert.match(server, /const COMPANY_GATEWAY_PREFIX = '\/prod-api\/customer-support-agent'/);
assert.match(server, /requestPath\.startsWith\(`\$\{COMPANY_GATEWAY_PREFIX\}\/`\)/);
assert.match(server, /if \(!isCompanyIdentityBaseUrl\(identityConfig\.baseUrl\)\) return null/);

for (const route of [
  '/prod-api/customer-support-agent/v1/assistant/context-cards',
  '/prod-api/customer-support-agent/v1/assistant/query',
  '/prod-api/customer-support-agent/v1/assistant/query-stream'
]) {
  assert.match(allText, new RegExp(escapeRegExp(route)));
}

for (const blocked of [
  '/agent-api',
  'X-Agent-BFF',
  'CustomerSupportAgentGatewayController.java',
  'CustomerSupportAgentGatewayFilter',
  'SessionIdentityResolver'
]) {
  assert.doesNotMatch(allText, new RegExp(escapeRegExp(blocked), 'i'));
}

assert.doesNotMatch(
  allText,
  /\/platform\/user\/getInfo|\/platform\/merchant-auth\/dynamic\/current|approved internal identity/i
);

const javaSources = collectFiles(path.join(root, 'integrations/java-gateway'))
  .filter(file => !isMarkdownFile(file));
assert.deepEqual(javaSources, []);

console.log('Java gateway contract check passed: runtime route contract without Java gateway assets');

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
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

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
