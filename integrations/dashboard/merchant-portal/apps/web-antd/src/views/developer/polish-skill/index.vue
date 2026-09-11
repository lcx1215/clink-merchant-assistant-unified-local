<script setup lang="ts">
import type { ColumnType } from 'ant-design-vue/es/table';
import type { TablePaginationConfig } from 'ant-design-vue/es/table/interface';

import type {
  DetailDrawerState,
  FailureDetailDrawerState,
  MarketplaceSkillStatus,
  MerchantSkillListItem,
  UploadDrawerState,
} from './type';

import { computed, onMounted, reactive, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';
import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { ClockCircleOutlined, StopOutlined } from '@ant-design/icons-vue';
import {
  Card,
  Input,
  message,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
} from 'ant-design-vue';

import { useMerchantStore } from '#/store/merchant';
import { downloadByData } from '#/utils/file/download';

import {
  merchantSkillDownload,
  merchantSkillList,
  merchantSkillPublish,
  merchantSkillUnpublish,
} from './api';
import DetailDrawer from './detail-drawer.vue';
import FailureDetailDrawerComponent from './failure-detail-drawer.vue';
import PolishSkillHeader from './header.vue';
import {
  buildMarketplacePreviewUrl,
  resolveMarketplaceMerchantId,
} from './preview-link';
import uploadSkillDrawer from './upload-skill-drawer.vue';

type PublishState = 'AFTER_REVIEW' | 'BLOCKED' | 'PUBLISH' | 'UNPUBLISH';

interface MarketplaceSkillRecord {
  category: string;
  outputFileName: string;
  publishState: PublishState;
  skillName: string;
  sourceTaskId: null | string;
  status: MarketplaceSkillStatus;
  taskId: string;
  users: null | number;
  version: string;
  /** 列表展示版本 ID(发布时使用) */
  versionId: string;
}

/** 根据列表展示状态推导发布操作态 */
function resolvePublishState(status: MarketplaceSkillStatus): PublishState {
  switch (status) {
    case 'FAILED': {
      return 'BLOCKED';
    }
    case 'PUBLISHED': {
      return 'UNPUBLISH';
    }
    case 'READY': {
      return 'PUBLISH';
    }
    // UPLOADED / POLISHING 等待审核
    default: {
      return 'AFTER_REVIEW';
    }
  }
}

/** 列表接口数据 -> 表格行数据 */
function mapToRecord(item: MerchantSkillListItem): MarketplaceSkillRecord {
  return {
    taskId: item.skillId,
    skillName: item.name,
    category: item.category,
    version: item.versionNo,
    versionId: item.versionId,
    status: item.listStatus,
    users: item.usersCount,
    publishState: resolvePublishState(item.listStatus),
    outputFileName: `${item.name}.zip`,
    sourceTaskId: null,
  };
}

/** 状态配置: label / value / color 一体, label 走 i18n */
const statusOptions = computed<
  {
    color: string;
    label: string;
    value: MarketplaceSkillStatus;
  }[]
>(() => [
  {
    value: 'PUBLISHED',
    color: 'success',
    label: $t('developer.marketplace.status.PUBLISHED'),
  },
  {
    value: 'UPLOADED',
    color: 'warning',
    label: $t('developer.marketplace.status.UPLOADED'),
  },
  {
    value: 'POLISHING',
    color: 'processing',
    label: $t('developer.marketplace.status.POLISHING'),
  },
  {
    value: 'READY',
    color: 'blue',
    label: $t('developer.marketplace.status.READY'),
  },
  {
    value: 'FAILED',
    color: 'error',
    label: $t('developer.marketplace.status.FAILED'),
  },
]);

/** 状态 -> 配置项 快速查找 */
const statusMap = computed(
  () => new Map(statusOptions.value.map((item) => [item.value, item])),
);

const columns = computed<ColumnType<MarketplaceSkillRecord>[]>(() => [
  {
    title: $t('developer.polishSkill.columnSkill'),
    dataIndex: 'skill',
    width: '32%',
  },
  {
    title: $t('developer.polishSkill.status'),
    dataIndex: 'status',
    width: 220,
  },
  {
    title: $t('developer.polishSkill.columnMarketplaceMetrics'),
    dataIndex: 'metrics',
    width: 180,
  },
  {
    title: $t('developer.polishSkill.action'),
    dataIndex: 'action',
    width: 360,
  },
  {
    title: $t('developer.polishSkill.columnPublish'),
    dataIndex: 'publish',
    align: 'right',
    width: 180,
  },
]);

const loading = ref(false);
const merchantStore = useMerchantStore();
const dataSource = ref<MarketplaceSkillRecord[]>([]);
/** 接口返回的完整列表(已由后端按 status/keyword 过滤), 分页在前端本地处理 */
const allRows = ref<MarketplaceSkillRecord[]>([]);
const searchForm = reactive<{
  skillName?: string;
  status?: MarketplaceSkillStatus;
}>({});
const pagination = reactive<TablePaginationConfig>({
  current: 1,
  pageSize: 10,
  total: 0,
  showSizeChanger: true,
  showTotal: (total) => $t('developer.polishSkill.total', { total }),
});

/** 本地分页, 从缓存的完整列表中切片 */
function loadList() {
  const current = pagination.current ?? 1;
  const pageSize = pagination.pageSize ?? 10;
  const start = (current - 1) * pageSize;

  dataSource.value = allRows.value.slice(start, start + pageSize);
  pagination.total = allRows.value.length;
}

/** 请求列表接口(过滤由后端处理), 缓存后本地分页 */
async function fetchList() {
  loading.value = true;
  try {
    const list = await merchantSkillList({
      keyword: searchForm.skillName?.trim() || undefined,
      status: searchForm.status,
    });
    allRows.value = (list ?? []).map((item) => mapToRecord(item));
    loadList();
  } finally {
    loading.value = false;
  }
}

function handleSearch() {
  pagination.current = 1;
  fetchList();
}

function handleReset() {
  searchForm.skillName = undefined;
  searchForm.status = undefined;
  pagination.current = 1;
  fetchList();
}

function handleTableChange(page: TablePaginationConfig) {
  pagination.current = page.current ?? 1;
  pagination.pageSize = page.pageSize ?? 10;
  loadList();
}

const headerRef = ref<InstanceType<typeof PolishSkillHeader>>();

const [UploadSkillDrawer, uploadDrawerApi] = useVbenDrawer({
  connectedComponent: uploadSkillDrawer,
});

const [SkillDetailDrawer, detailDrawerApi] = useVbenDrawer({
  connectedComponent: DetailDrawer,
});

const [FailureDetailDrawer, failureDetailDrawerApi] = useVbenDrawer({
  connectedComponent: FailureDetailDrawerComponent,
});

function handleUploadSkill() {
  const d: UploadDrawerState = { mode: 'create' };
  uploadDrawerApi.setData(d).open();
}

function handleReupload(record: MarketplaceSkillRecord) {
  const d: UploadDrawerState = {
    mode: 'reupload',
    skillId: record.taskId,
  };
  uploadDrawerApi.setData(d).open();
}

function handleFailureReupload(skillId: string) {
  const d: UploadDrawerState = {
    mode: 'reupload',
    skillId,
  };
  uploadDrawerApi.setData(d).open();
}

const downloadingId = ref<string>();

/** 下载 Skill 输出包: 按当前列表展示版本下载 zip 二进制流 */
async function handleDownload(record: MarketplaceSkillRecord) {
  downloadingId.value = record.taskId;
  try {
    const blob = await merchantSkillDownload(record.taskId, record.versionId);
    downloadByData(blob, record.outputFileName, 'application/zip');
    message.success($t('developer.polishSkill.downloadSuccess'));
  } catch (error) {
    console.error(error);
    message.error($t('developer.polishSkill.downloadFailed'));
  } finally {
    downloadingId.value = undefined;
  }
}

/** 查看: 失败状态展示失败详情, 其它状态展示 Skill 详情 */
function handleView(record: MarketplaceSkillRecord) {
  if (record.status === 'FAILED') {
    const d: FailureDetailDrawerState = {
      skillId: record.taskId,
      skillName: record.skillName,
    };
    failureDetailDrawerApi.setData(d).open();
    return;
  }
  const d: DetailDrawerState = {
    skillId: record.taskId,
  };
  detailDrawerApi.setData(d).open();
}

function handleUpdate(record: MarketplaceSkillRecord) {
  const d: UploadDrawerState = {
    mode: 'edit',
    skillId: record.taskId,
    status: record.status,
  };
  uploadDrawerApi.setData(d).open();
}

/** 正在发布/下架的 Skill ID */
const publishingId = ref<string>();

async function refreshMarketplaceData() {
  await Promise.allSettled([fetchList(), headerRef.value?.refreshSummary()]);
}

/** 发布 Skill 到官网: 需指定当前展示版本 ID */
async function handlePublish(record: MarketplaceSkillRecord) {
  publishingId.value = record.taskId;
  try {
    await merchantSkillPublish(record.taskId, record.versionId);
    message.success($t('developer.polishSkill.publishSuccess'));
    await refreshMarketplaceData();
  } catch (error) {
    console.error(error);
    message.error($t('developer.polishSkill.publishFailed'));
  } finally {
    publishingId.value = undefined;
  }
}

/** 下架 Skill 官网展示 */
async function handleUnpublish(record: MarketplaceSkillRecord) {
  publishingId.value = record.taskId;
  try {
    await merchantSkillUnpublish(record.taskId);
    message.success($t('developer.polishSkill.unpublishSuccess'));
    await refreshMarketplaceData();
  } catch (error) {
    console.error(error);
    message.error($t('developer.polishSkill.unpublishFailed'));
  } finally {
    publishingId.value = undefined;
  }
}

function canDownload(record: MarketplaceSkillRecord) {
  return record.status === 'PUBLISHED' || record.status === 'READY';
}

function canUpdate(record: MarketplaceSkillRecord) {
  return record.status === 'PUBLISHED' || record.status === 'READY';
}

function hasMarketplaceMetrics(record: MarketplaceSkillRecord) {
  return record.status === 'PUBLISHED' || (record.users ?? 0) > 0;
}

function formatNumber(value?: null | number) {
  return new Intl.NumberFormat('en-US').format(value ?? 0);
}

onMounted(fetchList);

function handleToLink() {
  const merchantId = resolveMarketplaceMerchantId(
    merchantStore.lastSelectedMerchantId,
    merchantStore.currentMechantId,
  );
  const link = buildMarketplacePreviewUrl(import.meta.env.MODE, merchantId);
  if (link) {
    window.open(link);
  }
}
</script>

<template>
  <div>
    <PolishSkillHeader
      ref="headerRef"
      @upload="handleUploadSkill"
      @preview="handleToLink"
    />

    <Card :title="$t('developer.marketplace.mySkills')">
      <div :class="cn('mb-4 flex flex-wrap items-center gap-3')">
        <Input
          v-model:value="searchForm.skillName"
          :placeholder="$t('developer.polishSkill.skillName')"
          allow-clear
          class="w-[220px]"
          @press-enter="handleSearch"
        />
        <Select
          v-model:value="searchForm.status"
          :placeholder="$t('developer.polishSkill.status')"
          allow-clear
          class="w-[160px]"
          :options="statusOptions"
        />
        <a-button type="primary" @click="handleSearch">
          {{ $t('developer.polishSkill.query') }}
        </a-button>
        <a-button @click="handleReset">
          {{ $t('developer.polishSkill.reset') }}
        </a-button>
      </div>

      <Table
        :columns="columns"
        :data-source="dataSource"
        :loading="loading"
        :pagination="pagination"
        row-key="taskId"
        @change="handleTableChange"
      >
        <template #bodyCell="{ record, column }">
          <template v-if="column.dataIndex === 'skill'">
            <div class="min-w-0 py-1">
              <div
                :class="
                  cn(
                    'text-foreground truncate text-[15px] font-semibold leading-6',
                  )
                "
              >
                {{ record.skillName }}
              </div>
              <div :class="cn('mt-1.5 flex flex-wrap items-center gap-1.5')">
                <span
                  :class="
                    cn(
                      'inline-flex items-center rounded px-1.5 py-0.5',
                      'bg-muted text-muted-foreground text-xs font-medium',
                    )
                  "
                >
                  {{ record.category }}
                </span>
                <span
                  :class="
                    cn(
                      'inline-flex items-center rounded px-1.5 py-0.5',
                      'bg-muted text-muted-foreground font-mono text-xs',
                    )
                  "
                >
                  {{ record.version }}
                </span>
              </div>
            </div>
          </template>

          <template v-if="column.dataIndex === 'status'">
            <Tag :bordered="true" :color="statusMap.get(record.status)?.color">
              {{ statusMap.get(record.status)?.label }}
            </Tag>
          </template>

          <template v-if="column.dataIndex === 'metrics'">
            <div
              v-if="hasMarketplaceMetrics(record as MarketplaceSkillRecord)"
              :class="cn('flex items-baseline gap-1.5 py-0.5 text-xs')"
            >
              <span class="text-muted-foreground font-semibold">
                {{ $t('developer.polishSkill.metricsUsers') }}
              </span>
              <strong
                class="text-foreground font-mono text-[13px] font-semibold tabular-nums"
              >
                {{ formatNumber(record.users) }}
              </strong>
            </div>
            <span
              :class="
                cn(
                  'text-muted-foreground inline-flex py-0.5 text-xs font-medium',
                )
              "
              v-else
            >
              {{ $t('developer.polishSkill.noMetricsYet') }}
            </span>
          </template>

          <template v-if="column.dataIndex === 'action'">
            <Space :size="8" wrap>
              <a-button
                v-if="canDownload(record as MarketplaceSkillRecord)"
                v-access:code="['portal:skillmarketplace:download']"
                type="primary"
                size="small"
                :loading="downloadingId === record.taskId"
                @click="handleDownload(record as MarketplaceSkillRecord)"
              >
                {{ $t('developer.polishSkill.download') }}
              </a-button>

              <a-button
                v-if="canUpdate(record as MarketplaceSkillRecord)"
                v-access:code="['portal:skillmarketplace:edit']"
                size="small"
                @click="handleUpdate(record as MarketplaceSkillRecord)"
              >
                {{ $t('developer.polishSkill.update') }}
              </a-button>

              <a-button
                v-if="record.status === 'FAILED'"
                v-access:code="['portal:skillmarketplace:edit']"
                type="primary"
                size="small"
                @click="handleReupload(record as MarketplaceSkillRecord)"
              >
                {{ $t('developer.polishSkill.reupload') }}
              </a-button>

              <a-button
                v-if="record.status !== 'POLISHING'"
                v-access:code="[
                  record.status === 'FAILED'
                    ? 'portal:skillmarketplace:list'
                    : 'portal:skillmarketplace:query',
                ]"
                :danger="record.status === 'FAILED'"
                size="small"
                @click="handleView(record as MarketplaceSkillRecord)"
              >
                {{
                  record.status === 'FAILED'
                    ? $t('developer.polishSkill.viewFailure')
                    : $t('developer.polishSkill.view')
                }}
              </a-button>
            </Space>
          </template>

          <template v-if="column.dataIndex === 'publish'">
            <Popconfirm
              v-if="record.publishState === 'PUBLISH'"
              :title="
                $t('developer.polishSkill.publishConfirm', {
                  name: record.skillName,
                })
              "
              :ok-text="$t('developer.polishSkill.confirm')"
              :cancel-text="$t('developer.polishSkill.cancel')"
              @confirm="handlePublish(record as MarketplaceSkillRecord)"
            >
              <a-button
                v-access:code="['portal:skillmarketplace:publish']"
                type="primary"
                size="small"
                :loading="publishingId === record.taskId"
              >
                {{ $t('developer.polishSkill.publish') }}
              </a-button>
            </Popconfirm>

            <Popconfirm
              v-else-if="record.publishState === 'UNPUBLISH'"
              :title="
                $t('developer.polishSkill.unpublishConfirm', {
                  name: record.skillName,
                })
              "
              :ok-text="$t('developer.polishSkill.confirm')"
              :cancel-text="$t('developer.polishSkill.cancel')"
              @confirm="handleUnpublish(record as MarketplaceSkillRecord)"
            >
              <a-button
                v-access:code="['portal:skillmarketplace:publish']"
                size="small"
                :loading="publishingId === record.taskId"
              >
                {{ $t('developer.polishSkill.unpublish') }}
              </a-button>
            </Popconfirm>

            <span
              v-else-if="record.publishState === 'AFTER_REVIEW'"
              :class="
                cn(
                  'inline-flex items-center gap-1.5 text-[13px] font-medium',
                  'text-muted-foreground',
                )
              "
            >
              <ClockCircleOutlined class="text-[12px]" />
              {{ $t('developer.polishSkill.afterReview') }}
            </span>

            <span
              v-else
              :class="
                cn(
                  'inline-flex items-center gap-1.5 text-[13px] font-medium',
                  'text-red-500 dark:text-red-400',
                )
              "
            >
              <StopOutlined class="text-[12px]" />
              {{ $t('developer.polishSkill.blocked') }}
            </span>
          </template>
        </template>
      </Table>
    </Card>

    <UploadSkillDrawer @reload="fetchList" />
    <SkillDetailDrawer />
    <FailureDetailDrawer @reupload="handleFailureReupload" />
  </div>
</template>
