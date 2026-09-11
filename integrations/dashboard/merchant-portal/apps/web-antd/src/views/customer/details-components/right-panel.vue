<script setup lang="ts">
import type { CustomerInfo } from '#/api/customer/model';

import { computed } from 'vue';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { Card, Descriptions, DescriptionsItem, Tooltip } from 'ant-design-vue';

import { LocalTimeTooltip, SectionTitle } from '#/components/common';
import { DictTag } from '#/components/dict';
import { getDictOptions } from '#/utils/dict';
import { useCopy } from '#/utils/hooks';

const props = defineProps<{
  info: CustomerInfo;
}>();

const address = computed(() => {
  const billingAddressJson = props.info.billingAddressJson;

  const { line2, line1, city, region, country, postalCode } =
    billingAddressJson;
  const countryStr = country;
  const regionStr = region;
  // 通过region判断是否填写了详细地址 没有的话直接返回国家
  if (!billingAddressJson.region) {
    return countryStr;
  }

  // 按顺序
  // line2, line1, city, state, country postalCode
  const line2Str = line2 ? `${line2},` : '';
  return `${line2Str} ${line1}, ${city}, ${regionStr}, ${countryStr} ${postalCode}`;
});

const { copyText } = useCopy();

const languageOptions = getDictOptions(DictEnum.customer_locale);
</script>

<template>
  <div class="flex flex-col justify-between gap-2">
    <SectionTitle>
      {{ $t('customer.details') }}
    </SectionTitle>
    <Card :bordered="false" size="small">
      <div class="py-2">
        <Descriptions :column="1" layout="vertical" size="small">
          <DescriptionsItem :label="$t('customer.customerId')">
            <Tooltip placement="top" :title="$t('pages.common.copy')">
              <div
                class="cursor-pointer border-b border-dashed"
                @click="copyText(info.customerId)"
              >
                {{ info.customerId }}
              </div>
            </Tooltip>
          </DescriptionsItem>
          <DescriptionsItem :label="$t('customer.createTime')">
            <LocalTimeTooltip :value="info.createTime" />
          </DescriptionsItem>
          <DescriptionsItem :label="$t('customer.email')">
            {{ info.email }}
          </DescriptionsItem>
          <DescriptionsItem :label="$t('customer.billingAddress')">
            {{ address }}
          </DescriptionsItem>
          <DescriptionsItem :label="$t('customer.language')">
            <!-- {{ info.locale }} -->
            <DictTag :value="info.locale" :dicts="languageOptions" />
          </DescriptionsItem>
        </Descriptions>
      </div>
    </Card>
  </div>
</template>

<style lang="scss" scoped>
:deep(.ant-descriptions-item-label) {
  @apply text-sm font-bold text-[#353A44];
}

:deep(.ant-descriptions-item-content) {
  @apply text-sm text-[#353A44];
}

:deep(.ant-descriptions-item) {
  padding-bottom: 12px !important;
}
</style>
