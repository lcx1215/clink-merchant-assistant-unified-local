<script setup lang="ts">
import type { FormInstance, RuleObject } from 'ant-design-vue/es/form';

import type { StandardKey } from '#/api/portal/apikey/model';

import { ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';
import { getPopupContainer } from '@vben/utils';

import { Alert, Form, FormItem, Select } from 'ant-design-vue';
import { cloneDeep } from 'lodash-es';

import { rollApiKey, standardApikeyInfo } from '#/api/portal/apikey';
import { LocalTimeTooltip } from '#/components/common';
import { useCopy } from '#/utils/hooks';

import { rollOptions } from './data';
import { downloadAndAlertKey } from './helper';

const emit = defineEmits<{ reload: [] }>();

const defaultData: StandardKey = {
  apikeyId: '',
  keyValue: '',
  updateTime: '',
  expiryTime: '',
  keyType: '',
  permissions: '',
  effectiveTime: '',
  recentUsageTime: '',
  viewFlag: '',
  ipWhitelist: '',
  createTime: '',
  status: '',
};

const data = ref<StandardKey>(cloneDeep(defaultData));

const [BasicModal, modalApi] = useVbenModal({
  title: $t('developer.rollKey'),
  class: 'roll-api-keys-modal',
  fullscreenButton: false,
  confirmText: $t('developer.rollKey'),
  onClosed: handleCancel,
  onConfirm: handleSubmit,
  async onOpenChange(isOpen) {
    if (!isOpen) {
      return null;
    }
    modalApi.modalLoading(true);

    const { id } = modalApi.getData() as { id: string };
    const resp = await standardApikeyInfo(id);
    data.value = resp;
    data.value.expiryTime = null;

    modalApi.modalLoading(false);
  },
});

function handleCancel() {
  modalApi.close();
  data.value = cloneDeep(defaultData);
}

const rules: { [key: string]: RuleObject } = {
  expiryTime: {
    required: true,
    message: $t('developer.expireRequired'),
    trigger: 'blur',
  },
};
const formInstance = ref<FormInstance>();
const { copyText } = useCopy();
async function handleSubmit() {
  try {
    modalApi.modalLoading(true);
    await formInstance.value?.validate();
    // 失效时间option
    const validityPeriod = data.value.expiryTime!;
    const apiKeyId = data.value.apikeyId;
    const resp = await rollApiKey(apiKeyId, validityPeriod);

    // 只有SK才下载
    if (resp.keyType === 'SK') {
      // 下载 & 弹窗
      downloadAndAlertKey({
        keyContent: resp.keyValue,
        onCopy: () => {
          copyText(resp.keyValue);
        },
      });
    }

    emit('reload');
    handleCancel();
  } catch (error) {
    console.error(error);
  } finally {
    modalApi.modalLoading(false);
  }
}
</script>

<template>
  <BasicModal>
    <div v-if="data.apikeyId" class="flex flex-col gap-2">
      <Alert
        :message="$t('developer.rollTip')"
        :show-icon="false"
        type="error"
      />
      <Form
        ref="formInstance"
        :label-col="{ span: 6 }"
        :model="data"
        :rules="rules"
        label-align="left"
      >
        <FormItem :label="$t('developer.secretKey')">
          <span class="break-all">{{ data.keyValue }}</span>
        </FormItem>
        <FormItem :label="$t('developer.lastUsed')">
          <LocalTimeTooltip :value="data.updateTime ?? '-'" />
        </FormItem>
        <FormItem :label="$t('developer.expiryTime')" name="expiryTime">
          <Select
            v-model:value="data.expiryTime!"
            :get-popup-container="getPopupContainer"
            :options="rollOptions()"
            allow-clear
            class="w-full"
            :placeholder="$t('ui.formRules.selectRequired')"
          />
          <div class="mt-2 text-sm text-gray-500">
            {{ $t('developer.expireTip') }}
          </div>
        </FormItem>
      </Form>
    </div>
  </BasicModal>
</template>

<style lang="scss">
.roll-api-keys-modal {
  // 确认按钮的样式
  button[variant='ghost'] + button {
    @apply bg-red-500;

    &:hover {
      @apply bg-red-400;
    }
  }
}
</style>
