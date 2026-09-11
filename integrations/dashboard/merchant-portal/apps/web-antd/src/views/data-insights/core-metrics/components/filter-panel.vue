<script setup lang="ts">
import type { Dayjs } from 'dayjs';

import { computed, watch } from 'vue';

import { QuestionCircleOutlined } from '@ant-design/icons-vue';
import { Button, DatePicker, Select, Tooltip } from 'ant-design-vue';
import dayjs from 'dayjs';

import { $t } from '#/locales';

import { normalizeInsightDateRange } from '../../shared';

interface FilterState {
  cardScheme: string;
  channel: string;
  country: string;
  currency: string;
  dedup: string;
  isRetry: 0 | 1 | '';
  paymentMethod: string;
}

interface SelectOption {
  label: string;
  value: number | string;
}

type ClearableFilterKey =
  | 'cardScheme'
  | 'channel'
  | 'country'
  | 'currency'
  | 'paymentMethod';

defineOptions({
  name: 'DataInsightFilterPanel',
});

const props = defineProps<{
  cardSchemeOptions: SelectOption[];
  channelOptions: SelectOption[];
  countryOptions: SelectOption[];
  currencyOptions: SelectOption[];
  methodOptions: SelectOption[];
}>();

const emit = defineEmits<{
  reset: [];
  search: [];
}>();

const filters = defineModel<FilterState>('filters', { required: true });
const dateRange = defineModel<[Dayjs, Dayjs]>('dateRange', { required: true });

const RangePicker = DatePicker.RangePicker;
const isCardPayment = computed(
  () => filters.value.paymentMethod.toUpperCase() === 'CARD',
);
const isCustomerDedup = computed(() => filters.value.dedup === 'CUSTOMER');
const isOrderDedup = computed(() => filters.value.dedup === 'ORDER');
const isChannelDisabled = computed(
  () => isCustomerDedup.value || isOrderDedup.value,
);

const withAllOption = computed(() => ({
  cardSchemes: [
    { label: $t('data-insights.coreMetrics.filters.all'), value: '' },
    ...props.cardSchemeOptions,
  ],
  countries: [
    { label: $t('data-insights.coreMetrics.filters.all'), value: '' },
    ...props.countryOptions,
  ],
  channels: [
    { label: $t('data-insights.coreMetrics.filters.all'), value: '' },
    ...props.channelOptions,
  ],
  currencies: [
    { label: $t('data-insights.coreMetrics.filters.all'), value: '' },
    ...props.currencyOptions,
  ],
  methods: [
    { label: $t('data-insights.coreMetrics.filters.all'), value: '' },
    ...props.methodOptions,
  ],
}));

function updateFilterValue(key: ClearableFilterKey, value: unknown) {
  filters.value[key] =
    typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

function updateDateRange(value: unknown) {
  dateRange.value = normalizeInsightDateRange(value);
}

const rangePresets = computed(() => [
  {
    label: $t('data-insights.coreMetrics.filters.last7Days'),
    value: [dayjs().subtract(6, 'day'), dayjs()],
  },
  {
    label: $t('data-insights.coreMetrics.filters.last14Days'),
    value: [dayjs().subtract(13, 'day'), dayjs()],
  },
  {
    label: $t('data-insights.coreMetrics.filters.last30Days'),
    value: [dayjs().subtract(29, 'day'), dayjs()],
  },
  {
    label: $t('data-insights.coreMetrics.filters.last90Days'),
    value: [dayjs().subtract(89, 'day'), dayjs()],
  },
]);

watch(
  () => filters.value.paymentMethod,
  () => {
    if (!isCardPayment.value) {
      filters.value.cardScheme = '';
    }
  },
);

watch(
  () => filters.value.dedup,
  () => {
    if (isChannelDisabled.value) {
      filters.value.channel = '';
    }
    if (isCustomerDedup.value) {
      filters.value.isRetry = '';
    }
  },
);
</script>

<template>
  <section
    class="filter-panel"
    :class="{ 'filter-panel--with-card': isCardPayment }"
  >
    <div class="filter-item">
      <span>{{ $t('data-insights.coreMetrics.filters.paymentMethod') }}</span>
      <Select
        allow-clear
        class="filter-control"
        :value="filters.paymentMethod"
        :options="withAllOption.methods"
        @update:value="updateFilterValue('paymentMethod', $event)"
      />
    </div>
    <div v-if="isCardPayment" class="filter-item">
      <span>{{ $t('data-insights.coreMetrics.filters.cardScheme') }}</span>
      <Select
        allow-clear
        class="filter-control"
        :value="filters.cardScheme"
        :options="withAllOption.cardSchemes"
        @update:value="updateFilterValue('cardScheme', $event)"
      />
    </div>
    <div class="filter-item">
      <span>{{ $t('data-insights.coreMetrics.filters.country') }}</span>
      <Select
        allow-clear
        class="filter-control"
        option-filter-prop="label"
        :value="filters.country"
        :options="withAllOption.countries"
        show-search
        @update:value="updateFilterValue('country', $event)"
      />
    </div>
    <div class="filter-item">
      <span>{{ $t('data-insights.coreMetrics.filters.channel') }}</span>
      <Select
        allow-clear
        class="filter-control"
        :disabled="isChannelDisabled"
        :value="filters.channel"
        :options="withAllOption.channels"
        @update:value="updateFilterValue('channel', $event)"
      />
    </div>
    <div class="filter-item">
      <span>{{ $t('data-insights.coreMetrics.filters.currency') }}</span>
      <Select
        allow-clear
        class="filter-control"
        :value="filters.currency"
        :options="withAllOption.currencies"
        @update:value="updateFilterValue('currency', $event)"
      />
    </div>
    <div class="filter-item">
      <span class="filter-label-with-tip">
        {{ $t('data-insights.coreMetrics.filters.retry') }}
        <Tooltip :title="$t('data-insights.coreMetrics.filters.retryTip')">
          <QuestionCircleOutlined class="filter-tip-icon" />
        </Tooltip>
      </span>
      <Select
        v-model:value="filters.isRetry"
        class="filter-control"
        :disabled="isCustomerDedup"
        :options="[
          { label: $t('data-insights.coreMetrics.filters.all'), value: '' },
          {
            label: $t('data-insights.coreMetrics.filters.retryOnly'),
            value: 1,
          },
          { label: $t('data-insights.coreMetrics.filters.nonRetry'), value: 0 },
        ]"
      />
    </div>
    <div class="filter-item">
      <span class="filter-label-with-tip">
        {{ $t('data-insights.coreMetrics.filters.dedup') }}
        <Tooltip :title="$t('data-insights.coreMetrics.filters.dedupTip')">
          <QuestionCircleOutlined class="filter-tip-icon" />
        </Tooltip>
      </span>
      <Select
        v-model:value="filters.dedup"
        class="filter-control"
        :options="[
          {
            label: $t('data-insights.coreMetrics.filters.noDedup'),
            value: 'NO_DEDUP',
          },
          {
            label: $t('data-insights.coreMetrics.filters.dedupByOrder'),
            value: 'ORDER',
          },
          {
            label: $t('data-insights.coreMetrics.filters.dedupByCustomer'),
            value: 'CUSTOMER',
          },
        ]"
      />
    </div>
    <div class="filter-item date-item">
      <span>{{ $t('data-insights.coreMetrics.filters.dateRange') }}</span>
      <RangePicker
        class="date-control"
        :presets="rangePresets"
        :value="dateRange"
        @update:value="updateDateRange"
      />
    </div>
    <div class="filter-actions">
      <Button type="primary" @click="emit('search')">
        {{ $t('data-insights.coreMetrics.filters.search') }}
      </Button>
      <Button @click="emit('reset')">
        {{ $t('data-insights.coreMetrics.filters.reset') }}
      </Button>
    </div>
  </section>
