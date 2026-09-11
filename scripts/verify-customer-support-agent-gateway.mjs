#!/usr/bin/env node

const STREAM_PATH = '/prod-api/customer-support-agent/v1/assistant/query-stream';
const MAX_STREAM_BYTES = 65_536;

const options = parseArgs(process.argv.slice(2));
const report = await verifyGatewayStream(options).catch((error) => ({
  schema_version: 'assistant.gateway_stream_verification.v1',
  status: 'failed',
  base_url: safeBaseOrigin(options.baseUrl),
  endpoint: STREAM_PATH,
  timeout_ms: options.timeoutMs,
  failures: [publicError(error)],
  http: {
    status: 0,
    content_type: ''
  },
  stream: emptyStreamReport()
}));

console.log(JSON.stringify(report, null, 2));
process.exitCode = report.status === 'ok' ? 0 : 1;

async function verifyGatewayStream({ baseUrl, timeoutMs }) {
  const base = normalizeBaseUrl(baseUrl);
  const authorization = requiredEnv('CUSTOMER_SUPPORT_AGENT_GATEWAY_AUTHORIZATION');
  const clientId = requiredEnv('CUSTOMER_SUPPORT_AGENT_GATEWAY_CLIENT_ID');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = performance.now();

  let response;
  try {
    response = await fetch(new URL(STREAM_PATH, base), {
      method: 'POST',
      headers: {
        accept: 'text/event-stream',
        'content-type': 'application/json',
        authorization,
        ClientID: clientId
      },
      body: JSON.stringify({
        request_id: `gateway_stream_verification_${Date.now()}`,
        caller: 'customer-support-agent-gateway-verifier',
        message: '请分点说明：1. 客服助手能回答哪些问题；2. 如何使用本地知识库；3. 哪些情况建议联系人工；4. 为什么不能执行资金或配置变更。每点给出一句解释。',
        page_context: {
          title: 'Customer support Agent verification',
          visible_text: 'Non-secret gateway streaming verification.'
        }
      }),
      signal: controller.signal
    });

    const contentType = response.headers.get('content-type') || '';
    const failures = [];
    if (response.status !== 200) {
      failures.push(`query-stream expected HTTP 200, got ${response.status}`);
    }
    if (!contentType.toLowerCase().includes('text/event-stream')) {
      failures.push('query-stream did not return text/event-stream');
    }
    const cacheControl = response.headers.get('cache-control') || '';
    const xAccelBuffering = response.headers.get('x-accel-buffering') || '';

    const stream = response.status === 200
      ? await readTimedSse(response, {
          startedAt,
          headersMs: Math.round(performance.now() - startedAt)
        })
      : await discardResponseBody(response);

    validateStream(stream, failures);

    return {
      schema_version: 'assistant.gateway_stream_verification.v1',
      status: failures.length === 0 ? 'ok' : 'failed',
      base_url: base.origin,
      endpoint: STREAM_PATH,
      timeout_ms: timeoutMs,
      failures,
      http: {
        status: response.status,
        content_type: contentType,
        cache_control: cacheControl,
        x_accel_buffering: xAccelBuffering
      },
      stream
    };
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new Error(`query-stream did not complete within ${timeoutMs}ms`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function readTimedSse(response, { startedAt, headersMs }) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('query-stream response body is not readable');

  const decoder = new TextDecoder();
  const events = [];
  let buffer = '';
  let byteCount = 0;

  while (byteCount < MAX_STREAM_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    byteCount += value?.byteLength || 0;
    buffer += decoder.decode(value, { stream: true });

    const extracted = extractCompleteSseEvents(buffer);
    buffer = extracted.rest;
    for (const event of extracted.events) {
      events.push({
        ...event,
        elapsed_ms: Math.round(performance.now() - startedAt)
      });
    }

    if (events.some((event) => event.event === 'done' || event.event === 'error')) {
      await cancelReader(reader);
      break;
    }
  }

  if (byteCount >= MAX_STREAM_BYTES) {
    await cancelReader(reader);
    throw new Error(`query-stream exceeded ${MAX_STREAM_BYTES} bytes`);
  }

  const startIndex = events.findIndex((event) => event.event === 'start');
  const deltaEvents = events.filter((event) => event.event === 'delta');
  const doneIndex = events.findIndex((event) => event.event === 'done');
  const firstDeltaIndex = events.findIndex((event) => event.event === 'delta');
  const firstDelta = firstDeltaIndex >= 0 ? events[firstDeltaIndex] : null;
  const done = doneIndex >= 0 ? events[doneIndex] : null;
  const answer = done?.data?.answer;
  const deltaReply = deltaEvents
    .map((event) => String(event.data?.delta || ''))
    .join('');
  const doneReply = typeof answer?.reply === 'string' ? answer.reply : '';
  const modelDegraded = events.some((event) => (
    event.data?.model_status?.degraded === true
    || event.data?.answer?.model_status?.degraded === true
  ));
  const deltaBeforeDone = firstDeltaIndex >= 0 && doneIndex > firstDeltaIndex;

  return {
    events: events.map((event) => event.event),
    byte_count: byteCount,
    headers_ms: headersMs,
    start_index: startIndex,
    first_delta_index: firstDeltaIndex,
    done_index: doneIndex,
    first_delta_ms: firstDelta?.elapsed_ms ?? null,
    done_ms: done?.elapsed_ms ?? null,
    total_ms: Math.round(performance.now() - startedAt),
    delta_count: deltaEvents.length,
    delta_before_done: deltaBeforeDone,
    delta_reply_matches_done: deltaReply === doneReply,
    has_error: events.some((event) => event.event === 'error'),
    reply_nonempty: Boolean(doneReply.trim()),
    model_degraded: modelDegraded
  };
}

function validateStream(stream, failures) {
  if (stream.start_index < 0) {
    failures.push('query-stream did not produce start');
  }
  if (stream.delta_count < 1) {
    failures.push('query-stream did not produce at least one delta');
  }
  if (stream.done_index < 0) {
    failures.push('query-stream did not produce done');
  }
  if (stream.has_error) {
    failures.push('query-stream produced an error event');
  }
  if (!stream.delta_before_done) {
    failures.push('query-stream delta was not observed before done');
  }
  if (!stream.delta_reply_matches_done) {
    failures.push('query-stream delta reply did not match done answer');
  }
  if (!stream.reply_nonempty) {
    failures.push('query-stream done answer reply is empty');
  }
  if (stream.model_degraded) {
    failures.push('query-stream returned model_status.degraded=true');
  }
}

function extractCompleteSseEvents(value) {
  let rest = String(value || '');
  const events = [];

  while (true) {
    const boundary = rest.search(/\r?\n\r?\n/);
    if (boundary < 0) break;
    const delimiter = rest.slice(boundary).match(/^\r?\n\r?\n/)?.[0] || '\n\n';
    const block = rest.slice(0, boundary);
    rest = rest.slice(boundary + delimiter.length);
    if (block.trim()) events.push(parseSseEvent(block));
  }

  return { events, rest };
}

function parseSseEvent(block) {
  const lines = String(block || '').split(/\r?\n/);
  const event = lines
    .find((line) => line.startsWith('event:'))
    ?.slice('event:'.length)
    .trim() || 'message';
  const dataText = lines
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice('data:'.length).trimStart())
    .join('\n');

  let data = null;
  if (dataText) {
    try {
      data = JSON.parse(dataText);
    } catch {
      data = dataText;
    }
  }
  return { event, data };
}

async function cancelReader(reader) {
  try {
    await reader.cancel();
  } catch {
    // The terminal event already supplied the verification result.
  }
}

async function discardResponseBody(response) {
  try {
    await response.body?.cancel();
  } catch {
    // The status code is sufficient for the public verification report.
  }
  return emptyStreamReport();
}

function parseArgs(args) {
  let baseUrl = '';
  let timeoutMs = Number(
    process.env.CUSTOMER_SUPPORT_AGENT_GATEWAY_STREAM_TIMEOUT_MS || 8_000
  );

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--base') {
      baseUrl = args[index + 1] || '';
      index += 1;
    } else if (arg === '--timeout-ms') {
      timeoutMs = Number(args[index + 1] || 0);
      index += 1;
    } else if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!baseUrl) throw new Error('Missing --base URL');
  if (!Number.isFinite(timeoutMs) || timeoutMs < 250 || timeoutMs > 60_000) {
    throw new Error('--timeout-ms must be between 250 and 60000');
  }
  return { baseUrl, timeoutMs };
}

