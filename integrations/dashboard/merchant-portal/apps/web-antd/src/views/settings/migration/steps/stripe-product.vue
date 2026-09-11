<script setup lang="tsx">
import type { RadioChangeEvent } from 'ant-design-vue';

import type { VxeGridProps } from '#/adapter/vxe-table';

import { ref } from 'vue';

import { cn } from '@vben/utils';

import {
  Card,
  Image,
  message,
  Modal,
  RadioButton,
  RadioGroup,
  Spin,
  Tag,
} from 'ant-design-vue';
import dayjs from 'dayjs';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getStripeProductList, reviewMigrationData } from '#/api/migration';
import { LocalTimeTooltip } from '#/components/common';
import { $t } from '#/locales';
import { fallbackImageBase64 } from '#/views/system/oss/data';

import { useMigrationRoute } from './hook';

interface Props {
  taskId: string;
}

const props = defineProps<Props>();

const { topMigrationPreview } = useMigrationRoute();

const total = ref(0);
const current = ref('all');
const gridOptions: VxeGridProps = {
  checkboxConfig: {
    // 高亮
    highlight: true,
    // 翻页时保留选中状态
    reserve: true,
    trigger: current.value === 'all' ? 'default' : 'row',
    checkMethod: () => {
      return current.value !== 'all';
    },
  },
  columns: [
    {
      type: 'checkbox',
      width: 60,
    },
    {
      title: $t('product.detail.productId'),
      field: 'id',
      slots: {
        default: ({ row }) => {
          return <span class={'font-mono'}>{row.id}</span>;
        },
      },
    },
    {
      title: $t('product.image'),
      field: 'image',
      width: 150,
      slots: {
        default: ({ row }) => {
          const { images } = row;
          const url = images?.[0] || '';
          return (
            <Image
              fallback={fallbackImageBase64}
              height="50px"
              key={row.Id}
              src={url}
            >
              {{
                placeholder: () => (
                  <div class="flex size-full items-center justify-center">
                    <Spin />
                  </div>
                ),
              }}
            </Image>
          );
        },
      },
    },

    {
      title: $t('product.name'),
      field: 'name',
    },
    {
      title: $t('product.status'),
      field: 'active',
      slots: {
        default: ({ row }) => {
          if (row.active) {
            return <Tag color="green">{$t('product.active')}</Tag>;
          }
          return <Tag color="red">{$t('product.inactive')}</Tag>;
        },
      },
    },
    {
      title: $t('product.createdAt'),
      field: 'created',
      slots: {
        default: ({ row }) => {
          const value = dayjs.unix(row.created).format('YYYY-MM-DD HH:mm:ss');
          return <LocalTimeTooltip value={value} />;
        },
      },
    },
    {
      title: $t('product.updatedAt'),
      field: 'updated',
      slots: {
        default: ({ row }) => {
          const value = dayjs.unix(row.updated).format('YYYY-MM-DD HH:mm:ss');
          return <LocalTimeTooltip value={value} />;
        },
      },
    },
  ],
  height: 'auto',
  keepSource: true,
  pagerConfig: {
    enabled: false,
  },
  proxyConfig: {
    ajax: {
      query: async () => {
        const resp = await getStripeProductList(props.taskId);
        total.value = resp.length;
        return {
          rows: resp,
          total: resp.length,
        };
      },
    },
  },
  rowConfig: {
    keyField: 'id',
  },
  toolbarConfig: {
    enabled: true,
    custom: false,
    // 最大化
    zoom: false,
    // 刷新
    refresh: {
      // 默认为reload 修改为在当前页刷新
      code: 'query',
    },
  },
  rowClassName: 'cursor-pointer',
};

const [BasicTable, tableApi] = useVbenVxeGrid({
  gridOptions,
});

function handleCurrentChange(e: RadioChangeEvent) {
  const value = e.target.value;
  const isAllSelect = value === 'all';
  tableApi.setGridOptions({
    checkboxConfig: {
      trigger: isAllSelect ? 'default' : 'row',
    },
  });

  const showCheckboxColumn = !isAllSelect;
  if (showCheckboxColumn) {
    console.log('show');
    tableApi.grid.showColumn('checkbox');
  } else {
    tableApi.grid.hideColumn('checkbox');
  }
}

function handleConfirm() {
  const isAll = current.value === 'all';

  const checkedRows = tableApi.grid.getCheckboxRecords();

  if (!isAll && checkedRows.length === 0) {
    message.warning(
      $t('settings.migration.preview.productSelection.selectAtLeastOne'),
    );
    return;
  }

  const confirmText = isAll
    ? $t('settings.migration.preview.productSelection.contentAll')
    : $t('settings.migration.preview.productSelection.contentSelected', [
        checkedRows.length,
      ]);

  const allIds = tableApi.grid.getData().map((item) => item.id);

  Modal.confirm({
    title: $t('settings.migration.preview.productSelection.confirmTitle'),
    content: confirmText,
    onOk: async () => {
      const stripeProductIds = isAll
        ? allIds
        : checkedRows.map((item) => item.id);
      await reviewMigrationData(props.taskId, stripeProductIds);
      topMigrationPreview(props.taskId);
    },
  });
}
</script>

<template>
  <div :class="cn('flex flex-col')">
    <div :class="cn('flex items-center justify-between', 'mb-6')">
      <div :class="cn('flex items-center gap-2')">
        <span :class="cn('text-xl font-bold')">{{
          $t('settings.migration.preview.productSelection.pageTitle')
        }}</span>
        <span :class="cn('text-[#1a1a1a99]')"> ({{ taskId }}) </span>
      </div>

      <a-button type="primary" @click="handleConfirm">
        {{
          $t('settings.migration.preview.productSelection.continueToOverview')
        }}
      </a-button>
    </div>

    <Card :title="$t('settings.migration.preview.productSelection.title')">
      <p class="mb-4 text-sm text-[#1a1a1a99]">
        {{ $t('settings.migration.preview.productSelection.desc') }}
      </p>
      <div class="h-[600px]">
        <BasicTable>
          <template #toolbar-actions>
            <RadioGroup v-model:value="current" @change="handleCurrentChange">
              <RadioButton value="all">
                {{ $t('settings.migration.preview.productSelection.all') }}(
                <span class="opacity-50">
                  {{
                    $t(
                      'settings.migration.preview.productSelection.totalCount',
                      [total],
                    )
                  }}
                </span>
                )
              </RadioButton>
              <RadioButton value="selected">
                {{ $t('settings.migration.preview.productSelection.selected') }}
              </RadioButton>
            </RadioGroup>
          </template>
        </BasicTable>
      </div>
    </Card>
  </div>
</template>

<style lang="scss" scoped>
:deep(.vxe-grid) {
  padding: 0;
}
</style>
