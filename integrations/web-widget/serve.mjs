import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const host = '127.0.0.1';
const port = Number(process.env.WEB_PORT || 5173);
const agentBase = new URL(process.env.AGENT_GATEWAY_URL || 'http://127.0.0.1:19950');
const apiPrefix = '/v1/';
const maxBodyBytes = 1_048_576;

if (agentBase.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(agentBase.hostname)) {
  throw new Error('The demo proxy only accepts a loopback HTTP Agent URL.');
}

const server = http.createServer(async (request, response) => {
  const controller = new AbortController();
  request.on('aborted', () => controller.abort());
  try {
    const requestUrl = new URL(request.url || '/', 'http://localhost');
    if (requestUrl.pathname.startsWith(apiPrefix)) {
      await proxyToAgent(request, response, requestUrl, controller.signal);
      return;
    }
    await serveStatic(request, response, requestUrl.pathname);
  } catch {
    if (!response.headersSent) {
      response.writeHead(502, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    }
    if (!response.writableEnded) response.end(JSON.stringify({ error: { code: 'demo_request_failed' } }));
  }
});

server.listen(port, host, () => {
  process.stdout.write(`Customer Support Agent demo: http://${host}:${port}\n`);
});

async function proxyToAgent(request, response, requestUrl, signal) {
  if (request.method !== 'POST') {
    response.writeHead(405, { allow: 'POST', 'cache-control': 'no-store' }).end();
    return;
  }
  const body = await readRequestBody(request);
  const upstreamUrl = new URL(`${requestUrl.pathname}${requestUrl.search}`, agentBase);
  const headers = new Headers();
  for (const name of ['accept', 'content-type', 'authorization', 'clientid', 'client-id', 'x-request-id', 'idempotency-key']) {
    const value = request.headers[name];
    if (typeof value === 'string') headers.set(name, value);
  }
  const upstream = await fetch(upstreamUrl, {
    method: 'POST',
    headers,
    body,
    signal
  });
  const responseHeaders = {
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  };
  for (const name of ['content-type', 'retry-after']) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders[name] = value;
  }
  response.writeHead(upstream.status, responseHeaders);
  if (!upstream.body) {
    response.end();
    return;
  }
  for await (const chunk of upstream.body) {
    if (!response.write(chunk)) await new Promise(resolve => response.once('drain', resolve));
  }
  response.end();
}

async function serveStatic(request, response, pathname) {
  if (!['GET', 'HEAD'].includes(request.method || '')) {
    response.writeHead(405, { allow: 'GET, HEAD', 'cache-control': 'no-store' }).end();
    return;
  }
  let decoded;
  try { decoded = decodeURIComponent(pathname === '/' ? '/index.html' : pathname); } catch {
    response.writeHead(400, { 'cache-control': 'no-store' }).end();
    return;
  }
  const filename = path.resolve(root, `.${decoded}`);
  if (!filename.startsWith(`${root}${path.sep}`)) {
    response.writeHead(403, { 'cache-control': 'no-store' }).end();
    return;
  }
  let content;
  try { content = await fs.readFile(filename); } catch {
    response.writeHead(404, { 'cache-control': 'no-store' }).end();
    return;
  }
  const type = filename.endsWith('.html')
    ? 'text/html; charset=utf-8'
    : filename.endsWith('.js')
      ? 'text/javascript; charset=utf-8'
      : 'application/octet-stream';
  response.writeHead(200, {
    'content-type': type,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'"
  });
  response.end(request.method === 'HEAD' ? undefined : content);
}

async function readRequestBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBodyBytes) throw new Error('request_too_large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
