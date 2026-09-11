<script setup lang="ts">
import type { RoutePropertiesEntity } from '../api/model';
import type { RouteStrategyInfoData } from '../api/strategy-type';
import type { Option } from '../hook';
import type { VisualStrategyModel } from './transform';

import type { MerchantChannelCoinfig } from '#/api/settings/chanel-config';

import { computed, onMounted, ref } from 'vue';

import { DictEnum } from '@vben/constants';

import {
  CreditCardOutlined,
  DeleteOutlined,
  EditOutlined,
  PlusOutlined,
  RightOutlined,
} from '@ant-design/icons-vue';
import { Modal } from 'ant-design-vue';

import { dictDataInfo } from '#/api/system/dict/dict-data';

import { usePathMerchantId } from '../../fee-setup/common';
import { resolvePaymentMethodLogo } from './canvas/payment-method-logo';
import { channelLogoFallbackText, resolveChannelLogo } from './channel-logo';
import { createDefaultVisualAllocation } from './model';
import {
  buildVisualStrategyName,
  fromStrategy,
  isVisualStrategy,
  parseStrategyExt,
  toStrategyPayload,
} from './transform';
import VisualStrategyEditor from './visual-strategy-editor.vue';

const props = withDefaults(
  defineProps<{
    addApi: (data: any) => Promise<any>;
    channelListApi: (params?: {
      merchantId?: string;
    }) => Promise<MerchantChannelCoinfig[]>;
    clinkChannelAvailable?: boolean;
    clinkUnavailableReason?: string;
    dataSource: RouteStrategyInfoData[];
    deleteApi: (id: string) => Promise<any>;
    primaryMerchantChannelsOnly?: boolean;
    routePropertiesListApi: () => Promise<RoutePropertiesEntity[]>;
    routingConfigEditable?: boolean;
    updateApi: (data: any) => Promise<any>;
  }>(),
  {
    // 平台配置页不会传商户能力开关，默认允许平台渠道，只有接口明确返回 false 时才禁用。
    clinkChannelAvailable: true,
    clinkUnavailableReason: '',
    primaryMerchantChannelsOnly: false,
    routingConfigEditable: true,
  },
);

const emit = defineEmits<{ reload: [] }>();

const editorOpen = ref(false);
const currentModel = ref<VisualStrategyModel>(fromStrategy());
const openMethods = ref<string[]>(['CARD']);
const paymentMethodOptions = ref<Option[]>([]);
const channels = ref<MerchantChannelCoinfig[]>([]);
const routeProperties = ref<RoutePropertiesEntity[]>([]);
const merchantId = usePathMerchantId();

const CLINK_PLATFORM_ATTRIBUTION = 0;

const editorKey = computed(
  () =>
    `${currentModel.value.routingStrategyId || 'new'}-${currentModel.value.paymentMethodType}-${currentModel.value.defaultRouteFallback ? 'default' : 'rule'}`,
);

function normalizePaymentMethodKey(value?: string) {
  return (value || '').trim().toUpperCase();
}

function isUnavailableClinkChannel(channel: MerchantChannelCoinfig) {
  // Clink 平台渠道对未进混合模式白名单的半托商户不可用，商户自配渠道仍可用。
  return (
    props.clinkChannelAvailable === false &&
    channel.attributionType === CLINK_PLATFORM_ATTRIBUTION
  );
}

const availableChannels = computed(() =>
  channels.value.filter((item) => !isUnavailableClinkChannel(item)),
);
const primaryChannels = computed(() =>
  props.primaryMerchantChannelsOnly
    ? availableChannels.value.filter(
        (item) => item.attributionType !== CLINK_PLATFORM_ATTRIBUTION,
      )
    : availableChannels.value,
);
const primaryRouteProperties = computed(() =>
  // 商户设置下主路由只能走商户自有渠道；平台设置复用组件时必须保留平台渠道。
  props.primaryMerchantChannelsOnly
    ? routeProperties.value.filter(
        (item) =>
          item.routingPropertiesAttribution !== CLINK_PLATFORM_ATTRIBUTION,
      )
    : routeProperties.value,
);

