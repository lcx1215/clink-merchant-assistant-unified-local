<script setup lang="ts">
import type {
  ChangeEvent,
  ChangeEventHandler,
} from 'ant-design-vue/es/_util/EventInterface';
import type { RcFile } from 'ant-design-vue/es/vc-upload/interface';

import type { MailNotificationConfig } from './api/model';

import type { UploadResult } from '#/api';

import { ref } from 'vue';

import { useAccess } from '@vben/access';
import { $t } from '@vben/locales';
import { cloneDeep, cn, getPopupContainer } from '@vben/utils';

import { ExclamationCircleOutlined } from '@ant-design/icons-vue';
import { Card, Form, FormItem, Input, message, Popover } from 'ant-design-vue';
import { debounce } from 'lodash-es';
import { ColorPicker } from 'vue3-colorpicker';

import { z } from '#/adapter/form';
import { ImageUploadCropper } from '#/components/upload-cropper';

import { updateMailCustomizationConfig } from './api';

import 'vue3-colorpicker/style.css';

const emit = defineEmits<{ reload: [] }>();

const config = defineModel<MailNotificationConfig>('config', {
  required: true,
});

const lastSelectColor = ref('');
async function handleColorPanelVisible(isOpen: boolean) {
  if (isOpen) {
    lastSelectColor.value = config.value.customizationConfigVo.accentColor;
    return;
  }
  const cloneData = cloneDeep(config.value);

  if (lastSelectColor.value === cloneData.customizationConfigVo.accentColor) {
    console.warn(`颜色选择一致 跳过`);
    return;
  }

  // 设置为空
  if (cloneData.customizationConfigVo.logoOssId === 'default_mail_logo') {
    cloneData.customizationConfigVo.logoOssId = null;
  }
  const requestData = {
    mailNotificationConfigId: cloneData.mailNotificationConfigId,
    logoOssId: cloneData.customizationConfigVo.logoOssId,
    accentColor: cloneData.customizationConfigVo.accentColor,
    contactMerchantEmail: cloneData.customizationConfigVo.contactMerchantEmail,
  };
  await updateMailCustomizationConfig(requestData);
  emit('reload');

  message.success(
    $t('merchant.mail.customization.form.accentColorUpdateSuccess'),
  );
}

async function handleUploadSuccess(_file: RcFile, response: UploadResult) {
  const cloneData = cloneDeep(config.value);
  const requestData = {
    mailNotificationConfigId: cloneData.mailNotificationConfigId,
    logoOssId: response.ossId,
    accentColor: cloneData.customizationConfigVo.accentColor,
    contactMerchantEmail: cloneData.customizationConfigVo.contactMerchantEmail,
  };
  await updateMailCustomizationConfig(requestData);
  emit('reload');

  message.success($t('merchant.mail.customization.form.logoUpdateSuccess'));
}

const handleEmailChange: ChangeEventHandler = debounce(
  async (e: ChangeEvent) => {
    try {
      const value = e.target.value;
      // 校验 会抛出异常
      z.string().email().parse(value);
      console.log(`current email: ${value}`);

      const cloneData = cloneDeep(config.value);
      const requestData = {
        mailNotificationConfigId: cloneData.mailNotificationConfigId,
        logoOssId: cloneData.customizationConfigVo.logoOssId,
        accentColor: cloneData.customizationConfigVo.accentColor,
        contactMerchantEmail:
          cloneData.customizationConfigVo.contactMerchantEmail,
      };
      await updateMailCustomizationConfig(requestData);
      emit('reload');

      message.success(
        $t('merchant.mail.customization.form.updateEmailTip', {
          email: value,
        }),
      );
    } catch (error) {
      console.error(error);
    }
  },
  200,
);

const { hasAccessByCodes } = useAccess();
</script>

