<script lang="ts" setup>
import type { CSSProperties } from 'vue';

import type { AssistantChatMessage } from './types';

import type {
  AssistantContextCard,
  AssistantConversationContext,
  AssistantConversationSummary,
  AssistantConversationTurn,
  AssistantPageContext,
  AssistantSourceCard,
  AssistantUpdateSummary,
} from '#/api/assistant-support';

import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue';
import { useRoute } from 'vue-router';

import { i18n } from '@vben/locales';
import { preferences } from '@vben/preferences';

import {
  HomeOutlined,
  MessageOutlined,
  NotificationOutlined,
  RobotOutlined,
} from '@ant-design/icons-vue';

import {
  assistantRequestErrorCode,
  fetchAssistantContextCards,
  fetchAssistantConversation,
  fetchAssistantConversations,
  fetchAssistantUpdates,
  streamAssistant,
} from '#/api/assistant-support';
import { $t } from '#/locales';

import AssistantChatLog from './assistant-chat-log.vue';
import AssistantComposer from './assistant-composer.vue';
import AssistantConversationList from './assistant-conversation-list.vue';
import AssistantPanelHeader from './assistant-panel-header.vue';
import AssistantSuggestions from './assistant-suggestions.vue';
import AssistantUpdates from './assistant-updates.vue';
import { collectAssistantPageContext } from './context';

const props = withDefaults(
  defineProps<{
    entryMode?: 'floating' | 'inline';
    identityKey?: string;
    pageContext?: AssistantPageContext;
    surface?: 'merchant' | 'public';
    suspended?: boolean;
    zIndex?: number;
  }>(),
  {
    entryMode: 'inline',
    identityKey: 'default',
    pageContext: () => ({}),
    suspended: false,
    surface: 'merchant',
    zIndex: 1900,
  },
);

interface FloatingPosition {
  x: number;
  y: number;
}

interface QueuedQuestion {
  epoch: number;
  text: string;
}

type AssistantPanelView = 'chat' | 'conversations' | 'home' | 'updates';
type DragTarget = 'launcher' | 'panel';

interface ActiveDrag {
  captureElement: HTMLElement;
  moved: boolean;
  origin: FloatingPosition;
  pointerId: number;
  startX: number;
  startY: number;
  target: DragTarget;
}

const CALLER = 'clinkbill-web-antd';
const FLOATING_POSITION_STORAGE_KEY = 'clink-assistant-position:v1';
const DUPLICATE_WINDOW_MS = 700;
const DRAG_THRESHOLD_PX = 5;
const VIEWPORT_GAP_PX = 8;
const SCROLL_REFRESH_BUCKET_SIZE = 25;
const SCROLL_LISTENER_OPTIONS = { capture: true, passive: true } as const;

type AssistantCopyKey =
  | 'backToConversations'
  | 'cardsError'
  | 'chatTab'
  | 'close'
  | 'contextCountSuffix'
  | 'contextReady'
  | 'conversationListError'
  | 'conversationLoadError'
  | 'conversations'
  | 'defaultPageLabel'
  | 'defaultSectionLabel'
  | 'emptyConversations'
  | 'emptyConversationsHint'
  | 'emptyReply'
  | 'homeTab'
  | 'inputAria'
  | 'newConversation'
  | 'placeholder'
  | 'publicPanelAria'
  | 'refresh'
  | 'refreshUpdates'
  | 'requestBusy'
  | 'requestError'
  | 'requestTimeout'
  | 'requestUnavailable'
  | 'retry'
  | 'sendAria'
  | 'sourceFallback'
  | 'sources'
  | 'suggestions'
  | 'title'
  | 'updates'
  | 'updatesDateFallback'
  | 'updatesEmpty'
  | 'updatesEmptyHint'
  | 'updatesError'
  | 'updatesReadMore'
  | 'updatesSubtitle'
  | 'updatesTab'
  | 'welcome'
  | 'welcomeSubtitle'
  | 'welcomeTitle'
  | 'youInitial';

const ZH_CONTEXT_LABELS: Record<string, string> = {
  Balances: '余额',
  Customers: '客户',
  Developers: '开发者',
  'Data Insights': '数据看板',
  Home: '首页',
  'Merchant Console': '商户后台',
  Onboarding: '入驻',
  Products: '产品',
  Risk: '风控',
  Settings: '设置',
  Subscriptions: '订阅',
  Transactions: '交易',
};

const route = useRoute();
const open = ref(props.entryMode === 'inline');
const activeView = ref<AssistantPanelView>(
  props.entryMode === 'inline' ? 'chat' : 'home',
);
const input = ref('');
const loadingCards = ref(false);
const loadingConversations = ref(false);
const loadingConversation = ref(false);
const loadingUpdates = ref(false);
const sending = ref(false);
const errorText = ref('');
const conversationErrorText = ref('');
const updateErrorText = ref('');
const cards = ref<AssistantContextCard[]>([]);
const conversationRows = ref<AssistantConversationSummary[]>([]);
const updateRows = ref<AssistantUpdateSummary[]>([]);
const lastIntent = ref('');
const lastAnswerSummary = ref('');
const lastSubmitted = ref({ at: 0, text: '' });
const inputRef = ref<null | { focus?: () => void }>(null);
const launcherRef = ref<HTMLElement | null>(null);
const panelRef = ref<HTMLElement | null>(null);
const launcherPosition = ref<FloatingPosition | null>(null);
const panelPosition = ref<FloatingPosition | null>(null);
const draggingTarget = ref<DragTarget | null>(null);
const pendingAssistantMessageId = ref('');
let cardsRequestSeq = 0;
let conversationRequestSeq = 0;
let updateRequestSeq = 0;
let conversationEpoch = 0;
let questionQueueGeneration = 0;
let activeStreamController: AbortController | null = null;
let activeDrag: ActiveDrag | null = null;
let launcherClickResetTimer: null | number = null;
let questionQueueWorker: null | Promise<void> = null;
let suppressLauncherClick = false;
let lastScrollBucket = -1;
let scrollRefreshTimer: null | number = null;
const questionQueue: QueuedQuestion[] = [];
const messages = ref<AssistantChatMessage[]>(createWelcomeMessages());
const scrollPercentOverride = ref<null | number>(null);

