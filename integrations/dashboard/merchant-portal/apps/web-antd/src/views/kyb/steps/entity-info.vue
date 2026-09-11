<script setup lang="ts">
import { computed, onMounted } from 'vue';

import { useVbenForm } from '#/adapter/form';
import { $t } from '#/locales';
import { useKybStore } from '#/store/kyb';

import { companyEntitySchema, individualEntitySchema } from '../data';

const kyb = useKybStore();

const isIndividual = kyb.accountType === 'personal';

// 页面大标题与顶部步骤导航保持一致：直接复用步骤 key（个人 / 企业分支对应不同步骤名）
const title = computed(() =>
  isIndividual
    ? $t('kyb.steps.subjectIndividual')
    : $t('kyb.steps.subjectCompany'),
);

const [Form, formApi] = useVbenForm({
  layout: 'vertical',
  wrapperClass: 'grid-cols-2 gap-x-5',
  commonConfig: {
    componentProps: { class: 'w-full', allowClear: true },
  },
  schema: isIndividual ? individualEntitySchema() : companyEntitySchema(),
  showDefaultActions: false,
});

onMounted(() => {
  formApi.setValues(kyb.draft);
});

async function validate() {
  const { valid } = await formApi.validate();
  return valid;
}
async function collect() {
  kyb.patchDraft(await formApi.getValues());
}
defineExpose({ collect, validate });
</script>

<template>
  <div>
    <h2 class="text-foreground mb-6 text-xl font-bold">{{ title }}</h2>
    <Form />
  </div>
</template>
