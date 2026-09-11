<script setup lang="ts">
import { cn } from '@vben/utils';

import { Card } from 'ant-design-vue';
</script>

<template>
  <Card size="small" :bordered="false" class="h-fit">
    <div :class="cn('p-2 text-[#30343D]', 'flex flex-col', 'h-fit')">
      <span class="text-[14px] font-medium leading-[20px]">
        {{ $t('settings.merchant.setting.accountDetails.quickTips') }}
      </span>
      <ul class="list-disc border-b pb-[20px] pl-[20px] text-sm text-[#8A8F9E]">
        <li class="mt-[10px]">
          {{ $t('merchant.mail.tips.tip1') }}
        </li>
        <li class="mt-[10px]">
          {{ $t('merchant.mail.tips.tip2') }}
        </li>
        <li class="mt-[10px]">
          {{ $t('merchant.mail.tips.tip3') }}
        </li>
      </ul>
      <span class="mt-[20px] text-[14px] font-medium leading-[20px]">
        {{ $t('settings.merchant.setting.accountDetails.needHelp') }}
      </span>
      <div class="mt-[10px] flex items-center text-sm text-[#4B505D]">
        <span class="icon-[material-symbols--help-outline]"></span>
        <a class="ml-[6px]" href="https://docs.clinkbill.com" target="_blank">
          {{ $t('settings.merchant.setting.accountDetails.help1') }}
        </a>
      </div>
      <div class="mt-[10px] flex items-center text-sm text-[#4B505D]">
        <span class="icon-[ic--outline-email]"></span>
        <a
          class="ml-[6px]"
          href="https://www.clinkbill.com/contact"
          target="_blank"
        >
          {{ $t('settings.merchant.setting.accountDetails.help2') }}
        </a>
      </div>
    </div>
  </Card>
</template>
