import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { normalizePublicDocumentationUrl } from './publicSources.mjs';

export const SYSTEM_KNOWLEDGE_SCHEMA = 'assistant.system_knowledge.v1';

const cache = new Map();

export function createSystemKnowledgeRuntime({
  enabled = true,
  filePath = '',
  maxBytes = 1_048_576,
  sourceUrl = '',
  visibility = ''
} = {}) {
  let current = enabled
    ? emptySystemKnowledge('unavailable')
    : emptySystemKnowledge('disabled');
  let readinessPromise = null;

  async function ready() {
    if (!enabled) return current;
    if (!readinessPromise) {
      readinessPromise = loadSystemKnowledge({
        enabled,
        filePath,
        maxBytes,
        sourceUrl,
        visibility
      }).then((loaded) => {
        current = loaded;
        return loaded;
      }).catch((error) => {
        readinessPromise = null;
        throw error;
      });
    }
    return readinessPromise;
  }

  return Object.freeze({
    schema_version: 'assistant.system_knowledge_runtime.v1',
    warmup: ready,
    ready,
    current() {
      return current;
    }
  });
}

export async function loadSystemKnowledge({
  enabled = true,
  filePath = '',
  maxBytes = 1_048_576,
  sourceUrl = '',
  visibility = ''
} = {}) {
  if (!enabled) return emptySystemKnowledge('disabled');
  if (!filePath) throw systemKnowledgeError('system_knowledge_path_missing');

  const resolvedPath = path.resolve(filePath);
  const normalizedVisibility = ['customer', 'public'].includes(String(visibility).toLowerCase())
    ? String(visibility).toLowerCase()
    : '';
  const cacheKey = `${resolvedPath}|${maxBytes}|${sourceUrl}|${normalizedVisibility}`;
  if (cache.has(cacheKey)) return cache.get(cacheKey);

  const configuredMaxBytes = Number(maxBytes);
  if (!Number.isFinite(configuredMaxBytes) || configuredMaxBytes <= 0) {
    throw systemKnowledgeError('system_knowledge_source_limit_invalid');
  }
  const byteLimit = Math.max(1, Math.floor(configuredMaxBytes));
  let raw;
  try {
    raw = await readKnowledgeFile(resolvedPath, byteLimit);
  } catch (error) {
    if (['ENOENT', 'EACCES'].includes(error?.code)) {
      throw systemKnowledgeError('system_knowledge_source_unavailable');
    }
    throw error;
  }

  const text = normalizeText(raw);
  const bytes = Buffer.byteLength(text);
  if (!text) throw systemKnowledgeError('system_knowledge_source_empty');
  const declaredSourceUrl = text.match(/^Source:\s+(\S+)/mu)?.[1] || '';
  const normalizedSourceUrl = normalizePublicDocumentationUrl(sourceUrl || declaredSourceUrl);
  if (!/^#\s+\S+/mu.test(text)
    || !normalizePublicDocumentationUrl(declaredSourceUrl)
    || !normalizedSourceUrl) {
    throw systemKnowledgeError('system_knowledge_source_invalid');
  }

  const result = Object.freeze({
    schema_version: SYSTEM_KNOWLEDGE_SCHEMA,
    status: 'loaded',
    authority: 'reference_data_only',
    visibility: normalizedVisibility,
    source_url: normalizedSourceUrl,
    source_file: path.basename(resolvedPath),
    bytes,
    chars: text.length,
    sha256: crypto.createHash('sha256').update(text).digest('hex'),
    text
  });
  cache.set(cacheKey, result);
  return result;
}

async function readKnowledgeFile(filePath, byteLimit) {
  const handle = await fs.open(filePath, 'r');
  try {
    const { size } = await handle.stat();
    if (byteLimit > 0 && size > byteLimit) {
      throw systemKnowledgeError('system_knowledge_source_too_large');
    }

    const chunks = [];
    let totalBytes = 0;
    while (true) {
      const remaining = byteLimit > 0 ? byteLimit - totalBytes + 1 : 64 * 1024;
      const buffer = Buffer.allocUnsafe(Math.min(64 * 1024, remaining));
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
      if (bytesRead === 0) break;
      totalBytes += bytesRead;
      if (byteLimit > 0 && totalBytes > byteLimit) {
        throw systemKnowledgeError('system_knowledge_source_too_large');
      }
      chunks.push(buffer.subarray(0, bytesRead));
    }
    return Buffer.concat(chunks, totalBytes).toString('utf8');
  } finally {
    await handle.close();
  }
}

export function emptySystemKnowledge(reason = 'unavailable') {
  return Object.freeze({
    schema_version: SYSTEM_KNOWLEDGE_SCHEMA,
    status: reason === 'disabled' ? 'disabled' : 'unavailable',
    authority: 'reference_data_only',
    visibility: '',
    source_url: '',
    source_file: '',
    bytes: 0,
    chars: 0,
    sha256: '',
    text: '',
    reason
  });
}

function normalizeText(value) {
  const normalized = String(value || '')
    .replace(/\r\n?/gu, '\n')
    .trim();
  return normalized ? `${normalized}\n` : '';
}

function systemKnowledgeError(code) {
  const error = new Error(code);
  error.code = code;
  error.statusCode = 503;
  return error;
}
