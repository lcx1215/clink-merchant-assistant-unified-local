<script setup lang="ts">
import type { CardMigrationProgress } from './api';

import { computed, h, onMounted, onUnmounted, ref } from 'vue';
import { useRoute } from 'vue-router';

import { useVbenModal } from '@vben/common-ui';

import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  CreditCardOutlined,
  LoadingOutlined,
  PauseOutlined,
  PlayCircleOutlined,
  RightOutlined,
} from '@ant-design/icons-vue';
import { TransitionPresets, useTransition } from '@vueuse/core';
import {
  Badge,
  Breadcrumb,
  BreadcrumbItem,
  Button,
  Card,
  Col,
  Descriptions,
  DescriptionsItem,
  Modal,
  Progress,
  Row,
  Skeleton,
  Statistic,
  Tag,
  Typography,
} from 'ant-design-vue';

import { LocalTimeTooltip } from '#/components/common';
import { $t } from '#/locales';

import errorModal from '../components/error-modal.vue';
import { useMigrationRoute } from '../steps/hook';
import {
  getCardMigrationProgress,
  pauseCardMigration,
  resumeCardMigration,
} from './api';

const { Title, Text } = Typography;

const route = useRoute();
const taskId = route.params.taskId as string;

const { toMigrationIndex, toCardResultPage } = useMigrationRoute();

const progressData = ref<CardMigrationProgress>();

const currentNum = computed(() => progressData.value?.migratedCards ?? 0);
const total = computed(() => progressData.value?.totalCards ?? 0);

const currentPercent = computed(() => {
  if (total.value === 0) {
    return 0;
  }
  return Math.floor((currentNum.value / total.value) * 100);
});

const animatedNum = useTransition(currentNum, {
  duration: 600,
  transition: TransitionPresets.easeOutCubic,
});

const animatedDisplayNum = computed(() => Math.round(animatedNum.value));

let pollTimer: NodeJS.Timeout | null = null;

async function fetchProgress() {
  try {
    const resp = await getCardMigrationProgress(taskId);
    progressData.value = resp;

    // 暂停
    if (resp.status === 'PAUSED') {
      stopPolling();
      return;
    }

    if (resp.status === 'COMPLETE') {
      stopPolling();
      Modal.confirm({
        title: $t('settings.migration.card.progress.complete.title'),
        content: $t('settings.migration.card.progress.complete.content'),
        centered: true,
        cancelButtonProps: { style: { display: 'none' } } as any,
        onOk: () => {
          toCardResultPage(taskId);
        },
      });
      // Stop recursion if completed
      return;
    }

    // 添加定时器
    pollTimer = setTimeout(fetchProgress, 3000);
  } catch (error) {
    console.error('Failed to fetch progress:', error);
  }
}

function startPolling() {
  stopPolling();
  fetchProgress(); // Fetch immediately and start recursion
}

function stopPolling() {
  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
}

onMounted(() => {
  startPolling();
});

onUnmounted(() => {
  stopPolling();
});

async function handlePause() {
  Modal.confirm({
    title: $t('common.confirm') || 'Confirm',
    content: $t('settings.migration.card.progress.pauseConfirm'),
    centered: true,
    onOk: async () => {
      try {
        await pauseCardMigration(taskId);
        await fetchProgress();
      } catch (error) {
        console.error('Failed to pause:', error);
      }
    },
  });
}

async function handleResume() {
  Modal.confirm({
    title: $t('common.confirm'),
    content: $t('settings.migration.card.progress.resumeConfirm'),
    centered: true,
    onOk: async () => {
      try {
        await resumeCardMigration(taskId);
        await fetchProgress();
      } catch (error) {
        console.error('Failed to resume:', error);
      }
    },
  });
}

const [ErrorModal, errorModalApi] = useVbenModal({
  connectedComponent: errorModal,
});
function handleErrorClick() {
  errorModalApi
    .setData({
      objectType: 'PaymentMethod',
      taskId,
    })
    .open();
}
</script>

