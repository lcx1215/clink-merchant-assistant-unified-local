<script setup lang="ts">
import type { MerchantChannelCoinfig } from '#/api/settings/chanel-config';

import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';

import { DictEnum } from '@vben/constants';
import { $t as t } from '@vben/locales';
import { cn } from '@vben/utils';

import { Alert, Checkbox, Empty, InputNumber, message } from 'ant-design-vue';
import { PieChart } from 'echarts/charts';
import {
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
} from 'echarts/components';
import * as echarts from 'echarts/core';
import { LabelLayout } from 'echarts/features';
import { CanvasRenderer } from 'echarts/renderers';

import { dictDataInfo } from '#/api/system/dict/dict-data';

import { usePathMerchantId } from '../../fee-setup/common';

const props = defineProps<{
  /**
   * 渠道列表接口
   */
  channelListApi: (params?: {
    merchantId?: string;
  }) => Promise<MerchantChannelCoinfig[]>;
  paymentMethodTypes?: string[];
}>();

// 注册必需的组件
echarts.use([
  PieChart,
  TitleComponent,
  TooltipComponent,
  LegendComponent,
  GridComponent,
  CanvasRenderer,
  LabelLayout,
]);

const merchantId = usePathMerchantId();

interface ConnectionOption {
  icon: string;
  title: string;
  subTitle: string;
  checked: boolean;
  value: number | string;
  channelConfigId: string;
  channelCode: string;
  channelAlias: string;
}

const connectionOptions = reactive<ConnectionOption[]>([]);
const loading = ref(false);
const chartRef = ref<HTMLElement | null>(null);
let chartInstance: echarts.ECharts | null = null;
// 计算已分配的百分比总和
const totalPercentage = computed(() => {
  return connectionOptions
    .filter((item) => item.checked)
    .map((item) => {
      if (typeof item.value === 'string') {
        return Number.parseInt(item.value) || 0;
      }
      return item.value;
    })
    .reduce((sum, value) => sum + value, 0);
});

// 监听总百分比变化
watch(totalPercentage, (newValue) => {
  if (newValue > 100) {
    message.warning(t('merchant.strategy.alloc.warningTotalPercentage'));
  }

  // 更新图表
  nextTick(() => {
    updateChart();
  });
});

// 初始化和更新图表
function initChart() {
  if (!chartRef.value) return;

  // 确保DOM元素已渲染并有宽高
  if (chartRef.value.clientWidth === 0 || chartRef.value.clientHeight === 0) {
    // 如果DOM尚未渲染完成，使用setTimeout延迟初始化
    setTimeout(() => {
      initChart();
    }, 100);
    return;
  }

  if (!chartInstance) {
    chartInstance = echarts.init(chartRef.value);

    // 添加窗口大小变化的监听，以便调整图表大小
    window.addEventListener('resize', () => {
      chartInstance?.resize();
    });
  }

  updateChart();
}

// 更新图表数据
function updateChart() {
  if (!chartInstance) return;

  const checkedOptions = connectionOptions.filter((item) => item.checked);

  // 如果没有选中的选项或总百分比为0，显示空状态
  if (checkedOptions.length === 0 || totalPercentage.value === 0) {
    const option = {
      title: {
        text: t('merchant.strategy.alloc.channelAllocation'),
        left: 'center',
      },
      tooltip: {
        trigger: 'item',
        formatter: '{b}: {c}%',
      },
      series: [
        {
          type: 'pie',
          radius: ['40%', '70%'],
          avoidLabelOverlap: false,
          itemStyle: {
            borderColor: '#fff',
            borderWidth: 2,
          },
          label: {
            show: false,
          },
          emphasis: {
            label: {
              show: true,
              fontSize: '14',
              fontWeight: 'bold',
            },
          },
          labelLine: {
            show: false,
          },
          data: [
            {
              value: 100,
              name: t('merchant.strategy.alloc.unallocated'),
              // 使用单独的itemStyle属性
              itemStyle: { color: '#E0E0E0' },
            },
          ],
        },
      ],
    };
    chartInstance.setOption(option);
    return;
  }

  // 准备图表数据
  const chartData = checkedOptions.map((item) => {
    return {
      value: Number.parseInt(String(item.value)) || 0,
      name: item.title,
    };
  });

  // 如果总百分比不等于100%，添加未分配部分
  if (totalPercentage.value < 100) {
    chartData.push({
      value: 100 - totalPercentage.value,
      name: t('merchant.strategy.alloc.unallocated'),
    });
  }

  const option = {
    title: {
      text: t('merchant.strategy.alloc.channelAllocation'),
      left: 'center',
    },
    tooltip: {
      trigger: 'item',
      formatter: '{b}: {c}%',
    },
    legend: {
      orient: 'vertical',
      left: 'left',
      type: 'scroll',
      pageIconSize: 10,
      pageTextStyle: {
        color: '#888',
      },
    },
    series: [
      {
        name: t('merchant.strategy.alloc.channelAllocation'),
        type: 'pie',
        radius: ['40%', '70%'],
        avoidLabelOverlap: false,
        itemStyle: {
          borderColor: '#fff',
          borderWidth: 2,
        },
        label: {
          show: false,
          position: 'center',
        },
        emphasis: {
          label: {
            show: true,
            fontSize: '14',
            fontWeight: 'bold',
          },
        },
        labelLine: {
          show: false,
        },
        data: chartData,
      },
    ],
  };

  chartInstance.setOption(option);
}