onMounted(async () => {
  const [paymentMethodTypes, channelList, routePropertiesList] =
    await Promise.all([
      dictDataInfo(DictEnum.payment_method_type),
      props.channelListApi({ merchantId }),
      props.routePropertiesListApi(),
    ]);
  const paymentMethodMap = new Map<string, Option>();
  paymentMethodTypes
    .filter((item) => normalizePaymentMethodKey(item.dictValue) !== 'ALL')
    .forEach((item) => {
      const key = normalizePaymentMethodKey(item.dictValue);
      if (!paymentMethodMap.has(key)) {
        paymentMethodMap.set(key, {
          label: item.dictLabel,
          value: key,
        });
      }
    });
  paymentMethodOptions.value = [...paymentMethodMap.values()];
  channels.value = channelList.filter((item) => item.status === 'Active');
  routeProperties.value = routePropertiesList;
});

const visualStrategies = computed(() =>
  props.dataSource.filter((item) => isVisualStrategy(item)),
);
const supportedPaymentMethodSet = computed(() => {
  const supported = new Set<string>();
  const activeChannelIds = new Set(
    primaryChannels.value.map((item) => item.channelConfigId).filter(Boolean),
  );

  primaryRouteProperties.value
    .filter((item) => item.isActive === 1)
    .filter((item) => activeChannelIds.has(item.channelConfigId))
    .forEach((item) => {
      const key = normalizePaymentMethodKey(item.paymentMethod);
      if (key && key !== 'ALL') {
        supported.add(key);
      }
    });

  return supported;
});

const paymentMethodGroups = computed(() => {
  const values = new Set(
    paymentMethodOptions.value
      .map((item) => item.value)
      .filter((item) => supportedPaymentMethodSet.value.has(item)),
  );
  visualStrategies.value.forEach((item) => {
    const paymentMethodType = normalizePaymentMethodKey(
      fromStrategy(item).paymentMethodType,
    );
    if (supportedPaymentMethodSet.value.has(paymentMethodType)) {
      values.add(paymentMethodType);
    }
  });

  return [...values].map((paymentMethodType) => {
    const strategies = visualStrategies.value
      .filter(
        (item) =>
          supportedPaymentMethodSet.value.has(
            normalizePaymentMethodKey(fromStrategy(item).paymentMethodType),
          ) &&
          normalizePaymentMethodKey(fromStrategy(item).paymentMethodType) ===
            paymentMethodType,
      )
      .sort((a, b) => Number(a.priority) - Number(b.priority));
    return {
      defaultStrategy: strategies.find((item) => item.defaultRouteFallback),
      activeCount: strategies.filter(
        (item) => !item.defaultRouteFallback && !isInactiveRule(item),
      ).length,
      label:
        paymentMethodOptions.value.find(
          (item) => item.value === paymentMethodType,
        )?.label || paymentMethodType,
      paymentMethodType,
      strategies: strategies.filter((item) => !item.defaultRouteFallback),
    };
  });
});

const visiblePaymentMethodOptions = computed(() =>
  paymentMethodOptions.value.filter((item) =>
    supportedPaymentMethodSet.value.has(item.value),
  ),
);

function toggleMethod(paymentMethodType: string) {
  if (openMethods.value.includes(paymentMethodType)) {
    openMethods.value = openMethods.value.filter(
      (item) => item !== paymentMethodType,
    );
    return;
  }
  openMethods.value = [...openMethods.value, paymentMethodType];
}

function isOpen(paymentMethodType: string) {
  return openMethods.value.includes(paymentMethodType);
}

function isInactiveRule(strategy: RouteStrategyInfoData) {
  return strategy.isActive === 0;
}

function nextPriority(paymentMethodType: string) {
  let currentMax = 0;
  for (const item of visualStrategies.value) {
    const model = fromStrategy(item);
    if (
      model.paymentMethodType === paymentMethodType &&
      !model.defaultRouteFallback
    ) {
      currentMax = Math.max(currentMax, Number(item.priority) || 0);
    }
  }
  return Math.min(currentMax + 1, 254);
}

function handleAdd(paymentMethodType: string) {
  if (!props.routingConfigEditable) {
    return;
  }
  const normalizedPaymentMethodType =
    normalizePaymentMethodKey(paymentMethodType);
  currentModel.value = fromStrategy(
    undefined,
    normalizedPaymentMethodType,
    nextPriority(normalizedPaymentMethodType),
  );
  editorOpen.value = true;
}

function handleDefault(
  paymentMethodType: string,
  strategy?: RouteStrategyInfoData,
) {
  if (!props.routingConfigEditable) {
    return;
  }
  if (strategy) {
    handleEdit(strategy);
    return;
  }
  const allocation = createDefaultVisualAllocation(
    paymentMethodType,
    primaryRouteProperties.value,
    primaryChannels.value,
  );
  currentModel.value = {
    ...fromStrategy(undefined, paymentMethodType),
    defaultRouteFallback: true,
    flow: {
      allocation,
      conditions: [],
    },
    priority: 255,
    routingStrategyName: buildVisualStrategyName(
      paymentMethodType,
      'default routing policy',
    ),
  };
  editorOpen.value = true;
}

