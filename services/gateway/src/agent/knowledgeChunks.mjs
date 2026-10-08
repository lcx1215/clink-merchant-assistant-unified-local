import crypto from 'node:crypto';

export const KNOWLEDGE_CHUNK_SCHEMA = 'knowledge.chunk.v2';
export const KNOWLEDGE_CHUNK_TARGET = 1_400;
export const KNOWLEDGE_CHUNK_MAX = 1_800;
export const KNOWLEDGE_CHUNK_OVERLAP = 160;

export function normalizeKnowledgeBundle(bundle = {}, {
  sourcePath = '',
  dedupe = true
} = {}) {
  const documents = normalizeKnowledgeDocuments(bundle.documents || [], {
    sourcePath,
    dedupe
  });
  return {
    ...bundle,
    knowledge_schema_version: KNOWLEDGE_CHUNK_SCHEMA,
    index: {
      ...(bundle.index || {}),
      documents: documents.length,
      max_chunk_chars: KNOWLEDGE_CHUNK_MAX
    },
    documents
  };
}

export function normalizeKnowledgeDocuments(documents = [], {
  sourcePath = '',
  dedupe = true
} = {}) {
  const normalized = [];
  const seenIds = new Set();
  const seenContent = new Set();
  const seenExplicitIds = new Set();

  for (const input of documents) {
    const explicitId = explicitDocumentId(input);
    if (!explicitId) continue;
    if (seenExplicitIds.has(explicitId)) {
      throw duplicateKnowledgeIdError(explicitId);
    }
    seenExplicitIds.add(explicitId);
  }

  for (const input of documents) {
    const document = { ...input };
    const rawContent = String(document.content || document.answer_template || '').trim();
    if (!rawContent) continue;
    const explicitId = explicitDocumentId(document);
    const visibilityKey = knowledgeVisibilityKey(document);
    const canonicalId = String(
      document.canonical_id
        || explicitId
        || stableId([
          sourcePath,
          document.source_file,
          document.url,
          document.title,
          visibilityKey
        ])
    );
    const chunks = splitKnowledgeContent(rawContent);

    for (let index = 0; index < chunks.length; index += 1) {
      const content = chunks[index];
      const contentHash = hashText(content);
      const contentKey = `${visibilityKey}\u0000${contentHash}`;
      if (dedupe && seenContent.has(contentKey)) continue;
      const preserveChunkPosition = chunks.length === 1
        && document.chunk_schema_version === KNOWLEDGE_CHUNK_SCHEMA;
      const chunkIndex = preserveChunkPosition
        ? positiveInteger(document.chunk_index, 1)
        : index + 1;
      const chunkCount = preserveChunkPosition
        ? positiveInteger(document.chunk_count, chunkIndex)
        : chunks.length;

      const preferredId = chunks.length === 1
        ? String(explicitId || `${canonicalId}-${contentHash.slice(0, 12)}`)
        : `${explicitId || canonicalId}-${index + 1}-${contentHash.slice(0, 12)}`;
      if (seenIds.has(preferredId)) {
        throw duplicateKnowledgeChunkIdError(preferredId);
      }
      seenIds.add(preferredId);
      seenContent.add(contentKey);

      normalized.push({
        ...document,
        id: preferredId,
        canonical_id: canonicalId,
        chunk_schema_version: KNOWLEDGE_CHUNK_SCHEMA,
        chunk_index: chunkIndex,
        chunk_count: chunkCount,
        heading_path: normalizeHeadingPath(document),
        language: document.language || detectKnowledgeLanguage(content),
        aliases: uniqueStrings([
          ...(Array.isArray(document.aliases) ? document.aliases : []),
          ...(Array.isArray(document.search_concepts) ? document.search_concepts : []),
          ...(Array.isArray(document.question_variants) ? document.question_variants : []),
          ...(Array.isArray(document.keywords) ? document.keywords : []),
          document.canonical_question
        ]),
        source_priority: Number(document.source_priority) || sourcePriority(document, sourcePath),
        content_hash: contentHash,
        content
      });
    }
  }

  return normalized;
}

export function splitKnowledgeContent(value, {
  target = KNOWLEDGE_CHUNK_TARGET,
  max = KNOWLEDGE_CHUNK_MAX,
  overlap = KNOWLEDGE_CHUNK_OVERLAP
} = {}) {
  const text = String(value || '').trim();
  if (!text) return [];
  if (text.length <= max) return [text];

  const blocks = semanticBlocks(text, max);
  const chunks = [];
  let current = '';

  for (const block of blocks) {
    const joined = current ? `${current}\n\n${block}` : block;
    if (current && joined.length > target) {
      chunks.push(current.slice(0, max).trim());
      const prefix = overlapText(current, overlap);
      current = prefix ? `${prefix}\n\n${block}` : block;
    } else {
      current = joined;
    }

    while (current.length > max) {
      const splitAt = safeSplitIndex(current, max);
      const emitted = current.slice(0, splitAt).trim();
      chunks.push(emitted);
      const remainder = current.slice(splitAt).trim();
      const prefix = overlapText(emitted, overlap);
      current = prefix && remainder ? `${prefix}\n\n${remainder}` : remainder;
    }
  }

  if (current.trim()) chunks.push(current.trim());
  return chunks.filter(Boolean);
}

