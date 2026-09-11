<script setup lang="ts">
import type { VisualAllocation } from '../../api/strategy-type';
import type { Option } from '../../hook';

import type { MerchantChannelCoinfig } from '#/api/settings/chanel-config';

import { computed, onMounted, ref, watch } from 'vue';

import { DictEnum } from '@vben/constants';
import { getPopupContainer } from '@vben/utils';

import { Alert, InputNumber, message, Modal, Select } from 'ant-design-vue';

import { dictDataInfo } from '#/api/system/dict/dict-data';

import { channelLogoFallbackText, resolveChannelLogo } from '../channel-logo';
import { normalizeFailureStrategy } from '../model';

const props = defineProps<{
  allocation: VisualAllocation;
  allocationOptions: VisualAllocation[];
  channels: MerchantChannelCoinfig[];
  open: boolean;
  paymentMethodType: string;
}>();

const emit = defineEmits<{
  'update:allocation': [allocation: VisualAllocation];
  'update:open': [open: boolean];
}>();

const draft = ref<VisualAllocation>({
  ...props.allocation,
  failureStrategy: normalizeFailureStrategy(props.allocation.failureStrategy),
});
const retryCodeOptions = ref<Option[]>([]);
const [messageApi, messageContextHolder] = message.useMessage();

const currentChannelAlias = computed(() => draft.value.channelAlias);
const orderedChannels = computed(() => {
  const currentRuleAliases = new Set(
    props.allocationOptions.map((item) => item.channelAlias),
  );
  const preferred = props.channels.filter((item) =>
    currentRuleAliases.has(item.channelAlias),
  );
  const remaining = props.channels.filter(
    (item) => !currentRuleAliases.has(item.channelAlias),
  );
  return [...preferred, ...remaining];
});
const retryCandidates = computed(() =>
  orderedChannels.value.map((item) => ({
    channelAlias: item.channelAlias,
    channelCode: item.channelCode,
    current: item.channelAlias === currentChannelAlias.value,
    selected: fallbackAllocation.value.some(
      (entry) => entry.channelAlias === item.channelAlias,
    ),
  })),
);
const smartRetryCandidates = computed(() =>
  retryCandidates.value.filter((item) => !item.current),
);

const fallbackTotal = computed(() =>
  (draft.value.failureStrategy.fallbackAllocation || []).reduce(
    (sum, item) => sum + Number(item.percentage || 0),
    0,
  ),
);

const fallbackAllocation = computed(
  () => draft.value.failureStrategy.fallbackAllocation || [],
);
const retryAllowed = computed(() => props.paymentMethodType === 'CARD');

watch(
  () => props.open,
  (open) => {
    if (!open) return;
    draft.value = {
      ...props.allocation,
      failureStrategy: normalizeFailureStrategy(
        props.allocation.failureStrategy,
      ),
    };
    if (!retryAllowed.value) {
      draft.value.failureStrategy = {
        fallbackAllocation: [],
        retryableInternalCodes: [],
        type: 'none',
      };
    }
  },
  { immediate: true },
);

onMounted(async () => {
  const retryCodes = await dictDataInfo(DictEnum.route_retry_error_code);
  retryCodeOptions.value = retryCodes.map((item) => ({
    label: item.dictLabel,
    value: item.dictValue,
  }));
});

function handleAddFallback(value: unknown) {
  if (typeof value !== 'string') {
    return;
  }
  const channelAlias = value;
  const channel = props.channels.find(
    (item) => item.channelAlias === channelAlias,
  );
  const fallbackAllocation =
    draft.value.failureStrategy.fallbackAllocation || [];
  if (
    !channel ||
    fallbackAllocation.some((item) => item.channelAlias === channelAlias)
  ) {
    return;
  }
  fallbackAllocation.push({
    channelAlias: channel.channelAlias,
    channelCode: channel.channelCode,
    percentage: draft.value.failureStrategy.type === 'smart-retry' ? 100 : 0,
  });
  draft.value.failureStrategy.fallbackAllocation = [...fallbackAllocation];
  if (draft.value.failureStrategy.type === 'smart-retry') {
    normalizeSmartRetryPercentages();
  }
}

