<script setup lang="ts">
import type {
  BlockDurationUnit,
  FrequencyDimension,
  FrequencyMetric,
  FrequencyPayload,
  ListDimension,
  MerchantRule,
  RuleAction,
  RuleType,
  WindowUnit,
} from '#/api/risk/model';

import { computed, reactive, watch } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';

import {
  Form,
  FormItem,
  Input,
  InputNumber,
  message,
  Radio,
  RadioGroup,
  Select,
  Switch,
  Textarea,
} from 'ant-design-vue';

import {
  ruleCreate,
  ruleList,
  ruleUpdate,
} from '#/api/risk';

const emit = defineEmits<{ reload: [] }>();

const DEFAULT_FREQUENCY = {
  window: 5,
  windowUnit: 'MINUTE' as WindowUnit,
  dimension: 'IP' as FrequencyDimension,
  threshold: 3,
  metric: 'FAIL_COUNT' as FrequencyMetric,
  amountThreshold: undefined as number | undefined,
  blockDuration: 5,
  blockDurationUnit: 'MINUTE' as BlockDurationUnit,
};

const DEFAULT_LIST = {
  dimension: 'EMAIL' as ListDimension,
};

interface FormState {
  ruleId?: string;
  name: string;
  ruleType: RuleType;
  action?: RuleAction;
  priority?: number;
  enabled: boolean;
  listDimension: ListDimension;
  listValuesRaw: string;
  freq: typeof DEFAULT_FREQUENCY;
}

const formState = reactive<FormState>({
  ruleId: undefined,
  name: '',
  ruleType: 'LIST',
  action: 'REJECT',
  priority: undefined,
  enabled: true,
  listDimension: DEFAULT_LIST.dimension,
  listValuesRaw: '',
  freq: { ...DEFAULT_FREQUENCY },
});

const isEdit = computed(() => !!formState.ruleId);
const showBlockDuration = computed(
  () => formState.ruleType === 'FREQUENCY' && formState.action === 'REJECT',
);

// FREQUENCY + ALLOW 在 BO 层会被拒绝，前端切换 ruleType 时主动 reset
watch(
  () => formState.ruleType,
  (next) => {
    if (next === 'FREQUENCY' && formState.action === 'ALLOW') {
      formState.action = 'REJECT';
    }
  },
);

const [BasicModal, modalApi] = useVbenModal({
  class: 'w-[640px]',
  closeOnClickModal: false,
  fullscreenButton: false,
  onConfirm: handleConfirm,
  onClosed: resetForm,
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = modalApi.getData() as { rule?: MerchantRule } | null;
    if (data?.rule) {
      hydrateFromRule(data.rule);
    } else {
      // 新建：取 max+1 作为默认优先级
      await loadDefaultPriority();
    }
  },
});

function resetForm() {
  formState.ruleId = undefined;
  formState.name = '';
  formState.ruleType = 'LIST';
  formState.action = 'REJECT';
  formState.priority = undefined;
  formState.enabled = true;
  formState.listDimension = DEFAULT_LIST.dimension;
  formState.listValuesRaw = '';
  formState.freq = { ...DEFAULT_FREQUENCY };
}

function hydrateFromRule(rule: MerchantRule) {
  formState.ruleId = rule.ruleId;
  formState.name = rule.name;
  formState.ruleType = rule.ruleType;
  formState.action = rule.action;
  formState.priority = rule.priority;
  formState.enabled = rule.enabled ?? true;
  if (rule.listPayload) {
    formState.listDimension = rule.listPayload.dimension;
    formState.listValuesRaw = (
      rule.listPayload.displayValues?.length
        ? rule.listPayload.displayValues
        : rule.listPayload.values ?? []
    ).join('\n');
  }
  if (rule.frequencyPayload) {
    formState.freq = { ...DEFAULT_FREQUENCY, ...rule.frequencyPayload };
  }
}

async function loadDefaultPriority() {
  try {
    const resp = await ruleList({ page: 1, size: 1 });
    const maxPrio = (resp.records ?? []).reduce(
      (acc, r) => Math.max(acc, r.priority ?? 0),
      0,
    );
    formState.priority = (resp.total ?? 0) === 0 ? 1 : maxPrio + 1;
  } catch {
    formState.priority = 1;
  }
}

const modalTitle = computed(() =>
  isEdit.value
    ? $t('page.riskControl.rulesPage.editRuleTitle', { name: formState.name })
    : $t('page.riskControl.rulesPage.newRuleTitle'),
);

