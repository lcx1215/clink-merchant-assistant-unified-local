<!-- eslint-disable unicorn/prefer-ternary -->
<script setup lang="tsx">
import type { ColumnsType } from 'ant-design-vue/es/table';

import type { CurrencyAndAmount } from '../model';

import { computed, onMounted, ref, shallowRef } from 'vue';
import { useRouter } from 'vue-router';

import { useAccess } from '@vben/access';
import { useVbenModal } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';
import { cn, formatDate } from '@vben/utils';

import { PlusOutlined } from '@ant-design/icons-vue';
import { Popconfirm, Table } from 'ant-design-vue';
import { pick } from 'lodash-es';

import {
  disablePromoCode,
  enablePromoCode,
  promoCodeList,
} from '#/api/product/promo-code';
import { LocalTimeTooltip, SectionTitle } from '#/components/common';
import { DictTag } from '#/components/dict';
import { getDictOptions } from '#/utils/dict';
import { useCopy } from '#/utils/hooks';

import { formatRedeemedCount } from '../common';
import { LineCopy } from '../components';
import { useCustomerList } from '../hooks';
import promoCodeModal from './promo-code-modal.vue';

interface Props {
  couponId: string;
  currencyAmountList: CurrencyAndAmount[];
  addDisabled?: boolean;
}

const props = defineProps<Props>();

const dataSource = shallowRef<any[]>([]);
async function loadData() {
  loading.value = true;

  const resp = await promoCodeList(props.couponId);
  console.log(resp);
  dataSource.value = resp;

  loading.value = false;
}
onMounted(loadData);

const { customers } = useCustomerList();

function formatPromoDate(value: unknown, format = 'YYYY-MM-DD') {
  return typeof value === 'number' || typeof value === 'string'
    ? formatDate(value, format)
    : '';
}

const columns: ColumnsType = [
  {
    title: $t('product.promoCode.title'),
    dataIndex: 'code',
  },
  {
    title: 'ID',
    dataIndex: 'promotionCodeId',
  },
  {
    title: $t('product.coupon.exchange'),
    dataIndex: 'redemptionCount',
    customRender({ record }) {
      const data = pick(record, ['redemptionCount', 'maxRedemptionLimit']);
      return formatRedeemedCount({
        redeemedCount: data.redemptionCount,
        maxRedemptionCount: data.maxRedemptionLimit,
      });
    },
  },
  {
    title: $t('pages.common.status'),
    dataIndex: 'status',
  },
  {
    title: $t('product.coupon.expirationDate'),
    dataIndex: 'validPeriodEnd',
    customRender({ value }) {
      if (!value) {
        return '-';
      }
      return (
        <LocalTimeTooltip
          value={formatPromoDate(value, 'YYYY-MM-DD HH:mm:ss')}
        />
      );
    },
  },
  {
    title: $t('product.coupon.createTime'),
    dataIndex: 'createTime',
    customRender({ value }) {
      return (
        <LocalTimeTooltip
          value={formatPromoDate(value, 'YYYY-MM-DD HH:mm:ss')}
          valueFormat={formatPromoDate(value)}
        />
      );
    },
  },
  {
    title: $t('pages.common.action'),
    dataIndex: 'actions',
  },
];

const [PromoCodeModal, modalApi] = useVbenModal({
  connectedComponent: promoCodeModal,
});

function handleAdd() {
  modalApi
    .setData({
      couponId: props.couponId,
      customers: customers.value,
      currencyAmountList: props.currencyAmountList,
    })
    .open();
}

const { copyText } = useCopy();

const router = useRouter();
function handleToPromoCodePage(record: any) {
  if (!hasAccessByCodes(['promo:code:get'])) {
    console.warn(`没有 promo:code:get 权限`);
    return;
  }
  router.push(`/products/coupon/promo-code/details/${record.promotionCodeId}`);
}
const rowClassName = computed(() => {
  return hasAccessByCodes(['promo:code:get']) ? 'cursor-pointer' : '';
});

const promoCodeOptions = getDictOptions(DictEnum.promotion_code_status);

const loading = ref(false);
async function handleActiveOrInactive(record: any, active: boolean) {
  loading.value = true;
  try {
    if (active) {
      await enablePromoCode(record.promotionCodeId);
    } else {
      await disablePromoCode(record.promotionCodeId);
    }
    await loadData();
  } catch (error) {
    console.error(error);
  } finally {
    loading.value = false;
  }
}

const { hasAccessByCodes } = useAccess();
</script>

<template>
  <div :class="cn('flex flex-col')">
    <div :class="cn('flex items-center justify-between gap-4', 'border-b')">
      <SectionTitle class="py-3">
        {{ $t('product.promoCode.title') }}
      </SectionTitle>

      <a-button
        v-if="hasAccessByCodes(['promo:code:add'])"
        :disabled="addDisabled"
        @click="handleAdd"
      >
        <PlusOutlined />
      </a-button>
    </div>

    <Table
      :data-source="dataSource"
      :columns="columns"
      size="middle"
      :row-class-name="rowClassName"
      :loading="loading"
      :pagination="false"
      :custom-row="
        (record) => ({
          onClick: () => {
            handleToPromoCodePage(record);
          },
        })
      "
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.dataIndex === 'code'">
          <LineCopy :text="record.code" @copy="copyText" />
        </template>

        <template v-if="column.dataIndex === 'promotionCodeId'">
          <LineCopy :text="record.promotionCodeId" @copy="copyText" />
        </template>

        <template v-if="column.dataIndex === 'status'">
          <DictTag :value="record.status" :dicts="promoCodeOptions" />
        </template>

        <template v-if="column.dataIndex === 'actions'">
          <!-- 操作列防止冒泡 -->
          <!--
          激活 ACTIVE
          禁用 INACTIVE
          已归档 ARCHIVED
          -->
          <div v-if="record.status !== 'ARCHIVED'" @click.stop="">
            <Popconfirm
              :title="$t('product.promoCode.disableConfirm')"
              placement="left"
              @confirm="handleActiveOrInactive(record, false)"
              :cancel-button-props="{ disabled: loading }"
            >
              <a-button
                danger
                v-if="
                  record.status === 'ACTIVE' &&
                  hasAccessByCodes(['promo:code:deactivate']) &&
                  !record.mirroring
                "
                size="small"
              >
                {{ $t('product.promoCode.disable') }}
              </a-button>
            </Popconfirm>

            <Popconfirm
              :title="$t('product.promoCode.enableConfirm')"
              placement="left"
              @confirm="handleActiveOrInactive(record, true)"
              :cancel-button-props="{ disabled: loading }"
            >
              <a-button
                v-if="
                  record.status === 'INACTIVE' &&
                  hasAccessByCodes(['promo:code:active']) &&
                  !record.mirroring
                "
                size="small"
              >
                {{ $t('product.promoCode.enable') }}
              </a-button>
            </Popconfirm>
          </div>
        </template>
      </template>
    </Table>

    <PromoCodeModal @reload="loadData" />
  </div>
</template>