function handleRemoveFallback(channelAlias: string) {
  draft.value.failureStrategy.fallbackAllocation = (
    draft.value.failureStrategy.fallbackAllocation || []
  ).filter((item) => item.channelAlias !== channelAlias);
  if (draft.value.failureStrategy.type === 'smart-retry') {
    normalizeSmartRetryPercentages();
  }
}

function toggleFallbackChannel(channelAlias: string) {
  const channel = props.channels.find(
    (item) => item.channelAlias === channelAlias,
  );
  if (!channel || channel.channelAlias === currentChannelAlias.value) {
    return;
  }
  const exists = fallbackAllocation.value.some(
    (item) => item.channelAlias === channelAlias,
  );
  if (exists) {
    handleRemoveFallback(channelAlias);
    return;
  }
  handleAddFallback(channelAlias);
}

function fallbackEntry(channelAlias: string) {
  return fallbackAllocation.value.find(
    (item) => item.channelAlias === channelAlias,
  );
}

function normalizeSmartRetryPercentages() {
  const fallbackAllocation =
    draft.value.failureStrategy.fallbackAllocation || [];
  if (fallbackAllocation.length === 0) {
    return;
  }
  const basePercentage = Math.floor(100 / fallbackAllocation.length);
  let remainder = 100 - basePercentage * fallbackAllocation.length;
  draft.value.failureStrategy.fallbackAllocation = fallbackAllocation.map(
    (item) => ({
      ...item,
      percentage: basePercentage + (remainder-- > 0 ? 1 : 0),
    }),
  );
}

function smartRetryHint() {
  if (smartRetryCandidates.value.length === 0) {
    return 'This payment method only has the current branch channel. Add other channels first or use retry-by-code.';
  }
  const selectedCount = fallbackAllocation.value.length;
  return selectedCount > 0
    ? `${selectedCount} selected retry channel${selectedCount > 1 ? 's' : ''}. CLINK picks one by the configured retry weights.`
    : 'Select at least one channel for CLINK Smart Retry.';
}

function channelShortName(channelAlias?: string, channelCode?: string) {
  return channelLogoFallbackText(channelAlias, channelCode);
}

function channelLogoSrc(channelAlias?: string, channelCode?: string) {
  return resolveChannelLogo(channelAlias, channelCode)?.src;
}

function channelLogoAlt(channelAlias?: string, channelCode?: string) {
  return channelAlias || channelCode || 'Channel';
}

function handleOk() {
  if (!retryAllowed.value) {
    draft.value.failureStrategy = {
      fallbackAllocation: [],
      retryableInternalCodes: [],
      type: 'none',
    };
    emit('update:allocation', draft.value);
    emit('update:open', false);
    return;
  }
  if (draft.value.failureStrategy.type === 'none') {
    draft.value.failureStrategy.retryableInternalCodes = [];
    draft.value.failureStrategy.fallbackAllocation = [];
  }
  if (draft.value.failureStrategy.type === 'error-codes') {
    if (!draft.value.failureStrategy.retryableInternalCodes?.length) {
      messageApi.error('Retryable internal codes are required');
      return;
    }
    if (fallbackTotal.value !== 100) {
      messageApi.error('Fallback allocation must total 100%');
      return;
    }
  }
  if (draft.value.failureStrategy.type === 'smart-retry') {
    if (!draft.value.failureStrategy.fallbackAllocation?.length) {
      messageApi.error('Select at least one Smart Retry channel');
      return;
    }
    normalizeSmartRetryPercentages();
  } else if (draft.value.failureStrategy.type !== 'error-codes') {
    draft.value.failureStrategy.fallbackAllocation = [];
  }
  emit('update:allocation', draft.value);
  emit('update:open', false);
}
</script>

