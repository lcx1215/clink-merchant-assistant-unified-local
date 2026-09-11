<script setup lang="ts">
import { useVbenDrawer } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { Alert, Input, Select } from 'ant-design-vue';

import { useVbenForm } from '#/adapter/form';

import { drawerSchema } from './data';

const [BasicDrawer, drawerApi] = useVbenDrawer({
  title: 'Withdraw',
  async onOpenChange(isOpen) {
    if (!isOpen) {
      return null;
    }
    drawerApi.drawerLoading(true);

    await formApi.setValues({
      amount: 100,
      currency: 'CNY',
    });

    drawerApi.drawerLoading(false);
  },
});

const [BasicForm, formApi] = useVbenForm({
  commonConfig: {
    componentProps: {
      class: 'w-full',
    },
  },
  layout: 'vertical',
  schema: drawerSchema(),
  showDefaultActions: false,
});

function handleUpdateCurrency(value: any) {
  formApi.setFieldValue('currency', value);
}
</script>

<template>
  <BasicDrawer>
    <div class="flex flex-col">
      <Alert class="my-4" type="warning">
        <template #message>
          <div class="text-[14px] leading-[22px]">
            {{ $t('balance.withDrawTip') }}
            <span
              class="text-primary cursor-pointer text-[14px] font-medium leading-[14px]"
            >
              {{ $t('balance.learnMore') }}
            </span>
          </div>
        </template>
      </Alert>
      <BasicForm>
        <template #amount="slotProps">
          <div class="flex flex-col">
            <Input
              v-bind="slotProps"
              :placeholder="$t('ui.formRules.required')"
            >
              <template #addonAfter>
                <Select
                  :value="formApi.form.values.currency"
                  @select="handleUpdateCurrency"
                  class="w-[150px]"
                />
              </template>
            </Input>
            <div>
              {{ slotProps }}
            </div>
          </div>
        </template>
      </BasicForm>
    </div>
  </BasicDrawer>
</template>
