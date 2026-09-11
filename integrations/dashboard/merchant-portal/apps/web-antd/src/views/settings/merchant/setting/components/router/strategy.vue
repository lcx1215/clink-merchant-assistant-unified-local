<script setup lang="ts">
import type { routeStrategyList } from './api/strategy';
import type { RouteStrategyInfoData } from './api/strategy-type';

import type { MerchantChannelCoinfig } from '#/api/settings/chanel-config';

import { onMounted, ref } from 'vue';

import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { Skeleton } from 'ant-design-vue';
import { pick } from 'lodash-es';

import {
  PrioritySection,
  RouteAlloc,
  RouteForm,
  RouteNameSection,
} from './strategy';

const props = defineProps<{
  /**
   * 渠道列表接口
   */
  channelListApi: (params?: {
    merchantId?: string;
  }) => Promise<MerchantChannelCoinfig[]>;
  id?: string;
  infoApi: (id: string) => Promise<RouteStrategyInfoData>;
  routeStrategyListApi: typeof routeStrategyList;
}>();

const emit = defineEmits<{ loadDone: [] }>();

const currentStep = ref(0);
const currentPaymentMethodType = ref('CARD');

const routeNameRef = ref<InstanceType<typeof RouteNameSection>>();
async function getRouteName() {
  if (!routeNameRef.value) {
    throw new Error('routeNameRef.value is null');
  }
  try {
    await routeNameRef.value.formInstance?.validate();
    return routeNameRef.value.model.routingStrategyName;
  } catch {
    currentStep.value = 0;
    routeNameRef.value.$el.scrollIntoView();
    throw new Error('ERROR');
  }
}

const priorityRef = ref<InstanceType<typeof PrioritySection>>();
async function getPriority() {
  if (!priorityRef.value) {
    throw new Error('priorityRef.value is null');
  }
  try {
    await priorityRef.value.formInstance?.validate();
    return priorityRef.value.model.priority;
  } catch {
    currentStep.value = 1;
    priorityRef.value.$el.scrollIntoView();
    throw new Error($t('merchant.strategy.priority.validError'));
  }
}

const routeStrategyRef = ref<InstanceType<typeof RouteForm>>();
async function getStrategyData() {
  if (!routeStrategyRef.value) {
    throw new Error('routeStrategyRef.value is null');
  }
  try {
    await routeStrategyRef.value.formInstance?.validate();
    const showFields = routeStrategyRef.value.showFields;
    const paymentMethodTypeList =
      routeStrategyRef.value.model.paymentMethodTypeList?.filter(
        (item) => item && item !== 'ALL',
      );
    currentPaymentMethodType.value = paymentMethodTypeList?.[0] || 'CARD';
    // 只需要已经填写(添加)的字段
    return pick(routeStrategyRef.value.model, showFields);
  } catch {
    currentStep.value = 2;
    routeStrategyRef.value?.$el.scrollIntoView();
    throw new Error($t('merchant.strategy.form.validError'));
  }
}

const routeAllocRef = ref<InstanceType<typeof RouteAlloc>>();
function getAllocData() {
  if (!routeAllocRef.value) {
    throw new Error('routeAllocRef.value is null');
  }
  try {
    return routeAllocRef.value.validate();
  } catch {
    currentStep.value = 3;
    routeAllocRef.value.$el.scrollIntoView();
    throw new Error($t('merchant.strategy.alloc.validError'));
  }
}

async function handleSubmit() {
  try {
    const routingStrategyName = await getRouteName();
    console.log($t('merchant.strategy.routeName.name'), routingStrategyName);
    const priority = await getPriority();
    console.log($t('merchant.strategy.priority.priority'), priority);
    const conditions = await getStrategyData();
    console.log($t('merchant.strategy.form.strategyData'), conditions);
    const alloc = getAllocData();
    console.log($t('merchant.strategy.alloc.channelAllocation'), alloc);

    const requestData: any = {
      conditions,
      trafficPercentageEntityList: alloc,
      priority,
      routingStrategyName,
      defaultRouteFallback: defaultRouteFallback.value,
    };
    // 返回给上层使用
    return requestData;
  } catch (error) {
    console.error(error);
    throw new Error($t('merchant.strategy.submitError'));
  } finally {
    console.log('finally');
  }
}

defineExpose({
  handleSubmit,
});