const conversationId = ref(createId('support_session'));
const isFloating = computed(() => props.entryMode === 'floating');
const hasCards = computed(() => cards.value.length > 0);
const hasUserMessages = computed(() =>
  messages.value.some((message) => message.role === 'user'),
);
const conversations = computed(() => {
  const latestById = new Map<
    string,
    {
      conversation: AssistantConversationSummary;
      index: number;
      timestamp: number;
    }
  >();
  conversationRows.value.forEach((conversation, index) => {
    const id = String(conversation.conversation_id || '').trim();
    if (!id) return;
    const parsedTimestamp = Date.parse(
      String(conversation.updated_at || conversation.received_at || ''),
    );
    const timestamp = Number.isFinite(parsedTimestamp)
      ? parsedTimestamp
      : Number.NEGATIVE_INFINITY;
    const current = latestById.get(id);
    if (!current || timestamp > current.timestamp) {
      latestById.set(id, { conversation, index, timestamp });
    }
  });
  return [...latestById.values()]
    .sort(
      (left, right) =>
        right.timestamp - left.timestamp || left.index - right.index,
    )
    .map(({ conversation }) => conversation);
});
const updates = computed(() => {
  const latestById = new Map<
    string,
    {
      index: number;
      timestamp: number;
      update: AssistantUpdateSummary;
    }
  >();
  updateRows.value.forEach((update, index) => {
    const id = String(update.id || '').trim();
    const title = String(update.title || '').trim();
    if (!id || !title) return;
    const parsedTimestamp = Date.parse(String(update.published_at || ''));
    const timestamp = Number.isFinite(parsedTimestamp)
      ? parsedTimestamp
      : Number.NEGATIVE_INFINITY;
    const current = latestById.get(id);
    if (!current || timestamp > current.timestamp) {
      latestById.set(id, { index, timestamp, update });
    }
  });
  return [...latestById.values()]
    .sort(
      (left, right) =>
        right.timestamp - left.timestamp || left.index - right.index,
    )
    .map(({ update }) => update);
});
const pageContextSnapshot = computed(() => buildPageContext());
const currentPageLabel = computed(() =>
  contextLabel(
    pageContextSnapshot.value.product_area || pageContextSnapshot.value.title,
    assistantCopy('defaultPageLabel'),
  ),
);
const cardCountLabel = computed(() =>
  hasCards.value
    ? `${cards.value.length} ${assistantCopy('contextCountSuffix')}`
    : assistantCopy('contextReady'),
);
const assistantTitle = computed(() => assistantCopy('title'));
const assistantPanelAria = computed(() => assistantCopy('publicPanelAria'));
const assistantSuggestionsLabel = computed(() => assistantCopy('suggestions'));
const assistantInputAria = computed(() => assistantCopy('inputAria'));
const assistantInputPlaceholder = computed(() => assistantCopy('placeholder'));
const assistantSendAria = computed(() => assistantCopy('sendAria'));
const headerPageLabel = computed(() => {
  if (activeView.value === 'conversations') {
    return assistantCopy('conversations');
  }
  if (activeView.value === 'updates') {
    return assistantCopy('updates');
  }
  return currentPageLabel.value;
});
const headerRefreshLabel = computed(() =>
  activeView.value === 'updates'
    ? assistantCopy('refreshUpdates')
    : assistantCopy('refresh'),
);
const headerLoading = computed(() => {
  if (activeView.value === 'updates') {
    return loadingUpdates.value;
  }
  if (activeView.value === 'conversations') {
    return loadingConversations.value || loadingConversation.value;
  }
  return loadingConversation.value || loadingCards.value || sending.value;
});
const launcherStyle = computed(() =>
  floatingPositionStyle(launcherPosition.value),
);
const panelStyle = computed(() => floatingPositionStyle(panelPosition.value));

function floatingPositionStyle(
  position: FloatingPosition | null,
): CSSProperties {
  const style: CSSProperties = { zIndex: props.zIndex };
  if (!isFloating.value || !position) return style;
  return {
    ...style,
    bottom: 'auto',
    left: `${position.x}px`,
    right: 'auto',
    top: `${position.y}px`,
  };
}

function floatingPositionStorageKey() {
  return `${FLOATING_POSITION_STORAGE_KEY}:${props.surface}`;
}

function parseFloatingPosition(value: unknown): FloatingPosition | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.x !== 'number' ||
    !Number.isFinite(candidate.x) ||
    typeof candidate.y !== 'number' ||
    !Number.isFinite(candidate.y)
  ) {
    return null;
  }
  return { x: candidate.x, y: candidate.y };
}

function restoreFloatingPositions() {
  if (!isFloating.value) return;
  try {
    const stored = JSON.parse(
      window.localStorage.getItem(floatingPositionStorageKey()) || '{}',
    ) as Record<string, unknown>;
    launcherPosition.value = parseFloatingPosition(stored.launcher);
    panelPosition.value = parseFloatingPosition(stored.panel);
  } catch {
    // Local storage can be unavailable or contain stale data.
  }
}

function persistFloatingPositions() {
  if (!isFloating.value) return;
  try {
    window.localStorage.setItem(
      floatingPositionStorageKey(),
      JSON.stringify({
        launcher: launcherPosition.value,
        panel: panelPosition.value,
      }),
    );
  } catch {
    // Local storage can be unavailable in restricted browser contexts.
  }
}

function clampFloatingPosition(
  element: HTMLElement,
  position: FloatingPosition,
): FloatingPosition {
  const rect = element.getBoundingClientRect();
  const maxX = Math.max(
    VIEWPORT_GAP_PX,
    window.innerWidth - rect.width - VIEWPORT_GAP_PX,
  );
  const maxY = Math.max(
    VIEWPORT_GAP_PX,
    window.innerHeight - rect.height - VIEWPORT_GAP_PX,
  );
  return {
    x: Math.min(maxX, Math.max(VIEWPORT_GAP_PX, position.x)),
    y: Math.min(maxY, Math.max(VIEWPORT_GAP_PX, position.y)),
  };
}

function setFloatingPosition(target: DragTarget, position: FloatingPosition) {
  const element = target === 'launcher' ? launcherRef.value : panelRef.value;
  if (!element) return;
  const clamped = clampFloatingPosition(element, position);
  if (target === 'launcher') {
    launcherPosition.value = clamped;
  } else {
    panelPosition.value = clamped;
  }
}

function clampVisibleFloatingPosition() {
  if (!isFloating.value) return;
  const target: DragTarget = open.value ? 'panel' : 'launcher';
  const position =
    target === 'launcher' ? launcherPosition.value : panelPosition.value;
  if (!position) return;
  setFloatingPosition(target, position);
  persistFloatingPositions();
}

function handleViewportResize() {
  void nextTick(clampVisibleFloatingPosition);
}

function isInteractiveDragTarget(target: EventTarget | null) {
  return (
    target instanceof Element &&
    Boolean(
      target.closest(
        'button, a, input, textarea, select, [contenteditable="true"], [role="button"]',
      ),
    )
  );
}

function isPanelDragSurface(event: PointerEvent) {
  const target = event.target;
  if (!(target instanceof Element) || isInteractiveDragTarget(target)) {
    return false;
  }
  if (target.closest('.assistant-pro-head, .assistant-pro-home-main')) {
    return true;
  }
  return (
    event.pointerType !== 'touch' && target.matches('.assistant-pro-chat-log')
  );
}

function startPanelDrag(event: PointerEvent) {
  if (!isPanelDragSurface(event)) return;
  startDrag('panel', event);
}

function startDrag(target: DragTarget, event: PointerEvent) {
  if (!isFloating.value || props.suspended) return;
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  if (target === 'panel' && isInteractiveDragTarget(event.target)) return;

  const element = target === 'launcher' ? launcherRef.value : panelRef.value;
  if (!element) return;

  const rect = element.getBoundingClientRect();
  activeDrag = {
    captureElement: element,
    moved: false,
    origin: { x: rect.left, y: rect.top },
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    target,
  };
  element.setPointerCapture?.(event.pointerId);
  window.addEventListener('pointermove', handleDragMove, { passive: false });
  window.addEventListener('pointerup', finishDrag);
  window.addEventListener('pointercancel', finishDrag);
}