// 加载渠道配置数据的公共函数
async function loadChannelConfig(
  values?: {
    channelAlias: string;
    channelCode: string;
    percentage: number;
  }[],
) {
  try {
    loading.value = true;
    const resp = await props.channelListApi({ merchantId });
    const dict = await dictDataInfo(DictEnum.channel_code_type);

    // 清空原有数据
    connectionOptions.length = 0;

    // 将API返回的渠道配置转换为connectionOptions格式
    resp.forEach((item) => {
      // 过滤不包含 active 状态的渠道
      if (item.status !== 'Active') {
        return;
      }
      if (item && item.channelCode) {
        const title =
          dict.find((dictItem) => dictItem.dictValue === item.channelCode)
            ?.dictLabel || item.channelCode;

        // 如果提供了values参数，查找是否在传入的values中存在对应的配置
        const valueItem = values?.find(
          (v) =>
            v.channelAlias === item.channelAlias &&
            v.channelCode === item.channelCode,
        );

        connectionOptions.push({
          icon: '',
          title,
          subTitle: item.channelAlias,
          checked: !!valueItem, // 如果在values中找到，则设为选中
          value: valueItem ? valueItem.percentage.toString() : '0',
          channelConfigId: item.channelConfigId || '',
          channelCode: item.channelCode,
          channelAlias: item.channelAlias,
        });
      }
    });

    // 更新图表
    nextTick(() => {
      updateChart();
    });

    return true;
  } catch (error) {
    console.error('获取渠道配置失败:', error);
    message.error(t('merchant.strategy.alloc.errorGetChannelConfig'));
    return false;
  } finally {
    loading.value = false;
  }
}

onMounted(async () => {
  const success = await loadChannelConfig();
  if (success) {
    // 初始化图表
    nextTick(() => {
      initChart();
    });
  }
});

// 验证渠道分配是否有效
function validate() {
  // 检查是否有选中的渠道
  const checkedOptions = connectionOptions.filter((item) => item.checked);
  if (checkedOptions.length === 0) {
    message.error(t('merchant.strategy.alloc.errorSelectChannel'));
    throw new Error(t('merchant.strategy.alloc.errorSelectChannel'));
  }

  // 检查总百分比是否等于100%
  if (totalPercentage.value !== 100) {
    const errorMsg = t('merchant.strategy.alloc.errorTotalPercentage', {
      percentage: totalPercentage.value,
    });
    message.error(errorMsg);
    throw new Error(errorMsg);
  }

  // 检查每个选中的渠道是否都有有效的百分比值
  for (const option of checkedOptions) {
    const value = Number.parseInt(String(option.value)) || 0;
    if (value <= 0) {
      const errorMsg = t('merchant.strategy.alloc.errorChannelPercentage', {
        channelName: option.title,
      });
      message.error(errorMsg);
      throw new Error(errorMsg);
    }
  }

  // 验证成功，返回包含所需信息的数组
  const result = checkedOptions.map((option) => ({
    channelCode: option.channelCode,
    channelAlias: option.channelAlias,
    percentage: Number.parseInt(String(option.value)) || 0,
  }));

  return result;
}

async function setValues(
  values: {
    channelAlias: string;
    channelCode: string;
    percentage: number;
  }[],
  _paymentMethodTypes?: string[],
) {
  console.log('收到的values', values);
  // 直接调用公共函数加载渠道配置
  await loadChannelConfig(values);
}

// 导出 validate 函数以供外部使用
defineExpose({
  validate,
  setValues,
});
</script>

<template>
  <div class="flex flex-col gap-4">
    <Alert
      type="info"
      show-icon
      :message="
        t('merchant.strategy.alloc.currentAllocated', {
          percentage: totalPercentage,
        })
      "
      :class="totalPercentage > 100 ? 'bg-red-50' : ''"
    />

    <div class="flex flex-col gap-4">
      <div class="w-full">
        <div ref="chartRef" class="h-80 rounded-lg border p-4"></div>
      </div>
      <div class="grid grid-cols-1 gap-4">
        <div
          :class="
            cn('flex items-center justify-between', 'rounded-lg border p-4')
          "
          v-for="item in connectionOptions"
          :key="item.channelConfigId"
        >
          <div :class="cn('flex items-center gap-4')">
            <Checkbox v-model:checked="item.checked" />
            <!-- <Image
              :preview="false"
              :src="item.icon || fallbackImageBase64"
              :width="48"
              :height="48"
            /> -->
            <div :class="cn('flex flex-col gap-1')">
              <span class="font-bold text-[#414552]">{{ item.title }}</span>
              <span class="text-[14px] text-[#596171]">
                {{ item.subTitle }}
              </span>
            </div>
          </div>

          <div :class="cn('flex items-center gap-2')">
            <InputNumber
              v-model:value="item.value"
              :disabled="!item.checked"
              :min="0"
              :max="100"
              :precision="0"
              addon-after="%"
              style="width: 120px"
              placeholder="0"
            />
          </div>
        </div>
      </div>
    </div>

    <div v-if="loading" class="flex justify-center">
      <span>{{ t('merchant.strategy.alloc.loading') }}</span>
    </div>
    <div v-else-if="connectionOptions.length === 0" class="flex justify-center">
      <Empty
        :image="Empty.PRESENTED_IMAGE_SIMPLE"
        :description="t('merchant.strategy.alloc.noChannelConfig')"
      />
    </div>
  </div>
</template>
