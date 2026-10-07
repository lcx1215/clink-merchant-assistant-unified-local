import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { normalizePublicDocumentationUrl } from './publicSources.mjs';

export const SYSTEM_KNOWLEDGE_SCHEMA = 'assistant.system_knowledge.v1';

const cache = new Map();

export function createSystemKnowledgeRuntime({
  enabled = true,
  filePath = '',
  maxBytes = 0,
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
  maxBytes = 0,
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

  let raw;
  try {
    raw = await fs.readFile(resolvedPath, 'utf8');
  } catch (error) {
    if (['ENOENT', 'EACCES'].includes(error?.code)) {
      throw systemKnowledgeError('system_knowledge_source_unavailable');
    }
    throw error;
  }

  const text = normalizeText(raw);
  const bytes = Buffer.byteLength(text);
  if (!text) throw systemKnowledgeError('system_knowledge_source_empty');
  const configuredMaxBytes = Number(maxBytes);
  if (
    Number.isFinite(configuredMaxBytes)
    && configuredMaxBytes > 0
    && bytes > configuredMaxBytes
  ) {
    throw systemKnowledgeError('system_knowledge_source_too_large');
  }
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
