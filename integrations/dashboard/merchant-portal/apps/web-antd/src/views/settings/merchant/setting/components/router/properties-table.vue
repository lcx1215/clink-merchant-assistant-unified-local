<script setup lang="tsx">
import type { RoutePropertiesEntity } from './api/model';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { Descriptions, DescriptionsItem, Tag } from 'ant-design-vue';

import { getDictOptions } from '#/utils/dict';

import { renderCountry, renderPaymentMethod } from '../channels/common';

defineProps<{
  list: RoutePropertiesEntity[];
}>();

function renderArray(arr: string[]) {
  return (
    <div class={'flex flex-wrap'}>
      {arr.map((item) => (
        <Tag key={item}>{item}</Tag>
      ))}
    </div>
  );
}

const cardSchemaOptions = getDictOptions(DictEnum.card_scheme_type);
const paymentMethodOptions = getDictOptions(DictEnum.payment_method_type);
const currencyOptions = getDictOptions(DictEnum.currency_type);

function renderCard(cardSchemeList: string[]) {
  const v = cardSchemeList;
  const list = v.map((item) => {
    const type = cardSchemaOptions.find((type) => type.dictValue === item);
    return type?.dictLabel || item;
  });
  return renderArray(list);
}

function renderCurrency(currencyList: string[]) {
  const v = currencyList;
  const list = v.map((item) => {
    const type = currencyOptions.find((type) => type.value === item);
    return type?.label || item;
  });
  return renderArray(list);
}

// async function handleDelete(record: any) {
//   await props.deleteApi(record.routingPropertiesId);
//   emit('reload');
// }

// const options = getDictOptions(DictEnum.routing_properties_status, true);
</script>

<template>
  <div class="grid grid-cols-1 gap-6">
    <div
      class="flex flex-col shadow-md"
      v-for="data in list"
      :key="data.routingPropertiesId"
    >
      <!-- <span class="mb-2 text-sm text-gray-500">
        {{ $t('merchant.route.propertiesTip') }}
      </span> -->
      <Descriptions
        :label-style="{ width: '200px' }"
        :column="1"
        bordered
        size="small"
      >
        <DescriptionsItem label="ID">
          {{ data.routingPropertiesId }}
        </DescriptionsItem>

        <DescriptionsItem :label="$t('merchant.route.paymentmethod')">
          <component
            :is="renderPaymentMethod(data.paymentMethod, paymentMethodOptions)"
          />
        </DescriptionsItem>

        <DescriptionsItem
          v-if="data.paymentMethod === 'CARD'"
          :label="$t('merchant.route.cardType')"
        >
          <component :is="renderCard(data.cardSchemeList)" />
        </DescriptionsItem>

        <DescriptionsItem :label="$t('merchant.route.currency')">
          <component :is="renderCurrency(data.currencyList)" />
        </DescriptionsItem>

        <DescriptionsItem :label="$t('merchant.route.country')">
          <component :is="renderCountry(data.countryCodeList)" />
        </DescriptionsItem>

        <!-- <DescriptionsItem :label="$t('merchant.route.status')">
          <DictTag :value="data.isActive" :dicts="options" />
        </DescriptionsItem> -->
      </Descriptions>
    </div>
  </div>
</template>
