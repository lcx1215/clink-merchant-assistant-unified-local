#!/usr/bin/env node
import { normalizeGatewayBaseUrl } from './gateway-url.mjs';
import { readBoundedResponseText } from '../services/gateway/src/http/readBoundedResponseText.mjs';

const baseUrl = normalizeGatewayBaseUrl(
  process.env.ASSISTANT_GATEWAY_BASE_URL || 'http://127.0.0.1:19950'
);
const timeoutMs = Number(process.env.ASSISTANT_GATEWAY_SMOKE_TIMEOUT_MS || 80) * 1000;
const MAX_GATEWAY_RESPONSE_BYTES = 65_536;
const gatewayHeaders = {
  'content-type': 'application/json',
  Authorization: requiredEnv('ASSISTANT_GATEWAY_SMOKE_AUTHORIZATION'),
  ClientID: requiredEnv('ASSISTANT_GATEWAY_SMOKE_CLIENT_ID')
};

const answer = await postJson('/v1/assistant/query', gatewayHeaders, JSON.stringify({
  request_id: `smoke_assistant_gateway_${Date.now()}`,
  caller: 'customer-support-agent-smoke',
  message: 'What information should I include when I contact support?',
  page_context: {
    title: 'Help and support',
    product_area: 'support',
    visible_section: 'Contact options',
    visible_text: 'Find the approved support contact method and describe the issue you need help with.'
  },
  auth_context: {
    tenant_id: 'tenant_spoof',
    account_id: 'account_spoof',
    user_id: 'user_spoof',
    scoped: true
  }
}));
assertStatus('authenticated_identity_query', answer, 200);
assertPublicProjection(answer.body);

const missingIdentity = await postJson(
  '/v1/assistant/query',
  { 'content-type': 'application/json' },
  JSON.stringify({ message: 'Identity boundary probe.' })
);
assertStatus('missing_identity_headers', missingIdentity, 401);
if (missingIdentity.body?.error?.code !== 'gateway_login_headers_missing') {
  throw new Error('missing_identity_headers returned an unexpected error code');
}

console.log([
  'assistant_gateway=ok',
  'authenticated_identity_query=200',
  'missing_identity_headers=401',
  'public_projection=true',
  `base_url=${baseUrl.origin}`
].join(' '));

async function postJson(path, headers, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(new URL(path, baseUrl), {
      method: 'POST',
      headers,
      body,
      redirect: 'error',
      signal: controller.signal
    });
    const text = await readBoundedResponseText(response, MAX_GATEWAY_RESPONSE_BYTES);
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      throw new Error(`${path} did not return JSON: ${text.slice(0, 120).replace(/\s+/g, ' ')}`);
    }
    return { status: response.status, body: parsed };
  } finally {
    clearTimeout(timer);
  }
}

function assertStatus(label, response, expected) {
  if (response.status !== expected) {
    throw new Error(`${label} expected HTTP ${expected}, got ${response.status}: ${JSON.stringify(response.body).slice(0, 240)}`);
  }
}

function assertPublicProjection(body) {
  const serialized = JSON.stringify(body);
  if (body?.schema_version !== 'assistant.response.v1') {
    throw new Error('Assistant returned an unexpected response schema');
  }
  if (typeof body.reply !== 'string' || !body.reply.trim()) {
    throw new Error('Assistant returned an empty reply');
  }
  if (/(openai-compatible|fallback|context_audit|tool_results|confidence|tenant_spoof|account_spoof|user_spoof)/i.test(serialized)) {
    throw new Error('Assistant response leaked internal fields');
  }
}

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}
