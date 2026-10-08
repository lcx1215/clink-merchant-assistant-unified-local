import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config.mjs';
import {
  loadMountedKnowledgeDocument,
  retrieveKnowledge,
  searchMountedKnowledge
} from '../src/agent/knowledge.mjs';
import { assembleAnswerGrounding } from '../src/agent/grounding.mjs';
import { createDefaultRuntime } from '../src/runtime/defaultRuntime.mjs';
import { buildProviderInput } from '../src/runtime/modelProviders/common.mjs';
import {
  createKnowledgeToolSession,
  mergeKnowledgeEvidence,
  openAIKnowledgeTools,
  shouldForceKnowledgeSearch
} from '../src/runtime/modelProviders/knowledgeTools.mjs';

const packageRoot = path.resolve(import.meta.dirname, '../../..');
const config = loadConfig({
  WORKSPACE_ROOT: packageRoot,
  AGENT_PACKAGE_ROOT: packageRoot,
  AGENT_MODEL_PROVIDER: 'disabled',
  ASSISTANT_KNOWLEDGE_ENABLED: 'true',
  ASSISTANT_KNOWLEDGE_MODE: 'retrieval',
  ASSISTANT_SYSTEM_KNOWLEDGE_ENABLED: 'false',
  ASSISTANT_SKILLS_ENABLED: 'false'
});

test('read-only knowledge tools expose the configured generic knowledge mount', async () => {
  const runtime = createDefaultRuntime(config);
  const mounts = await runtime.knowledge.listMounts({});
  assert.deepEqual(mounts.mounts.map((mount) => mount.id), ['support-knowledge']);
  assert.equal(mounts.document_count, 2);

  const search = await runtime.knowledge.search({
    query: 'Can the assistant confirm private account state?',
    mount_ids: ['support-knowledge'],
    limit: 3
  });
  assert.equal(search.results[0].id, 'sample-support-boundary');

  const loaded = await runtime.knowledge.loadDocument({
    id: search.results[0].id,
    mount_id: search.results[0].mount_id
  });
  assert.match(loaded.document.content, /authorized business-data adapter/u);
});

test('knowledge tools reject unconfigured mount IDs', async () => {
  const runtime = createDefaultRuntime(config);
  await assert.rejects(runtime.knowledge.search({
    query: 'support information',
    mount_ids: ['unconfigured-source']
  }), { code: 'knowledge_mount_invalid' });
});

test('provider tool schemas expose customer/public knowledge only, never private workflows', () => {
  const tools = openAIKnowledgeTools();
  assert.deepEqual(tools.map((tool) => tool.name), [
    'list_knowledge_mounts',
    'search_knowledge',
    'load_knowledge_document'
  ]);
  assert.equal(tools.some((tool) => tool.name === 'load_skill'), false);
});

test('knowledge search can be forced when retrieved evidence is not grounded', () => {
  assert.equal(shouldForceKnowledgeSearch(
    { message: 'What does the configured support policy say?' },
    { knowledge_retrieval: { strong_message_grounded: false } }
  ), true);
});

test('knowledge tool session records and caches a read-only search', async () => {
  const runtime = createDefaultRuntime(config);
  const session = createKnowledgeToolSession({ knowledgePort: runtime.knowledge });
  const args = { query: 'Please contact support' };
  const first = JSON.parse(await session.execute('search_knowledge', args));
  const second = JSON.parse(await session.execute('search_knowledge', args));

  assert.equal(first.results[0].id, 'sample-escalation-guidance');
  assert.deepEqual(second, first);
  assert.equal(session.usage.calls, 2);
  assert.deepEqual(session.trace.receipts.map((item) => item.cached), [false, true]);
});

