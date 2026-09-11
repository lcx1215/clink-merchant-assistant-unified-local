<script setup lang="ts">
import type { AuditType } from '#/api/settings/audit/model';

import { ref } from 'vue';

import { Page } from '@vben/common-ui';

import { TabPane, Tabs } from 'ant-design-vue';

import LoginLog from './audit/login-log/index.vue';
import OperLog from './audit/operlog/index.vue';

withDefaults(
  defineProps<{
    type?: AuditType;
  }>(),
  {
    type: 'system',
  },
);

const activeTab = ref('operation');
</script>

<template>
  <Page>
    <Tabs v-model:active-key="activeTab" class="audit-tabs">
      <TabPane key="operation" :tab="$t('settings.audit.operationLogs')">
        <OperLog :type="type" />
      </TabPane>
      <TabPane key="login" :tab="$t('settings.audit.loginLogs')">
        <LoginLog :type="type" />
      </TabPane>
    </Tabs>
  </Page>
</template>

<style scoped>
.audit-tabs :deep(.ant-tabs-nav) {
  padding: 0 16px;
  padding-bottom: 8px;
  margin-bottom: 16px;
  background-color: white;
}
</style>
