<script setup lang="tsx">
import type { MigrationStatisticsInProgressResponse } from '#/api/migration/model';

import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { cn } from '@vben/utils';

import {
  ArrowLeftOutlined,
  PauseOutlined,
  PlayCircleOutlined,
} from '@ant-design/icons-vue';
import { Button, Card, Modal, Progress, Skeleton, Spin } from 'ant-design-vue';

import {
  migrationStatisticsInProgress,
  pauseMigration,
  resumeMigration,
} from '#/api/migration';
import { $t } from '#/locales';

import ActivityFeedCard from '../components/activity-feed-card.vue';
import errorModal from '../components/error-modal.vue';
import MigrationProgressCard from '../components/migration-progress-card.vue';
import { useMigrationRoute } from './hook';

interface Props {
  taskId: string;
}

const props = defineProps<Props>();

interface Activity {
  name: string;
  processed: string;
  errors: string;
  icon: string;
  key: string;
}
const activities = computed<Activity[]>(() => {
  if (!data.value) return [];
  const d = data.value;
  return [
    {
      name: $t('settings.migration.result.customers'),
      processed: String(d.customers.successNum),
      errors: String(d.customers.failNum),
      icon: 'i-mdi-account-group-outline',
      key: d.customers.objectType,
    },
    {
      name: $t('settings.migration.result.products'),
      processed: String(d.products.successNum),
      errors: String(d.products.failNum),
      icon: 'i-mdi-tag-outline',
      key: d.products.objectType,
    },
    {
      name: $t('settings.migration.result.paymentMethods'),
      processed: String(d.paymentMethods.successNum),
      errors: String(d.paymentMethods.failNum),
      icon: 'i-mdi-credit-card-outline',
      key: d.paymentMethods.objectType,
    },
    {
      name: $t('settings.migration.result.subscriptions'),
      processed: String(d.subscriptions.successNum),
      errors: String(d.subscriptions.failNum),
      icon: 'i-mdi-file-document-outline',
      key: d.subscriptions.objectType,
    },
    {
      name: $t('settings.migration.result.prices'),
      processed: String(d.prices.successNum),
      errors: String(d.prices.failNum),
      icon: 'i-mdi-currency-usd',
      key: d.prices.objectType,
    },
    {
      name: $t('settings.migration.result.invoices'),
      processed: String(d.invoices.successNum),
      errors: String(d.invoices.failNum),
      icon: 'i-mdi-file-invoice-outline',
      key: d.invoices.objectType,
    },
    {
      name: $t('settings.migration.result.promotionCode'),
      processed: String(d.promotionCodes.successNum),
      errors: String(d.promotionCodes.failNum),
      icon: 'i-mdi-tag-outline',
      key: d.promotionCodes.objectType,
    },
    {
      name: $t('settings.migration.result.coupons'),
      processed: String(d.coupons.successNum),
      errors: String(d.coupons.failNum),
      icon: 'i-mdi-tag-outline',
      key: d.coupons.objectType,
    },
  ];
});

const data = shallowRef<MigrationStatisticsInProgressResponse>();
const loading = ref(false);
async function reload() {
  if (timeoutId.value) {
    clearTimeout(timeoutId.value);
  }
  loading.value = true;

  const resp = await migrationStatisticsInProgress(props.taskId);
  console.log(resp);
  data.value = resp;

  // 不为暂停 定时刷新
  if (resp.status !== 'Paused') {
    timeoutId.value = setTimeout(() => {
      reload();
    }, 5000);
  }

  if (resp.status === 'Mirroring' && resp.taskProgress === 100) {
    if (timeoutId.value) {
      clearTimeout(timeoutId.value);
    }
    Modal.success({
      title: $t('settings.migration.monitor.completedModal.title'),
      content: $t('settings.migration.monitor.completedModal.content'),
      centered: true,
      maskClosable: false,
      onOk: () => toResultPage(props.taskId),
    });
  }

  loading.value = false;
}

const timeoutId = ref<NodeJS.Timeout | null>(null);
onMounted(reload);
onUnmounted(() => {
  if (timeoutId.value) {
    clearTimeout(timeoutId.value);
  }
});

function handlePause() {
  Modal.confirm({
    title: $t('settings.migration.monitor.pauseConfirm.title'),
    content: () => (
      <div class={'flex flex-col gap-1'}>
        <span>{$t('settings.migration.monitor.pauseConfirm.content')}</span>
        <span class={'font-medium text-red-500'}>
          {$t('settings.migration.monitor.pauseBtnWarning')}
        </span>
      </div>
    ),
    okType: 'danger',
    onOk: async () => {
      await pauseMigration(props.taskId);
      reload();
    },
  });
}