function handleEdit(strategy: RouteStrategyInfoData) {
  if (!props.routingConfigEditable) {
    return;
  }
  currentModel.value = fromStrategy(strategy);
  editorOpen.value = true;
}

async function handleDelete(strategy: RouteStrategyInfoData) {
  if (!props.routingConfigEditable) {
    return;
  }
  await props.deleteApi(strategy.routingStrategyId);
  emit('reload');
}

async function handleSubmit(model: VisualStrategyModel) {
  if (!props.routingConfigEditable) {
    return;
  }
  const payload = toStrategyPayload(model);
  await (model.routingStrategyId
    ? props.updateApi(payload)
    : props.addApi(payload));
  editorOpen.value = false;
  emit('reload');
}

function formatAllocation(strategy: RouteStrategyInfoData) {
  const flow = parseStrategyExt(strategy.ext).flow;
  const allocation = flow?.allocation || [];
  if (allocation.length === 0) {
    return 'No allocation';
  }
  return allocation
    .slice(0, 3)
    .map((item) => `${item.channelAlias} ${item.percentage}%`)
    .join(' / ');
}

const conditionFieldLabels: Record<string, string> = {
  acquirerCountry: 'Acquirer country',
  amountUsd: 'Amount range (USD)',
  cardBinPrefix: 'Card BIN prefix',
  cardType: 'Card type',
  cardUsage: 'Transaction type',
  currency: 'Currency',
  ipCountry: 'Country',
  issuerCountry: 'Issuer country',
};

function paymentMethodInitial(paymentMethodType: string) {
  return paymentMethodType.slice(0, 1).toUpperCase();
}

function isCardPaymentMethodLogo(paymentMethodType: string) {
  return resolvePaymentMethodLogo(paymentMethodType)?.type === 'card';
}

