import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../src/config.mjs';
import { createDefaultRuntime } from '../src/runtime/defaultRuntime.mjs';
import { KNOWLEDGE_CHUNK_OVERLAP } from '../src/agent/knowledgeChunks.mjs';
import { sanitizeKnowledgeText } from '../src/agent/contextAudit.mjs';
import {
  createKnowledgeToolSession,
  KNOWLEDGE_TOOL_LIMITS,
  openAIKnowledgeTools,
  shouldForceKnowledgeSearch
} from '../src/runtime/modelProviders/knowledgeTools.mjs';

const packageRoot = path.resolve(import.meta.dirname, '../../..');
const config = loadConfig({
  WORKSPACE_ROOT: packageRoot,
  AGENT_PACKAGE_ROOT: packageRoot,
  AGENT_MODEL_PROVIDER: 'disabled',
  ASSISTANT_KNOWLEDGE_ENABLED: 'true',
  ASSISTANT_KNOWLEDGE_MODE: 'system-full',
  ASSISTANT_SYSTEM_KNOWLEDGE_ENABLED: 'true'
});

test('knowledge tools expose all four fixed mounts and all configured stored documents', async () => {
  const runtime = createDefaultRuntime(config);
  const result = await runtime.knowledge.listMounts({});
  const expectedDocumentCount = config.knowledgePaths.reduce((count, filePath) => {
    const bundle = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return count + (Array.isArray(bundle.documents) ? bundle.documents.length : 0);
  }, 0);

  assert.deepEqual(result.mounts.map((mount) => mount.id), [
    'payments-support',
    'clink-official-docs',
    'clink-integ-skills',
    'clink-payment-skills'
  ]);
  assert.equal(result.document_count, expectedDocumentCount);
  assert.equal(result.mounts.every((mount) => mount.uri === `knowledge://${mount.id}`), true);
});

test('every official topic page can be found through read-only exact-URL search', async () => {
  const runtime = createDefaultRuntime(config);
  const officialBundle = JSON.parse(fs.readFileSync(config.clinkOfficialDocsPath, 'utf8'));
  const pages = [...new Map(
    officialBundle.documents
      .filter((document) => (
        document.source === 'official_clink_docs'
        && document.source_kind === 'llms-full'
        && document.url
      ))
      .map((document) => {
        const page = officialBundle.documents
          .filter((candidate) => (
            candidate.source === 'official_clink_docs'
            && candidate.source_kind === 'llms-full'
            && candidate.url === document.url
          ))
          .sort((left, right) => (
            Number(left.chunk_index || 0) - Number(right.chunk_index || 0)
          ));
        return [document.url, page];
      })
  ).values()];

  for (const page of pages) {
    const expectedUrl = page[0].url;
    const result = await runtime.knowledge.search({
      query: expectedUrl,
      mount_ids: ['clink-official-docs'],
      limit: 3
    });
    const match = result.results.find((document) => (
      document.url === expectedUrl
      && document.source_kind === 'llms-full'
    ));
    assert.ok(match, expectedUrl);
    const loaded = await runtime.knowledge.loadDocument({
      id: match.id,
      mount_id: match.mount_id
    });
    assert.equal(
      loaded.document.content,
      sanitizeKnowledgeText(
        reassembleStoredPage(page),
        Number.MAX_SAFE_INTEGER
      ),
      expectedUrl
    );
  }
});

test('search results always load by canonical ID and remain compatible with chunk IDs', async () => {
  const runtime = createDefaultRuntime(config);
  const result = await runtime.knowledge.search({
    query: '本地项目怎么用 CLI 创建 webhook endpoint，并把 signing secret 同步到环境变量？',
    limit: 8
  });

  assert.equal(result.results.length, 8);
  for (const item of result.results) {
    const loaded = await runtime.knowledge.loadDocument({
      id: item.id,
      mount_id: item.mount_id
    });
    assert.equal(loaded.document.canonical_id, item.canonical_id);
    assert.ok(loaded.document.content);
  }

  const chunked = result.results.find((item) => item.document_id !== item.id);
  assert.ok(chunked);
  const loadedFromChunk = await runtime.knowledge.loadDocument({
    id: chunked.document_id,
    mount_id: chunked.mount_id
  });
  assert.equal(loadedFromChunk.document.canonical_id, chunked.canonical_id);
});

test('exact document loading preserves code, examples, tables, warnings, and verification steps', async () => {
  const runtime = createDefaultRuntime(config);
  const result = await runtime.knowledge.search({
    query: 'https://docs.clinkbill.com/agent-integration',
    mount_ids: ['clink-official-docs'],
    limit: 3
  });
  const page = result.results.find((item) => (
    item.url === 'https://docs.clinkbill.com/agent-integration'
  ));
  assert.ok(page);

  const loaded = await runtime.knowledge.loadDocument({
    id: page.id,
    mount_id: page.mount_id
  });
  assert.match(loaded.document.content, /Install clink-integ-skills from:/u);
  assert.match(loaded.document.content, /mkdir -p ~\/\.codex\/skills/u);
  assert.match(loaded.document.content, /Give it the sandbox key only/u);
  assert.match(loaded.document.content, /4242 4242 4242 4242/u);
  assert.match(loaded.document.content, /merchantReferenceId and sessionId/u);
});