function normalizeBaseUrl(value) {
  const url = new URL(String(value || ''));
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('--base must use http or https');
  }
  if (url.username || url.password) {
    throw new Error('--base must not contain credentials');
  }
  url.pathname = '/';
  url.search = '';
  url.hash = '';
  return url;
}

function requiredEnv(name) {
  const value = String(process.env[name] || '').trim();
  if (!value || /[\r\n]/.test(value)) {
    throw new Error(`${name} is required`);
  }
  return value;
}

function emptyStreamReport() {
  return {
    events: [],
    byte_count: 0,
    headers_ms: null,
    start_index: -1,
    first_delta_index: -1,
    done_index: -1,
    first_delta_ms: null,
    done_ms: null,
    total_ms: null,
    delta_count: 0,
    delta_before_done: false,
    delta_reply_matches_done: false,
    has_error: false,
    reply_nonempty: false,
    model_degraded: false
  };
}

function safeBaseOrigin(value) {
  try {
    return normalizeBaseUrl(value).origin;
  } catch {
    return '';
  }
}

function publicError(error) {
  return error instanceof Error ? error.message : String(error);
}

function printHelp() {
  console.log(`Usage:
  CUSTOMER_SUPPORT_AGENT_GATEWAY_AUTHORIZATION=<injected> \\
  CUSTOMER_SUPPORT_AGENT_GATEWAY_CLIENT_ID=<injected> \\
  node scripts/verify-customer-support-agent-gateway.mjs \\
    --base https://company-gateway.example \\
    --timeout-ms 8000

The credentials are sent only as Authorization and ClientID headers. They are
not written to the JSON report.
`);
}
