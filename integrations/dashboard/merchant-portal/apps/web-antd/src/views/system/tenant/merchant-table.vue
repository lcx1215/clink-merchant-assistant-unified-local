<script setup lang="ts">
import type { ColumnsType } from 'ant-design-vue/es/table';

import type { MerchantInfo } from '#/views/settings/merchant/data';

import { useRouter } from 'vue-router';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { Image, Popconfirm, Space, Table } from 'ant-design-vue';

import { merchantActive, merchantReviewToFail } from '#/api/portal/merchant';
import defaultMerchantLogo from '#/assets/store.png';
import { renderDict } from '#/utils/render';

interface Props {
  merchantList?: MerchantInfo[];
}

withDefaults(defineProps<Props>(), {
  merchantList: () => [],
});

const emit = defineEmits<{ updateStatus: [] }>();

const columns: ColumnsType = [
  {
    title: 'Logo',
    dataIndex: 'logo',
    // slots: { default: 'logo' },
  },
  {
    title: $t('settings.merchant.id'),
    dataIndex: 'merchantId',
  },
  {
    title: $t('settings.merchant.name'),
    dataIndex: 'merchantName',
  },
  {
    title: $t('settings.merchant.contact'),
    dataIndex: 'contactInfo.nickName',
    customRender({ record }) {
      return record.contactInfo?.nickName || '-';
    },
  },
  {
    title: $t('settings.merchant.email'),
    dataIndex: 'contactInfo.email',
    customRender({ record }) {
      return record.contactInfo?.email || '-';
    },
  },
  {
    title: $t('settings.merchant.phone'),
    dataIndex: 'contactInfo.phonenumber',
    customRender({ record }) {
      return record.contactInfo?.phonenumber || '-';
    },
  },
  {
    title: $t('settings.merchant.createTime'),
    dataIndex: 'createTime',
  },
  {
    title: $t('pages.common.status'),
    dataIndex: 'status',
    width: 120,
    customRender({ value }) {
      return renderDict(value, DictEnum.sys_merchant_status);
    },
  },
  {
    title: $t('pages.common.action'),
    dataIndex: 'action',
  },
];

async function merchantActiveLogic(merchantId: string) {
  await merchantActive(merchantId);
  emit('updateStatus');
}

async function merchantReviewToFailLogic(merchantId: string) {
  await merchantReviewToFail(merchantId);
  emit('updateStatus');
}

const router = useRouter();
function handleToMerchantSetting(e: MouseEvent, record: any) {
  e.stopPropagation();
  router.push(`/platform/merchant/${record.merchantId}`);
}
</script>

<template>
  <div class="m-5 min-h-[100px]">
    <Table
      :columns="columns"
      :data-source="merchantList"
      :pagination="false"
      row-class-name="h-[80px] cursor-pointer"
      :custom-row="
        (record) => {
          return {
            onClick: (e) => handleToMerchantSetting(e, record),
          };
        }
      "
    >
      <template #bodyCell="{ record, column }">
        <template v-if="column.dataIndex === 'logo'">
          <Image
            :src="record.logoUrl || defaultMerchantLogo"
            :width="40"
            @click.stop=""
          />
        </template>
        <template v-if="column.dataIndex === 'action'">
          <Space>
            <Popconfirm
              placement="left"
              :title="$t('settings.merchant.enableContent')"
              @confirm.stop="merchantActiveLogic(record.merchantId)"
              @cancel.stop=""
            >
              <a-button
                class="bg-green-600"
                type="primary"
                size="small"
                v-if="['1', '2', '3', '4', '5'].includes(record.status)"
                v-access:code="['system:merchant:approve']"
                @click.stop=""
              >
                {{ $t('pages.audit.approve') }}
              </a-button>
            </Popconfirm>
            <Popconfirm
              placement="left"
              :title="$t('settings.merchant.confirmAuditFailed')"
              @confirm.stop="merchantReviewToFailLogic(record.merchantId)"
              @cancel.stop=""
            >
              <a-button
                type="primary"
                size="small"
                danger
                v-access:code="['system:merchant:approve']"
                v-if="['2', '4'].includes(record.status)"
                @click.stop=""
              >
                {{ $t('pages.audit.reject') }}
              </a-button>
            </Popconfirm>
          </Space>
        </template>
      </template>
    </Table>
  </div>
</template>