test('model tools remain read-only while allowing deeper understanding', () => {
  const tools = openAIKnowledgeTools();
  const names = tools.map((tool) => tool.name);

  assert.deepEqual(names, [
    'list_knowledge_mounts',
    'search_knowledge',
    'load_knowledge_document',
    'load_skill'
  ]);
  assert.deepEqual(KNOWLEDGE_TOOL_LIMITS, {
    maxRounds: 4,
    maxCalls: 8
  });
  assert.equal(tools.every((tool) => (
    tool.strict === true
    && tool.parameters.additionalProperties === false
    && tool.parameters.required.length
      === Object.keys(tool.parameters.properties).length
  )), true);
  assert.equal(tools.every((tool) => (
    /read-only|advisory/iu.test(tool.description)
  )), true);
  assert.doesNotMatch(
    names.join(' '),
    /(?:execute|command|cli|secret|deploy|restart|register|write|delete)/iu
  );
});

test('weak or absent retrieval forces a model-chosen read-only search', () => {
  const grounding = {
    message: '怎么提现',
    detection: { intent: 'general_support' },
    knowledge_retrieval: {
      selected_count: 3,
      message_grounded_count: 1,
      message_grounded: true,
      strong_message_grounded_count: 0,
      strong_message_grounded: false
    }
  };

  assert.equal(shouldForceKnowledgeSearch({ message: '怎么提现' }, grounding), true);
  assert.equal(shouldForceKnowledgeSearch({ message: '你好' }, grounding), false);
  assert.equal(shouldForceKnowledgeSearch({ message: '怎么提现' }, {
    ...grounding,
    knowledge_retrieval: {
      ...grounding.knowledge_retrieval,
      strong_message_grounded_count: 1,
      strong_message_grounded: true
    }
  }), false);
  assert.equal(shouldForceKnowledgeSearch({
    message: '怎么创建 webhook endpoint？'
  }, {
    ...grounding,
    knowledge_retrieval: {
      selected_count: 3,
      strong_message_grounded_count: 1,
      strong_message_grounded: true,
      api_operation_query: true,
      exact_api_operation_found: false
    }
  }), true);
  assert.equal(shouldForceKnowledgeSearch({ message: '怎么提现' }, {
    ...grounding,
    knowledge_retrieval: {
      selected_count: 0,
      message_grounded_count: 0,
      message_grounded: false,
      strong_message_grounded_count: 0,
      strong_message_grounded: false
    }
  }), true);
});

test('real weak candidates across unrelated topics trigger the same read-only search path', async () => {
  const runtime = createDefaultRuntime(config);
  for (const message of [
    '怎么用 AI Agent 接入',
    '怎么做上线前检查',
    'Webhook 是什么？'
  ]) {
    const knowledge = await runtime.knowledge.retrieve({
      message,
      pageContext: {
        title: '主页 - Clink',
        product_area: 'Dashboard',
        visible_section: 'analytics'
      },
      limit: 6
    });
    assert.equal(knowledge.retrieval_meta.strong_message_grounded, false, message);
    assert.equal(shouldForceKnowledgeSearch({ message }, {
      message,
      detection: { intent: 'general_support' },
      knowledge_retrieval: knowledge.retrieval_meta
    }), true, message);
  }

  const preciseMessage = 'payment execution skill 怎么理解';
  const preciseKnowledge = await runtime.knowledge.retrieve({
    message: preciseMessage,
    pageContext: {},
    limit: 6
  });
  assert.equal(preciseKnowledge.retrieval_meta.strong_message_grounded, true);
  assert.equal(shouldForceKnowledgeSearch({ message: preciseMessage }, {
    message: preciseMessage,
    detection: { intent: 'general_support' },
    knowledge_retrieval: preciseKnowledge.retrieval_meta
  }), false);
});

test('read-only tool sessions allow eight calls and reject a ninth', async () => {
  const session = createKnowledgeToolSession({
    knowledgePort: {
      async listMounts() {
        return { mounts: [] };
      },
      async search({ query }) {
        return { query, results: [] };
      },
      async loadDocument() {
        return { document: {} };
      },
      async loadSkill() {
        return { skill: {} };
      }
    }
  });

  for (let index = 0; index < 8; index += 1) {
    await session.execute('search_knowledge', {
      query: `query-${index}`
    });
  }
  assert.equal(session.usage.calls, 8);
  await assert.rejects(
    () => session.execute('search_knowledge', { query: 'query-9' }),
    error => error.code === 'llm_knowledge_tool_call_limit_exceeded'
  );
});