const priorityOptions = ref<{ label: string; value: string }[]>([]);
async function loadPriorityOptions(options?: {
  // 是否为编辑 编辑不需要+1的操作
  isUpdate?: boolean;
  // 设置默认值 选中 + name的默认值
  setDefault?: boolean;
}) {
  const { isUpdate = false, setDefault = false } = options ?? {};
  loading.value = true;

  const resp = await props.routeStrategyListApi();
  // console.log(resp);
  const filteredPriority = resp
    // 过滤默认的default属性 255 写死
    .filter((item) => item.priority !== 255)
    .map((i) => i.priority)
    .sort((a, b) => a - b);
  console.log('filterd', filteredPriority);

  const resultList = [...filteredPriority];
  // 如果没有值 则默认添加1
  if (filteredPriority.length === 0) {
    resultList.push(1);
    console.log('resultList', resultList);
  } else {
    // 新增的options需要+1 编辑不需要
    if (!isUpdate) {
      // 取最大值 +1
      const maxPriority = resultList[resultList.length - 1];
      resultList.push(maxPriority! + 1);
    }
  }
  priorityOptions.value = resultList.map((i) => ({
    label: String(i),
    value: String(i),
  }));

  // 设置值
  if (setDefault && priorityRef.value && routeNameRef.value) {
    // 最后一个值设置为默认
    const last = priorityOptions.value[priorityOptions.value.length - 1];
    if (last) {
      priorityRef.value?.setValues(String(last.value));
      routeNameRef.value?.setValues(`rule${last.value}`);
    }
  }

  loading.value = false;
}

// 是否为默认策略
const defaultRouteFallback = ref(false);
const loading = ref(false);
onMounted(async () => {
  if (!props.id) {
    // 新增
    await loadPriorityOptions({
      isUpdate: false,
      setDefault: true,
    });
    emit('loadDone');
    return;
  }
  loading.value = true;

  const [resp] = await Promise.all([
    props.infoApi(props.id),
    loadPriorityOptions({ isUpdate: true }),
  ]);
  // console.log(resp);

  if (resp) {
    defaultRouteFallback.value = resp.defaultRouteFallback;
    priorityRef.value?.setValues(String(resp.priority));
    routeStrategyRef.value?.setValues(resp.conditions);
    const paymentMethodType =
      resp.conditions?.paymentMethodTypeList?.find((item) => item !== 'ALL') ||
      'CARD';
    currentPaymentMethodType.value = paymentMethodType;
    routeAllocRef.value?.setValues(resp.trafficPercentageEntityList, [
      paymentMethodType,
    ]);
    routeNameRef.value?.setValues(resp.routingStrategyName);
  }

  emit('loadDone');

  loading.value = false;
});
</script>

<template>
  <div v-show="!loading" :class="cn('flex flex-col gap-10 px-4', 'relative')">
    <div v-show="!defaultRouteFallback" class="flex flex-col gap-4">
      <div :class="cn('flex items-center gap-2')">
        <div :class="cn('bg-primary h-[20px] w-[4px] rounded-full')"></div>
        <span class="text-black/75">
          1. {{ $t('merchant.strategy.routeName.name') }}
        </span>
      </div>

      <RouteNameSection ref="routeNameRef" />
    </div>

    <!-- 默认条件 不允许修改 -->
    <div v-show="!defaultRouteFallback" class="flex flex-col gap-4">
      <div :class="cn('flex items-center gap-2')">
        <div :class="cn('bg-primary h-[20px] w-[4px] rounded-full')"></div>
        <span class="text-black/75">
          2. {{ $t('merchant.strategy.priority.priority') }}
        </span>
      </div>

      <PrioritySection ref="priorityRef" :options="priorityOptions" />
    </div>

    <!-- 默认条件 不允许修改 -->
    <div v-show="!defaultRouteFallback" class="flex flex-col gap-4">
      <div :class="cn('flex items-center gap-2')">
        <div :class="cn('bg-primary h-[20px] w-[4px] rounded-full')"></div>
        <span class="text-black/75">
          3. {{ $t('merchant.strategy.form.strategyConfig') }}
        </span>
      </div>

      <RouteForm ref="routeStrategyRef" />
    </div>

    <div class="flex flex-col gap-4">
      <div :class="cn('flex items-center gap-2')">
        <div :class="cn('bg-primary h-[20px] w-[4px] rounded-full')"></div>
        <span class="text-black/75">
          <template v-if="!defaultRouteFallback">4. </template>
          {{ $t('merchant.strategy.alloc.channelAllocation') }}
        </span>
      </div>

      <RouteAlloc
        :channel-list-api="channelListApi"
        :payment-method-types="routeStrategyRef?.model.paymentMethodTypeList"
        ref="routeAllocRef"
      />
    </div>
  </div>
  <Skeleton v-if="loading" active />
</template>
