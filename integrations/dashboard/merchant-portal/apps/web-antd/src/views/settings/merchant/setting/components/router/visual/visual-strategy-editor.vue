<script setup lang="ts">
import type { RoutePropertiesEntity } from '../api/model';
import type { VisualAllocation } from '../api/strategy-type';
import type { VisualStrategyModel } from './transform';

import type { MerchantChannelCoinfig } from '#/api/settings/chanel-config';

import { computed, ref, watch } from 'vue';

import { ArrowLeftOutlined } from '@ant-design/icons-vue';
import { InputNumber, message, Spin, Switch } from 'ant-design-vue';

import { usePathMerchantId } from '../../fee-setup/common';
import FlowCanvas from './canvas/flow-canvas.vue';
import AllocationModal from './modals/allocation-modal.vue';
import ConditionModal from './modals/condition-modal.vue';
import FailureStrategyModal from './modals/failure-strategy-modal.vue';
import {
  createDefaultVisualAllocation,
  createEmptyFailureStrategy,
  normalizeFailureStrategy,
} from './model';
import {
  buildVisualStrategyName,
  extractVisualStrategyNameSuffix,
  validateVisualFlow,
} from './transform';

const props = withDefaults(
  defineProps<{
    channelListApi: (params?: {
      merchantId?: string;
    }) => Promise<MerchantChannelCoinfig[]>;
    clinkChannelAvailable?: boolean;
    clinkUnavailableReason?: string;
    modelValue: VisualStrategyModel;
    open: boolean;
    paymentMethodOptions: { label: string; value: string }[];
    primaryMerchantChannelsOnly?: boolean;
    routePropertiesListApi: () => Promise<RoutePropertiesEntity[]>;
  }>(),
  {
    // 未传商户能力开关时按平台配置场景处理，避免编辑器误过滤 Clink 平台渠道。
    clinkChannelAvailable: true,
    clinkUnavailableReason: '',
    primaryMerchantChannelsOnly: false,
  },
);

const emit = defineEmits<{
  cancel: [];
  submit: [model: VisualStrategyModel];
}>();

const merchantId = usePathMerchantId();
const localModel = ref<VisualStrategyModel>({ ...props.modelValue });
const channels = ref<MerchantChannelCoinfig[]>([]);
const allocationOpen = ref(false);
const conditionOpen = ref(false);
const failureOpen = ref(false);
const failureIndex = ref(-1);
const [messageApi, messageContextHolder] = message.useMessage();
const referenceDataLoading = ref(false);
const referenceDataReady = ref(false);
let referenceDataRequestId = 0;

const CLINK_PLATFORM_ATTRIBUTION = 0;

const title = computed(() =>
  localModel.value.routingStrategyId ? 'Edit routing rule' : 'New routing rule',
);
const paymentMethodLabel = computed(
  () =>
    props.paymentMethodOptions.find(
      (item) => item.value === localModel.value.paymentMethodType,
    )?.label || localModel.value.paymentMethodType,
);
const routePropertyChannelSet = computed(() => {
  const paymentMethodType = localModel.value.paymentMethodType;
  return new Set(
    routeProperties.value
      .filter((item) => item.paymentMethod === paymentMethodType)
      .filter(
        (item) =>
          !props.primaryMerchantChannelsOnly ||
          item.routingPropertiesAttribution !== CLINK_PLATFORM_ATTRIBUTION,
      )
      .map((item) => `${item.channelConfigId}`),
  );
});
const allowedChannels = computed(() => {
  if (routePropertyChannelSet.value.size === 0) {
    return [];
  }
  return channels.value.filter((channel) =>
    routePropertyChannelSet.value.has(channel.channelConfigId),
  );
});
const failureRoutePropertyChannelSet = computed(() => {
  const paymentMethodType = localModel.value.paymentMethodType;
  return new Set(
    routeProperties.value
      .filter((item) => item.paymentMethod === paymentMethodType)
      .map((item) => `${item.channelConfigId}`),
  );
});
const failureChannels = computed(() =>
  channels.value.filter((channel) =>
    failureRoutePropertyChannelSet.value.has(channel.channelConfigId),
  ),
);
const routeProperties = ref<RoutePropertiesEntity[]>([]);
const isDefaultRule = computed(
  () => localModel.value.defaultRouteFallback === true,
);
const ruleActive = computed({
  get: () => localModel.value.isActive !== 0,
  set: (checked: boolean) => {
    // 启停只随 Save and exit 提交，避免编辑中切换直接影响线上匹配。
    localModel.value.isActive = checked ? 1 : 0;
  },
});
const ruleNameSuffix = computed({
  get: () =>
    extractVisualStrategyNameSuffix(
      localModel.value.routingStrategyName,
      localModel.value.paymentMethodType,
    ),
  set: (value: string) => {
    localModel.value.routingStrategyName = buildVisualStrategyName(
      localModel.value.paymentMethodType,
      value,
    );
  },
});
const selectedFailureAllocation = computed<undefined | VisualAllocation>({
  get: () => localModel.value.flow.allocation[failureIndex.value],
  set: (value) => {
    if (failureIndex.value >= 0 && value) {
      localModel.value.flow.allocation[failureIndex.value] = value;
    }
  },
});
const allowedChannelAliasSet = computed(
  () => new Set(allowedChannels.value.map((item) => item.channelAlias)),
);
const failureChannelAliasSet = computed(
  () => new Set(failureChannels.value.map((item) => item.channelAlias)),
);

