<script setup lang="ts">
import type { Entity } from '#/api/system/tenant/model';

import { ref } from 'vue';
import { useRoute } from 'vue-router';

import { useVbenDrawer } from '@vben/common-ui';

import { merchantInfo, updateMerchantEntity } from '#/api/portal/merchant';

import { merchantEmitter } from './emitter';
import MerchantExtraForm from './merchant-extra-form.vue';

const merchantExtraFormRef = ref<InstanceType<typeof MerchantExtraForm>>();

const route = useRoute();
const merchantId = route.params.id as string;
const [Drawer, drawerApi] = useVbenDrawer({
  async onOpenChange(isOpen) {
    if (!isOpen) {
      return null;
    }
    drawerApi.drawerLoading(true);
    // 获取信息
    const resp = await merchantInfo(merchantId);
    console.log(resp);
    if (resp) {
      merchantExtraFormRef.value?.setFormData(resp.entity as Entity);
    }

    drawerApi.drawerLoading(false);
  },
  onConfirm: handleSubmit,
});

async function handleSubmit() {
  try {
    drawerApi.drawerLoading(true);
    const data = await merchantExtraFormRef.value?.validateForm();
    console.log(data);
    await updateMerchantEntity(data);
    drawerApi.close();
    merchantEmitter.emit('reload');
  } catch (error) {
    console.error(error);
  } finally {
    drawerApi.drawerLoading(false);
  }
}
</script>

<template>
  <Drawer :title="$t('settings.merchant.companyInfo')">
    <MerchantExtraForm ref="merchantExtraFormRef" :inset="true" />
  </Drawer>
</template>
