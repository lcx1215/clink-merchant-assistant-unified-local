<script setup lang="ts">
import type { FormInstance, Rule } from 'ant-design-vue/es/form';

import { ref } from 'vue';

import { $t } from '@vben/locales';

import { Form, FormItem, Select } from 'ant-design-vue';

interface Props {
  options: { label: string; value: string }[];
}

defineProps<Props>();

const model = ref({
  priority: undefined as string | undefined,
});

const rule: Rule[] = [
  {
    required: true,
    message: $t('ui.formRules.required'),
    pattern: /^\d*$/,
  },
];

const formInstance = ref<FormInstance>();

const unchangedValue = ref('');
function setValues(value: string) {
  model.value.priority = value;
  unchangedValue.value = value;
}

defineExpose({
  formInstance,
  model,
  setValues,
});

const MIN_VALUE = 0;
const MAX_VALUE = 255;
</script>

<template>
  <div class="flex flex-col gap-4">
    <Form ref="formInstance" :model="model" layout="vertical">
      <FormItem
        :label="$t('merchant.strategy.priority.priority')"
        name="priority"
        :rules="rule"
        class="mb-2"
      >
        <div class="flex items-center">
          <Select
            v-model:value="model.priority"
            :placeholder="$t('ui.formRules.selectRequired')"
            :options="options"
            class="w-full rounded-md"
          />
        </div>
        <template #extra>
          <div class="mt-1 flex flex-col">
            <span class="font-medium" v-if="unchangedValue !== model.priority">
              {{
                $t(
                  unchangedValue > (model.priority ?? 0)
                    ? 'merchant.strategy.priority.beforeTip'
                    : 'merchant.strategy.priority.afterTip',
                )
              }}
            </span>

            <span>
              {{ $t('merchant.strategy.priority.priorityTip') }}
              {{ MIN_VALUE }} - {{ MAX_VALUE }}
            </span>
          </div>
        </template>
      </FormItem>
    </Form>
  </div>
</template>