export function hashText(value) {
  return crypto.createHash('sha256')
    .update(String(value || '').replace(/\s+/g, ' ').trim())
    .digest('hex');
}

function semanticBlocks(text, max) {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((item) => item.trim())
    .filter(Boolean);
  const blocks = [];

  for (const paragraph of paragraphs) {
    if (paragraph.length <= max) {
      blocks.push(paragraph);
      continue;
    }
    blocks.push(...splitLongBlock(paragraph, max));
  }
  return blocks;
}

function splitLongBlock(block, max) {
  const lines = block.split(/\n/).map((line) => line.trim()).filter(Boolean);
  const units = lines.length > 1
    ? lines
    : block.split(/(?<=[。！？.!?;；])\s*/u).map((item) => item.trim()).filter(Boolean);
  const out = [];
  let current = '';

  for (const unit of units) {
    const joined = current ? `${current}\n${unit}` : unit;
    if (current && joined.length > max) {
      out.push(current);
      current = unit;
    } else {
      current = joined;
    }
    while (current.length > max) {
      const splitAt = safeSplitIndex(current, max);
      out.push(current.slice(0, splitAt).trim());
      current = current.slice(splitAt).trim();
    }
  }
  if (current) out.push(current);
  return out;
}

function safeSplitIndex(value, max) {
  const windowStart = Math.max(1, max - 240);
  const window = value.slice(windowStart, max + 1);
  const matches = [...window.matchAll(/[\n。！？.!?;；,，]\s*/gu)];
  const last = matches.at(-1);
  return last
    ? Math.min(max, windowStart + last.index + last[0].length)
    : max;
}

function overlapText(value, limit) {
  if (!limit) return '';
  const text = String(value || '').trim();
  if (text.length <= limit) return text;
  const tail = text.slice(-limit);
  const boundary = tail.search(/[\n。！？.!?;；]\s*/u);
  return (boundary >= 0 ? tail.slice(boundary + 1) : tail).trim();
}

function normalizeHeadingPath(document) {
  if (Array.isArray(document.heading_path)) {
    return document.heading_path.map(String).map((item) => item.trim()).filter(Boolean);
  }
  return [document.title, document.section].map(String).map((item) => item.trim()).filter(Boolean);
}

function detectKnowledgeLanguage(value) {
  const text = String(value || '');
  const han = (text.match(/\p{Script=Han}/gu) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  if (han > 0 && latin > 0) return 'mixed';
  if (han > 0) return 'zh-CN';
  return 'en-US';
}

function sourcePriority(document = {}, sourcePath = '') {
  const explicitPriority = Number(document.priority || document.source_priority);
  if (Number.isFinite(explicitPriority) && explicitPriority > 0) return explicitPriority;
  if (document.source_kind === 'openapi' || document.evidence_type === 'primary') return 400;
  if (document.source === 'primary_documentation') return 300;
  if (document.source === 'support_workflows') return 200;
  if (document.source === 'support_guidance') return 180;
  void sourcePath;
  return 100;
}

function stableId(parts) {
  return hashText(parts.map((item) => String(item ?? '')).join('|')).slice(0, 20);
}

function explicitDocumentId(document = {}) {
  if (!Object.hasOwn(document, 'id') || document.id === null || document.id === undefined) {
    return '';
  }
  return String(document.id).trim();
}

function knowledgeVisibilityKey(document = {}) {
  const scope = document.identity_scope
    || document.identityScope
    || document.auth_context
    || document.authContext
    || document.access_scope
    || document.accessScope
    || document.metadata?.identity_scope
    || document.metadata?.identityScope
    || document.metadata?.auth_context
    || document.metadata?.authContext
    || document.metadata?.access_scope
    || document.metadata?.accessScope;
  if (!scope || typeof scope !== 'object' || Array.isArray(scope)) return 'public';

  const tenantId = scope.tenant_id ?? scope.tenantId;
  const accountId = scope.account_id ?? scope.accountId;
  const userId = scope.user_id ?? scope.userId;
  const identityLike = Object.hasOwn(scope, 'scoped')
    || tenantId !== undefined
    || accountId !== undefined
    || userId !== undefined;
  if (identityLike) {
    if (scope.scoped !== true || !String(tenantId ?? '').trim()) {
      return `invalid-identity:${stableSerialize(scope)}`;
    }
    return `identity:${stableSerialize({
      tenant_id: String(tenantId).trim(),
      account_id: String(accountId ?? '').trim(),
      user_id: String(userId ?? '').trim()
    })}`;
  }

  return `access:${stableSerialize(scope)}`;
}

function stableSerialize(value) {
  if (Array.isArray(value)) {
    return `[${value.map(stableSerialize).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableSerialize(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function duplicateKnowledgeIdError(id) {
  const error = new Error(`duplicate_knowledge_document_id:${id}`);
  error.code = 'duplicate_knowledge_document_id';
  error.document_id = id;
  return error;
}

function duplicateKnowledgeChunkIdError(id) {
  const error = new Error(`duplicate_knowledge_chunk_id:${id}`);
  error.code = 'duplicate_knowledge_chunk_id';
  error.document_id = id;
  return error;
}

function positiveInteger(value, fallback) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : fallback;
}

function uniqueStrings(values) {
  return [...new Set(values.map((item) => String(item || '').trim()).filter(Boolean))];
}
