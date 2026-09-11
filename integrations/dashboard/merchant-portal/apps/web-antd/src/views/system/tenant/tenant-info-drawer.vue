<script setup lang="ts">
import type { Tenant } from '#/api/system/tenant/model';

import { computed, onMounted, ref, shallowRef } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';

import { subjectPlatformaList, tenantInfo } from '#/api/system/tenant';
import { DescriptionItem } from '#/components/common';
import { countryOptions } from '#/utils/country';
import { getDictOptions } from '#/utils/dict';

interface DrawerProps {
  record: Tenant;
}

const currentTenant = shallowRef<Tenant>();
const [BasicDrawer, drawerApi] = useVbenDrawer({
  title: '租户详情',
  class: 'w-[600px]',
  footer: false,
  async onOpenChange(isOpen) {
    if (!isOpen) {
      return null;
    }
    drawerApi.drawerLoading(true);

    const { record } = drawerApi.getData() as DrawerProps;
    const resp = await tenantInfo(record.tenantId);
    currentTenant.value = resp;

    drawerApi.drawerLoading(false);
  },
  onClosed() {
    currentTenant.value = undefined;
  },
});

const country = computed(() => {
  if (!currentTenant.value) {
    return '-';
  }
  const countryCode = currentTenant.value.entity?.countryCode;
  console.log(countryCode);
  return (
    countryOptions().find((item) => item.value === countryCode)?.label ??
    countryCode
  );
});

const options = ref<{ label: string; value: string }[]>([]);
onMounted(async () => {
  const resp = await subjectPlatformaList();
  options.value = (resp ?? []).map((item) => ({
    label: item.name,
    value: item.code,
  }));
});
const toLabel = computed(() => {
  if (!currentTenant.value) {
    return '-';
  }
  const { platformCode } = currentTenant.value;
  if (!platformCode) {
    return '-';
  }
  return (
    options.value.find((item) => item.value === platformCode)?.label ??
    platformCode
  );
});

const contractTypeOptions = getDictOptions(DictEnum.contract_type);
const contactType = computed(() => {
  if (!currentTenant.value) {
    return '-';
  }
  const contractType = currentTenant.value.entity?.contractType;
  return (
    contractTypeOptions.find((item) => item.value === contractType)?.label ??
    contractType
  );
});
</script>

<template>
  <BasicDrawer>
    <div v-if="currentTenant" class="flex flex-col">
      <DescriptionItem label="租户编号" :value="currentTenant.tenantId" />
      <DescriptionItem label="租户名称" :value="currentTenant.name" />
      <DescriptionItem label="签约主体" :value="toLabel" />
      <DescriptionItem label="合同类型" :value="contactType" />
      <template v-if="currentTenant.ownerInfo">
        <DescriptionItem
          label="负责人姓名"
          :value="currentTenant.ownerInfo.nickName"
        />
        <DescriptionItem
          label="负责人电话"
          :value="currentTenant.ownerInfo.phonenumber ?? '-'"
        />
        <DescriptionItem
          label="负责人邮箱"
          :value="currentTenant.ownerInfo.email"
        />
      </template>
      <DescriptionItem
        label="企业地址"
        :value="currentTenant.entity?.address || '-'"
      />
      <DescriptionItem
        label="企业代码"
        :value="currentTenant.entity?.licenseNumber ?? '-'"
      />
      <DescriptionItem
        label="企业税务号"
        :value="currentTenant.entity?.taxNumber ?? '-'"
      />
      <DescriptionItem
        label="企业介绍"
        :value="currentTenant.entity?.intro || '-'"
      />
      <DescriptionItem label="企业注册地区" :value="country" />
      <DescriptionItem
        label="官网"
        :value="currentTenant.entity?.domain || '-'"
      />
      <DescriptionItem
        label="备注"
        :value="currentTenant.entity?.remark || '-'"
      />
    </div>
  </BasicDrawer>
</template>
