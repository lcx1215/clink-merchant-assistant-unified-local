import { requestClient } from '#/api/request';

import { createAssistantSseDecoder } from './assistant-sse';

export interface AssistantPageContext {
  url?: string;
  title?: string;
  product_area?: string;
  entity_type?: string;
  visible_text?: string;
  visible_section?: string;
  scroll_percent?: number;
  safe_metadata?: Record<string, boolean | number | string | undefined>;
}

export interface AssistantConversationContext {
  conversation_id?: string;
  session_id?: string;
  last_answer_summary?: string;
  last_confidence_label?: string;
  last_intent?: string;
  preferred_language?: string;
  unresolved_issue?: string;
}

export interface AssistantQueryRequest {
  caller: string;
  conversation?: AssistantConversationContext;
  message: string;
  page_context?: AssistantPageContext;
  request_id?: string;
}

export interface AssistantSourceCard {
  id?: string;
  kind?: string;
  label?: string;
  title: string;
  url?: string;
}

export interface AssistantQueryResponse {
  handoff?: null | Record<string, unknown>;
  intent?: string;
  mode?: string;
  needs_handoff?: boolean;
  reply: string;
  request_id?: string;
  schema_version: string;
  sources?: AssistantSourceCard[];
}

interface AssistantStreamDoneEvent {
  answer?: AssistantQueryResponse;
  request_id?: string;
  schema_version?: string;
}

interface AssistantStreamDeltaEvent {
  delta?: string;
  request_id?: string;
  schema_version?: string;
}

interface AssistantStreamErrorEvent {
  error?: {
    code?: string;
    message?: string;
  };
  ok?: false;
  schema_version?: string;
}

export interface AssistantStreamHandlers {
  onDelta?: (delta: string) => void;
  onDone?: (answer: AssistantQueryResponse) => void;
  onEvent?: (eventName: string) => void;
}

export interface AssistantStreamOptions {
  signal?: AbortSignal;
}

export class AssistantRequestError extends Error {
  code?: string;
  status?: number;

  constructor(
    message: string,
    options: {
      code?: string;
      status?: number;
    } = {},
  ) {
    super(message);
    this.name = 'AssistantRequestError';
    this.code = options.code;
    this.status = options.status;
  }
}

export function assistantRequestErrorCode(error: unknown) {
  if (!error || typeof error !== 'object') return '';
  const record = error as {
    code?: unknown;
    error?: { code?: unknown };
    reason?: unknown;
    response?: {
      data?: {
        code?: unknown;
        error?: { code?: unknown };
      };
      status?: unknown;
    };
    status?: unknown;
    statusCode?: unknown;
  };
  const responseData = record.response?.data;
  const status =
    normalizeAssistantErrorStatus(record.status) ||
    normalizeAssistantErrorStatus(record.statusCode) ||
    normalizeAssistantErrorStatus(record.response?.status);
  const structuredCode =
    normalizeAssistantErrorCode(responseData?.error?.code) ||
    normalizeAssistantErrorCode(responseData?.code) ||
    normalizeAssistantErrorCode(record.error?.code) ||
    normalizeAssistantErrorCode(record.reason);
  const directCode = normalizeAssistantErrorCode(record.code);

  if (structuredCode) return structuredCode;
  if (status && (!directCode || directCode.startsWith('err_'))) {
    return `http_${status}`;
  }
  return directCode || (status ? `http_${status}` : '');
}

export interface AssistantContextCard {
  action?: {
    label?: string;
    question?: string;
    type?: string;
  };
  id: string;
  intent?: string;
  label: string;
  priority?: number;
  question: string;
  relevance?: number;
}

export interface AssistantContextCardsResponse {
  cards: AssistantContextCard[];
  request_id?: string;
  schema_version: string;
}

export interface AssistantUpdateSummary {
  category?: string;
  id: string;
  image_url?: string;
  published_at?: string;
  summary?: string;
  title: string;
  url?: string;
}

