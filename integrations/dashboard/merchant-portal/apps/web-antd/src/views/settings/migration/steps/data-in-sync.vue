<script setup lang="tsx">
import type {
  MigrationStatisticsCompleteResponse,
  MigrationStatisticsInProgressResponse,
} from '#/api/migration/model';

import { computed, onMounted, shallowRef } from 'vue';
import { useRouter } from 'vue-router';

import { useVbenModal } from '@vben/common-ui';
import { cn } from '@vben/utils';

import {
  AppstoreOutlined,
  ArrowLeftOutlined,
  BarcodeOutlined,
  CheckCircleFilled,
  ClockCircleOutlined,
  CloudSyncOutlined,
  DatabaseOutlined,
  FileTextOutlined,
  GiftOutlined,
  RiseOutlined,
  SafetyCertificateOutlined,
  TagsOutlined,
  UserOutlined,
  WalletOutlined,
} from '@ant-design/icons-vue';
import {
  Button,
  Card,
  Col,
  Descriptions,
  Row,
  Skeleton,
  Statistic,
  Tag,
  Typography,
} from 'ant-design-vue';

import {
  migrationStatisticsComplete,
  migrationStatisticsInProgress,
} from '#/api/migration';
import { LocalTimeTooltip } from '#/components/common';
import { $t } from '#/locales';

import ActivityFeedCard from '../components/activity-feed-card.vue';
import errorModal from '../components/error-modal.vue';
import { useActivity } from './activity';
import { useMigrationRoute } from './hook';

interface Props {
  taskId: string;
}

const props = defineProps<Props>();
const router = useRouter();

const data = shallowRef<MigrationStatisticsCompleteResponse>();
onMounted(async () => {
  const resp = await migrationStatisticsComplete(props.taskId);
  data.value = resp;
});

const { toMigrationIndex } = useMigrationRoute();

const progressData = shallowRef<MigrationStatisticsInProgressResponse>();
onMounted(async () => {
  const resp = await migrationStatisticsInProgress(props.taskId);
  progressData.value = resp;
});

const { activities } = useActivity(progressData);
const [ErrorModal, errorModalApi] = useVbenModal({
  connectedComponent: errorModal,
});

function handleErrorClick(objectType: string) {
  errorModalApi
    .setData({
      objectType,
      taskId: props.taskId,
    })
    .open();
}

const categoryItems = computed(() => {
  if (!data.value) return [];
  const d = data.value;
  return [
    {
      title: $t('settings.migration.result.customers'),
      value: d.customers.successNum,
      link: '/customers',
      icon: UserOutlined,
      color: 'text-cyan-600',
      bg: 'bg-cyan-50',
    },
    {
      title: $t('settings.migration.result.subscriptions'),
      value: d.subscriptions.successNum,
      link: '/subscriptions',
      icon: FileTextOutlined,
      color: 'text-cyan-600',
      bg: 'bg-cyan-50',
    },
    {
      title: $t('settings.migration.result.products'),
      value: d.products.successNum,
      link: '/products',
      icon: AppstoreOutlined,
      color: 'text-cyan-600',
      bg: 'bg-cyan-50',
    },
    {
      title: $t('settings.migration.result.prices'),
      value: d.prices.successNum,
      link: '/products',
      icon: TagsOutlined,
      color: 'text-cyan-600',
      bg: 'bg-cyan-50',
    },
    {
      title: $t('settings.migration.result.paymentMethods'),
      value: d.paymentMethods.successNum,
      link: '/customers',
      icon: WalletOutlined,
      color: 'text-green-600',
      bg: 'bg-green-50',
    },
    {
      title: $t('settings.migration.result.invoices'),
      value: d.invoices.successNum,
      link: '/subscriptions',
      icon: FileTextOutlined,
      color: 'text-green-600',
      bg: 'bg-green-50',
    },
    {
      title: $t('settings.migration.result.coupons'),
      value: d.coupons.successNum,
      link: '/products',
      tab: 'coupon',
      icon: GiftOutlined,
      color: 'text-green-600',
      bg: 'bg-green-50',
    },
    {
      title: $t('settings.migration.result.promotionCode'),
      value: d.promotionCodes.successNum,
      link: '/products',
      tab: 'coupon',
      icon: BarcodeOutlined,
      color: 'text-green-600',
      bg: 'bg-green-50',
    },
  ];
});

function handleCategoryClick(item: { link: string; tab?: string }) {
  router.push({
    path: item.link,
    state: item.tab ? { tab: item.tab } : undefined,
  });
}
</script>

