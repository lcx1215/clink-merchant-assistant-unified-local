<script setup lang="ts">
import type { RoutePropertiesEntity } from './api/model';
import type {
  RouteStrategyInfoData,
  RoutingVisualFlowModeInfo,
} from './api/strategy-type';

import type { MerchantChannelCoinfig } from '#/api/settings/chanel-config';

import { onMounted, ref } from 'vue';

import { $t } from '@vben/locales';

import { Card, Skeleton } from 'ant-design-vue';

import VisualRouter from './visual/visual-router.vue';

interface Props {
  /**
   * 列表接口
   */
  listApi: () => Promise<RouteStrategyInfoData[]>;
  /**
   * 添加接口
   * @param data 添加数据
   */
  addApi: (data: any) => Promise<any>;
  /**
   * 修改接口
   * @param data 修改数据
   */
  updateApi: (data: any) => Promise<any>;
  /**
   *  删除接口
   * @param id 删除id
   */
  deleteApi: (id: string) => Promise<any>;
  /**
   *  详情接口
   * @param id 获取详情id
   */
  infoApi: (id: string) => Promise<RouteStrategyInfoData>;
  /**
   * 渠道列表接口
   */
  channelListApi: (params?: {
    merchantId?: string;
  }) => Promise<MerchantChannelCoinfig[]>;
  routePropertiesListApi: () => Promise<RoutePropertiesEntity[]>;
  clinkChannelAvailable?: boolean;
  clinkUnavailableReason?: string;
  primaryMerchantChannelsOnly?: boolean;
  routingConfigEditable?: boolean;
  /**
   * 当前商户画布路由生效模式
   */
  modeApi?: () => Promise<RoutingVisualFlowModeInfo>;
}

const props = withDefaults(defineProps<Props>(), {
  // 平台 Channel Config 复用该组件但不会传商户能力开关，默认允许平台渠道。
  clinkChannelAvailable: true,
  clinkUnavailableReason: '',
  primaryMerchantChannelsOnly: false,
  routingConfigEditable: true,
  modeApi: undefined,
});

const loading = ref(false);
const dataSource = ref<any[]>([]);

async function loadData() {
  loading.value = true;
  const [resp] = await Promise.all([
    props.listApi(),
    // 路由配置已经统一为 visual-only，保留 modeApi 调用只为兼容仍挂载该接口的页面。
    props.modeApi?.().catch(() => undefined),
  ]);

  // visual-only 页面仍按优先级展示规则，默认兜底保持在最前面便于商户识别。
  resp.sort((a, b) => {
    if (a.priority === 255) return -1;
    if (b.priority === 255) return 1;
    return Number(a.priority) - Number(b.priority);
  });

  dataSource.value = resp;
  loading.value = false;
}

onMounted(loadData);

defineExpose({
  reload: loadData,
});
</script>

<template>
  <Card size="small" :bordered="false" class="p-2">
    <div class="flex items-center justify-between gap-4">
      <div>
        <span class="text-lg font-bold">
          {{ $t('merchant.route.configuration') }}
        </span>
      </div>
    </div>

    <div class="mt-6">
      <Skeleton :active="true" :loading="loading">
        <VisualRouter
          :add-api="addApi"
          :channel-list-api="channelListApi"
          :route-properties-list-api="routePropertiesListApi"
          :data-source="dataSource"
          :delete-api="deleteApi"
          :update-api="updateApi"
          :clink-channel-available="clinkChannelAvailable"
          :clink-unavailable-reason="clinkUnavailableReason"
          :primary-merchant-channels-only="primaryMerchantChannelsOnly"
          :routing-config-editable="routingConfigEditable"
          @reload="loadData"
        />
      </Skeleton>
    </div>
  </Card>
</template>