<template>
  <div class="flex flex-col">
    <div class="flex gap-2">
      <div :class="cn('bg-primary h-[50px] w-[4px]', 'rounded-full')"></div>
      <div class="flex flex-col">
        <span class="text-lg font-semibold">
          {{ $t('merchant.mail.customization.title') }}
        </span>
        <span class="text-sm text-gray-500">
          {{ $t('merchant.mail.customization.description') }}
        </span>
      </div>
    </div>
    <Card size="small" :bordered="false" class="mt-4">
      <Form
        :model="config.customizationConfigVo"
        class="relative"
        layout="vertical"
      >
        <div class="grid grid-cols-1">
          <FormItem label="Logo">
            <ImageUploadCropper
              :disabled="
                !hasAccessByCodes(['platform:mail_notification:update'])
              "
              v-model:value="config.customizationConfigVo.logoOssId!"
              cropper-mode="contain"
              :max-count="1"
              :extra-default="{
                default_mail_logo: config.customizationConfigVo.logoUrl,
              }"
              :data="{ UploadType: 'merchant_email_logo' }"
              @success="handleUploadSuccess"
            />
            <div
              class="animation-enter-x-from-right mb-2 text-[14px] text-red-500"
              v-if="!config.customizationConfigVo.logoOssId"
            >
              <ExclamationCircleOutlined />
              {{ $t('merchant.mail.customization.form.logoRequired') }}
            </div>
          </FormItem>

          <FormItem :label="$t('merchant.mail.customization.form.accentColor')">
            <Popover
              trigger="click"
              :get-popup-container="getPopupContainer"
              @open-change="handleColorPanelVisible"
            >
              <template #content>
                <div class="mb-2 ml-1 text-[rgba(50,54,57,0.45)]">
                  <ExclamationCircleOutlined />
                  {{ $t('merchant.mail.customization.form.accentColorTip') }}
                </div>
                <ColorPicker
                  :is-widget="true"
                  disable-alpha
                  format="hex"
                  v-model:pure-color="config.customizationConfigVo.accentColor"
                  disable-history
                />
              </template>

              <div
                id="accent-color"
                :class="
                  cn(
                    'flex items-center gap-2',
                    'w-fit border',
                    'rounded-[6px] px-2 py-1',
                    'cursor-pointer',
                    // 禁用的样式(无权限)
                    {
                      'pointer-events-none cursor-not-allowed opacity-60':
                        !hasAccessByCodes([
                          'platform:mail_notification:update',
                        ]),
                    },
                  )
                "
              >
                <div
                  :class="cn('h-[24px] w-[50px]')"
                  :style="{
                    background: config.customizationConfigVo.accentColor,
                  }"
                ></div>
                <span class="font-mono">
                  {{ config.customizationConfigVo.accentColor }}
                </span>
              </div>
            </Popover>
          </FormItem>

          <FormItem
            :label="$t('merchant.mail.customization.form.mail')"
            required
            name="contactMerchantEmail"
            :rules="[{ required: false, type: 'email' }]"
          >
            <Input
              v-model:value="config.customizationConfigVo.contactMerchantEmail"
              :placeholder="$t('ui.formRules.required')"
              @change="handleEmailChange"
            />

            <template #extra>
              {{ $t('merchant.mail.customization.form.mailTip1') }}
              <span class="font-medium text-red-500">
                {{ $t('merchant.mail.customization.form.mailTip2') }}
              </span>
            </template>
          </FormItem>
        </div>
      </Form>
    </Card>
  </div>
</template>

<style lang="scss">
// 不显示模式(hex rgba)切换按钮
html:has(#accent-color) {
  .vc-input-toggle {
    display: none;
  }
}
</style>

<style lang="scss" scoped>
@keyframes enter-x-from-right {
  0% {
    transform: translateX(100%);
    scale: 0.8;
  }

  100% {
    transform: translateX(0);
    scale: 1;
  }
}

.animation-enter-x-from-right {
  animation: enter-x-from-right 0.3s ease-in-out;
}
</style>