function isUnavailableClinkChannel(channel: MerchantChannelCoinfig) {
  // 编辑器同列表保持一致：无混合权限时不能继续选择 Clink 平台渠道。
  return (
    props.clinkChannelAvailable === false &&
    channel.attributionType === CLINK_PLATFORM_ATTRIBUTION
  );
}

function cloneModel(value: VisualStrategyModel): VisualStrategyModel {
  return {
    ...value,
    flow: {
      conditions: [...value.flow.conditions],
      allocation: value.flow.allocation.map((item) => ({
        ...item,
        failureStrategy: normalizeFailureStrategy(item.failureStrategy),
      })),
    },
  };
}

function sanitizeAllocationByCurrentPaymentMethod() {
  if (!referenceDataReady.value) {
    return;
  }
  localModel.value.flow.allocation = localModel.value.flow.allocation
    .filter((item) => allowedChannelAliasSet.value.has(item.channelAlias))
    .map((item) => ({
      ...item,
      failureStrategy: {
        ...normalizeFailureStrategy(item.failureStrategy),
        // 商户设置下主路由只能走自有渠道；失败重试和平台设置仍可保留平台渠道。
        fallbackAllocation: (
          normalizeFailureStrategy(item.failureStrategy).fallbackAllocation ||
          []
        ).filter((entry) =>
          failureChannelAliasSet.value.has(entry.channelAlias),
        ),
      },
    }));
}

watch(
  () => [props.open, props.modelValue] as const,
  ([open, value]) => {
    if (!open) {
      return;
    }
    localModel.value = cloneModel(value);
  },
  { immediate: true },
);

watch(
  () => [props.open, localModel.value.defaultRouteFallback] as const,
  ([open, checked]) => {
    if (open && checked) {
      localModel.value.priority = 255;
      localModel.value.flow.conditions = [];
    }
  },
  { immediate: true },
);

watch(
  () => localModel.value.paymentMethodType,
  (paymentMethodType, previousPaymentMethodType) => {
    if (
      !previousPaymentMethodType ||
      paymentMethodType === previousPaymentMethodType
    ) {
      return;
    }
    localModel.value.routingStrategyName = buildVisualStrategyName(
      paymentMethodType,
      extractVisualStrategyNameSuffix(
        localModel.value.routingStrategyName,
        previousPaymentMethodType || paymentMethodType,
      ),
    );
    sanitizeAllocationByCurrentPaymentMethod();
    if (paymentMethodType !== 'CARD') {
      clearFailureRetry();
    }
  },
);

watch(
  () => props.open,
  async (open) => {
    const requestId = ++referenceDataRequestId;
    if (!open) {
      allocationOpen.value = false;
      conditionOpen.value = false;
      failureOpen.value = false;
      failureIndex.value = -1;
      referenceDataLoading.value = false;
      referenceDataReady.value = false;
      return;
    }
    localModel.value = cloneModel(props.modelValue);
    referenceDataLoading.value = true;
    referenceDataReady.value = false;
    try {
      const [resp, routePropertiesList] = await Promise.all([
        props.channelListApi({ merchantId }),
        props.routePropertiesListApi(),
      ]);
      if (requestId !== referenceDataRequestId || !props.open) {
        return;
      }
      channels.value = resp.filter(
        (item) => item.status === 'Active' && !isUnavailableClinkChannel(item),
      );
      routeProperties.value = routePropertiesList;
      referenceDataReady.value = true;
      sanitizeAllocationByCurrentPaymentMethod();
      if (
        localModel.value.defaultRouteFallback &&
        localModel.value.flow.allocation.length === 0
      ) {
        const defaultAllocation = createDefaultVisualAllocation(
          localModel.value.paymentMethodType,
          routeProperties.value.filter(
            (item) =>
              !props.primaryMerchantChannelsOnly ||
              item.routingPropertiesAttribution !==
                CLINK_PLATFORM_ATTRIBUTION,
          ),
          allowedChannels.value,
        );
        if (defaultAllocation.length > 0) {
          localModel.value.flow.allocation = defaultAllocation;
        }
      }
    } catch {
      if (requestId !== referenceDataRequestId || !props.open) {
        return;
      }
      channels.value = [];
      routeProperties.value = [];
      referenceDataReady.value = false;
      messageApi.error('Failed to load channels');
    } finally {
      if (requestId === referenceDataRequestId && props.open) {
        referenceDataLoading.value = false;
      }
    }
  },
  { immediate: true },
);