test('read-only tool sessions recover from stale document ids through a fresh search', async () => {
  const session = createKnowledgeToolSession({
    knowledgePort: {
      async listMounts() {
        return { mounts: [] };
      },
      async search() {
        return {
          results: [{
            id: 'current-document',
            canonical_id: 'current-document',
            mount_id: 'clink-official-docs'
          }]
        };
      },
      async loadDocument() {
        const error = new Error('knowledge_document_not_found');
        error.code = 'knowledge_document_not_found';
        throw error;
      },
      async loadSkill() {
        return { skill: {} };
      }
    }
  });

  const failedLoad = JSON.parse(await session.execute(
    'load_knowledge_document',
    {
      id: 'stale-document',
      mount_id: 'clink-official-docs',
      include_adjacent: false
    }
  ));
  assert.equal(failedLoad.status, 'recoverable_error');
  assert.equal(failedLoad.next_tool, 'search_knowledge');
  assert.equal(session.trace.pending_recovery_tool, 'search_knowledge');

  await session.execute('search_knowledge', {
    query: 'current document',
    mount_ids: ['clink-official-docs'],
    limit: 4
  });
  assert.equal(session.trace.pending_recovery_tool, '');
  assert.deepEqual(session.trace.search_document_ids, ['current-document']);
});

test('tool sessions retain only public evidence for final citation validation', async () => {
  const session = createKnowledgeToolSession({
    knowledgePort: {
      async listMounts() {
        return { mounts: [] };
      },
      async search() {
        return {
          results: [
            {
              id: 'docs-finance-payout-1',
              canonical_id: 'docs-finance-payout',
              mount_id: 'clink-official-docs',
              title: 'Payout',
              content_excerpt: 'Make a payout from an available balance.',
              citation_allowed: true,
              url: 'https://docs.clinkbill.com/finance/payout'
            },
            {
              id: 'private-skill',
              mount_id: 'clink-payment-skills',
              title: 'Internal Skill',
              content_excerpt: 'Advisory only.',
              citation_allowed: false,
              url: 'https://github.com/example/private-skill'
            }
          ]
        };
      },
      async loadDocument() {
        return { document: {} };
      },
      async loadSkill() {
        return { skill: {} };
      }
    }
  });

  await session.execute('search_knowledge', {
    query: 'payout withdrawal'
  });

  assert.deepEqual(session.evidence.map((item) => item.id), [
    'docs-finance-payout-1'
  ]);
  assert.equal(session.evidence[0].content, 'Make a payout from an available balance.');
});

test('knowledge tools reject arbitrary mounts and only load the two registered Skills', async () => {
  const runtime = createDefaultRuntime(config);

  await assert.rejects(
    () => runtime.knowledge.search({
      query: 'webhook',
      mount_ids: ['../../private']
    }),
    (error) => error.code === 'knowledge_mount_invalid'
  );
  await assert.rejects(
    () => runtime.knowledge.loadSkill({ id: 'openclaw-payment-compat' }),
    (error) => error.code === 'skill_id_invalid'
  );

  const loaded = await runtime.knowledge.loadSkill({ id: 'clink-payment-skills' });
  assert.equal(loaded.skill.id, 'clink-payment-skills');
  assert.equal(Array.isArray(loaded.skill.workflow), true);
  assert.equal(Array.isArray(loaded.skill.branches), true);
});

test('read-only knowledge search can return twelve targeted results without changing default grounding', async () => {
  const runtime = createDefaultRuntime(config);
  const grounding = await runtime.knowledge.retrieve({
    message: 'subscription payment status webhook'
  });
  const result = await runtime.knowledge.search({
    query: 'subscription payment status webhook',
    limit: 12
  });

  assert.equal(grounding.length <= 6, true);
  assert.equal(result.schema_version, 'assistant.knowledge_search.v1');
  assert.equal(result.results.length, 12);
  assert.equal(result.results.every((item) => (
    Boolean(
      item.id
      && item.document_id
      && item.canonical_id
      && item.mount_id
      && item.source
      && item.source_kind
    )
  )), true);
});

function reassembleStoredPage(documents = []) {
  let content = '';
  for (const document of documents) {
    const next = String(document.content || '').trim();
    if (!next) continue;
    if (!content) {
      content = next;
      continue;
    }
    const maxOverlap = Math.min(
      KNOWLEDGE_CHUNK_OVERLAP,
      content.length,
      next.length
    );
    let overlap = 0;
    for (let length = maxOverlap; length > 0; length -= 1) {
      if (content.endsWith(next.slice(0, length))) {
        overlap = length;
        break;
      }
    }
    content += overlap > 0
      ? next.slice(overlap)
      : `\n\n${next}`;
  }
  return content;
}
