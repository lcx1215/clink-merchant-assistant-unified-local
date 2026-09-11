<script setup lang="tsx">
import type {
  ColumnsType,
  TablePaginationConfig,
} from 'ant-design-vue/es/table';
import type { GetComponentProps } from 'ant-design-vue/es/vc-table/interface';

import type { UserSubscriptionInfo } from '#/api/subscription/model';

import { onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { Table } from 'ant-design-vue';

import { customerDetailSubscriptionList } from '#/api/subscription';
import { LocalTimeTooltip, SectionTitle } from '#/components/common';
import { renderDict } from '#/utils/render';

const props = defineProps<{ customerId: string }>();

const pagination = reactive<TablePaginationConfig>({
  total: 0,
  current: 1,
  showSizeChanger: false,
  onChange(page) {
    this.current = page;
    loadData();
  },
});

const orderRecords = ref<UserSubscriptionInfo[]>([]);

const loading = ref(false);
async function loadData() {
  try {
    loading.value = true;

    const resp = await customerDetailSubscriptionList(props.customerId, {
      pageNum: pagination.current,
      pageSize: 10,
    });
    pagination.total = resp.total;
    orderRecords.value = resp.rows;
  } catch (error) {
    console.error(error);
  } finally {
    loading.value = false;
  }
}

onMounted(loadData);

const columns: ColumnsType = [
  {
    title: $t('customer.product'),
    dataIndex: 'productName',
    customRender: ({ value }) => value ?? '-',
  },
  {
    title: $t('customer.price'),
    dataIndex: 'productPrice',
  },
  {
    title: $t('pages.common.status'),
    dataIndex: 'status',
    customRender({ value }) {
      return renderDict(value, DictEnum.clink_subscription_status);
    },
  },
  {
    title: $t('customer.billingCycle'),
    dataIndex: 'billingCycle',
  },
  {
    title: $t('customer.nextInvoice'),
    dataIndex: 'nextInvoicing',
    customRender: ({ value }) => {
      if (value) {
        return (
          <LocalTimeTooltip
            // popoverProps={{ placement: 'right' }}
            value={value}
          />
        );
      }
      return '-';
    },
  },
  // {
  //   title: $t('pages.common.action'),
  //   dataIndex: 'action',
  // },
];

const router = useRouter();
const rowEvent: GetComponentProps<any> = (record) => ({
  onClick() {
    // 跳转到订单页面
    router.push(`/subscriptions/details/${record.subscriptionId}`);
  },
});

const invoiceColumns: ColumnsType = [
  {
    title: $t('customer.amount'),
    dataIndex: 'customerProductPrice',
  },
  {
    title: $t('customer.invoiceId'),
    dataIndex: 'invoicingId',
  },
  {
    title: $t('subscriptions.billing.cycleDetails'),
    dataIndex: 'invoicingCycleDetails',
  },
  {
    title: $t('pages.common.status'),
    dataIndex: 'status',
    customRender({ value }) {
      return renderDict(value, DictEnum.clink_invoicing_status);
    },
  },
  {
    title: $t('customer.createTime'),
    dataIndex: 'createTime',
    customRender({ value }) {
      return (
        <LocalTimeTooltip
          // popoverProps={{ placement: 'right' }}
          value={value}
        />
      );
    },
  },
];
</script>

<template>
  <div class="flex flex-col gap-2">
    <SectionTitle>
      {{ $t('customer.subscriptionInfomation') }}
    </SectionTitle>
    <div class="overflow-hidden">
      <Table
        :loading="loading"
        :columns="columns"
        :custom-row="rowEvent"
        :data-source="orderRecords"
        :pagination="pagination"
        :row-key="(record) => record.subscriptionId"
        size="small"
      >
        <template #expandedRowRender="{ record }">
          <div class="mr-6 py-4">
            <Table
              :columns="invoiceColumns"
              :data-source="record.invoicingVoList"
              :pagination="false"
              size="middle"
            />
          </div>
        </template>
      </Table>
    </div>
  </div>
</template>

<style lang="scss" scoped>
:deep(.ant-table-expanded-row.ant-table-expanded-row-level-1) {
  td.ant-table-cell {
    background-color: white;
  }
}
</style>