<template>
  <Modal
    :open="open"
    :title="`Failure strategy · ${allocation.channelAlias}`"
    width="760px"
    :z-index="3600"
    :body-style="{
      maxHeight: 'calc(100vh - 220px)',
      overflowY: 'auto',
      paddingRight: '20px',
    }"
    @cancel="emit('update:open', false)"
    @ok="handleOk"
  >
    <component :is="messageContextHolder" />
    <div class="fail-modal-content">
      <div class="fail-modal-section">
        <div class="sec-title">Failure mode</div>
        <div
          class="fail-strategy-card"
          :class="{ selected: draft.failureStrategy.type === 'none' }"
          @click="
            draft.failureStrategy = {
              fallbackAllocation: [],
              retryableInternalCodes: [],
              type: 'none',
            }
          "
        >
          <div class="row">
            <input
              type="radio"
              :checked="draft.failureStrategy.type === 'none'"
            />
            <div class="strategy-main">
              <div class="lbl">No retry</div>
              <div class="desc">Stop after this channel fails.</div>
            </div>
          </div>
        </div>
        <div
          class="fail-strategy-card"
          :class="{ selected: draft.failureStrategy.type === 'error-codes' }"
          @click="draft.failureStrategy.type = 'error-codes'"
        >
          <div class="row">
            <input
              type="radio"
              :checked="draft.failureStrategy.type === 'error-codes'"
            />
            <div class="strategy-main">
              <div class="lbl">Retry by specific error codes</div>
              <div class="desc">
                Only retry on selected internal error codes. Other failures stop
                directly.
              </div>
            </div>
          </div>
        </div>
        <div
          class="fail-strategy-card"
          :class="{ selected: draft.failureStrategy.type === 'smart-retry' }"
          @click="draft.failureStrategy.type = 'smart-retry'"
        >
          <div class="row">
            <input
              type="radio"
              :checked="draft.failureStrategy.type === 'smart-retry'"
            />
            <div class="strategy-main">
              <div class="lbl">
                CLINK Smart Retry
                <span class="badge">Recommended</span>
              </div>
              <div class="desc">
                Let CLINK decide whether to retry and use other available
                channels automatically.
              </div>
            </div>
          </div>
        </div>
      </div>

      <Alert
        v-if="!retryAllowed"
        message="Failure retry is only available for CARD routing rules."
        show-icon
        type="info"
      />

      <template
        v-if="retryAllowed && draft.failureStrategy.type === 'error-codes'"
      >
        <div class="fail-modal-section">
          <div class="sec-title">
            Select retryable internal codes ({{
              draft.failureStrategy.retryableInternalCodes?.length || 0
            }}
            selected)
          </div>
          <Select
            v-model:value="draft.failureStrategy.retryableInternalCodes"
            :get-popup-container="getPopupContainer"
            :options="retryCodeOptions"
            class="hidden-select"
            mode="multiple"
            option-filter-prop="label"
            placeholder="Select retryable internal codes"
            show-search
          />
          <div class="err-codes-grid">
            <div
              v-for="item in retryCodeOptions"
              :key="String(item.value)"
              class="ec"
              :class="{
                checked: draft.failureStrategy.retryableInternalCodes?.includes(
                  String(item.value),
                ),
              }"
              @click="
                draft.failureStrategy.retryableInternalCodes =
                  draft.failureStrategy.retryableInternalCodes?.includes(
                    String(item.value),
                  )
                    ? draft.failureStrategy.retryableInternalCodes.filter(
                        (code) => code !== String(item.value),
                      )
                    : [
                        ...(draft.failureStrategy.retryableInternalCodes || []),
                        String(item.value),
                      ]
              "
            >
              <input
                type="checkbox"
                :checked="
                  draft.failureStrategy.retryableInternalCodes?.includes(
                    String(item.value),
                  )
                "
              />
              <span class="c">{{ item.value }}</span>
              <span>{{ item.label }}</span>
            </div>
          </div>
        </div>

        <div class="fail-modal-section">
          <div class="sec-title">Retry channel allocation</div>
          <div class="retry-desc-line">
            Select one or more channels and allocate retry percentages. Total
            must equal 100%.
          </div>
          <div
            v-for="item in retryCandidates"
            :key="item.channelAlias"
            class="alloc-modal-row"
            :class="{
              disabled: item.current,
              selected: item.selected,
            }"
            @click="toggleFallbackChannel(item.channelAlias)"
          >
            <input
              type="checkbox"
              :checked="item.selected"
              :disabled="item.current"
              @click.stop="toggleFallbackChannel(item.channelAlias)"
            />
            <div
              class="ch-logo"
              :class="{
                'has-image': channelLogoSrc(
                  item.channelAlias,
                  item.channelCode,
                ),
              }"
            >
              <img
                v-if="channelLogoSrc(item.channelAlias, item.channelCode)"
                :alt="channelLogoAlt(item.channelAlias, item.channelCode)"
                :src="channelLogoSrc(item.channelAlias, item.channelCode)"
              />
              <span v-else>
                {{ channelShortName(item.channelAlias, item.channelCode) }}
              </span>
            </div>
            <div class="meta">
              <div class="nm">{{ item.channelAlias }}</div>
              <div class="alias">
                {{
                  item.current
                    ? 'Current branch, cannot retry to itself'
                    : item.channelCode
                }}
              </div>
            </div>
            <div
              v-if="item.selected && !item.current"
              class="pct-wrap"
              @click.stop
              @mousedown.stop
            >
              <InputNumber
                v-model:value="fallbackEntry(item.channelAlias)!.percentage"
                :max="100"
                :min="1"
                class="pct-input"
              />
              <span>%</span>
            </div>
          </div>

          <div
            class="alloc-modal-total"
            :class="fallbackTotal === 100 ? 'ok' : 'err'"
          >
            Total: {{ fallbackTotal }}%
            {{ fallbackTotal === 100 ? '✓' : '⚠' }}
          </div>
        </div>
      </template>

      <template
        v-else-if="retryAllowed && draft.failureStrategy.type === 'smart-retry'"
      >
        <div class="fail-modal-section">
          <div class="sec-title">Channels used for retry</div>
          <div v-if="smartRetryCandidates.length === 0" class="warn-box">
            Smart Retry has no other channel to use for retry. Add other
            channels first or switch to retry-by-code.
          </div>
          <div v-else class="fallback-grid">
            <div
              v-for="item in smartRetryCandidates"
              :key="item.channelAlias"
              class="fbc"
              :class="{ selected: item.selected }"
              role="button"
              tabindex="0"
              @click="toggleFallbackChannel(item.channelAlias)"
              @keydown.enter="toggleFallbackChannel(item.channelAlias)"
              @keydown.space.prevent="toggleFallbackChannel(item.channelAlias)"
            >
              <input
                class="fbc-check"
                type="checkbox"
                :checked="item.selected"
                @click.stop="toggleFallbackChannel(item.channelAlias)"
              />
              <div v-if="item.selected" class="ok-mark">✓</div>
              <div
                class="ch-logo"
                :class="{
                  'has-image': channelLogoSrc(
                    item.channelAlias,
                    item.channelCode,
                  ),
                }"
              >
                <img
                  v-if="channelLogoSrc(item.channelAlias, item.channelCode)"
                  :alt="channelLogoAlt(item.channelAlias, item.channelCode)"
                  :src="channelLogoSrc(item.channelAlias, item.channelCode)"
                />
                <span v-else>
                  {{ channelShortName(item.channelAlias, item.channelCode) }}
                </span>
              </div>
              <span>{{ item.channelAlias }}</span>
              <span v-if="item.selected" class="current-tag">
                {{ fallbackEntry(item.channelAlias)?.percentage || 0 }}%
              </span>
            </div>
            <div class="fbc disabled">
              <div
                class="ch-logo"
                :class="{
                  'has-image': channelLogoSrc(
                    draft.channelAlias,
                    draft.channelCode,
                  ),
                }"
              >
                <img
                  v-if="channelLogoSrc(draft.channelAlias, draft.channelCode)"
                  :alt="channelLogoAlt(draft.channelAlias, draft.channelCode)"
                  :src="channelLogoSrc(draft.channelAlias, draft.channelCode)"
                />
                <span v-else>
                  {{ channelShortName(draft.channelAlias, draft.channelCode) }}
                </span>
              </div>
              <span>{{ draft.channelAlias }}</span>
              <span class="current-tag">Current branch</span>
            </div>
          </div>
          <div class="smart-hint">{{ smartRetryHint() }}</div>
        </div>

        <div class="fail-modal-section">
          <div class="smart-guide">
            <div>
              ✓ CLINK decides whether retry should happen based on failure type
            </div>
            <div>
              ✓ Retry channel is selected from the checked channels above
            </div>
            <div>✓ No need to manually maintain error codes or retry order</div>
          </div>
        </div>
      </template>
    </div>
  </Modal>
