import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { loadConfig } from '../src/config.mjs';
import { createDefaultRuntime } from '../src/runtime/defaultRuntime.mjs';
import {
  createKnowledgeToolSession,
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