<template>
  <div v-if="progressData" class="p-6">
    <div class="mb-4">
      <Breadcrumb>
        <BreadcrumbItem>
          <a href="#" @click.prevent="toMigrationIndex">
            {{ $t('settings.migration.dashboard.title') }}
          </a>
        </BreadcrumbItem>
        <BreadcrumbItem>
          {{ $t('settings.migration.card.guide.title') }}
        </BreadcrumbItem>
      </Breadcrumb>
    </div>

    <!-- Header -->
    <div
      class="my-6 flex flex-col items-start justify-between gap-4 md:flex-row md:items-center"
    >
      <div class="flex items-center gap-3">
        <div
          class="bg-primary-600 flex items-center justify-center rounded-lg p-2 text-white"
        >
          <CreditCardOutlined :style="{ fontSize: '20px' }" />
        </div>
        <div>
          <Title :level="5" class="!mb-0">
            {{ $t('settings.migration.card.progress.title') }}
          </Title>
          <Text type="secondary" class="text-xs">
            {{ $t('settings.migration.card.progress.desc') }}
          </Text>
        </div>
      </div>
      <div class="flex items-center gap-3">
        <Tag
          :color="progressData.status === 'PAUSED' ? 'warning' : 'processing'"
          class="flex items-center gap-1 rounded-full px-3 py-1"
        >
          <template #icon>
            <Badge
              :status="
                progressData.status === 'PAUSED' ? 'warning' : 'processing'
              "
            />
          </template>
          {{
            progressData.status === 'PAUSED'
              ? $t('settings.migration.card.progress.status.paused') || 'Paused'
              : $t('settings.migration.card.progress.status.inProgress')
          }}
        </Tag>
        <Button
          v-if="progressData.status === 'IN_PROGRESS'"
          :icon="h(PauseOutlined)"
          @click="handlePause"
        >
          {{ $t('settings.migration.card.progress.status.pause') }}
        </Button>
        <Button
          v-else-if="progressData.status === 'PAUSED'"
          :icon="h(PlayCircleOutlined)"
          type="primary"
          @click="handleResume"
        >
          {{ $t('settings.migration.card.progress.status.resume') || 'Resume' }}
        </Button>
      </div>
    </div>

    <Row :gutter="[16, 16]">
      <!-- Left Column: Main Progress -->
      <Col :xs="24" :lg="16">
        <Card class="shadow-sm">
          <template #title>
            <div class="flex flex-col">
              <span class="text-base font-medium">{{
                $t('settings.migration.card.progress.main.title')
              }}</span>
              <span class="text-xs font-normal text-gray-500">{{
                $t('settings.migration.card.progress.main.desc')
              }}</span>
            </div>
          </template>

          <!-- Progress Area -->
          <div class="mb-6 rounded-lg border border-blue-100 bg-blue-50/50 p-6">
            <div class="mb-4 flex items-start justify-between">
              <div class="flex items-center gap-4">
                <div
                  class="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-100 text-blue-600"
                >
                  <CreditCardOutlined :style="{ fontSize: '20px' }" />
                </div>
                <Statistic
                  :value="animatedDisplayNum"
                  :suffix="`/ ${total}`"
                  class="migration-statistic"
                >
                  <template #title>
                    <span class="text-xs text-gray-500">{{
                      $t('settings.migration.card.progress.main.records')
                    }}</span>
                  </template>
                </Statistic>
              </div>
              <Tag
                color="blue"
                class="flex items-center gap-1 rounded-full px-2"
              >
                <LoadingOutlined />
                {{ $t('settings.migration.card.progress.main.encrypting') }}
              </Tag>
            </div>

            <Progress
              :percent="currentPercent"
              status="active"
              :show-info="false"
              stroke-color="#10b981"
              trail-color="#e2e8f0"
              :stroke-width="8"
            />
          </div>

          <!-- Bottom Stats -->
          <Row :gutter="16">
            <Col :span="12">
              <div
                class="relative h-full overflow-hidden rounded-2xl border border-green-200 bg-white p-5 shadow-sm"
              >
                <!-- Decorative Background Blobs -->
                <div
                  class="absolute -right-4 -top-4 h-24 w-24 rounded-full bg-gradient-to-br from-green-200/40 to-emerald-200/40 blur-2xl"
                ></div>
                <div
                  class="absolute -bottom-4 -left-4 h-20 w-20 rounded-full bg-gradient-to-tr from-teal-100/40 to-green-100/40 blur-xl"
                ></div>

                <div class="relative z-10 flex h-full flex-col justify-between">
                  <div class="flex items-start justify-between">
                    <div>
                      <p class="text-sm font-medium text-gray-500">
                        {{
                          $t(
                            'settings.migration.card.progress.main.successRate',
                          )
                        }}
                      </p>
                      <div class="mt-2 flex items-baseline gap-1">
                        <span
                          class="bg-gradient-to-r from-green-600 to-emerald-600 bg-clip-text text-4xl font-extrabold text-transparent"
                        >
                          {{ progressData.successRate }}%
                        </span>
                      </div>
                    </div>
                    <div
                      class="flex h-12 w-12 items-center justify-center rounded-2xl bg-green-50 text-green-600 shadow-sm ring-1 ring-green-100/50"
                    >
                      <CheckCircleOutlined class="text-2xl" />
                    </div>
                  </div>
                </div>
              </div>
            </Col>

            <Col :span="12">
              <div
                class="relative h-full overflow-hidden rounded-2xl border border-red-200 bg-white p-5 shadow-sm"
              >
                <!-- Decorative Background Blobs -->
                <div
                  class="absolute -right-4 -top-4 h-24 w-24 rounded-full bg-gradient-to-br from-red-200/40 to-orange-200/40 blur-2xl"
                ></div>
                <div
                  class="absolute -bottom-4 -left-4 h-20 w-20 rounded-full bg-gradient-to-tr from-rose-100/40 to-red-100/40 blur-xl"
                ></div>

                <div class="relative z-10 flex h-full flex-col justify-between">
                  <div class="flex items-start justify-between">
                    <div>
                      <p class="text-sm font-medium text-gray-500">
                        {{
                          $t(
                            'settings.migration.card.progress.main.failedCards',
                          )
                        }}
                      </p>
                      <div class="mt-2 flex items-baseline gap-1">
                        <span
                          class="bg-gradient-to-r from-red-600 to-rose-600 bg-clip-text text-4xl font-extrabold text-transparent"
                        >
                          {{ progressData.failedCards }}
                        </span>
                        <span class="text-sm font-medium text-gray-400">
                          {{
                            $t('settings.migration.card.progress.main.items')
                          }}
                        </span>
                      </div>
                    </div>
                    <div
                      class="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600 shadow-sm ring-1 ring-red-100/50"
                    >
                      <CloseCircleOutlined class="text-2xl" />
                    </div>
                  </div>

                  <div class="mt-4 flex items-center justify-between">
                    <div class="flex items-center gap-2">
                      <div
                        class="h-2 w-2 rounded-full"
                        :class="
                          progressData.failedCards > 0
                            ? 'animate-pulse bg-red-500'
                            : 'bg-gray-300'
                        "
                      ></div>
                      <span class="text-xs font-medium text-gray-500">
                        {{
                          progressData.failedCards > 0
                            ? $t(
                                'settings.migration.card.progress.main.actionRequired',
                              )
                            : $t(
                                'settings.migration.card.progress.main.allGood',
                              )
                        }}
                      </span>
                    </div>

                    <Button
                      v-if="progressData.failedCards > 0"
                      type="primary"
                      danger
                      ghost
                      size="small"
                      class="flex items-center gap-1 !rounded-lg !px-3 !text-xs hover:!bg-red-50"
                      @click="handleErrorClick"
                    >
                      {{
                        $t('settings.migration.card.progress.main.viewDetails')
                      }}
                      <RightOutlined class="text-[10px]" />
                    </Button>
                  </div>
                </div>
              </div>
            </Col>
          </Row>
        </Card>
      </Col>

      <!-- Right Column: Details -->
      <Col :xs="24" :lg="8">
        <Card
          class="shadow-sm"
          :title="$t('settings.migration.card.progress.details.title')"
          :body-style="{ padding: '12px' }"
        >
          <Descriptions :column="1" size="small" bordered layout="horizontal">
            <DescriptionsItem
              :label="$t('settings.migration.card.progress.details.type')"
            >
              <Tag color="purple">
                {{ $t('settings.migration.card.progress.details.typeValue') }}
              </Tag>
            </DescriptionsItem>
            <DescriptionsItem
              :label="$t('settings.migration.card.progress.details.started')"
            >
              <LocalTimeTooltip :value="progressData.startTime || '-'" />
            </DescriptionsItem>
            <DescriptionsItem
              :label="
                $t('settings.migration.card.progress.details.estCompletion')
              "
            >
              {{ progressData.estimatedRemainingMinutes }} min
            </DescriptionsItem>
            <DescriptionsItem
              :label="$t('settings.migration.card.progress.details.totalCards')"
            >
              {{ total }}
            </DescriptionsItem>
          </Descriptions>
        </Card>
      </Col>
    </Row>

    <ErrorModal />
  </div>
  <Skeleton v-else />
</template>

<style scoped>
/* Scoped styles for minor adjustments if needed, though utility classes cover most */
:deep(.migration-statistic .ant-statistic-content-value) {
  font-size: 24px; /* Ensure it's not too big (was 30px/text-3xl) */
  font-weight: 600;
}
:deep(.ant-card-head) {
  min-height: 48px;
  border-bottom: 1px solid #f0f0f0;
}
:deep(.ant-descriptions-item-label) {
  width: 140px;
  color: #64748b;
}
</style>
