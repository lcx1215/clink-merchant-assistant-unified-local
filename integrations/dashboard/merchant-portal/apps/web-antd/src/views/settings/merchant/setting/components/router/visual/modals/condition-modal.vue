<script setup lang="ts">
import type { VisualCondition } from '../../api/strategy-type';
import type { Option } from '../../hook';

import { computed, onMounted, ref, watch } from 'vue';

import { DictEnum } from '@vben/constants';
import { getPopupContainer } from '@vben/utils';

import {
  Alert,
  Button,
  Input,
  InputNumber,
  message,
  Modal,
  Select,
} from 'ant-design-vue';

import { dictDataInfo } from '#/api/system/dict/dict-data';

import { countryOptionsWithAll } from '../../common';
import { handleSearchLabelAndValue } from '../../hook';

const props = defineProps<{
  conditions: VisualCondition[];
  open: boolean;
}>();

const emit = defineEmits<{
  'update:conditions': [conditions: VisualCondition[]];
  'update:open': [open: boolean];
}>();

const AMOUNT_USD_FIELD = 'amountUsd';

const fieldOptions = [
  { label: 'Currency', value: 'currency' },
  { label: 'Amount range (USD)', value: AMOUNT_USD_FIELD },
  { label: 'Acquirer country', value: 'acquirerCountry' },
  { label: 'IP country', value: 'ipCountry' },
  { label: 'Card type', value: 'cardType' },
  { label: 'Card BIN prefix', value: 'cardBinPrefix' },
  { label: 'Issuer country', value: 'issuerCountry' },
  { label: 'Card usage', value: 'cardUsage' },
];

const operatorOptions = [
  { label: 'IN', value: 'IN' },
  { label: 'EQ', value: 'EQ' },
  { label: 'NOT IN', value: 'NOT_IN' },
  { label: 'NOT EQ', value: 'NOT_EQ' },
];
const amountOperatorOptions = [
  { label: 'BETWEEN', value: 'IN' },
  { label: 'NOT BETWEEN', value: 'NOT_IN' },
];

const draft = ref<VisualCondition[]>([]);
const currencyOptions = ref<Option[]>([]);
const cardTypeOptions = ref<Option[]>([]);
const cardUsageOptions = ref<Option[]>([]);
const [messageApi, messageContextHolder] = message.useMessage();

const emptyText = computed(() =>
  draft.value.length === 0
    ? 'No conditions. This rule always matches the payment method.'
    : '',
);
const canAddCondition = computed(
  () => draft.value.length < fieldOptions.length,
);

watch(
  () => props.open,
  (open) => {
    if (!open) return;
    draft.value = props.conditions.map((item) => ({
      ...item,
      values: [...item.values],
    }));
  },
);

onMounted(async () => {
  const [currencyTypes, cardTypes, routeCards] = await Promise.all([
    dictDataInfo(DictEnum.currency_type),
    dictDataInfo(DictEnum.card_type),
    dictDataInfo(DictEnum.route_card_usage),
  ]);

  currencyOptions.value = currencyTypes.map((item) => ({
    label: item.dictLabel,
    value: item.dictValue,
  }));
  cardTypeOptions.value = cardTypes.map((item) => ({
    label: item.dictLabel,
    value: item.dictValue,
  }));
  cardUsageOptions.value = routeCards.map((item) => ({
    label: item.dictLabel,
    value: item.dictValue,
  }));
});

function handleAdd() {
  const usedFields = new Set(draft.value.map((item) => item.field));
  const nextField =
    fieldOptions.find((item) => !usedFields.has(item.value))?.value ||
    fieldOptions[0]?.value;
  if (!nextField) {
    return;
  }
  draft.value.push({
    field: nextField,
    operator: 'IN',
    values: [],
  });
}

function handleRemove(index: number) {
  draft.value.splice(index, 1);
}

function getValueOptions(field: string) {
  if (field === 'currency') {
    return currencyOptions.value;
  }
  if (field === 'cardType') {
    return cardTypeOptions.value;
  }
  if (field === 'cardUsage') {
    return cardUsageOptions.value;
  }
  if (
    field === 'acquirerCountry' ||
    field === 'ipCountry' ||
    field === 'issuerCountry'
  ) {
    return countryOptionsWithAll();
  }
  return [];
}

function isCountryField(field: string) {
  return (
    field === 'acquirerCountry' ||
    field === 'ipCountry' ||
    field === 'issuerCountry'
  );
}

function isCardBinPrefixField(field: string) {
  return field === 'cardBinPrefix';
}

function isAmountUsdField(field: string) {
  return field === AMOUNT_USD_FIELD;
}

