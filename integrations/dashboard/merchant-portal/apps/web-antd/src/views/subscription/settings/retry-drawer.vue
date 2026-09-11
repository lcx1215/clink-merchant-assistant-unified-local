<script setup lang="ts">
import type { RuleObject } from 'ant-design-vue/es/form';

import type {
  RenewRetryPlanBo,
  RenewRetryPlanVo,
  RenewRetryRuleBo,
} from '#/api/subscription/renew-retry-plan/model';

import type { RetryMode, RetryRuleFormItem } from './data';

import { computed, ref, watch } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';
import { $t } from '@vben/locales';
import { cloneDeep } from '@vben/utils';

import { InfoCircleOutlined } from '@ant-design/icons-vue';
import {
  Form,
  FormItem,
  Input,
  message,
  Radio,
  RadioGroup,
  Select,
  Tooltip,
} from 'ant-design-vue';

import {
  renewRetryPlanAdd,
  renewRetryPlanInfo,
  renewRetryPlanUpdate,
} from '#/api/subscription/renew-retry-plan';
import { useBeforeCloseDiff } from '#/utils/popup';

import { DAY_MIN, getCycleRules } from './data';

const emit = defineEmits<{ reload: [] }>();

interface FormData {
  planId?: string;
  planName: string;
  mode: RetryMode;
  rules: RetryRuleFormItem[];
}

const cycleRules = getCycleRules();

function buildDefaultRules(): RetryRuleFormItem[] {
  return cycleRules.map((cycle) => ({
    interval: cycle.key,
    retryDeadlineDays: undefined,
    retryFrequencyMinutes: undefined,
  }));
}

const defaultValues: FormData = {
  planId: undefined,
  planName: '',
  mode: 'default',
  rules: buildDefaultRules(),
};

const isUpdate = ref(false);
const formData = ref<FormData>(cloneDeep(defaultValues));

const title = computed(() =>
  isUpdate.value
    ? $t('subscriptions.settings.editPlan')
    : $t('subscriptions.settings.addPlan'),
);

const formRules = ref<Record<string, RuleObject[]>>({
  planName: [
    {
      required: true,
      whitespace: true,
      message: $t('ui.formRules.required'),
    },
    { max: 64, message: $t('subscriptions.simulation.clockNameMax') },
  ],
});

const { validate, validateInfos, resetFields } = Form.useForm(
  formData,
  formRules,
);

const { onBeforeClose, markInitialized, resetInitialized } = useBeforeCloseDiff(
  {
    initializedGetter: () => JSON.stringify(formData.value),
    currentGetter: () => JSON.stringify(formData.value),
  },
);

function mergeRulesWithDefault(
  ruleList: RenewRetryRuleBo[],
): RetryRuleFormItem[] {
  return cycleRules.map((cycle) => {
    const existing = ruleList.find((r) => r.interval === cycle.key);
    return {
      interval: cycle.key,
      retryDeadlineDays: existing?.retryDeadlineDays,
      retryFrequencyMinutes: existing?.retryFrequencyMinutes,
    };
  });
}

const [BasicDrawer, drawerApi] = useVbenDrawer({
  onBeforeClose,
  onClosed: handleClosed,
  onConfirm: handleConfirm,
  onOpenChange: async (isOpen) => {
    if (!isOpen) return null;
    drawerApi.drawerLoading(true);

    const { planId } = drawerApi.getData() as { planId?: string };
    isUpdate.value = !!planId;
    if (planId) {
      const record = await renewRetryPlanInfo(planId);
      applyRecord(record);
    } else {
      formData.value = cloneDeep(defaultValues);
    }
    await markInitialized();
    drawerApi.drawerLoading(false);
  },
});

function applyRecord(record: RenewRetryPlanVo) {
  formData.value = {
    planId: record.planId,
    planName: record.planName ?? '',
    mode: record.mode,
    rules: mergeRulesWithDefault(record.ruleList ?? []),
  };
}

