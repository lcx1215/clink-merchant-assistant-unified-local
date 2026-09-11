<script setup lang="ts">
import type { Entity } from '#/api/system/tenant/model';

import { computed } from 'vue';

import { useAccess } from '@vben/access';
import { useVbenDrawer, useVbenModal } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { Descriptions, DescriptionsItem } from 'ant-design-vue';

import { countryOptions, flagUrl } from '#/utils/country';
import { getDictOptions } from '#/utils/dict';

import companyFileModal from './company-file-modal.vue';
import merchantExtraFormDrawer from './merchant-extra-form-drawer.vue';

interface Props {
  entity: Entity;
}

const props = defineProps<Props>();

const country = computed(() => {
  if (!props.entity.countryCode) {
    return '-';
  }
  const countryCode = props.entity.countryCode;
  return (
    countryOptions().find((item) => item.value === countryCode)?.label ??
    countryCode
  );
});

const options = getDictOptions(DictEnum.contract_type);
const contractType = computed(() => {
  if (!props.entity.contractType) {
    return '-';
  }
  const contractTypeItem = options.find(
    (item) => item.value === props.entity.contractType,
  );
  return contractTypeItem?.label ?? props.entity.contractType;
});

const [CompanyFileModal, companyFileModalApi] = useVbenModal({
  connectedComponent: companyFileModal,
});

function handleOpen() {
  companyFileModalApi
    .setData({
      extInfo: props.entity.extInfo,
    })
    .open();
}

const { hasAccessByCodes } = useAccess();
const [MerchantExtraFormDrawer, merchantExtraFormDrawerApi] = useVbenDrawer({
  connectedComponent: merchantExtraFormDrawer,
});
function handleEdit() {
  if (!hasAccessByCodes(['system:entity:update'])) {
    console.warn('没有 system:entity:update 权限');
    return;
  }
  merchantExtraFormDrawerApi.setData({}).open();
}
</script>

<template>
  <div>
    <Descriptions
      :title="$t('settings.merchant.companyInfo')"
      size="small"
      :column="1"
      :label-style="{ width: '200px' }"
      :bordered="true"
    >
      <template #extra>
        <div class="flex items-center gap-2">
          <a-button @click="handleOpen">
            {{ $t('settings.company.files') }}
          </a-button>
          <a-button
            v-access:code="['system:entity:update']"
            @click="handleEdit"
          >
            {{ $t('pages.common.edit') }}
          </a-button>
        </div>
      </template>

      <DescriptionsItem :label="$t('settings.merchant.contractType')">
        {{ contractType ?? '-' }}
      </DescriptionsItem>

      <DescriptionsItem :label="$t('settings.merchant.companyName')">
        {{ entity.entityName }}
      </DescriptionsItem>

      <DescriptionsItem :label="$t('settings.merchant.companyAddress')">
        {{ entity.address }}
      </DescriptionsItem>

      <DescriptionsItem :label="$t('settings.merchant.companyCode')">
        {{ entity.licenseNumber }}
      </DescriptionsItem>

      <DescriptionsItem :label="$t('settings.merchant.companyTaxId')">
        {{ entity.taxNumber }}
      </DescriptionsItem>

      <DescriptionsItem :label="$t('settings.merchant.companyIntro')">
        {{ entity.intro }}
      </DescriptionsItem>

      <DescriptionsItem :label="$t('settings.merchant.companyRegisterArea')">
        <div class="flex items-center gap-2">
          <img class="h-4 w-4" :src="`${flagUrl(entity.countryCode)}`" />
          {{ country }}
        </div>
      </DescriptionsItem>

      <DescriptionsItem :label="$t('settings.merchant.officialWebsite')">
        {{ entity.domain }}
      </DescriptionsItem>

      <DescriptionsItem :label="$t('settings.merchant.note')">
        {{ entity.remark || '-' }}
      </DescriptionsItem>
    </Descriptions>
    <CompanyFileModal />
    <MerchantExtraFormDrawer />
  </div>
</template>