function getOperatorOptions(field: string) {
  return isAmountUsdField(field) ? amountOperatorOptions : operatorOptions;
}

function getFieldOptions(index: number) {
  const usedFields = new Set(
    draft.value
      .filter((_, currentIndex) => currentIndex !== index)
      .map((item) => item.field),
  );
  return fieldOptions.map((item) => ({
    ...item,
    disabled: usedFields.has(item.value),
  }));
}

function handleFieldChange(item: VisualCondition, index: number) {
  const duplicated = draft.value.some(
    (condition, currentIndex) =>
      currentIndex !== index && condition.field === item.field,
  );
  if (duplicated) {
    const usedFields = new Set(
      draft.value
        .filter((_, currentIndex) => currentIndex !== index)
        .map((condition) => condition.field),
    );
    item.field =
      fieldOptions.find((option) => !usedFields.has(option.value))?.value ||
      item.field;
    messageApi.warning('Each condition field can only be used once');
  }
  if (isAmountUsdField(item.field)) {
    item.operator = 'IN';
    item.values = ['', ''];
    return;
  }
  item.values = [];
}

function handleOperatorChange(item: VisualCondition) {
  if (isAmountUsdField(item.field)) {
    return;
  }
  if (
    (item.operator === 'EQ' || item.operator === 'NOT_EQ') &&
    item.values.length > 1
  ) {
    item.values = item.values.slice(0, 1);
  }
}

function handleValueChange(item: VisualCondition) {
  if (item.field !== 'cardBinPrefix') {
    return;
  }
  item.values = item.values.filter((value) => /^\d{6}$/.test(value));
}

function handleSingleValueChange(item: VisualCondition, value: unknown) {
  item.values = typeof value === 'string' && value ? [value] : [];
}

