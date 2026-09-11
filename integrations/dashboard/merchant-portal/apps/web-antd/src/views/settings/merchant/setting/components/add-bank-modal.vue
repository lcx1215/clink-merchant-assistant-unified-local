<script setup lang="ts">
import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { Alert, Input, Select } from 'ant-design-vue';

import { useVbenForm } from '#/adapter/form';
import { modalSchema } from '#/views/balances/payouts/data';

const [BasicModal] = useVbenModal({
  title: 'Add Bank Account',
  class: '',
  fullscreenButton: false,
  async onOpenChange(isOpen) {
    if (!isOpen) {
      return null;
    }
  },
});

const [BasicForm, formApi] = useVbenForm({
  commonConfig: {
    componentProps: {
      class: 'w-full',
    },
  },
  layout: 'vertical',
  schema: modalSchema(() => formApi),
  showDefaultActions: false,
});
</script>

<template>
  <BasicModal>
    <Alert
      class="mb-[20px] mt-[8px]"
      :message="$t('balance.addBankAccountTip')"
    />
    <BasicForm>
      <template #holder="slotProps">
        <div class="flex w-full flex-col gap-[2px]">
          <Input
            v-bind="slotProps"
            :placeholder="$t('ui.formRules.required')"
          />
          <div class="text-[12px] leading-[17px] text-[#8A8F9E]">
            {{ $t('balance.accountHolderTip') }}
          </div>
        </div>
      </template>
      <template #branch="slotProps">
        <div class="flex w-full flex-col gap-[4px]">
          <Select
            v-bind="slotProps"
            :placeholder="$t('ui.formRules.selectRequired')"
          />
          <div class="flex items-center gap-[8px] text-[12px] leading-[17px]">
            <span class="text-[#8A8F9E]">
              {{ $t('balance.selectYourBranchTip') }}
            </span>
            <a
              class="text-primary flex cursor-pointer items-center"
              href="https://www.clinkbill.com/contact"
              target="_blank"
            >
              {{ $t('balance.contactSupport') }}
            </a>
          </div>
        </div>
      </template>
    </BasicForm>
  </BasicModal>
</template>
