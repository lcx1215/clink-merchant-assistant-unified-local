import type { VueWrapper } from '@vue/test-utils';
import type { ComponentPublicInstance } from 'vue';

import { flushPromises, mount } from '@vue/test-utils';
import { nextTick } from 'vue';

import { i18n } from '@vben/locales';
import { preferences } from '@vben/preferences';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import AssistantChatLog from './assistant-chat-log.vue';
import AssistantSupport from './assistant-support.vue';

interface StreamAnswer {
  intent?: string;
  reply: string;
  schema_version: string;
  sources: Array<{
    id: string;
    label: string;
    title: string;
    url: string;
  }>;
}

interface StreamHandlers {
  onDelta?: (delta: string) => void;
}

const apiMocks = vi.hoisted(() => ({
  assistantRequestErrorCode: vi.fn(
    (error: unknown) => (error as undefined | { code?: string })?.code || '',
  ),
  fetchAssistantConversation: vi.fn(),
  fetchAssistantConversations: vi.fn(),
  fetchAssistantContextCards: vi.fn(),
  fetchAssistantUpdates: vi.fn(),
  streamAssistant: vi.fn(),
}));

const routeMocks = vi.hoisted(() => ({
  route: null as null | {
    fullPath: string;
    matched: Array<{ path: string }>;
    name: string;
    path: string;
  },
}));

vi.mock('#/api/assistant-support', () => apiMocks);

vi.mock('@vben/locales', async () => {
  const { ref } = await import('vue');
  return {
    i18n: {
      global: {
        locale: ref('en-US'),
      },
    },
  };
});

vi.mock('#/locales', async () => {
  const { i18n } = await import('@vben/locales');
  const [{ default: en }, { default: zh }] = await Promise.all([
    import('../../../locales/langs/en-US/assistantSupport.json'),
    import('../../../locales/langs/zh-CN/assistantSupport.json'),
  ]);
  const messages = {
    'en-US': en,
    'zh-CN': zh,
  };
  return {
    $t: (key: string) => {
      const name = key.replace('assistantSupport.', '');
      const locale = String(i18n.global.locale.value) as keyof typeof messages;
      return messages[locale]?.[name as keyof typeof en] || key;
    },
  };
});

vi.mock('@vben/preferences', () => ({
  preferences: {
    app: {
      locale: 'en-US',
    },
  },
}));

vi.mock('vue-router', async () => {
  const { reactive } = await import('vue');
  const route = reactive({
    fullPath: '/transactions',
    matched: [{ path: '/transactions' }],
    name: 'Transactions',
    path: '/transactions',
  });
  routeMocks.route = route;
  return {
    useRoute: () => route,
  };
});

vi.mock('./context', () => ({
  collectAssistantPageContext: () => ({
    product_area: 'Transactions',
    title: 'Transactions',
    url: '/transactions',
  }),
}));

function lastItem<T>(items: T[]) {
  const item = items.at(-1);
  if (!item) {
    throw new Error('Expected at least one rendered assistant message.');
  }
  return item;
}

function currentRouteMock() {
  if (!routeMocks.route) {
    throw new Error('Expected the mocked route to be initialized.');
  }
  return routeMocks.route;
}

function firstItem<T>(items: T[]) {
  const item = items.at(0);
  if (!item) {
    throw new Error('Expected at least one rendered assistant item.');
  }
  return item;
}

function chatNavButton<VM, T extends ComponentPublicInstance>(
  wrapper: VueWrapper<VM, T>,
) {
  const button = wrapper
    .findAll('.assistant-pro-nav button')
    .find((candidate) => /^(?:Chat|对话)/.test(candidate.text()));
  if (!button) {
    throw new Error('Expected the assistant chat navigation button.');
  }
  return button;
}

function updatesNavButton<VM, T extends ComponentPublicInstance>(
  wrapper: VueWrapper<VM, T>,
) {
  const button = wrapper
    .findAll('.assistant-pro-nav button')
    .find((candidate) => /^(?:Updates|更新)$/.test(candidate.text()));
  if (!button) {
    throw new Error('Expected the assistant updates navigation button.');
  }
  return button;
}

function lastRequestedConversationId() {
  const call = apiMocks.fetchAssistantContextCards.mock.calls.at(-1) as
    | [
        {
          conversation?: {
            conversation_id?: string;
          };
        },
      ]
    | undefined;
  return call?.[0]?.conversation?.conversation_id;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((promiseResolve, promiseReject) => {
    resolve = promiseResolve;
    reject = promiseReject;
  });
  return { promise, reject, resolve };
}

function pointerEvent(
  type: string,
  {
    button = 0,
    clientX,
    clientY,
    pointerId = 1,
    pointerType = 'mouse',
  }: {
    button?: number;
    clientX: number;
    clientY: number;
    pointerId?: number;
    pointerType?: string;
  },
) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    button: { value: button },
    clientX: { value: clientX },
    clientY: { value: clientY },
    pointerId: { value: pointerId },
    pointerType: { value: pointerType },
  });
  return event;
}