function handleDragMove(event: PointerEvent) {
  const drag = activeDrag;
  if (!drag || event.pointerId !== drag.pointerId) return;

  const deltaX = event.clientX - drag.startX;
  const deltaY = event.clientY - drag.startY;
  if (!drag.moved && Math.hypot(deltaX, deltaY) < DRAG_THRESHOLD_PX) {
    return;
  }

  drag.moved = true;
  draggingTarget.value = drag.target;
  event.preventDefault();
  setFloatingPosition(drag.target, {
    x: drag.origin.x + deltaX,
    y: drag.origin.y + deltaY,
  });
}

function stopDragListeners() {
  window.removeEventListener('pointermove', handleDragMove);
  window.removeEventListener('pointerup', finishDrag);
  window.removeEventListener('pointercancel', finishDrag);
}

function finishDrag(event: PointerEvent) {
  const drag = activeDrag;
  if (!drag || event.pointerId !== drag.pointerId) return;

  if (drag.captureElement.hasPointerCapture?.(drag.pointerId)) {
    drag.captureElement.releasePointerCapture?.(drag.pointerId);
  }
  if (drag.moved) {
    persistFloatingPositions();
    if (drag.target === 'launcher') {
      suppressLauncherClick = true;
      if (launcherClickResetTimer) {
        window.clearTimeout(launcherClickResetTimer);
      }
      launcherClickResetTimer = window.setTimeout(() => {
        suppressLauncherClick = false;
        launcherClickResetTimer = null;
      }, 250);
    }
  }

  activeDrag = null;
  draggingTarget.value = null;
  stopDragListeners();
}

function cancelActiveDrag() {
  activeDrag = null;
  draggingTarget.value = null;
  stopDragListeners();
}

function handleLauncherClick() {
  if (suppressLauncherClick) {
    suppressLauncherClick = false;
    if (launcherClickResetTimer) {
      window.clearTimeout(launcherClickResetTimer);
      launcherClickResetTimer = null;
    }
    return;
  }
  void openAssistant();
}