async function handleConfirm() {
  // 基础校验
  if (!formState.name?.trim()) {
    message.error('Rule name required');
    return;
  }
  if (!formState.action) {
    message.error('Action required');
    return;
  }
  if (formState.ruleType === 'FREQUENCY' && formState.action === 'ALLOW') {
    // 兜底（理论上 watch 已重置）
    message.error('Frequency + Allow is not supported');
    return;
  }

  const payload: MerchantRule = {
    ruleId: formState.ruleId,
    name: formState.name.trim(),
    ruleType: formState.ruleType,
    action: formState.action!,
    priority: formState.priority,
    enabled: formState.enabled,
  };

  if (formState.ruleType === 'LIST') {
    const values = formState.listValuesRaw
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (values.length === 0) {
      message.error('List values required');
      return;
    }
    if (values.length > 1000) {
      message.error('Max 1000 list values');
      return;
    }
    payload.listPayload = {
      dimension: formState.listDimension,
      values,
    };
  } else {
    if (formState.freq.metric === 'AMOUNT_SUM'
      && (!formState.freq.amountThreshold
        || formState.freq.amountThreshold <= 0)) {
      message.error('amountThreshold required for AMOUNT_SUM');
      return;
    }
    const frequencyPayload: FrequencyPayload = { ...formState.freq };
    if (showBlockDuration.value) {
      if (!frequencyPayload.blockDurationUnit) {
        message.error($t('page.riskControl.rulesPage.form.blockDurationRequired'));
        return;
      }
      if (frequencyPayload.blockDurationUnit === 'PERMANENT') {
        frequencyPayload.blockDuration = undefined;
      } else if (!frequencyPayload.blockDuration || frequencyPayload.blockDuration <= 0) {
        message.error($t('page.riskControl.rulesPage.form.blockDurationRequired'));
        return;
      }
    } else {
      frequencyPayload.blockDuration = undefined;
      frequencyPayload.blockDurationUnit = undefined;
    }
    payload.frequencyPayload = frequencyPayload;
  }

  try {
    modalApi.lock(true);
    if (isEdit.value && formState.ruleId) {
      await ruleUpdate(formState.ruleId, payload);
      message.success($t('page.riskControl.rulesPage.saveSuccess'));
    } else {
      await ruleCreate(payload);
      message.success($t('page.riskControl.rulesPage.createSuccess'));
    }
    emit('reload');
    modalApi.close();
  } finally {
    modalApi.lock(false);
  }
}

const listDimensionOptions = [
  { value: 'CUSTOMER_ID', label: $t('page.riskControl.listDimension.customer_id') },
  { value: 'EMAIL', label: $t('page.riskControl.listDimension.email') },
  { value: 'BIN', label: $t('page.riskControl.listDimension.bin') },
  { value: 'IP', label: $t('page.riskControl.listDimension.ip') },
  { value: 'DEVICE_FINGERPRINT', label: $t('page.riskControl.listDimension.device_fingerprint') },
];

const freqDimensionOptions = [
  { value: 'CUSTOMER_ID', label: $t('page.riskControl.listDimension.customer_id') },
  { value: 'IP', label: $t('page.riskControl.listDimension.ip') },
  { value: 'CARD', label: 'Card' },
  { value: 'EMAIL', label: $t('page.riskControl.listDimension.email') },
  { value: 'DEVICE', label: $t('page.riskControl.listDimension.device_fingerprint') },
];

const windowUnitOptions = [
  { value: 'MINUTE', label: $t('page.riskControl.windowUnit.minute') },
  { value: 'HOUR', label: $t('page.riskControl.windowUnit.hour') },
  { value: 'DAY', label: $t('page.riskControl.windowUnit.day') },
];

const blockDurationUnitOptions = [
  { value: 'MINUTE', label: $t('page.riskControl.windowUnit.minute') },
  { value: 'HOUR', label: $t('page.riskControl.windowUnit.hour') },
  { value: 'DAY', label: $t('page.riskControl.windowUnit.day') },
  { value: 'PERMANENT', label: $t('page.riskControl.windowUnit.permanent') },
];

// 一期仅 FAIL_COUNT（v5 决策）
const metricOptions = [
  { value: 'FAIL_COUNT', label: $t('page.riskControl.frequencyMetric.fail_count') },
];

