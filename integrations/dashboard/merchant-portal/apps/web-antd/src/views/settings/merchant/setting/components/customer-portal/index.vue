<script setup lang="ts">
import type { FormInstance, Rule } from 'ant-design-vue/es/form';

import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';

import { LinkOutlined } from '@ant-design/icons-vue';
import { Card, Form, FormItem, Input, Modal, Switch } from 'ant-design-vue';
import { omit, pick } from 'lodash-es';

import { $t } from '#/locales';

import {
  getCustomerPortalInfoForMerchant,
  getCustomerPortalInfoForPlatform,
  insertCustomerPortalInfoForMerchant,
} from './api';
import CustomerPortalSkeleton from './customer-portal-skeleton.vue';

const route = useRoute();
const merchantId = route.params.id as string;

const isPlatform = computed(() => route.fullPath.includes('/platform'));
const initialized = ref(false);

async function loadData() {
  try {
    const resp = isPlatform.value
      ? await getCustomerPortalInfoForPlatform(merchantId)
      : await getCustomerPortalInfoForMerchant();
    const picked = pick(resp, [
      'businessInformationConfig',
      'customerPortalLink',
      'subscriptionManagementConfig',
    ]);
    const sub = picked.subscriptionManagementConfig;
    model.value = {
      ...picked,
      subscriptionManagementConfig: {
        ...sub,
        allowUpgrade: sub.allowUpgrade ?? true,
        allowDowngrade: sub.allowDowngrade ?? true,
      },
    };
  } catch (error) {
    console.error(error);
  } finally {
    initialized.value = true;
  }
}
onMounted(loadData);

const model = ref({
  customerPortalLink: '',
  businessInformationConfig: {
    businessName: '',
    redirectUrl: '',
    termsOfService: '',
    privacyPolicy: '',
    support: '',
    learnMore: '',
  },
  subscriptionManagementConfig: {
    allowPromotionCodes: false,
    allowUpgrade: true,
    allowDowngrade: true,
  },
});

const rules = reactive<{ [key: string]: Rule[] }>({
  customerPortalLink: [{ required: true, type: 'url' }],
  businessName: [{ required: false }],
  redirectUrl: [{ required: false, type: 'url' }],
  termsOfService: [{ required: false, type: 'url' }],
  privacyPolicy: [{ required: false, type: 'url' }],
  support: [{ required: false, type: 'url' }],
  learnMore: [{ required: false, type: 'url' }],
});

const formInstance = ref<FormInstance>();

async function handleSubmit() {
  const values = await formInstance.value?.validate();
  console.log('values', values);
  Modal.confirm({
    title: $t('pages.common.tip'),
    content: $t('settings.merchant.setting.accountDetails.saveConfirm'),
    onOk: async () => await submitLogic(values),
  });
}

async function submitLogic(values: any) {
  try {
    const data = omit(values, ['customerPortalLink']);
    await insertCustomerPortalInfoForMerchant(data);
    await loadData();
  } catch (error) {
    console.error(error);
  }
}
</script>

