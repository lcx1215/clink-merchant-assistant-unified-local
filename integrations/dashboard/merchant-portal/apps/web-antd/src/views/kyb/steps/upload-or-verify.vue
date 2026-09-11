<script setup lang="ts">
import { computed, ref } from 'vue';

import { message } from 'ant-design-vue';

import { $t } from '#/locales';
import { useKybStore } from '#/store/kyb';

import EnterpriseUpload from './components/enterprise-upload.vue';
import SumsubVerify from './components/sumsub-verify.vue';

const kyb = useKybStore();

const isIndividual = computed(() => kyb.accountType === 'personal');

const uploadRef = ref<InstanceType<typeof EnterpriseUpload>>();

// 页面大标题与顶部步骤导航保持一致：直接复用步骤 key（个人=身份验证 / 企业=文件上传）
const title = computed(() =>
  isIndividual.value ? $t('kyb.steps.verify') : $t('kyb.steps.files'),
);

async function validate() {
  // 个人开户：身份验证状态（Sumsub）不阻断流程，允许未通过也进入下一步
  if (isIndividual.value) {
    return true;
  }
  const ok = uploadRef.value?.validate() ?? false;
  if (!ok) {
    message.warning($t('kyb.validation.fixRequired'));
  }
  return ok;
}
function collect() {
  // 文件 / 验证状态已实时写入 store
}
defineExpose({ collect, validate });
</script>

<template>
  <div>
    <h2 class="text-foreground mb-6 text-xl font-bold">{{ title }}</h2>

    <SumsubVerify v-if="isIndividual" />
    <EnterpriseUpload v-else ref="uploadRef" />
  </div>
</template>
