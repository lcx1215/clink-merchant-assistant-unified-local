<script setup lang="ts">
import { onMounted, shallowRef, useTemplateRef } from 'vue';

import { cn } from '@vben/utils';

import { useEventListener } from '@vueuse/core';
import { Alert, Button, Card, Checkbox, Progress, Tag } from 'ant-design-vue';
import * as echarts from 'echarts';

// 迁移先决条件数据
const completedItems = [
  { id: 1, content: 'Data Mirroring completed and active', completed: true },
  { id: 2, content: 'Card data synchronization completed', completed: true },
  { id: 3, content: 'Clink API basic integration', completed: true },
  { id: 4, content: 'Critical payment flows validated', completed: true },
];

const pendingItems = [
  { id: 5, content: 'Complete all Go Live checklist items', completed: false },
  {
    id: 6,
    content: 'Validate critical payment flows in test environment',
    completed: false,
  },
  {
    id: 7,
    content: 'Notify customers about payment provider change',
    completed: false,
  },
  { id: 8, content: 'Prepare customer communication plan', completed: false },
  {
    id: 9,
    content: 'Schedule during business off-peak hours',
    completed: false,
  },
];

// 支持的交易货币
const supportedCurrencies = [
  { code: 'USD', name: 'USD' },
  { code: 'EUR', name: 'EUR' },
  { code: 'JPY', name: 'JPY' },
  { code: 'GBP', name: 'GBP' },
  { code: 'AUD', name: 'AUD' },
  { code: 'CAD', name: 'CAD' },
  { code: 'CNY', name: 'CNY' },
  { code: 'HKD', name: 'HKD' },
  { code: 'SGD', name: 'SGD' },
  { code: 'KRW', name: 'KRW' },
  { code: 'AED', name: 'AED' },
];

// 支付方式支持
const supportedPaymentMethods = [
  {
    name: 'Card payments (Visa/Master/Card, debit cards, corporate cards)',
    supported: true,
  },
];

const unsupportedPaymentMethods = [
  {
    name: 'Digital wallets, bank transfers, local payment methods, BNPL',
    supported: false,
  },
];

// 图表相关
const chartDom = useTemplateRef('trafficChart');
const chartInstance = shallowRef<echarts.ECharts>();
const distributionChartDom = useTemplateRef('distributionChart');
const distributionChartInstance = shallowRef<echarts.ECharts>();

onMounted(() => {
  // 初始化流量分布图表
  chartInstance.value = echarts.init(chartDom.value!, null, { width: 'auto' });
  const option = {
    grid: {
      top: 10,
      right: 10,
      bottom: 20,
      left: 40,
    },
    xAxis: {
      type: 'category',
      data: [
        'Day 1',
        'Day 2',
        'Day 3',
        'Day 4',
        'Day 5',
        'Day 6',
        'Day 7',
        'Day 8',
        'Day 9',
        'Day 10',
        'Day 11',
        'Day 12',
        'Day 13',
        'Day 14',
      ],
    },
    yAxis: {
      type: 'value',
      min: 0,
      max: 100,
      name: 'Traffic %',
    },
    series: [
      {
        data: [75, 75, 75, 75, 75, 75, 75, 75, 75, 75, 75, 75, 75, 75],
        type: 'line',
        smooth: true,
        areaStyle: {
          opacity: 0.8,
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(128, 155, 255, 0.7)' },
            { offset: 1, color: 'rgba(128, 155, 255, 0.1)' },
          ]),
        },
        lineStyle: {
          width: 2,
          color: '#4169E1',
        },
        symbol: 'none',
      },
    ],
  };
  chartInstance.value.setOption(option);

  // 初始化客户分布图表
  distributionChartInstance.value = echarts.init(
    distributionChartDom.value!,
    null,
    { width: 'auto' },
  );
  const distributionOption = {
    tooltip: {
      trigger: 'item',
    },
    series: [
      {
        type: 'pie',
        radius: ['50%', '70%'],
        avoidLabelOverlap: false,
        label: {
          show: false,
          position: 'center',
        },
        emphasis: {
          label: {
            show: true,
            fontSize: '18',
            fontWeight: 'bold',
          },
        },
        labelLine: {
          show: false,
        },
        data: [
          { value: 1, name: 'To Clink', itemStyle: { color: '#4169E1' } },
          { value: 99, name: 'To Stripe', itemStyle: { color: '#E8E8E8' } },
        ],
      },
    ],
  };
  distributionChartInstance.value.setOption(distributionOption);
});

