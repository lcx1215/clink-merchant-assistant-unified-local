<script setup lang="tsx">
import type { MenuInfo } from 'ant-design-vue/es/menu/src/interface';
import type {
  ColumnsType,
  TablePaginationConfig,
} from 'ant-design-vue/es/table';
import type { GetComponentProps } from 'ant-design-vue/es/vc-table/interface';

import type { CustomerOrderInfo } from '#/api/order/model';

import { onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { MoreOutlined } from '@ant-design/icons-vue';
import { Menu, MenuItem, Popover, Table } from 'ant-design-vue';

import { customerDetailOrderList } from '#/api/order';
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

const orderRecords = ref<CustomerOrderInfo[]>([]);

const loading = ref(false);
async function loadData() {
  try {
    loading.value = true;

    const resp = await customerDetailOrderList(props.customerId, {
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
    title: $t('customer.amount'),
    dataIndex: 'customerCashPrice',
  },
  {
    title: $t('pages.common.status'),
    dataIndex: 'status',
    customRender({ record }) {
      return renderDict(record.status, DictEnum.clink_order_status);
    },
  },
  {
    title: $t('customer.description'),
    dataIndex: 'remark',
    customRender({ record }) {
      return record.remark ?? '-';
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
  {
    title: '',
    dataIndex: 'action',
    width: 50,
  },
];

const router = useRouter();

function toOrderDetails(orderId: string) {
  router.push(`/transactions/details/${orderId}`);
}

const rowEvent: GetComponentProps<any> = (record) => ({
  onClick() {
    // 跳转到订单页面
    toOrderDetails(record.orderId);
  },
});

function handleDropdownClick(record: any, menuInfo: MenuInfo) {
  switch (menuInfo.key) {
    case 'detail': {
      toOrderDetails(record.orderId);
      break;
    }
  }
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <SectionTitle>
      {{ $t('customer.paymentHistory') }}
    </SectionTitle>
    <div class="overflow-hidden">
      <Table
        :loading="loading"
        :columns="columns"
        :custom-row="rowEvent"
        :data-source="orderRecords"
        :pagination="pagination"
        :row-key="(record) => record.orderId"
        size="small"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'action'">
            <Popover
              class="popover-no-padding"
              trigger="click"
              placement="bottomRight"
            >
              <template #content>
                <Menu @click="(info) => handleDropdownClick(record, info)">
                  <MenuItem key="detail">
                    {{ $t('pages.common.details') }}
                  </MenuItem>
                </Menu>
              </template>
              <a-button size="small" @click.stop="">
                <MoreOutlined class="rotate-90" />
              </a-button>
            </Popover>
          </template>
        </template>
      </Table>
    </div>
  </div>
</template>

<style lang="scss" scoped>
:deep(.ant-table-thead) > tr > th {
  background: white;
  // 去除上框线
  border-top: 0;
}
</style>