function paymentMethodLogoSrc(paymentMethodType: string) {
  const logo = resolvePaymentMethodLogo(paymentMethodType);
  return logo?.type === 'image' ? logo.src : undefined;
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

function formatConditionField(field: string) {
  return conditionFieldLabels[field] || field;
}

function formatOperator(operator: string) {
  return operator.replace('_', ' ').toLowerCase();
}

function formatConditionValue(field: string, values: string[]) {
  if (field !== 'amountUsd') {
    return values.join(', ');
  }
  const [min, max] = values;
  // Amount range is matched as [minUsd, maxUsd); blank bounds mean an open-ended USD range.
  return `[${min || 'any'}, ${max || 'any'})`;
}

function allocationList(strategy: RouteStrategyInfoData) {
  return parseStrategyExt(strategy.ext).flow?.allocation || [];
}

function conditionCount(strategy: RouteStrategyInfoData) {
  return parseStrategyExt(strategy.ext).flow?.conditions?.length || 0;
}

function conditionsTooltip(strategy: RouteStrategyInfoData) {
  const conditions = parseStrategyExt(strategy.ext).flow?.conditions || [];
  return conditions
    .map((item, index) => {
      const values = formatConditionValue(item.field, item.values);
      const prefix = index === 0 ? '' : 'AND ';
      return `${prefix}${formatConditionField(item.field)} ${formatOperator(item.operator)} ${values}`;
    })
    .join('\n');
}

function allocationTooltip(strategy: RouteStrategyInfoData) {
  return allocationList(strategy)
    .map((item) => {
      const failure = item.failureStrategy;
      if (failure?.type === 'smart-retry') {
        return `${item.channelAlias}: ${item.percentage}% · Smart Retry`;
      }
      if (failure?.type === 'error-codes') {
        const retry = (failure.fallbackAllocation || [])
          .map((entry) => `${entry.channelAlias} ${entry.percentage}%`)
          .join(' / ');
        const codeCount = failure.retryableInternalCodes?.length || 0;
        return `${item.channelAlias}: ${item.percentage}% · Retry codes(${codeCount})${
          retry ? ` -> ${retry}` : ''
        }`;
      }
      return `${item.channelAlias}: ${item.percentage}%`;
    })
    .join('\n');
}

function failureTooltip(strategy: RouteStrategyInfoData) {
  const lines = allocationList(strategy)
    .map((item) => {
      const failure = item.failureStrategy;
      if (!failure || failure.type === 'none') {
        return '';
      }
      if (failure.type === 'smart-retry') {
        return `${item.channelAlias}: Smart Retry`;
      }
      const retry = (failure.fallbackAllocation || [])
        .map((entry) => `${entry.channelAlias} ${entry.percentage}%`)
        .join(' / ');
      const codeCount = failure.retryableInternalCodes?.length || 0;
      return `${item.channelAlias}: Retry codes · ${codeCount}${
        retry ? ` -> ${retry}` : ''
      }`;
    })
    .filter(Boolean);

  return lines.join('\n');
}

function failureBranchCount(strategy: RouteStrategyInfoData) {
  return allocationList(strategy).filter(
    (item) =>
      item.failureStrategy?.type && item.failureStrategy.type !== 'none',
  ).length;
}

function isAllSmartRetry(strategy: RouteStrategyInfoData) {
  const alloc = allocationList(strategy).filter(
    (item) =>
      item.failureStrategy?.type && item.failureStrategy.type !== 'none',
  );
  return (
    alloc.length > 0 &&
    alloc.every((item) => item.failureStrategy?.type === 'smart-retry')
  );
}

function defaultFlowNode(strategy?: RouteStrategyInfoData) {
  const alloc = strategy ? allocationList(strategy) : [];
  if (alloc.length === 1) {
    const first = alloc[0]!;
    return {
      label: first.channelAlias,
      type: 'channel',
    };
  }
  return {
    label: defaultAllocationText(strategy),
    type: 'alloc',
  };
}

function defaultAllocationText(strategy?: RouteStrategyInfoData) {
  return strategy
    ? formatAllocation(strategy)
    : 'Click to configure allocation';
}
</script>

<template>
  <div class="routing-visual">
    <div class="module-head">
      <div>
        <div class="module-title">Routing rules</div>
        <div class="module-subtitle">
          Rules are organized by payment method.
        </div>
      </div>
    </div>

    <div v-if="routingConfigEditable" class="method-groups">
      <div
        v-for="group in paymentMethodGroups"
        :key="group.paymentMethodType"
        class="pm-group"
        :class="[{ open: isOpen(group.paymentMethodType) }]"
      >
        <button
          class="pm-group-head"
          type="button"
          @click="toggleMethod(group.paymentMethodType)"
        >
          <RightOutlined class="chev" />
          <div class="pm-icon">
            <CreditCardOutlined
              v-if="isCardPaymentMethodLogo(group.paymentMethodType)"
              class="pm-logo pm-logo-card"
            />
            <img
              v-else-if="paymentMethodLogoSrc(group.paymentMethodType)"
              :alt="group.label"
              class="pm-logo"
              :src="paymentMethodLogoSrc(group.paymentMethodType)"
            />
            <span v-else class="pm-logo-fallback">
              {{ paymentMethodInitial(group.paymentMethodType) }}
            </span>
          </div>
          <div class="pm-group-info">
            <div class="nm">{{ group.label }}</div>
          </div>
          <div class="pm-group-stat">
            <span class="pill active"> {{ group.activeCount }} enabled </span>
          </div>
        </button>

        <div v-if="isOpen(group.paymentMethodType)" class="pm-group-body">
          <div class="pm-group-toolbar">
            <button
              class="btn btn-primary"
              :disabled="!routingConfigEditable"
              type="button"
              @click="handleAdd(group.paymentMethodType)"
            >
              <PlusOutlined />
              Add rule
            </button>
          </div>

          <div v-if="group.strategies.length === 0" class="group-empty-state">
            暂无规则，点上方 + Add rule 创建
          </div>

          <div v-if="group.strategies.length > 0">
            <div
              v-for="strategy in group.strategies"
              :key="strategy.routingStrategyId"
              class="rule-card"
              :class="{ inactive: isInactiveRule(strategy) }"
            >
              <div class="rule-card-head">
                <span class="pill priority">
                  Priority {{ strategy.priority }}
                </span>
                <span class="rule-name">
                  {{ strategy.routingStrategyName }}
                </span>
                <span v-if="isInactiveRule(strategy)" class="pill inactive">
                  已停用
                </span>
                <span class="grow"></span>
                <div class="actions">
                  <button
                    class="btn-link"
                    :disabled="!routingConfigEditable"
                    type="button"
                    @click="handleEdit(strategy)"
                  >
                    <EditOutlined />
                    Edit
                  </button>
                  <button
                    class="btn-link danger"
                    :disabled="!routingConfigEditable"
                    type="button"
                    @click="
                      Modal.confirm({
                        title: 'Delete visual rule?',
                        onOk: () => handleDelete(strategy),
                      })
                    "
                  >
                    <DeleteOutlined />
                    Delete
                  </button>
                </div>
              </div>

              <div v-if="isInactiveRule(strategy)" class="inactive-desc">
                该规则不参与匹配
              </div>

              <div class="mini-flow">
                <span class="mini-node start">
                  <span class="mn-ico">▶</span>Start
                </span>
                <span v-if="conditionCount(strategy) > 0" class="mini-arrow">
                  ───
                </span>
                <span v-if="conditionCount(strategy) > 0" class="mini-if">
                  IF
                </span>
                <span v-if="conditionCount(strategy) > 0" class="mini-arrow">
                  ───
                </span>
                <span
                  v-if="conditionCount(strategy) > 0"
                  class="mini-node cond"
                  :data-tooltip="conditionsTooltip(strategy)"
                >
                  <span class="mn-ico">≡</span>
                  Conditions
                  <span class="cnt">·{{ conditionCount(strategy) }}</span>
                </span>
                <span class="mini-arrow">───</span>
                <span
                  class="mini-node alloc"
                  :data-tooltip="allocationTooltip(strategy)"
                >
                  <span class="mn-ico">⊕</span>
                  Allocation
                  <span class="alloc-pills">
                    <span
                      v-for="item in allocationList(strategy)"
                      :key="`${item.channelAlias}-${item.channelCode}`"
                      class="ap"
                    >
                      <span
                        class="ch-logo"
                        :class="{
                          'has-image': channelLogoSrc(
                            item.channelAlias,
                            item.channelCode,
                          ),
                        }"
                      >
                        <img
                          v-if="
                            channelLogoSrc(item.channelAlias, item.channelCode)
                          "
                          :alt="
                            channelLogoAlt(item.channelAlias, item.channelCode)
                          "
                          :src="
                            channelLogoSrc(item.channelAlias, item.channelCode)
                          "
                        />
                        <span v-else>
                          {{
                            channelShortName(
                              item.channelAlias,
                              item.channelCode,
                            ).slice(0, 1)
                          }}
                        </span>
                      </span>
                      {{ item.percentage }}%
                    </span>
                  </span>
                </span>
                <template v-if="failureBranchCount(strategy) > 0">
                  <span class="mini-fail-arrow">Failure</span>
                  <span
                    class="mini-node fail"
                    :class="{ smart: isAllSmartRetry(strategy) }"
                    :data-tooltip="failureTooltip(strategy)"
                  >
                    <span class="mn-ico">
                      {{ isAllSmartRetry(strategy) ? '↻' : '⚠' }}
                    </span>
                    {{
                      isAllSmartRetry(strategy)
                        ? 'Smart Retry'
                        : 'Failure handling'
                    }}
                    <span v-if="!isAllSmartRetry(strategy)" class="cnt">
                      ·{{ failureBranchCount(strategy) }} branches
                    </span>
                  </span>
                </template>
                <span class="mini-arrow">───</span>
                <span class="mini-node end">
                  <span class="mn-ico">✓</span>Completed
                </span>
              </div>
            </div>
          </div>

          <div
            v-if="group.defaultStrategy"
            class="default-card configured default-card-spaced"
            :class="{ inactive: isInactiveRule(group.defaultStrategy) }"
          >
            <div class="default-card-head">
              <div>
                <div class="default-title">
                  Default routing
                  <span class="pill default-tag">Default</span>
                  <span
                    v-if="isInactiveRule(group.defaultStrategy)"
                    class="pill inactive"
                  >
                    已停用
                  </span>
                </div>
                <div class="default-desc">
                  Used when no rule condition matches.
                </div>
                <div
                  v-if="isInactiveRule(group.defaultStrategy)"
                  class="inactive-desc"
                >
                  该规则不参与匹配
                </div>
              </div>
              <div class="default-actions">
                <span class="pill priority">Priority 255</span>
                <button
                  class="btn-link"
                  :disabled="!routingConfigEditable"
                  type="button"
                  @click="
                    handleDefault(
                      group.paymentMethodType,
                      group.defaultStrategy,
                    )
                  "
                >
                  change
                </button>
              </div>
            </div>
            <div class="mini-flow muted">
              <span class="mini-node start">
                <span class="mn-ico">▶</span>Start
              </span>
              <span class="mini-arrow">→</span>
              <span
                class="mini-node"
                :class="defaultFlowNode(group.defaultStrategy).type"
              >
                <span
                  class="mn-ico"
                  :class="
                    defaultFlowNode(group.defaultStrategy).type === 'channel'
                      ? {
                          'has-image': channelLogoSrc(
                            allocationList(group.defaultStrategy)[0]
                              ?.channelAlias,
                            allocationList(group.defaultStrategy)[0]
                              ?.channelCode,
                          ),
                        }
                      : undefined
                  "
                >
                  <img
                    v-if="
                      defaultFlowNode(group.defaultStrategy).type ===
                        'channel' &&
                      channelLogoSrc(
                        allocationList(group.defaultStrategy)[0]?.channelAlias,
                        allocationList(group.defaultStrategy)[0]?.channelCode,
                      )
                    "
                    :alt="
                      channelLogoAlt(
                        allocationList(group.defaultStrategy)[0]?.channelAlias,
                        allocationList(group.defaultStrategy)[0]?.channelCode,
                      )
                    "
                    :src="
                      channelLogoSrc(
                        allocationList(group.defaultStrategy)[0]?.channelAlias,
                        allocationList(group.defaultStrategy)[0]?.channelCode,
                      )
                    "
                  />
                  <span v-else>
                    {{
                      defaultFlowNode(group.defaultStrategy).type === 'channel'
                        ? channelShortName(
                            allocationList(group.defaultStrategy)[0]
                              ?.channelAlias,
                            allocationList(group.defaultStrategy)[0]
                              ?.channelCode,
                          )
                        : '%'
                    }}
                  </span>
                </span>
                {{ defaultFlowNode(group.defaultStrategy).label }}
              </span>
              <span class="mini-arrow">→</span>
              <span class="mini-node end">
                <span class="mn-ico">✓</span>Completed
              </span>
            </div>
          </div>
          <div v-else class="default-card">
            <div class="default-card-head">
              <div>
                <div class="default-title">
                  Default routing
                  <span class="pill default-tag">Default</span>
                </div>
                <div class="default-desc">
                  Used when no rule condition matches.
                </div>
              </div>
              <div class="default-actions">
                <span class="pill priority">Priority 255</span>
                <button
                  class="btn-link"
                  :disabled="!routingConfigEditable"
                  type="button"
                  @click.stop="handleDefault(group.paymentMethodType)"
                >
                  Configure
                </button>
              </div>
            </div>
            <div class="mini-flow muted">
              <span class="mini-node start">
                <span class="mn-ico">▶</span>Start
              </span>
              <span class="mini-arrow">→</span>
              <span class="mini-node alloc">
                <span class="mn-ico">%</span>
                {{ defaultAllocationText() }}
              </span>
              <span class="mini-arrow">→</span>
              <span class="mini-node end">
                <span class="mn-ico">✓</span>Completed
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <VisualStrategyEditor
      :key="editorKey"
      :channel-list-api="props.channelListApi"
      :payment-method-options="visiblePaymentMethodOptions"
      :route-properties-list-api="props.routePropertiesListApi"
      :model-value="currentModel"
      :open="editorOpen"
      :clink-channel-available="clinkChannelAvailable"
      :clink-unavailable-reason="clinkUnavailableReason"
      :primary-merchant-channels-only="primaryMerchantChannelsOnly"
      @cancel="editorOpen = false"
      @submit="handleSubmit"
    />
  </div>
