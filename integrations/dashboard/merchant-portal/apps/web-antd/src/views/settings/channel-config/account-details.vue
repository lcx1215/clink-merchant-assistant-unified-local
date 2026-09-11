<script setup lang="ts">
import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { CopyOutlined } from '@ant-design/icons-vue';
import { Form, FormItem, Input, Select, Textarea } from 'ant-design-vue';

import { ImageUploadCropper } from '#/components/upload-cropper';
</script>

<template>
  <div class="flex gap-[28px]">
    <Form class="flex-1" layout="vertical">
      <div class="flex gap-[32px]">
        <FormItem label="Logo">
          <ImageUploadCropper
            class="relative"
            help-message-class="max-w-[500px]"
          />
        </FormItem>
        <div class="flex flex-1 flex-col">
          <FormItem class="flex-1" label="Merchant Name">
            <Input :placeholder="$t('ui.formRules.required')" />
          </FormItem>
          <FormItem class="flex-1" label="Merchant ID">
            <Input disabled :placeholder="$t('ui.formRules.required')">
              <template #addonAfter>
                <CopyOutlined class="cursor-pointer" />
              </template>
            </Input>
          </FormItem>
        </div>
      </div>
      <div class="grid grid-cols-3 gap-[24px]">
        <FormItem label="Contact">
          <Select :placeholder="$t('ui.formRules.selectRequired')" />
        </FormItem>
        <FormItem label="Email">
          <Input :placeholder="$t('ui.formRules.required')" />
        </FormItem>
        <FormItem label="Phone">
          <Input :placeholder="$t('ui.formRules.required')" />
        </FormItem>
      </div>
      <div class="grid-col-2 grid">
        <FormItem label="Country">
          <Select :placeholder="$t('ui.formRules.selectRequired')" />
        </FormItem>
        <FormItem label="Timezone">
          <Select :placeholder="$t('ui.formRules.selectRequired')" />
        </FormItem>
      </div>
      <FormItem label="Remark">
        <Textarea :placeholder="$t('ui.formRules.required')" />
      </FormItem>
      <FormItem>
        <div class="flex items-center justify-end gap-3">
          <a-button>
            {{ $t('settings.merchant.setting.accountDetails.cancel') }}
          </a-button>
          <a-button type="primary">
            {{ $t('settings.merchant.setting.accountDetails.save') }}
          </a-button>
        </div>
      </FormItem>
    </Form>
    <div
      :class="
        cn(
          'rounded-[6px] border-[#E7EBF3] bg-[#F9F9FA]',
          'p-[20px] text-[#30343D]',
          'flex flex-col',
          'h-fit',
        )
      "
    >
      <span class="text-[14px] font-medium leading-[20px]">
        {{ $t('settings.merchant.setting.accountDetails.quickTips') }}
      </span>
      <ul class="list-disc border-b pb-[20px] pl-[20px] text-sm text-[#8A8F9E]">
        <li class="mt-[10px]">
          {{ $t('settings.merchant.setting.accountDetails.tip1') }}
        </li>
        <li class="mt-[10px]">
          {{ $t('settings.merchant.setting.accountDetails.tip2') }}
        </li>
        <li class="mt-[10px]">
          {{ $t('settings.merchant.setting.accountDetails.tip3') }}
        </li>
      </ul>
      <span class="mt-[20px] text-[14px] font-medium leading-[20px]">
        {{ $t('settings.merchant.setting.accountDetails.needHelp') }}
      </span>
      <div class="mt-[10px] flex items-center text-sm text-[#4B505D]">
        <span class="icon-[material-symbols--help-outline]"></span>
        <a class="ml-[6px]">
          {{ $t('settings.merchant.setting.accountDetails.help1') }}
        </a>
      </div>
      <div class="mt-[10px] flex items-center text-sm text-[#4B505D]">
        <span class="icon-[ic--outline-email]"></span>
        <a class="ml-[6px]">
          {{ $t('settings.merchant.setting.accountDetails.help2') }}
        </a>
      </div>
    </div>
  </div>
</template>
