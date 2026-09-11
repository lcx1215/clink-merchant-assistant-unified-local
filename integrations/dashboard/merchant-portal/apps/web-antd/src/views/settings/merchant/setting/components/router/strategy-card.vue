<script setup lang="ts">
import type { RouteStrategyInfoData } from './api/strategy-type.d';
import type { Option } from './hook';

import { computed } from 'vue';

import { DictEnum } from '@vben/constants';
import { cn } from '@vben/utils';

import { Empty, Popconfirm, Space, Tag } from 'ant-design-vue';
import { pickBy } from 'lodash-es';

import { DictTag } from '#/components/dict';
import { $t } from '#/locales';
import { getDictOptions } from '#/utils/dict';

import { getConditionList, getSortedTrafficList } from './helper';

interface Props {
  data: RouteStrategyInfoData;
  currencyOptions: Option[];
  typeOptions: Option[];
  routeCardOptions: Option[];
}

const props = defineProps<Props>();

const emit = defineEmits<{
  delete: [record: RouteStrategyInfoData];
  edit: [record: RouteStrategyInfoData];
}>();

const dictOptions = computed(() => ({
  currencyOptions: props.currencyOptions,
  typeOptions: props.typeOptions,
  routeCardOptions: props.routeCardOptions,
}));

// 按百分比从大到小排序的流量分配列表
const sortedTrafficList = computed(() => getSortedTrafficList(props.data));

const channelNameOptions = getDictOptions(DictEnum.channel_code_type);

const simpleImage = Empty.PRESENTED_IMAGE_SIMPLE;

const isEmptyConditions = computed(() => {
  const { data } = props;
  // 判断value是不是全是null
  return (
    Object.keys(pickBy(data.conditions, (value) => value === null)).length ===
    Object.keys(data.conditions).length
  );
});
</script>