</template>

<style scoped>
.routing-visual {
  color: #1e293b;
}

.module-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  margin-bottom: 14px;
}

.module-title {
  font-size: 15px;
  font-weight: 700;
}

.module-subtitle {
  margin-top: 4px;
  color: #9ca3af;
  font-size: 12.5px;
}

.pm-group {
  margin-bottom: 14px;
  overflow: hidden;
  border: 1px solid #ececec;
  border-radius: 10px;
  background: #fff;
}

.pm-group-head {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 14px;
  padding: 16px 22px;
  border: 0;
  background: #fff;
  color: inherit;
  cursor: pointer;
  font: inherit;
  text-align: left;
}

.pm-group-head:hover {
  background: #fafbfc;
}

.chev {
  width: 16px;
  color: #9ca3af;
  font-size: 10px;
  transition: transform 0.15s;
}

.pm-group.open .chev {
  transform: rotate(90deg);
}

.pm-icon {
  display: inline-flex;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  color: #475569;
  font-weight: 700;
}

.pm-logo {
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  object-fit: contain;
}

.pm-logo-card {
  font-size: 32px;
}

.pm-logo-fallback {
  display: inline-flex;
  width: 32px;
  height: 32px;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  background: #ff5e3a;
  color: #fff;
  font-size: 13px;
}

