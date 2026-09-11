<script setup lang="ts">
import type { IPaymentInstrumentList } from '#/api/customer/model';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import {
  Collapse,
  CollapsePanel,
  Descriptions,
  DescriptionsItem,
  Empty,
} from 'ant-design-vue';

import { DictTag } from '#/components/dict';
import { getDictOptions } from '#/utils/dict';
import { paymentIcon } from '#/utils/payment';

withDefaults(defineProps<{ list?: IPaymentInstrumentList[] }>(), {
  list: () => [],
});

const options = getDictOptions(DictEnum.card_scheme_type);

const simpleImage = Empty.PRESENTED_IMAGE_SIMPLE;
</script>

<template>
  <div class="clink-payment flex flex-col">
    <Collapse
      v-if="list.length > 0"
      :bordered="false"
      class="bg-white"
      accordion
    >
      <CollapsePanel v-for="item in list" :key="item.paymentInstrumentId">
        <template #header>
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2 font-medium">
              <component :is="paymentIcon(item.cardScheme)" />
              <DictTag :dicts="options" :value="item.cardScheme" />
              <div>∗∗∗∗</div>
              {{ item.cardLastFour }}
            </div>
            <div
              class="font-sm font-medium"
              :style="{ fontFamily: 'monospace' }"
            >
              {{ $t('customer.expiryDate') }}: {{ item.expiryYear }} /
              {{ item.expiryMonth }}
            </div>
          </div>
        </template>
        <template #default>
          <div class="ml-[24px] rounded-[6px] bg-[#F9F9FA] px-5 pt-5">
            <Descriptions :column="2" size="small">
              <DescriptionsItem :label="$t('customer.cardholder')">
                {{ item.cardholderName }}
              </DescriptionsItem>
              <DescriptionsItem :label="$t('customer.type')">
                {{ item.cardType }}
              </DescriptionsItem>
              <DescriptionsItem :label="$t('customer.cardNumber')">
                <div class="flex items-center gap-2">
                  <div class="flex items-center">∗∗∗∗</div>
                  <span>{{ item.cardLastFour }}</span>
                </div>
              </DescriptionsItem>
              <DescriptionsItem :label="$t('customer.issuer')">
                {{ item.issuerBank }}
              </DescriptionsItem>
              <DescriptionsItem :label="$t('customer.expirationDate')">
                <div>{{ item.expiryYear }} / {{ item.expiryMonth }}</div>
              </DescriptionsItem>
              <DescriptionsItem :label="$t('customer.origin')">
                {{ item.issuerRegion }}
              </DescriptionsItem>
              <DescriptionsItem :label="$t('customer.billingAddress')">
                <div>
                  {{ item.billingAddressJson.country }}
                  {{ item.billingAddressJson.city }}
                  {{ item.billingAddressJson.line1 }}
                  {{ item.billingAddressJson.line2 }}
                </div>
              </DescriptionsItem>
              <DescriptionsItem label="ID">
                {{ item.paymentInstrumentId }}
              </DescriptionsItem>
              <DescriptionsItem :label="$t('customer.postalCode')">
                {{ item.billingAddressJson.postalCode ?? '-' }}
              </DescriptionsItem>
              <DescriptionsItem :label="$t('customer.avsResult')">
                {{ item.extInfo ?? '-' }}
              </DescriptionsItem>
            </Descriptions>
          </div>
        </template>
      </CollapsePanel>
    </Collapse>
    <Empty :image="simpleImage" v-else />
  </div>
</template>

<style lang="scss">
.clink-payment {
  /**
  箭头居中对齐
  */
  .ant-collapse-header {
    align-items: center !important;
  }

  .ant-descriptions-item {
    padding-bottom: 20px !important;
  }

  .ant-descriptions-item-label {
    min-width: 120px;
  }
}
</style>
