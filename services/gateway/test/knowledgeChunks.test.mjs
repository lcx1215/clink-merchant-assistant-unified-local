import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KNOWLEDGE_CHUNK_MAX,
  normalizeKnowledgeBundle
} from '../src/agent/knowledgeChunks.mjs';

test('content dedupe preserves identical content across visibility scopes', () => {
  const privateScope = {
    scoped: true,
    tenant_id: 'tenant-a',
    merchant_id: 'merchant-a',
    person_id: 'person-a'
  };
  const otherPrivateScope = {
    scoped: true,
    tenant_id: 'tenant-b',
    merchant_id: 'merchant-b',
    person_id: 'person-b'
  };
  const content = 'Shared settlement guidance.';
  const bundle = normalizeKnowledgeBundle({
    documents: [
      { id: 'private-first', content, identity_scope: privateScope },
      { id: 'public-after-private', content },
      { id: 'same-private-duplicate', content, identity_scope: { ...privateScope } },
      { id: 'other-private', content, identity_scope: otherPrivateScope }
    ]
  });

  assert.deepEqual(
    bundle.documents.map((document) => document.id),
    ['private-first', 'public-after-private', 'other-private']
  );
  assert.equal(bundle.documents[0].content_hash, bundle.documents[1].content_hash);
  assert.equal(bundle.documents[1].content_hash, bundle.documents[2].content_hash);
});

test('duplicate explicit document ids fail normalization', () => {
  assert.throws(
    () => normalizeKnowledgeBundle({
      documents: [
        { id: 'duplicate-id', content: 'First document.' },
        { id: 'duplicate-id', content: 'Second document.' }
      ]
    }),
    (error) => {
      assert.equal(error.code, 'duplicate_knowledge_document_id');
      assert.equal(error.document_id, 'duplicate-id');
      assert.match(error.message, /duplicate_knowledge_document_id:duplicate-id/);
      return true;
    }
  );
});

test('automatic chunks have stable unique ids for one canonical document', () => {
  const content = Array.from(
    { length: 12 },
    (_, index) => `Section ${index + 1}. ${String(index).repeat(320)}`
  ).join('\n\n');
  const input = {
    documents: [
      {
        id: 'stable-document',
        title: 'Stable document',
        content
      }
    ]
  };

  const first = normalizeKnowledgeBundle(input, { sourcePath: 'knowledge/test.json' });
  const second = normalizeKnowledgeBundle(input, { sourcePath: 'knowledge/test.json' });
  const firstIds = first.documents.map((document) => document.id);

  assert.equal(first.documents.length > 1, true);
  assert.deepEqual(firstIds, second.documents.map((document) => document.id));
  assert.equal(new Set(firstIds).size, firstIds.length);
  assert.equal(firstIds.every((id) => /^stable-document-\d+-[a-f0-9]{12}$/.test(id)), true);
  assert.equal(first.documents.every((document) => document.canonical_id === 'stable-document'), true);
  assert.equal(first.documents.every((document) => document.content.length <= KNOWLEDGE_CHUNK_MAX), true);
});

test('existing v2 chunk positions survive normalization when no split is needed', () => {
  const input = {
    knowledge_schema_version: 'knowledge.chunk.v2',
    documents: [
      {
        id: 'openapi-request-part-1',
        canonical_id: 'openapi-request',
        chunk_schema_version: 'knowledge.chunk.v2',
        chunk_index: 1,
        chunk_count: 2,
        content: 'Request fields part one.'
      },
      {
        id: 'openapi-request-part-2',
        canonical_id: 'openapi-request',
        chunk_schema_version: 'knowledge.chunk.v2',
        chunk_index: 2,
        chunk_count: 2,
        content: 'Request fields part two.'
      }
    ]
  };

  const normalized = normalizeKnowledgeBundle(input);

  assert.deepEqual(
    normalized.documents.map((document) => ({
      id: document.id,
      chunk_index: document.chunk_index,
      chunk_count: document.chunk_count
    })),
    [
      { id: 'openapi-request-part-1', chunk_index: 1, chunk_count: 2 },
      { id: 'openapi-request-part-2', chunk_index: 2, chunk_count: 2 }
    ]
  );
});

test('document-side search concepts become auditable aliases without query expansion', () => {
  const normalized = normalizeKnowledgeBundle({
    documents: [{
      id: 'refund-operation',
      title: 'POST /refund',
      search_concepts: ['退款'],
      content: 'Create a refund for an existing order.'
    }]
  });

  assert.deepEqual(normalized.documents[0].search_concepts, ['退款']);
  assert.equal(normalized.documents[0].aliases.includes('退款'), true);
});