export interface AssistantUpdatesListResponse {
  pagination?: {
    has_more?: boolean;
    limit?: number;
    next_cursor?: null | string;
    returned?: number;
    total_available?: number;
  };
  request_id?: string;
  schema_version: 'assistant.updates.list.v1' | string;
  updates: AssistantUpdateSummary[];
}

export interface AssistantConversationSummary {
  answer_preview?: string;
  conversation_id: string;
  created_at?: string;
  fallback?: boolean;
  id?: string;
  intent?: string;
  mode?: string;
  page?: {
    product_area?: string;
    title?: string;
    visible_section?: string;
  };
  question?: string;
  received_at?: string;
  request_id?: string;
  session_id?: string;
  summary?: string;
  title?: string;
  turn_count?: number;
  updated_at?: string;
}

export interface AssistantConversationKnowledge {
  canonical_id?: string;
  document_id?: string;
  id?: string;
  mount_id?: string;
  source?: string;
  title?: string;
  url?: string;
}

export interface AssistantConversationTurn {
  answer?: string;
  answer_source?: string;
  caller?: string;
  conversation_id: string;
  fallback?: boolean;
  id?: string;
  intent?: string;
  knowledge?: AssistantConversationKnowledge[];
  mode?: string;
  page_context?: AssistantPageContext;
  question?: string;
  received_at?: string;
  request_id?: string;
  session_id?: string;
}

export interface AssistantConversationListResponse {
  conversations: AssistantConversationSummary[];
  pagination?: {
    limit?: number;
    returned?: number;
    total_available?: number;
  };
  request_id?: string;
  schema_version: 'assistant.conversations.list.v1' | string;
}

export interface AssistantConversationDetailResponse {
  conversation_id: string;
  request_id?: string;
  schema_version: 'assistant.conversation.detail.v1' | string;
  turns: AssistantConversationTurn[];
}

const DEFAULT_ASSISTANT_BASE_URL = '/prod-api/customer-support-agent';

type AssistantAuthHeaders = Record<
  string,
  boolean | number | string | undefined
>;
type AssistantAuthHeaderProvider =
  | (() => AssistantAuthHeaders | Promise<AssistantAuthHeaders>)
  | AssistantAuthHeaders;
type JsonBody = Record<string, unknown>;

const AUTH_STORAGE_KEYS = [
  'Authorization',
  'authorization',
  'ACCESS_TOKEN',
  'accessToken',
  'token',
  'TOKEN',
  'satoken',
  'SaToken',
];
const AUTH_STORAGE_JSON_KEYS = ['core-access', 'access-store', 'vben-access'];
const AUTH_STORAGE_JSON_PATHS = [
  ['accessToken'],
  ['state', 'accessToken'],
  ['token'],
  ['state', 'token'],
  ['authorization'],
  ['state', 'authorization'],
];
const CLIENT_ID_STORAGE_KEYS = [
  'ClientID',
  'ClientId',
  'clientID',
  'clientId',
  'clientid',
  'CLIENT_ID',
  'client_id',
  'CLIENT_KEY',
  'VITE_GLOB_APP_CLIENT_ID',
];
const CLIENT_ID_STORAGE_JSON_KEYS = [
  'core-app-config',
  'app-config',
  'appConfig',
  'core-access',
  'core-preferences',
  'preferences',
];
const CLIENT_ID_STORAGE_JSON_PATHS = [
  ['clientId'],
  ['clientID'],
  ['client_id'],
  ['VITE_GLOB_APP_CLIENT_ID'],
  ['state', 'clientId'],
  ['state', 'clientID'],
  ['state', 'client_id'],
  ['state', 'VITE_GLOB_APP_CLIENT_ID'],
  ['appConfig', 'clientId'],
  ['appConfig', 'VITE_GLOB_APP_CLIENT_ID'],
  ['state', 'appConfig', 'clientId'],
  ['state', 'appConfig', 'VITE_GLOB_APP_CLIENT_ID'],
  ['config', 'clientId'],
  ['config', 'VITE_GLOB_APP_CLIENT_ID'],
  ['state', 'config', 'clientId'],
  ['state', 'config', 'VITE_GLOB_APP_CLIENT_ID'],
];
const CLIENT_ID_WINDOW_JSON_PATHS = [
  ['_VBEN_ADMIN_PRO_APP_CONF_', 'VITE_GLOB_APP_CLIENT_ID'],
  ['_VBEN_ADMIN_PRO_APP_CONF_', 'clientId'],
  ['_VBEN_ADMIN_PRO_APP_CONF_', 'client_id'],
  ['__CLINK_APP_CONFIG__', 'VITE_GLOB_APP_CLIENT_ID'],
  ['__CLINK_APP_CONFIG__', 'clientId'],
  ['__CLINK_APP_CONFIG__', 'client_id'],
  ['__APP_CONFIG__', 'VITE_GLOB_APP_CLIENT_ID'],
  ['__APP_CONFIG__', 'clientId'],
  ['__APP_CONFIG__', 'client_id'],
];
const FORWARDED_AUTH_HEADER_NAMES = new Set([
  'accept-language',
  'authorization',
  'client-id',
  'clientid',
  'content-language',
  'encrypt-key',
  'x-clink-env',
  'x-request-id',
]);