</template>

<style scoped>
.filter-panel {
  display: grid;
  grid-template-columns: repeat(6, minmax(108px, 136px)) minmax(300px, 1fr) auto;
  gap: 10px;
  align-items: end;
  padding: 12px;
  background: #fff;
  border: 1px solid #eef1f4;
  border-radius: 8px;
  box-shadow: 0 10px 28px rgb(15 23 42 / 5%);
}

.filter-panel--with-card {
  grid-template-columns: repeat(7, minmax(96px, 126px)) minmax(300px, 1fr) auto;
}

.filter-item {
  display: flex;
  align-items: stretch;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.filter-item span {
  color: #667085;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.2;
  white-space: nowrap;
}

.filter-label-with-tip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.filter-tip-icon {
  color: #98a2b3;
  cursor: help;
  font-size: 12px;
}

.filter-tip-icon:hover {
  color: #ff8a3d;
}

.filter-control {
  width: 100%;
}

:deep(.ant-select-selector),
:deep(.ant-picker) {
  min-height: 32px;
  background: #f8fafc !important;
  border-color: #e4e7ec !important;
  border-radius: 6px;
}

:deep(.ant-picker) {
  height: 32px;
  padding-top: 0;
  padding-bottom: 0;
}

:deep(.ant-select-single .ant-select-selector) {
  align-items: center;
  height: 32px !important;
}

:deep(.ant-select-single .ant-select-selection-item),
:deep(.ant-select-single .ant-select-selection-placeholder) {
  display: flex;
  align-items: center;
  line-height: 30px !important;
}

:deep(.ant-picker .ant-picker-input > input) {
  height: 30px;
  line-height: 30px;
}

:deep(.ant-picker .ant-picker-range-separator),
:deep(.ant-picker .ant-picker-suffix) {
  display: inline-flex;
  align-items: center;
}

.date-control {
  width: 420px;
  max-width: 100%;
}

.date-item {
  justify-self: start;
  width: 100%;
  min-width: 0;
}

.filter-actions {
  display: flex;
  align-items: center;
  align-self: end;
  gap: 6px;
  min-height: 32px;
  white-space: nowrap;
}

.filter-actions :deep(.ant-btn) {
  min-width: 54px;
  height: 32px;
  border-radius: 6px;
}

.filter-actions :deep(.ant-btn-primary) {
  background: #ff8a3d;
  border-color: #ff8a3d;
  box-shadow: 0 8px 16px rgb(255 138 61 / 18%);
}

.filter-actions :deep(.ant-btn-primary:hover) {
  background: #f97316;
  border-color: #f97316;
}

:deep(.ant-select:hover .ant-select-selector),
:deep(.ant-picker:hover),
:deep(.ant-select-focused .ant-select-selector),
:deep(.ant-picker-focused) {
  border-color: #ff8a3d !important;
}

:deep(.ant-select-focused .ant-select-selector),
:deep(.ant-picker-focused) {
  box-shadow: 0 0 0 3px rgb(255 138 61 / 12%) !important;
}

@media (max-width: 1200px) {
  .filter-panel {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .date-item {
    grid-column: span 2;
  }

  .filter-actions {
    align-self: end;
  }
}

@media (max-width: 760px) {
  .filter-panel {
    grid-template-columns: 1fr;
  }

  .filter-item,
  .date-item {
    grid-column: auto;
    width: 100%;
    min-width: 0;
  }

  .filter-control,
  .date-control,
  .filter-actions {
    flex: 1;
    width: auto;
  }

  .filter-actions :deep(.ant-btn) {
    flex: 1;
  }
}
</style>