function createId(prefix: string) {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

function createWelcomeMessages(): AssistantChatMessage[] {
  return [
    {
      id: createId('welcome'),
      role: 'assistant',
      content: assistantCopy('welcome'),
    },
  ];
}

function assistantLocale() {
  return String(i18n.global.locale.value || preferences.app.locale || 'en-US');
}

function assistantUsesChinese() {
  return assistantLocale().toLowerCase().startsWith('zh');
}

function assistantCopy(key: AssistantCopyKey) {
  return $t(`assistantSupport.${key}`);
}

function assistantFailureCopy(error: unknown) {
  const code = assistantRequestErrorCode(error);
  if (
    code === 'http_429' ||
    code.includes('queue_full') ||
    code.includes('queue_timeout') ||
    code.includes('rate_limit')
  ) {
    return assistantCopy('requestBusy');
  }
  if (code.includes('timeout') || code.includes('stream_incomplete')) {
    return assistantCopy('requestTimeout');
  }
  if (
    code === 'http_401' ||
    code === 'http_404' ||
    code.includes('missing_api_key') ||
    code.includes('missing_model') ||
    code.includes('model_api_key_not_configured') ||
    code.includes('model_provider_not_ready') ||
    code.includes('model_unavailable') ||
    code.includes('provider_error') ||
    code.includes('provider_failed') ||
    code.includes('provider_unavailable')
  ) {
    return assistantCopy('requestUnavailable');
  }
  return assistantCopy('requestError');
}

function assistantPreferredLanguage() {
  return assistantLocale();
}

function viewUsesPageContext(view = activeView.value) {
  return view === 'chat' || view === 'home';
}

function contextLabel(value: unknown, fallback: string) {
  const label = String(value || '').trim();
  if (!label) return fallback;
  if (label.includes('/') || label.includes(':')) return fallback;
  if (!assistantUsesChinese()) return label;
  if (ZH_CONTEXT_LABELS[label]) return ZH_CONTEXT_LABELS[label];
  return label;
}

function cancelCurrentConversationWork() {
  conversationEpoch += 1;
  questionQueueGeneration += 1;
  questionQueue.length = 0;
  questionQueueWorker = null;
  pendingAssistantMessageId.value = '';
  activeStreamController?.abort();
  activeStreamController = null;
  cardsRequestSeq += 1;
  input.value = '';
  loadingCards.value = false;
  sending.value = false;
  errorText.value = '';
  cards.value = [];
  lastSubmitted.value = { at: 0, text: '' };
}

function resetConversation(nextView: 'chat' | 'home' = 'chat') {
  cancelCurrentConversationWork();
  conversationRequestSeq += 1;
  loadingConversation.value = false;
  conversationErrorText.value = '';
  conversationId.value = createId('support_session');
  lastIntent.value = '';
  lastAnswerSummary.value = '';
  messages.value = createWelcomeMessages();
  activeView.value = nextView;
  if (open.value && !props.suspended) {
    void refreshCards();
    void focusInput();
  }
}

function resetAssistantScope() {
  conversationRequestSeq += 1;
  updateRequestSeq += 1;
  conversationRows.value = [];
  updateRows.value = [];
  conversationErrorText.value = '';
  updateErrorText.value = '';
  loadingConversations.value = false;
  loadingConversation.value = false;
  loadingUpdates.value = false;
  resetConversation(props.entryMode === 'inline' ? 'chat' : 'home');
}

function closeAssistant() {
  open.value = false;
  resetConversation(isFloating.value ? 'home' : 'chat');
}

defineExpose({ resetConversation });

function conversationContext(): AssistantConversationContext {
  return {
    conversation_id: conversationId.value,
    session_id: conversationId.value,
    last_answer_summary: lastAnswerSummary.value,
    last_intent: lastIntent.value,
    preferred_language: assistantPreferredLanguage(),
  };
}

function buildPageContext(): AssistantPageContext {
  const base = collectAssistantPageContext(route);
  const override = props.pageContext || {};
  return {
    ...base,
    ...override,
    scroll_percent:
      override.scroll_percent ??
      scrollPercentOverride.value ??
      base.scroll_percent,
    safe_metadata: {
      ...base.safe_metadata,
      ...override.safe_metadata,
    },
  };
}

async function focusInput() {
  await nextTick();
  inputRef.value?.focus?.();
}

async function openAssistant() {
  open.value = true;
  if (activeView.value === 'conversations') {
    await refreshConversationList();
    return;
  }
  if (activeView.value === 'updates') {
    await refreshUpdates();
    return;
  }
  await refreshCards();
  if (activeView.value === 'chat') {
    await focusInput();
  }
}

function historySources(turn: AssistantConversationTurn) {
  return normalizedSources(
    (turn.knowledge || []).map((source) => ({
      id: source.id || source.canonical_id || source.document_id,
      kind: source.source || 'knowledge',
      title: String(source.title || '').trim(),
      url: source.url,
    })),
  );
}

function messagesFromConversationTurns(turns: AssistantConversationTurn[]) {
  return turns.flatMap<AssistantChatMessage>((turn, index) => {
    const result: AssistantChatMessage[] = [];
    const question = String(turn.question || '').trim();
    const answer = String(turn.answer || '').trim();
    const key = turn.id || turn.request_id || `${index}`;
    if (question) {
      result.push({
        content: question,
        id: `history_user_${key}`,
        role: 'user',
      });
    }
    if (answer) {
      result.push({
        content: answer,
        id: `history_assistant_${key}`,
        role: 'assistant',
        sources: historySources(turn),
      });
    }
    return result;
  });
}

async function refreshConversationList() {
  if (!open.value || props.suspended) return;
  const seq = ++conversationRequestSeq;
  loadingConversations.value = true;
  conversationErrorText.value = '';
  conversationRows.value = [];
  try {
    const response = await fetchAssistantConversations({ limit: 50 });
    if (seq !== conversationRequestSeq) return;
    conversationRows.value = Array.isArray(response.conversations)
      ? response.conversations
      : [];
  } catch {
    if (seq !== conversationRequestSeq) return;
    conversationRows.value = [];
    conversationErrorText.value = assistantCopy('conversationListError');
  } finally {
    if (seq === conversationRequestSeq) {
      loadingConversations.value = false;
    }
  }
}

async function refreshUpdates() {
  if (!open.value || props.suspended) return;
  const seq = ++updateRequestSeq;
  loadingUpdates.value = true;
  updateErrorText.value = '';
  try {
    const response = await fetchAssistantUpdates({
      limit: 20,
      preferred_language: assistantPreferredLanguage(),
    });
    if (seq !== updateRequestSeq) return;
    updateRows.value = Array.isArray(response.updates) ? response.updates : [];
  } catch {
    if (seq !== updateRequestSeq) return;
    updateRows.value = [];
    updateErrorText.value = assistantCopy('updatesError');
  } finally {
    if (seq === updateRequestSeq) {
      loadingUpdates.value = false;
    }
  }
}

async function openConversation(conversationIdValue: string) {
  const targetId = String(conversationIdValue || '').trim();
  if (!targetId || props.suspended) return;
  const seq = ++conversationRequestSeq;
  loadingConversation.value = true;
  conversationErrorText.value = '';
  try {
    const response = await fetchAssistantConversation(targetId);
    if (seq !== conversationRequestSeq) return;
    const turns = Array.isArray(response.turns) ? response.turns : [];
    cancelCurrentConversationWork();
    conversationId.value = response.conversation_id || targetId;
    messages.value = messagesFromConversationTurns(turns);
    const latestTurn = turns.at(-1);
    lastIntent.value = latestTurn?.intent || '';
    lastAnswerSummary.value = String(latestTurn?.answer || '').slice(0, 500);
    activeView.value = 'chat';
    await refreshCards();
    await focusInput();
  } catch {
    if (seq !== conversationRequestSeq) return;
    conversationErrorText.value = assistantCopy('conversationLoadError');
  } finally {
    if (seq === conversationRequestSeq) {
      loadingConversation.value = false;
    }
  }
}

function showHome() {
  activeView.value = 'home';
  conversationErrorText.value = '';
  if (open.value && !props.suspended) {
    void refreshCards();
  }
}

function showConversations() {
  activeView.value = 'conversations';
  void refreshConversationList();
}

function showUpdates() {
  activeView.value = 'updates';
  void refreshUpdates();
}

function backToConversations() {
  activeView.value = 'conversations';
  void refreshConversationList();
}

function handleHeaderRefresh() {
  if (activeView.value === 'updates') {
    void refreshUpdates();
    return;
  }
  if (activeView.value === 'conversations') {
    void refreshConversationList();
    return;
  }
  resetConversation(activeView.value === 'home' ? 'home' : 'chat');
}

async function refreshCards() {
  if (!open.value) return;
  const seq = ++cardsRequestSeq;
  loadingCards.value = true;
  errorText.value = '';
  const pageContext = buildPageContext();
  try {
    const response = await fetchAssistantContextCards({
      caller: CALLER,
      conversation: conversationContext(),
      limit: 4,
      page_context: pageContext,
    });
    if (seq !== cardsRequestSeq) return;
    cards.value = response.cards?.length
      ? response.cards
      : fallbackContextCards(pageContext);
  } catch {
    if (seq !== cardsRequestSeq) return;
    cards.value = fallbackContextCards(pageContext);
    errorText.value = cards.value.length > 0 ? '' : assistantCopy('cardsError');
  } finally {
    if (seq === cardsRequestSeq) {
      loadingCards.value = false;
    }
  }
}

function fallbackContextCards(
  pageContext: AssistantPageContext,
): AssistantContextCard[] {
  const zh = assistantUsesChinese();
  const area = contextLabel(
    pageContext.product_area || pageContext.title,
    assistantCopy('defaultPageLabel'),
  );
  const section = contextLabel(
    pageContext.visible_section || pageContext.url,
    assistantCopy('defaultSectionLabel'),
  );
  const scroll = Math.max(0, Math.min(100, pageContext.scroll_percent || 0));
  const nearBottom = scroll >= 50;
  const cards = zh
    ? [
        `这个${area}页面我下一步应该先做什么？`,
        `根据当前${section}，帮我解释页面上的关键数据。`,
        nearBottom
          ? `我已经滚到页面 ${scroll}% 左右，这一屏有什么需要注意？`
          : `这个页面有哪些常见接入或支付问题？`,
        `如果这里没有数据，我该从哪里开始排查？`,
      ]
    : [
        `What should I do next on this ${area} page?`,
        `Explain the key data shown in ${section}.`,
        nearBottom
          ? `I am around ${scroll}% down the page. What should I check here?`
          : `What common integration or payment issues apply to this page?`,
        `If this page has no data, where should I start troubleshooting?`,
      ];

  return cards.map((question, index) => ({
    id: `fallback_${index}_${scroll}`,
    intent: 'page_context_help',
    label: question,
    priority: 100 - index,
    question,
    relevance: 0.5,
  }));
}

function isDuplicateSubmit(text: string) {
  const now = Date.now();
  const previous = lastSubmitted.value;
  const duplicate =
    previous.text === text && now - previous.at < DUPLICATE_WINDOW_MS;
  lastSubmitted.value = { at: now, text };
  return duplicate;
}

function normalizedSources(sources?: AssistantSourceCard[]) {
  const seen = new Set<string>();
  return (Array.isArray(sources) ? sources : [])
    .filter((source) => source && String(source.title || '').trim())
    .map((source) => ({
      id: source.id || source.title,
      kind: source.kind || 'knowledge',
      label: source.label || assistantCopy('sourceFallback'),
      title: String(source.title || '').trim(),
      url: safeSourceUrl(source.url),
    }))
    .filter((source) => {
      const signature = `${source.title}|${source.label}|${source.url || ''}`;
      if (seen.has(signature)) return false;
      seen.add(signature);
      return true;
    })
    .slice(0, 4);
}

function safeSourceUrl(value?: string) {
  const url = String(value || '').trim();
  if (!url) return '';
  if (/^\/(?!\/)/.test(url)) return url;
  if (!/^https?:\/\//i.test(url)) return '';
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.endsWith('.local')
    ) {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

function updateAssistantMessage(
  id: string,
  updater: (message: AssistantChatMessage) => AssistantChatMessage,
) {
  const index = messages.value.findIndex((message) => message.id === id);
  if (index === -1) return;
  messages.value[index] = updater(messages.value[index]!);
}

function submit(question?: string) {
  const text = (question || input.value).trim();
  if (!text || isDuplicateSubmit(text)) return;

  input.value = '';
  errorText.value = '';
  messages.value.push({
    id: createId('user'),
    role: 'user',
    content: text,
  });
  questionQueue.push({
    epoch: conversationEpoch,
    text,
  });
  startQuestionQueue();
}

function startQuestionQueue() {
  if (questionQueueWorker || questionQueue.length === 0) return;

  const generation = questionQueueGeneration;
  sending.value = true;
  const worker = drainQuestionQueue(generation);
  questionQueueWorker = worker;
  void worker.finally(() => {
    if (
      generation !== questionQueueGeneration ||
      questionQueueWorker !== worker
    ) {
      return;
    }
    questionQueueWorker = null;
    sending.value = false;
    pendingAssistantMessageId.value = '';
    if (questionQueue.length > 0) {
      startQuestionQueue();
      return;
    }
    void focusInput();
  });
}

async function drainQuestionQueue(generation: number) {
  while (true) {
    if (generation !== questionQueueGeneration) return;
    const queuedQuestion = questionQueue.shift();
    if (!queuedQuestion) return;

    await nextTick();
    if (
      generation !== questionQueueGeneration ||
      queuedQuestion.epoch !== conversationEpoch
    ) {
      continue;
    }
    await streamQueuedQuestion(queuedQuestion);
  }
}

async function streamQueuedQuestion({ epoch, text }: QueuedQuestion) {
  const assistantMessageId = createId('assistant');
  messages.value.push({
    id: assistantMessageId,
    role: 'assistant',
    content: '',
  });
  pendingAssistantMessageId.value = assistantMessageId;
  errorText.value = '';

  const streamController = new AbortController();
  activeStreamController = streamController;

  try {
    const answer = await streamAssistant(
      {
        caller: CALLER,
        conversation: conversationContext(),
        message: text,
        page_context: buildPageContext(),
      },
      {
        onDelta(delta) {
          if (epoch !== conversationEpoch) return;
          if (pendingAssistantMessageId.value === assistantMessageId) {
            pendingAssistantMessageId.value = '';
          }
          updateAssistantMessage(assistantMessageId, (message) => ({
            ...message,
            content: `${message.content}${delta}`,
          }));
        },
        onDone(doneAnswer) {
          if (epoch !== conversationEpoch) return;
          if (pendingAssistantMessageId.value === assistantMessageId) {
            pendingAssistantMessageId.value = '';
          }
          const reply = doneAnswer.reply || assistantCopy('emptyReply');
          updateAssistantMessage(assistantMessageId, (message) => ({
            ...message,
            content: reply,
            sources: normalizedSources(doneAnswer.sources),
          }));
        },
      },
      {
        signal: streamController.signal,
      },
    );
    if (epoch !== conversationEpoch) return;
    if (pendingAssistantMessageId.value === assistantMessageId) {
      pendingAssistantMessageId.value = '';
    }
    const reply = answer.reply || assistantCopy('emptyReply');
    updateAssistantMessage(assistantMessageId, (message) => ({
      ...message,
      content: reply,
      sources: normalizedSources(answer.sources),
    }));
    lastIntent.value = answer.intent || '';
    lastAnswerSummary.value = reply.slice(0, 500);
    void refreshCards();
  } catch (error) {
    if (epoch !== conversationEpoch) return;
    if (pendingAssistantMessageId.value === assistantMessageId) {
      pendingAssistantMessageId.value = '';
    }
    const failureCopy = assistantFailureCopy(error);
    errorText.value = failureCopy;
    updateAssistantMessage(assistantMessageId, (message) => ({
      ...message,
      content: failureCopy,
      sources: [],
    }));
  } finally {
    if (activeStreamController === streamController) {
      activeStreamController = null;
    }
    if (pendingAssistantMessageId.value === assistantMessageId) {
      pendingAssistantMessageId.value = '';
    }
  }
}

function handleInputKeydown(event: KeyboardEvent) {
  if (event.key !== 'Enter' || event.shiftKey) return;
  event.preventDefault();
  submit();
}

function handleInputValueUpdate(value: string) {
  input.value = value;
}

function scrollPercentFromEvent(event?: Event) {
  const target = event?.target;
  if (!(target instanceof HTMLElement)) return undefined;
  const maxScroll = target.scrollHeight - target.clientHeight;
  if (maxScroll <= 0) return undefined;
  return Math.max(
    0,
    Math.min(100, Math.round((target.scrollTop / maxScroll) * 100)),
  );
}

function handlePageScroll(event?: Event) {
  if (
    !open.value ||
    props.suspended ||
    loadingCards.value ||
    !viewUsesPageContext()
  ) {
    return;
  }
  const eventScroll = scrollPercentFromEvent(event);
  if (typeof eventScroll === 'number') {
    scrollPercentOverride.value = eventScroll;
  }
  const scroll = eventScroll ?? buildPageContext().scroll_percent ?? 0;
  const bucket = Math.floor(scroll / SCROLL_REFRESH_BUCKET_SIZE);
  if (bucket === lastScrollBucket) return;
  lastScrollBucket = bucket;
  if (scrollRefreshTimer) window.clearTimeout(scrollRefreshTimer);
  scrollRefreshTimer = window.setTimeout(() => {
    if (open.value && !props.suspended) {
      void refreshCards();
    }
  }, 500);
}

watch(
  () => route.fullPath,
  () => {
    scrollPercentOverride.value = null;
    lastScrollBucket = -1;
    if (open.value && viewUsesPageContext()) {
      refreshCards();
    }
  },
);

watch(
  () => props.identityKey,
  () => {
    resetAssistantScope();
  },
);

watch(
  i18n.global.locale,
  (locale, previousLocale) => {
    if (locale === previousLocale) return;
    resetAssistantScope();
  },
  { flush: 'post' },
);

watch(
  () => props.suspended,
  (suspended) => {
    if (!suspended) return;
    open.value = false;
    resetAssistantScope();
  },
  { immediate: true },
);

watch(open, async () => {
  if (!isFloating.value || props.suspended) return;
  await nextTick();
  clampVisibleFloatingPosition();
});

onBeforeUnmount(() => {
  cancelCurrentConversationWork();
  conversationRequestSeq += 1;
  updateRequestSeq += 1;
  cancelActiveDrag();
  if (launcherClickResetTimer) {
    window.clearTimeout(launcherClickResetTimer);
    launcherClickResetTimer = null;
  }
  if (scrollRefreshTimer) {
    window.clearTimeout(scrollRefreshTimer);
    scrollRefreshTimer = null;
  }
  window.removeEventListener('scroll', handlePageScroll);
  document.removeEventListener(
    'scroll',
    handlePageScroll,
    SCROLL_LISTENER_OPTIONS,
  );
  window.removeEventListener('resize', handleViewportResize);
});

onMounted(async () => {
  restoreFloatingPositions();
  await nextTick();
  clampVisibleFloatingPosition();
  window.addEventListener('scroll', handlePageScroll, { passive: true });
  document.addEventListener(
    'scroll',
    handlePageScroll,
    SCROLL_LISTENER_OPTIONS,
  );
  window.addEventListener('resize', handleViewportResize, { passive: true });
  if (open.value && !props.suspended) {
    if (activeView.value === 'conversations') {
      void refreshConversationList();
    } else if (activeView.value === 'updates') {
      void refreshUpdates();
    } else {
      void refreshCards();
    }
  }
});
</script>

<template>
  <button
    v-if="!props.suspended && !open"
    ref="launcherRef"
    class="assistant-pro-launcher show"
    :class="{
      'is-draggable': isFloating,
      'is-dragging': draggingTarget === 'launcher',
    }"
    :style="launcherStyle"
    :aria-label="$t('assistantSupport.entryAria')"
    type="button"
    @click="handleLauncherClick"
    @pointerdown="startDrag('launcher', $event)"
  >
    <span class="assistant-pro-launcher-icon" aria-hidden="true">
      <RobotOutlined />
      <i></i>
    </span>
  </button>

  <section
    v-show="!props.suspended && open"
    ref="panelRef"
    class="assistant-pro-panel open"
    :class="{
      'has-custom-position': Boolean(panelPosition),
      'is-draggable': isFloating,
      'is-dragging': draggingTarget === 'panel',
    }"
    :aria-label="assistantPanelAria"
    :style="panelStyle"
    @pointerdown="startPanelDrag"
  >
    <AssistantPanelHeader
      :back-label="assistantCopy('backToConversations')"
      :close-label="assistantCopy('close')"
      :loading="headerLoading"
      :page-label="headerPageLabel"
      :refresh-label="headerRefreshLabel"
      :show-back="activeView === 'chat' && isFloating"
      :title="assistantTitle"
      @back="backToConversations"
      @close="closeAssistant"
      @refresh="handleHeaderRefresh"
    />

    <AssistantUpdates
      v-if="activeView === 'updates'"
      key="assistant-updates"
      :date-fallback="assistantCopy('updatesDateFallback')"
      :empty-hint="assistantCopy('updatesEmptyHint')"
      :empty-label="assistantCopy('updatesEmpty')"
      :error-text="updateErrorText"
      :loading="loadingUpdates"
      :locale="assistantLocale()"
      :read-more-label="assistantCopy('updatesReadMore')"
      :retry-label="assistantCopy('retry')"
      :subtitle="assistantCopy('updatesSubtitle')"
      :title="assistantCopy('updates')"
      :updates="updates"
      @retry="refreshUpdates"
    />

    <AssistantConversationList
      v-else-if="activeView === 'conversations'"
      key="assistant-conversations"
      :conversations="conversations"
      :empty-hint="assistantCopy('emptyConversationsHint')"
      :empty-label="assistantCopy('emptyConversations')"
      :error-text="conversationErrorText"
      :loading="loadingConversations || loadingConversation"
      :locale="assistantLocale()"
      :new-conversation-label="assistantCopy('newConversation')"
      :retry-label="assistantCopy('retry')"
      :title="assistantCopy('conversations')"
      @new-conversation="resetConversation"
      @retry="refreshConversationList"
      @select="openConversation"
    />

    <section
      v-else
      :key="`assistant-current-${activeView}`"
      class="assistant-pro-current"
      :class="{ 'is-home': activeView === 'home' }"
    >
      <div v-if="activeView === 'home'" class="assistant-pro-home-main">
        <span>{{ assistantTitle }}</span>
        <h2>{{ assistantCopy('welcomeTitle') }}</h2>
        <p>{{ assistantCopy('welcomeSubtitle') }}</p>
      </div>

      <section class="assistant-pro-chat">
        <AssistantSuggestions
          v-if="!hasUserMessages"
          :cards="cards"
          :count-label="cardCountLabel"
          :label="assistantSuggestionsLabel"
          :loading="loadingCards"
          @submit="submit"
        />

        <AssistantChatLog
          :messages="messages"
          :pending-assistant-message-id="pendingAssistantMessageId"
          :source-fallback="assistantCopy('sourceFallback')"
          :sources-label="assistantCopy('sources')"
          :you-initial="assistantCopy('youInitial')"
        />

        <p v-if="errorText" class="assistant-pro-error">{{ errorText }}</p>

        <AssistantComposer
          ref="inputRef"
          :input-aria="assistantInputAria"
          :placeholder="assistantInputPlaceholder"
          :send-aria="assistantSendAria"
          :value="input"
          @keydown="handleInputKeydown"
          @submit="submit()"
          @update-value="handleInputValueUpdate"
        />
      </section>
    </section>

    <nav
      v-if="isFloating"
      class="assistant-pro-nav"
      :aria-label="assistantTitle"
    >
      <button
        :class="{ active: activeView === 'home' }"
        type="button"
        @click="showHome"
      >
        <HomeOutlined />
        <span>{{ assistantCopy('homeTab') }}</span>
      </button>
      <button
        :class="{
          active: activeView === 'chat' || activeView === 'conversations',
        }"
        type="button"
        @click="showConversations"
      >
        <MessageOutlined />
        <span>{{ assistantCopy('chatTab') }}</span>
        <small v-if="conversations.length > 0">
          {{ conversations.length }}
        </small>
      </button>
      <button
        :class="{ active: activeView === 'updates' }"
        type="button"
        @click="showUpdates"
      >
        <NotificationOutlined />
        <span>{{ assistantCopy('updatesTab') }}</span>
      </button>
    </nav>
  </section>