.pm-group-info {
  flex: 1;
}

.nm {
  color: #1e293b;
  font-size: 15px;
  font-weight: 700;
}

.pm-code {
  margin-top: 2px;
  color: #9ca3af;
  font-size: 11.5px;
}

.pm-group-stat {
  display: flex;
  gap: 8px;
  align-items: center;
  color: #6b7280;
  font-size: 12px;
}

.pm-group-body {
  padding: 0 22px 22px;
  border-top: 1px solid #f1f3f5;
}

.pm-group-toolbar {
  display: flex;
  justify-content: flex-end;
  padding: 14px 0 10px;
}

.group-empty-state {
  margin: 6px 0 14px;
  color: #94a3b8;
  font-size: 12px;
  text-align: center;
}

.btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 18px;
  border: 1px solid transparent;
  border-radius: 8px;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s;
}

.btn:disabled,
.btn-link:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.btn-primary {
  background: #ff5e3a;
  color: #fff;
}

.btn-primary:not(:disabled):hover {
  background: #f04d2a;
}

.btn-default {
  border-color: #d1d5db;
  background: #fff;
  color: #374151;
}

.btn-default:not(:disabled):hover {
  border-color: #9ca3af;
  background: #f9fafb;
}

.btn-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 0;
  background: transparent;
  color: #ff5e3a;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
}

