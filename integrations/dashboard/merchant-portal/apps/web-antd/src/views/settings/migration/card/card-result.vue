<script setup lang="ts">
import type { CardMigrationProgress } from './api';

import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';

import { useVbenModal } from '@vben/common-ui';

import {
  CheckCircleOutlined,
  CheckOutlined,
  ClockCircleOutlined,
  CreditCardOutlined,
  LineChartOutlined,
  RightOutlined,
} from '@ant-design/icons-vue';
import {
  Alert,
  Breadcrumb,
  BreadcrumbItem,
  Button,
  Card,
  Col,
  Descriptions,
  DescriptionsItem,
  Result,
  Row,
  Skeleton,
  Statistic,
  Tag,
  TypographyText,
} from 'ant-design-vue';

import { LocalTimeTooltip } from '#/components/common';
import { $t } from '#/locales';

import errorModal from '../components/error-modal.vue';
import { useMigrationRoute } from '../steps/hook';
import { getCardMigrationProgress } from './api';

const route = useRoute();
const taskId = route.params.taskId as string;

const migrationData = ref<CardMigrationProgress>();
onMounted(async () => {
  const resp = await getCardMigrationProgress(taskId);
  migrationData.value = resp;
});

const checklistItems = computed(() => [
  {
    label: $t(
      'settings.migration.card.result.synchronized.checklist.cardNumbers',
    ),
    checked: true,
  },
  {
    label: $t(
      'settings.migration.card.result.synchronized.checklist.expirationDates',
    ),
    checked: true,
  },
  {
    label: $t(
      'settings.migration.card.result.synchronized.checklist.cardholderNames',
    ),
    checked: true,
  },
]);

const { toMigrationIndex } = useMigrationRoute();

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

const total = '268';
</script>

