<script setup lang="ts">
import type { VxeGridProps } from '#/adapter/vxe-table';

import { ref } from 'vue';

import { useAccess } from '@vben/access';
import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { RightOutlined, WarningOutlined } from '@ant-design/icons-vue';
import { message, Popover } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { billingFileRecord } from '#/api/system/balance';
import { ossDownload, ossInfo } from '#/api/system/oss';
import { SectionTitle } from '#/components/common';
import { calculateFileSize } from '#/utils/file';
import { downloadByData } from '#/utils/file/download';

import { AccessGateCard, BalanceSummary, Payouts } from '.';
import { columns } from './data';
import generateModal from './generate-modal.vue';

const gridOptions: VxeGridProps = {
  checkboxConfig: {
    // 高亮
    highlight: true,
    // 翻页时保留选中状态
    reserve: true,
  },
  columns: columns(),
  height: 'auto',
  keepSource: true,
  pagerConfig: {},
  toolbarConfig: {
    enabled: false,
  },
  proxyConfig: {
    ajax: {
      query: async ({ page }) => {
        return await billingFileRecord({
          pageNum: page.currentPage,
          pageSize: page.pageSize,
        });
      },
    },
  },
  rowConfig: {
    keyField: 'id',
  },
  align: 'left',
  showOverflow: false,
  rowClassName: 'hover:cursor-pointer',
};

const [BasicTable, tableApi] = useVbenVxeGrid({
  gridOptions,
});

const [GenerateModal, generateModalApi] = useVbenModal({
  connectedComponent: generateModal,
});

const { hasAccessByCodes } = useAccess();

// fileStatus: 0 待生成 / 2 生成失败(可能有部分文件) / 3 生成失败
function isFailed(row: any) {
  return [2, 3].includes(row.fileStatus) && row.failReason;
}


async function handleDownLoad(row: any) {
  if (!row.ossId) {
    return;
  }
  // row.ossId = 'oss_eomwcwf97xe0';
  const downloadSize = ref($t('pages.common.downloadLoading'));
  const hideLoading = message.loading({
    content: () => downloadSize.value,
    duration: 0,
  });
  try {
    const data = await ossDownload(row.ossId, (e) => {
      if (!e.total) {
        return;
      }
      // 计算下载进度
      const percent = Math.floor((e.loaded / e.total!) * 100);
      // 已经下载
      const current = calculateFileSize(e.loaded);
      // 总大小
      const total = calculateFileSize(e.total!);
      downloadSize.value = $t('pages.common.downloading', {
        current,
        total,
        percent,
      });
    });
    // 从后端获取文件名称
    const [fileInfo] = await ossInfo(row.ossId);
    const fileName = fileInfo?.originalName!;
    downloadByData(data, fileName);
    message.success($t('pages.common.downloadSuccess'));
  } finally {
    hideLoading();
  }
}
</script>

<template>
  <div class="flex flex-col text-[#30343D]">
    <AccessGateCard />
    <div class="mt-2 grid gap-[40px] md:grid-cols-1 lg:grid-cols-2">
      <BalanceSummary v-access:code="['balance:balance:getBalance']" />
      <Payouts v-access:code="['balance:balance:getBalance']" />
    </div>
    <div class="flex flex-col">
      <div class="mb-2 mt-4 flex items-center justify-between">
        <SectionTitle>
          {{ $t('balance.statements') }}
        </SectionTitle>

        <a-button @click="generateModalApi.open()">
          {{ $t('balance.generate') }}
          <RightOutlined class="size-[10px]" />
        </a-button>
      </div>
      <div
        v-access:code="['settlement:billingFileRecord:list']"
        class="h-[calc(100vh-460px)]"
      >
        <BasicTable>
          <template #action="{ row }">
            <a-button
              v-if="
                hasAccessByCodes([
                  'platform:oss:download',
                  'settlement:billingFileRecord:add',
                ]) &&
                (row.fileStatus === 0 || row.ossId)
              "
              size="small"
              type="link"
              :disabled="row.fileStatus === 0"
              @click.stop="handleDownLoad(row)"
            >
              {{
                row.fileStatus === 0
                  ? $t('balance.downloadPending')
                  : $t('pages.common.download')
              }}
            </a-button>
            <Popover v-if="isFailed(row)" :title="$t('balance.partialFailed')">
              <template #content>
                <div class="max-w-80 whitespace-pre-wrap break-all">
                  {{ row.failReason }}
                </div>
              </template>
              <a-button size="small" type="link" danger @click.stop>
                <WarningOutlined />
                {{ $t('balance.partialFailed') }}
              </a-button>
            </Popover>
          </template>
        </BasicTable>
      </div>
    </div>
    <GenerateModal @reload="tableApi.query()" />
  </div>
</template>

<style lang="scss" scoped>
.balance-title {
  font-size: 24px;
  font-weight: 600;
  line-height: 34px;
}
</style>