</template>

<style scoped>
.fail-modal-content {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-height: 0;
}

.fail-modal-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.sec-title {
  color: #9ca3af;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.fail-strategy-card {
  padding: 14px 16px;
  border: 1.5px solid #e5e7eb;
  border-radius: 10px;
  cursor: pointer;
  transition: all 0.15s;
}

.fail-strategy-card:hover {
  border-color: #d1d5db;
}

.fail-strategy-card.selected {
  border-color: #ff5e3a;
  background: #fff7f3;
}

.row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.row input {
  margin-top: 3px;
  accent-color: #ff5e3a;
}

.strategy-main {
  flex: 1;
}

.lbl {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #1e293b;
  font-size: 13.5px;
  font-weight: 600;
}

.badge {
  padding: 1px 8px;
  border-radius: 999px;
  background: #eff6ff;
  color: #1e40af;
  font-size: 10px;
  font-weight: 600;
}

.desc,
.retry-desc-line,
.smart-hint {
  color: #6b7280;
  font-size: 12px;
  line-height: 1.5;
}

.hidden-select {
  display: none;
}

.err-codes-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  max-height: 220px;
  overflow-y: auto;
  padding-right: 4px;
}

.ec {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 12px;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  cursor: pointer;
  font-size: 12px;
}

.ec:hover {
  border-color: #ff5e3a;
}

