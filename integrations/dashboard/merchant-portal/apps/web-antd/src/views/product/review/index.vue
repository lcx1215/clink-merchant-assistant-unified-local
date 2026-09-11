<script setup lang="ts">
import type { VxeGridProps } from '#/adapter/vxe-table';

import { $t } from '@vben/locales';

import { Modal, Space } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { productList } from '#/api/product';
import { requestClient } from '#/api/request';
import { OptionsTag } from '#/components/table';

import PriceTable from '../components/price-table.vue';
import { activeOptions, columns } from '../data';
import { priceReviewEvent } from './evnet';

const gridOptions: VxeGridProps = {
  checkboxConfig: {
    // 高亮
    highlight: true,
    // 翻页时保留选中状态
    reserve: true,
  },
  columns: columns()?.filter((item) => item.field !== 'action'),
  height: 'auto',
  keepSource: true,
  pagerConfig: {
    enabled: false,
  },
  proxyConfig: {
    ajax: {
      query: async (_, formValues = {}) => {
        const resp = await productList({
          ...formValues,
        });

        const inrProductList = resp.rows.filter((product) => {
          const priceList = product.priceVoList ?? [];
          if (priceList.length === 0) {
            return false;
          }
          // 过滤出有INR价格的产品
          const hasINRPrice = priceList.some(
            (price) => price.currency === 'INR',
          );
          return hasINRPrice;
        });
        // 过滤出INR价格 + 订阅产品 + 审核状态为PENDING的产品
        inrProductList.forEach((item) => {
          const temp = item.priceVoList.filter(
            (price) =>
              price.currency === 'INR' &&
              price.priceType === 'SUBSCRIBE' &&
              price.extInfoBo?.auditStatus === 'PENDING',
          );
          item.priceVoList = temp;
        });
        // 去除长度为0的产品
        const removeZeroPrice = inrProductList.filter(
          (item) => item.priceVoList.length > 0,
        );

        return {
          rows: removeZeroPrice,
          total: removeZeroPrice.length,
        };
      },
    },
  },
  rowConfig: {
    keyField: 'productId',
  },
};

const [BasicTable, tableApi] = useVbenVxeGrid({
  gridOptions,
});

function confirmReview(priceId: string, status: 'approved' | 'rejected') {
  const title =
    status === 'approved'
      ? $t('product.review.confirmApprove')
      : $t('product.review.confirmReject');
  Modal.confirm({
    title,
    okType: 'danger',
    onOk: async () => {
      await handleReview(priceId, status);
    },
  });
}

async function handleReview(priceId: string, status: 'approved' | 'rejected') {
  await requestClient.postWithMsg(
    `/platform/price/${priceId}/audit?auditStatus=${status}`,
  );
  tableApi.reload();
  // product页面刷新
  priceReviewEvent.emit('reload');
}
</script>

<template>
  <BasicTable
    class="h-[calc(100vh-200px)]"
    :table-title="$t('product.review.listTitle')"
  >
    <template #toolbar-tools>
      <Space />
    </template>

    <template #isActive="{ row }">
      <OptionsTag :options="activeOptions()" :value="row.isActive" />
    </template>

    <template #expand_content="{ row }">
      <div v-access:code="['product:price:list']" class="p-5">
        <PriceTable :data="row.priceVoList" :default-price="row.defaultPrice">
          <template #actions="{ record }">
            <!-- 必须套一层div 保持有节点 否则v-if为false会渲染自身的插槽 -->
            <div>
              <!-- pending状态才显示 -->
              <Space v-if="record.extInfoBo?.auditStatus === 'PENDING'">
                <a-button
                  size="small"
                  type="link"
                  class="text-green-500 hover:text-green-600"
                  @click="confirmReview(record.priceId, 'approved')"
                >
                  {{ $t('product.review.approve') }}
                </a-button>

                <a-button
                  size="small"
                  type="link"
                  color="danger"
                  @click="confirmReview(record.priceId, 'rejected')"
                >
                  {{ $t('product.review.reject') }}
                </a-button>
              </Space>
            </div>
          </template>
        </PriceTable>
      </div>
    </template>
  </BasicTable>
</template>

<style lang="scss" scoped>
// 去掉hover的颜色
:deep(.vxe-table--render-default .vxe-body--row.row--hover) {
  background-color: transparent;
}

:deep(.vxe-grid) {
  padding: 0;
}
</style>
