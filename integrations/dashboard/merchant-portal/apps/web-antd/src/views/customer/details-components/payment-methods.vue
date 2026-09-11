<script setup lang="ts">
import type {
  IBillingAddressJson,
  IPaymentInstrumentList,
} from '#/api/customer/model';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import {
  Card,
  Collapse,
  CollapsePanel,
  Descriptions,
  DescriptionsItem,
  Empty,
} from 'ant-design-vue';

import { SectionTitle } from '#/components/common';
import { DictTag } from '#/components/dict';
import { PaymentTypeDisplay } from '#/components/payment-type';
import { getDictOptions } from '#/utils/dict';
import { paymentIcon } from '#/utils/payment';
import {
  displayWithCardThirdPartList,
  getPaymentType,
} from '#/utils/payment-type';

withDefaults(defineProps<{ list?: IPaymentInstrumentList[] }>(), {
  list: () => [],
});

const options = getDictOptions(DictEnum.card_scheme_type);

const simpleImage = Empty.PRESENTED_IMAGE_SIMPLE;

const formatAddress = (billingAddressJson: IBillingAddressJson) => {
  const { line2, line1, city, region, country, postalCode } =
    billingAddressJson ?? {};
  const countryStr = country;
  const regionStr = region;
  // 通过region判断是否填写了详细地址 没有的话直接返回国家
  if (!region) {
    return countryStr;
  }

  // 按顺序
  // line2, line1, city, state, country postalCode
  const line2Str = line2 ? `${line2},` : '';
  return `${line2Str} ${line1}, ${city}, ${regionStr}, ${countryStr} ${postalCode}`;
};

const cardTypeOptions = getDictOptions(DictEnum.card_type);

const cardType = (list: IPaymentInstrumentList) => {
  // 卡类型 从字典获取
  const cardTypeStr =
    cardTypeOptions.find((item) => item.value === list.cardType)?.label ??
    list.cardType;

  return `${list.cardScheme ?? '-'} ${cardTypeStr} `;
};

/**
 * 判断是否需要展示为卡信息
 * @param item item
 */
function showWithCard(item: IPaymentInstrumentList) {
  return (
    item.paymentInstrumentType === 'CARD' ||
    (displayWithCardThirdPartList.includes(item.paymentInstrumentType) &&
      !!item.cardLastFour)
  );
}
</script>

<template>
  <div class="clink-payment flex flex-col gap-2">
    <SectionTitle>
      {{ $t('customer.paymentMethod') }}
    </SectionTitle>

    <Card size="small">
      <Collapse
        v-if="list.length > 0"
        :bordered="false"
        class="bg-white"
        accordion
      >
        <CollapsePanel
          v-for="item in list"
          :key="item.paymentInstrumentId"
          :show-arrow="showWithCard(item)"
        >
          <template #header>
            <div
              v-if="showWithCard(item)"
              class="flex items-center justify-between"
            >
              <div class="flex items-center gap-2 font-bold">
                <!-- 显示第三方来源 -->
                <img
                  v-if="
                    displayWithCardThirdPartList.includes(
                      item.paymentInstrumentType,
                    ) && getPaymentType(item.paymentInstrumentType)
                  "
                  class="size-4"
                  :src="getPaymentType(item.paymentInstrumentType)?.img"
                />

                <component :is="paymentIcon(item.cardScheme)" />
                <DictTag :dicts="options" :value="item.cardScheme" />
                <div>
                  <!-- <span
                  v-for="asterisk in 4"
                  :key="asterisk"
                  class="icon-[material-symbols--asterisk] size-[10px]"
                ></span> -->
                  ∗∗∗∗
                </div>
                {{ item.cardLastFour }}
              </div>
              <div
                class="font-sm text-[13px] font-medium"
                :style="{ fontFamily: 'monospace' }"
              >
                {{ $t('customer.expiryDate') }}: {{ item.expiryYear }} /
                {{ item.expiryMonth }}
              </div>
            </div>
            <div class="flex items-center" v-else>
              <div class="w-[28px]"></div>
              <div class="flex items-center gap-2 font-bold">
                <PaymentTypeDisplay
                  :payment-method-type="item.paymentInstrumentType"
                  :card-schema-options="cardTypeOptions"
                  :title-class="cn('ml-1')"
                />
                ({{ $t(item.cardLastFour) }})
              </div>
            </div>
          </template>

          <template #default>
            <div
              v-if="showWithCard(item)"
              class="rounded-[6px] border px-5 pt-5"
              :style="{ animation: 'enter-animation 0.3s ease-in-out' }"
            >
              <Descriptions :column="2" size="small">
                <DescriptionsItem :label="$t('customer.cardholder')">
                  {{ item.cardholderName ?? '-' }}
                </DescriptionsItem>
                <DescriptionsItem :label="$t('customer.type')">
                  <!-- <DictTag :value="item.cardType" :dicts="cardTypeOptions" /> -->
                  {{ cardType(item) }}
                </DescriptionsItem>
                <DescriptionsItem :label="$t('customer.cardNumber')">
                  <div class="flex items-center gap-2">
                    <div class="flex items-center">
                      <!-- <span
                      v-for="asterisk in 4"
                      :key="asterisk"
                      class="icon-[material-symbols--asterisk] size-[8px]"
                    ></span> -->
                      ∗∗∗∗
                    </div>
                    <span>{{ item.cardLastFour }}</span>
                  </div>
                </DescriptionsItem>
                <DescriptionsItem :label="$t('customer.issuer')">
                  {{ item.issuerBank ?? '-' }}
                </DescriptionsItem>
                <DescriptionsItem :label="$t('customer.expirationDate')">
                  <div>{{ item.expiryYear }} / {{ item.expiryMonth }}</div>
                </DescriptionsItem>
                <DescriptionsItem :label="$t('customer.origin')">
                  {{ item.issuerRegion }}
                </DescriptionsItem>
                <DescriptionsItem :label="$t('customer.billingAddress')">
                  {{ formatAddress(item.billingAddressJson) ?? '-' }}
                </DescriptionsItem>
                <DescriptionsItem label="ID">
                  {{ item.paymentInstrumentId }}
                </DescriptionsItem>
                <DescriptionsItem :label="$t('customer.postalCode')">
                  {{ item.billingAddressJson?.postalCode ?? '-' }}
                </DescriptionsItem>
                <DescriptionsItem :label="$t('customer.avsResult')">
                  {{ item.extInfo ?? '-' }}
                </DescriptionsItem>
              </Descriptions>
            </div>
            <div :data-type="item.paymentInstrumentType" v-else></div>
            <!--  不为CARD时 不显示extra的padding -->
          </template>
        </CollapsePanel>
      </Collapse>
      <Empty :image="simpleImage" v-else />
    </Card>
  </div>
</template>

<style lang="scss">
.clink-payment {
  @keyframes enter-animation {
    from {
      opacity: 0;
      transform: translateX(50px);
    }

    to {
      opacity: 1;
      transform: translateX(0);
    }
  }

  .ant-card-body {
    padding: 0;
  }

  /**
  箭头居中对齐
  */
  .ant-collapse-header {
    align-items: center !important;

    &:hover {
      background: #f5f6f8;
    }
  }

  .ant-descriptions-item {
    padding-bottom: 20px !important;
  }

  .ant-descriptions-item-label {
    min-width: 120px;
  }

  // 不为CARD时 不显示extra的padding
  .ant-collapse-content-box:not(div[data-type='CARD']) {
    padding: 0 !important;
  }
}
</style>