<template>
  <div
    :class="cn('rounded-lg border bg-white p-4 transition-all', 'shadow-md')"
  >
    <!-- 标题和操作按钮 -->
    <div class="mb-4 flex items-center justify-between border-b pb-3">
      <h2 class="h-fit text-lg font-medium text-gray-800">
        <div class="mr-2 rounded">
          <template v-if="!data.defaultRouteFallback">
            <span class="mr-2 font-medium">{{ data.routingStrategyName }}</span>
            <Tag color="blue">
              {{ $t('merchant.strategy.card.priority') }}
              {{ props.data.priority }}
            </Tag>
          </template>
          <template v-else>
            <div class="flex flex-col gap-1">
              <span>{{ $t('merchant.strategy.card.allOtherPayments') }}</span>
              <span class="text-sm text-[#1a1a1a99]">
                {{ $t('merchant.strategy.card.allOtherPaymentsTip') }}
              </span>
            </div>
          </template>
        </div>
      </h2>
      <Space>
        <a-button type="primary" @click="emit('edit', props.data)">
          {{ $t('pages.common.edit') }}
        </a-button>
        <Popconfirm
          placement="left"
          :title="$t('pages.common.confirmDelete')"
          @confirm="emit('delete', props.data)"
        >
          <!-- 默认记录不允许删除 -->
          <a-button v-if="!data.defaultRouteFallback" type="primary" danger>
            {{ $t('pages.common.delete') }}
          </a-button>
        </Popconfirm>
      </Space>
    </div>

    <div class="flex gap-6">
      <!-- 条件部分 -->
      <div v-if="!data.defaultRouteFallback" class="conditions flex-1">
        <h3 class="mb-3 flex items-center text-lg font-medium text-gray-800">
          <span class="i-lucide-filter mr-2 text-blue-500"></span>
          {{ $t('merchant.strategy.card.condition') }}
        </h3>
        <div
          v-if="
            props.data.conditions &&
            Object.keys(props.data.conditions).length > 0
          "
          class="condition-list max-h-[150px] overflow-y-auto pr-2"
        >
          <div class="condition-items">
            <template
              v-for="(condition, index) in getConditionList(
                props.data.conditions,
                dictOptions,
              )"
              :key="index"
            >
              <div
                class="condition-item rounded-md bg-gray-50 px-3 py-2 hover:bg-gray-100"
              >
                <div class="flex items-center justify-between">
                  <div class="flex items-center">
                    <span
                      class="i-lucide-check-circle mr-2 text-sm text-green-500"
                    ></span>
                    <span class="shrink-0 font-medium text-gray-700">
                      {{ $t(`merchant.strategy.form.${condition.key}`) }}
                    </span>
                    <span
                      class="mx-1 shrink-0 rounded px-1.5 py-0.5 text-xs font-medium"
                      :class="
                        condition.operator ===
                        $t('merchant.strategy.card.equals')
                          ? 'bg-green-100 text-green-700'
                          : condition.operator ===
                              $t('merchant.strategy.card.in')
                            ? 'bg-purple-100 text-purple-700'
                            : 'bg-blue-100 text-blue-700'
                      "
                      >{{ condition.operator }}
                    </span>
                    <span class="text-gray-700">{{ condition.value }}</span>
                  </div>
                  <span
                    v-if="
                      index <
                      getConditionList(props.data.conditions, dictOptions)
                        .length -
                        1
                    "
                    class="rounded bg-gray-200 px-2 py-1 text-xs font-medium"
                  >
                    {{ $t('merchant.strategy.card.and') }}
                  </span>
                </div>
              </div>
            </template>
          </div>
        </div>
        <Empty
          v-if="isEmptyConditions"
          :image="simpleImage"
          :description="$t('merchant.strategy.card.noCondition')"
        />
      </div>

      <!-- 流量分配部分 -->
      <div
        class="traffic-allocation w-1/2 border-gray-200"
        :class="{ 'border-l pl-6': !data.defaultRouteFallback }"
      >
        <h3 class="mb-3 flex items-center text-lg font-medium text-gray-800">
          <span class="i-lucide-pie-chart mr-2 text-purple-500"></span>
          {{ $t('merchant.strategy.card.trafficAllocation') }}
        </h3>
        <div
          v-if="sortedTrafficList.length > 0"
          class="traffic-list max-h-60 overflow-y-auto pr-2"
        >
          <div class="grid grid-cols-2 gap-4">
            <template v-for="(item, index) in sortedTrafficList" :key="index">
              <div
                class="traffic-item mb-2 flex items-center justify-between rounded-md bg-gray-50 px-3 py-2 hover:bg-gray-100"
              >
                <div class="flex flex-col gap-1">
                  <span class="flex items-center text-gray-700">
                    <DictTag
                      class="font-semibold"
                      :value="item.channelCode"
                      :dicts="channelNameOptions"
                    />
                  </span>
                  <span class="text-black/50">{{ item.channelAlias }}</span>
                </div>
                <span
                  class="rounded-full bg-purple-100 px-2 py-1 text-sm font-medium text-purple-700"
                >
                  {{ item.percentage }}%
                </span>
              </div>
              <!-- <div
                v-if="index < sortedTrafficList.length - 1"
                :class="
                  cn('arrow-connector mb-2 flex items-center justify-center')
                "
              >
                <ArrowDownOutlined />
              </div> -->
            </template>
          </div>
        </div>
        <div v-else class="py-2 italic text-gray-400">
          {{ $t('merchant.strategy.card.noTrafficAllocation') }}
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.condition-items {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.condition-item {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.arrow-connector {
  height: 24px;
}

.condition-list::-webkit-scrollbar,
.traffic-list::-webkit-scrollbar {
  width: 4px;
}

.condition-list::-webkit-scrollbar-track,
.traffic-list::-webkit-scrollbar-track {
  background: transparent;
}

.condition-list::-webkit-scrollbar-thumb,
.traffic-list::-webkit-scrollbar-thumb {
  background: #cbd5e0;
  border-radius: 2px;
}
</style>
