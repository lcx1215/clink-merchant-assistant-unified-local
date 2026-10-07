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

test('provider tool schemas contain generic configured workflow IDs, not a fixed vendor registry', () => {
  const toolsWithoutWorkflows = openAIKnowledgeTools({ skillsEnabled: false });
  assert.deepEqual(toolsWithoutWorkflows.map((tool) => tool.name), [
    'list_knowledge_mounts',
    'search_knowledge',
    'load_knowledge_document'
  ]);

  const loadWorkflow = openAIKnowledgeTools({ skillsEnabled: true })
    .find((tool) => tool.name === 'load_skill');
  assert.equal(loadWorkflow.parameters.properties.id.type, 'string');
  assert.equal('enum' in loadWorkflow.parameters.properties.id, false);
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