<template>
  <CustomerPortalSkeleton v-if="!initialized" />
  <div v-else class="flex flex-col">
    <Card size="small" :bordered="false">
      <template #title>
        <div class="flex flex-col">
          <span class="text-lg font-semibold">
            <LinkOutlined />
            <span class="ml-1">
              {{ $t('settings.merchant.setting.portal.portalLink') }}
            </span>
          </span>
          <span class="text-sm text-[#1a1a1a80]">
            {{ $t('settings.merchant.setting.portal.portalLinkTip') }}
          </span>
        </div>
      </template>

      <Form :model="model" :rules="rules">
        <FormItem name="customerPortalLink">
          <Input
            :disabled="true"
            v-model:value="model.customerPortalLink"
            :placeholder="$t('ui.formRules.required')"
          />
        </FormItem>
      </Form>
    </Card>

    <Card class="mt-6" size="small" :bordered="false">
      <template #title>
        <div class="flex flex-col">
          <span class="text-lg font-semibold">
            {{ $t('settings.merchant.setting.portal.section2title') }}
          </span>
          <span class="text-sm text-[#1a1a1a80]">
            {{ $t('settings.merchant.setting.portal.section2subtitle') }}
          </span>
        </div>
      </template>
      <Form class="mt-4" layout="vertical" :model="model" ref="formInstance">
        <div class="grid grid-cols-2 gap-x-6">
          <FormItem
            :name="['businessInformationConfig', 'businessName']"
            :label="$t('settings.merchant.setting.portal.name')"
            :rules="rules.businessName"
          >
            <Input
              v-model:value="model.businessInformationConfig.businessName"
              placeholder="Clink simplified billing"
              allow-clear
            />
          </FormItem>
          <FormItem
            :name="['businessInformationConfig', 'redirectUrl']"
            :label="$t('settings.merchant.setting.portal.redirectUrl')"
            :rules="rules.redirectUrl"
          >
            <template #extra>
              <span class="redirectUrl">
                {{ $t('settings.merchant.setting.portal.redirectUrlTip') }}
              </span>
            </template>
            <Input
              v-model:value="model.businessInformationConfig.redirectUrl"
              placeholder="https://example.com/account"
              allow-clear
            />
          </FormItem>
          <FormItem
            :name="['businessInformationConfig', 'termsOfService']"
            :label="$t('settings.merchant.setting.portal.terms')"
            :rules="rules.termsOfService"
          >
            <Input
              v-model:value="model.businessInformationConfig.termsOfService"
              :placeholder="
                $t('settings.merchant.setting.portal.termsPlaceholder')
              "
              allow-clear
            />
          </FormItem>
          <FormItem
            :name="['businessInformationConfig', 'privacyPolicy']"
            :label="$t('settings.merchant.setting.portal.privacy')"
            :rules="rules.privacyPolicy"
          >
            <Input
              v-model:value="model.businessInformationConfig.privacyPolicy"
              :placeholder="
                $t('settings.merchant.setting.portal.privacyPlaceholder')
              "
              allow-clear
            />
          </FormItem>

          <FormItem
            class="col-span-2"
            :name="['subscriptionManagementConfig', 'allowPromotionCodes']"
            :label="$t('settings.merchant.setting.portal.allowPromotionCodes')"
            :extra="
              $t('settings.merchant.setting.portal.allowPromotionCodesExtra')
            "
          >
            <Switch
              v-model:checked="
                model.subscriptionManagementConfig.allowPromotionCodes
              "
            />
          </FormItem>
          <FormItem
            class="col-span-2"
            :name="['subscriptionManagementConfig', 'allowUpgrade']"
            :label="$t('settings.merchant.setting.portal.allowUpgrade')"
            :extra="$t('settings.merchant.setting.portal.allowUpgradeExtra')"
          >
            <Switch
              v-model:checked="model.subscriptionManagementConfig.allowUpgrade"
            />
          </FormItem>
          <FormItem
            class="col-span-2"
            :name="['subscriptionManagementConfig', 'allowDowngrade']"
            :label="$t('settings.merchant.setting.portal.allowDowngrade')"
            :extra="$t('settings.merchant.setting.portal.allowDowngradeExtra')"
          >
            <Switch
              v-model:checked="
                model.subscriptionManagementConfig.allowDowngrade
              "
            />
          </FormItem>
        </div>
      </Form>
    </Card>

    <div class="mt-4 flex justify-end">
      <a-button :disabled="isPlatform" type="primary" @click="handleSubmit">
        {{ $t('settings.merchant.setting.accountDetails.save') }}
      </a-button>
    </div>
  </div>
</template>

<style lang="scss" scoped>
:deep(.ant-form-item-extra:has(.redirectUrl)) {
  margin-top: 4px;
}
</style>
