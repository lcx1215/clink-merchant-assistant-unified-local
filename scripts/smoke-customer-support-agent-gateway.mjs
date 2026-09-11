#!/usr/bin/env node

const baseUrl = normalizeBaseUrl(
  process.env.ASSISTANT_GATEWAY_BASE_URL || 'http://127.0.0.1:19950'
);
const timeoutMs = Number(process.env.COMPANY_GATEWAY_SMOKE_TIMEOUT_MS || 80) * 1000;
const gatewaySessionHeaders = {
  'content-type': 'application/json',
  Authorization: requiredEnv('COMPANY_GATEWAY_SMOKE_AUTHORIZATION'),
  ClientID: requiredEnv('COMPANY_GATEWAY_SMOKE_CLIENT_ID')
};

const queryBody = {
  request_id: `smoke_company_gateway_${Date.now()}`,
  caller: 'customer-support-agent-gateway-smoke',
  message: 'Checkout Session 应该怎么创建和接入？',
  page_context: {
    title: 'Checkout',
    product_area: 'checkout',
    visible_section: 'checkout-session',
    visible_text: 'Checkout Session 创建、支付跳转、订单状态和 webhook。'
  },
  auth_context: {
    tenant_id: 'tnt_spoof',
    merchant_id: 'mch_spoof',
    person_id: 'person_spoof',
    scoped: true
  }
};

const query = await postJson(
  '/prod-api/customer-support-agent/v1/assistant/query',
  gatewaySessionHeaders,
  JSON.stringify(queryBody)
);
assertStatus('authenticated_identity_query', query, 200);
assertPublicProjection('authenticated_identity_query', query.body);

const missingLoginHeaders = await postJson(
  '/prod-api/customer-support-agent/v1/assistant/query',
  { 'content-type': 'application/json' },
  JSON.stringify({ message: 'Missing forwarded login headers probe.' })
);
assertStatus('missing_login_headers', missingLoginHeaders, 401);
if (missingLoginHeaders.body?.error?.code !== 'company_gateway_login_headers_missing') {
  throw new Error('missing_login_headers returned an unexpected error code');
}

console.log([
  'company_gateway=ok',
  'authenticated_identity_query=200',
  'missing_login_headers=401',
  'public_projection=true',
  `base_url=${baseUrl}`
].join(' '));

async function postJson(path, headers, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers,
      body,
      signal: controller.signal
    });
    const text = await response.text();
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
    throw new Error(
      `${label} expected HTTP ${expected}, got ${response.status}: ${JSON.stringify(response.body).slice(0, 240)}`
    );
  }
}

function assertPublicProjection(label, body) {
  const serialized = JSON.stringify(body);
  if (body?.schema_version !== 'assistant.response.v1') {
    throw new Error(`${label} returned unexpected schema_version`);
  }
  if (typeof body.reply !== 'string' || body.reply.trim().length === 0) {
    throw new Error(`${label} returned an empty reply`);
  }
  if (/(openai-compatible|fallback|context_audit|tool_results|confidence|tnt_spoof|mch_spoof|person_spoof)/i.test(serialized)) {
    throw new Error(`${label} leaked internal fields`);
  }
}

function normalizeBaseUrl(value) {
  return String(value || '').replace(/\/+$/, '');
}

function requiredEnv(name) {
  const value = String(process.env[name] || '').trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
}