async function handleResume() {
  Modal.confirm({
    title: $t('settings.migration.monitor.resumeConfirm.title'),
    content: $t('settings.migration.monitor.resumeConfirm.content'),
    okType: 'primary',
    onOk: async () => {
      await resumeMigration(props.taskId);
      reload();
    },
  });
}

const { toMigrationIndex, toResultPage } = useMigrationRoute();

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
</script>

<template>
  <div v-if="data" :class="cn('bg-background text-foreground flex flex-col')">
    <!-- Header -->
    <div class="mb-6 flex items-center justify-between">
      <div class="flex items-center gap-3">
        <Button
          class="flex h-8 w-8 items-center justify-center"
          type="default"
          @click="toMigrationIndex"
        >
          <ArrowLeftOutlined />
        </Button>
        <div>
          <h1 class="text-xl font-semibold">
            {{ data.accountId }} - {{ data.accountName }}
          </h1>
          <p class="text-muted-foreground">
            {{ $t('settings.migration.monitor.header.status') }}
          </p>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <Button
          v-if="data.status !== 'Paused' && data.taskProgress < 100"
          type="default"
          @click="handlePause"
        >
          <PauseOutlined />
          {{ $t('settings.migration.monitor.pauseBtn') }}
        </Button>

        <Button
          v-if="data.status === 'Paused' && data.taskProgress < 100"
          type="primary"
          @click="handleResume"
        >
          <PlayCircleOutlined />
          {{ $t('settings.migration.monitor.resumeBtn') }}
        </Button>
      </div>
    </div>

    <!-- Main Content -->
    <Spin :spinning="loading">
      <div class="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <!-- Left Column -->
        <div class="flex flex-col gap-6 lg:col-span-2">
          <MigrationProgressCard
            :title="$t('settings.migration.monitor.progress.title')"
            :sub-title="$t('settings.migration.monitor.progress.subTitle')"
            :overall-label="$t('settings.migration.monitor.progress.overall')"
            :percent="data.taskProgress"
            :started-text="
              $t('settings.migration.monitor.progress.startedAt', [
                data.startDate,
              ])
            "
            :eta-text="
              $t('settings.migration.monitor.progress.etaHours', [
                data.estCompletion,
              ])
            "
          />
          <ActivityFeedCard
            :activities="activities"
            :title="$t('settings.migration.monitor.activity.title')"
            :auto-refreshing-text="
              $t('settings.migration.monitor.activity.autoRefreshing')
            "
            @error-click="handleErrorClick"
          />
        </div>

        <!-- Right Column -->
        <div class="flex flex-col gap-6">
          <!-- Migration Details -->
          <Card>
            <h2 class="mb-4 text-lg font-semibold">
              {{ $t('settings.migration.monitor.details.title') }}
            </h2>
            <div class="flex flex-col gap-3">
              <div class="flex justify-between text-sm">
                <span class="text-muted-foreground">{{
                  $t('settings.migration.monitor.details.account')
                }}</span>
                <span class="font-semibold">
                  {{ data.accountId }} - {{ data.accountName }}
                </span>
              </div>
              <div class="flex justify-between text-sm">
                <span class="text-muted-foreground">{{
                  $t('settings.migration.monitor.details.status')
                }}</span>
                <span class="font-semibold">{{ data.status }}</span>
              </div>
            </div>
          </Card>

          <!-- Performance -->
          <Card>
            <h2 class="mb-4 text-lg font-semibold">
              {{ $t('settings.migration.monitor.performance.title') }}
            </h2>
            <div class="flex flex-col gap-3">
              <div class="flex justify-between text-sm">
                <span class="text-muted-foreground">{{
                  $t('settings.migration.monitor.performance.successRate')
                }}</span>
                <span class="font-semibold">{{ data.taskSuccessRate }}%</span>
              </div>
              <Progress
                :percent="data.taskSuccessRate"
                :show-info="false"
                status="success"
              />
              <div class="flex justify-between text-sm">
                <span class="text-muted-foreground">{{
                  $t('settings.migration.monitor.performance.errors')
                }}</span>
                <span class="font-semibold text-red-500">
                  {{ data.migrationDataFailSum }}
                </span>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </Spin>

    <ErrorModal />
  </div>
  <div v-else :class="cn('container flex flex-col gap-10')">
    <Skeleton active />
    <Skeleton active />
  </div>
</template>
