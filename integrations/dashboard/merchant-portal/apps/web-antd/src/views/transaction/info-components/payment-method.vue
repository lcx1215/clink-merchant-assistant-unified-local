<script setup lang="ts">
import type { OrderInfo } from '#/api/order/model';

import { computed } from 'vue';

import { DictEnum } from '@vben/constants';

import { Card, Descriptions, DescriptionsItem } from 'ant-design-vue';

import { SectionTitle } from '#/components/common';
import { PaymentTypeDisplay } from '#/components/payment-type';
import { getCountry } from '#/utils/country';
import { getDictOptions } from '#/utils/dict';
import {
  displayWithCardThirdPartList,
  getPaymentType,
} from '#/utils/payment-type';

const props = defineProps<{ data: OrderInfo }>();

const paymentInfo = computed(() => {
  return props.data.paymentMethodVoList[0]!.paymentInstrumentInfoWebVo!;
});

const address = computed(() => {
  const billingAddressJson = paymentInfo.value.billingAddressJson;
  // cash支付不会返回
  if (!billingAddressJson) {
    return '';
  }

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

// 卡号后四位
const cardlastFour = computed(() => {
  return paymentInfo.value.cardLastFour;
});

// 失效时间
const expiry = computed(() => {
  return `${paymentInfo.value.expiryMonth}/${paymentInfo.value.expiryYear}`;
});

const cardTypeOptions = getDictOptions(DictEnum.card_type);

const cardType = computed(() => {
  // 卡类型 从字典获取
  const cardTypeStr =
    cardTypeOptions.find((item) => item.value === paymentInfo.value.cardType)
      ?.label ??
    paymentInfo.value.cardType ??
    '-';

  return `${paymentInfo.value.cardScheme ?? '-'} ${cardTypeStr} `;
});

const xunibiInfo = computed(() => {
  return props.data.paymentMethodVoList?.[0]?.cryptoInfoWebVo;
});

// 首字母大写 中间有大写加空格处理
function formatXuniBiLabel(label: string) {
  return label
    .replaceAll(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, (str) => str.toUpperCase());
}

const pixInfo = computed(() => {
  const vo = props.data.paymentMethodVoList?.[0]?.pixInfoWebVo;
  if (!vo) {
    return null;
  }
  const { name, cpfNumber } = vo;
  if (!name && !cpfNumber) {
    return null;
  }
  return {
    name,
    cpfNumber,
  };
});

/**
 * 判断是否需要展示为卡信息
 * @param item item
 */
const showWithCard = computed(() => {
  return (
    paymentInfo.value.paymentInstrumentType === 'CARD' ||
    (displayWithCardThirdPartList.includes(
      paymentInfo.value.paymentInstrumentType,
    ) &&
      !!paymentInfo.value.cardLastFour)
  );
});

const methodTypeOptions = getDictOptions(DictEnum.payment_method_type);
const thirdPartPaymentType = computed(() => {
  const paymentType = paymentInfo.value.paymentInstrumentType;
  if (!displayWithCardThirdPartList.includes(paymentType)) {
    return '-';
  }
  return (
    methodTypeOptions.find((item) => item.dictValue === paymentType)?.label ??
    paymentType
  );
});
</script>

<template>
  <div class="flex flex-col gap-2">
    <SectionTitle>
      {{ $t('transaction.paymentMethod.title') }}
    </SectionTitle>
    <Card :bordered="false" size="small" class="flex flex-col">
      <div v-if="showWithCard" class="pt-2">
        <Descriptions :column="{ xs: 1, sm: 1, md: 2, lg: 3 }" size="small">
          <DescriptionsItem
            v-if="
              displayWithCardThirdPartList.includes(
                paymentInfo.paymentInstrumentType,
              )
            "
            :label="$t('transaction.paymentMethod.form')"
          >
            <!-- 显示第三方来源 -->
            <div
              v-if="
                displayWithCardThirdPartList.includes(
                  paymentInfo.paymentInstrumentType,
                ) && getPaymentType(paymentInfo.paymentInstrumentType)
              "
              class="flex items-center gap-2"
            >
              <img
                class="size-5"
                :src="getPaymentType(paymentInfo.paymentInstrumentType)?.img"
              />
              <span>{{ thirdPartPaymentType }}</span>
            </div>
          </DescriptionsItem>

          <DescriptionsItem label="ID">
            {{ data.paymentInstrumentId }}
          </DescriptionsItem>

          <DescriptionsItem :label="$t('transaction.paymentMethod.card')">
            <div class="flex items-center gap-2">
              <div class="flex items-center">
                <!-- <span
                v-for="asterisk in 4"
                :key="asterisk"
                class="icon-[material-symbols--asterisk] size-[8px]"
              ></span> -->
                ∗∗∗∗
              </div>
              <span>{{ cardlastFour }}</span>
            </div>
          </DescriptionsItem>
          <DescriptionsItem :label="$t('transaction.paymentMethod.area')">
            {{ getCountry(paymentInfo.issuerRegion) ?? '-' }}
          </DescriptionsItem>
          <DescriptionsItem :label="$t('transaction.paymentMethod.expiryTime')">
            {{ expiry }}
          </DescriptionsItem>
          <DescriptionsItem :label="$t('transaction.paymentMethod.cardType')">
            {{ cardType }}
          </DescriptionsItem>
          <DescriptionsItem :label="$t('transaction.paymentMethod.issueBank')">
            {{ paymentInfo.issuerBank ?? '-' }}
          </DescriptionsItem>
          <DescriptionsItem :label="$t('transaction.paymentMethod.address')">
            {{ address }}
          </DescriptionsItem>
        </Descriptions>
      </div>
      <div v-else class="flex justify-between">
        <PaymentTypeDisplay
          :card-last-four="paymentInfo.cardLastFour"
          :card-scheme="paymentInfo.cardScheme"
          :payment-method-type="paymentInfo.paymentInstrumentType"
        />
        <span>{{ $t(paymentInfo.cardLastFour ?? '') }}</span>
      </div>

      <!-- 虚拟币要添加额外信息 -->
      <div v-if="xunibiInfo" class="mt-4">
        <Descriptions
          :label-style="{ flex: 1 }"
          :content-style="{ display: 'flex', justifyContent: 'flex-end' }"
          :column="1"
          size="small"
        >
          <DescriptionsItem
            v-for="key in Object.keys(xunibiInfo)"
            :key="key"
            :label="formatXuniBiLabel(key)"
            class="text-right"
          >
            {{ xunibiInfo[key] }}
          </DescriptionsItem>
        </Descriptions>
      </div>

      <!-- pix展示额外信息 -->
      <div v-if="pixInfo" class="mt-4">
        <Descriptions
          :label-style="{ flex: 1 }"
          :content-style="{ display: 'flex', justifyContent: 'flex-end' }"
          :column="1"
          size="small"
        >
          <DescriptionsItem label="Name" class="text-right">
            {{ pixInfo.name }}
          </DescriptionsItem>

          <DescriptionsItem label="CPF Number" class="text-right">
            {{ pixInfo.cpfNumber }}
          </DescriptionsItem>
        </Descriptions>
      </div>
    </Card>
  </div>
</template>

<style lang="scss" scoped>
:deep(.ant-descriptions-item-label) {
  @apply min-w-[100px] text-sm font-bold text-[#353A44];
}

:deep(.ant-descriptions-item-content) {
  @apply text-sm text-[#353A44];
}

:deep(.ant-descriptions-item:not(:last-child)) {
  padding-bottom: 12px !important;
}
</style>