async function openFloatingAssistant<VM, T extends ComponentPublicInstance>(
  wrapper: VueWrapper<VM, T>,
) {
  await wrapper.get('.assistant-pro-launcher').trigger('click');
  await flushPromises();
}

describe('assistant support submission', () => {
  let resolveStream: (answer: StreamAnswer) => void;
  let streamHandlers: StreamHandlers;
  let streamStartInputValue: string | undefined;

  beforeEach(() => {
    window.sessionStorage.clear();
    i18n.global.locale.value = 'en-US';
    preferences.app.locale = 'en-US';
    Object.assign(currentRouteMock(), {
      fullPath: '/transactions',
      matched: [{ path: '/transactions' }],
      name: 'Transactions',
      path: '/transactions',
    });
    apiMocks.fetchAssistantContextCards.mockResolvedValue({
      cards: [],
      schema_version: 'assistant.context_cards.v1',
    });
    apiMocks.fetchAssistantConversations.mockResolvedValue({
      conversations: [],
      schema_version: 'assistant.conversations.list.v1',
    });
    apiMocks.fetchAssistantConversation.mockResolvedValue({
      conversation_id: 'conversation_default',
      schema_version: 'assistant.conversation.detail.v1',
      turns: [],
    });
    apiMocks.fetchAssistantUpdates.mockResolvedValue({
      schema_version: 'assistant.updates.list.v1',
      updates: [],
    });
    apiMocks.streamAssistant.mockImplementation(
      (_input: unknown, handlers: StreamHandlers) => {
        streamHandlers = handlers;
        streamStartInputValue = document.querySelector('textarea')?.value;
        return new Promise<StreamAnswer>((resolve) => {
          resolveStream = resolve;
        });
      },
    );
  });

  afterEach(() => {
    window.sessionStorage.clear();
    document.body.innerHTML = '';
    vi.clearAllMocks();
  });

  it('renders the assistant UI and source labels in the active English locale', async () => {
    const wrapper = mount(AssistantSupport, {
      attachTo: document.body,
      props: {
        entryMode: 'inline',
      },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Clink support');
    expect(wrapper.find('.assistant-pro-context').exists()).toBe(false);
    expect(wrapper.text()).toContain('Quick prompts');
    expect(wrapper.text()).toContain('Hi, how can I help?');
    expect(wrapper.get('textarea').attributes('placeholder')).toBe(
      'Ask or search this page',
    );
    expect(apiMocks.fetchAssistantContextCards).toHaveBeenLastCalledWith(
      expect.objectContaining({
        conversation: expect.objectContaining({
          preferred_language: 'en-US',
        }),
        page_context: expect.objectContaining({
          product_area: 'Transactions',
          url: '/transactions',
        }),
      }),
    );

    await wrapper.get('textarea').setValue('Where are the API docs?');
    await wrapper.get('textarea').trigger('keydown', {
      key: 'Enter',
      shiftKey: false,
    });
    resolveStream({
      reply: 'Open the developer documentation.',
      schema_version: 'assistant.response.v1',
      sources: [
        {
          id: 'docs',
          label: 'Documentation',
          title: 'API reference',
          url: 'https://docs.clinkbill.com/api-reference/introduction',
        },
      ],
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Sources');
    wrapper.unmount();
  });

  it('uses structured sources instead of rendering trailing bare URL source footers', () => {
    const longUrl =
      'https://docs.clinkbill.com/api-reference/checkout_session/checkout_session_checkout_session_checkout_session';
    const wrapper = mount(AssistantChatLog, {
      props: {
        messages: [
          {
            content: `Use Checkout Session to create the payment.\n\nSources: ${longUrl}`,
            id: 'assistant-with-source-footer',
            role: 'assistant',
            sources: [
              {
                id: 'checkout-session',
                label: 'Documentation',
                title: 'Checkout Session',
                url: longUrl,
              },
            ],
          },
        ],
        pendingAssistantMessageId: '',
        sourceFallback: 'Reference',
        sourcesLabel: 'Sources',
        youInitial: 'You',
      },
    });

    expect(wrapper.text()).toContain('Use Checkout Session');
    expect(wrapper.text()).not.toContain('checkout_session_checkout_session');
    expect(wrapper.get('.assistant-pro-sources').text()).toContain(
      'Checkout Session',
    );
    wrapper.unmount();
  });

  it('drags from the empty chat background while preserving input interaction', async () => {
    const wrapper = mount(AssistantSupport, {
      attachTo: document.body,
      props: {
        entryMode: 'floating',
      },
    });
    await openFloatingAssistant(wrapper);

    const panel = wrapper.get('.assistant-pro-panel');
    vi.spyOn(panel.element, 'getBoundingClientRect').mockReturnValue({
      bottom: 692,
      height: 592,
      left: 900,
      right: 1296,
      toJSON: () => ({}),
      top: 100,
      width: 396,
      x: 900,
      y: 100,
    });
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 900,
    });
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 1440,
    });

    wrapper
      .get('.assistant-pro-chat-log')
      .element.dispatchEvent(
        pointerEvent('pointerdown', { clientX: 1100, clientY: 420 }),
      );
    window.dispatchEvent(
      pointerEvent('pointermove', { clientX: 850, clientY: 470 }),
    );
    await nextTick();

    expect(panel.attributes('style')).toContain('left: 650px');
    expect(panel.attributes('style')).toContain('top: 150px');
    window.dispatchEvent(
      pointerEvent('pointerup', { clientX: 850, clientY: 470 }),
    );

    const draggedStyle = panel.attributes('style');
    wrapper
      .get('textarea')
      .element.dispatchEvent(
        pointerEvent('pointerdown', { clientX: 980, clientY: 620 }),
      );
    window.dispatchEvent(
      pointerEvent('pointermove', { clientX: 760, clientY: 700 }),
    );
    await nextTick();
    expect(panel.attributes('style')).toBe(draggedStyle);
    wrapper.unmount();
  });

  it('resets and refreshes the assistant after the loaded locale changes', async () => {
    const wrapper = mount(AssistantSupport, {
      attachTo: document.body,
      props: {
        entryMode: 'inline',
      },
    });
    await flushPromises();
    const initialRefreshCount =
      apiMocks.fetchAssistantContextCards.mock.calls.length;

    preferences.app.locale = 'zh-CN';
    await nextTick();
    expect(wrapper.text()).toContain('Clink support');

    i18n.global.locale.value = 'zh-CN';
    await nextTick();
    await flushPromises();

    expect(wrapper.text()).toContain('Clink 客服');
    expect(wrapper.find('.assistant-pro-context').exists()).toBe(false);
    expect(wrapper.text()).toContain('快捷提示');
    expect(wrapper.text()).toContain('你好，有什么可以帮你的吗？');
    expect(wrapper.get('textarea').attributes('placeholder')).toBe(
      '输入问题或关键词',
    );
    expect(
      apiMocks.fetchAssistantContextCards.mock.calls.length,
    ).toBeGreaterThan(initialRefreshCount);
    expect(apiMocks.fetchAssistantContextCards).toHaveBeenLastCalledWith(
      expect.objectContaining({
        conversation: expect.objectContaining({
          preferred_language: 'zh-CN',
        }),
      }),
    );
    wrapper.unmount();
  });

  it('creates a fresh conversation id whenever the component is mounted', async () => {
    window.sessionStorage.setItem(
      'clink-assistant-session-id:default',
      'stale-conversation-id',
    );
    const firstWrapper = mount(AssistantSupport, {
      attachTo: document.body,
      props: {
        entryMode: 'inline',
      },
    });
    await flushPromises();

    const firstConversationId = lastRequestedConversationId();
    expect(firstConversationId).toMatch(/^support_session_/);
    expect(firstConversationId).not.toBe('stale-conversation-id');
    firstWrapper.unmount();

    apiMocks.fetchAssistantContextCards.mockClear();
    const secondWrapper = mount(AssistantSupport, {
      attachTo: document.body,
      props: {
        entryMode: 'inline',
      },
    });
    await flushPromises();

    const secondConversationId = lastRequestedConversationId();
    expect(secondConversationId).toMatch(/^support_session_/);
    expect(secondConversationId).not.toBe(firstConversationId);
    secondWrapper.unmount();
  });

  it('starts on a usable home conversation with one explicit new-conversation entry', async () => {
    apiMocks.fetchAssistantConversations.mockResolvedValue({
      conversations: [
        {
          conversation_id: 'conversation_existing',
          question: 'Existing conversation',
          received_at: '2026-08-03T12:00:00.000Z',
        },
      ],
      schema_version: 'assistant.conversations.list.v1',
    });
    const wrapper = mount(AssistantSupport, {
      attachTo: document.body,
      props: {
        entryMode: 'floating',
      },
    });

    expect(wrapper.get('.assistant-pro-launcher-icon')).toBeTruthy();
    expect(wrapper.find('.assistant-pro-launcher strong').exists()).toBe(false);
    await wrapper.get('.assistant-pro-launcher').trigger('click');
    await flushPromises();
    const initialConversationId = lastRequestedConversationId();
    expect(wrapper.get('.assistant-pro-current.is-home')).toBeTruthy();
    expect(
      wrapper.get('.assistant-pro-current.is-home textarea'),
    ).toBe(true);
    expect(wrapper.find('.assistant-pro-new-conversation').exists()).toBe(
      false,
    );
    expect(wrapper.find('.assistant-pro-home-main button').exists()).toBe(
      false,
    );
    expect(
      wrapper
        .get('.assistant-pro-current.is-home .assistant-pro-chat')
        .element.firstElementChild?.classList.contains(
          'assistant-pro-suggestions',
        ),
    ).toBe(true);

    await chatNavButton(wrapper).trigger('click');
    await flushPromises();
    expect(
      wrapper.findAll('.assistant-conversations-heading button'),
    ).toHaveLength(1);
    expect(
      wrapper.findAll('.assistant-conversations-state button'),
    ).toHaveLength(0);
    expect(wrapper.get('.assistant-conversation-row').text()).toContain(
      'Existing conversation',
    );
    await wrapper
      .get('.assistant-conversations-heading button')
      .trigger('click');
    await flushPromises();
    const newConversationId = lastRequestedConversationId();
    expect(newConversationId).not.toBe(initialConversationId);

    await wrapper.get('.assistant-pro-close').trigger('click');
    await wrapper.get('.assistant-pro-launcher').trigger('click');
    await flushPromises();
    const reopenedConversationId = lastRequestedConversationId();
    expect(reopenedConversationId).toMatch(/^support_session_/);
    expect(reopenedConversationId).not.toBe(newConversationId);
    expect(wrapper.get('.assistant-pro-current.is-home')).toBeTruthy();

    await chatNavButton(wrapper).trigger('click');
    await flushPromises();
    expect(wrapper.get('.assistant-conversation-row').text()).toContain(
      'Existing conversation',
    );
    wrapper.unmount();
  });

  it('loads a third updates view from the backend contract', async () => {
    apiMocks.fetchAssistantUpdates.mockResolvedValueOnce({
      schema_version: 'assistant.updates.list.v1',
      updates: [
        {
          category: 'Support',
          id: 'reports',
          image_url: 'https://cdn.clinkbill.com/updates/reports.png',
          published_at: '2026-08-04T08:00:00.000Z',
          summary: 'Monitor support performance in one place.',
          title: 'Reports are now available',
          url: 'https://dashboard.clinkbill.com/updates/reports',
        },
        {
          id: 'reports',
          published_at: '2026-08-03T08:00:00.000Z',
          summary: 'Old report summary.',
          title: 'Old reports update',
        },
        {
          category: 'Payments',
          id: 'checkout',
          published_at: '2026-08-02T08:00:00.000Z',
          summary: 'A faster checkout setup flow.',
          title: 'Checkout setup improvements',
        },
      ],
    });
    const wrapper = mount(AssistantSupport, {
      attachTo: document.body,
      props: {
        entryMode: 'floating',
      },
    });

    await openFloatingAssistant(wrapper);
    expect(wrapper.findAll('.assistant-pro-nav button')).toHaveLength(3);
    await updatesNavButton(wrapper).trigger('click');
    await flushPromises();

    expect(apiMocks.fetchAssistantUpdates).toHaveBeenCalledWith({
      limit: 20,
      preferred_language: 'en-US',
    });
    expect(wrapper.find('.assistant-updates').exists()).toBe(true);
    expect(wrapper.findAll('.assistant-update-card')).toHaveLength(2);
    expect(
      firstItem(wrapper.findAll('.assistant-update-card')).text(),
    ).toContain('Reports are now available');
    expect(wrapper.text()).not.toContain('Old reports update');
    expect(wrapper.get('.assistant-update-copy a').attributes('href')).toBe(
      'https://dashboard.clinkbill.com/updates/reports',
    );
    expect(wrapper.get('.assistant-update-media img').attributes('src')).toBe(
      'https://cdn.clinkbill.com/updates/reports.png',
    );
    expect(updatesNavButton(wrapper).classes()).toContain('active');
    wrapper.unmount();
  });

  it('shows a retryable updates error without frontend fallback content', async () => {
    apiMocks.fetchAssistantUpdates.mockRejectedValueOnce(
      new Error('updates unavailable'),
    );
    const wrapper = mount(AssistantSupport, {
      attachTo: document.body,
      props: {
        entryMode: 'floating',
      },
    });

    await openFloatingAssistant(wrapper);
    await updatesNavButton(wrapper).trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('Updates are temporarily unavailable.');
    expect(wrapper.get('.assistant-updates-error button').text()).toBe(
      'Try again',
    );
    expect(wrapper.find('.assistant-update-card').exists()).toBe(false);
    wrapper.unmount();
  });

  it('deduplicates history rows by conversation id and keeps the newest turn', async () => {
    apiMocks.fetchAssistantConversations.mockResolvedValueOnce({
      conversations: [
        {
          answer_preview: 'Old answer',
          conversation_id: 'conversation_repeat',
          question: 'Old question',
          received_at: '2026-08-03T08:00:00.000Z',
        },
        {
          answer_preview: 'Latest answer',
          conversation_id: 'conversation_repeat',
          question: 'Compatibility question',
          received_at: '2026-08-03T07:00:00.000Z',
          page: {
            product_area: 'Merchant Console',
            title: 'Merchant Console',
          },
          summary: 'Latest conversation summary',
          title: 'Checkout integration',
          turn_count: 2,
          updated_at: '2026-08-03T10:00:00.000Z',
        },
        {
          answer_preview: 'Second answer',
          conversation_id: 'conversation_second',
          question: 'Second question',
          received_at: '2026-08-03T09:00:00.000Z',
        },
        {
          answer_preview: 'Invalid row',
          conversation_id: '',
          question: 'Invalid question',
        },
      ],
      schema_version: 'assistant.conversations.list.v1',
    });
    const wrapper = mount(AssistantSupport, {
      attachTo: document.body,
      props: {
        entryMode: 'floating',
      },
    });

    await openFloatingAssistant(wrapper);
    await chatNavButton(wrapper).trigger('click');
    await flushPromises();

    const rows = wrapper.findAll('.assistant-conversation-row');
    expect(rows).toHaveLength(2);
    expect(firstItem(rows).text()).toContain('Checkout integration');
    expect(firstItem(rows).text()).toContain('Latest conversation summary');
    expect(firstItem(rows).text()).not.toContain('Compatibility question');
    expect(firstItem(rows).text()).not.toContain('Latest answer');
    expect(wrapper.text()).not.toContain('Merchant Console');
    expect(wrapper.text()).not.toContain('Old question');
    expect(wrapper.text()).not.toContain('Invalid question');
    wrapper.unmount();
  });

  it('loads real conversation turns and sources, then returns to the list', async () => {
    apiMocks.fetchAssistantConversations.mockResolvedValue({
      conversations: [
        {
          answer_preview: 'Use the API reference.',
          conversation_id: 'conversation_history',
          question: 'Where are the API docs?',
          received_at: '2026-08-03T12:00:00.000Z',
        },
      ],
      schema_version: 'assistant.conversations.list.v1',
    });
    apiMocks.fetchAssistantConversation.mockResolvedValueOnce({
      conversation_id: 'conversation_history',
      schema_version: 'assistant.conversation.detail.v1',
      turns: [
        {
          answer: 'Open the API reference.',
          conversation_id: 'conversation_history',
          knowledge: [
            {
              id: 'clink-documentation',
              source: 'docs',
              title: 'Clink Documentation',
              url: 'https://docs.clinkbill.com/api-reference/introduction',
            },
          ],
          question: 'Where are the API docs?',
          request_id: 'request_history_1',
        },
        {
          answer: 'Use Checkout Session.',
          conversation_id: 'conversation_history',
          question: 'How do I start a payment?',
          request_id: 'request_history_2',
        },
      ],
    });
    const wrapper = mount(AssistantSupport, {
      attachTo: document.body,
      props: {
        entryMode: 'floating',
      },
    });

    await openFloatingAssistant(wrapper);
    await chatNavButton(wrapper).trigger('click');
    await flushPromises();
    await wrapper.get('.assistant-conversation-row').trigger('click');
    await flushPromises();

    const chatMessages = wrapper.findAll('.assistant-pro-message');
    expect(chatMessages).toHaveLength(4);
    expect(chatMessages.map((message) => message.text())).toEqual([
      expect.stringContaining('Where are the API docs?'),
      expect.stringContaining('Open the API reference.'),
      expect.stringContaining('How do I start a payment?'),
      expect.stringContaining('Use Checkout Session.'),
    ]);
    expect(wrapper.get('.assistant-pro-sources a').attributes('href')).toBe(
      'https://docs.clinkbill.com/api-reference/introduction',
    );

    await wrapper.get('textarea').setValue('Continue this conversation.');
    await wrapper.get('textarea').trigger('keydown', {
      key: 'Enter',
      shiftKey: false,
    });
    await nextTick();
    expect(apiMocks.streamAssistant).toHaveBeenLastCalledWith(
      expect.objectContaining({
        conversation: expect.objectContaining({
          conversation_id: 'conversation_history',
          session_id: 'conversation_history',
        }),
      }),
      expect.any(Object),
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      }),
    );
    resolveStream({
      reply: 'Continued with the persisted conversation.',
      schema_version: 'assistant.response.v1',
      sources: [],
    });
    await flushPromises();

    await wrapper.get('.assistant-pro-back').trigger('click');
    await flushPromises();
    expect(wrapper.findAll('.assistant-conversation-row')).toHaveLength(1);
    expect(wrapper.text()).toContain('Where are the API docs?');
    wrapper.unmount();
  });

  it('starts a fresh home conversation after close and reopen', async () => {
    apiMocks.fetchAssistantConversations.mockResolvedValue({
      conversations: [
        {
          conversation_id: 'conversation_preserved',
          question: 'Preserve this conversation',
        },
      ],
      schema_version: 'assistant.conversations.list.v1',
    });
    apiMocks.fetchAssistantConversation.mockResolvedValueOnce({
      conversation_id: 'conversation_preserved',
      schema_version: 'assistant.conversation.detail.v1',
      turns: [
        {
          answer: 'This answer remains visible.',
          conversation_id: 'conversation_preserved',
          question: 'Preserve this conversation',
        },
      ],
    });
    const wrapper = mount(AssistantSupport, {
      attachTo: document.body,
      props: {
        entryMode: 'floating',
      },
    });

    await openFloatingAssistant(wrapper);
    await chatNavButton(wrapper).trigger('click');
    await flushPromises();
    await wrapper.get('.assistant-conversation-row').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('This answer remains visible.');
    await wrapper.get('textarea').setValue('Discard this draft');
    const previousConversationId = lastRequestedConversationId();

    await wrapper.get('.assistant-pro-close').trigger('click');
    await openFloatingAssistant(wrapper);

    const newConversationId = lastRequestedConversationId();
    expect(wrapper.get('.assistant-pro-current.is-home')).toBeTruthy();
    expect(wrapper.text()).toContain('Hi, how can I help?');
    expect(wrapper.text()).not.toContain('This answer remains visible.');
    expect(wrapper.get('textarea').element.value).toBe('');
    expect(newConversationId).toMatch(/^support_session_/);
    expect(newConversationId).not.toBe(previousConversationId);
    expect(apiMocks.fetchAssistantConversation).toHaveBeenCalledOnce();

    await chatNavButton(wrapper).trigger('click');
    await flushPromises();
    expect(wrapper.get('.assistant-conversation-row').text()).toContain(
      'Preserve this conversation',
    );
    wrapper.unmount();
  });

  it('keeps a completed conversation in history and starts a new one when refreshed', async () => {
    const wrapper = mount(AssistantSupport, {
      attachTo: document.body,
      props: {
        entryMode: 'floating',
      },
    });

    await openFloatingAssistant(wrapper);
    const previousConversationId = lastRequestedConversationId();
    expect(previousConversationId).toMatch(/^support_session_/);

    await wrapper.get('textarea').setValue('Refresh this conversation');
    await wrapper.get('textarea').trigger('keydown', {
      key: 'Enter',
      shiftKey: false,
    });
    resolveStream({
      reply: 'This answer belongs to the completed conversation.',
      schema_version: 'assistant.response.v1',
      sources: [],
    });
    await flushPromises();
    expect(wrapper.text()).toContain('Refresh this conversation');
    expect(wrapper.text()).toContain(
      'This answer belongs to the completed conversation.',
    );

    await wrapper.get('textarea').setValue('Keep this draft');
    apiMocks.fetchAssistantConversations.mockResolvedValueOnce({
      conversations: [
        {
          answer_preview: 'This answer belongs to the completed conversation.',
          conversation_id: previousConversationId,
          question: 'Refresh this conversation',
        },
      ],
      schema_version: 'assistant.conversations.list.v1',
    });

    await wrapper
      .get('button[aria-label="Start a new conversation"]')
      .trigger('click');
    await flushPromises();

    const newConversationId = lastRequestedConversationId();
    expect(newConversationId).toMatch(/^support_session_/);
    expect(newConversationId).not.toBe(previousConversationId);
    expect(wrapper.text()).not.toContain('Refresh this conversation');
    expect(wrapper.text()).not.toContain(
      'This answer belongs to the completed conversation.',
    );
    expect(wrapper.text()).toContain('Hi, how can I help?');
    expect(wrapper.get('textarea').element.value).toBe('');
    expect(wrapper.get('.assistant-pro-current.is-home')).toBeTruthy();
    expect(wrapper.find('.assistant-pro-back').exists()).toBe(false);

    await chatNavButton(wrapper).trigger('click');
    await flushPromises();
    expect(wrapper.findAll('.assistant-conversation-row')).toHaveLength(1);
    expect(wrapper.get('.assistant-conversation-row').text()).toContain(
      'Refresh this conversation',
    );
    expect(wrapper.get('.assistant-conversation-row').text()).toContain(
      'This answer belongs to the completed conversation.',
    );
    wrapper.unmount();
  });

  it('keeps the same conversation and UI step across page forward and back', async () => {
    apiMocks.fetchAssistantConversations.mockResolvedValue({
      conversations: [
        {
          conversation_id: 'conversation_navigation',
          question: 'Keep this conversation while navigating',
        },
      ],
      schema_version: 'assistant.conversations.list.v1',
    });
    apiMocks.fetchAssistantConversation.mockResolvedValueOnce({
      conversation_id: 'conversation_navigation',
      schema_version: 'assistant.conversation.detail.v1',
      turns: [
        {
          answer: 'Navigation keeps this answer visible.',
          conversation_id: 'conversation_navigation',
          question: 'Keep this conversation while navigating',
        },
      ],
    });
    const wrapper = mount(AssistantSupport, {
      attachTo: document.body,
      props: {
        entryMode: 'floating',
      },
    });

    await openFloatingAssistant(wrapper);
    await chatNavButton(wrapper).trigger('click');
    await flushPromises();
    await wrapper.get('.assistant-conversation-row').trigger('click');
    await flushPromises();

    const conversationIdBeforeNavigation = lastRequestedConversationId();
    expect(conversationIdBeforeNavigation).toBe('conversation_navigation');
    expect(wrapper.get('.assistant-pro-back')).toBeTruthy();
    expect(wrapper.text()).toContain('Navigation keeps this answer visible.');

    Object.assign(currentRouteMock(), {
      fullPath: '/balances',
      matched: [{ path: '/balances' }],
      name: 'Balances',
      path: '/balances',
    });
    await flushPromises();

    expect(lastRequestedConversationId()).toBe(conversationIdBeforeNavigation);
    expect(wrapper.get('.assistant-pro-back')).toBeTruthy();
    expect(wrapper.text()).toContain('Navigation keeps this answer visible.');

    Object.assign(currentRouteMock(), {
      fullPath: '/transactions',
      matched: [{ path: '/transactions' }],
      name: 'Transactions',
      path: '/transactions',
    });
    await flushPromises();

    expect(lastRequestedConversationId()).toBe(conversationIdBeforeNavigation);
    expect(wrapper.get('.assistant-pro-back')).toBeTruthy();
    expect(wrapper.text()).toContain('Navigation keeps this answer visible.');
    wrapper.unmount();
  });

  it('ignores stale history responses after the identity changes', async () => {
    const staleList = deferred<{
      conversations: Array<{
        conversation_id: string;
        question: string;
      }>;
      schema_version: string;
    }>();
    apiMocks.fetchAssistantConversations
      .mockReturnValueOnce(staleList.promise)
      .mockResolvedValueOnce({
        conversations: [],
        schema_version: 'assistant.conversations.list.v1',
      });
    const wrapper = mount(AssistantSupport, {
      attachTo: document.body,
      props: {
        entryMode: 'floating',
        identityKey: 'merchant-a',
      },
    });

    await openFloatingAssistant(wrapper);
    await chatNavButton(wrapper).trigger('click');
    await nextTick();
    await wrapper.setProps({ identityKey: 'merchant-b' });
    staleList.resolve({
      conversations: [
        {
          conversation_id: 'conversation_stale',
          question: 'Old merchant conversation',
        },
      ],
      schema_version: 'assistant.conversations.list.v1',
    });
    await flushPromises();

    await chatNavButton(wrapper).trigger('click');
    await flushPromises();
    expect(wrapper.findAll('.assistant-conversation-row')).toHaveLength(0);
    expect(wrapper.text()).not.toContain('Old merchant conversation');
    wrapper.unmount();
  });

  it('shows history failures without inventing conversations or turns', async () => {
    apiMocks.fetchAssistantConversations.mockRejectedValueOnce({
      code: 'http_500',
    });
    const wrapper = mount(AssistantSupport, {
      attachTo: document.body,
      props: {
        entryMode: 'floating',
      },
    });

    await openFloatingAssistant(wrapper);
    await chatNavButton(wrapper).trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain(
      'Conversations are temporarily unavailable.',
    );
    expect(wrapper.findAll('.assistant-conversation-row')).toHaveLength(0);

    apiMocks.fetchAssistantConversations.mockResolvedValueOnce({
      conversations: [
        {
          conversation_id: 'conversation_failed_detail',
          question: 'Conversation that fails to load',
        },
      ],
      schema_version: 'assistant.conversations.list.v1',
    });
    await wrapper.get('.assistant-conversations-error button').trigger('click');
    await flushPromises();
    apiMocks.fetchAssistantConversation.mockRejectedValueOnce({
      code: 'http_500',
    });
    await wrapper.get('.assistant-conversation-row').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('This conversation could not be loaded.');
    expect(wrapper.findAll('.assistant-pro-message')).toHaveLength(0);
    wrapper.unmount();
  });

  it('clears accepted input and reuses one pending AI bubble for the first delta', async () => {
    const wrapper = mount(AssistantSupport, {
      attachTo: document.body,
      props: {
        entryMode: 'inline',
      },
    });
    await flushPromises();

    const initialAssistantCount = wrapper.findAll(
      '.assistant-pro-message-assistant',
    ).length;
    const textarea = wrapper.get('textarea');

    await textarea.setValue('Why is this payment pending?');
    await textarea.trigger('keydown', {
      key: 'Enter',
      shiftKey: false,
    });
    await nextTick();
    await flushPromises();

    expect(apiMocks.streamAssistant).toHaveBeenCalledOnce();
    expect(streamStartInputValue).toBe('');
    expect((textarea.element as HTMLTextAreaElement).value).toBe('');

    const pendingAssistantMessages = wrapper.findAll(
      '.assistant-pro-message-assistant',
    );
    expect(pendingAssistantMessages).toHaveLength(initialAssistantCount + 1);

    const pendingMessage = lastItem(pendingAssistantMessages);
    expect(pendingMessage.find('.assistant-support-typing').exists()).toBe(
      true,
    );

    streamHandlers.onDelta?.('Checking the payment status.');
    await nextTick();

    const updatedAssistantMessages = wrapper.findAll(
      '.assistant-pro-message-assistant',
    );
    expect(updatedAssistantMessages).toHaveLength(initialAssistantCount + 1);
    expect(
      lastItem(updatedAssistantMessages)
        .find('.assistant-support-typing')
        .exists(),
    ).toBe(false);
    expect(lastItem(updatedAssistantMessages).text()).toContain(
      'Checking the payment status.',
    );

    resolveStream({
      reply: 'Checking the payment status.',
      schema_version: 'assistant.response.v1',
      sources: [],
    });
    await flushPromises();
    wrapper.unmount();
  });

  it('queues new questions while streaming and sends them sequentially', async () => {
    const firstStream = deferred<StreamAnswer>();
    const secondStream = deferred<StreamAnswer>();
    apiMocks.streamAssistant
      .mockImplementationOnce(() => firstStream.promise)
      .mockImplementationOnce(() => secondStream.promise);
    const wrapper = mount(AssistantSupport, {
      attachTo: document.body,
      props: {
        entryMode: 'inline',
      },
    });
    await flushPromises();

    const textarea = wrapper.get('textarea');
    await textarea.setValue('Why is this payment pending?');
    await textarea.trigger('keydown', {
      key: 'Enter',
      shiftKey: false,
    });
    await flushPromises();

    expect(apiMocks.streamAssistant).toHaveBeenCalledOnce();
    expect(textarea.attributes('disabled')).toBeUndefined();
    expect(
      wrapper.get('.assistant-pro-send').attributes('disabled'),
    ).toBeDefined();

    await textarea.setValue('Can I refund it now?');
    expect((textarea.element as HTMLTextAreaElement).value).toBe(
      'Can I refund it now?',
    );
    expect(
      wrapper.get('.assistant-pro-send').attributes('disabled'),
    ).toBeUndefined();
    await textarea.trigger('keydown', {
      key: 'Enter',
      shiftKey: false,
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Can I refund it now?');
    expect(apiMocks.streamAssistant).toHaveBeenCalledOnce();
    expect(
      lastItem(wrapper.findAll('.assistant-pro-message-assistant'))
        .find('.assistant-support-typing')
        .exists(),
    ).toBe(true);

    firstStream.resolve({
      intent: 'payment_status',
      reply: 'The payment is still pending.',
      schema_version: 'assistant.response.v1',
      sources: [],
    });
    await flushPromises();

    expect(apiMocks.streamAssistant).toHaveBeenCalledTimes(2);
    expect(apiMocks.streamAssistant).toHaveBeenLastCalledWith(
      expect.objectContaining({
        conversation: expect.objectContaining({
          last_answer_summary: 'The payment is still pending.',
          last_intent: 'payment_status',
        }),
        message: 'Can I refund it now?',
      }),
      expect.any(Object),
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      }),
    );

    secondStream.resolve({
      intent: 'refund_eligibility',
      reply: 'Wait until the payment reaches a refundable state.',
      schema_version: 'assistant.response.v1',
      sources: [],
    });
    await flushPromises();

    expect(wrapper.text()).toContain('The payment is still pending.');
    expect(wrapper.text()).toContain(
      'Wait until the payment reaches a refundable state.',
    );
    wrapper.unmount();
  });

  it('shows a specific message when the model service is unavailable', async () => {
    apiMocks.streamAssistant.mockRejectedValueOnce({
      code: 'missing_api_key',
    });
    const wrapper = mount(AssistantSupport, {
      attachTo: document.body,
      props: {
        entryMode: 'inline',
      },
    });
    await flushPromises();

    await wrapper.get('textarea').setValue('What is my subscription status?');
    await wrapper.get('textarea').trigger('keydown', {
      key: 'Enter',
      shiftKey: false,
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Page help is temporarily unavailable.');
    expect(wrapper.text()).not.toContain(
      'The request failed. Try again later or contact support.',
    );
    wrapper.unmount();
  });

  it('does not start a stale stream after the conversation resets', async () => {
    const wrapper = mount(AssistantSupport, {
      attachTo: document.body,
      props: {
        entryMode: 'inline',
      },
    });
    await flushPromises();

    const textarea = wrapper.get('textarea');
    await textarea.setValue('Check this payment.');

    const submitTick = textarea.trigger('keydown', {
      key: 'Enter',
      shiftKey: false,
    });
    (
      wrapper.vm as unknown as {
        resetConversation: () => void;
      }
    ).resetConversation();

    await submitTick;
    await flushPromises();

    expect(apiMocks.streamAssistant).not.toHaveBeenCalled();
    expect((textarea.element as HTMLTextAreaElement).value).toBe('');
    wrapper.unmount();
  });
});
