<script setup lang="ts">
import type {
  MailNotificationConfig,
  MerchantScenarioMailSetting,
  ScenarioMailSetting,
} from './api/model';

import { onMounted, ref } from 'vue';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';
import { cloneDeep, cn } from '@vben/utils';

import { Alert, Card, message, Spin } from 'ant-design-vue';
import { isFunction, pick } from 'lodash-es';

import { dictDataInfo } from '#/api/system/dict/dict-data';

import {
  updateMailNotificationConfig,
  updateMerchantMailNotificationConfig,
} from './api';
import MailItem from './mail-item.vue';

interface Props {
  reload?: () => Promise<void>;
  disabled?: boolean;
}

interface RequiredFields<T extends string> {
  field: T;
  title: string;
  desc?: string;
}

const props = defineProps<Props>();

const config = defineModel<MailNotificationConfig>('config', {
  required: true,
});

const loading = ref(false);
const customerRequiredFields = ref<RequiredFields<keyof ScenarioMailSetting>[]>(
  [],
);
const merchantRequiredFields = ref<
  RequiredFields<keyof MerchantScenarioMailSetting>[]
>([]);

const merchantRequiredFieldFallbacks: RequiredFields<
  keyof MerchantScenarioMailSetting
>[] = [
  {
    field: 'paySuccessNotifyFlag',
    title: $t('merchant.mail.merchantNotifications.paymentSuccessNotify'),
    desc: $t('merchant.mail.merchantNotifications.paymentSuccessNotifyDesc'),
  },
  {
    field: 'disputeNotifyFlag',
    title: $t('merchant.mail.merchantNotifications.disputeNotify'),
    desc: $t('merchant.mail.merchantNotifications.disputeNotifyDesc'),
  },
];

function normalizeMerchantRequiredFields(
  fields: RequiredFields<keyof MerchantScenarioMailSetting>[],
) {
  const fieldMap = new Map<
    keyof MerchantScenarioMailSetting,
    RequiredFields<keyof MerchantScenarioMailSetting>
  >();
  merchantRequiredFieldFallbacks.forEach((item) =>
    fieldMap.set(item.field, item),
  );
  fields.forEach((item) => fieldMap.set(item.field, item));
  return [...fieldMap.values()];
}

function fillMerchantScenarioMailSettingsDefaults() {
  // 新商户通知字段在灰度期间可能还未由旧配置返回，前端按后端默认开启补齐。
  merchantRequiredFieldFallbacks.forEach(({ field }) => {
    if (config.value.merchantScenarioMailSettings[field] == null) {
      config.value.merchantScenarioMailSettings[field] = true;
    }
  });
}

type CustomerSwitchKey = 'globalSwitch' | keyof ScenarioMailSetting;
async function handleCustomerSwitch(
  checked: boolean,
  field: CustomerSwitchKey,
) {
  const cloneData = cloneDeep(config.value);

  if (field === 'globalSwitch') {
    // 最外层开关
    cloneData.globalSwitch = checked;
    // 内层全部设置
    customerRequiredFields.value.forEach(({ field: key }) => {
      Reflect.set(cloneData.scenarioMailSettings, key, checked);
    });
  } else {
    // 场景开关
    cloneData.scenarioMailSettings[field as keyof ScenarioMailSetting] =
      checked;
    // 如果全部关闭 则最外层设置关闭
    const includeTrue = Object.values(cloneData.scenarioMailSettings).includes(
      true,
    );
    if (!includeTrue) {
      cloneData.globalSwitch = false;
    }
  }

  // 只取字典里存在的字段
  cloneData.scenarioMailSettings = pick(
    cloneData.scenarioMailSettings,
    customerRequiredFields.value.map((f) => f.field),
  );

  try {
    loading.value = true;

    const requestData = {
      mailNotificationConfigId: cloneData.mailNotificationConfigId,
      globalSwitch: cloneData.globalSwitch,
      scenarioMailSettings: cloneData.scenarioMailSettings,
    };
    await updateMailNotificationConfig(requestData);
    if (isFunction(props.reload)) {
      await props.reload();
    }
  } catch (error) {
    console.error(error);
  } finally {
    loading.value = false;
  }
}

type MerchantSwitchKey =
  | 'merchantGlobalSwitch'
  | keyof MerchantScenarioMailSetting;
async function handleMerchantSwitch(
  checked: boolean,
  field: MerchantSwitchKey,
) {
  const cloneData = cloneDeep(config.value);

  if (field === 'merchantGlobalSwitch') {
    // 商户通知最外层开关
    cloneData.merchantGlobalSwitch = checked;
    // 内层全部设置
    merchantRequiredFields.value.forEach(({ field: key }) => {
      Reflect.set(cloneData.merchantScenarioMailSettings, key, checked);
    });
  } else {
    // 商户场景开关
    cloneData.merchantScenarioMailSettings[
      field as keyof MerchantScenarioMailSetting
    ] = checked;
    // 如果全部关闭 则最外层设置关闭
    const includeTrue = Object.values(
      cloneData.merchantScenarioMailSettings,
    ).includes(true);
    if (!includeTrue) {
      cloneData.merchantGlobalSwitch = false;
    }
  }

  // 只取字典里存在的字段
  cloneData.merchantScenarioMailSettings = pick(
    cloneData.merchantScenarioMailSettings,
    merchantRequiredFields.value.map((f) => f.field),
  );

  try {
    loading.value = true;

    const requestData = {
      mailNotificationConfigId: cloneData.mailNotificationConfigId,
      merchantGlobalSwitch: cloneData.merchantGlobalSwitch,
      merchantScenarioMailSettings: cloneData.merchantScenarioMailSettings,
    };
    const updateResult =
      await updateMerchantMailNotificationConfig(requestData);
    if (updateResult === false) {
      message.error($t('merchant.mail.merchantNotifications.updateFailed'));
      return;
    }
    message.success($t('http.operationSuccess'));
    if (isFunction(props.reload)) {
      await props.reload();
    }
  } catch (error) {
    console.error(error);
  } finally {
    loading.value = false;
  }
}

