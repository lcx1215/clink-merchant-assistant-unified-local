import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  askAssistant,
  assistantRequestErrorCode,
  fetchAssistantContextCards,
  fetchAssistantConversation,
  fetchAssistantConversations,
  fetchAssistantUpdates,
  streamAssistant,
} from './assistant-support';

const requestClientPost = vi.hoisted(() => vi.fn());

vi.mock('#/api/request', () => ({
  requestClient: {
    post: requestClientPost,
  },
}));

function assistantAnswer(reply: string) {
  return {
    reply,
    schema_version: 'assistant.response.v1',
    sources: [],
  };
}

describe('assistant support API contract', () => {
  beforeEach(() => {
    requestClientPost.mockReset();
    window.localStorage.clear();
    window.sessionStorage.clear();
    delete (
      window as Window & {
        __CLINK_ASSISTANT_BASE_URL__?: string;
      }
    ).__CLINK_ASSISTANT_BASE_URL__;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('streams through the same-origin customer support gateway route', async () => {
    const answer = assistantAnswer('Payment checked.');
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(
            `event: done\ndata: ${JSON.stringify({ answer })}\n\n`,
          ),
        );
        controller.close();
      },
    });
    const fetchMock = vi.fn().mockResolvedValue({
      body,
      ok: true,
      text: vi.fn(),
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      streamAssistant({
        caller: 'clinkbill-web-antd',
        conversation: {
          preferred_language: 'en-US',
        },
        message: 'Check this payment.',
        page_context: {
          product_area: 'Transactions',
          url: '/transactions',
        },
      }),
    ).resolves.toEqual(answer);

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      '/prod-api/customer-support-agent/v1/assistant/query-stream',
    );
    expect(init.credentials).toBe('same-origin');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual(
      expect.objectContaining({
        'Accept-Language': 'en-US',
        'Content-Language': 'en-US',
      }),
    );
    expect(JSON.parse(String(init.body))).toEqual(
      expect.objectContaining({
        caller: 'clinkbill-web-antd',
        conversation: {
          preferred_language: 'en-US',
        },
        message: 'Check this payment.',
        page_context: {
          product_area: 'Transactions',
          url: '/transactions',
        },
      }),
    );
  });

  it('keeps query and context cards on the standard gateway routes', async () => {
    requestClientPost
      .mockResolvedValueOnce(assistantAnswer('Payment checked.'))
      .mockResolvedValueOnce({
        cards: [],
        schema_version: 'assistant.context_cards.v1',
      });

    await askAssistant({
      caller: 'clinkbill-web-antd',
      message: 'Check this payment.',
    });
    await fetchAssistantContextCards({
      caller: 'clinkbill-web-antd',
      page_context: {
        product_area: 'Transactions',
      },
    });

    expect(requestClientPost).toHaveBeenNthCalledWith(
      1,
      '/prod-api/customer-support-agent/v1/assistant/query',
      expect.objectContaining({
        caller: 'clinkbill-web-antd',
        message: 'Check this payment.',
      }),
      expect.objectContaining({
        baseURL: window.location.origin,
        isTransformResponse: false,
      }),
    );
    expect(requestClientPost).toHaveBeenNthCalledWith(
      2,
      '/prod-api/customer-support-agent/v1/assistant/context-cards',
      expect.objectContaining({
        caller: 'clinkbill-web-antd',
        limit: 4,
        page_context: {
          product_area: 'Transactions',
        },
      }),
      expect.objectContaining({
        baseURL: window.location.origin,
        isTransformResponse: false,
      }),
    );
  });

  it('loads conversation history through same-origin read routes', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: vi.fn().mockResolvedValue(
          JSON.stringify({
            conversations: [
              {
                answer_preview: 'Use the API reference.',
                conversation_id: 'conversation_1',
                created_at: '2026-08-03T11:50:00.000Z',
                question: 'Where are the API docs?',
                received_at: '2026-08-03T12:00:00.000Z',
                summary: 'Use the API reference.',
                title: 'Where are the API docs?',
                turn_count: 2,
                updated_at: '2026-08-03T12:00:00.000Z',
              },
            ],
            schema_version: 'assistant.conversations.list.v1',
          }),
        ),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: vi.fn().mockResolvedValue(
          JSON.stringify({
            conversation_id: 'conversation_1',
            schema_version: 'assistant.conversation.detail.v1',
            turns: [
              {
                answer: 'Use the API reference.',
                conversation_id: 'conversation_1',
                question: 'Where are the API docs?',
              },
            ],
          }),
        ),
      });
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      fetchAssistantConversations({
        limit: 20,
        q: 'API docs',
        request_id: 'req_conversations',
      }),
    ).resolves.toMatchObject({
      conversations: [
        {
          conversation_id: 'conversation_1',
          created_at: '2026-08-03T11:50:00.000Z',
          summary: 'Use the API reference.',
          title: 'Where are the API docs?',
          turn_count: 2,
          updated_at: '2026-08-03T12:00:00.000Z',
        },
      ],
      schema_version: 'assistant.conversations.list.v1',
    });
    await expect(
      fetchAssistantConversation('conversation_1', {
        request_id: 'req_conversation',
      }),
    ).resolves.toMatchObject({
      conversation_id: 'conversation_1',
      schema_version: 'assistant.conversation.detail.v1',
    });

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/prod-api/customer-support-agent/v1/assistant/conversations?limit=20&q=API+docs',
      expect.objectContaining({
        credentials: 'same-origin',
        headers: expect.objectContaining({
          accept: 'application/json',
          'X-Request-Id': 'req_conversations',
        }),
        method: 'GET',
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/prod-api/customer-support-agent/v1/assistant/conversations/conversation_1',
      expect.objectContaining({
        credentials: 'same-origin',
        headers: expect.objectContaining({
          accept: 'application/json',
          'X-Request-Id': 'req_conversation',
        }),
        method: 'GET',
      }),
    );
  });

  it('loads product updates through the same-origin assistant read route', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: vi.fn().mockResolvedValue(
        JSON.stringify({
          schema_version: 'assistant.updates.list.v1',
          updates: [
            {
              id: 'update_reports',
              published_at: '2026-08-04T08:00:00.000Z',
              summary: 'Monitor support performance in one place.',
              title: 'Reports are now available',
              url: 'https://dashboard.clinkbill.com/updates/reports',
            },
          ],
        }),
      ),
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      fetchAssistantUpdates({
        limit: 12,
        preferred_language: 'zh-CN',
        request_id: 'req_updates',
      }),
    ).resolves.toMatchObject({
      schema_version: 'assistant.updates.list.v1',
      updates: [
        {
          id: 'update_reports',
          title: 'Reports are now available',
        },
      ],
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/prod-api/customer-support-agent/v1/assistant/updates?limit=12',
      expect.objectContaining({
        credentials: 'same-origin',
        headers: expect.objectContaining({
          accept: 'application/json',
          'Accept-Language': 'zh-CN',
          'Content-Language': 'zh-CN',
          'X-Request-Id': 'req_updates',
        }),
        method: 'GET',
      }),
    );
  });

  it('rejects failed and invalid conversation history responses', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        text: vi.fn().mockResolvedValue(
          JSON.stringify({
            error: {
              message: 'Conversation history failed.',
            },
          }),
        ),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: vi.fn().mockResolvedValue('not-json'),
      });
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchAssistantConversations()).rejects.toMatchObject({
      status: 500,
    });
    await expect(
      fetchAssistantConversation('conversation_invalid_json'),
    ).rejects.toMatchObject({
      code: 'assistant_invalid_json',
      status: 200,
    });
  });

  it('falls back to the non-streaming query when SSE fails before any delta', async () => {
    const answer = assistantAnswer('Fallback answer.');
    requestClientPost.mockResolvedValue(answer);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(
            [
              'event: start',
              'data: {"request_id":"req_stream_fallback"}',
              '',
              'event: error',
              'data: {"error":{"code":"provider_failed","message":"Assistant stream failed."}}',
              '',
              '',
            ].join('\n'),
          ),
        );
        controller.close();
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        body,
        ok: true,
        text: vi.fn(),
      }),
    );
    const onDone = vi.fn();

    await expect(
      streamAssistant(
        {
          caller: 'clinkbill-web-antd',
          message: 'Check this payment.',
          request_id: 'req_stream_fallback',
        },
        { onDone },
      ),
    ).resolves.toEqual(answer);

    expect(requestClientPost).toHaveBeenCalledOnce();
    expect(requestClientPost).toHaveBeenCalledWith(
      '/prod-api/customer-support-agent/v1/assistant/query',
      expect.objectContaining({
        request_id: 'req_stream_fallback',
      }),
      expect.objectContaining({
        headers: {
          'X-Request-Id': 'req_stream_fallback',
        },
      }),
    );
    expect(onDone).toHaveBeenCalledWith(answer);
  });

  it('does not fall back after the stream has emitted answer text', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(
            [
              'event: delta',
              'data: {"delta":"Partial answer."}',
              '',
              'event: error',
              'data: {"error":{"code":"provider_failed","message":"Assistant stream failed."}}',
              '',
              '',
            ].join('\n'),
          ),
        );
        controller.close();
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        body,
        ok: true,
        text: vi.fn(),
      }),
    );
    const onDelta = vi.fn();

    await expect(
      streamAssistant(
        {
          caller: 'clinkbill-web-antd',
          message: 'Check this payment.',
        },
        { onDelta },
      ),
    ).rejects.toMatchObject({
      code: 'provider_failed',
      name: 'AssistantRequestError',
    });

    expect(onDelta).toHaveBeenCalledWith('Partial answer.');
    expect(requestClientPost).not.toHaveBeenCalled();
  });

  it('does not fall back after the caller aborts the stream', async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn().mockImplementation(async () => {
      controller.abort();
      throw new DOMException('The operation was aborted.', 'AbortError');
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      streamAssistant(
        {
          caller: 'clinkbill-web-antd',
          message: 'Check this payment.',
        },
        {},
        {
          signal: controller.signal,
        },
      ),
    ).rejects.toMatchObject({
      name: 'AssistantRequestError',
    });

    expect(requestClientPost).not.toHaveBeenCalled();
  });

  it('extracts safe backend error codes and preserves HTTP status categories', () => {
    expect(
      assistantRequestErrorCode({
        code: 'ERR_BAD_REQUEST',
        response: {
          data: {
            error: {
              code: 'model_api_key_not_configured',
            },
          },
          status: 503,
        },
      }),
    ).toBe('model_api_key_not_configured');
    expect(
      assistantRequestErrorCode({
        code: 'ERR_BAD_REQUEST',
        response: {
          status: 429,
        },
      }),
    ).toBe('http_429');
  });
});