function handleCardBinPrefixInput(item: VisualCondition, value: string) {
  const prefixes = value
    .split(/[\s,，]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  item.values = [...new Set(prefixes)];
}

function formatCardBinPrefixValue(values: string[]) {
  return values.join(', ');
}

function handleAmountBoundChange(
  item: VisualCondition,
  index: number,
  value: null | number | string,
) {
  const nextValues = [item.values[0] ?? '', item.values[1] ?? ''];
  nextValues[index] = value === null ? '' : String(value);
  item.values = nextValues;
}

function hasConditionValues(item: VisualCondition) {
  if (isAmountUsdField(item.field)) {
    return item.values.some(
      (value) => value !== undefined && value.trim() !== '',
    );
  }
  return item.values.length > 0;
}

function isValidAmountBound(value: string) {
  return value.trim() === '' || /^\d+(?:\.\d+)?$/.test(value.trim());
}

function hasInvalidAmountRange(item: VisualCondition) {
  if (!isAmountUsdField(item.field)) {
    return false;
  }
  const [startValue = '', endValue = ''] = item.values;
  if (startValue.trim() === '' || endValue.trim() === '') {
    return false;
  }
  // Amount ranges match as [start, end), so equal or reversed bounds produce an empty range.
  return Number(startValue) >= Number(endValue);
}

function handleOk() {
  const next = draft.value.map((item) => ({
    field: item.field,
    operator: item.operator,
    values: [...item.values],
  }));

  if (next.some((item) => !hasConditionValues(item))) {
    messageApi.error('Condition values are required');
    return;
  }
  const fieldSet = new Set(next.map((item) => item.field));
  if (fieldSet.size !== next.length) {
    messageApi.error('Each condition field can only be used once');
    return;
  }
  if (
    next.some(
      (item) =>
        item.field === 'cardBinPrefix' &&
        item.values.some((value) => !/^\d{6}$/.test(value)),
    )
  ) {
    messageApi.error('Card BIN prefix must be 6 digits');
    return;
  }
  if (
    next.some(
      (item) =>
        isAmountUsdField(item.field) &&
        item.values.some((value) => !isValidAmountBound(value)),
    )
  ) {
    messageApi.error('Amount range must be a positive USD amount');
    return;
  }
  if (next.some((item) => hasInvalidAmountRange(item))) {
    messageApi.error('Amount range start must be less than end');
    return;
  }
  if (
    next.some(
      (item) =>
        !isAmountUsdField(item.field) &&
        (item.operator === 'EQ' || item.operator === 'NOT_EQ') &&
        item.values.length > 1,
    )
  ) {
    messageApi.error('EQ and NOT EQ conditions can only select one value');
    return;
  }

  emit('update:conditions', next);
  emit('update:open', false);
}
</script>

<template>
  <Modal
    :open="open"
    title="Conditions"
    width="760px"
    :z-index="3600"
    @cancel="emit('update:open', false)"
    @ok="handleOk"
  >
    <component :is="messageContextHolder" />
    <div class="condition-modal-content">
      <Alert v-if="emptyText" :message="emptyText" show-icon type="info" />

      <div
        v-for="(item, index) in draft"
        :key="`${item.field}-${index}`"
        class="condition-row"
      >
        <div class="condition-control condition-control-field">
          <span class="condition-label">Field</span>
          <Select
            v-model:value="item.field"
            :get-popup-container="getPopupContainer"
            :options="getFieldOptions(index)"
            @change="handleFieldChange(item, index)"
          />
        </div>
        <div class="condition-control condition-control-operator">
          <span class="condition-label">Operator</span>
          <Select
            v-model:value="item.operator"
            :get-popup-container="getPopupContainer"
            :options="getOperatorOptions(item.field)"
            @change="handleOperatorChange(item)"
          />
        </div>
        <div class="condition-control condition-control-value">
          <span class="condition-label">Value</span>
          <div v-if="isAmountUsdField(item.field)" class="amount-range-control">
            <div class="amount-range-inputs">
              <InputNumber
                class="w-full"
                :min="0"
                placeholder="Min USD"
                string-mode
                :value="item.values[0] || undefined"
                @change="handleAmountBoundChange(item, 0, $event)"
              />
              <InputNumber
                class="w-full"
                :min="0"
                placeholder="Max USD"
                string-mode
                :value="item.values[1] || undefined"
                @change="handleAmountBoundChange(item, 1, $event)"
              />
            </div>
            <div class="amount-range-hint">
              Range is [Min USD, Max USD): includes Min, excludes Max.
            </div>
          </div>
          <Input
            v-else-if="isCardBinPrefixField(item.field)"
            :value="formatCardBinPrefixValue(item.values)"
            placeholder="Enter 6-digit BIN prefixes, separated by comma or space"
            @change="
              handleCardBinPrefixInput(
                item,
                ($event.target as HTMLInputElement).value,
              )
            "
          />
          <Select
            v-else-if="item.operator === 'EQ' || item.operator === 'NOT_EQ'"
            :field-names="
              isCountryField(item.field)
                ? { label: 'labelWithFlag' }
                : undefined
            "
            :filter-option="handleSearchLabelAndValue"
            :get-popup-container="getPopupContainer"
            :options="getValueOptions(item.field)"
            :value="item.values[0]"
            option-filter-prop="label"
            placeholder="Select value"
            show-search
            @change="handleSingleValueChange(item, $event)"
          />
          <Select
            v-else
            v-model:value="item.values"
            :field-names="
              isCountryField(item.field)
                ? { label: 'labelWithFlag' }
                : undefined
            "
            :filter-option="handleSearchLabelAndValue"
            :get-popup-container="getPopupContainer"
            mode="multiple"
            :options="getValueOptions(item.field)"
            option-filter-prop="label"
            placeholder="Select values"
            show-search
            @change="handleValueChange(item)"
          />
        </div>
        <Button
          class="condition-remove"
          danger
          type="link"
          @click="handleRemove(index)"
        >
          Remove
        </Button>
      </div>

      <Button
        block
        class="condition-add"
        :disabled="!canAddCondition"
        type="dashed"
        @click="handleAdd"
      >
        Add condition
      </Button>
    </div>
  </Modal>
</template>

<style scoped>
.condition-modal-content {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.condition-row {
  display: grid;
  grid-template-columns: minmax(180px, 210px) 110px minmax(280px, 1fr) 72px;
  align-items: start;
  gap: 12px;
  padding: 12px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  background: #fafafa;
}

.condition-control {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.condition-label {
  font-size: 12px;
  line-height: 16px;
  color: #6b7280;
}

.condition-control-value :deep(.ant-select),
.condition-control-value :deep(.ant-input),
.condition-control-value :deep(.ant-input-number),
.condition-control-field :deep(.ant-select),
.condition-control-operator :deep(.ant-select) {
  width: 100%;
}

.amount-range-control {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.amount-range-inputs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.amount-range-hint {
  padding: 6px 8px;
  border-radius: 6px;
  background: #fff;
  color: #6b7280;
  font-size: 12px;
  line-height: 16px;
}

.condition-remove {
  justify-self: end;
  margin-top: 22px;
  padding-inline: 0;
}

.condition-add {
  height: 36px;
  border-color: #d9dde5;
  background: #fff;
}

@media (max-width: 720px) {
  .condition-row {
    grid-template-columns: 1fr;
  }

  .condition-remove {
    justify-self: start;
    margin-top: 0;
  }
}
</style>