function getRuntimeBaseUrl() {
  const win = window as Window & {
    __CLINK_ASSISTANT_AUTH_HEADERS__?: AssistantAuthHeaderProvider;
    __CLINK_ASSISTANT_BASE_URL__?: string;
  };
  const viteEnv = import.meta.env as Record<string, string | undefined>;
  return (
    win.__CLINK_ASSISTANT_BASE_URL__ ||
    viteEnv.VITE_CLINK_ASSISTANT_BASE_URL ||
    DEFAULT_ASSISTANT_BASE_URL
  );
}

function joinPath(baseUrl: string, path: string) {
  const base = String(baseUrl || '').replace(/\/+$/, '');
  const suffix = path.startsWith('/') ? path : `/${path}`;
  return `${base}${suffix}`;
}

function assistantUrl(path: string) {
  const url = new URL(
    joinPath(getRuntimeBaseUrl(), path),
    window.location.origin,
  );
  const viteEnv = import.meta.env as Record<
    string,
    boolean | string | undefined
  >;
  const allowCrossOrigin =
    viteEnv.DEV === true &&
    viteEnv.VITE_CLINK_ASSISTANT_ALLOW_CROSS_ORIGIN === 'true';

  if (!allowCrossOrigin && url.origin !== window.location.origin) {
    throw new Error('Assistant endpoint must be same-origin.');
  }

  if (allowCrossOrigin && url.origin !== window.location.origin) {
    return url.toString();
  }

  return `${url.pathname}${url.search}${url.hash}`;
}