test('model knowledge tools redact private documents and reject internal workflow loading', async () => {
  const publicDocument = {
    id: 'public-article',
    title: 'Public article',
    content: 'PUBLIC_SUPPORT_FACT',
    visibility: 'public',
    url: 'https://docs.example.test/public'
  };
  const privateDocument = {
    id: 'private-runbook',
    title: 'PRIVATE_RUNBOOK_TITLE',
    content: 'PRIVATE_WORKFLOW_SENTINEL',
    visibility: 'internal',
    source: 'support_workflows'
  };
  const knowledgePort = {
    async listMounts() {
      return {
        schema_version: 'assistant.knowledge_mounts.v1',
        mounts: [
          { id: 'public-mount', name: 'Public docs', visibility: 'public', document_count: 1 },
          { id: 'private-mount', name: 'PRIVATE_MOUNT_SENTINEL', visibility: 'internal', document_count: 9 }
        ],
        document_count: 10
      };
    },
    async search() {
      return { results: [publicDocument, privateDocument] };
    },
    async loadDocument({ id }) {
      return { document: id === privateDocument.id ? privateDocument : publicDocument };
    },
    async loadSkill() {
      assert.fail('private workflow loadSkill must remain server-side');
    }
  };
  const session = createKnowledgeToolSession({ knowledgePort });
  const mounts = JSON.parse(await session.execute('list_knowledge_mounts', {}));
  const search = JSON.parse(await session.execute('search_knowledge', { query: 'article' }));
  const privateLoad = JSON.parse(await session.execute('load_knowledge_document', {
    id: privateDocument.id
  }));

  assert.deepEqual(mounts.mounts.map((mount) => mount.id), ['public-mount']);
  assert.equal(mounts.document_count, 1);
  assert.deepEqual(search.results.map((doc) => doc.id), ['public-article']);
  assert.match(JSON.stringify(search), /PUBLIC_SUPPORT_FACT/);
  assert.doesNotMatch(JSON.stringify({ mounts, search, privateLoad }), /PRIVATE_/);
  assert.equal(privateLoad.status, 'not_found');
  await assert.rejects(session.execute('load_skill', { id: 'private-runbook' }), {
    code: 'llm_knowledge_tool_unknown'
  });
});

test('model-supplied knowledge tool arguments are bounded and schema-checked before adapter calls', async () => {
  let adapterCalls = 0;
  const knowledgePort = {
    async listMounts() { adapterCalls += 1; return { mounts: [] }; },
    async search() { adapterCalls += 1; return { results: [] }; },
    async loadDocument() { adapterCalls += 1; return { document: null }; }
  };
  const session = createKnowledgeToolSession({ knowledgePort });
  const invalidCalls = [
    ['list_knowledge_mounts', { unexpected: true }],
    ['search_knowledge', { query: 'support', mount_ids: ['a', 'b', 'c', 'd', 'e'] }],
    ['search_knowledge', { query: ['wrong', 'type'] }],
    ['search_knowledge', { query: 'x'.repeat(8_200) }],
    ['load_knowledge_document', { id: 'document-1', include_adjacent: 'true' }],
    ['load_knowledge_document', { id: 'document-1', extra: 'not-allowed' }]
  ];

  for (const [name, args] of invalidCalls) {
    const result = JSON.parse(await session.execute(name, args));
    assert.equal(result.status, 'recoverable_error');
    assert.equal(result.error_code, 'llm_knowledge_tool_arguments_invalid');
  }
  assert.equal(adapterCalls, 0);
});

