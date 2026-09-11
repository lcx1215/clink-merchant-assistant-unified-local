<script setup lang="ts">
import type { MerchantRow } from './model';

import { ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { Image } from 'ant-design-vue';

// 默认Logo
import defaultMerchantLogo from '#/assets/store.png';
import { renderDict } from '#/utils/render';

import DescriptionItem from './description-item.vue';

const merchant = ref<MerchantRow>();
const [BasicDrawer, drawerApi] = useVbenDrawer({
  class: 'w-[600px]',
  title: $t('settings.merchant.details'),
  footer: false,
  onOpenChange: async (isOpen) => {
    if (!isOpen) {
      return null;
    }
    drawerApi.drawerLoading(true);

    const { record } = drawerApi.getData() as { record: MerchantRow };
    merchant.value = record;

    drawerApi.drawerLoading(false);
  },
  onClosed() {
    merchant.value = undefined;
  },
});
</script>

<template>
  <BasicDrawer>
    <div v-if="merchant" id="merchant-descriptions" class="flex flex-col">
      <DescriptionItem
        :label="$t('settings.merchant.id')"
        :value="merchant.merchantId"
      />
      <DescriptionItem label="Logo">
        <template #content>
          <Image
            :src="merchant.logoUrl ?? defaultMerchantLogo"
            :width="40"
            @click.stop=""
          />
        </template>
      </DescriptionItem>
      <DescriptionItem
        :label="$t('settings.merchant.name')"
        :value="merchant.merchantName"
      />
      <DescriptionItem
        :label="$t('settings.merchant.contact')"
        :value="merchant.contactInfo?.nickName || '-'"
      />
      <DescriptionItem
        :label="$t('settings.merchant.phone')"
        :value="merchant.contactInfo?.phonenumber || '-'"
      />
      <DescriptionItem
        :label="$t('settings.merchant.email')"
        :value="merchant.contactInfo?.email || '-'"
      />
      <DescriptionItem
        :label="$t('settings.merchant.timezone')"
        :value="merchant.timezone || '-'"
      />
      <DescriptionItem :label="$t('pages.common.status')">
        <template #content>
          <component
            :is="renderDict(merchant.status, DictEnum.sys_merchant_status)"
          />
        </template>
      </DescriptionItem>
      <DescriptionItem
        :label="$t('settings.merchant.createTime')"
        :value="merchant.createTime"
      />
      <DescriptionItem
        :label="$t('settings.merchant.updateTime')"
        :value="merchant.updateTime"
      />
      <DescriptionItem
        :label="$t('settings.merchant.updateBy')"
        :value="merchant.updateBy"
      />
      <DescriptionItem
        :label="$t('settings.merchant.note')"
        :value="merchant.remark ?? '-'"
      />
    </div>
  </BasicDrawer>
</template>