</template>

<style scoped>
@media (max-width: 760px) {
  .assistant-pro-panel {
    right: 14px;
    bottom: 76px;
    left: 14px;
    width: auto;
    height: min(620px, calc(100vh - 106px));
  }

  .assistant-pro-panel.has-custom-position {
    width: calc(100vw - 28px);
  }

  .assistant-pro-launcher {
    right: 20px;
    bottom: 72px;
  }

  .assistant-pro-chip-row {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 760px) {
  .assistant-pro-panel {
    right: 14px;
    bottom: 72px;
    left: 14px;
    width: auto;
    height: min(620px, calc(100dvh - 96px));
  }

  .assistant-pro-panel.has-custom-position {
    width: calc(100vw - 28px);
  }

  .assistant-pro-launcher {
    right: 18px;
    bottom: 72px;
  }
}

.assistant-pro-panel {
  --assistant-accent: #ed6b2f;
  --assistant-accent-hover: #c2511a;
  --assistant-accent-soft: rgb(237 107 47 / 9%);
  --assistant-bg: #f7f8fb;
  --assistant-border: #e6e8ef;
  --assistant-border-strong: rgb(237 107 47 / 28%);
  --assistant-muted: #7c8495;
  --assistant-surface: #fff;
  --assistant-surface-hover: #f4f5f9;
  --assistant-surface-raised: #fff;
  --assistant-text: #171923;
  --assistant-text-soft: #424857;

  position: fixed;
  right: 24px;
  bottom: 84px;
  z-index: 1900;
  display: flex;
  flex-direction: column;
  width: min(396px, calc(100vw - 48px));
  height: min(592px, calc(100vh - 136px));
  overflow: hidden;
  font-family:
    Inter, 'SF Pro Text', 'SF Pro Display', 'PingFang SC', 'Microsoft YaHei',
    sans-serif;
  color: var(--assistant-text);
  text-rendering: optimizelegibility;
  background: rgb(255 255 255 / 98%);
  backdrop-filter: blur(18px);
  border: 1px solid var(--assistant-border);
  border-radius: 8px;
  box-shadow:
    0 24px 64px rgb(22 27 45 / 18%),
    0 0 0 1px rgb(237 107 47 / 6%),
    0 3px 12px rgb(22 27 45 / 8%);
  -webkit-font-smoothing: antialiased;
}

.assistant-pro-panel::before {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  display: block;
  height: 1px;
  pointer-events: none;
  content: '';
  background: linear-gradient(
    90deg,
    transparent,
    #ed6b2f 30%,
    #f5a07a 70%,
    transparent
  );
  opacity: 0.9;
}

.assistant-pro-head {
  display: flex;
  gap: 10px;
  align-items: center;
  min-height: 58px;
  padding: 12px 14px;
  color: var(--assistant-text);
  background: var(--assistant-surface);
  border-bottom: 1px solid var(--assistant-border);
}

.assistant-pro-panel.is-draggable .assistant-pro-head {
  touch-action: none;
  cursor: grab;
  user-select: none;
}

.assistant-pro-panel.is-dragging .assistant-pro-head {
  cursor: grabbing;
}

.assistant-pro-mark {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 36px;
  height: 36px;
  font-size: 13px;
  font-weight: 800;
  color: #fff;
  background: #ed6b2f;
  border-radius: 8px;
}

.assistant-pro-title {
  flex: 1;
  min-width: 0;
}

.assistant-pro-title b {
  display: block;
  font-size: 14px;
  line-height: 1.25;
}

.assistant-pro-title span {
  display: block;
  margin-top: 2px;
  overflow: hidden;
  font-size: 12px;
  color: #6b7280;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.assistant-pro-actions {
  display: flex;
  gap: 6px;
  align-items: center;
}

.assistant-pro-head-btn {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  color: #4b5563;
  cursor: pointer;
  background: #f8fafc;
  border: 1px solid #e5eaf1;
  border-radius: 7px;
}

.assistant-pro-head-btn:hover {
  color: #c2511a;
  background: #fff8f3;
  border-color: #f6c9b3;
}

.assistant-pro-suggestions {
  padding: 12px 14px 13px;
  background: var(--assistant-surface);
  border-bottom: 1px solid var(--assistant-border);
}

.assistant-pro-suggestion-head {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
  font-size: 12px;
  font-weight: 800;
  color: #1f2937;
}

.assistant-pro-suggestion-head span {
  display: inline-flex;
  gap: 6px;
  align-items: center;
}

.assistant-pro-suggestion-head small {
  margin-left: auto;
  font-size: 11px;
  font-weight: 700;
  color: #8a93a5;
}

.assistant-pro-chip-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}