function createRequestId(prefix: string) {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

function normalizeAssistantErrorCode(value: unknown) {
  const code = String(value || '')
    .trim()
    .toLowerCase();
  return /^[a-z0-9_]{1,100}$/.test(code) ? code : '';
}

function normalizeAssistantErrorStatus(value: unknown) {
  const status = Number(value);
  return Number.isInteger(status) && status >= 100 && status <= 599
    ? status
    : undefined;
}

function safeStorageValue(keys: string[]) {
  const stores: Storage[] = [];
  try {
    stores.push(window.localStorage);
  } catch {
    // Storage can be unavailable in restricted browser contexts.
  }
  try {
    stores.push(window.sessionStorage);
  } catch {
    // Storage can be unavailable in restricted browser contexts.
  }
  for (const key of keys) {
    for (const store of stores) {
      try {
        const value = store.getItem(key);
        if (value) return value;
      } catch {
        // Storage can be unavailable in restricted browser contexts.
      }
    }
  }
  return '';
}

function safeStorageJsonValue(keys: string[], paths: string[][]) {
  const stores: Storage[] = [];
  try {
    stores.push(window.localStorage);
  } catch {
    // Storage can be unavailable in restricted browser contexts.
  }
  try {
    stores.push(window.sessionStorage);
  } catch {
    // Storage can be unavailable in restricted browser contexts.
  }

  for (const key of keys) {
    for (const store of stores) {
      try {
        const raw = store.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as unknown;
        for (const path of paths) {
          const value = readJsonPath(parsed, path);
          if (value) return value;
        }
      } catch {
        // Ignore malformed or inaccessible persisted browser state.
      }
    }
  }
  return '';
}

function readJsonPath(input: unknown, path: string[]) {
  let cursor = input;
  for (const key of path) {
    if (typeof cursor === 'string') {
      try {
        cursor = JSON.parse(cursor) as unknown;
      } catch {
        return '';
      }
    }
    if (!cursor || typeof cursor !== 'object' || !(key in cursor)) return '';
    cursor = (cursor as Record<string, unknown>)[key];
  }
  return normalizeHeaderValue(cursor);
}

function safeWindowJsonValue(paths: string[][]) {
  const win = window as unknown as Record<string, unknown>;
  for (const path of paths) {
    const value = readJsonPath(win, path);
    if (value) return value;
  }
  return '';
}

function readAssistantAccessToken() {
  return (
    safeStorageValue(AUTH_STORAGE_KEYS) ||
    safeStorageJsonValue(AUTH_STORAGE_JSON_KEYS, AUTH_STORAGE_JSON_PATHS)
  );
}

function readAssistantClientId() {
  return (
    safeStorageValue(CLIENT_ID_STORAGE_KEYS) ||
    safeStorageJsonValue(
      CLIENT_ID_STORAGE_JSON_KEYS,
      CLIENT_ID_STORAGE_JSON_PATHS,
    ) ||
    safeWindowJsonValue(CLIENT_ID_WINDOW_JSON_PATHS)
  );
}

function normalizeHeaderValue(value: unknown) {
  if (value === undefined || value === null || value === false) return '';
  const text = String(value).trim();
  return text;
}

function addHeader(
  headers: Record<string, string>,
  name: string,
  value: unknown,
) {
  const normalized = normalizeHeaderValue(value);
  if (!normalized) return;
  headers[name] = normalized;
}

async function getHostAssistantAuthHeaders() {
  const provider = (
    window as Window & {
      __CLINK_ASSISTANT_AUTH_HEADERS__?: AssistantAuthHeaderProvider;
    }
  ).__CLINK_ASSISTANT_AUTH_HEADERS__;

  if (!provider) return {};
  const headers = typeof provider === 'function' ? await provider() : provider;
  return headers || {};
}

async function buildAssistantFetchHeaders(
  requestId?: string,
  preferredLanguage?: string,
) {
  const headers: Record<string, string> = {
    accept: 'text/event-stream',
    'content-type': 'application/json',
  };
  const language =
    preferredLanguage || navigator.languages?.[0] || navigator.language;
  addHeader(headers, 'Accept-Language', language);
  addHeader(headers, 'Content-Language', language);

  const hostHeaders = await getHostAssistantAuthHeaders();
  for (const [name, value] of Object.entries(hostHeaders)) {
    if (FORWARDED_AUTH_HEADER_NAMES.has(name.toLowerCase())) {
      addHeader(headers, name, value);
    }
  }

  if (!headers.Authorization && !headers.authorization) {
    const token = readAssistantAccessToken();
    if (token) {
      addHeader(
        headers,
        'Authorization',
        /^(?:basic|bearer|digest)\s+/i.test(token) ? token : `Bearer ${token}`,
      );
    }
  }
  if (!headers.ClientID && !headers.clientid) {
    addHeader(headers, 'ClientID', readAssistantClientId());
  }
  addHeader(headers, 'X-Request-Id', requestId);

  return headers;
}

async function postAssistantJson<T>(
  path: string,
  body: JsonBody,
  requestId: string,
): Promise<T> {
  return requestClient.post<T>(assistantUrl(path), body, {
    baseURL: window.location.origin,
    errorMessageMode: 'none',
    headers: {
      'X-Request-Id': requestId,
    },
    isTransformResponse: false,
  });
}

async function getAssistantJson<T>(
  path: string,
  requestId: string,
  preferredLanguage?: string,
): Promise<T> {
  const headers = await buildAssistantFetchHeaders(
    requestId,
    preferredLanguage,
  );
  headers.accept = 'application/json';
  delete headers['content-type'];
  const response = await fetch(assistantUrl(path), {
    credentials: 'same-origin',
    headers,
    method: 'GET',
  });
  const bodyText = await response.text();
  if (!response.ok) {
    throw assistantHttpError(response, bodyText);
  }
  try {
    return JSON.parse(bodyText) as T;
  } catch {
    throw new AssistantRequestError('Assistant response was not valid JSON.', {
      code: 'assistant_invalid_json',
      status: response.status,
    });
  }
}

function assistantHttpError(response: Response, bodyText: string) {
  let data: unknown;
  try {
    data = JSON.parse(bodyText) as unknown;
  } catch {
    data = undefined;
  }
  const record =
    data && typeof data === 'object'
      ? (data as {
          error?: { message?: unknown };
          message?: unknown;
        })
      : undefined;
  const message = String(
    record?.error?.message ||
      record?.message ||
      bodyText ||
      `Assistant request failed with status ${response.status}.`,
  );
  return new AssistantRequestError(message, {
    code: assistantRequestErrorCode({
      response: {
        data,
        status: response.status,
      },
    }),
    status: response.status,
  });
}

function normalizeAssistantRequestError(
  error: unknown,
  fallbackMessage = 'Assistant request failed.',
) {
  if (error instanceof AssistantRequestError) return error;
  const record =
    error && typeof error === 'object'
      ? (error as { message?: unknown })
      : undefined;
  return new AssistantRequestError(String(record?.message || fallbackMessage), {
    code: assistantRequestErrorCode(error),
  });
}

function isAssistantRequestAbort(error: unknown, signal?: AbortSignal) {
  if (signal?.aborted) return true;
  if (!error || typeof error !== 'object') return false;
  const record = error as { code?: unknown; name?: unknown };
  return (
    record.name === 'AbortError' ||
    record.name === 'CanceledError' ||
    record.code === 'ERR_CANCELED'
  );
}

export function askAssistant(input: AssistantQueryRequest) {
  const requestId = input.request_id || createRequestId('ask');
  return postAssistantJson<AssistantQueryResponse>(
    '/v1/assistant/query',
    {
      request_id: requestId,
      caller: input.caller,
      conversation: input.conversation,
      message: input.message,
      page_context: input.page_context,
    },
    requestId,
  );
}

export async function streamAssistant(
  input: AssistantQueryRequest,
  handlers: AssistantStreamHandlers = {},
  options: AssistantStreamOptions = {},
) {
  const requestId = input.request_id || createRequestId('stream');
  let receivedDelta = false;
  try {
    const response = await fetch(assistantUrl('/v1/assistant/query-stream'), {
      body: JSON.stringify({
        request_id: requestId,
        caller: input.caller,
        conversation: input.conversation,
        message: input.message,
        page_context: input.page_context,
      }),
      credentials: 'same-origin',
      headers: await buildAssistantFetchHeaders(
        requestId,
        input.conversation?.preferred_language,
      ),
      method: 'POST',
      signal: options.signal,
    });

    if (!response.ok || !response.body) {
      throw assistantHttpError(response, await response.text());
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const eventDecoder = createAssistantSseDecoder();
    let doneAnswer: AssistantQueryResponse | undefined;
    let readerDone = false;

    try {
      while (!doneAnswer) {
        const { done, value } = await reader.read();
        readerDone = done;
        const text = decoder.decode(value, { stream: !done });
        const events = done
          ? [...eventDecoder.push(text), ...eventDecoder.finish()]
          : eventDecoder.push(text);

        for (const event of events) {
          if (
            event.eventName === 'delta' &&
            String(
              (event.data as AssistantStreamDeltaEvent)?.delta || '',
            ).trim()
          ) {
            receivedDelta = true;
          }
          doneAnswer =
            handleAssistantStreamEvent(event, handlers) || doneAnswer;
          if (doneAnswer) break;
        }
        if (done) break;
      }
    } finally {
      if (!readerDone) {
        await reader.cancel().catch(() => undefined);
      }
      reader.releaseLock();
    }

    if (!doneAnswer) {
      throw new AssistantRequestError(
        'Assistant stream ended without a final answer.',
        {
          code: 'assistant_stream_incomplete',
        },
      );
    }

    return doneAnswer;
  } catch (error) {
    if (isAssistantRequestAbort(error, options.signal) || receivedDelta) {
      throw normalizeAssistantRequestError(error);
    }
    try {
      const fallbackAnswer = await askAssistant({
        ...input,
        request_id: requestId,
      });
      handlers.onDone?.(fallbackAnswer);
      return fallbackAnswer;
    } catch (fallbackError) {
      throw normalizeAssistantRequestError(fallbackError);
    }
  }
}

export function fetchAssistantContextCards(input: {
  caller: string;
  conversation?: AssistantConversationContext;
  limit?: number;
  page_context?: AssistantPageContext;
  request_id?: string;
}) {
  const requestId = input.request_id || createRequestId('cards');
  return postAssistantJson<AssistantContextCardsResponse>(
    '/v1/assistant/context-cards',
    {
      request_id: requestId,
      caller: input.caller,
      conversation: input.conversation,
      limit: input.limit ?? 4,
      page_context: input.page_context,
    },
    requestId,
  );
}

export function fetchAssistantConversations(
  input: {
    limit?: number;
    q?: string;
    request_id?: string;
  } = {},
) {
  const requestId = input.request_id || createRequestId('conversations');
  const search = new URLSearchParams();
  search.set('limit', String(input.limit ?? 50));
  if (String(input.q || '').trim()) {
    search.set('q', String(input.q).trim());
  }
  return getAssistantJson<AssistantConversationListResponse>(
    `/v1/assistant/conversations?${search.toString()}`,
    requestId,
  );
}

export function fetchAssistantUpdates(
  input: {
    cursor?: string;
    limit?: number;
    preferred_language?: string;
    request_id?: string;
  } = {},
) {
  const requestId = input.request_id || createRequestId('updates');
  const search = new URLSearchParams();
  search.set('limit', String(input.limit ?? 20));
  if (String(input.cursor || '').trim()) {
    search.set('cursor', String(input.cursor).trim());
  }
  return getAssistantJson<AssistantUpdatesListResponse>(
    `/v1/assistant/updates?${search.toString()}`,
    requestId,
    input.preferred_language,
  );
}

export function fetchAssistantConversation(
  conversationId: string,
  input: { request_id?: string } = {},
) {
  const requestId = input.request_id || createRequestId('conversation');
  return getAssistantJson<AssistantConversationDetailResponse>(
    `/v1/assistant/conversations/${encodeURIComponent(conversationId)}`,
    requestId,
  );
}

function handleAssistantStreamEvent(
  parsed: { data: unknown; eventName: string },
  handlers: AssistantStreamHandlers,
) {
  handlers.onEvent?.(parsed.eventName);

  if (parsed.eventName === 'delta') {
    const event = parsed.data as AssistantStreamDeltaEvent;
    if (event.delta) handlers.onDelta?.(event.delta);
    return undefined;
  }

  if (parsed.eventName === 'done') {
    const event = parsed.data as AssistantStreamDoneEvent;
    if (event.answer) {
      handlers.onDone?.(event.answer);
      return event.answer;
    }
    return undefined;
  }

  if (parsed.eventName === 'error') {
    const event = parsed.data as AssistantStreamErrorEvent;
    throw new AssistantRequestError(
      event.error?.message || event.error?.code || 'Assistant stream failed.',
      {
        code: normalizeAssistantErrorCode(event.error?.code),
      },
    );
  }

  return undefined;
}
