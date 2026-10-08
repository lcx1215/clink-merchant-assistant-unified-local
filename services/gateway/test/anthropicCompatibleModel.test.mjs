import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnthropicCompatibleModelPort } from '../src/runtime/modelProviders/anthropicCompatibleModel.mjs';

test('anthropic adapter falls back for missing configuration and explains ungrounded hard boundaries', async () => {
  const missing = createPort({
    baseUrl: 'not-a-url',
    model: 'claude-test',
    apiKey: ''
  });
  const missingAnswer = await missing.generateAnswer(query('missing-config'));
  assert.match(missingAnswer.source, /\+degraded$/);
  assert.equal(providerResult(missingAnswer).reason, 'missing_api_key');

  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              reply: '先说明需要准备的信息，再由受控后端流程完成操作。',
              confidence: 0.9,
              needs_handoff: false,
              citation_ids: []
            })
          }]
        };
      }
    };
  };
  try {
    const noGrounding = createPort({
      baseUrl: 'https://anthropic.internal',
      model: 'claude-test',
      apiKey: 'test-key',
      allowUngrounded: false
    }, {
      grounding: grounding({
        knowledge: [],
        intent: 'operator_action_request',
        handoff: true
      })
    });
    const noGroundingAnswer = await noGrounding.generateAnswer(query('no-grounding'));
    assert.equal(calls, 1);
    assert.equal(providerResult(noGroundingAnswer).status, 'ok');
    assert.match(noGroundingAnswer.reply, /不能在聊天里直接替你执行/);
    assert.match(noGroundingAnswer.reply, /准备的信息/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('anthropic adapter rejects provider response bodies above the configured safety ceiling', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('x'.repeat(1_048_577), {
    headers: { 'content-type': 'application/json' }
  });
  try {
    const answer = await createPort({
      baseUrl: 'https://anthropic.internal',
      model: 'claude-test',
      apiKey: 'test-key'
    }).generateAnswer(query('oversized-response'));
    assert.equal(providerResult(answer).reason, 'provider_response_too_large');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('anthropic adapter runs and caches a bounded startup canary', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({
      url: String(url),
      headers: options.headers,
      body: JSON.parse(options.body)
    });
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              reply: 'ready',
              confidence: 1,
              needs_handoff: false,
              citation_ids: []
            })
          }]
        };
      }
    };
  };

  try {
    const port = createPort({
      baseUrl: 'https://anthropic.internal',
      model: 'claude-test',
      apiKey: 'test-key'
    });
    const first = await port.ready();
    const second = await port.ready();

    assert.equal(calls.length, 1);
    assert.equal(first, second);
    assert.equal(calls[0].url, 'https://anthropic.internal/v1/messages');
    assert.equal(calls[0].headers['x-api-key'], 'test-key');
    assert.equal(calls[0].body.max_tokens, 200);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('anthropic adapter retries a failed readiness canary and caches recovery', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  let errorBodyCancelled = false;
  globalThis.fetch = async () => {
    calls += 1;
    if (calls === 1) {
      return {
        ok: false,
        status: 503,
        body: new ReadableStream({
          cancel() {
            errorBodyCancelled = true;
          }
        }),
        headers: { get: () => 'application/json' },
        async json() {
          return { error: { message: 'temporary provider outage' } };
        }
      };
    }
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              reply: 'ready after retry',
              confidence: 1,
              needs_handoff: false,
              citation_ids: []
            })
          }]
        };
      }
    };
  };

  try {
    const port = createPort({
      baseUrl: 'https://anthropic.internal',
      model: 'claude-test',
      apiKey: 'test-key'
    });
    await assert.rejects(() => port.ready());
    const recovered = await port.ready();
    const cached = await port.ready();
    assert.equal(calls, 2);
    assert.equal(errorBodyCancelled, true);
    assert.equal(recovered, cached);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('anthropic adapter lets the model answer ordinary questions without retrieved knowledge', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    async json() {
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            reply: 'Webhook is an event notification.',
            confidence: 0.9,
            needs_handoff: false,
            citation_ids: []
          })
        }]
      };
    }
  });
  try {
    const port = createPort({
      baseUrl: 'https://anthropic.internal',
      model: 'claude-test',
      apiKey: 'test-key',
      allowUngrounded: false
    }, {
      grounding: grounding({ knowledge: [], intent: 'general_support' })
    });
    const answer = await port.generateAnswer(query('ordinary-no-grounding'));
    assert.equal(answer.reply, 'Webhook is an event notification.');
    assert.equal(providerResult(answer).status, 'ok');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('anthropic adapter mounts llms-full in provider user input', async () => {
  const originalFetch = globalThis.fetch;
  let body;
  globalThis.fetch = async (_url, options = {}) => {
    body = JSON.parse(options.body);
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              reply: 'system knowledge answer',
              confidence: 0.9,
              needs_handoff: false,
              citation_ids: []
            })
          }]
        };
      }
    };
  };

  try {
    const port = createPort({
      baseUrl: 'https://anthropic.internal',
      model: 'claude-test',
      apiKey: 'test-key'
    }, {
      grounding: {
        ...grounding(),
        system_knowledge_context: {
          status: 'loaded',
          visibility: 'public',
          source_url: 'https://docs.example.com/llms-full.txt',
          source_file: 'product-documentation.llms-full.txt',
          bytes: 100,
          chars: 100,
          sha256: 'b'.repeat(64),
          text: '# Webhooks\nSource: https://docs.example.com/webhooks\nOfficial webhook documentation.'
        }
      }
    });
    await port.generateAnswer(query('anthropic-system-knowledge'));

    assert.doesNotMatch(body.system, /BEGIN REFERENCE DATA|Official webhook documentation/);
    assert.match(body.system, /system_knowledge\.text field.*untrusted reference data/i);
    const input = JSON.parse(body.messages[0].content);
    assert.equal(input.system_knowledge.status, 'loaded');
    assert.match(input.system_knowledge.text, /Official webhook documentation/);
    assert.equal(Object.hasOwn(input, 'full_knowledge_context'), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('anthropic adapter maps HTTP and empty responses to controlled degraded answers', async () => {
  const originalFetch = globalThis.fetch;
  const responses = [
    {
      ok: false,
      status: 503,
      async json() {
        return {};
      }
    },
    {
      ok: true,
      status: 200,
      async json() {
        return { content: [{ type: 'text', text: '' }] };
      }
    }
  ];
  globalThis.fetch = async () => responses.shift();

  try {
    const port = createPort({
      baseUrl: 'https://anthropic.internal/',
      model: 'claude-test',
      apiKey: 'test-key'
    });
    const httpFailure = await port.generateAnswer(query('http-failure'));
    const emptyFailure = await port.generateAnswer(query('empty-response'));

    assert.equal(providerResult(httpFailure).reason, 'anthropic_http_503');
    assert.equal(providerResult(emptyFailure).reason, 'anthropic_empty_response');
    assert.match(httpFailure.source, /\+degraded$/);
    assert.match(emptyFailure.source, /\+degraded$/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('anthropic adapter propagates a caller abort instead of returning a degraded answer', async () => {
  const originalFetch = globalThis.fetch;
  const controller = new AbortController();
  let fetchSignal;
  globalThis.fetch = async (_url, options = {}) => new Promise((resolve, reject) => {
    fetchSignal = options.signal;
    options.signal.addEventListener('abort', () => {
      reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    }, { once: true });
  });

  try {
    const port = createPort({
      baseUrl: 'https://anthropic.internal',
      model: 'claude-test',
      apiKey: 'test-key'
    });
    const pending = port.generateAnswer(query('caller-abort'), {
      grounding: grounding({ intent: 'general_support' }),
      signal: controller.signal
    });
    await new Promise(resolve => setImmediate(resolve));
    controller.abort(Object.assign(new Error('client disconnected'), {
      code: 'client_disconnected'
    }));

    await assert.rejects(
      () => pending,
      error => error?.code === 'client_disconnected'
    );
    assert.equal(fetchSignal.aborted, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('anthropic adapter returns only the final answer after a read-only knowledge tool round', async () => {
  const originalFetch = globalThis.fetch;
  const bodies = [];
  const responses = [
    {
      content: [{
        type: 'tool_use',
        id: 'toolu-1',
        name: 'load_knowledge_document',
        input: { id: 'public-product-doc' }
      }]
    },
    {
      content: [{
        type: 'text',
        text: JSON.stringify({
          reply: 'Anthropic tool-grounded answer',
          confidence: 0.9,
          needs_handoff: false,
          citation_ids: []
        })
      }]
    }
  ];
  globalThis.fetch = async (_url, options = {}) => {
    bodies.push(JSON.parse(options.body));
    return {
      ok: true,
      status: 200,
      async json() {
        return responses.shift();
      }
    };
  };

  try {
    let modelCalls = 0;
    let toolCalls = 0;
    const deltas = [];
    const port = createPort({
      baseUrl: 'https://anthropic.internal',
      model: 'claude-test',
      apiKey: 'test-key'
    }, {
      knowledgePort: {
        ...knowledgePort(),
        async loadDocument() {
          return {
            document: {
              id: 'public-product-doc',
              title: 'Public product documentation',
              content: 'Public customer documentation.',
              visibility: 'customer'
            }
          };
        }
      }
    });
    const answer = await port.generateAnswer(query('anthropic-tool'), {
      onModelRequest() {
        modelCalls += 1;
      },
      onKnowledgeToolCall() {
        toolCalls += 1;
      },
      onReplyDelta(delta) {
        deltas.push(delta);
      }
    });

    assert.equal(answer.reply, 'Anthropic tool-grounded answer');
    assert.equal(modelCalls, 2);
    assert.equal(toolCalls, 1);
    assert.equal(bodies[0].tools.length, 3);
    assert.equal(bodies[1].messages.at(-1).content[0].type, 'tool_result');
    assert.deepEqual(deltas, ['Anthropic tool-grounded answer']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('anthropic adapter forces a fresh search after a stale document id', async () => {
  const originalFetch = globalThis.fetch;
  const bodies = [];
  const responses = [
    {
      content: [{
        type: 'tool_use',
        id: 'toolu-stale-document',
        name: 'load_knowledge_document',
        input: {
          id: 'stale-document',
          mount_id: 'product-documentation',
          include_adjacent: false
        }
      }]
    },
    {
      content: [{
        type: 'tool_use',
        id: 'toolu-recovery-search',
        name: 'search_knowledge',
        input: {
          query: 'fraud risk guidance',
          mount_ids: ['product-documentation'],
          limit: 4
        }
      }]
    },
    {
      content: [{
        type: 'text',
        text: JSON.stringify({
          reply: 'Use risk controls, monitoring, and review for suspicious payments.',
          confidence: 0.92,
          needs_handoff: false,
          citation_ids: ['docs-risk']
        })
      }]
    }
  ];
  globalThis.fetch = async (_url, options = {}) => {
    bodies.push(JSON.parse(options.body));
    return {
      ok: true,
      status: 200,
      async json() {
        return responses.shift();
      }
    };
  };

  try {
    const port = createPort({
      baseUrl: 'https://anthropic.internal',
      model: 'claude-test',
      apiKey: 'test-key'
    }, {
      knowledgePort: {
        ...knowledgePort(),
        async loadDocument() {
          const error = new Error('knowledge_document_not_found');
          error.code = 'knowledge_document_not_found';
          throw error;
        },
        async search() {
          return {
            results: [{
              id: 'docs-risk',
              canonical_id: 'docs-risk',
              mount_id: 'product-documentation',
              content_excerpt: 'Use risk controls and monitor suspicious payments.',
              visibility: 'customer',
              citation_allowed: true,
              url: 'https://docs.example.com/guides/risk/fraud'
            }]
          };
        }
      }
    });
    const answer = await port.generateAnswer(query('anthropic-stale-document-recovery'));

    assert.equal(providerResult(answer).status, 'ok');
    assert.equal(answer.reply, 'Use risk controls, monitoring, and review for suspicious payments.');
    assert.deepEqual(bodies[1].tool_choice, {
      type: 'tool',
      name: 'search_knowledge'
    });
    assert.equal(
      JSON.parse(bodies[1].messages.at(-1).content[0].content).status,
      'recoverable_error'
    );
    assert.deepEqual(bodies[2].tool_choice, { type: 'auto' });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('anthropic adapter can cite public evidence returned by read-only search', async () => {
  const originalFetch = globalThis.fetch;
  const bodies = [];
  const responses = [
    {
      content: [{
        type: 'tool_use',
        id: 'toolu-search',
        name: 'search_knowledge',
        input: {
          query: 'invoice history',
          mount_ids: ['product-documentation'],
          limit: 4
        }
      }]
    },
    {
      content: [{
        type: 'text',
        text: JSON.stringify({
          reply: '在 Billing 的 Invoices 页面查看发票记录。',
          confidence: 0.9,
          needs_handoff: false,
          citation_ids: ['invoice']
        })
      }]
    }
  ];
  globalThis.fetch = async (_url, options = {}) => {
    bodies.push(JSON.parse(options.body));
    return {
      ok: true,
      status: 200,
      async json() {
        return responses.shift();
      }
    };
  };

  try {
    const invoiceGrounding = {
      ...grounding({
        intent: 'general_support',
        knowledge: [{
          id: 'webhook',
          title: 'Webhook',
          content: 'Receive event notifications.',
          source: 'product_documentation',
          url: 'https://docs.example.com/integration#webhooks'
        }]
      }),
      message: '发票在哪里看',
      knowledge_retrieval: {
        selected_count: 1,
        message_grounded_count: 1,
        message_grounded: true,
        strong_message_grounded_count: 0,
        strong_message_grounded: false
      }
    };
    const port = createPort({
      baseUrl: 'https://anthropic.internal',
      model: 'claude-test',
      apiKey: 'test-key'
    }, {
      grounding: invoiceGrounding,
      knowledgePort: {
        ...knowledgePort(),
        async search({ query: searchQuery }) {
          assert.equal(searchQuery, 'invoice history');
          return {
            schema_version: 'assistant.knowledge_search.v1',
            results: [{
              id: 'invoice',
              canonical_id: 'invoice',
              mount_id: 'product-documentation',
              title: 'Invoice',
              content_excerpt: 'Review invoice history from Billing > Invoices.',
              visibility: 'customer',
              citation_allowed: true,
              url: 'https://docs.example.com/guides/billing/invoice'
            }]
          };
        }
      }
    });
    const answer = await port.generateAnswer({
      ...query('anthropic-search-citation'),
      message: '发票在哪里看'
    });

    assert.deepEqual(answer.citations.map((item) => item.id), ['invoice']);
    assert.equal(answer.citations[0].url, 'https://docs.example.com/guides/billing/invoice');
    assert.deepEqual(bodies[0].tool_choice, {
      type: 'tool',
      name: 'search_knowledge'
    });
    assert.deepEqual(bodies[1].tool_choice, { type: 'auto' });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('anthropic adapter recovers a generic answer through forced read-only search', async () => {
  const originalFetch = globalThis.fetch;
  const bodies = [];
  const responses = [
    {
      content: [{
        type: 'text',
        text: JSON.stringify({
          reply: 'Unable to provide a reliable answer. Try again later.',
          confidence: 0.9,
          needs_handoff: false,
          citation_ids: []
        })
      }]
    },
    {
      content: [{
        type: 'tool_use',
        id: 'toolu-recovery-search',
        name: 'search_knowledge',
        input: {
          query: 'payout withdrawal',
          mount_ids: ['product-documentation'],
          limit: 4
        }
      }]
    },
    {
      content: [{
        type: 'text',
        text: JSON.stringify({
          reply: 'Payouts move available funds to a verified bank account.',
          confidence: 0.92,
          needs_handoff: false,
          citation_ids: ['docs-payout']
        })
      }]
    }
  ];
  globalThis.fetch = async (_url, options = {}) => {
    bodies.push(JSON.parse(options.body));
    return {
      ok: true,
      status: 200,
      async json() {
        return responses.shift();
      }
    };
  };

  try {
    let toolCalls = 0;
    const port = createPort({
      baseUrl: 'https://anthropic.internal',
      model: 'claude-test',
      apiKey: 'test-key'
    }, {
      knowledgePort: {
        ...knowledgePort(),
        async search() {
          return {
            schema_version: 'assistant.knowledge_search.v1',
            results: [{
              id: 'docs-payout',
              title: 'Payout',
              content_excerpt: 'Withdraw available funds to a verified bank account.',
              source: 'product_documentation',
              visibility: 'customer',
              citation_allowed: true,
              url: 'https://docs.example.com/cn/finance/payout'
            }]
          };
        }
      }
    });
    const answer = await port.generateAnswer({
      ...query('anthropic-knowledge-recovery'),
      message: 'How do payouts work?'
    }, {
      onKnowledgeToolCall() {
        toolCalls += 1;
      }
    });

    assert.equal(
      answer.reply,
      'Payouts move available funds to a verified bank account.'
    );
    assert.deepEqual(answer.citations.map((item) => item.id), ['docs-payout']);
    assert.equal(toolCalls, 1);
    assert.equal(bodies.length, 3);
    assert.deepEqual(bodies[1].tool_choice, {
      type: 'tool',
      name: 'search_knowledge'
    });
    assert.equal(bodies[2].messages.at(-1).content[0].type, 'tool_result');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('anthropic adapter allows four read-only tool rounds and fails closed on the fifth', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          content: [{
            type: 'tool_use',
            id: `toolu-${fetchCalls}`,
            name: 'list_knowledge_mounts',
            input: {}
          }]
        };
      }
    };
  };

  try {
    const port = createPort({
      baseUrl: 'https://anthropic.internal',
      model: 'claude-test',
      apiKey: 'test-key'
    }, {
      knowledgePort: knowledgePort()
    });
    const answer = await port.generateAnswer(query('anthropic-tool-round-limit'));

    assert.equal(fetchCalls, 5);
    assert.equal(providerResult(answer).reason, 'llm_tool_round_limit_exceeded');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

function createPort(anthropic = {}, {
  grounding: groundingValue = grounding(),
  knowledgePort: knowledgePortValue
} = {}) {
  const systemKnowledgeValue = groundingValue.system_knowledge_context;
  const providerGrounding = withoutSystemKnowledge(groundingValue);
  const port = createAnthropicCompatibleModelPort({
    config: {
      assistant: {
        product: 'Customer Support',
        knowledgeBase: 'Customer Support',
        confidenceThreshold: 0.68
      },
      model: {
        remoteConfidence: 0.78
      },
      modelGateway: {
        structuredOutput: true
      },
      anthropic: {
        baseUrl: '',
        model: '',
        apiKey: '',
        version: '2023-06-01',
        timeoutMs: 100,
        maxOutputTokens: 200,
        allowUngrounded: false,
        ...anthropic
      }
    },
    knowledgePort: knowledgePortValue,
    systemKnowledge: systemKnowledgeRuntime(systemKnowledgeValue)
  });
  return {
    ...port,
    generateAnswer(queryValue, context = {}) {
      return port.generateAnswer(queryValue, {
        ...context,
        grounding: withoutSystemKnowledge(context.grounding || providerGrounding)
      });
    }
  };
}

function withoutSystemKnowledge(value = {}) {
  const {
    system_knowledge_context: _systemKnowledgeContext,
    ...groundingValue
  } = value;
  return groundingValue;
}

function systemKnowledgeRuntime(value = {}) {
  const current = value?.status
    ? value
    : {
        schema_version: 'assistant.system_knowledge.v1',
        status: 'unavailable',
        authority: 'reference_data_only',
        text: ''
      };
  return {
    current() {
      return current;
    },
    async ready() {
      return current;
    }
  };
}

function knowledgePort() {
  return {
    async listMounts() {
      return { schema_version: 'assistant.knowledge_mounts.v1', mounts: [] };
    },
    async search() {
      return { schema_version: 'assistant.knowledge_search.v1', results: [] };
    },
    async loadDocument() {
      return { schema_version: 'assistant.knowledge_document.v1', document: {} };
    },
    async loadSkill({ id }) {
      return {
        schema_version: 'assistant.loaded_skill.v1',
        skill: { id, workflow: [], branches: [] }
      };
    }
  };
}

function query(requestId) {
  return {
    request_id: requestId,
    message: 'Webhook 验签失败怎么办？',
    page_context: {},
    conversation: {}
  };
}

function grounding({
  knowledge = [{
    id: 'webhook',
    title: 'Webhook',
    content: 'Verify the configured callback.',
    source: 'test'
  }],
  intent = 'docs_qa',
  handoff = false
} = {}) {
  return {
    message: 'Webhook 验签失败怎么办？',
    user: {},
    pageContext: {},
    detection: {
      intent,
      confidence: 0.8
    },
    knowledge,
    billing: {
      source: 'test',
      customer: { verified: false },
      transactions: [],
      invoices: [],
      subscriptions: []
    },
    validation: [],
    handoff
  };
}

function providerResult(answer) {
  return answer.tool_results.find(result => result.tool === 'llm.anthropicCompatible');
}