.btn-link.danger {
  color: #ef4444;
}

.pill {
  display: inline-flex;
  align-items: center;
  padding: 4px 12px;
  border: 1px solid #e5e7eb;
  border-radius: 100px;
  background: #f3f4f6;
  color: #374151;
  font-size: 12px;
  font-weight: 500;
}

.pill.active {
  border-color: #a7f3d0;
  background: #d1fae5;
  color: #065f46;
}

.pill.warn {
  border-color: #fde68a;
  background: #fef3c7;
  color: #92400e;
}

.pill.priority {
  border-color: #fed7aa;
  background: #fff7ed;
  color: #c2410c;
  font-weight: 600;
}

.default-card {
  display: block;
  width: 100%;
  margin-bottom: 10px;
  padding: 14px 18px;
  border: 1px dashed #d1d5db;
  border-radius: 10px;
  background: #fafbfc;
  color: inherit;
  cursor: pointer;
  font: inherit;
  text-align: left;
  transition: all 0.15s;
}

.default-card,
.default-card:hover {
  cursor: default;
}

.default-card:hover {
  border-color: #ff5e3a;
  background: #fff7f3;
}

.default-card.configured {
  cursor: default;
}

.default-card.configured:hover {
  border-color: #d1d5db;
  background: #fafbfc;
}

.default-card.inactive {
  border-style: solid;
  border-color: #d9d9d9;
  background: #f8fafc;
  color: #94a3b8;
}

.default-card.inactive .mini-flow {
  opacity: 0.55;
}

.default-card.inactive:hover {
  border-color: #cbd5e1;
  background: #f8fafc;
}

.default-card-spaced {
  margin-top: 14px;
}

.default-card-head,
.rule-card-head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.default-card-head {
  justify-content: space-between;
  margin-bottom: 10px;
}

.default-actions {
  display: flex;
  flex-shrink: 0;
  gap: 10px;
  align-items: center;
}

.default-title,
.rule-name {
  font-weight: 600;
}

.default-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.default-desc {
  margin-top: 2px;
  color: #9ca3af;
  font-size: 11.5px;
}

.default-tag {
  padding: 2px 8px;
  font-size: 11px;
}

.rule-card {
  margin-bottom: 10px;
  padding: 16px 20px;
  border: 1px solid #ececec;
  border-radius: 10px;
  background: #fff;
  transition: all 0.15s;
}

.rule-card:hover {
  border-color: #d1d5db;
}

.rule-card.inactive {
  border-color: #d9d9d9;
  background: #f8fafc;
  color: #94a3b8;
}

.rule-card.inactive .mini-flow {
  opacity: 0.55;
}

.rule-card.inactive:hover {
  border-color: #cbd5e1;
}

.rule-card-head {
  margin-bottom: 12px;
  flex-wrap: wrap;
}

