<script setup lang="ts">
import type { OrderInfo } from '#/api/order/model';

import { h } from 'vue';
import { useRouter } from 'vue-router';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { CopyOutlined, RightOutlined } from '@ant-design/icons-vue';
import {
  Card,
  Descriptions,
  DescriptionsItem,
  Skeleton,
  Tooltip,
} from 'ant-design-vue';

import { SectionTitle } from '#/components/common';
import { DictTag } from '#/components/dict';
import { getDictOptions } from '#/utils/dict';

import { useCopy } from './hooks';

const props = defineProps<{
  customer: OrderInfo['customerInfoVo'];
}>();

// const customer = ref<CustomerInfo>();
// onMounted(async () => {
//   const resp = await customerInfo(props.customerId);
//   console.log(resp);
//   customer.value = resp;
// });

const { copyText } = useCopy();
const languageOptions = getDictOptions(DictEnum.customer_locale);

const router = useRouter();
function handleToCustomer() {
  router.push(`/customers/details/${props.customer.customerId}`);
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <div class="flex items-center justify-between px-1">
      <SectionTitle class="-mx-1">
        {{ $t('transaction.customer.title') }}
      </SectionTitle>
      <a-button
        v-if="customer"
        size="middle"
        :icon="h(RightOutlined)"
        @click="handleToCustomer"
      />
    </div>
    <Card :bordered="false" size="small">
      <div v-if="customer" class="flex flex-col">
        <div>
          <Descriptions :column="1" layout="vertical" size="small">
            <DescriptionsItem :label="$t('transaction.customer.id')">
              <Tooltip placement="top" :title="$t('pages.common.copy')">
                <div
                  :class="
                    cn(
                      'flex cursor-pointer items-center gap-1',
                      'rounded-[4px] border px-2 py-[4px]',
                      'font-semibold shadow-sm',
                      'text-[12px] hover:border-[#353A34]',
                    )
                  "
                  @click="copyText(customer.customerId)"
                >
                  <CopyOutlined /> {{ customer.customerId }}
                </div>
              </Tooltip>
            </DescriptionsItem>
            <DescriptionsItem :label="$t('transaction.customer.name')">
              {{ customer.name }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('transaction.customer.description')">
              -
            </DescriptionsItem>
            <DescriptionsItem :label="$t('transaction.customer.email')">
              <Tooltip placement="top" :title="$t('pages.common.copy')">
                <div
                  :class="
                    cn(
                      'flex cursor-pointer items-center gap-1',
                      'rounded-[4px] border px-2 py-[4px]',
                      'font-semibold shadow-sm',
                      'text-[12px] hover:border-[#353A34]',
                    )
                  "
                  @click="copyText(customer.email)"
                >
                  <CopyOutlined /> {{ customer.email }}
                </div>
              </Tooltip>
            </DescriptionsItem>
            <DescriptionsItem :label="$t('transaction.customer.phone')">
              -
            </DescriptionsItem>
            <DescriptionsItem :label="$t('transaction.customer.locale')">
              <!-- {{ customer.locale ?? '-' }} -->
              <DictTag
                v-if="customer.locale"
                :value="customer.locale"
                :dicts="languageOptions"
              />
              <span v-else>-</span>
            </DescriptionsItem>
          </Descriptions>
        </div>
      </div>
      <Skeleton v-else active />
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

:deep(.ant-descriptions-item) {
  padding-bottom: 12px !important;
}
</style>