.assistant-pro-suggestion-card {
  min-height: 38px;
  padding: 8px 9px;
  overflow: hidden;
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  line-height: 1.35;
  color: #39445a;
  text-align: left;
  cursor: pointer;
  background: #fff;
  border: 1px solid #e0e6ef;
  border-radius: 7px;
}

.assistant-pro-suggestion-card span {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.assistant-pro-suggestion-card:hover,
.assistant-pro-suggestion-card:focus-visible {
  color: #c2511a;
  background: #fff8f3;
  border-color: #f6c9b3;
  outline: none;
}

.assistant-pro-muted {
  font-size: 12px;
  color: #8a93a5;
}

.assistant-pro-chat-log {
  flex: 1;
  min-height: 0;
  padding: 14px 14px 16px;
  overflow: auto;
  background: var(--assistant-bg);
}

.assistant-pro-time {
  margin: 2px 0 14px;
  font-size: 11.5px;
  color: #a4adbb;
  text-align: center;
}

.assistant-pro-message {
  display: flex;
  gap: 8px;
  align-items: flex-end;
  min-width: 0;
  margin-bottom: 13px;
}

.assistant-pro-message-user {
  justify-content: flex-end;
}

.assistant-pro-message-user .assistant-pro-avatar {
  order: 2;
  background: #314061;
  border-radius: 50%;
}

.assistant-pro-avatar {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 27px;
  height: 27px;
  font-size: 11px;
  font-weight: 800;
  color: #fff;
  background: #4b5568;
  border-radius: 7px;
}

.assistant-pro-bubble {
  min-width: 0;
  max-width: min(330px, 100%);
  padding: 10px 11px;
  font-size: 13px;
  line-height: 1.55;
  color: #1f2937;
  word-break: break-word;
  overflow-wrap: anywhere;
  background: #fff;
  border: 1px solid #eceff4;
  border-radius: 10px;
  box-shadow: 0 1px 1px rgb(20 32 51 / 3%);
}

.assistant-pro-message-user .assistant-pro-bubble {
  color: #252936;
  background: #eef0f5;
  border-color: #dde1e9;
}

.assistant-pro-bubble p {
  max-width: 100%;
  margin: 0;
  word-break: break-word;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.assistant-pro-sources {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding-top: 8px;
  margin-top: 8px;
  border-top: 1px solid #f2f4f8;
}

.assistant-pro-sources span,
.assistant-pro-sources a {
  display: inline-flex;
  align-items: center;
  min-height: 22px;
  font-size: 11px;
  border-radius: 999px;
}

.assistant-pro-sources span {
  font-weight: 800;
  color: #8a93a5;
}

.assistant-pro-sources a {
  max-width: min(230px, 100%);
  padding: 2px 7px;
  overflow: hidden;
  color: #5f6b7c;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;
  background: #f2f4f8;
}

.assistant-pro-sources a:hover {
  color: #c2511a;
  background: #fff0e8;
}

.assistant-pro-sources .assistant-pro-source-disabled {
  max-width: min(230px, 100%);
  padding: 2px 7px;
  overflow: hidden;
  color: #7b8492;
  text-overflow: ellipsis;
  white-space: nowrap;
  background: #f6f7f9;
}

.assistant-pro-error {
  padding: 7px 12px;
  margin: 0;
  font-size: 12px;
  line-height: 18px;
  color: #9a3412;
  background: #fff7ed;
  border-top: 1px solid #fed7aa;
}

.assistant-pro-composer {
  padding: 10px;
  background: var(--assistant-surface);
  border-top: 1px solid var(--assistant-border);
}

.assistant-pro-composer-inner {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 6px 6px 6px 12px;
  background: #fff;
  border: 1px solid #eceff4;
  border-radius: 10px;
}

.assistant-pro-composer-inner:focus-within {
  border-color: #ed6b2f;
  box-shadow: 0 0 0 3px rgb(237 107 47 / 12%);
}

.assistant-pro-composer :deep(textarea) {
  min-height: 38px !important;
  padding: 8px 10px;
  font-size: 13px;
}

.assistant-pro-send {
  flex: 0 0 auto;
  min-width: 54px;
  height: 30px;
  font-size: 12.5px;
  font-weight: 800;
  background: #ed6b2f;
  border-color: #ed6b2f;
  border-radius: 8px;
}

.assistant-pro-send:hover,
.assistant-pro-send:focus-visible {
  background: #c2511a;
  border-color: #c2511a;
}

.assistant-pro-note {
  margin-top: 6px;
  font-size: 11.5px;
  color: #9aa3b0;
  text-align: center;
}

.assistant-pro-launcher {
  position: fixed;
  right: 24px;
  bottom: 84px;
  z-index: 1900;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  padding: 0;
  font: inherit;
  font-family:
    Inter, 'SF Pro Text', 'SF Pro Display', 'PingFang SC', 'Microsoft YaHei',
    sans-serif;
  color: #fff;
  cursor: pointer;
  background: #ed6b2f;
  border: 1px solid rgb(194 81 26 / 24%);
  border-radius: 50%;
  box-shadow:
    0 18px 38px rgb(22 27 45 / 20%),
    0 8px 20px rgb(237 107 47 / 30%),
    inset 0 1px 0 rgb(255 255 255 / 28%);
  transition:
    background 0.16s ease,
    box-shadow 0.16s ease,
    transform 0.16s ease;
}

.assistant-pro-launcher::before {
  position: absolute;
  inset: -5px;
  pointer-events: none;
  content: '';
  border: 1px solid rgb(237 107 47 / 30%);
  border-radius: 50%;
  animation: assistant-launcher-pulse 3.2s ease-out infinite;
}

.assistant-pro-launcher.is-draggable {
  touch-action: none;
  user-select: none;
}

.assistant-pro-launcher.is-dragging {
  cursor: grabbing;
}

.assistant-pro-launcher-icon {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  font-size: 25px;
  line-height: 1;
}

.assistant-pro-launcher-icon i {
  position: absolute;
  top: -3px;
  right: -4px;
  width: 10px;
  height: 10px;
  background: #40c77a;
  border: 2px solid #fff;
  border-radius: 50%;
  box-shadow: 0 2px 5px rgb(22 27 45 / 20%);
}

.assistant-pro-panel > .assistant-pro-head {
  min-height: 48px;
  background: rgb(255 255 255 / 94%);
}

.assistant-pro-panel.is-draggable .assistant-pro-home-main,
.assistant-pro-panel.is-draggable :deep(.assistant-pro-chat-log) {
  cursor: grab;
}

.assistant-pro-panel.is-dragging .assistant-pro-home-main,
.assistant-pro-panel.is-dragging :deep(.assistant-pro-chat-log) {
  cursor: grabbing;
}

.assistant-pro-panel.is-draggable :deep(.assistant-pro-message),
.assistant-pro-panel.is-draggable :deep(.assistant-pro-sources) {
  cursor: auto;
}

.assistant-pro-panel > .assistant-pro-suggestions {
  max-height: 92px;
}

.assistant-pro-panel > .assistant-pro-chat-log {
  min-height: 232px;
}

.assistant-pro-chat {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

.assistant-pro-chat > .assistant-pro-suggestions {
  max-height: 92px;
}

.assistant-pro-chat > .assistant-pro-chat-log {
  min-height: 232px;
}

.assistant-pro-current {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  background: var(--assistant-bg);
  animation: assistant-view-in 0.34s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.assistant-pro-current.is-home {
  display: grid;
  grid-template-rows: minmax(136px, 30fr) minmax(0, 70fr);
}

.assistant-pro-current.is-home > .assistant-pro-chat {
  min-height: 0;
  border-top: 1px solid var(--assistant-border);
}

.assistant-pro-current.is-home > .assistant-pro-chat > .assistant-pro-chat-log {
  min-height: 0;
}

.assistant-pro-home-main {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-height: 0;
  padding: 16px 20px;
  background-color: #fff;
  background-image:
    linear-gradient(rgb(237 107 47 / 3.5%) 1px, transparent 1px),
    linear-gradient(90deg, rgb(237 107 47 / 3.5%) 1px, transparent 1px),
    linear-gradient(180deg, rgb(237 107 47 / 7%), transparent 72%);
  background-size:
    24px 24px,
    24px 24px,
    100% 100%;
}

.assistant-pro-home-main > span {
  display: block;
  font-size: 11px;
  font-weight: 600;
  line-height: 16px;
  color: var(--assistant-accent);
  text-transform: uppercase;
}

.assistant-pro-home-main h2 {
  margin: 7px 0 0;
  font-size: 24px;
  font-weight: 650;
  line-height: 30px;
  color: var(--assistant-text);
}

.assistant-pro-home-main p {
  max-width: 320px;
  margin: 8px 0 0;
  font-size: 13px;
  line-height: 20px;
  color: var(--assistant-muted);
}

.assistant-pro-panel > .assistant-conversations {
  min-height: 0;
}

.assistant-pro-panel > .assistant-updates {
  min-height: 0;
}

.assistant-pro-nav {
  display: grid;
  flex: 0 0 auto;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  min-height: 52px;
  padding: 4px 8px 5px;
  background: rgb(255 255 255 / 98%);
  border-top: 1px solid var(--assistant-border);
}

.assistant-pro-nav button {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  justify-content: center;
  min-width: 0;
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  color: var(--assistant-muted);
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: 7px;
}

.assistant-pro-nav button:hover,
.assistant-pro-nav button:focus-visible,
.assistant-pro-nav button.active {
  color: var(--assistant-accent-hover);
  background: var(--assistant-accent-soft);
  outline: none;
}

.assistant-pro-nav button :deep(svg) {
  font-size: 15px;
}

.assistant-pro-nav small {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  font-size: 10px;
  color: var(--assistant-accent-hover);
  background: rgb(237 107 47 / 11%);
  border-radius: 999px;
}

.assistant-pro-launcher:hover,
.assistant-pro-launcher:focus-visible {
  color: #fff;
  background: #c2511a;
  border-color: rgb(151 61 16 / 34%);
  outline: none;
  box-shadow:
    0 20px 42px rgb(22 27 45 / 22%),
    0 10px 24px rgb(237 107 47 / 34%),
    0 0 0 4px rgb(237 107 47 / 12%);
  transform: translateY(-2px);
}

.assistant-pro-panel.open {
  transform-origin: right bottom;
  animation: assistant-panel-in 0.36s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.assistant-pro-home-main > *,
.assistant-pro-chat > * {
  animation: assistant-field-in 0.38s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.assistant-pro-home-main > :nth-child(2),
.assistant-pro-chat > :nth-child(2) {
  animation-delay: 0.04s;
}

.assistant-pro-home-main > :nth-child(3),
.assistant-pro-chat > :nth-child(3) {
  animation-delay: 0.08s;
}

.assistant-pro-chat > :nth-child(4) {
  animation-delay: 0.12s;
}

@keyframes assistant-panel-in {
  from {
    filter: blur(3px);
    opacity: 0;
    transform: translateY(12px) scale(0.975);
  }

  to {
    filter: blur(0);
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@keyframes assistant-view-in {
  from {
    opacity: 0;
    transform: translateY(10px) scale(0.99);
  }

  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@keyframes assistant-field-in {
  from {
    opacity: 0;
    transform: translateY(9px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes assistant-launcher-pulse {
  0%,
  72% {
    opacity: 0;
    transform: scale(0.92);
  }

  82% {
    opacity: 0.68;
  }

  100% {
    opacity: 0;
    transform: scale(1.16);
  }
}

@media (prefers-reduced-motion: reduce) {
  .assistant-pro-launcher::before,
  .assistant-pro-panel.open,
  .assistant-pro-current,
  .assistant-pro-home-main > *,
  .assistant-pro-chat > * {
    animation: none;
  }
}
</style>