.ec.checked {
  border-color: #ff5e3a;
  background: #fff7f3;
}

.ec input {
  accent-color: #ff5e3a;
}

.ec .c,
.alias {
  color: #9ca3af;
  font-family: 'SF Mono', ui-monospace, monospace;
}

.alloc-modal-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.15s;
}

.alloc-modal-row:hover {
  border-color: #ff5e3a;
  background: #fff7f3;
}

.alloc-modal-row.selected {
  border-color: #ff5e3a;
  background: #fff7f3;
}

.alloc-modal-row.disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.alloc-modal-row input[type='checkbox'] {
  accent-color: #ff5e3a;
}

.meta {
  flex: 1;
}

.nm {
  color: #1e293b;
  font-size: 13px;
  font-weight: 600;
}

.pct-wrap {
  display: flex;
  align-items: center;
  gap: 4px;
}

.pct-input {
  width: 84px;
}

.alloc-modal-total {
  margin-top: 6px;
  padding: 8px 14px;
  border-radius: 6px;
  text-align: right;
  font-size: 12px;
}

.alloc-modal-total.ok {
  background: #f0fdf4;
  color: #065f46;
}

.alloc-modal-total.err {
  background: #fef2f2;
  color: #991b1b;
}

.fallback-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-top: 2px;
}

.fbc {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  font-size: 12px;
}

.fbc.selected {
  border-color: #bbf7d0;
  background: #f0fdf4;
}

.fbc.disabled {
  opacity: 0.45;
  background: #fafbfc;
}

.ok-mark {
  color: #10b981;
  font-size: 13px;
}

.current-tag {
  margin-left: auto;
  color: #9ca3af;
  font-size: 10px;
  white-space: nowrap;
}

.smart-guide {
  padding: 12px 16px;
  border: 1px solid #bfdbfe;
  border-radius: 8px;
  background: #eff6ff;
  color: #1e40af;
  font-size: 12px;
  line-height: 1.7;
}

.warn-box {
  padding: 10px 14px;
  border: 1px solid #fecaca;
  border-radius: 6px;
  background: #fef2f2;
  color: #ef4444;
  font-size: 12px;
}

.ch-logo {
  display: inline-flex;
  width: 30px;
  height: 24px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 5px;
  color: #fff;
  font-size: 10px;
  font-weight: 700;
}

.ch-logo:not(.has-image) {
  background: #64748b;
}

.ch-logo.has-image {
  overflow: hidden;
  background: transparent;
}

.ch-logo.has-image img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
</style>