test('knowledge evidence with the same document ID stays distinct across mounts', async () => {
  const documentsByMount = {
    mount_a: {
      id: 'shared-document-id',
      canonical_id: 'shared-canonical-id',
      document_id: 'shared-document-id',
      mount_id: 'mount-a',
      title: 'Mount A support article',
      content: 'Evidence from mount A.',
      visibility: 'customer',
      url: 'https://docs.example.com/mount-a'
    },
    mount_b: {
      id: 'shared-document-id',
      canonical_id: 'shared-canonical-id',
      document_id: 'shared-document-id',
      mount_id: 'mount-b',
      title: 'Mount B support article',
      content: 'Evidence from mount B.',
      visibility: 'customer',
      url: 'https://docs.example.com/mount-b'
    }
  };
  const session = createKnowledgeToolSession({
    knowledgePort: {
      async listMounts() { return { mounts: [] }; },
      async search({ mount_ids = [] }) {
        return { results: mount_ids.map(id => documentsByMount[`mount_${id.at(-1)}`]) };
      },
      async loadDocument() { return { document: null }; }
    }
  });

  await session.execute('search_knowledge', { query: 'shared', mount_ids: ['a'] });
  await session.execute('search_knowledge', { query: 'shared', mount_ids: ['b'] });
  const merged = mergeKnowledgeEvidence([], session.evidence);

  assert.equal(session.evidence.length, 2);
  assert.deepEqual(merged.map(document => document.mount_id).sort(), ['mount-a', 'mount-b']);
  assert.deepEqual(merged.map(document => document.url).sort(), [
    'https://docs.example.com/mount-a',
    'https://docs.example.com/mount-b'
  ]);
});

test('knowledge evidence tuple keys cannot collide when mount IDs or document IDs contain NUL', () => {
  const nul = String.fromCharCode(0);
  const merged = mergeKnowledgeEvidence([
    {
      id: 'a' + nul + 'b',
      mount_id: 'mount',
      title: 'Document one',
      content: 'First evidence'
    },
    {
      id: 'b',
      mount_id: 'mount' + nul + 'a',
      title: 'Document two',
      content: 'Second evidence'
    }
  ]);

  assert.equal(merged.length, 2);
  assert.deepEqual(merged.map(document => document.title).sort(), ['Document one', 'Document two']);
});

test('model knowledge tools recheck identity scope on every adapter result', async () => {
  const requester = {
    scoped: true,
    tenant_id: 'tenant-a',
    account_id: 'account-a',
    user_id: 'user-a'
  };
  const tenantB = {
    scoped: true,
    tenant_id: 'tenant-b',
    account_id: 'account-b',
    user_id: 'user-b'
  };
  const publicDocument = {
    id: 'public-policy',
    title: 'Public policy',
    content: 'PUBLIC_SCOPE_FACT',
    visibility: 'public',
    url: 'https://docs.example.test/public'
  };
  const requesterDocument = {
    id: 'requester-doc',
    title: 'Requester document',
    content: 'REQUESTER_SCOPE_FACT',
    visibility: 'customer',
    identity_scope: requester,
    url: 'https://docs.example.test/requester'
  };
  const otherTenantDocument = {
    id: 'other-tenant-doc',
    title: 'OTHER_TENANT_TITLE_SENTINEL',
    content: 'OTHER_TENANT_CONTENT_SENTINEL',
    visibility: 'customer',
    identity_scope: tenantB,
    url: 'https://docs.example.test/other-tenant'
  };
  const conflictingScopeDocument = {
    id: 'conflicting-scope-doc',
    title: 'CONFLICTING_SCOPE_SENTINEL',
    content: 'CONFLICTING_SCOPE_SENTINEL',
    visibility: 'customer',
    identity_scope: requester,
    metadata: { identity_scope: tenantB },
    url: 'https://docs.example.test/conflict'
  };
  const knowledgePort = {
    async listMounts() {
      return {
        mounts: [
          { id: 'public-mount', name: 'Public docs', visibility: 'public' },
          { id: 'private-mount', name: 'OTHER_TENANT_MOUNT_SENTINEL', visibility: 'public', identity_scope: tenantB }
        ]
      };
    },
    async search() {
      return { results: [publicDocument, requesterDocument, otherTenantDocument, conflictingScopeDocument] };
    },
    async loadDocument({ id }) {
      return {
        document: id === 'other-tenant-doc' ? otherTenantDocument : requesterDocument,
        adjacent_documents: [otherTenantDocument, publicDocument]
      };
    }
  };
  const session = createKnowledgeToolSession({
    knowledgePort,
    identityScope: requester
  });

  const mounts = JSON.parse(await session.execute('list_knowledge_mounts', {}));
  const search = JSON.parse(await session.execute('search_knowledge', { query: 'support' }));
  const loaded = JSON.parse(await session.execute('load_knowledge_document', {
    id: 'other-tenant-doc'
  }));
  const visible = JSON.stringify({ mounts, search, loaded, evidence: session.evidence });

  assert.deepEqual(mounts.mounts.map(mount => mount.id), ['public-mount']);
  assert.deepEqual(search.results.map(document => document.id), ['public-policy', 'requester-doc']);
  assert.equal(loaded.status, 'not_found');
  assert.deepEqual(loaded.adjacent_documents.map(document => document.id), ['public-policy']);
  assert.doesNotMatch(visible, /OTHER_TENANT_|CONFLICTING_SCOPE_/u);
  assert.match(visible, /PUBLIC_SCOPE_FACT|REQUESTER_SCOPE_FACT/u);
});