/**
 * 从字典获取字段
 */
onMounted(async () => {
  loading.value = true;

  const [customerResp, merchantResp] = await Promise.allSettled([
    dictDataInfo(DictEnum.send_email_switch_display_config),
    dictDataInfo(DictEnum.merchant_email_switch_display_config),
  ]);

  customerRequiredFields.value =
    customerResp.status === 'fulfilled'
      ? customerResp.value.map((item) => ({
          field: item.dictValue as keyof ScenarioMailSetting,
          title: item.dictLabel,
          desc: item.remark || undefined,
        }))
      : [];

  merchantRequiredFields.value =
    merchantResp.status === 'fulfilled'
      ? normalizeMerchantRequiredFields(
          merchantResp.value.map((item) => ({
            field: item.dictValue as keyof MerchantScenarioMailSetting,
            title: item.dictLabel,
            desc: item.remark || undefined,
          })),
        )
      : merchantRequiredFieldFallbacks;

  fillMerchantScenarioMailSettingsDefaults();

  loading.value = false;
});
</script>

<template>
  <Spin :spinning="loading">
    <div class="flex flex-col">
      <div class="flex gap-2">
        <div :class="cn('bg-primary h-[50px] w-[4px]', 'rounded-full')"></div>
        <div class="flex flex-col">
          <span class="text-lg font-semibold">
            {{ $t('merchant.mail.notifications.title') }}
          </span>
          <span class="text-sm text-gray-500">
            {{ $t('merchant.mail.notifications.description') }}
          </span>
        </div>
      </div>

      <Card size="small" :bordered="false" class="mt-4">
        <div :class="cn('flex flex-col')">
          <Alert
            v-if="disabled"
            class="mb-4"
            type="warning"
            :show-icon="true"
            :message="$t('merchant.mail.notifications.emailRequired')"
            :description="$t('merchant.mail.notifications.emailRequiredDesc')"
          />

          <MailItem
            class="bg-primary/10 rounded-[6px] border"
            v-model:enable="config.globalSwitch"
            :title="$t('merchant.mail.notifications.enableAutomations')"
            :change-event="
              (checked) => handleCustomerSwitch(checked, 'globalSwitch')
            "
            :disabled="disabled"
          />

          <div
            :class="
              cn(
                'flex flex-col',
                {
                  'max-h-[9999px]': config.globalSwitch,
                  'max-h-0': !config.globalSwitch,
                },
                'overflow-hidden transition-all duration-300',
              )
            "
          >
            <MailItem
              v-for="{ field, title, desc } in customerRequiredFields"
              :key="field"
              v-model:enable="config.scenarioMailSettings[field]"
              :title="title"
              :sub-title="desc"
              :change-event="(checked) => handleCustomerSwitch(checked, field)"
              :disabled="disabled"
            />
          </div>
        </div>
      </Card>

      <div :class="cn('mt-[60px]', 'flex flex-col')">
        <div class="flex gap-2">
          <div :class="cn('bg-primary h-[50px] w-[4px]', 'rounded-full')"></div>
          <div class="flex flex-col">
            <div class="flex items-center gap-2">
              <span class="text-lg font-semibold">
                {{ $t('merchant.mail.merchantNotifications.title') }}
              </span>
              <span
                :class="
                  cn(
                    'rounded-full bg-[#FFECDD] px-2 py-[1px]',
                    'text-primary text-xs font-semibold',
                  )
                "
              >
                {{ $t('merchant.mail.merchantNotifications.new') }}
              </span>
            </div>
            <span class="text-sm text-gray-500">
              {{ $t('merchant.mail.merchantNotifications.description') }}
            </span>
          </div>
        </div>

        <Card size="small" :bordered="false" class="mt-4">
          <div :class="cn('flex flex-col')">
            <MailItem
              class="bg-primary/10 rounded-[6px] border"
              v-model:enable="config.merchantGlobalSwitch"
              :title="
                $t('merchant.mail.merchantNotifications.enableAutomations')
              "
              :change-event="
                (checked) =>
                  handleMerchantSwitch(checked, 'merchantGlobalSwitch')
              "
            />

            <div
              :class="
                cn(
                  'flex flex-col',
                  {
                    'max-h-[9999px]': config.merchantGlobalSwitch,
                    'max-h-0': !config.merchantGlobalSwitch,
                  },
                  'overflow-hidden transition-all duration-300',
                )
              "
            >
              <MailItem
                v-for="{ field, title, desc } in merchantRequiredFields"
                :key="field"
                v-model:enable="config.merchantScenarioMailSettings[field]"
                :title="title"
                :sub-title="desc"
                :change-event="
                  (checked) => handleMerchantSwitch(checked, field)
                "
              />
            </div>
          </div>
        </Card>
      </div>
    </div>
  </Spin>
</template>

<style lang="scss" scoped>
:deep(.ant-alert-with-description) {
  padding-block: 16px;
  padding-inline: 12px;
}
</style>
