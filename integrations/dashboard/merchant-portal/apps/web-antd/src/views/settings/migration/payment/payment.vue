<script setup lang="ts">
import type { GrayScaleData } from '#/api/migration/gray';

import { h, onMounted, ref } from 'vue';

import { cn } from '@vben/utils';

import {
  CheckCircleFilled,
  FileTextOutlined,
  LineChartOutlined,
  SaveOutlined,
  SwapOutlined,
  ThunderboltFilled,
} from '@ant-design/icons-vue';
import {
  Alert,
  Button,
  Card,
  Col,
  message,
  Modal,
  Row,
  Skeleton,
  Slider,
  Space,
  Statistic,
  Tag,
  Typography,
} from 'ant-design-vue';

import {
  migrationGrayscaleList,
  migrationGrayscalePercentage,
} from '#/api/migration';
import { $t } from '#/locales';

const props = defineProps<{ taskId: string }>();

function handleConfirm() {
  Modal.confirm({
    title: $t('settings.migration.payment.modal.title'),
    content: $t('settings.migration.payment.modal.content', [
      trafficPercentage.value,
    ]),
    okType: 'primary',
    async onOk() {
      await migrationGrayscalePercentage(props.taskId, trafficPercentage.value);
      message.success($t('settings.migration.payment.modal.success'));
      loadData();
    },
  });
}

const grayScaleData = ref<GrayScaleData>();
const trafficPercentage = ref(0);
// 手动控制禁用
const disabled = ref(false);
async function loadData() {
  const resp = await migrationGrayscaleList(props.taskId);
  grayScaleData.value = resp;
  // 设置百分比
  trafficPercentage.value = resp.grayscalePercentage;
  // 100%不允许再修改
  if (resp.grayscalePercentage === 100) {
    disabled.value = true;
  }
}
onMounted(loadData);
</script>

