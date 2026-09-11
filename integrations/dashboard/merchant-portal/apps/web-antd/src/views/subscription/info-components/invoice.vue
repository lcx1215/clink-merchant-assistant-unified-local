<script setup lang="tsx">
import type { ColumnsType } from 'ant-design-vue/es/table';

import type { SubscriptionInfo } from '#/api/subscription/model';

import { ref } from 'vue';

import { alert } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import {
  Card,
  Descriptions,
  DescriptionsItem,
  message,
  Space,
  Table,
} from 'ant-design-vue';
import { isObject } from 'lodash-es';

import { downloadInvoicePdf } from '#/api/subscription';
import { LocalTimeTooltip, SectionTitle } from '#/components/common';
import { formatCurrencyAmount } from '#/utils/currency';
import { downloadByData } from '#/utils/file/download';
import { renderDict } from '#/utils/render';

defineProps<{ data: SubscriptionInfo }>();
const columns: ColumnsType = [
  {
    title: $t('subscriptions.billing.invoiceId'),
    dataIndex: 'invoicingId',
    width: 180,
  },
  {
    title: $t('subscriptions.billing.amount'),
    dataIndex: 'amount',
    width: 200,
    customRender({ record }) {
      const { paymentAmount, originalCurrency, couponName, couponTerms } =
        record;

      return (
        <div class={'flex flex-col gap-1'}>
          <span class={'font-medium'}>
            {formatCurrencyAmount(paymentAmount, originalCurrency)}{' '}
            {originalCurrency}
          </span>
          {couponName && couponTerms && (
            <span>
              <span class="text-[#687385]">
                {`${couponName} (${couponTerms})`}{' '}
              </span>
            </span>
          )}
        </div>
      );
    },
  },
  {
    title: $t('subscriptions.billing.cycleDetails'),
    dataIndex: 'details',
    width: 220,
  },
  {
    title: $t('subscriptions.billing.email'),
    dataIndex: 'email',
    width: 180,
  },
  {
    title: $t('pages.common.status'),
    dataIndex: 'status',
    width: 180,
    customRender({ value }) {
      return renderDict(value, DictEnum.clink_invoicing_status);
    },
  },
  {
    title: $t('subscriptions.billing.createDate'),
    dataIndex: 'createTime',
    width: 180,
    customRender: ({ value }) => {
      return (
        <LocalTimeTooltip
          // popoverProps={{ placement: 'right' }}
          value={value}
        />
      );
    },
  },
  {
    title: $t('pages.common.action'),
    dataIndex: 'action',
    fixed: 'right',
    width: 160,
  },
];

const tableLoading = ref(false);
async function handleDownloadPdf(invoiceId: string) {
  const hideLoading = message.loading($t('pages.common.downloadLoading'), 0);
  tableLoading.value = true;
  try {
    const blobData = await downloadInvoicePdf(invoiceId);
    downloadByData(blobData, `invoice-${invoiceId}.pdf`, 'application/pdf');
  } catch (error) {
    console.error(error);
  } finally {
    hideLoading();
    tableLoading.value = false;
  }
}

// SubscriptionInfo['invoicingVoList'][number]
const hasMetaData = (record: any) => {
  return record.extraObject && isObject(record.extraObject.metadata);
};

function handleMetaData(record: any) {
  if (!hasMetaData(record)) {
    return;
  }
  const metadata = record.extraObject.metadata;
  alert({
    title: $t('pages.common.metadata'),
    content: (
      <Descriptions bordered class={'my-5'} column={1} size="small">
        {Object.entries(metadata).map(([key, value]) => (
          <DescriptionsItem key={key} label={key}>
            <span>{value}</span>
          </DescriptionsItem>
        ))}
      </Descriptions>
    ),
  });
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <SectionTitle>
      {{ $t('subscriptions.billing.title') }}
    </SectionTitle>
    <Card :bordered="false" size="small">
      <Table
        :loading="tableLoading"
        :columns="columns"
        :data-source="data.invoicingVoList"
        :pagination="false"
        :scroll="{ x: '100%' }"
        size="small"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'action'">
            <Space>
              <a-button
                size="small"
                v-if="hasMetaData(record)"
                @click="handleMetaData(record)"
              >
                {{ $t('pages.common.metadata') }}
              </a-button>
              <!-- 已支付的才能下载 -->
              <a-button
                v-if="record.status === 1 && !record.mirroring"
                size="small"
                @click="handleDownloadPdf(record.invoicingId)"
              >
                {{ $t('subscriptions.billing.downloadPdf') }}
              </a-button>
            </Space>
          </template>
        </template>
      </Table>
    </Card>
  </div>
</template>

<style lang="scss" scoped></style>