<template>
  <div
    v-if="data"
    id="data-in-sync"
    class="min-h-screen w-full bg-slate-50 px-4 py-8"
  >
    <div class="mx-auto max-w-6xl">
      <!-- Header Navigation -->
      <div class="mb-8 flex items-center justify-between">
        <Button
          type="text"
          class="flex items-center gap-2 text-slate-500 hover:text-cyan-600"
          @click="toMigrationIndex"
        >
          <ArrowLeftOutlined />
          <span class="font-medium">{{ $t('pages.common.back') }}</span>
        </Button>
      </div>

      <!-- Success Hero Section -->
      <div class="mb-8 overflow-hidden rounded-2xl border bg-white shadow-sm">
        <div class="bg-gradient-to-r from-green-50 to-white p-8 text-center">
          <div class="mb-6 flex justify-center">
            <div
              class="flex h-20 w-20 items-center justify-center rounded-full bg-green-100 shadow-sm"
            >
              <CheckCircleFilled class="text-4xl text-green-500" />
            </div>
          </div>
          <Typography.Title :level="2" class="!mb-2 !text-slate-800">
            {{ $t('settings.migration.result.title') }}
          </Typography.Title>
          <Typography.Paragraph class="mx-auto max-w-2xl text-slate-500">
            {{ $t('settings.migration.result.successDesc') }}
          </Typography.Paragraph>
        </div>

        <!-- Key Metrics Grid -->
        <div class="border-t bg-white p-8">
          <Row :gutter="[32, 32]">
            <Col :span="24" :md="8">
              <Statistic
                :value="data.recordsSynchronizedCount"
                :title="$t('settings.migration.result.recordsSynchronized')"
                class="text-center"
              >
                <template #prefix>
                  <CloudSyncOutlined class="mr-2 text-cyan-500" />
                </template>
              </Statistic>
            </Col>
            <Col :span="24" :md="8">
              <div class="relative text-center">
                <Statistic
                  :value="data.taskSuccessRate"
                  :precision="0"
                  suffix="%"
                  :title="$t('settings.migration.result.successRate')"
                >
                  <template #prefix>
                    <RiseOutlined class="mr-2 text-green-500" />
                  </template>
                </Statistic>
                <div
                  class="absolute right-0 top-1/2 hidden h-12 -translate-y-1/2 border-r border-slate-100 md:block"
                ></div>
                <div
                  class="absolute left-0 top-1/2 hidden h-12 -translate-y-1/2 border-l border-slate-100 md:block"
                ></div>
              </div>
            </Col>
            <Col :span="24" :md="8">
              <Statistic
                :value="data.runningTime"
                :title="$t('settings.migration.result.runningTime')"
                class="text-center"
              >
                <template #prefix>
                  <ClockCircleOutlined class="mr-2 text-cyan-500" />
                </template>
                <template #suffix>
                  <span class="text-xs text-slate-400">{{
                    $t('settings.migration.result.minutes')
                  }}</span>
                </template>
              </Statistic>
            </Col>
          </Row>
        </div>
      </div>

      <!-- Data Status Card -->
      <Card class="mb-6 shadow-sm">
        <template #title>
          <div class="flex items-center gap-2">
            <DatabaseOutlined class="text-cyan-600" />
            <span class="font-semibold text-slate-700">{{
              $t('settings.migration.result.dataBackup')
            }}</span>
          </div>
        </template>
        <template #extra>
          <Tag color="success" class="border-none px-3 py-1">
            {{ $t('settings.migration.result.complete') }}
          </Tag>
        </template>

        <div class="mb-6 rounded-lg bg-cyan-50 p-4">
          <div class="flex items-start gap-3">
            <SafetyCertificateOutlined class="mt-1 text-cyan-600" />
            <div>
              <h4 class="mb-1 font-medium text-cyan-900">
                {{ $t('settings.migration.result.continuousSyncActive') }}
              </h4>
              <p class="text-sm text-cyan-700">
                {{ $t('settings.migration.result.continuousSyncDesc') }}
              </p>
            </div>
          </div>
        </div>

        <Descriptions
          bordered
          :column="{ xxl: 2, xl: 2, lg: 2, md: 1, sm: 1, xs: 1 }"
          size="middle"
        >
          <Descriptions.Item
            :label="$t('settings.migration.result.sourceAccount')"
          >
            <span class="font-medium text-slate-700">{{
              data.accountId || '-'
            }}</span>
          </Descriptions.Item>
          <Descriptions.Item :label="$t('settings.migration.result.startDate')">
            <LocalTimeTooltip :value="data.startDate || '-'" />
          </Descriptions.Item>
          <Descriptions.Item
            :label="$t('settings.migration.result.dataValidation')"
          >
            <Tag color="success">
              {{ $t('settings.migration.result.passed') }}
            </Tag>
          </Descriptions.Item>
          <Descriptions.Item
            :label="$t('settings.migration.result.completionDate')"
          >
            <LocalTimeTooltip :value="data.completionDate || '-'" />
          </Descriptions.Item>
        </Descriptions>
      </Card>

      <!-- Categories Grid -->
      <Card
        class="mb-6 shadow-sm"
        :title="$t('settings.migration.result.categoriesTitle')"
      >
        <Row :gutter="[16, 16]">
          <Col
            :span="12"
            :sm="8"
            :md="6"
            v-for="(item, index) in categoryItems"
            :key="index"
          >
            <div
              class="group cursor-pointer rounded-xl border bg-white p-4 text-center transition-all duration-300 hover:-translate-y-1 hover:shadow-md hover:shadow-cyan-100/50"
              @click="handleCategoryClick(item)"
            >
              <div
                :class="
                  cn(
                    'mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-lg transition-colors group-hover:bg-opacity-80',
                    item.bg,
                  )
                "
              >
                <component :is="item.icon" :class="item.color" />
              </div>
              <div class="mb-1 text-lg font-bold text-slate-800">
                {{ item.value }}
              </div>
              <div class="text-xs text-slate-500">{{ item.title }}</div>
            </div>
          </Col>
        </Row>
      </Card>

      <!-- Right Column: Activity Feed -->
      <Card class="h-full shadow-sm">
        <template #title>
          <span class="font-semibold text-slate-700">{{
            $t('settings.migration.monitor.errorModal.title')
          }}</span>
        </template>
        <ActivityFeedCard
          :activities="activities"
          :auto-refreshing-text="
            $t('settings.migration.monitor.activity.autoRefreshing')
          "
          @error-click="handleErrorClick"
          class="!p-0"
        />
      </Card>
    </div>
    <ErrorModal />
  </div>
  <div v-else class="container mx-auto max-w-6xl p-8">
    <!-- Header Navigation Skeleton -->
    <div class="mb-8 flex items-center justify-between">
      <Skeleton.Button active size="small" style="width: 80px" />
    </div>

    <!-- Hero Section Skeleton -->
    <div class="mb-8 overflow-hidden rounded-2xl border bg-white shadow-sm">
      <div class="p-8 text-center">
        <div class="mb-6 flex justify-center">
          <Skeleton.Avatar active :size="80" />
        </div>
        <div class="flex flex-col items-center gap-2">
          <Skeleton.Input active style="width: 200px; height: 32px" />
          <Skeleton.Input active style="width: 400px" />
        </div>
      </div>

      <!-- Key Metrics Grid Skeleton -->
      <div class="border-t bg-white p-8">
        <Row :gutter="[32, 32]">
          <Col :span="24" :md="8" v-for="i in 3" :key="i">
            <div class="flex flex-col items-center gap-2">
              <Skeleton.Input active style="width: 80px; height: 32px" />
              <Skeleton.Input active size="small" style="width: 60px" />
            </div>
          </Col>
        </Row>
      </div>
    </div>

    <!-- Data Status Card Skeleton -->
    <Card class="mb-6 shadow-sm">
      <template #title>
        <Skeleton.Input active style="width: 150px" />
      </template>
      <div class="mb-6 rounded-lg p-4">
        <Skeleton active :paragraph="{ rows: 2 }" :title="false" />
      </div>

      <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div v-for="i in 4" :key="i" class="flex justify-between border-b py-3">
          <Skeleton.Input active size="small" style="width: 100px" />
          <Skeleton.Input active size="small" style="width: 120px" />
        </div>
      </div>
    </Card>

    <!-- Categories Grid Skeleton -->
    <Card class="mb-6 shadow-sm">
      <template #title>
        <Skeleton.Input active style="width: 150px" />
      </template>
      <Row :gutter="[16, 16]">
        <Col :span="12" :sm="8" :md="6" v-for="i in 8" :key="i">
          <div class="rounded-xl border p-4 text-center">
            <div class="mx-auto mb-3 flex justify-center">
              <Skeleton.Avatar active shape="square" :size="40" />
            </div>
            <div class="flex flex-col items-center gap-2">
              <Skeleton.Input active size="small" style="width: 40px" />
              <Skeleton.Input active size="small" style="width: 60px" />
            </div>
          </div>
        </Col>
      </Row>
    </Card>
  </div>
</template>

<style scoped>
:deep(.ant-card-head) {
  min-height: 56px;
  border-bottom: 1px solid #f1f5f9;
}

:deep(.ant-descriptions-item-label) {
  font-weight: 500;
  color: #64748b;
}

:deep(.ant-descriptions-item-content) {
  color: #334155;
}
</style>
