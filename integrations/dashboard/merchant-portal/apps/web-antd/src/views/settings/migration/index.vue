<script setup lang="tsx">
import type { ColumnsType } from 'ant-design-vue/es/table';

import type { MigrationDashBoardData } from '#/api/migration/model';

import { h, onMounted, ref, shallowRef } from 'vue';
import { useRouter } from 'vue-router';

import { DictEnum } from '@vben/constants';
import { cn } from '@vben/utils';

import {
  AppstoreOutlined,
  CheckCircleOutlined,
  CloudUploadOutlined,
  PlusOutlined,
  SyncOutlined,
} from '@ant-design/icons-vue';
import { Card, Modal, Progress, Space, Table } from 'ant-design-vue';
// const isProd = import.meta.env.MODE === 'production';
// const isUAT = import.meta.env.MODE === 'uat';
// const isProd = import.meta.env.MODE === 'production';

import { migrationTaskDashboard } from '#/api/migration';
import { requestClient } from '#/api/request';
import { LocalTimeTooltip } from '#/components/common';
import { $t } from '#/locales';
import { renderDict } from '#/utils/render';

import HomeStatistics from './components/home-statistics.vue';
import MigrationDashboardSkeleton from './components/migration-dashboard-skeleton.vue';
import { useMigrationRoute } from './steps/hook';

const iconClass = cn('text-[28px]');

const columns: ColumnsType = [
  {
    title: $t('settings.migration.dashboard.table.accountId'),
    dataIndex: 'stripeAccountId',
    customRender({ value }) {
      return <span class={'font-mono text-[14px]'}>{value}</span>;
    },
  },
  {
    title: $t('settings.migration.dashboard.table.type'),
    dataIndex: 'migrationType',
    customRender({ value }) {
      return renderDict(value, DictEnum.migration_type);
    },
  },
  {
    title: $t('pages.common.status'),
    dataIndex: 'entityMigrationStatus',
    customRender({ value }) {
      return renderDict(value, DictEnum.entity_migration_status);
    },
  },
  {
    title: $t('settings.migration.dashboard.table.progress'),
    dataIndex: 'progress',
  },
  {
    title: $t('settings.migration.dashboard.table.lastUpdate'),
    dataIndex: 'updateTime',
    customRender({ value }) {
      return <LocalTimeTooltip value={value} />;
    },
  },
  {
    title: $t('settings.migration.dashboard.table.actions'),
    dataIndex: 'actions',
  },
];

const router = useRouter();
function handleAdd() {
  router.push('/settings/migration/configuration');
}

const loading = ref(false);
const data = shallowRef<MigrationDashBoardData | null>(null);
async function loadData() {
  loading.value = true;

  const resp = await migrationTaskDashboard();
  data.value = resp;

  loading.value = false;
}
onMounted(loadData);

// 已经链接 但是没进行下一步我草
function handleConnected(taskId: string) {
  router.push({
    path: `/settings/migration/configuration/${taskId}`,
    query: { type: 'connected' },
  });
}

function handlePreview(taskId?: string) {
  router.push({
    path: `/settings/migration/configuration/${taskId}`,
    query: { type: 'preview' },
  });
}

async function handleDelete(taskId: string) {
  Modal.confirm({
    title: $t('settings.migration.dashboard.cleanup.title'),
    content: $t('settings.migration.dashboard.cleanup.content'),
    centered: true,
    onOk: async () => {
      await requestClient.deleteWithMsg(`/migration/task/deleteMigrationTask`, {
        params: { taskId },
      });
      data.value = null;
      loadData();
    },
  });
}

const {
  topMigrationMonitor,
  toResultPage,
  toSyncCardPage,
  toOrdermigrationPage,
} = useMigrationRoute();
</script>

