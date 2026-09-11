<script setup lang="ts">
import type { FormInstance, Rule } from 'ant-design-vue/es/form';

import { ref } from 'vue';

import { $t } from '@vben/locales';

import { Form, FormItem, Input } from 'ant-design-vue';

const model = ref({
  routingStrategyName: '',
});

const rule: Rule[] = [
  {
    required: true,
    message: $t('ui.formRules.required'),
  },
];

const formInstance = ref<FormInstance>();

function setValues(value: string) {
  model.value.routingStrategyName = value;
}

defineExpose({
  formInstance,
  model,
  setValues,
});
</script>

<template>
  <div class="flex flex-col gap-4">
    <Form ref="formInstance" :model="model" layout="vertical">
      <FormItem
        :label="$t('merchant.strategy.routeName.name')"
        name="routingStrategyName"
        :rules="rule"
        class="mb-2"
      >
        <div class="flex items-center">
          <Input
            v-model:value="model.routingStrategyName"
            :placeholder="$t('ui.formRules.required')"
            :maxlength="30"
            :show-count="true"
            class="w-full rounded-md"
          />
        </div>
      </FormItem>
    </Form>
  </div>
</template>
