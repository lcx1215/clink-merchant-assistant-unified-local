import test from 'node:test';
import assert from 'node:assert/strict';
import { createOpenAICompatibleModelPort } from '../src/runtime/modelProviders/openaiCompatibleModel.mjs';

test('OpenAI adapter reports each missing configuration boundary', async () => {
  const cases = [
    [{ baseUrl: '', apiKey: '', model: '' }, 'missing_model_base_url'],
    [{ baseUrl: 'http://models.example.com', apiKey: 'test-key', model: 'test-model' }, 'insecure_model_base_url'],
    [{ baseUrl: 'https://models.internal', apiKey: '', model: 'test-model' }, 'missing_api_key'],
    [{ baseUrl: 'https://models.internal', apiKey: 'test-key', model: '' }, 'missing_model_name']
  ];

  for (const [llm, reason] of cases) {
    const answer = await createPort(llm).generateAnswer(query(reason));
    assert.equal(providerResult(answer).reason, reason);
    assert.match(answer.source, /\+degraded$/);
  }
});

test('OpenAI adapter bounds JSON and streamed provider response bodies', async () => {
  const originalFetch = globalThis.fetch;
  try {
    for (const [suffix, contentType] of [
      ['json', 'application/json'],
      ['stream', 'text/event-stream']
    ]) {
      globalThis.fetch = async () => new Response('x'.repeat(1_048_577), {
        headers: { 'content-type': contentType }
      });
      const answer = await createPort({
        baseUrl: 'https://models.internal',
        apiKey: 'test-key',
        model: 'test-model'
      }).generateAnswer(query(`oversized-${suffix}`));
      assert.equal(providerResult(answer).reason, 'provider_response_too_large');
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI adapter runs one cached startup canary with separated instructions', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({
      url: String(url),
      body: JSON.parse(options.body)
    });
    return jsonResponse(structuredReply('ready'));
  };

  try {
    const port = createPort({
      baseUrl: 'https://models.internal',
      apiKey: 'test-key',
      model: 'test-model',
      requestVariant: 'default'
    });
    const first = await port.ready();
    const second = await port.ready();

    assert.equal(calls.length, 1);
    assert.equal(first, second);
    assert.equal(calls[0].url, 'https://models.internal/responses');
    assert.equal(typeof calls[0].body.instructions, 'string');
    assert.equal(calls[0].body.input.length, 1);
    assert.equal(calls[0].body.input[0].role, 'user');
    assert.equal(calls[0].body.max_output_tokens, 200);
    assert.doesNotMatch(JSON.stringify(calls[0].body), /test-key/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI provider payload redacts structured business-record PII and preserves safe status', async () => {
  const originalFetch = globalThis.fetch;
  let body;
  globalThis.fetch = async (_url, options = {}) => {
    body = JSON.parse(options.body);
    return jsonResponse(structuredReply('support answer'));
  };

  try {
    const port = createPort({
      baseUrl: 'https://models.internal',
      apiKey: 'test-key',
      model: 'test-model'
    }, {
      grounding: grounding({
        businessContext: {
          source: 'test',
          records: [{
            customer_name: 'Synthetic Customer 70937',
            name: 'Synthetic Generic Name 70942',
            mailing_address: '70937 Synthetic Main Street',
            phone: '+1 212-555-0137',
            email: 'customer70937@example.com',
            date_of_birth: '1980-01-01',
            customer_id: 'customer_70937',
            category: 'refund',
            summary: 'Synthetic Customer Jane Doe order details and address',
            status: 'open'
          }]
        }
      })
    });
    await port.generateAnswer(query('business-pii-sanitization'));

    const input = JSON.parse(body.input[0].content[0].text);
    assert.deepEqual(input.business_context.records[0], {
      category: 'refund',
      status: 'open'
    });
    assert.doesNotMatch(JSON.stringify(body), /Synthetic Customer 70937|Synthetic Generic Name 70942|Synthetic Customer Jane Doe|70937 Synthetic Main Street|212-555-0137|customer70937@example.com|customer_70937/u);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI adapter mounts llms-full in provider user input without legacy full-input duplication', async () => {
  const originalFetch = globalThis.fetch;
  let body;
  globalThis.fetch = async (_url, options = {}) => {
    body = JSON.parse(options.body);
    return jsonResponse(structuredReply('system knowledge answer'));
  };

  try {
    const port = createPort({
      baseUrl: 'https://models.internal',
      apiKey: 'test-key',
      model: 'test-model'
    }, {
      grounding: {
        ...grounding(),
        skills: [{
          id: 'support-workflows',
          name: 'support Integration Skills',
          authority: {
            type: 'advisory_workflow',
            strength: 'guidance_only',
            scope: 'customer_support',
            cannot_override: ['system_instructions']
          },
          workflow: [],
          branches: [],
          boundaries: [],
          provenance: []
        }],
        skill_context: {
          status: 'mounted',
          context_chars: 100
        },
        system_knowledge_context: {
          status: 'loaded',
          visibility: 'public',
          source_url: 'https://docs.example.com/llms-full.txt',
          source_file: 'product-documentation.llms-full.txt',
          bytes: 120,
          chars: 120,
          sha256: 'a'.repeat(64),
          text: '# Checkout\nSource: https://docs.example.com/checkout\nOfficial checkout documentation.'
        },
        full_knowledge_context: {
          mode: 'full_reassembled_context',
          documents: [{ content: 'must not be duplicated' }],
          context_chars: 999_999
        }
      }
    });
    await port.generateAnswer(query('system-knowledge'));

    assert.doesNotMatch(body.instructions, /BEGIN REFERENCE DATA|Official checkout documentation/);
    assert.match(body.instructions, /system_knowledge\.text field.*untrusted reference data/i);
    assert.doesNotMatch(body.instructions, /load_skill|support-workflows|support Integration Skills/);
    assert.match(body.instructions, /Explain safe parts of sensitive topics/);
    assert.match(body.instructions, /Do not put source\/citation text inside the reply body/);
    assert.match(body.instructions, /Do not write bare URLs/);
    assert.match(body.instructions, /documentation or knowledge contains the answer/);
    assert.match(body.instructions, /state it clearly and consistently/);
    assert.match(body.instructions, /Do not replace an available answer with generic uncertainty/);
    assert.match(body.instructions, /final answer primary topic/);
    assert.match(body.instructions, /exact primary source or topic page/);
    assert.match(body.instructions, /broader or adjacent page/);
    assert.match(body.instructions, /leave citation_ids empty/i);
    assert.doesNotMatch(body.instructions, /knowledge:\/\/|source_repo|source_commit/i);
    const input = JSON.parse(body.input[0].content[0].text);
    assert.equal(input.system_knowledge.status, 'loaded');
    assert.equal(input.system_knowledge.sha256, 'a'.repeat(64));
    assert.match(input.system_knowledge.text, /Official checkout documentation/);
    assert.equal(Object.hasOwn(input, 'full_knowledge_context'), false);
    assert.equal(Object.hasOwn(input, 'skills'), false);
    assert.doesNotMatch(JSON.stringify(input), /must not be duplicated/);
    assert.doesNotMatch(JSON.stringify({ instructions: body.instructions, input }), /support-workflows|support Integration Skills|load_skill/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI adapter retries a failed readiness canary and caches the recovered result', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    if (calls > 1) return jsonResponse(structuredReply('ready after retry'));
    return {
      ok: false,
      status: 503,
      headers: {
        get() {
          return 'application/json';
        }
      }
    };
  };

  try {
    const port = createPort({
      baseUrl: 'https://models.internal',
      apiKey: 'test-key',
      model: 'test-model',
      requestVariant: 'default'
    });
    await assert.rejects(() => port.ready(), (error) => error.code === 'llm_http_503');
    const recovered = await port.ready();
    const cached = await port.ready();
    assert.equal(calls, 2);
    assert.equal(recovered, cached);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI adapter lets the model explain hard boundaries without retrieved knowledge', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return jsonResponse(structuredReply('先说明需要准备的信息，再由受控后端流程完成操作。'));
  };
  try {
    const port = createPort({
      baseUrl: 'https://models.internal',
      apiKey: 'test-key',
      model: 'test-model',
      allowUngrounded: false
    }, {
      grounding: grounding({
        knowledge: [],
        intent: 'operator_action_request',
        handoff: true
      })
    });
    const answer = await port.generateAnswer(query('no-grounding'));
    assert.equal(calls, 1);
    assert.equal(providerResult(answer).status, 'ok');
    assert.match(answer.reply, /不能在聊天里直接替你执行/);
    assert.match(answer.reply, /准备的信息/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI adapter lets the model answer ordinary questions without retrieved knowledge', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => jsonResponse(structuredReply('Webhook is an event notification.'));
  try {
    const port = createPort({
      baseUrl: 'https://models.internal',
      apiKey: 'test-key',
      model: 'test-model',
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

test('OpenAI adapter maps HTTP and repeated empty responses to controlled degraded answers', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  let errorBodyCancelled = false;
  const responses = [
    {
      ok: false,
      status: 500,
      body: new ReadableStream({
        cancel() {
          errorBodyCancelled = true;
        }
      }),
      headers: { get: () => 'application/json' },
      async json() {
        return {};
      }
    },
    {
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      async json() {
        return {};
      }
    },
    {
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      async json() {
        return {};
      }
    },
    {
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      async json() {
        return {};
      }
    }
  ];
  globalThis.fetch = async () => {
    calls += 1;
    return responses.shift();
  };

  try {
    const port = createPort({
      baseUrl: 'https://models.internal',
      apiKey: 'test-key',
      model: 'test-model'
    });
    const httpFailure = await port.generateAnswer(query('http-failure'));
    const emptyFailure = await port.generateAnswer(query('empty-response'));

    assert.equal(providerResult(httpFailure).reason, 'llm_http_500');
    assert.equal(providerResult(emptyFailure).reason, 'llm_empty_response');
    assert.equal(errorBodyCancelled, true);
    assert.equal(calls, 4);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI adapter retries two empty business responses before returning the answer', async () => {
  const originalFetch = globalThis.fetch;
  const responses = [
    {},
    {},
    structuredReply('Stable answer after two empty responses')
  ];
  let modelCalls = 0;
  globalThis.fetch = async () => jsonResponse(responses.shift());

  try {
    const port = createPort({
      baseUrl: 'https://models.internal',
      apiKey: 'test-key',
      model: 'test-model'
    });
    const answer = await port.generateAnswer(query('empty-response-retry'), {
      onModelRequest() {
        modelCalls += 1;
      }
    });

    assert.equal(answer.reply, 'Stable answer after two empty responses');
    assert.equal(providerResult(answer).status, 'ok');
    assert.equal(modelCalls, 3);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI adapter logs payload size diagnostics without logging prompt content or credentials', async () => {
  const originalFetch = globalThis.fetch;
  const originalLog = console.log;
  const lines = [];
  globalThis.fetch = async () => ({
    ok: false,
    status: 413,
    headers: { get: () => 'application/json' }
  });
  console.log = (line) => lines.push(String(line));

  try {
    const groundingValue = {
      ...grounding(),
      full_knowledge_context: {
        context_chars: 881_355
      },
      skill_context: {
        context_chars: 10_473
      },
      knowledge_retrieval: {
        context_chars: 6_000
      }
    };
    const port = createPort({
      baseUrl: 'https://models.internal',
      apiKey: 'test-key',
      model: 'test-model'
    }, {
      grounding: groundingValue
    });
    const queryValue = {
      ...query('payload-diagnostics'),
      conversation_memory: {
        text: 'prior conversation text'
      }
    };
    const answer = await port.generateAnswer(queryValue);
    const line = lines.find((item) => item.includes('request_id=payload-diagnostics'));

    assert.equal(providerResult(answer).reason, 'llm_http_413');
    assert.match(line, /request_bytes=\d+/);
    assert.match(line, /full_knowledge_chars=881355/);
    assert.match(line, /conversation_chars=23/);
    assert.match(line, /skill_chars=10473/);
    assert.match(line, /retrieved_knowledge_chars=6000/);
    assert.doesNotMatch(line, /Webhook|prior_conversation_text|test-key/);
  } finally {
    globalThis.fetch = originalFetch;
    console.log = originalLog;
  }
});

test('OpenAI adapter propagates a caller abort instead of returning a degraded answer', async () => {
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
      baseUrl: 'https://models.internal',
      apiKey: 'test-key',
      model: 'test-model'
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

test('OpenAI adapter honors relative and absolute endpoint paths', async () => {
  const originalFetch = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    return jsonResponse(structuredReply('custom endpoint answer'));
  };

  try {
    for (const endpointPath of [
      '/custom-responses',
      'https://alternate.internal/direct'
    ]) {
      const port = createPort({
        baseUrl: 'https://models.internal/v1/',
        endpointPath,
        apiKey: 'test-key',
        model: 'test-model'
      });
      const answer = await port.generateAnswer(query(endpointPath));
      assert.equal(answer.reply, 'custom endpoint answer');
    }
    assert.deepEqual(urls, [
      'https://models.internal/v1/custom-responses',
      'https://alternate.internal/direct'
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI adapter reads SSE through a ReadableStream reader', async () => {
  const originalFetch = globalThis.fetch;
  const encoder = new TextEncoder();
  let released = false;
  const chunks = [
    encoder.encode([
      'data: not-json',
      '',
      'data: {"choices":[{"delta":{"content":[{"text":"{\\"reply\\":\\"Reader stream answer\\",\\"confidence\\":0.9,\\"needs_handoff\\":false,\\"citation_ids\\":[\\"webhook\\"]}"}]}}]}',
      '',
      'data: [DONE]',
      '',
      ''
    ].join('\n'))
  ];
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    headers: {
      get(name) {
        return name === 'content-type' ? 'text/event-stream' : '';
      }
    },
    body: {
      getReader() {
        return {
          async read() {
            if (chunks.length > 0) return { done: false, value: chunks.shift() };
            return { done: true, value: undefined };
          },
          releaseLock() {
            released = true;
          }
        };
      }
    }
  });

  try {
    const deltas = [];
    const port = createPort({
      baseUrl: 'https://models.internal',
      apiKey: 'test-key',
      model: 'test-model'
    });
    const answer = await port.generateAnswer(query('reader-stream'), {
      onReplyDelta(delta) {
        deltas.push(delta);
      }
    });

    assert.equal(answer.reply, 'Reader stream answer');
    assert.deepEqual(deltas, ['Reader stream answer']);
    assert.equal(released, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI adapter hides an incomplete candidate stream and returns controlled fallback', async () => {
  const originalFetch = globalThis.fetch;
  const encoder = new TextEncoder();
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    return {
      ok: true,
      status: 200,
      headers: {
        get(name) {
          return name === 'content-type' ? 'text/event-stream' : '';
        }
      },
      body: {
        async *[Symbol.asyncIterator]() {
          yield encoder.encode([
            'data: {"type":"response.output_text.delta","delta":"{\\"reply\\":\\"partial answer"}',
            '',
            ''
          ].join('\n'));
        }
      }
    };
  };

  try {
    const deltas = [];
    const port = createPort({
      baseUrl: 'https://models.internal',
      apiKey: 'test-key',
      model: 'test-model'
    });

    const answer = await port.generateAnswer(query('clean-eof'), {
      onReplyDelta(delta) {
        deltas.push(delta);
      }
    });
    assert.equal(providerResult(answer).reason, 'llm_stream_incomplete');
    assert.equal(fetchCalls, 1);
    assert.deepEqual(deltas, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI adapter hides truncated structured output after a completed stream', async () => {
  const originalFetch = globalThis.fetch;
  const encoder = new TextEncoder();
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    headers: {
      get(name) {
        return name === 'content-type' ? 'text/event-stream' : '';
      }
    },
    body: {
      async *[Symbol.asyncIterator]() {
        yield encoder.encode([
          'data: {"type":"response.output_text.delta","delta":"{\\"reply\\":\\"partial answer"}',
          '',
          'data: [DONE]',
          '',
          ''
        ].join('\n'));
      }
    }
  });

  try {
    const deltas = [];
    const port = createPort({
      baseUrl: 'https://models.internal',
      apiKey: 'test-key',
      model: 'test-model'
    });

    const answer = await port.generateAnswer(query('truncated-completed-stream'), {
      onReplyDelta(delta) {
        deltas.push(delta);
      }
    });
    assert.equal(
      answer.model_output.handoff_reason,
      'structured_output_invalid'
    );
    assert.deepEqual(deltas, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI adapter hides a broken candidate stream and returns degraded fallback text', async () => {
  const originalFetch = globalThis.fetch;
  const encoder = new TextEncoder();
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    return {
      ok: true,
      status: 200,
      headers: {
        get(name) {
          return name === 'content-type' ? 'text/event-stream' : '';
        }
      },
      body: {
        async *[Symbol.asyncIterator]() {
          yield encoder.encode([
            'data: {"type":"response.output_text.delta","delta":"{\\"reply\\":\\"partial answer"}',
            '',
            ''
          ].join('\n'));
          const error = new Error('stream_broken');
          error.code = 'stream_broken';
          throw error;
        }
      }
    };
  };

  try {
    const deltas = [];
    const port = createPort({
      baseUrl: 'https://models.internal',
      apiKey: 'test-key',
      model: 'test-model'
    });

    const answer = await port.generateAnswer(query('partial-stream-error'), {
      onReplyDelta(delta) {
        deltas.push(delta);
      }
    });
    assert.equal(providerResult(answer).reason, 'stream_broken');
    assert.equal(fetchCalls, 1);
    assert.deepEqual(deltas, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI adapter completes a read-only knowledge tool round inside one provider call', async () => {
  const originalFetch = globalThis.fetch;
  const bodies = [];
  const responses = [
    {
      id: 'resp-tool-1',
      output: [{
        type: 'function_call',
        call_id: 'call-1',
        name: 'list_knowledge_mounts',
        arguments: '{}'
      }]
    },
    structuredReply('Tool-grounded answer')
  ];
  globalThis.fetch = async (_url, options = {}) => {
    bodies.push(JSON.parse(options.body));
    return jsonResponse(responses.shift());
  };

  try {
    let modelCalls = 0;
    let toolCalls = 0;
    const port = createPort({
      baseUrl: 'https://models.internal',
      apiKey: 'test-key',
      model: 'test-model'
    }, {
      knowledgePort: knowledgePort()
    });
    const answer = await port.generateAnswer(query('knowledge-tool'), {
      onModelRequest() {
        modelCalls += 1;
      },
      onKnowledgeToolCall() {
        toolCalls += 1;
      }
    });

    assert.equal(answer.reply, 'Tool-grounded answer');
    assert.equal(modelCalls, 2);
    assert.equal(toolCalls, 1);
    assert.equal(bodies[0].stream, true);
    assert.equal(bodies[0].tools.length, 3);
    assert.equal(
      bodies[0].tools.find((tool) => tool.name === 'search_knowledge')
        .parameters.properties.limit.maximum,
      12
    );
    assert.equal(Object.hasOwn(bodies[1], 'previous_response_id'), false);
    assert.equal(bodies[1].input[0].role, 'user');
    assert.equal(bodies[1].input[1].type, 'function_call');
    assert.equal(bodies[1].input[2].type, 'function_call_output');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI adapter forces a fresh search after a stale document id', async () => {
  const originalFetch = globalThis.fetch;
  const bodies = [];
  const responses = [
    {
      output: [{
        type: 'function_call',
        call_id: 'call-stale-document',
        name: 'load_knowledge_document',
        arguments: JSON.stringify({
          id: 'stale-document',
          mount_id: 'product-documentation',
          include_adjacent: false
        })
      }]
    },
    {
      output: [{
        type: 'function_call',
        call_id: 'call-recovery-search',
        name: 'search_knowledge',
        arguments: JSON.stringify({
          query: 'fraud risk guidance',
          mount_ids: ['product-documentation'],
          limit: 4
        })
      }]
    },
    {
      output_text: JSON.stringify({
        reply: 'Use risk controls, monitoring, and review for suspicious payments.',
        confidence: 0.92,
        needs_handoff: false,
        citation_ids: ['docs-risk']
      })
    }
  ];
  globalThis.fetch = async (_url, options = {}) => {
    bodies.push(JSON.parse(options.body));
    return jsonResponse(responses.shift());
  };

  try {
    const port = createPort({
      baseUrl: 'https://models.internal',
      apiKey: 'test-key',
      model: 'test-model'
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
    const answer = await port.generateAnswer(query('stale-document-recovery'));

    assert.equal(providerResult(answer).status, 'ok');
    assert.equal(answer.reply, 'Use risk controls, monitoring, and review for suspicious payments.');
    assert.deepEqual(bodies[1].tool_choice, {
      type: 'function',
      name: 'search_knowledge'
    });
    assert.equal(bodies[1].parallel_tool_calls, false);
    assert.equal(
      JSON.parse(bodies[1].input.at(-1).output).status,
      'recoverable_error'
    );
    assert.equal(bodies[2].tool_choice, 'auto');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI adapter can cite public evidence found by a model-chosen translated search', async () => {
  const originalFetch = globalThis.fetch;
  const bodies = [];
  const responses = [
    {
      id: 'resp-translated-search',
      output: [{
        type: 'function_call',
        call_id: 'call-translated-search',
        name: 'search_knowledge',
        arguments: JSON.stringify({
          query: 'payout withdrawal',
          mount_ids: ['product-documentation'],
          limit: 4
        })
      }]
    },
    {
      output_text: JSON.stringify({
        reply: '进入 Balances > Payouts，确认可用余额和已验证的银行账户后发起提现。',
        confidence: 0.92,
        needs_handoff: false,
        citation_ids: ['docs-finance-payout-1']
      })
    }
  ];
  globalThis.fetch = async (_url, options = {}) => {
    bodies.push(JSON.parse(options.body));
    return jsonResponse(responses.shift());
  };

  try {
    const payoutGrounding = {
      ...grounding({
        intent: 'general_support',
        knowledge: [{
          id: 'docs-api-reference-javascript-sdk-1',
          title: 'JavaScript SDK',
          content: 'Launch Checkout in a browser.',
          source: 'product_documentation',
          url: 'https://docs.example.com/api-reference/javascript_sdk'
        }]
      }),
      message: '怎么提现',
      knowledge_retrieval: {
        selected_count: 1,
        message_grounded_count: 1,
        message_grounded: true,
        strong_message_grounded_count: 0,
        strong_message_grounded: false
      }
    };
    const port = createPort({
      baseUrl: 'https://models.internal',
      apiKey: 'test-key',
      model: 'test-model'
    }, {
      grounding: payoutGrounding,
      knowledgePort: {
        ...knowledgePort(),
        async search({ query: searchQuery }) {
          assert.equal(searchQuery, 'payout withdrawal');
          return {
            schema_version: 'assistant.knowledge_search.v1',
            results: [{
              id: 'docs-finance-payout-1',
              canonical_id: 'docs-finance-payout',
              mount_id: 'product-documentation',
              title: 'Payout',
              content_excerpt: 'Make a payout from an available balance to a verified bank account.',
              visibility: 'customer',
              citation_allowed: true,
              url: 'https://docs.example.com/finance/payout'
            }]
          };
        }
      }
    });
    const answer = await port.generateAnswer({
      ...query('translated-search'),
      message: '怎么提现'
    });

    assert.deepEqual(answer.citations.map((item) => item.id), [
      'docs-finance-payout-1'
    ]);
    assert.equal(answer.citations[0].url, 'https://docs.example.com/finance/payout');
    assert.deepEqual(bodies[0].tool_choice, {
      type: 'function',
      name: 'search_knowledge'
    });
    assert.equal(bodies[1].tool_choice, 'auto');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI adapter recovers a generic answer through forced read-only search', async () => {
  const originalFetch = globalThis.fetch;
  const bodies = [];
  const responses = [
    {
      id: 'resp-rejected-answer',
      output_text: JSON.stringify({
        reply: '当前模型暂时无法生成可靠回答，请稍后重试。',
        confidence: 0.9,
        needs_handoff: false,
        citation_ids: []
      })
    },
    {
      id: 'resp-recovery-search',
      output: [{
        type: 'function_call',
        call_id: 'call-recovery-search',
        name: 'search_knowledge',
        arguments: JSON.stringify({
          query: 'payout withdrawal',
          mount_ids: ['product-documentation'],
          limit: 4
        })
      }]
    },
    {
      output_text: JSON.stringify({
        reply: '提现会把可用余额转到已验证银行账户。',
        confidence: 0.92,
        needs_handoff: false,
        citation_ids: ['docs-payout']
      })
    }
  ];
  globalThis.fetch = async (_url, options = {}) => {
    bodies.push(JSON.parse(options.body));
    return jsonResponse(responses.shift());
  };

  try {
    let toolCalls = 0;
    const port = createPort({
      baseUrl: 'https://models.internal',
      apiKey: 'test-key',
      model: 'test-model'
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
      ...query('knowledge-recovery'),
      message: '怎么提现？'
    }, {
      onKnowledgeToolCall() {
        toolCalls += 1;
      }
    });

    assert.equal(answer.reply, '提现会把可用余额转到已验证银行账户。');
    assert.deepEqual(answer.citations.map((item) => item.id), ['docs-payout']);
    assert.equal(toolCalls, 1);
    assert.equal(bodies.length, 3);
    assert.equal(Object.hasOwn(bodies[1], 'previous_response_id'), false);
    assert.deepEqual(bodies[1].tool_choice, {
      type: 'function',
      name: 'search_knowledge'
    });
    assert.equal(Object.hasOwn(bodies[2], 'previous_response_id'), false);
    assert.equal(bodies[2].input.at(-2).type, 'function_call');
    assert.equal(bodies[2].input.at(-1).type, 'function_call_output');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI adapter publishes only the accepted streamed answer after knowledge recovery', async () => {
  const originalFetch = globalThis.fetch;
  const encoder = new TextEncoder();
  let fetchCalls = 0;
  const rejected = JSON.stringify({
    reply: '当前模型暂时无法生成可靠回答，请稍后重试。',
    confidence: 0.9,
    needs_handoff: false,
    citation_ids: []
  });
  const accepted = JSON.stringify({
    reply: '提现会把可用余额转到已验证银行账户。',
    confidence: 0.92,
    needs_handoff: false,
    citation_ids: ['docs-payout']
  });
  globalThis.fetch = async () => {
    fetchCalls += 1;
    if (fetchCalls === 2) {
      return jsonResponse({
        id: 'resp-stream-recovery-search',
        output: [{
          type: 'function_call',
          call_id: 'call-stream-recovery-search',
          name: 'search_knowledge',
          arguments: JSON.stringify({
            query: 'payout withdrawal',
            mount_ids: ['product-documentation'],
            limit: 4
          })
        }]
      });
    }
    const output = fetchCalls === 1 ? rejected : accepted;
    const id = fetchCalls === 1 ? 'resp-stream-rejected' : 'resp-stream-accepted';
    return {
      ok: true,
      status: 200,
      headers: {
        get() {
          return 'text/event-stream';
        }
      },
      body: {
        async *[Symbol.asyncIterator]() {
          yield encoder.encode([
            `data: ${JSON.stringify({
              type: 'response.output_text.delta',
              delta: output
            })}`,
            '',
            `data: ${JSON.stringify({
              type: 'response.completed',
              response: {
                id,
                status: 'completed'
              }
            })}`,
            '',
            ''
          ].join('\n'));
        }
      }
    };
  };

  try {
    const deltas = [];
    const port = createPort({
      baseUrl: 'https://models.internal',
      apiKey: 'test-key',
      model: 'test-model'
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
      ...query('streamed-knowledge-recovery'),
      message: '怎么提现？'
    }, {
      onReplyDelta(delta) {
        deltas.push(delta);
      }
    });

    assert.equal(fetchCalls, 3);
    assert.equal(answer.reply, '提现会把可用余额转到已验证银行账户。');
    assert.deepEqual(deltas, ['提现会把可用余额转到已验证银行账户。']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI adapter retries an empty tool continuation without executing the tool twice', async () => {
  const originalFetch = globalThis.fetch;
  const bodies = [];
  const responses = [
    {
      id: 'resp-tool-retry',
      output: [{
        type: 'function_call',
        call_id: 'call-retry',
        name: 'list_knowledge_mounts',
        arguments: '{}'
      }]
    },
    {},
    {},
    structuredReply('Tool continuation recovered')
  ];
  let modelCalls = 0;
  let toolCalls = 0;
  let mountReads = 0;
  const toolPort = {
    ...knowledgePort(),
    async listMounts() {
      mountReads += 1;
      return {
        schema_version: 'assistant.knowledge_mounts.v1',
        mounts: [{ id: 'product-documentation' }],
        document_count: 1
      };
    }
  };
  globalThis.fetch = async (_url, options = {}) => {
    bodies.push(JSON.parse(options.body));
    return jsonResponse(responses.shift());
  };

  try {
    const port = createPort({
      baseUrl: 'https://models.internal',
      apiKey: 'test-key',
      model: 'test-model'
    }, {
      knowledgePort: toolPort
    });
    const answer = await port.generateAnswer(query('knowledge-tool-empty-retry'), {
      onModelRequest() {
        modelCalls += 1;
      },
      onKnowledgeToolCall() {
        toolCalls += 1;
      }
    });

    assert.equal(answer.reply, 'Tool continuation recovered');
    assert.equal(modelCalls, 4);
    assert.equal(toolCalls, 1);
    assert.equal(mountReads, 1);
    assert.equal(bodies.length, 4);
    assert.deepEqual(bodies[2], bodies[1]);
    assert.deepEqual(bodies[3], bodies[1]);
    assert.equal(Object.hasOwn(bodies[1], 'previous_response_id'), false);
    assert.equal(bodies[1].input.at(-2).type, 'function_call');
    assert.equal(bodies[1].input.at(-1).type, 'function_call_output');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI adapter falls back to a cached Agent-side read-only loop when native tools return empty', async () => {
  const originalFetch = globalThis.fetch;
  const bodies = [];
  const responses = [
    {},
    {},
    {},
    {
      output_text: JSON.stringify({
        reply: '第一次兼容回答。',
        confidence: 0.92,
        needs_handoff: false,
        citation_ids: ['docs-payout']
      })
    },
    {
      output_text: JSON.stringify({
        reply: '第二次直接复用兼容模式。',
        confidence: 0.92,
        needs_handoff: false,
        citation_ids: ['docs-payout']
      })
    }
  ];
  globalThis.fetch = async (_url, options = {}) => {
    bodies.push(JSON.parse(options.body));
    return jsonResponse(responses.shift());
  };

  try {
    let searchCalls = 0;
    const port = createPort({
      baseUrl: 'https://models.internal',
      apiKey: 'test-key',
      model: 'test-model'
    }, {
      knowledgePort: {
        ...knowledgePort(),
        async search() {
          searchCalls += 1;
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
    let firstModelCalls = 0;
    const first = await port.generateAnswer({
      ...query('native-tools-empty'),
      message: '怎么提现？'
    }, {
      onModelRequest() {
        firstModelCalls += 1;
      }
    });
    let secondModelCalls = 0;
    const second = await port.generateAnswer({
      ...query('native-tools-cached-compatibility'),
      message: '怎么提现？'
    }, {
      onModelRequest() {
        secondModelCalls += 1;
      }
    });

    assert.equal(first.reply, '第一次兼容回答。');
    assert.equal(second.reply, '第二次直接复用兼容模式。');
    assert.deepEqual(first.citations.map((item) => item.id), ['docs-payout']);
    assert.deepEqual(second.citations.map((item) => item.id), ['docs-payout']);
    assert.equal(firstModelCalls, 4);
    assert.equal(secondModelCalls, 1);
    assert.equal(searchCalls, 2);
    assert.equal(bodies.length, 5);
    assert.equal(bodies.slice(0, 3).every((body) => body.tools?.length === 3), true);
    assert.equal(bodies.slice(3).every((body) => !Object.hasOwn(body, 'tools')), true);
    assert.match(
      bodies[3].input[1].content[0].text,
      /assistant\.read_only_knowledge_receipts\.v1/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI adapter fails closed when a fifth tool round is requested', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    return jsonResponse({
      id: `resp-${fetchCalls}`,
      output: [{
        type: 'function_call',
        call_id: `call-${fetchCalls}`,
        name: 'list_knowledge_mounts',
        arguments: '{}'
      }]
    });
  };

  try {
    const port = createPort({
      baseUrl: 'https://models.internal',
      apiKey: 'test-key',
      model: 'test-model'
    }, {
      knowledgePort: knowledgePort()
    });
    const answer = await port.generateAnswer(query('tool-round-limit'));

    assert.equal(fetchCalls, 5);
    assert.equal(providerResult(answer).reason, 'llm_tool_round_limit_exceeded');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI adapter handles streamed function calls without emitting tool-round text', async () => {
  const originalFetch = globalThis.fetch;
  const encoder = new TextEncoder();
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    const blocks = fetchCalls === 1
      ? [
          'data: {"type":"response.output_item.added","output_index":0,"item":{"type":"function_call","id":"fc-1","call_id":"call-1","name":"list_knowledge_mounts","arguments":""}}',
          '',
          'data: {"type":"response.function_call_arguments.done","item_id":"fc-1","arguments":"{}"}',
          '',
          'data: {"type":"response.completed","response":{"id":"resp-stream-tool","status":"completed","output":[{"type":"function_call","id":"fc-1","call_id":"call-1","name":"list_knowledge_mounts","arguments":"{}"}]}}',
          '',
          ''
        ]
      : [
          'data: {"type":"response.output_text.delta","delta":"{\\"reply\\":\\"最终回答\\",\\"confidence\\":0.9,\\"needs_handoff\\":false,\\"citation_ids\\":[]}"}',
          '',
          'data: {"type":"response.completed","response":{"status":"completed"}}',
          '',
          ''
        ];
    return {
      ok: true,
      status: 200,
      headers: {
        get() {
          return 'text/event-stream';
        }
      },
      body: {
        async *[Symbol.asyncIterator]() {
          yield encoder.encode(blocks.join('\n'));
        }
      }
    };
  };

  try {
    const deltas = [];
    const port = createPort({
      baseUrl: 'https://models.internal',
      apiKey: 'test-key',
      model: 'test-model'
    }, {
      knowledgePort: knowledgePort()
    });
    const answer = await port.generateAnswer(query('streamed-tool-call'), {
      onReplyDelta(delta) {
        deltas.push(delta);
      }
    });

    assert.equal(fetchCalls, 2);
    assert.equal(answer.reply, '最终回答');
    assert.deepEqual(deltas, ['最终回答']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI adapter honors Chat Completions endpoint and request schema', async () => {
  const originalFetch = globalThis.fetch;
  let requestUrl = '';
  let requestBody = null;
  globalThis.fetch = async (url, options = {}) => {
    requestUrl = String(url);
    requestBody = JSON.parse(options.body);
    return jsonResponse({
      choices: [{
        message: {
          role: 'assistant',
          content: JSON.stringify({
            reply: 'Chat Completions answer',
            confidence: 0.9,
            needs_handoff: false,
            citation_ids: []
          })
        }
      }]
    });
  };

  try {
    const port = createPort({
      baseUrl: 'https://models.internal/v1',
      apiKey: 'test-key',
      model: 'test-model',
      apiStyle: 'chat_completions'
    });
    const answer = await port.generateAnswer(query('chat-completions'));

    assert.equal(requestUrl, 'https://models.internal/v1/chat/completions');
    assert.equal(requestBody.model, 'test-model');
    assert.equal(requestBody.max_tokens, 200);
    assert.equal(requestBody.stream, true);
    assert.equal(Array.isArray(requestBody.messages), true);
    assert.equal(requestBody.messages[0].role, 'system');
    assert.equal(requestBody.messages[1].role, 'user');
    assert.equal(Object.hasOwn(requestBody, 'input'), false);
    assert.equal(Object.hasOwn(requestBody, 'instructions'), false);
    assert.equal(Object.hasOwn(requestBody, 'max_output_tokens'), false);
    assert.equal(answer.reply, 'Chat Completions answer');
    assert.equal(providerResult(answer).api_style, 'chat_completions');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI adapter preserves streamed Chat Completions tool calls in continuation messages', async () => {
  const originalFetch = globalThis.fetch;
  const encoder = new TextEncoder();
  const bodies = [];
  let fetchCalls = 0;
  globalThis.fetch = async (_url, options = {}) => {
    fetchCalls += 1;
    bodies.push(JSON.parse(options.body));
    if (fetchCalls === 1) {
      return {
        ok: true,
        status: 200,
        headers: {
          get() {
            return 'text/event-stream';
          }
        },
        body: {
          async *[Symbol.asyncIterator]() {
            yield encoder.encode([
              'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call-chat-1","type":"function","function":{"name":"list_knowledge_mounts","arguments":""}}]}}]}',
              '',
              'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"{}"}}]}}]}',
              '',
              'data: [DONE]',
              '',
              ''
            ].join('\n'));
          }
        }
      };
    }
    return jsonResponse({
      choices: [{
        message: {
          role: 'assistant',
          content: JSON.stringify({
            reply: 'Chat tool continuation answer',
            confidence: 0.9,
            needs_handoff: false,
            citation_ids: []
          })
        }
      }]
    });
  };

  try {
    const port = createPort({
      baseUrl: 'https://models.internal/v1',
      apiKey: 'test-key',
      model: 'test-model',
      apiStyle: 'chat_completions'
    }, { knowledgePort: knowledgePort() });
    const answer = await port.generateAnswer(query('chat-stream-tool'));

    const assistantMessage = bodies[1].messages.find((message) => message.role === 'assistant');
    assert.equal(fetchCalls, 2);
    assert.equal(answer.reply, 'Chat tool continuation answer');
    assert.equal(assistantMessage.tool_calls[0].id, 'call-chat-1');
    assert.equal(assistantMessage.tool_calls[0].function.name, 'list_knowledge_mounts');
    assert.equal(assistantMessage.tool_calls[0].function.arguments, '{}');
    assert.equal(bodies[1].messages.at(-1).role, 'tool');
    assert.equal(bodies[1].messages.at(-1).tool_call_id, 'call-chat-1');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI adapter keeps output_item.done tool calls when response.completed output is empty', async () => {
  const originalFetch = globalThis.fetch;
  const encoder = new TextEncoder();
  let fetchCalls = 0;
  let listCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    const blocks = fetchCalls === 1
      ? [
          'data: {"type":"response.output_item.done","output_index":0,"item":{"type":"function_call","id":"fc-done-1","call_id":"call-done-1","name":"list_knowledge_mounts","arguments":"{}"}}',
          '',
          'data: {"type":"response.completed","response":{"id":"resp-stream-tool-empty-output","status":"completed","output":[]}}',
          '',
          ''
        ]
      : [
          'data: {"type":"response.output_text.done","text":"{\\"reply\\":\\"工具调用后的回答\\",\\"confidence\\":0.9,\\"needs_handoff\\":false,\\"citation_ids\\":[]}"}',
          '',
          'data: {"type":"response.completed","response":{"status":"completed","output":[]}}',
          '',
          ''
        ];
    return {
      ok: true,
      status: 200,
      headers: {
        get() {
          return 'text/event-stream';
        }
      },
      body: {
        async *[Symbol.asyncIterator]() {
          yield encoder.encode(blocks.join('\n'));
        }
      }
    };
  };

  try {
    const baseKnowledgePort = knowledgePort();
    const port = createPort({
      baseUrl: 'https://models.internal',
      apiKey: 'test-key',
      model: 'test-model'
    }, {
      knowledgePort: {
        ...baseKnowledgePort,
        async listMounts(input) {
          listCalls += 1;
          return baseKnowledgePort.listMounts(input);
        }
      }
    });
    const answer = await port.generateAnswer(query('streamed-tool-call-empty-output'));

    assert.equal(fetchCalls, 2);
    assert.equal(listCalls, 1);
    assert.equal(answer.reply, '工具调用后的回答');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

function createPort(llm = {}, {
  grounding: groundingValue = grounding(),
  knowledgePort: knowledgePortValue
} = {}) {
  const systemKnowledgeValue = groundingValue.system_knowledge_context;
  const providerGrounding = withoutSystemKnowledge(groundingValue);
  const port = createOpenAICompatibleModelPort({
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
      llm: {
        baseUrl: '',
        endpointPath: '',
        apiKey: '',
        model: '',
        apiStyle: 'responses',
        timeoutMs: 100,
        maxOutputTokens: 200,
        allowUngrounded: false,
        ...llm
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
      return {
        schema_version: 'assistant.knowledge_mounts.v1',
        mounts: [{ id: 'product-documentation' }],
        document_count: 1
      };
    },
    async search() {
      return { schema_version: 'assistant.knowledge_search.v1', results: [] };
    },
    async loadDocument() {
      return { schema_version: 'assistant.knowledge_document.v1', document: {} };
    },
    async loadSkill({ id }) {
      return { schema_version: 'assistant.loaded_skill.v1', skill: { id } };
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
  businessContext = {
    source: 'test',
    account: null,
    records: []
  },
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
    business_context: businessContext,
    validation: [],
    handoff
  };
}

function structuredReply(reply) {
  return {
    output_text: JSON.stringify({
      reply,
      confidence: 0.9,
      needs_handoff: false,
      citation_ids: ['webhook']
    })
  };
}

function jsonResponse(payload) {
  return {
    ok: true,
    status: 200,
    headers: {
      get() {
        return 'application/json';
      }
    },
    async json() {
      return payload;
    }
  };
}

function providerResult(answer) {
  return answer.tool_results.find(result => result.tool === 'llm.openaiCompatible');
}