<template>
  <div v-if="data" class="container py-5">
    <!-- 顶部 -->
    <Card size="small" :bordered="false">
      <div :class="cn('flex items-center justify-between')">
        <div :class="cn('flex items-center gap-3')">
          <span
            class="icon-[logos--stripe]"
            style="width: 4.79em; height: 2em"
          ></span>
          <span :class="cn('text-[21px] font-bold')">{{
            $t('settings.migration.dashboard.title')
          }}</span>
        </div>
        <Space>
          <a-button type="primary" :icon="h(PlusOutlined)" @click="handleAdd">
            {{ $t('settings.migration.dashboard.new') }}
          </a-button>
        </Space>
      </div>
    </Card>

    <!-- 中间统计显示 -->
    <div :class="cn('grid grid-cols-4 gap-4', 'mt-5')">
      <HomeStatistics
        :title="$t('settings.migration.dashboard.stats.total')"
        :value="data.totalNum"
      >
        <template #right>
          <AppstoreOutlined :class="cn(iconClass, 'text-blue-500')" />
        </template>
      </HomeStatistics>
      <HomeStatistics
        :title="$t('settings.migration.dashboard.stats.active')"
        :value="data.fullyMigratedNum"
      >
        <template #right>
          <CheckCircleOutlined :class="cn(iconClass, 'text-green-500')" />
        </template>
      </HomeStatistics>
      <HomeStatistics
        :title="$t('settings.migration.dashboard.stats.sync')"
        :value="data.synchronizingNum"
      >
        <template #right>
          <SyncOutlined :class="cn(iconClass, 'text-orange-500')" />
        </template>
      </HomeStatistics>
      <HomeStatistics
        :title="$t('settings.migration.dashboard.stats.ready')"
        :value="data.mirroringNum"
      >
        <template #right>
          <CloudUploadOutlined :class="cn(iconClass, 'text-gray-500')" />
        </template>
      </HomeStatistics>
    </div>

    <div
      :class="cn('flex flex-col', 'rounded-[6px] border p-4', 'mt-6 bg-white')"
    >
      <div :class="cn('flex flex-col', 'border-b pb-4')">
        <span :class="cn('text-lg font-semibold')">{{
          $t('settings.migration.dashboard.overview.title')
        }}</span>
        <span :class="cn('text-[#1A1A1A99]')">{{
          $t('settings.migration.dashboard.overview.desc')
        }}</span>
      </div>

      <Table
        :pagination="false"
        :columns="columns"
        size="middle"
        :data-source="data.migrationTaskDetailResponseList"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'actions'">
            <template v-if="record.progress !== 100">
              <a-button
                v-if="record.migrationTaskStatus === 'Connected'"
                type="primary"
                size="small"
                @click="handleConnected(record.taskId)"
              >
                {{ $t('settings.migration.dashboard.actions.pending') }}
              </a-button>

              <a-button
                v-if="record.migrationTaskStatus === 'Synchronizing'"
                type="primary"
                size="small"
                @click="handlePreview(record.taskId)"
              >
                {{ $t('settings.migration.dashboard.actions.viewProgress') }}
              </a-button>

              <a-button
                v-if="
                  (record.migrationTaskStatus === 'Mirroring' ||
                    record.migrationTaskStatus === 'Paused') &&
                  record.entityMigrationStatus !== 'COMPLETE'
                "
                type="primary"
                size="small"
                @click="topMigrationMonitor(record.taskId)"
              >
                {{ $t('settings.migration.dashboard.actions.viewProgress') }}
              </a-button>
            </template>
            <template v-if="record.entityMigrationStatus === 'COMPLETE'">
              <Space>
                <a-button
                  type="primary"
                  size="small"
                  @click="toResultPage(record.taskId)"
                >
                  {{ $t('settings.migration.dashboard.actions.info') }}
                </a-button>

                <a-button size="small" @click="toSyncCardPage(record.taskId)">
                  {{ $t('settings.migration.dashboard.actions.syncCard') }}
                </a-button>

                <a-button
                  size="small"
                  @click="toOrdermigrationPage(record.taskId)"
                >
                  {{
                    $t('settings.migration.dashboard.actions.orderMigration')
                  }}
                </a-button>
              </Space>
            </template>

            <a-button
              v-if="
                ['Connected', 'Synchronizing'].includes(
                  record.migrationTaskStatus,
                )
              "
              class="ml-2"
              size="small"
              danger
              @click="handleDelete(record.taskId)"
            >
              {{ $t('settings.migration.dashboard.actions.delete') }}
            </a-button>
          </template>

          <template v-if="column.dataIndex === 'progress'">
            <Progress class="pr-2" :percent="record.progress ?? 0" />
          </template>
        </template>
      </Table>
    </div>
  </div>

  <MigrationDashboardSkeleton v-else />
</template>

<style lang="scss" scoped>
:deep(.ant-progress) {
  margin-bottom: 3px !important;
}
</style>