useEventListener('resize', () => {
  chartInstance.value?.resize({ animation: { duration: 300 } });
  distributionChartInstance.value?.resize({ animation: { duration: 300 } });
});
</script>

<template>
  <div :class="cn('flex flex-col gap-6 p-4')">
    <!-- 页面标题 -->
    <div class="flex items-center justify-between">
      <div class="flex flex-col">
        <div class="text-xl font-semibold">Payment Rollout</div>
        <div class="text-sm text-gray-500">
          Beta Version • Production Environment
        </div>
      </div>
      <div class="flex gap-2">
        <Button>Pause Rollout</Button>
        <Button type="primary">View Analytics</Button>
      </div>
    </div>

    <!-- 迁移先决条件 -->
    <Card title="Migration Prerequisites">
      <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div class="flex flex-col gap-2">
          <div class="mb-2 font-medium">Completed Items</div>
          <div class="space-y-2">
            <div
              v-for="item in completedItems"
              :key="item.id"
              class="flex items-center gap-2 rounded bg-green-50 p-2"
            >
              <Checkbox checked disabled />
              <span>{{ item.content }}</span>
            </div>
          </div>
        </div>
        <div class="flex flex-col gap-2">
          <div class="mb-2 font-medium">Pending Items</div>
          <div class="space-y-2">
            <div
              v-for="item in pendingItems"
              :key="item.id"
              class="flex items-center gap-2 rounded p-2"
              :class="{ 'bg-amber-50': item.id === 6 }"
            >
              <Checkbox v-model:checked="item.completed" />
              <span>{{ item.content }}</span>
            </div>
            <div class="mt-2">
              <Button type="link" size="small">View Go Live Checklist →</Button>
            </div>
          </div>
        </div>
      </div>
    </Card>

    <!-- 限制意识 -->
    <Card title="Limitations Awareness">
      <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
        <!-- 支持的交易货币 -->
        <div class="flex flex-col gap-2">
          <div class="mb-2 font-medium">Supported Transaction Currencies</div>
          <div>
            Clink currently supports
            <span class="font-semibold">11 currencies</span>:
          </div>
          <div class="flex flex-wrap gap-2">
            <Tag
              v-for="currency in supportedCurrencies"
              :key="currency.code"
              color="blue"
            >
              {{ currency.name }}
            </Tag>
          </div>
          <div class="mt-2">
            <Alert
              message="Warning: Subaccounts using other currencies cannot be processed in Clink"
              type="warning"
              show-icon
            />
          </div>
        </div>

        <!-- 支付方式支持 -->
        <div class="flex flex-col gap-2">
          <div class="mb-2 font-medium">Payment Method Support</div>
          <div class="space-y-4">
            <div>
              <div class="mb-1 flex items-center gap-2">
                <div class="h-3 w-3 rounded-full bg-green-500"></div>
                <span class="font-medium">Supported</span>
              </div>
              <div
                v-for="method in supportedPaymentMethods"
                :key="method.name"
                class="ml-5"
              >
                {{ method.name }}
              </div>
            </div>
            <div>
              <div class="mb-1 flex items-center gap-2">
                <div class="h-3 w-3 rounded-full bg-red-500"></div>
                <span class="font-medium">Not Supported</span>
              </div>
              <div
                v-for="method in unsupportedPaymentMethods"
                :key="method.name"
                class="ml-5"
              >
                {{ method.name }}
              </div>
            </div>
            <Alert
              message="Impact: Customers using non-card payment methods need to switch to card payments"
              type="warning"
              show-icon
            />
          </div>
        </div>
      </div>
    </Card>

    <!-- 流量控制 -->
    <Card title="Traffic Control">
      <div class="mb-4 text-sm text-gray-500">
        Adjust the percentage of customers routed through Clink
      </div>

      <div class="mb-4 rounded-lg bg-blue-50 p-4">
        <div class="mb-2 font-medium">Integration Required</div>
        <div class="mb-2 text-sm">
          Before routing traffic to Clink, ensure you have fully integrated with
          Clink's API and completed all go-live checklists.
        </div>
      </div>

      <div class="mb-6">
        <div class="mb-1 flex justify-between">
          <span>% of customers through Clink</span>
          <span>1%</span>
        </div>
        <Progress :percent="1" :stroke-width="8" />
        <div class="mt-1 flex justify-between text-xs text-gray-500">
          <span>0%</span>
          <span>25%</span>
          <span>50%</span>
          <span>75%</span>
          <span>100%</span>
        </div>
      </div>

      <div class="mb-6">
        <div class="mb-2 text-base font-medium">
          Current Customer Distribution
        </div>
        <div class="flex items-center justify-center">
          <div class="h-64 w-64" ref="distributionChart"></div>
        </div>
        <div class="flex justify-center gap-8">
          <div class="flex flex-col items-center">
            <span class="text-lg font-bold">1%</span>
            <span class="text-sm text-gray-500">To Clink</span>
          </div>
          <div class="flex flex-col items-center">
            <span class="text-lg font-bold">99%</span>
            <span class="text-sm text-gray-500">To Stripe</span>
          </div>
        </div>
      </div>

      <div>
        <div class="mb-2 text-base font-medium">
          Traffic Distribution Over Time
        </div>
        <div class="h-64" ref="trafficChart"></div>
      </div>
    </Card>

    <!-- 实时指标 -->
    <Card title="Real-time Metrics">
      <div class="grid grid-cols-1 gap-4 md:grid-cols-4">
        <div class="flex flex-col rounded-lg border p-4">
          <div class="text-sm text-gray-500">Volume (Last 24 hours)</div>
          <div class="mt-1 text-2xl font-bold">$12,847</div>
          <div class="mt-1 text-xs text-green-500">+5.2%</div>
        </div>
        <div class="flex flex-col rounded-lg border p-4">
          <div class="text-sm text-gray-500">Transactions</div>
          <div class="mt-1 text-2xl font-bold">247</div>
          <div class="mt-1 text-xs text-green-500">+17.5% last hour</div>
        </div>
        <div class="flex flex-col rounded-lg border p-4">
          <div class="text-sm text-gray-500">Success Rate</div>
          <div class="mt-1 text-2xl font-bold">97.3%</div>
          <div class="mt-1 text-xs text-green-500">+0.5% vs last hour</div>
        </div>
        <div class="flex flex-col rounded-lg border p-4">
          <div class="text-sm text-gray-500">Avg Response</div>
          <div class="mt-1 text-2xl font-bold">1.9s</div>
          <div class="mt-1 text-xs text-green-500">-0.2s improvement</div>
        </div>
      </div>
    </Card>

    <!-- 支付处理器比较 -->
    <div class="grid grid-cols-1 gap-6 md:grid-cols-2">
      <Card>
        <template #title>
          <div class="flex items-center gap-2">
            <div class="font-medium">Clink Payments</div>
            <Tag color="blue">Testing</Tag>
          </div>
        </template>
        <div class="flex flex-col gap-4">
          <div class="text-sm text-gray-500">New payment processor</div>
          <div class="grid grid-cols-2 gap-4">
            <div>
              <div class="text-sm text-gray-500">Payment Methods</div>
              <div class="text-xl font-bold">15+</div>
            </div>
            <div>
              <div class="text-sm text-gray-500">Processed</div>
              <div class="text-xl font-bold">1,247</div>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-4">
            <div>
              <div class="text-sm text-gray-500">Avg. Time</div>
              <div class="text-xl font-bold">2.1s</div>
            </div>
            <div>
              <div class="text-sm text-gray-500">Success Rate</div>
              <div class="text-xl font-bold">97.3%</div>
            </div>
          </div>
        </div>
      </Card>

      <Card>
        <template #title>
          <div class="flex items-center gap-2">
            <div class="font-medium">Stripe Payments</div>
            <Tag color="green">Live</Tag>
          </div>
        </template>
        <div class="flex flex-col gap-4">
          <div class="text-sm text-gray-500">Current payment processor</div>
          <div class="grid grid-cols-2 gap-4">
            <div>
              <div class="text-sm text-gray-500">Payment Methods</div>
              <div class="text-xl font-bold">8</div>
            </div>
            <div>
              <div class="text-sm text-gray-500">Processed</div>
              <div class="text-xl font-bold">123,456</div>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-4">
            <div>
              <div class="text-sm text-gray-500">Avg. Time</div>
              <div class="text-xl font-bold">2.4s</div>
            </div>
            <div>
              <div class="text-sm text-gray-500">Success Rate</div>
              <div class="text-xl font-bold">98.5%</div>
            </div>
          </div>
        </div>
      </Card>
    </div>
  </div>
</template>

<style scoped>
.ant-card {
  border-radius: 8px;
}
</style>