<template>
  <div>
    <div v-if="grayScaleData" class="flex flex-col gap-4">
      <!-- Traffic Control -->
      <Card class="shadow-sm">
        <template #title>
          <Space>
            <Typography.Title :level="4" class="!m-0">
              {{ $t('settings.migration.payment.traffic.title') }}
            </Typography.Title>
          </Space>
        </template>
        <template #extra>
          <Button
            :icon="h(SaveOutlined)"
            :disabled="disabled"
            type="primary"
            @click="handleConfirm"
          >
            {{ $t('settings.migration.payment.save') }}
          </Button>
        </template>

        <Typography.Paragraph type="secondary">
          {{ $t('settings.migration.payment.traffic.desc') }}
        </Typography.Paragraph>

        <Alert
          type="info"
          show-icon
          class="mb-8"
          :message="$t('settings.migration.payment.traffic.integration.title')"
          :description="
            $t('settings.migration.payment.traffic.integration.desc')
          "
        />

        <div
          class="mb-2 text-center text-sm font-medium text-gray-500"
          :class="cn('relative')"
        >
          {{ $t('settings.migration.payment.traffic.percentage') }}
          <span
            v-if="trafficPercentage === 100"
            :class="
              cn(
                'text-[12px] text-gray-400',
                'absolute right-0 top-1/2 -translate-y-1/2',
              )
            "
          >
            {{ $t('settings.migration.payment.traffic.fullWarning') }}
          </span>
        </div>

        <div class="px-4">
          <!-- Custom styled slider wrapper to simulate the gradient look if possible, or just standard slider -->
          <div class="relative">
            <div
              class="absolute top-1 h-1 w-full rounded-full bg-gradient-to-r from-green-400 via-indigo-500 to-orange-400 opacity-20"
            ></div>
            <Slider
              v-model:value="trafficPercentage"
              :min="0"
              :max="100"
              :disabled="disabled"
            />
          </div>
          <div class="mt-1 flex justify-between text-sm text-gray-400">
            <span>0%</span>
            <span>25%</span>
            <span>50%</span>
            <span>75%</span>
            <span>100%</span>
          </div>
        </div>

        <div class="mt-8 flex flex-col items-center justify-center">
          <Typography.Text type="secondary" class="mb-2">
            {{ $t('settings.migration.payment.traffic.distribution.title') }}
          </Typography.Text>
          <Space :size="24" align="center">
            <div class="flex flex-col items-center">
              <div
                :class="
                  cn(
                    'bg-primary rounded-full',
                    'flex h-16 w-16 items-center justify-center',
                    'text-lg font-bold text-white shadow-lg shadow-indigo-200',
                  )
                "
              >
                {{ trafficPercentage }}%
              </div>
              <span class="mt-1 text-sm text-gray-500">{{
                $t('settings.migration.payment.traffic.distribution.toClink')
              }}</span>
            </div>
            <SwapOutlined class="text-gray-400" />
            <div class="flex flex-col items-center">
              <div
                class="flex h-16 w-16 items-center justify-center rounded-full bg-gray-100 text-lg font-bold text-gray-500"
              >
                {{ 100 - trafficPercentage }}%
              </div>
              <span class="mt-1 text-sm text-gray-500">{{
                $t('settings.migration.payment.traffic.distribution.toStripe')
              }}</span>
            </div>
          </Space>
        </div>
      </Card>

      <!-- Payment Processors -->
      <Row :gutter="[24, 24]">
        <!-- Clink -->
        <Col :xs="24" :md="12">
          <Card class="shadow-sm">
            <div class="mb-6 flex items-start justify-between">
              <Space align="start">
                <div
                  class="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-600 text-white"
                >
                  <ThunderboltFilled />
                </div>
                <div>
                  <div class="font-bold text-gray-800">
                    {{ $t('settings.migration.payment.processors.clink.name') }}
                  </div>
                  <div class="text-sm text-gray-500">
                    {{ $t('settings.migration.payment.processors.clink.desc') }}
                  </div>
                </div>
              </Space>
            </div>

            <Row :gutter="16" class="rounded-lg bg-indigo-50/50 p-4">
              <Col :span="12">
                <Statistic
                  :value="grayScaleData.customers.grayscaleCount"
                  :title="$t('settings.migration.payment.processors.customers')"
                  :value-style="{ color: '#312e81', fontWeight: 'bold' }"
                />
              </Col>
              <Col :span="12">
                <Statistic
                  :value="grayScaleData.subscriptions.grayscaleCount"
                  :title="
                    $t('settings.migration.payment.processors.subscriptions')
                  "
                  :value-style="{ color: '#581c87', fontWeight: 'bold' }"
                />
              </Col>
            </Row>
          </Card>
        </Col>

        <!-- Stripe -->
        <Col :xs="24" :md="12">
          <Card class="shadow-sm">
            <div class="mb-6 flex items-start justify-between">
              <Space align="start">
                <div
                  class="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-800 font-serif font-bold text-white"
                >
                  S
                </div>
                <div>
                  <div class="font-bold text-gray-800">
                    {{
                      $t('settings.migration.payment.processors.stripe.name')
                    }}
                  </div>
                  <div class="text-sm text-gray-500">
                    {{
                      $t('settings.migration.payment.processors.stripe.desc')
                    }}
                  </div>
                </div>
              </Space>
              <Tag color="green">
                {{ $t('settings.migration.payment.processors.stripe.live') }}
              </Tag>
            </div>

            <Row :gutter="16" class="rounded-lg bg-blue-50/50 p-4">
              <Col :span="12">
                <Statistic
                  :value="grayScaleData.customers.nonGrayscaleCount"
                  :title="$t('settings.migration.payment.processors.customers')"
                  :value-style="{ color: '#1e3a8a', fontWeight: 'bold' }"
                />
              </Col>
              <Col :span="12">
                <Statistic
                  :value="grayScaleData.subscriptions.nonGrayscaleCount"
                  :title="
                    $t('settings.migration.payment.processors.subscriptions')
                  "
                  :value-style="{ color: '#164e63', fontWeight: 'bold' }"
                />
              </Col>
            </Row>
          </Card>
        </Col>
      </Row>

      <!-- Overall Performance Metrics -->
      <Card class="shadow-sm">
        <template #title>
          <Space>
            <LineChartOutlined class="text-lg text-indigo-600" />
            <Typography.Title :level="4" class="!m-0">
              {{ $t('settings.migration.payment.metrics.overallTitle') }}
            </Typography.Title>
          </Space>
        </template>

        <Row :gutter="[24, 24]">
          <Col :xs="24" :md="12">
            <div class="rounded-lg bg-green-50 p-4">
              <div class="flex items-start justify-between">
                <div>
                  <div class="text-sm font-medium text-gray-600">
                    {{
                      $t(
                        'settings.migration.payment.metrics.paymentSuccessRate',
                      )
                    }}
                  </div>
                  <div class="mt-2 text-3xl font-bold text-green-600">
                    {{ grayScaleData.metrics.successRate }}%
                  </div>
                  <div class="text-sm text-gray-500">
                    {{
                      $t('settings.migration.payment.metrics.successRateDesc')
                    }}
                  </div>
                </div>
                <CheckCircleFilled class="text-xl text-green-500" />
              </div>
            </div>
          </Col>

          <Col :xs="24" :md="12">
            <div class="rounded-lg bg-blue-50 p-4">
              <div class="flex items-start justify-between">
                <div>
                  <div class="text-sm font-medium text-gray-600">
                    {{
                      $t('settings.migration.payment.metrics.totalTransactions')
                    }}
                  </div>
                  <div class="mt-2 text-3xl font-bold text-blue-600">
                    {{ grayScaleData.metrics.total }}
                  </div>
                  <div class="text-sm text-gray-500">
                    {{
                      $t(
                        'settings.migration.payment.metrics.totalTransactionsDesc',
                      )
                    }}
                  </div>
                </div>
                <FileTextOutlined class="text-xl text-blue-500" />
              </div>
            </div>
          </Col>
        </Row>
      </Card>
    </div>

    <div class="flex flex-col gap-10" v-else>
      <Skeleton active />
      <Skeleton active />
    </div>
  </div>
</template>

<style lang="scss" scoped>
:deep(.ant-slider) {
  margin-right: 0;
  margin-left: 0;
}
</style>
