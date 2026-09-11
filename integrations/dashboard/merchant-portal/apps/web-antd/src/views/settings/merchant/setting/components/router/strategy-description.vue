<script setup lang="ts">
import type { RouteStrategyInfoData } from './api/strategy-type';
import type { StrategyDictOptions } from './helper';

import { computed } from 'vue';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { Descriptions, DescriptionsItem, Tag } from 'ant-design-vue';

import { DictTag } from '#/components/dict';
import { getDictOptions } from '#/utils/dict';

import { getConditionList, getSortedTrafficList } from './helper';

interface Props {
  data: RouteStrategyInfoData;
  options: StrategyDictOptions;
}

const props = defineProps<Props>();

const sortedTrafficList = computed(() => getSortedTrafficList(props.data));
const conditionList = computed(() =>
  getConditionList(props.data.conditions, props.options),
);

const channelNameOptions = getDictOptions(DictEnum.channel_code_type);
</script>

<template>
  <Descriptions bordered :column="1" size="small">
    <template v-if="!data.defaultRouteFallback">
      <DescriptionsItem :label="$t('merchant.strategy.routeName.name')">
        {{ data.routingStrategyName }}
      </DescriptionsItem>
      <DescriptionsItem :label="$t('merchant.strategy.card.priority')">
        <Tag color="blue">{{ data.priority }}</Tag>
      </DescriptionsItem>

      <DescriptionsItem :label="$t('merchant.strategy.card.condition')">
        <div v-if="conditionList.length > 0" class="flex flex-col gap-2">
          <div
            v-for="(condition, index) in conditionList"
            :key="index"
            class="flex items-center gap-2"
          >
            <span class="font-medium">{{
              $t(`merchant.strategy.form.${condition.key}`)
            }}</span>
            <Tag
              :color="
                condition.operator === $t('merchant.strategy.card.equals')
                  ? 'green'
                  : 'blue'
              "
            >
              {{ condition.operator }}
            </Tag>
            <span class="break-all">{{ condition.value }}</span>
          </div>
        </div>
        <span v-else class="text-gray-400">{{
          $t('merchant.strategy.card.noCondition')
        }}</span>
      </DescriptionsItem>
    </template>
    <template v-else>
      <DescriptionsItem :label="$t('merchant.strategy.routeName.name')">
        <div class="flex flex-col gap-1">
          <span>{{ $t('merchant.strategy.card.allOtherPayments') }}</span>
          <span class="text-xs text-gray-500">
            {{ $t('merchant.strategy.card.allOtherPaymentsTip') }}
          </span>
        </div>
      </DescriptionsItem>
    </template>

    <DescriptionsItem :label="$t('merchant.strategy.card.trafficAllocation')">
      <div v-if="sortedTrafficList.length > 0" class="flex flex-col gap-2">
        <div
          v-for="(item, index) in sortedTrafficList"
          :key="index"
          class="flex items-center justify-between"
        >
          <div>
            <DictTag
              :value="item.channelCode"
              :dicts="channelNameOptions"
              class="font-semibold"
            />
            <span class="text-gray-500">{{ item.channelAlias }}</span>
          </div>
          <Tag color="purple">{{ item.percentage }}%</Tag>
        </div>
      </div>
      <span v-else class="text-gray-400">{{
        $t('merchant.strategy.card.noTrafficAllocation')
      }}</span>
    </DescriptionsItem>
  </Descriptions>
</template>
