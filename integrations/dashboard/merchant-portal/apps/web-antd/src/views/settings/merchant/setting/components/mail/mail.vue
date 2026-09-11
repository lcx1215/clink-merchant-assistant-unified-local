<script setup lang="ts">
import type { MailNotificationConfig } from './api/model';

import { onMounted, ref } from 'vue';

import { cn } from '@vben/utils';

import { Skeleton } from 'ant-design-vue';

import { getMerchantMailNotificationConfig } from './api';
import MailCustomization from './form.vue';
import MailNotifications from './notifications.vue';
import Tips from './tips.vue';

const mailConfig = ref<MailNotificationConfig | null>();

const customizationDisabled = ref(true);
async function loadData() {
  const resp = await getMerchantMailNotificationConfig();
  // 不存在ID  给默认ID处理
  if (!resp.customizationConfigVo.logoOssId) {
    resp.customizationConfigVo.logoOssId = 'default_mail_logo';
  }

  mailConfig.value = resp;
  // 没有邮件就禁用
  customizationDisabled.value =
    !resp.customizationConfigVo.contactMerchantEmail;
}
onMounted(loadData);
</script>

<template>
  <div :class="cn('mb-10 mt-4 flex gap-10')">
    <div :class="cn('flex-1', 'flex flex-col gap-10')">
      <template v-if="mailConfig">
        <MailCustomization v-model:config="mailConfig" @reload="loadData" />
        <MailNotifications
          v-model:config="mailConfig"
          :reload="loadData"
          :disabled="customizationDisabled"
        />
      </template>
      <Skeleton v-else active />
    </div>
    <Tips />
  </div>
</template>