test('customer model input excludes explicitly internal knowledge even when other labels say customer-visible', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'customer-model-knowledge-'));
  const knowledgePath = path.join(directory, 'knowledge.json');
  const privateSentinel = 'INTERNAL_SUPPORT_RUNBOOK_SECRET_42';
  const publicFact = 'PUBLIC_CUSTOMER_REFUND_FACT';
  try {
    await fs.writeFile(knowledgePath, JSON.stringify({
      documents: [{
        id: 'internal-refund-runbook',
        title: 'Refund operations',
        content: `Refund handling steps: ${privateSentinel}`,
        source: 'tenant-knowledge',
        visibility: 'customer',
        customer_visible: true,
        evidence_role: 'internal_only'
      }, {
        id: 'public-refund-policy',
        title: 'Refund policy',
        content: `Refund handling steps: ${publicFact}`,
        source: 'tenant-knowledge',
        visibility: 'public',
        customer_visible: true,
        evidence_role: 'public_reference'
      }]
    }));

    const query = {
      message: 'What are the refund handling steps?',
      response_language: 'en-US',
      page_context: {},
      conversation: {}
    };
    const knowledge = await retrieveKnowledge({
      message: query.message,
      paths: [knowledgePath],
      skillsEnabled: false,
      fullKnowledgeEnabled: true
    });
    const grounding = assembleAnswerGrounding(query, { knowledge });
    const modelInput = buildProviderInput({ config, query, grounding });

    assert.match(JSON.stringify(knowledge), new RegExp(privateSentinel));
    assert.doesNotMatch(modelInput, new RegExp(privateSentinel));
    assert.match(modelInput, new RegExp(publicFact));
    assert.deepEqual(JSON.parse(modelInput).knowledge.map((doc) => doc.id), [
      'public-refund-policy'
    ]);
    assert.doesNotMatch(JSON.stringify(JSON.parse(modelInput).full_knowledge_context), new RegExp(privateSentinel));
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('mixed-visibility chunks are filtered before customer knowledge reassembly', async (t) => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'customer-agent-mixed-chunks-'));
  t.after(() => fs.rm(tempRoot, { recursive: true, force: true }));
  const knowledgePath = path.join(tempRoot, 'knowledge.json');
  const privateSentinel = 'INTERNAL_SECOND_CHUNK_MUST_NEVER_REACH_MODEL';
  const publicFact = 'PUBLIC_FIRST_CHUNK_CUSTOMER_FACT';
  await fs.writeFile(knowledgePath, JSON.stringify({
    documents: [{
      id: 'mixed-policy-public-part',
      canonical_id: 'mixed-policy',
      source: 'tenant-knowledge',
      chunk_schema_version: 'knowledge.chunk.v2',
      chunk_index: 1,
      chunk_count: 2,
      title: 'Customer policy',
      visibility: 'public',
      customer_visible: true,
      evidence_role: 'public_reference',
      content: `Warranty policy: ${publicFact}`
    }, {
      id: 'mixed-policy-internal-part',
      canonical_id: 'mixed-policy',
      source: 'tenant-knowledge',
      chunk_schema_version: 'knowledge.chunk.v2',
      chunk_index: 2,
      chunk_count: 2,
      title: 'Internal policy handling',
      visibility: 'internal',
      customer_visible: true,
      evidence_role: 'internal_only',
      content: `Warranty escalation workflow: ${privateSentinel}`
    }]
  }));

  const query = {
    message: 'What does the warranty policy say?',
    response_language: 'en-US',
    page_context: {},
    conversation: {}
  };
  const knowledge = await retrieveKnowledge({
    message: query.message,
    paths: [knowledgePath],
    skillsEnabled: false,
    fullKnowledgeEnabled: true
  });
  const modelInput = buildProviderInput({
    config,
    query,
    grounding: assembleAnswerGrounding(query, { knowledge })
  });
  const serialized = JSON.stringify(JSON.parse(modelInput));
  const search = await searchMountedKnowledge({
    query: 'warranty policy',
    paths: [knowledgePath]
  });
  const loaded = await loadMountedKnowledgeDocument({
    id: 'mixed-policy',
    paths: [knowledgePath]
  });

  assert.match(serialized, new RegExp(publicFact, 'u'));
  assert.doesNotMatch(serialized, new RegExp(privateSentinel, 'u'));
  assert.match(loaded.document.content, new RegExp(publicFact, 'u'));
  assert.doesNotMatch(loaded.document.content, new RegExp(privateSentinel, 'u'));
  assert.doesNotMatch(JSON.stringify(search), new RegExp(privateSentinel, 'u'));
  await assert.rejects(loadMountedKnowledgeDocument({
    id: 'mixed-policy-internal-part',
    paths: [knowledgePath]
  }), { code: 'knowledge_document_not_found' });
});

