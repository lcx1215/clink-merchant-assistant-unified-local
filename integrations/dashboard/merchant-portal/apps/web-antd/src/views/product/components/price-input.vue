<!-- eslint-disable vue/require-v-for-key -->
<script setup lang="ts">
import type { PriceVoList } from '#/api/product/model';
import type { Price } from '#/api/product/price';

import { toRaw } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { PlusOutlined } from '@ant-design/icons-vue';
import { Button, Empty } from 'ant-design-vue';
import { cloneDeep, uniqueId } from 'lodash-es';

import { priceDeleteConfirm } from '../common';
import PriceDrawer from './price-drawer.vue';
import PriceItem from './price-item.vue';

const props = defineProps<{
  defaultPrice?: string;
  productId?: string;
  value: PriceVoList[];
}>();

const emit = defineEmits<{
  'update:defaultPrice': [string];
  'update:value': [PriceVoList[]];
}>();

const [BasicDrawer, drawerApi] = useVbenDrawer({
  connectedComponent: PriceDrawer,
});

function handleAdd() {
  /**
   * 存在productId的情况 为落库产品添加价格 不需要priceId
   * 反之 需要UniqueId作为本地id来进行唯一操作
   */
  const priceId = props.productId ? undefined : uniqueId();

  drawerApi
    .setData({
      productId: props.productId,
      /**
       * 保持唯一ID 否则本地编辑会出现乱序
       */
      priceId,
      isEdit: false,
    })
    .open();
}

async function handleSubmit(callbackData: { isEdit: boolean; record: Price }) {
  const { isEdit, record } = callbackData;
  const normalizedRecord: PriceVoList = {
    ...record,
    extInfoBo: {
      ...record.extInfoBo,
      auditStatus: record.extInfoBo.auditStatus,
    },
  };
  const data = toRaw(props.value);
  // 编辑
  if (isEdit) {
    /**
     * 第一次创建时候 使用uniqueId(本地ID) 否则使用priceId
     */
    const index = data.findIndex((d: any) => d.priceId === record.priceId);
    data[index] = normalizedRecord;
  } else {
    // 新增
    data.push(normalizedRecord);
  }
  console.log('回调record', cloneDeep(normalizedRecord));
  if (normalizedRecord.isDefaultPrice) {
    // 将默认的状态全部设置为false
    data.forEach((item) => {
      item.isDefaultPrice = false;
    });
    // 将自己再设置为默认
    normalizedRecord.isDefaultPrice = true;
  }
  emit('update:value', data);

  // 设置defaultPriceId
  if (normalizedRecord.isDefaultPrice && normalizedRecord.priceId) {
    emit('update:defaultPrice', normalizedRecord.priceId);
  }
}

const handleEdit = (item: any) => {
  drawerApi.setData({
    productId: props.productId,
    priceId: item.priceId,
    isEdit: true,
    defaultPrice: props.defaultPrice,
    /**
     * 本地编辑的数据 只在本地使用
     * 后台返回的也会传过去 但是不会走本地的逻辑 会用priceId取
     */
    localData: item,
  });
  drawerApi.open();
};

const handleCopy = (item: any) => {
  console.log(item);
};

function handleDelete(item: any) {
  function deleteByLocal(item: any) {
    // 没有产品id 是本地新增的删除
    if (!item.productId) {
      const index = props.value.indexOf(item);
      console.log(index);
      if (index !== -1) {
        const newData = [...props.value];
        newData.splice(index, 1);
        emit('update:value', newData);
      }
    }
  }

  priceDeleteConfirm(item, {
    // 本地删除 没有新增产品的时候
    localCallback: () => {
      deleteByLocal(item);
    },
    // 远程删除 删除后也需要删除本地的记录
    remoteCallback: () => {
      deleteByLocal(item);
    },
  });
}

const simpleImage = Empty.PRESENTED_IMAGE_SIMPLE;
</script>
<template>
  <div class="w-full">
    <div
      class="price-input-wrapper flex flex-col rounded-[4px] border border-[#E7EBF3] bg-white"
      :class="{
        'border-b-0': props.value.length > 0,
      }"
    >
      <template v-if="props.value.length > 0">
        <div v-for="item in props.value" :key="item.priceId">
          <PriceItem
            :default-price="defaultPrice"
            :item="item"
            @copy="handleCopy(item)"
            @edit="handleEdit(item)"
            @delete="handleDelete(item)"
          />
        </div>
      </template>
      <Empty :image="simpleImage" v-else />
    </div>
    <Button block class="mt-4" type="dashed" @click="handleAdd">
      <template #icon>
        <PlusOutlined />
      </template>
      {{ $t('product.priceForm.add') }}
    </Button>
    <BasicDrawer @submit="handleSubmit" />
  </div>
</template>

<style lang="scss" scoped>
.form-valid-error {
  .price-input-wrapper {
    border-color: hsl(var(--destructive)) !important;
    border-style: dashed;
    border-width: 2px;
  }
}
</style>
