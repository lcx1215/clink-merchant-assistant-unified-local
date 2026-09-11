<script setup lang="ts">
import type { RouteStrategyInfoData } from './api/strategy-type';

import type { MerchantChannelCoinfig } from '#/api/settings/chanel-config';

import { computed, h, ref } from 'vue';

import { confirm, useVbenModal } from '@vben/common-ui';

import { $t } from '#/locales';

import { routeStrategyList } from './api/strategy';
import { useRouteDictOptions } from './hook';
import StrategyDescription from './strategy-description.vue';
import StrategyPage from './strategy.vue';

interface Props {
  addApi: (data: any) => Promise<any>;
  updateApi: (data: any) => Promise<any>;
  infoApi: (id: string) => Promise<RouteStrategyInfoData>;
  /**
   * 渠道列表接口
   */
  channelListApi: (params?: {
    merchantId?: string;
  }) => Promise<MerchantChannelCoinfig[]>;
}

const props = defineProps<Props>();

const emit = defineEmits<{ reload: [] }>();

const isUpdate = ref(false);
const title = computed(() => {
  return isUpdate.value ? $t('pages.common.edit') : $t('pages.common.add');
});

const currentId = ref('');

const [BasicModal, modalApi] = useVbenModal({
  fullscreenButton: false,
  destroyOnClose: true,
  closeOnClickModal: false,
  onConfirm: handleSubmit,
  onOpenChange: async (isOpen) => {
    if (!isOpen) {
      currentId.value = '';
      return null;
    }
    modalApi.modalLoading(true);

    const { id } = modalApi.getData() as { id?: string };
    isUpdate.value = !!id;

    if (isUpdate.value && id) {
      currentId.value = id;
    }
  },
});

const { currencyOptions, typeOptions, routeCardOptions } =
  useRouteDictOptions();

const instance = ref<InstanceType<typeof StrategyPage>>();
async function handleSubmit() {
  if (!instance.value) {
    return;
  }
  try {
    modalApi.lock(true);
    const requestData = await instance.value.handleSubmit();

    const options = {
      currencyOptions: currencyOptions.value,
      typeOptions: typeOptions.value,
      routeCardOptions: routeCardOptions.value,
    };

    confirm({
      title: $t('merchant.strategy.confirmTitle'),
      containerClass: 'strategy-confirm-modal',
      centered: true,
      content: h(StrategyDescription, { data: requestData, options }),
    })
      .then(async () => {
        try {
          if (isUpdate.value) {
            requestData.routingStrategyId = currentId.value;
            await props.updateApi(requestData);
          } else {
            await props.addApi(requestData);
          }
          emit('reload');
          modalApi.close();
        } catch (error) {
          console.error(error);
          modalApi.lock(false);
        }
      })
      .catch(() => {
        modalApi.lock(false);
      });
  } catch (error) {
    console.error(error);
    modalApi.lock(false);
  }
}

function handleLoadDone() {
  modalApi.modalLoading(false);
}
</script>

<template>
  <BasicModal :title="title" class="w-[700px]">
    <StrategyPage
      :route-strategy-list-api="routeStrategyList"
      :channel-list-api="channelListApi"
      :info-api="infoApi"
      ref="instance"
      :id="currentId"
      @load-done="handleLoadDone"
    />
  </BasicModal>
</template>

<style lang="scss">
// 加选择器实现宽度
div[role='alertdialog'].strategy-confirm-modal {
  width: 600px;
}
</style>