test('mounted knowledge tools never project a declared internal role as customer content', async (t) => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'customer-agent-knowledge-'));
  t.after(() => fs.rm(tempRoot, { recursive: true, force: true }));
  const knowledgePath = path.join(tempRoot, 'knowledge.json');
  await fs.writeFile(knowledgePath, JSON.stringify({
    version: 1,
    documents: [
      {
        id: 'private-evidence-role',
        title: 'INTERNAL_TITLE_SENTINEL',
        visibility: 'customer',
        customer_visible: true,
        evidence_role: 'internal_only',
        content: 'INTERNAL_CONTENT_SENTINEL private refund escalation workflow'
      },
      {
        id: 'public-evidence',
        title: 'Public support guidance',
        visibility: 'customer',
        content: 'Public guidance for contacting customer support'
      }
    ]
  }));
  const knowledgePort = {
    async listMounts() {
      return { schema_version: 'assistant.knowledge_mounts.v1', mounts: [] };
    },
    async search(args) {
      return searchMountedKnowledge({ ...args, paths: [knowledgePath] });
    },
    async loadDocument(args) {
      return loadMountedKnowledgeDocument({ ...args, paths: [knowledgePath] });
    }
  };
  const session = createKnowledgeToolSession({ knowledgePort });

  const search = JSON.parse(await session.execute('search_knowledge', {
    query: 'private refund escalation workflow'
  }));
  const privateLoad = JSON.parse(await session.execute('load_knowledge_document', {
    id: 'private-evidence-role'
  }));

  assert.deepEqual(search.results.map((document) => document.id), []);
  assert.doesNotMatch(JSON.stringify({ search, privateLoad }), /INTERNAL_(?:TITLE|CONTENT)_SENTINEL/u);
  assert.equal(privateLoad.status, 'recoverable_error');
  assert.equal(privateLoad.error_code, 'knowledge_document_not_found');
});