<template>
  <div v-if="migrationData" class="p-6">
    <Breadcrumb class="mb-6">
      <BreadcrumbItem>
        <a href="#" @click.prevent="toMigrationIndex">
          {{ $t('settings.migration.dashboard.title') }}
        </a>
      </BreadcrumbItem>
      <BreadcrumbItem>
        {{ $t('settings.migration.card.guide.title') }}
      </BreadcrumbItem>
    </Breadcrumb>

    <!-- Header Section: Result Component -->
    <Card class="mb-6">
      <Result
        status="success"
        :title="$t('settings.migration.card.result.status.ready')"
        :sub-title="$t('settings.migration.card.result.status.desc')"
      >
        <template #extra>
          <Button type="primary" @click="toMigrationIndex">
            {{ $t('settings.migration.card.result.status.back') }}
          </Button>
        </template>
      </Result>
    </Card>

    <!-- Card Data Sync Summary -->
    <Card :bordered="true" class="mb-6">
      <template #title>
        <div class="flex items-center gap-3">
          <CreditCardOutlined class="text-primary text-xl" />
          <div class="flex flex-col">
            <span>{{ $t('settings.migration.card.result.title') }}</span>
          </div>
        </div>
      </template>
      <template #extra>
        <Tag color="success">
          <template #icon><CheckCircleOutlined /></template>
          {{ $t('settings.migration.card.result.status.complete') }}
        </Tag>
      </template>

      <div class="flex flex-col gap-6">
        <!-- Info Alert -->
        <Alert
          :message="$t('settings.migration.card.result.alert.title')"
          :description="$t('settings.migration.card.result.alert.desc')"
          type="info"
          show-icon
        />

        <!-- Statistics Row -->
        <Row :gutter="16">
          <Col :span="8">
            <Card class="bg-gray-50">
              <Statistic
                :title="
                  $t('settings.migration.card.result.stats.cardsSynchronized')
                "
                :value="migrationData.totalCards"
              >
                <template #prefix>
                  <CreditCardOutlined class="mr-2 text-blue-500" />
                </template>
              </Statistic>
            </Card>
          </Col>
          <Col :span="8">
            <Card class="bg-gray-50">
              <Statistic
                :title="$t('settings.migration.card.result.stats.successRate')"
                :value="`${migrationData.successRate}%`"
                :value-style="{ color: '#3f8600' }"
              >
                <template #prefix>
                  <LineChartOutlined class="mr-2" />
                </template>
              </Statistic>
            </Card>
          </Col>
          <Col :span="8">
            <Card class="bg-gray-50">
              <Statistic
                :title="$t('settings.migration.card.result.stats.syncDuration')"
                :value="migrationData.duration"
              >
                <template #prefix>
                  <ClockCircleOutlined class="mr-2 text-purple-500" />
                </template>
              </Statistic>
            </Card>
          </Col>
        </Row>
      </div>
    </Card>

    <!-- Migration Details -->
    <Card
      :title="$t('settings.migration.card.result.details.title')"
      :bordered="true"
      class="mb-6"
    >
      <Descriptions :column="{ xxl: 2, xl: 2, lg: 2, md: 1, sm: 1, xs: 1 }">
        <!-- <DescriptionsItem
          :label="$t('settings.migration.card.result.details.sourceAccount')"
        >
          {{ taskId }}
        </DescriptionsItem> -->

        <DescriptionsItem
          :label="$t('settings.migration.card.result.details.startDate')"
        >
          <LocalTimeTooltip :value="migrationData.startTime" />
        </DescriptionsItem>
        <DescriptionsItem
          :label="$t('settings.migration.card.result.details.encryption')"
        >
          <Tag color="green"> AES-256 </Tag>
        </DescriptionsItem>
        <DescriptionsItem
          :label="$t('settings.migration.card.result.details.completionDate')"
        >
          <LocalTimeTooltip :value="migrationData.completionTime" />
        </DescriptionsItem>
        <DescriptionsItem
          :label="$t('settings.migration.card.result.details.vaultStatus')"
        >
          <Tag color="green"> Active </Tag>
        </DescriptionsItem>
        <DescriptionsItem
          :label="$t('settings.migration.card.result.details.duration')"
        >
          {{ migrationData.duration }}
        </DescriptionsItem>
      </Descriptions>
    </Card>

    <!-- Synchronized Card Data -->
    <Card
      :title="$t('settings.migration.card.result.synchronized.title')"
      :bordered="true"
      class="mb-6"
    >
      <Row :gutter="24" align="middle">
        <Col :span="8">
          <Statistic
            :title="$t('settings.migration.card.result.synchronized.records')"
            :value="migrationData.migratedCards"
          >
            <template #prefix>
              <CreditCardOutlined class="mr-2 text-blue-500" />
            </template>
          </Statistic>
        </Col>
        <Col :span="16">
          <div class="flex flex-wrap gap-4">
            <Tag
              v-for="item in checklistItems"
              :key="item.label"
              color="success"
              class="flex items-center gap-1 px-3 py-1 text-sm"
            >
              <template #icon>
                <CheckOutlined />
              </template>
              {{ item.label }}
            </Tag>
          </div>
        </Col>
      </Row>
    </Card>

    <!-- Sync Errors -->
    <Card :bordered="true" v-if="migrationData.failedCards > 0">
      <template #title>
        <div class="flex items-center justify-between">
          <span>{{ $t('settings.migration.card.result.errors.title') }}</span>
          <TypographyText type="secondary">
            {{
              $t('settings.migration.card.result.errors.found', [
                migrationData.failedCards,
              ])
            }}
          </TypographyText>
        </div>
      </template>

      <Alert type="error" show-icon>
        <template #message>
          <div class="flex w-full items-center justify-between">
            <span class="font-medium">
              {{ $t('settings.migration.card.result.errors.cardNumbers') }}
            </span>
            <div class="flex items-center gap-4">
              <TypographyText type="secondary">
                {{
                  $t('settings.migration.card.result.errors.processed', [total])
                }}
              </TypographyText>
              <TypographyText type="danger" strong>
                {{
                  $t('settings.migration.card.result.errors.count', [
                    migrationData.failedCards,
                  ])
                }}
              </TypographyText>
              <Button type="link" size="small" @click="handleErrorClick">
                {{ $t('settings.migration.card.result.errors.view') }}
                <RightOutlined />
              </Button>
            </div>
          </div>
        </template>
      </Alert>
    </Card>

    <ErrorModal />
  </div>
  <Skeleton active v-else />
</template>

<style scoped>
:deep(.ant-card-head) {
  border-bottom: 1px solid #f0f0f0;
}
</style>