function openFailure(index: number) {
  failureIndex.value = index;
  failureOpen.value = true;
}

function clearFailureRetry() {
  localModel.value.flow.allocation = localModel.value.flow.allocation.map(
    (item) => ({
      ...item,
      failureStrategy: createEmptyFailureStrategy(),
    }),
  );
}

function handleSave() {
  if (!referenceDataReady.value) {
    // 候选渠道/路由属性未加载完成时不能做过滤，否则首次快速保存会把现有画布分配清空。
    messageApi.warning('Channel data is still loading. Please try again.');
    return;
  }
  localModel.value.routingStrategyName = buildVisualStrategyName(
    localModel.value.paymentMethodType,
    ruleNameSuffix.value,
  );
  sanitizeAllocationByCurrentPaymentMethod();
  if (localModel.value.paymentMethodType !== 'CARD') {
    clearFailureRetry();
  }
  if (isDefaultRule.value) {
    localModel.value.priority = 255;
    localModel.value.flow.conditions = [];
  } else if (localModel.value.priority >= 255) {
    messageApi.error('Normal rule priority cannot exceed 254');
    return;
  }
  const errors = validateVisualFlow(localModel.value);
  if (errors.length > 0) {
    messageApi.error(errors[0] || 'Visual rule is invalid');
    return;
  }
  emit('submit', localModel.value);
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="editor-page">
      <component :is="messageContextHolder" />
      <div class="editor-topbar">
        <div class="editor-main">
          <button class="back-arrow" type="button" @click="emit('cancel')">
            <ArrowLeftOutlined />
          </button>
          <div class="editor-title-block">
            <div class="editor-title-row">
              <span class="editor-title">{{ title }}</span>
              <span v-if="isDefaultRule" class="default-badge">
                Default fallback
              </span>
            </div>
            <div class="editor-meta">
              {{ paymentMethodLabel }} · {{ localModel.paymentMethodType }}
            </div>
          </div>
        </div>

        <div class="editor-fields">
          <label class="field-control rule-name-field">
            <span class="field-label">Rule name</span>
            <div class="rule-name-control">
              <span class="rule-name-prefix">
                {{ localModel.paymentMethodType }}
              </span>
              <input v-model="ruleNameSuffix" />
            </div>
          </label>
          <label class="field-control priority-field">
            <span class="field-label">Priority</span>
            <InputNumber
              v-model:value="localModel.priority"
              :disabled="isDefaultRule"
              :max="isDefaultRule ? 255 : 254"
              :min="1"
              class="priority-input"
              variant="borderless"
            />
          </label>
          <label class="field-control active-field">
            <span class="field-label">启用</span>
            <Switch v-model:checked="ruleActive" />
          </label>
        </div>

        <div class="editor-actions">
          <button class="btn btn-default" type="button" @click="emit('cancel')">
            Cancel
          </button>
          <button
            class="btn btn-primary"
            :disabled="referenceDataLoading"
            type="button"
            @click="handleSave"
          >
            Save and exit
          </button>
        </div>
      </div>

      <div class="canvas-shell">
        <FlowCanvas
          :default-route-fallback="isDefaultRule"
          :flow="localModel.flow"
          :payment-method-type="localModel.paymentMethodType"
          @edit-allocation="allocationOpen = true"
          @edit-conditions="!isDefaultRule && (conditionOpen = true)"
          @edit-failure="openFailure"
        />
        <div v-if="referenceDataLoading" class="canvas-loading-mask">
          <Spin size="large" tip="Loading channel data..." />
        </div>
      </div>

      <ConditionModal
        v-if="!isDefaultRule"
        v-model:open="conditionOpen"
        v-model:conditions="localModel.flow.conditions"
      />
      <AllocationModal
        v-model:open="allocationOpen"
        v-model:allocation="localModel.flow.allocation"
        :channels="allowedChannels"
      />
      <FailureStrategyModal
        v-if="failureIndex >= 0 && selectedFailureAllocation"
        v-model:open="failureOpen"
        v-model:allocation="selectedFailureAllocation"
        :allocation-options="localModel.flow.allocation"
        :channels="failureChannels"
        :payment-method-type="localModel.paymentMethodType"
      />
    </div>
  </Teleport>
</template>

<style scoped>
.editor-page {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  flex-direction: column;
  background: #fff;
  color: #1e293b;
}

.editor-topbar {
  z-index: 2;
  display: grid;
  grid-template-columns: minmax(260px, 1fr) auto auto;
  align-items: center;
  gap: 20px;
  min-height: 76px;
  padding: 12px 28px;
  border-bottom: 1px solid #ececec;
  background: #fff;
}

.editor-main {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: 14px;
}

.back-arrow {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 6px 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #6b7280;
  cursor: pointer;
  font-size: 18px;
}

.back-arrow:hover {
  background: #f3f4f6;
  color: #1e293b;
}

.editor-title-block {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 5px;
}

.editor-title-row {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: 8px;
}

.editor-title {
  overflow: hidden;
  color: #111827;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.editor-meta {
  color: #64748b;
  font-size: 12px;
}

.default-badge {
  flex-shrink: 0;
  padding: 3px 8px;
  border: 1px solid #bbf7d0;
  border-radius: 999px;
  background: #f0fdf4;
  color: #047857;
  font-size: 11px;
  font-weight: 700;
}

.field-label {
  color: #64748b;
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
}

.editor-fields {
  display: flex;
  align-items: center;
  gap: 12px;
}

.field-control {
  display: flex;
  flex-direction: column;
  gap: 4px;
  align-items: flex-start;
}

.rule-name-control {
  display: flex;
  align-items: center;
  width: 300px;
  height: 34px;
  overflow: hidden;
  border: 1px solid #d1d5db;
  border-radius: 7px;
  background: #fff;
}

.rule-name-prefix {
  display: inline-flex;
  align-items: center;
  align-self: stretch;
  flex-shrink: 0;
  padding: 0 10px;
  border-right: 1px solid #e5e7eb;
  background: #f8fafc;
  color: #475569;
  font-size: 12px;
  font-weight: 700;
}

.rule-name-field input {
  min-width: 0;
  flex: 1;
  height: 100%;
  padding: 0 10px;
  border: 0;
  outline: none;
  background: #fff;
  color: #111827;
  font-size: 13px;
  font-weight: 600;
}

.rule-name-field input::placeholder {
  color: #94a3b8;
  font-weight: 500;
}

.rule-name-control:focus-within {
  border-color: #818cf8;
  box-shadow: 0 0 0 2px rgb(129 140 248 / 16%);
}

.priority-input {
  width: 78px;
  height: 34px;
  border: 1px solid #fed7aa;
  border-radius: 7px;
  background: #fff7ed;
  color: #c2410c;
  font-size: 12px;
  font-weight: 700;
}

.active-field {
  justify-content: center;
  min-width: 52px;
}

.priority-input :deep(.ant-input-number-input) {
  height: 32px;
  font-size: 12px;
  font-weight: 700;
}

.editor-actions {
  display: flex;
  flex-shrink: 0;
  gap: 10px;
  align-items: center;
}

.btn {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  justify-content: center;
  height: 34px;
  padding: 8px 18px;
  border: 1px solid transparent;
  border-radius: 8px;
  cursor: pointer;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  transition: all 0.15s;
}

.btn-primary {
  background: #ff5e3a;
  color: #fff;
}

.btn-primary:hover {
  background: #f04d2a;
}

.btn-primary:disabled:hover {
  background: #ff5e3a;
}

.btn-default {
  border-color: #d1d5db;
  background: #fff;
  color: #1e293b;
}

.btn-default:hover {
  background: #f9fafb;
}

.btn:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.canvas-shell {
  position: relative;
  display: flex;
  flex: 1;
  min-height: 0;
}

.canvas-loading-mask {
  position: absolute;
  inset: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgb(248 250 252 / 72%);
  backdrop-filter: blur(1px);
}

.canvas-loading-mask :deep(.ant-spin-text) {
  color: #475569;
  font-size: 13px;
  font-weight: 600;
}

@media (max-width: 1180px) {
  .editor-topbar {
    grid-template-columns: 1fr;
    align-items: flex-start;
    gap: 12px;
  }

  .editor-fields,
  .editor-actions {
    width: 100%;
  }

  .editor-actions {
    justify-content: flex-end;
  }
}
</style>