/**
 * 每行字段级校验：
 * 1. 同一行的"重试期限"和"重试频率"必须同填同空，半填时给空的那一格挂错误。
 * 2. 两者都填时，重试频率不得大于重试期限（与后端 retryFrequencyMinutes <= retryDeadlineDays * DAY_MIN 一致）。
 */
const rowErrors = computed(() => {
  const map: Record<
    string,
    { deadline?: string; frequency?: string }
  > = {};
  for (const rule of formData.value.rules) {
    const hasDeadline = rule.retryDeadlineDays != null;
    const hasFrequency = rule.retryFrequencyMinutes != null;
    if (hasDeadline !== hasFrequency) {
      map[rule.interval] = {
        deadline: hasDeadline
          ? undefined
          : $t('subscriptions.settings.retryDurationRequired'),
        frequency: hasFrequency
          ? undefined
          : $t('subscriptions.settings.retryFrequencyRequired'),
      };
      continue;
    }
    if (
      hasDeadline &&
      hasFrequency &&
      rule.retryFrequencyMinutes! > rule.retryDeadlineDays! * DAY_MIN
    ) {
      map[rule.interval] = {
        frequency: $t('subscriptions.settings.retryFrequencyExceedsDuration'),
      };
    }
  }
  return map;
});

type CompletedRule = RetryRuleFormItem & {
  retryDeadlineDays: number;
  retryFrequencyMinutes: number;
};

function isCompletedRule(r: RetryRuleFormItem): r is CompletedRule {
  return r.retryDeadlineDays != null && r.retryFrequencyMinutes != null;
}

function collectCustomRules(): RenewRetryRuleBo[] {
  return formData.value.rules.filter(isCompletedRule).map((r) => ({
    interval: r.interval,
    retryDeadlineDays: r.retryDeadlineDays,
    retryFrequencyMinutes: r.retryFrequencyMinutes,
  }));
}

function buildPayload(): RenewRetryPlanBo {
  const payload: RenewRetryPlanBo = {
    planId: formData.value.planId,
    planName: formData.value.planName.trim(),
    mode: formData.value.mode,
  };
  if (formData.value.mode === 'custom') {
    payload.ruleList = collectCustomRules();
  }
  return payload;
}

async function handleConfirm() {
  try {
    drawerApi.lock(true);
    await validate();

    if (formData.value.mode === 'custom') {
      if (Object.keys(rowErrors.value).length > 0) {
        return;
      }
      if (collectCustomRules().length === 0) {
        message.error($t('subscriptions.settings.customRulesRequired'));
        return;
      }
    }

    const payload = buildPayload();
    await (isUpdate.value
      ? renewRetryPlanUpdate(payload, true)
      : renewRetryPlanAdd(payload, true));

    message.success($t('ui.actionMessage.operationSuccess'));
    resetInitialized();
    emit('reload');
    drawerApi.close();
  } catch (error) {
    console.error(error);
  } finally {
    drawerApi.lock(false);
  }
}

async function handleClosed() {
  formData.value = cloneDeep(defaultValues);
  resetFields();
  resetInitialized();
}

watch(
  () => formData.value.mode,
  (mode) => {
    if (mode === 'default') {
      formData.value.rules = buildDefaultRules();
    }
  },
);

function getCycleLabel(key: string) {
  return $t(cycleRules.find((c) => c.key === key)!.label);
}

function getDurationOptions(key: string) {
  return cycleRules.find((c) => c.key === key)!.retryDurationOptions;
}

function getFrequencyOptions(key: string) {
  return cycleRules.find((c) => c.key === key)!.retryFrequencyOptions;
}
</script>