defineExpose({});
</script>

<template>
  <BasicModal :title="modalTitle">
    <Form layout="vertical">
      <FormItem :label="$t('page.riskControl.rulesPage.form.ruleType')">
        <RadioGroup v-model:value="formState.ruleType" button-style="solid">
          <Radio.Button value="LIST">
            {{ $t('page.riskControl.ruleType.list') }}
          </Radio.Button>
          <Radio.Button value="FREQUENCY">
            {{ $t('page.riskControl.ruleType.frequency') }}
          </Radio.Button>
        </RadioGroup>
      </FormItem>

      <FormItem :label="$t('page.riskControl.rulesPage.form.name')" required>
        <Input
          v-model:value="formState.name"
          :maxlength="64"
          show-count
        />
      </FormItem>

      <!-- LIST 动态区 -->
      <template v-if="formState.ruleType === 'LIST'">
        <FormItem
          :label="$t('page.riskControl.rulesPage.form.listDimension')"
        >
          <Select
            v-model:value="formState.listDimension"
            :options="listDimensionOptions"
          />
        </FormItem>
        <FormItem
          :label="$t('page.riskControl.rulesPage.form.listValues')"
        >
          <Textarea
            v-model:value="formState.listValuesRaw"
            :rows="6"
            placeholder="one value per line, max 1000"
          />
        </FormItem>
      </template>

      <!-- FREQUENCY 动态区（句式模板） -->
      <template v-else>
        <FormItem label="Within">
          <div class="flex flex-wrap items-center gap-2">
            <InputNumber
              v-model:value="formState.freq.window"
              :min="1"
              :style="{ width: '72px' }"
            />
            <Select
              v-model:value="formState.freq.windowUnit"
              :options="windowUnitOptions"
              :style="{ width: '88px' }"
            />
            <span>同一</span>
            <Select
              v-model:value="formState.freq.dimension"
              :options="freqDimensionOptions"
              :style="{ width: '112px' }"
            />
            <span>>=</span>
            <InputNumber
              v-model:value="formState.freq.threshold"
              :min="1"
              :style="{ width: '72px' }"
            />
            <span>次</span>
            <Select
              v-model:value="formState.freq.metric"
              :options="metricOptions"
              :style="{ width: '112px' }"
            />
            <InputNumber
              v-if="formState.freq.metric === 'AMOUNT_SUM'"
              v-model:value="formState.freq.amountThreshold"
              :min="0.01"
              :step="0.01"
              placeholder="amount"
            />
          </div>
        </FormItem>
      </template>

      <FormItem :label="$t('page.riskControl.rulesPage.form.action')" required>
        <RadioGroup v-model:value="formState.action" button-style="solid">
          <!-- ALLOW 在 FREQUENCY 时隐藏（v5 决策：禁止 FREQUENCY+ALLOW 组合） -->
          <Radio.Button v-if="formState.ruleType === 'LIST'" value="ALLOW">
            {{ $t('page.riskControl.action.allow') }}
          </Radio.Button>
          <Radio.Button value="REJECT">
            {{ $t('page.riskControl.action.reject') }}
          </Radio.Button>
          <Radio.Button value="REQUEST_3DS">
            {{ $t('page.riskControl.action.request3ds') }}
          </Radio.Button>
        </RadioGroup>
      </FormItem>

      <FormItem
        v-if="showBlockDuration"
        :label="$t('page.riskControl.rulesPage.form.blockDuration')"
        required
      >
        <div class="flex flex-wrap items-center gap-2">
          <span>{{ $t('page.riskControl.rulesPage.form.blockAfterHit') }}</span>
          <InputNumber
            v-if="formState.freq.blockDurationUnit !== 'PERMANENT'"
            v-model:value="formState.freq.blockDuration"
            :min="1"
            class="w-28"
          />
          <Select
            v-model:value="formState.freq.blockDurationUnit"
            :options="blockDurationUnitOptions"
            :style="{ width: '112px' }"
          />
        </div>
      </FormItem>

      <FormItem :label="$t('page.riskControl.rulesPage.form.priority')">
        <InputNumber v-model:value="formState.priority" :min="1" />
      </FormItem>

      <FormItem :label="$t('page.riskControl.rulesPage.form.ruleStatus')">
        <Switch v-model:checked="formState.enabled" />
      </FormItem>
    </Form>
  </BasicModal>
</template>