.pill.inactive {
  border-color: #d1d5db;
  background: #f3f4f6;
  color: #6b7280;
}

.inactive-desc {
  margin: -4px 0 8px;
  color: #94a3b8;
  font-size: 12px;
}

.grow {
  flex: 1;
}

.actions {
  display: flex;
  gap: 14px;
  align-items: center;
}

.mini-flow {
  display: flex;
  align-items: center;
  gap: 0;
  flex-wrap: wrap;
  padding: 8px 0 4px;
}

.mini-flow.muted {
  opacity: 0.82;
}

.mini-node {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  background: #fff;
  color: #1e293b;
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.2;
  white-space: nowrap;
  cursor: default;
}

.mn-ico {
  display: inline-flex;
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  color: #fff;
  font-size: 10px;
  font-weight: 700;
}

.mini-node.start {
  border-color: #bbf7d0;
  background: #f0fdf4;
}

.mini-node.start .mn-ico {
  background: #10b981;
}

.mini-node.cond {
  border-color: #e9d5ff;
  background: #faf5ff;
  cursor: help;
}

.mini-node.cond .mn-ico {
  background: #7c3aed;
}

.mini-node.cond .cnt,
.mini-node.fail .cnt {
  margin-left: 2px;
  color: #9ca3af;
  font-size: 11px;
}

.mini-node.alloc {
  border-color: #fed7aa;
  background: #fff7ed;
  cursor: help;
}

.mini-node.alloc .mn-ico {
  background: #ff5e3a;
}

.alloc-pills {
  display: inline-flex;
  gap: 4px;
  margin-left: 2px;
}

.alloc-pills .ap {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 6px;
  border: 1px solid #fed7aa;
  border-radius: 999px;
  background: #fff;
  font-size: 11px;
}

.mini-node.fail {
  border-color: #fecaca;
  background: #fef2f2;
  cursor: help;
}

.mini-node.fail .mn-ico {
  background: #ef4444;
}

.mini-node.fail.smart {
  border-color: #bfdbfe;
  background: #eff6ff;
}

.mini-node.fail.smart .mn-ico {
  background: #3b82f6;
}

.mini-node.channel {
  border-color: #fed7aa;
  background: #fff7ed;
}

.mini-node.channel .mn-ico {
  width: 18px;
  height: 18px;
  border-radius: 4px;
  font-size: 9px;
  padding: 0;
}

.mini-node.end {
  border-color: #bbf7d0;
  background: #f0fdf4;
}

.mini-node.end .mn-ico {
  background: #10b981;
}

.mini-if {
  display: inline-flex;
  width: 30px;
  height: 30px;
  align-items: center;
  justify-content: center;
  margin: 0 6px;
  border: 1.5px dashed #fda4af;
  border-radius: 50%;
  background: #fff;
  color: #e11d48;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.mini-arrow {
  padding: 0 6px;
  color: #cbd5e1;
  font-size: 13px;
  letter-spacing: -2px;
}

.mini-fail-arrow {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0 6px;
  color: #f59e0b;
  font-size: 10.5px;
  font-weight: 600;
}

.mini-fail-arrow::before {
  content: '↳';
  font-size: 14px;
}

.mini-node[data-tooltip]:hover::after {
  content: attr(data-tooltip);
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  z-index: 10;
  min-width: 200px;
  padding: 10px 14px;
  border-radius: 8px;
  background: #1e293b;
  color: #fff;
  box-shadow: 0 6px 20px rgb(0 0 0 / 15%);
  font-size: 11.5px;
  font-weight: 400;
  line-height: 1.6;
  white-space: pre-line;
  pointer-events: none;
}

.mini-node[data-tooltip]:hover::before {
  content: '';
  position: absolute;
  top: 100%;
  left: 14px;
  z-index: 10;
  border: 6px solid transparent;
  border-bottom-color: #1e293b;
}

.ch-logo {
  display: inline-flex;
  width: 12px;
  height: 12px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  color: #fff;
  font-size: 8px;
  font-weight: 700;
}

.ch-logo:not(.has-image) {
  background: #64748b;
}

.ch-logo.has-image,
.mini-node.channel .mn-ico.has-image {
  overflow: hidden;
  background: transparent;
}

.ch-logo.has-image {
  width: 18px;
  border-radius: 3px;
}

.mini-node.channel .mn-ico.has-image {
  width: 28px;
  border-radius: 4px;
}

.ch-logo.has-image img,
.mini-node.channel .mn-ico.has-image img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
</style>