<template>
  <BasicDrawer :title="title" class="w-[560px]">
    <Form layout="vertical">
      <FormItem
        :label="$t('subscriptions.settings.planName')"
        v-bind="validateInfos.planName"
      >
        <Input
          v-model:value="formData.planName"
          :maxlength="64"
          :placeholder="$t('ui.formRules.required')"
        />
      </FormItem>

      <FormItem
        :label="$t('subscriptions.settings.selectRetryMode')"
        :required="true"
      >
        <div class="bg-muted border-border rounded-lg border px-5 py-4">
          <RadioGroup v-model:value="formData.mode" class="flex flex-col gap-1">
            <Radio value="default" class="py-2">
              <span class="text-foreground inline-flex items-center gap-1 text-sm">
                {{ $t('subscriptions.settings.defaultStrategy') }}
                <Tooltip
                  :title="$t('subscriptions.settings.defaultModeDesc')"
                >
                  <InfoCircleOutlined class="text-muted-foreground" />
                </Tooltip>
              </span>
            </Radio>
            <Radio value="custom" class="py-2">
              <span class="text-foreground text-sm">
                {{ $t('subscriptions.settings.customStrategy') }}
              </span>
            </Radio>
          </RadioGroup>

          <div
            v-if="formData.mode === 'default'"
            class="bg-card border-border text-muted-foreground mt-2 rounded-lg border p-4 text-[13px] leading-relaxed"
          >
            {{ $t('subscriptions.settings.defaultModeDesc') }}
          </div>

          <div
            v-if="formData.mode === 'custom'"
            class="bg-card border-border mt-2 rounded-lg border p-4"
          >
            <div class="text-muted-foreground mb-3 text-[13px]">
              {{ $t('subscriptions.settings.customTip') }}
            </div>
            <table class="retry-rules-table">
              <colgroup>
                <col style="width: 22%" />
                <col style="width: 39%" />
                <col style="width: 39%" />
              </colgroup>
              <thead>
                <tr>
                  <th>{{ $t('subscriptions.settings.cycleCol') }}</th>
                  <th>{{ $t('subscriptions.settings.retryDurationCol') }}</th>
                  <th>{{ $t('subscriptions.settings.retryFrequencyCol') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="rule in formData.rules" :key="rule.interval">
                  <td>{{ getCycleLabel(rule.interval) }}</td>
                  <td>
                    <Select
                      v-model:value="rule.retryDeadlineDays"
                      :options="getDurationOptions(rule.interval)"
                      :field-names="{ label: 'label', value: 'value' }"
                      :placeholder="$t('ui.formRules.selectRequired')"
                      :status="
                        rowErrors[rule.interval]?.deadline ? 'error' : ''
                      "
                      allow-clear
                      class="w-full"
                    />
                    <div class="retry-rules-table__error">
                      {{ rowErrors[rule.interval]?.deadline }}
                    </div>
                  </td>
                  <td>
                    <Select
                      v-model:value="rule.retryFrequencyMinutes"
                      :options="getFrequencyOptions(rule.interval)"
                      :field-names="{ label: 'label', value: 'value' }"
                      :placeholder="$t('ui.formRules.selectRequired')"
                      :status="
                        rowErrors[rule.interval]?.frequency ? 'error' : ''
                      "
                      allow-clear
                      class="w-full"
                    />
                    <div class="retry-rules-table__error">
                      {{ rowErrors[rule.interval]?.frequency }}
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </FormItem>
    </Form>
  </BasicDrawer>
</template>

<style scoped>
.retry-rules-table {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
}

.retry-rules-table th,
.retry-rules-table td {
  padding: 10px 8px;
  font-size: 13px;
  text-align: left;
}

.retry-rules-table th {
  font-weight: 500;
  color: hsl(var(--muted-foreground));
  border-bottom: 1px solid hsl(var(--border));
}

.retry-rules-table td {
  vertical-align: top;
}

.retry-rules-table tbody tr {
  border-bottom: 1px solid hsl(var(--border) / 60%);
}

.retry-rules-table tbody tr:last-child {
  border-bottom: none;
}

/* 周期列文本与同行 Select 顶部基线对齐 */
.retry-rules-table tbody td:first-child {
  padding-top: 16px;
}

/* 永远占位的错误文案行：消除报错出现/消失时的整行高度跳变 */
.retry-rules-table__error {
  min-height: 20px;
  margin-top: 4px;
  font-size: 12px;
  line-height: 20px;
  color: hsl(var(--destructive));
}
</style>
